import { Test } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as fs from 'fs';
import { join } from 'path';
import { GeneratedDocumentsService } from './generated-documents.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { AuditService } from '../audit/audit.service';
import { ExpedienteDocsService } from '../expediente-docs/expediente-docs.service';
import { StorageService } from '../storage/storage.service';
import {
  calculateStorageObjectSha256,
  StorageObjectIntegrityError,
  StorageObjectNotFoundError,
} from '../storage/storage.types';
import { PdfRenderService } from '../pdf-render/pdf-render.service';

describe('GeneratedDocumentsService.generatePdf', () => {
  let service: GeneratedDocumentsService;

  const mockFindFirst = jest.fn<
    Promise<unknown>,
    [Prisma.GeneratedDocumentFindFirstArgs]
  >();
  const mockFindMany = jest.fn();
  const mockCount = jest.fn();
  const mockDocumentTemplateFindFirst = jest.fn();
  const mockGeneratedDocumentCreate = jest.fn<
    Promise<unknown>,
    [Prisma.GeneratedDocumentCreateArgs]
  >();
  const mockGeneratedDocumentDelete = jest.fn();
  const mockTenantPrismaExecute = jest.fn<
    unknown,
    [callback: (prisma: object) => unknown, options?: unknown]
  >();
  const mockTenantFindUnique = jest.fn();
  const mockTransaction = jest.fn();
  const mockTxQueryRaw = jest.fn<
    Promise<Array<{ id: string }>>,
    [TemplateStringsArray, ...unknown[]]
  >();
  const mockTxCreate = jest.fn<
    Promise<unknown>,
    [Prisma.GeneratedDocumentCreateArgs]
  >();
  const mockTxUpdate = jest.fn<
    Promise<unknown>,
    [Prisma.GeneratedDocumentUpdateArgs]
  >();
  const mockTxExpedienteDocFindFirst = jest.fn();
  const mockGeneratedDocumentUpdate = jest.fn<
    Promise<unknown>,
    [Prisma.GeneratedDocumentUpdateArgs]
  >();
  const mockExpedienteDocFindFirst = jest.fn();
  const mockCreateFromGeneratedDoc = jest.fn();
  const mockPublishGeneratedDocument = jest.fn();
  const mockAuditLog = jest.fn();
  const mockPutObject = jest.fn<
    Promise<{ key: string; size: number; contentType?: string }>,
    [{ key: string; body: Buffer; contentType: string }]
  >();
  const mockObjectExists = jest.fn();
  const mockGetObject = jest.fn();
  const mockRenderPdf = jest.fn();

  const invokeMock = (mock: jest.Mock, ...args: unknown[]): unknown =>
    (mock as unknown as (...values: unknown[]) => unknown)(...args);

  beforeEach(async () => {
    mockFindFirst.mockReset().mockResolvedValue({
      id: 'd1',
      tenantId: 't1',
      contenidoFinal: '<p>Contenido</p>',
      employee: {
        primerNombre: 'Ana',
        segundoNombre: null,
        primerApellido: 'Gómez',
        segundoApellido: null,
        cedula: '123',
      },
      tipo: 'CERTIFICATION',
      contratoId: null,
    });
    mockTenantFindUnique.mockReset().mockResolvedValue({
      id: 't1',
      razonSocial: 'Razón Social',
      nombre: 'Empresa',
      logoUrl: null,
    });
    mockTxUpdate.mockReset().mockResolvedValue({
      id: 'd1',
      pdfUrl: '/uploads/pdfs/t1-d1.pdf',
      nombre: 'Documento',
      tipo: 'CERTIFICATION',
      employeeId: 'e1',
      tenantId: 't1',
      contratoId: null,
    });
    mockTxCreate.mockReset().mockResolvedValue({ id: 'd-certification' });
    mockTxQueryRaw.mockReset().mockResolvedValue([{ id: 'd1' }]);
    mockTxExpedienteDocFindFirst.mockReset().mockResolvedValue(null);
    mockTransaction
      .mockReset()
      .mockImplementation((cb: (tx: unknown) => unknown) =>
        cb({
          generatedDocument: {
            create: mockTxCreate,
            update: mockTxUpdate,
          },
          expedienteDoc: { findFirst: mockTxExpedienteDocFindFirst },
          $queryRaw: mockTxQueryRaw,
        }),
      );
    mockCreateFromGeneratedDoc.mockReset().mockResolvedValue(undefined);
    mockPublishGeneratedDocument.mockReset().mockResolvedValue({
      outcome: 'CREATED',
      expedienteDocId: 'expediente-001',
      generatedDocumentId: 'd1',
    });
    mockAuditLog.mockReset().mockResolvedValue(undefined);
    mockPutObject.mockReset().mockResolvedValue({ key: 'k', size: 5 });
    mockObjectExists.mockReset().mockResolvedValue(false);
    mockGetObject.mockReset();
    mockRenderPdf.mockReset().mockResolvedValue(Buffer.from('PDF-BYTES'));
    mockGeneratedDocumentUpdate.mockReset();
    mockExpedienteDocFindFirst.mockReset().mockResolvedValue(null);
    mockDocumentTemplateFindFirst.mockReset();
    mockGeneratedDocumentCreate.mockReset();
    mockGeneratedDocumentDelete.mockReset();
    mockFindMany.mockReset();
    mockCount.mockReset();
    mockTenantPrismaExecute
      .mockReset()
      .mockImplementation((callback: (prisma: object) => unknown) =>
        callback({
          generatedDocument: {
            findFirst: mockFindFirst,
            findMany: mockFindMany,
            count: mockCount,
            create: mockTxCreate,
            update: (...args: unknown[]): unknown => {
              const input = args[0];
              const isTransactionalUpdate =
                typeof input === 'object' &&
                input !== null &&
                'select' in input;
              return isTransactionalUpdate
                ? invokeMock(mockTxUpdate, ...args)
                : invokeMock(mockGeneratedDocumentUpdate, ...args);
            },
            delete: mockGeneratedDocumentDelete,
          },
          expedienteDoc: {
            findFirst: (args: { select?: Record<string, unknown> }): unknown =>
              args.select?.storageKey
                ? invokeMock(mockTxExpedienteDocFindFirst, args)
                : invokeMock(mockExpedienteDocFindFirst, args),
          },
          empleado: { findFirst: jest.fn() },
          documentTemplate: { findFirst: mockDocumentTemplateFindFirst },
          $queryRaw: mockTxQueryRaw,
        }),
      );

    const moduleRef = await Test.createTestingModule({
      providers: [
        GeneratedDocumentsService,
        {
          provide: PrismaService,
          useValue: {
            generatedDocument: {
              findFirst: mockFindFirst,
              findMany: mockFindMany,
              count: mockCount,
              update: mockGeneratedDocumentUpdate,
              create: mockGeneratedDocumentCreate,
              delete: mockGeneratedDocumentDelete,
            },
            expedienteDoc: { findFirst: mockExpedienteDocFindFirst },
            documentTemplate: { findFirst: mockDocumentTemplateFindFirst },
            tenant: { findUnique: mockTenantFindUnique },
            $transaction: mockTransaction,
          },
        },
        {
          provide: TenantPrismaService,
          useValue: { execute: mockTenantPrismaExecute },
        },
        {
          provide: ExpedienteDocsService,
          useValue: {
            createFromGeneratedDoc: mockCreateFromGeneratedDoc,
            publishGeneratedDocument: mockPublishGeneratedDocument,
          },
        },
        { provide: AuditService, useValue: { log: mockAuditLog } },
        {
          provide: StorageService,
          useValue: {
            putObject: mockPutObject,
            objectExists: mockObjectExists,
            getObject: mockGetObject,
          },
        },
        { provide: PdfRenderService, useValue: { renderPdf: mockRenderPdf } },
      ],
    }).compile();

    service = moduleRef.get(GeneratedDocumentsService);
  });

  it('lista documentos con empleados visibles dentro del contexto tenant', async () => {
    const document = { id: 'd1', employee: { id: 'e1' } };
    const scopedFindMany = jest.fn().mockResolvedValue([document]);
    const scopedCount = jest.fn().mockResolvedValue(1);
    mockFindMany.mockRejectedValue(new Error('Lectura global sin empleado'));
    mockTenantPrismaExecute.mockImplementation(
      (callback: (prisma: object) => unknown) =>
        callback({
          generatedDocument: { findMany: scopedFindMany, count: scopedCount },
        }),
    );

    await expect(service.findAll('t1', {})).resolves.toEqual({
      data: [{ ...document, integrityStatus: 'NOT_AVAILABLE' }],
      meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
    });
    expect(scopedFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1' } }),
    );
    expect(scopedCount).toHaveBeenCalledWith({ where: { tenantId: 't1' } });
    expect(mockFindMany).not.toHaveBeenCalled();
  });

  it('marca PDFs históricos sin checksum como no verificados y oculta el hash', async () => {
    const document = {
      id: 'd1',
      pdfStorageKey: 'pdfs/t1-d1.pdf',
      pdfUrl: '/uploads/pdfs/t1-d1.pdf',
      pdfSha256: null,
      employee: { id: 'e1' },
    };
    const scopedFindMany = jest.fn().mockResolvedValue([document]);
    const scopedCount = jest.fn().mockResolvedValue(1);
    mockTenantPrismaExecute.mockImplementation(
      (callback: (prisma: object) => unknown) =>
        callback({
          generatedDocument: {
            findMany: scopedFindMany,
            count: scopedCount,
          },
        }),
    );

    const result = await service.findAll('t1', {});

    expect(result.data[0]).toMatchObject({ integrityStatus: 'UNVERIFIED' });
    expect(result.data[0]).not.toHaveProperty('pdfSha256');
  });

  it('lee el detalle con empleado dentro del contexto tenant', async () => {
    const document = { id: 'd1', employee: { id: 'e1' } };
    const scopedFindFirst = jest.fn().mockResolvedValue(document);
    mockFindFirst.mockRejectedValue(new Error('Lectura global sin empleado'));
    mockTenantPrismaExecute.mockImplementation(
      (callback: (prisma: object) => unknown) =>
        callback({ generatedDocument: { findFirst: scopedFindFirst } }),
    );

    await expect(service.findOne('t1', 'd1')).resolves.toEqual(document);
    expect(scopedFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'd1', tenantId: 't1' } }),
    );
    expect(mockFindFirst).not.toHaveBeenCalled();
  });

  it('rechaza generar CONTRACT mediante el flujo legacy', async () => {
    mockTenantPrismaExecute.mockImplementationOnce((callback) =>
      callback({ empleado: { findFirst: jest.fn().mockResolvedValue({}) } }),
    );
    mockDocumentTemplateFindFirst.mockResolvedValue({
      id: 'template-contract',
      tipo: 'CONTRACT',
      activo: true,
    });

    await expect(
      service.generate('t1', 'u1', {
        employeeId: 'employee-001',
        templateId: 'template-contract',
        nombre: 'Contrato',
      }),
    ).rejects.toThrow(
      'Los documentos CONTRACT deben generarse desde el contrato.',
    );

    expect(mockGeneratedDocumentCreate).not.toHaveBeenCalled();
  });

  it('emite CERTIFICATION con contenidoFinal canónico y auditoría transaccional', async () => {
    const employee = {
      primerNombre: 'Ana',
      segundoNombre: null,
      primerApellido: 'Gómez',
      segundoApellido: null,
      tipoDocumento: 'CC',
      cedula: '123',
      cargo: 'Analista',
      salario: 1000000,
      tipoContrato: 'TERMINO_INDEFINIDO',
      fechaIngreso: new Date('2025-01-01'),
      sedeRef: null,
    };
    mockTenantPrismaExecute.mockImplementationOnce((callback) =>
      callback({
        empleado: { findFirst: jest.fn().mockResolvedValue(employee) },
      }),
    );
    mockDocumentTemplateFindFirst.mockResolvedValue({
      id: 'template-certification',
      tipo: 'CERTIFICATION',
      activo: true,
      contenido: '<p>{{NOMBRE_COMPLETO}} — {{CARGO}} — {{EMPRESA}}</p>',
    });

    await expect(
      service.generate('t1', 'u1', {
        employeeId: 'employee-001',
        templateId: 'template-certification',
        nombre: 'Certificación',
      }),
    ).resolves.toEqual({ id: 'd-certification' });

    expect(mockTxCreate.mock.calls[0]?.[0]).toMatchObject({
      data: {
        contenidoFinal: '<p>Ana Gómez — Analista — Razón Social</p>',
        tipo: 'CERTIFICATION',
      },
    });
    expect(mockAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CERTIFICATION_ISSUED',
        entityId: 'd-certification',
        metadata: {
          employeeId: 'employee-001',
          templateId: 'template-certification',
        },
      }),
      expect.anything(),
    );
    expect(mockGeneratedDocumentCreate).not.toHaveBeenCalled();
  });

  it('escapa valores variables de datos antes de conservar el HTML del documento', async () => {
    const employee = {
      primerNombre: '<img src=x onerror=alert(1)>$&',
      segundoNombre: null,
      primerApellido: 'Tester',
      segundoApellido: null,
      tipoDocumento: 'CC',
      cedula: '123',
      cargo: '<strong>Administrador</strong>',
      salario: 1000000,
      tipoContrato: 'TERMINO_INDEFINIDO',
      fechaIngreso: new Date('2025-01-01'),
      sedeRef: null,
    };
    mockTenantPrismaExecute.mockImplementationOnce(
      (callback: (prisma: object) => unknown) =>
        callback({
          empleado: { findFirst: jest.fn().mockResolvedValue(employee) },
        }),
    );
    mockDocumentTemplateFindFirst.mockResolvedValue({
      id: 'template-certification',
      tipo: 'CERTIFICATION',
      activo: true,
      contenido: '<p>{{NOMBRE_COMPLETO}}|{{CARGO}}|{{EMPRESA}}</p>',
    });
    mockTenantFindUnique.mockResolvedValue({
      id: 't1',
      razonSocial: '<svg onload=alert(1)>',
      nombre: 'Empresa',
      logoUrl: null,
    });

    await service.generate('t1', 'u1', {
      employeeId: 'employee-001',
      templateId: 'template-certification',
      nombre: 'Certificación',
    });

    const createCalls = mockTxCreate.mock.calls as unknown as Array<
      [{ data: { contenidoFinal: string } }]
    >;
    expect(createCalls[0]?.[0].data.contenidoFinal).toBe(
      '<p>&lt;img src=x onerror=alert(1)&gt;$&amp; Tester|&lt;strong&gt;Administrador&lt;/strong&gt;|&lt;svg onload=alert(1)&gt;</p>',
    );
  });

  it('crea un nuevo GeneratedDocument por cada solicitud explícita de CERTIFICATION', async () => {
    const employee = {
      primerNombre: 'Ana',
      segundoNombre: null,
      primerApellido: 'Gómez',
      segundoApellido: null,
      tipoDocumento: 'CC',
      cedula: '123',
      cargo: 'Analista',
      salario: 1000000,
      tipoContrato: 'TERMINO_INDEFINIDO',
      fechaIngreso: new Date('2025-01-01'),
      sedeRef: null,
    };
    mockTenantPrismaExecute.mockImplementation((callback) =>
      callback({
        empleado: { findFirst: jest.fn().mockResolvedValue(employee) },
        documentTemplate: { findFirst: mockDocumentTemplateFindFirst },
        generatedDocument: { create: mockTxCreate },
      }),
    );
    mockDocumentTemplateFindFirst.mockResolvedValue({
      id: 'template-certification',
      tipo: 'CERTIFICATION',
      activo: true,
      contenido: '<p>{{NOMBRE_COMPLETO}}</p>',
    });
    mockTxCreate
      .mockResolvedValueOnce({ id: 'd-certification-1' })
      .mockResolvedValueOnce({ id: 'd-certification-2' });

    await service.generate('t1', 'u1', {
      employeeId: 'employee-001',
      templateId: 'template-certification',
      nombre: 'Certificación 1',
    });
    await service.generate('t1', 'u1', {
      employeeId: 'employee-001',
      templateId: 'template-certification',
      nombre: 'Certificación 2',
    });

    expect(mockTxCreate).toHaveBeenCalledTimes(2);
    expect(mockTxCreate.mock.calls[0][0].data.nombre).toBe('Certificación 1');
    expect(mockTxCreate.mock.calls[1][0].data.nombre).toBe('Certificación 2');
  });

  it('rechaza renderizar CONTRACT mediante generate-pdf legacy', async () => {
    mockFindFirst.mockResolvedValue({
      id: 'd-contract',
      tenantId: 't1',
      contenidoFinal: '<p>Contrato</p>',
      tipo: 'CONTRACT',
      contratoId: 'contract-001',
      employee: {
        primerNombre: 'Ana',
        segundoNombre: null,
        primerApellido: 'Gómez',
        segundoApellido: null,
        cedula: '123',
      },
    });

    await expect(service.generatePdf('t1', 'u1', 'd-contract')).rejects.toThrow(
      'Los documentos CONTRACT deben renderizarse desde el contrato.',
    );

    expect(mockRenderPdf).not.toHaveBeenCalled();
    expect(mockCreateFromGeneratedDoc).not.toHaveBeenCalled();
  });

  it('impide eliminar un GeneratedDocument CONTRACT publicado', async () => {
    mockFindFirst.mockResolvedValue({
      id: 'd-contract',
      tenantId: 't1',
      tipo: 'CONTRACT',
    });

    await expect(service.remove('t1', 'd-contract')).rejects.toThrow(
      'Los documentos CONTRACT publicados son inmutables',
    );

    expect(mockGeneratedDocumentDelete).not.toHaveBeenCalled();
  });

  it('impide eliminar un GeneratedDocument CERTIFICATION publicado', async () => {
    mockFindFirst.mockResolvedValue({
      id: 'd-certification',
      tenantId: 't1',
      tipo: 'CERTIFICATION',
    });
    mockExpedienteDocFindFirst.mockResolvedValue({ id: 'expediente-001' });

    await expect(service.remove('t1', 'd-certification')).rejects.toThrow(
      'Los documentos CERTIFICATION publicados son inmutables',
    );

    expect(mockGeneratedDocumentDelete).not.toHaveBeenCalled();
  });

  it('mantiene la eliminación para GeneratedDocument no publicado', async () => {
    mockExpedienteDocFindFirst.mockResolvedValue(null);
    mockFindFirst.mockResolvedValue({
      id: 'd-letter',
      tenantId: 't1',
      tipo: 'LETTER',
    });
    mockGeneratedDocumentDelete.mockResolvedValue({ id: 'd1' });

    await expect(service.remove('t1', 'd-letter')).resolves.toEqual({
      id: 'd1',
    });

    expect(mockGeneratedDocumentDelete).toHaveBeenCalledWith({
      where: { id: 'd-letter' },
    });
  });

  it('materializa y publica CERTIFICATION exclusivamente desde contenidoFinal', async () => {
    mockFindFirst
      .mockResolvedValueOnce({
        id: 'd1',
        tenantId: 't1',
        nombre: 'Certificación',
        tipo: 'CERTIFICATION',
      })
      .mockResolvedValueOnce({
        id: 'd1',
        tenantId: 't1',
        contenidoFinal: '<p>Contenido canónico</p>',
        pdfStorageKey: null,
        pdfSizeBytes: null,
        pdfUrl: null,
      });
    mockPutObject.mockResolvedValue({ key: 'pdfs/t1-d1.pdf', size: 9 });

    const result = await service.generatePdf('t1', 'u1', 'd1');

    expect(mockRenderPdf).toHaveBeenCalledTimes(1);
    expect(mockRenderPdf).toHaveBeenCalledWith(
      expect.stringContaining('Contenido canónico'),
    );
    expect(mockTenantFindUnique).not.toHaveBeenCalled();
    expect(mockPutObject).toHaveBeenCalledTimes(1);
    const arg = mockPutObject.mock.calls[0][0];
    expect(arg.key).toBe('pdfs/t1-d1.pdf');
    expect(arg.contentType).toBe('application/pdf');
    expect(Buffer.isBuffer(arg.body)).toBe(true);
    expect(result.pdfUrl).toBe('/uploads/pdfs/t1-d1.pdf');
    expect(mockGeneratedDocumentUpdate).toHaveBeenCalledWith({
      where: { id: 'd1' },
      data: {
        pdfStorageKey: 'pdfs/t1-d1.pdf',
        pdfSizeBytes: 9,
        pdfSha256: calculateStorageObjectSha256(Buffer.from('PDF-BYTES')),
        pdfUrl: '/uploads/pdfs/t1-d1.pdf',
        estado: 'MATERIALIZADO',
      },
    });
    expect(mockCreateFromGeneratedDoc).not.toHaveBeenCalled();
    expect(mockPublishGeneratedDocument).toHaveBeenCalledWith(
      't1',
      'u1',
      'd1',
      expect.objectContaining({
        id: 'd1',
        pdfStorageKey: 'pdfs/t1-d1.pdf',
        pdfUrl: '/uploads/pdfs/t1-d1.pdf',
      }),
    );
    expect(mockAuditLog).not.toHaveBeenCalled();
  });

  it('reutiliza el PDF canónico existente al completar la publicación de CERTIFICATION', async () => {
    mockFindFirst
      .mockResolvedValueOnce({
        id: 'd1',
        tenantId: 't1',
        nombre: 'Certificación',
        tipo: 'CERTIFICATION',
      })
      .mockResolvedValueOnce({
        id: 'd1',
        tenantId: 't1',
        contenidoFinal: '<p>Contenido canónico</p>',
        pdfStorageKey: null,
        pdfSizeBytes: null,
        pdfUrl: null,
      });
    mockObjectExists.mockResolvedValue(true);
    mockGetObject.mockResolvedValue(Buffer.from('PDF existente'));
    mockPublishGeneratedDocument.mockResolvedValue({
      outcome: 'EXISTING',
      expedienteDocId: 'expediente-001',
      generatedDocumentId: 'd1',
    });

    await service.generatePdf('t1', 'u1', 'd1');

    expect(mockRenderPdf).not.toHaveBeenCalled();
    expect(mockPutObject).not.toHaveBeenCalled();
    expect(mockPublishGeneratedDocument).toHaveBeenCalledWith(
      't1',
      'u1',
      'd1',
      expect.objectContaining({
        materialized: false,
        pdfSizeBytes: Buffer.byteLength('PDF existente'),
      }),
    );
  });

  it.each(['LETTER', 'MEMO'] as const)(
    'pasa la clave y el tamaño almacenados al índice de expediente para %s',
    async (tipo) => {
      const pdfBytes = Buffer.from('PDF-BYTES');
      const storageKey = 'pdfs/t1-d1.pdf';

      mockPutObject.mockResolvedValueOnce({
        key: storageKey,
        size: pdfBytes.length,
        contentType: 'application/pdf',
      });
      mockRenderPdf.mockResolvedValueOnce(pdfBytes);
      mockFindFirst
        .mockResolvedValueOnce({
          id: 'd1',
          tenantId: 't1',
          nombre: 'Documento',
          tipo,
        })
        .mockResolvedValueOnce({
          id: 'd1',
          tenantId: 't1',
          contenidoFinal: '<p>Contenido</p>',
          employee: {
            primerNombre: 'Ana',
            segundoNombre: null,
            primerApellido: 'Gómez',
            segundoApellido: null,
            cedula: '123',
          },
          tipo,
          contratoId: null,
        });
      mockTxUpdate.mockResolvedValueOnce({
        id: 'd1',
        pdfUrl: '/uploads/pdfs/t1-d1.pdf',
        nombre: 'Documento',
        tipo,
        employeeId: 'e1',
        tenantId: 't1',
        contratoId: null,
      });

      await service.generatePdf('t1', 'u1', 'd1');

      expect(mockPutObject).toHaveBeenCalledWith({
        key: storageKey,
        body: pdfBytes,
        contentType: 'application/pdf',
      });
      expect(mockPutObject).toHaveBeenCalledTimes(1);
      expect(mockTxQueryRaw).toHaveBeenCalledTimes(1);
      const [lockQuery, ...lockParams] = mockTxQueryRaw.mock.calls[0];
      expect(lockQuery.join('')).toContain('FOR UPDATE');
      expect(lockQuery.join('')).toContain('"tenantId"');
      expect(lockParams).toEqual(['d1', 't1']);
      expect(mockTxQueryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        mockPutObject.mock.invocationCallOrder[0],
      );
      expect(mockRenderPdf.mock.invocationCallOrder[0]).toBeLessThan(
        mockTxQueryRaw.mock.invocationCallOrder[0],
      );
      expect(mockTxUpdate.mock.calls[0]?.[0]).toMatchObject({
        data: {
          pdfStorageKey: storageKey,
          pdfSizeBytes: pdfBytes.length,
        },
      });
      expect(mockCreateFromGeneratedDoc).toHaveBeenCalledWith(
        't1',
        'd1',
        'e1',
        'Documento',
        tipo,
        {
          key: storageKey,
          size: pdfBytes.length,
          sha256: calculateStorageObjectSha256(pdfBytes),
        },
        expect.anything(),
        null,
      );
      expect(mockAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'PDF_GENERATE' }),
        expect.anything(),
      );
    },
  );

  it('propaga un fallo de auditoría al generar el PDF dentro de la transacción', async () => {
    mockFindFirst
      .mockResolvedValueOnce({
        id: 'd1',
        tenantId: 't1',
        nombre: 'Documento',
        tipo: 'LETTER',
      })
      .mockResolvedValueOnce({
        id: 'd1',
        tenantId: 't1',
        contenidoFinal: '<p>Contenido</p>',
        employee: {
          primerNombre: 'Ana',
          segundoNombre: null,
          primerApellido: 'Gómez',
          segundoApellido: null,
          cedula: '123',
        },
        tipo: 'LETTER',
        contratoId: null,
      });
    mockAuditLog.mockRejectedValueOnce(new Error('audit down'));

    await expect(service.generatePdf('t1', 'u1', 'd1')).rejects.toThrow(
      'audit down',
    );

    expect(mockAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'PDF_GENERATE',
        tenantId: 't1',
        userId: 'u1',
      }),
      expect.anything(),
    );
  });

  it.each(['LETTER', 'MEMO'] as const)(
    'reutiliza el PDF publicado en un retry de %s sin volver a escribirlo',
    async (tipo) => {
      const storageKey = 'pdfs/t1-d1.pdf';
      mockFindFirst
        .mockResolvedValueOnce({
          id: 'd1',
          tenantId: 't1',
          nombre: 'Documento',
          tipo,
        })
        .mockResolvedValueOnce({
          id: 'd1',
          tenantId: 't1',
          contenidoFinal: '<p>Contenido</p>',
          employee: {
            primerNombre: 'Ana',
            segundoNombre: null,
            primerApellido: 'Gómez',
            segundoApellido: null,
            cedula: '123',
          },
          tipo,
          contratoId: null,
        });
      mockTxExpedienteDocFindFirst.mockResolvedValueOnce({ storageKey });
      mockExpedienteDocFindFirst.mockResolvedValueOnce({
        id: 'expediente-001',
      });
      mockObjectExists.mockResolvedValueOnce(true);

      await expect(service.generatePdf('t1', 'u1', 'd1')).resolves.toEqual({
        id: 'd1',
        pdfUrl: `/uploads/${storageKey}`,
        nombre: 'Documento',
      });

      expect(mockTxQueryRaw).toHaveBeenCalledTimes(1);
      expect(mockTxExpedienteDocFindFirst).toHaveBeenCalledWith({
        where: { tenantId: 't1', generatedDocumentId: 'd1' },
        select: { storageKey: true },
      });
      expect(mockObjectExists).toHaveBeenCalledWith(storageKey);
      expect(mockRenderPdf).not.toHaveBeenCalled();
      expect(mockPutObject).not.toHaveBeenCalled();
      expect(mockTxUpdate).not.toHaveBeenCalled();
      expect(mockCreateFromGeneratedDoc).not.toHaveBeenCalled();
      expect(mockAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'PDF_GENERATE' }),
        expect.anything(),
      );
    },
  );

  it.each(['LETTER', 'MEMO'] as const)(
    'no sobrescribe un %s indexado cuyo objeto publicado falta',
    async (tipo) => {
      mockFindFirst
        .mockResolvedValueOnce({
          id: 'd1',
          tenantId: 't1',
          nombre: 'Documento',
          tipo,
        })
        .mockResolvedValueOnce({
          id: 'd1',
          tenantId: 't1',
          contenidoFinal: '<p>Contenido</p>',
          employee: {
            primerNombre: 'Ana',
            segundoNombre: null,
            primerApellido: 'Gómez',
            segundoApellido: null,
            cedula: '123',
          },
          tipo,
          contratoId: null,
        });
      mockTxExpedienteDocFindFirst.mockResolvedValueOnce({
        storageKey: 'pdfs/t1-d1.pdf',
      });
      mockExpedienteDocFindFirst.mockResolvedValueOnce({
        id: 'expediente-001',
      });
      mockObjectExists.mockResolvedValueOnce(false);

      await expect(service.generatePdf('t1', 'u1', 'd1')).rejects.toThrow(
        'El PDF publicado no está disponible y requiere una reparación controlada.',
      );

      expect(mockRenderPdf).not.toHaveBeenCalled();
      expect(mockPutObject).not.toHaveBeenCalled();
      expect(mockTxUpdate).not.toHaveBeenCalled();
      expect(mockCreateFromGeneratedDoc).not.toHaveBeenCalled();
    },
  );

  it.each(['LETTER', 'MEMO'] as const)(
    'reutiliza el PDF canónico de %s si falló la transacción anterior',
    async (tipo) => {
      const storageKey = 'pdfs/t1-d1.pdf';
      let storedPdf: Buffer | undefined;

      mockFindFirst.mockResolvedValue({
        id: 'd1',
        tenantId: 't1',
        nombre: 'Documento',
        contenidoFinal: '<p>Contenido</p>',
        employee: {
          primerNombre: 'Ana',
          segundoNombre: null,
          primerApellido: 'Gómez',
          segundoApellido: null,
          cedula: '123',
        },
        tipo,
        contratoId: null,
      });
      mockTxUpdate.mockResolvedValue({
        id: 'd1',
        pdfUrl: `/uploads/${storageKey}`,
        nombre: 'Documento',
        tipo,
        employeeId: 'e1',
        tenantId: 't1',
        contratoId: null,
      });
      mockObjectExists.mockImplementation(() =>
        Promise.resolve(storedPdf !== undefined),
      );
      mockGetObject.mockImplementation(() => Promise.resolve(storedPdf!));
      mockPutObject.mockImplementation(
        (input: { key: string; body: Buffer; contentType?: string }) => {
          storedPdf = Buffer.from(input.body);
          return Promise.resolve({
            key: input.key,
            size: input.body.length,
            contentType: input.contentType,
          });
        },
      );
      mockCreateFromGeneratedDoc.mockRejectedValueOnce(
        new Error('expediente index failure'),
      );

      await expect(service.generatePdf('t1', 'u1', 'd1')).rejects.toThrow(
        'expediente index failure',
      );
      expect(storedPdf).toEqual(Buffer.from('PDF-BYTES'));

      await expect(service.generatePdf('t1', 'u1', 'd1')).resolves.toEqual({
        id: 'd1',
        pdfUrl: `/uploads/${storageKey}`,
        nombre: 'Documento',
      });

      expect(mockPutObject).toHaveBeenCalledTimes(1);
      expect(mockRenderPdf).toHaveBeenCalledTimes(1);
      expect(mockGetObject).toHaveBeenCalledWith(storageKey);
      expect(mockTxUpdate).toHaveBeenLastCalledWith({
        where: { id: 'd1' },
        data: {
          pdfStorageKey: storageKey,
          pdfSizeBytes: Buffer.byteLength('PDF-BYTES'),
          pdfUrl: `/uploads/${storageKey}`,
          estado: 'MATERIALIZADO',
        },
        select: {
          id: true,
          pdfUrl: true,
          nombre: true,
          tipo: true,
          employeeId: true,
          tenantId: true,
          contratoId: true,
        },
      });
      expect(mockCreateFromGeneratedDoc).toHaveBeenLastCalledWith(
        't1',
        'd1',
        'e1',
        'Documento',
        tipo,
        { key: storageKey, size: Buffer.byteLength('PDF-BYTES') },
        expect.anything(),
        null,
      );
    },
  );

  describe('materializePdf', () => {
    it('renderiza únicamente contenidoFinal sin publicar metadata aún', async () => {
      mockFindFirst.mockResolvedValue({
        id: 'd1',
        tenantId: 't1',
        contenidoFinal: '<p>Contrato inmutable</p>',
        pdfStorageKey: null,
        pdfSizeBytes: null,
        pdfUrl: null,
      });
      mockPutObject.mockResolvedValue({ key: 'pdfs/t1-d1.pdf', size: 9 });

      const result = await service.materializePdf('t1', 'd1');

      expect(mockTenantFindUnique).not.toHaveBeenCalled();
      expect(mockRenderPdf).toHaveBeenCalledWith(
        expect.stringContaining('<p>Contrato inmutable</p>'),
      );
      expect(mockRenderPdf).not.toHaveBeenCalledWith(
        expect.stringContaining('Ana'),
      );
      expect(mockPutObject).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'pdfs/t1-d1.pdf',
          contentType: 'application/pdf',
        }),
      );
      expect(mockGeneratedDocumentUpdate).toHaveBeenCalledWith({
        where: { id: 'd1' },
        data: {
          pdfStorageKey: 'pdfs/t1-d1.pdf',
          pdfSizeBytes: 9,
          pdfSha256: calculateStorageObjectSha256(Buffer.from('PDF-BYTES')),
          pdfUrl: '/uploads/pdfs/t1-d1.pdf',
          estado: 'MATERIALIZADO',
        },
      });
      expect(result).toEqual({
        id: 'd1',
        pdfStorageKey: 'pdfs/t1-d1.pdf',
        pdfSizeBytes: 9,
        pdfSha256: calculateStorageObjectSha256(Buffer.from('PDF-BYTES')),
        pdfUrl: '/uploads/pdfs/t1-d1.pdf',
        materialized: true,
      });
      expect(mockCreateFromGeneratedDoc).not.toHaveBeenCalled();
      expect(mockAuditLog).not.toHaveBeenCalled();
    });

    it('recupera metadata de un PDF físico existente sin volver a renderizar', async () => {
      mockFindFirst.mockResolvedValue({
        id: 'd1',
        tenantId: 't1',
        contenidoFinal: '<p>Contrato inmutable</p>',
        pdfStorageKey: null,
        pdfSizeBytes: null,
        pdfUrl: null,
      });
      mockObjectExists.mockResolvedValue(true);
      mockGetObject.mockResolvedValue(Buffer.from('PDF existente'));

      const result = await service.materializePdf('t1', 'd1');

      expect(mockRenderPdf).not.toHaveBeenCalled();
      expect(mockPutObject).not.toHaveBeenCalled();
      expect(mockGetObject).toHaveBeenCalledWith('pdfs/t1-d1.pdf');
      expect(mockGeneratedDocumentUpdate).toHaveBeenCalledWith({
        where: { id: 'd1' },
        data: {
          pdfStorageKey: 'pdfs/t1-d1.pdf',
          pdfSizeBytes: Buffer.byteLength('PDF existente'),
          pdfSha256: null,
          pdfUrl: '/uploads/pdfs/t1-d1.pdf',
          estado: 'MATERIALIZADO',
        },
      });
      expect(result).toMatchObject({
        pdfSizeBytes: Buffer.byteLength('PDF existente'),
        materialized: false,
      });
    });

    it('reintenta sobre el mismo PDF físico sin publicar metadata por separado', async () => {
      mockFindFirst.mockResolvedValue({
        id: 'd1',
        tenantId: 't1',
        contenidoFinal: '<p>Contrato inmutable</p>',
        pdfStorageKey: null,
        pdfSizeBytes: null,
        pdfUrl: null,
      });
      mockObjectExists.mockResolvedValue(true);
      mockGetObject.mockResolvedValue(Buffer.from('PDF existente'));

      const first = await service.materializePdf('t1', 'd1');
      const second = await service.materializePdf('t1', 'd1');

      expect(second).toEqual(first);
      expect(mockRenderPdf).not.toHaveBeenCalled();
      expect(mockPutObject).not.toHaveBeenCalled();
      expect(mockGeneratedDocumentUpdate).toHaveBeenCalledTimes(2);
    });

    it('rechaza reutilizar un artefacto cuyo tamaño contradice metadata persistida', async () => {
      mockFindFirst.mockResolvedValue({
        id: 'd1',
        tenantId: 't1',
        contenidoFinal: '<p>Contrato inmutable</p>',
        pdfStorageKey: 'legacy/t1-d1.pdf',
        pdfSizeBytes: 1,
        pdfUrl: '/uploads/legacy/t1-d1.pdf',
      });
      mockObjectExists.mockResolvedValue(true);
      mockGetObject.mockResolvedValue(Buffer.from('PDF canónico'));

      await expect(service.materializePdf('t1', 'd1')).rejects.toBeInstanceOf(
        StorageObjectIntegrityError,
      );

      expect(mockRenderPdf).not.toHaveBeenCalled();
      expect(mockGeneratedDocumentUpdate).not.toHaveBeenCalled();
    });

    it('mantiene el filtro de tenant al recuperar el documento', async () => {
      mockFindFirst.mockResolvedValue(null);

      await expect(service.materializePdf('tenant-otro', 'd1')).rejects.toThrow(
        'Documento generado no encontrado',
      );

      expect(mockFindFirst.mock.calls[0]?.[0]).toMatchObject({
        where: { id: 'd1', tenantId: 'tenant-otro' },
      });
    });

    it('no escribe metadata cuando el documento y el artefacto ya están sincronizados', async () => {
      mockFindFirst.mockResolvedValue({
        id: 'd1',
        tenantId: 't1',
        contenidoFinal: '<p>Contrato inmutable</p>',
        pdfStorageKey: 'pdfs/t1-d1.pdf',
        pdfSizeBytes: Buffer.byteLength('PDF existente'),
        pdfSha256: calculateStorageObjectSha256(Buffer.from('PDF existente')),
        pdfUrl: '/uploads/pdfs/t1-d1.pdf',
        estado: 'MATERIALIZADO',
      });
      mockObjectExists.mockResolvedValue(true);
      mockGetObject.mockResolvedValue(Buffer.from('PDF existente'));

      await service.materializePdf('t1', 'd1');

      expect(mockGeneratedDocumentUpdate).not.toHaveBeenCalled();
      expect(mockRenderPdf).not.toHaveBeenCalled();
    });
  });

  describe('getPdfForDownload', () => {
    it('lee mediante StorageService después de filtrar por tenant', async () => {
      const body = Buffer.from('PDF privado');
      mockFindFirst.mockResolvedValue({
        id: 'd1',
        nombre: 'Certificación laboral',
        pdfStorageKey: 'pdfs/t1-d1.pdf',
        pdfUrl: '/uploads/pdfs/t1-d1.pdf',
      });
      mockGetObject.mockResolvedValue(body);

      await expect(service.getPdfForDownload('t1', 'd1')).resolves.toEqual({
        nombre: 'Certificación laboral',
        body,
      });
      expect(mockFindFirst).toHaveBeenCalledWith({
        where: { id: 'd1', tenantId: 't1' },
        select: {
          id: true,
          nombre: true,
          pdfStorageKey: true,
          pdfUrl: true,
          pdfSizeBytes: true,
          pdfSha256: true,
        },
      });
      expect(mockGetObject).toHaveBeenCalledWith('pdfs/t1-d1.pdf');
    });

    it('no intenta leer almacenamiento cuando el documento no pertenece al tenant', async () => {
      mockFindFirst.mockResolvedValue(null);

      await expect(
        service.getPdfForDownload('tenant-otro', 'd1'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mockGetObject).not.toHaveBeenCalled();
    });

    it('ignora metadata cruzada y recupera únicamente la clave canónica propia', async () => {
      const body = Buffer.from('PDF del tenant propio');
      mockFindFirst.mockResolvedValue({
        id: 'd1',
        nombre: 'Documento legado',
        pdfStorageKey: 'pdfs/tenant-otro-d2.pdf',
        pdfUrl: '/uploads/pdfs/tenant-otro-d2.pdf',
      });
      mockGetObject.mockResolvedValue(body);

      await expect(service.getPdfForDownload('t1', 'd1')).resolves.toEqual({
        nombre: 'Documento legado',
        body,
      });
      expect(mockGetObject).toHaveBeenCalledTimes(1);
      expect(mockGetObject).toHaveBeenCalledWith('pdfs/t1-d1.pdf');
    });

    it('no intenta leer claves cruzadas cuando falta el PDF canónico', async () => {
      mockFindFirst.mockResolvedValue({
        id: 'd1',
        nombre: 'Documento',
        pdfStorageKey: 'pdfs/tenant-otro-d2.pdf',
        pdfUrl: '/uploads/pdfs/tenant-otro-d2.pdf',
      });
      mockGetObject.mockRejectedValue(
        new StorageObjectNotFoundError('pdfs/t1-d1.pdf'),
      );

      await expect(service.getPdfForDownload('t1', 'd1')).rejects.toThrow(
        'Archivo PDF no encontrado',
      );

      expect(mockGetObject).toHaveBeenCalledTimes(1);
      expect(mockGetObject).toHaveBeenCalledWith('pdfs/t1-d1.pdf');
    });

    it('traduce la ausencia del archivo a NotFound', async () => {
      mockFindFirst.mockResolvedValue({
        id: 'd1',
        nombre: 'Documento',
        pdfStorageKey: null,
        pdfUrl: '/uploads/pdfs/t1-d1.pdf',
      });
      mockGetObject.mockRejectedValue(
        new StorageObjectNotFoundError('pdfs/t1-d1.pdf'),
      );

      await expect(service.getPdfForDownload('t1', 'd1')).rejects.toThrow(
        'Archivo PDF no encontrado',
      );
    });
  });

  it('el código fuente no contiene Puppeteer ni escrituras directas a fs', () => {
    const src = fs.readFileSync(
      join(__dirname, 'generated-documents.service.ts'),
      'utf8',
    );
    expect(src).not.toMatch(
      /writeFileSync|writeFile\(|createWriteStream|mkdirSync/,
    );
    expect(src).not.toMatch(/puppeteer/);
    expect(src).not.toMatch(/getBrowser/);
    expect(src).toMatch(/pdfRender\.renderPdf/);
    expect(src).toMatch(/storage\.putObject/);
    expect(src).toMatch(/storage\.getObject/);
  });
});
