import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { StorageService } from '../storage/storage.service';
import {
  calculateStorageObjectSha256,
  StorageObjectIntegrityError,
} from '../storage/storage.types';
import { ExpedienteDocsService } from './expediente-docs.service';

describe('ExpedienteDocsService generated document indexing', () => {
  let service: ExpedienteDocsService;

  const mockGeneratedDocumentFindFirst = jest.fn();
  const mockGeneratedDocumentUpdate = jest.fn();
  const mockExpedienteDocFindFirst = jest.fn();
  const mockExpedienteDocCreate = jest.fn();
  const mockExpedienteDocFamilyCreate = jest.fn();
  const mockExpedienteDocDelete = jest.fn();
  const mockTransaction = jest.fn();
  const mockAuditLog = jest.fn();
  const mockTenantPrismaExecute = jest.fn();
  const mockStorageGetObject = jest.fn();
  const executeMockTransaction = mockTransaction as unknown as (
    work: (tx: unknown) => unknown,
  ) => unknown;

  const tenantId = 'tenant-001';
  const userId = 'user-001';
  const generatedDocumentId = 'generated-document-001';

  function firstCallArgument<T>(mock: jest.Mock): T {
    const calls = mock.mock.calls as unknown[][];
    const argument = calls[0]?.[0];
    return argument as T;
  }

  function makeGeneratedDocument(overrides: Record<string, unknown> = {}) {
    return {
      id: generatedDocumentId,
      tenantId,
      employeeId: 'employee-001',
      contratoId: 'contract-001',
      nombre: 'Contrato — María García',
      tipo: 'CONTRACT',
      pdfStorageKey: 'pdfs/tenant-001-generated-document-001.pdf',
      pdfSizeBytes: 1234,
      pdfSha256: null,
      pdfUrl: '/uploads/pdfs/tenant-001-generated-document-001.pdf',
      ...overrides,
    };
  }

  function makeMaterialization(overrides: Record<string, unknown> = {}) {
    return {
      id: generatedDocumentId,
      pdfStorageKey: 'pdfs/tenant-001-generated-document-001.pdf',
      pdfSizeBytes: 1234,
      pdfSha256: null,
      pdfUrl: '/uploads/pdfs/tenant-001-generated-document-001.pdf',
      materialized: false,
      ...overrides,
    };
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    mockGeneratedDocumentFindFirst.mockResolvedValue(makeGeneratedDocument());
    mockGeneratedDocumentUpdate.mockResolvedValue({ id: generatedDocumentId });
    mockExpedienteDocFindFirst.mockResolvedValue(null);
    mockExpedienteDocCreate.mockResolvedValue({ id: 'expediente-001' });
    mockExpedienteDocFamilyCreate.mockResolvedValue({ id: 'family-001' });
    mockExpedienteDocDelete.mockReset();
    mockAuditLog.mockResolvedValue(undefined);
    mockStorageGetObject.mockReset().mockResolvedValue(Buffer.from('PDF'));
    mockTransaction.mockImplementation((work: (tx: unknown) => unknown) =>
      work({
        generatedDocument: {
          findFirst: mockGeneratedDocumentFindFirst,
          update: mockGeneratedDocumentUpdate,
        },
        expedienteDoc: {
          findFirst: mockExpedienteDocFindFirst,
          create: mockExpedienteDocCreate,
        },
        expedienteDocFamily: { create: mockExpedienteDocFamilyCreate },
      }),
    );
    mockTenantPrismaExecute.mockImplementation(
      (work: (tx: unknown) => unknown) => executeMockTransaction(work),
    );

    const moduleRef = await Test.createTestingModule({
      providers: [
        ExpedienteDocsService,
        {
          provide: PrismaService,
          useValue: {
            generatedDocument: {
              findFirst: mockGeneratedDocumentFindFirst,
              update: mockGeneratedDocumentUpdate,
            },
            expedienteDoc: {
              findFirst: mockExpedienteDocFindFirst,
              delete: mockExpedienteDocDelete,
            },
            expedienteDocFamily: { create: mockExpedienteDocFamilyCreate },
            $transaction: mockTransaction,
          },
        },
        {
          provide: TenantPrismaService,
          useValue: { execute: mockTenantPrismaExecute },
        },
        { provide: AuditService, useValue: { log: mockAuditLog } },
        {
          provide: StorageService,
          useValue: {
            putObject: jest.fn(),
            getObject: mockStorageGetObject,
            deleteObject: jest.fn(),
          },
        },
      ],
    }).compile();

    service = moduleRef.get(ExpedienteDocsService);
  });

  it('impide eliminar cualquier documento publicado, incluso uno contractual', async () => {
    mockExpedienteDocFindFirst.mockResolvedValue({
      id: 'expediente-001',
      generatedDocument: { id: generatedDocumentId, tipo: 'CONTRACT' },
    });

    await expect(service.remove(tenantId, 'expediente-001')).rejects.toThrow(
      'Los documentos publicados son inmutables',
    );

    expect(mockExpedienteDocDelete).not.toHaveBeenCalled();
  });

  it('expone el estado de integridad sin exponer el checksum persistido', async () => {
    const checksum = calculateStorageObjectSha256(Buffer.from('PDF'));
    mockExpedienteDocFindFirst.mockResolvedValue({
      id: 'expediente-001',
      sha256: checksum,
      generatedDocument: null,
    });

    const result = await service.findOne(tenantId, 'expediente-001');

    expect(result).toMatchObject({ integrityStatus: 'CHECKSUM_RECORDED' });
    expect(result).not.toHaveProperty('sha256');
  });

  it('identifica un documento histórico sin checksum como no verificado', async () => {
    mockExpedienteDocFindFirst.mockResolvedValue({
      id: 'expediente-historico',
      sha256: null,
      generatedDocument: null,
    });

    const result = await service.findOne(tenantId, 'expediente-historico');

    expect(result).toMatchObject({ integrityStatus: 'UNVERIFIED' });
    expect(result).not.toHaveProperty('sha256');
  });

  it('impide eliminar un documento manual publicado', async () => {
    mockExpedienteDocFindFirst.mockResolvedValue({
      id: 'expediente-001',
      generatedDocument: null,
    });

    await expect(service.remove(tenantId, 'expediente-001')).rejects.toThrow(
      'Los documentos publicados son inmutables',
    );

    expect(mockExpedienteDocDelete).not.toHaveBeenCalled();
  });

  it('descarga documentos manuales solo desde la ruta de su tenant y empleado', async () => {
    mockExpedienteDocFindFirst.mockResolvedValue({
      id: 'expediente-001',
      empleadoId: 'employee-001',
      nombre: 'documento.pdf',
      mimeType: 'application/pdf',
      storageKey:
        'tenant-001/expediente/employee-001/OTRO/family_v1_document-001.pdf',
      tamanoBytes: Buffer.byteLength('PDF'),
      sha256: calculateStorageObjectSha256(Buffer.from('PDF')),
      familiaId: 'family-001',
      version: 1,
      categoria: 'OTRO',
      generatedDocumentId: null,
      servicePremiumLineId: null,
      contratoId: null,
    });

    await expect(
      service.download(tenantId, userId, 'expediente-001'),
    ).resolves.toMatchObject({ body: Buffer.from('PDF') });

    expect(mockAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'EXPEDIENTE_DOCUMENT_ACCESS_GRANTED',
        entityId: 'expediente-001',
      }),
      expect.anything(),
    );

    expect(mockStorageGetObject).toHaveBeenCalledWith(
      'tenant-001/expediente/employee-001/OTRO/family_v1_document-001.pdf',
    );
  });

  it('no devuelve el archivo si falla la auditoría de acceso', async () => {
    mockExpedienteDocFindFirst.mockResolvedValue({
      id: 'expediente-001',
      empleadoId: 'employee-001',
      nombre: 'documento.pdf',
      mimeType: 'application/pdf',
      storageKey:
        'tenant-001/expediente/employee-001/OTRO/family_v1_document-001.pdf',
      familiaId: 'family-001',
      version: 1,
      categoria: 'OTRO',
      generatedDocumentId: null,
      servicePremiumLineId: null,
      contratoId: null,
    });
    mockAuditLog.mockRejectedValue(new Error('audit unavailable'));

    await expect(
      service.download(tenantId, userId, 'expediente-001'),
    ).rejects.toThrow('audit unavailable');
    expect(mockStorageGetObject).toHaveBeenCalledTimes(1);
  });

  it('no lee claves de otros tenants desde metadata de expediente inconsistente', async () => {
    mockExpedienteDocFindFirst.mockResolvedValue({
      id: 'expediente-001',
      empleadoId: 'employee-001',
      nombre: 'documento.pdf',
      mimeType: 'application/pdf',
      storageKey: 'tenant-002/expediente/employee-002/OTRO/private.pdf',
      familiaId: 'family-001',
      version: 1,
      categoria: 'OTRO',
      generatedDocumentId: null,
      servicePremiumLineId: null,
      contratoId: null,
    });

    await expect(
      service.download(tenantId, userId, 'expediente-001'),
    ).rejects.toThrow('Archivo de expediente no encontrado');

    expect(mockStorageGetObject).not.toHaveBeenCalled();
    expect(mockAuditLog).not.toHaveBeenCalled();
  });

  it('rechaza documentos almacenados cuyo tamaño difiere de la metadata', async () => {
    mockExpedienteDocFindFirst.mockResolvedValue({
      id: 'expediente-001',
      empleadoId: 'employee-001',
      nombre: 'documento.pdf',
      mimeType: 'application/pdf',
      storageKey:
        'tenant-001/expediente/employee-001/OTRO/family_v1_document-001.pdf',
      tamanoBytes: 10,
      familiaId: 'family-001',
      version: 1,
      categoria: 'OTRO',
      generatedDocumentId: null,
      servicePremiumLineId: null,
      contratoId: null,
    });
    mockStorageGetObject.mockResolvedValue(Buffer.from('truncated'));

    await expect(
      service.download(tenantId, userId, 'expediente-001'),
    ).rejects.toBeInstanceOf(StorageObjectIntegrityError);

    expect(mockAuditLog).not.toHaveBeenCalled();
  });

  it('rechaza corrupción de contenido del expediente que conserva el tamaño', async () => {
    const original = Buffer.from('ORIGINAL');
    mockExpedienteDocFindFirst.mockResolvedValue({
      id: 'expediente-001',
      empleadoId: 'employee-001',
      nombre: 'documento.pdf',
      mimeType: 'application/pdf',
      storageKey:
        'tenant-001/expediente/employee-001/OTRO/family_v1_document-001.pdf',
      tamanoBytes: original.length,
      sha256: calculateStorageObjectSha256(original),
      familiaId: 'family-001',
      version: 1,
      categoria: 'OTRO',
      generatedDocumentId: null,
      servicePremiumLineId: null,
      contratoId: null,
    });
    mockStorageGetObject.mockResolvedValue(Buffer.from('TAMPERED'));

    await expect(
      service.download(tenantId, userId, 'expediente-001'),
    ).rejects.toBeInstanceOf(StorageObjectIntegrityError);
    expect(mockAuditLog).not.toHaveBeenCalled();
  });

  it('crea el índice con la clave y tamaño canónicos dentro de la transacción', async () => {
    const pdfSha256 = calculateStorageObjectSha256(Buffer.from('PDF nuevo'));
    const result = await service.publishGeneratedDocument(
      tenantId,
      userId,
      generatedDocumentId,
      makeMaterialization({ pdfSha256 }),
    );

    const createArgs = firstCallArgument<{
      data: Record<string, unknown>;
      select: { id: true };
    }>(mockExpedienteDocCreate);
    expect(createArgs.data).toMatchObject({
      tenantId,
      empleadoId: 'employee-001',
      contratoId: 'contract-001',
      generatedDocumentId,
      categoria: 'CONTRATO',
      storageKey: 'pdfs/tenant-001-generated-document-001.pdf',
      tamanoBytes: 1234,
      sha256: pdfSha256,
    });
    expect(createArgs.select).toEqual({ id: true });
    expect(mockGeneratedDocumentUpdate).toHaveBeenCalledWith({
      where: { id: generatedDocumentId },
      data: {
        pdfStorageKey: 'pdfs/tenant-001-generated-document-001.pdf',
        pdfSizeBytes: 1234,
        pdfSha256,
        pdfUrl: '/uploads/pdfs/tenant-001-generated-document-001.pdf',
        estado: 'MATERIALIZADO',
      },
    });
    expect(mockAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CONTRACT_DOCUMENT_PUBLISHED',
        entityId: 'expediente-001',
      }),
      expect.anything(),
    );
    expect(result).toEqual({
      outcome: 'CREATED',
      expedienteDocId: 'expediente-001',
      generatedDocumentId,
    });
  });

  it.each(['LETTER', 'MEMO'] as const)(
    'persiste la metadata real del almacenamiento para %s',
    async (tipo) => {
      const storageMetadata = {
        key: 'pdfs/tenant-001-generated-document-001.pdf',
        size: 9876,
      };
      const tx = {
        expedienteDocFamily: { create: mockExpedienteDocFamilyCreate },
        expedienteDoc: { create: mockExpedienteDocCreate },
      } as unknown as Prisma.TransactionClient;

      await service.createFromGeneratedDoc(
        tenantId,
        generatedDocumentId,
        'employee-001',
        'Documento generado',
        tipo,
        storageMetadata,
        tx,
      );

      const familyArgs = firstCallArgument<{
        data: Record<string, unknown>;
      }>(mockExpedienteDocFamilyCreate);
      expect(familyArgs.data).toMatchObject({
        tenantId,
        empleadoId: 'employee-001',
        categoria: 'OTRO',
        nombre: 'Documento generado',
      });
      const documentArgs = firstCallArgument<{
        data: Record<string, unknown>;
      }>(mockExpedienteDocCreate);
      expect(documentArgs.data).toMatchObject({
        tenantId,
        empleadoId: 'employee-001',
        generatedDocumentId,
        categoria: 'OTRO',
        storageKey: storageMetadata.key,
        mimeType: 'application/pdf',
        tamanoBytes: storageMetadata.size,
      });
    },
  );

  it('rechaza indexar un PDF generado cuya clave no es canónica para su tenant', async () => {
    const tx = {
      expedienteDocFamily: { create: mockExpedienteDocFamilyCreate },
      expedienteDoc: { create: mockExpedienteDocCreate },
    } as unknown as Prisma.TransactionClient;

    await expect(
      service.createFromGeneratedDoc(
        tenantId,
        generatedDocumentId,
        'employee-001',
        'Documento generado',
        'CERTIFICATION',
        { key: 'pdfs/tenant-002-other-document.pdf', size: 10 },
        tx,
      ),
    ).rejects.toThrow('La clave del PDF no corresponde');

    expect(mockExpedienteDocFamilyCreate).not.toHaveBeenCalled();
    expect(mockExpedienteDocCreate).not.toHaveBeenCalled();
  });

  it('publica CERTIFICATION con categoría CERTIFICADO sin requerir contrato', async () => {
    mockGeneratedDocumentFindFirst.mockResolvedValue(
      makeGeneratedDocument({
        contratoId: null,
        nombre: 'Certificación — María García',
        tipo: 'CERTIFICATION',
      }),
    );

    await expect(
      service.publishGeneratedDocument(
        tenantId,
        userId,
        generatedDocumentId,
        makeMaterialization(),
      ),
    ).resolves.toEqual({
      outcome: 'CREATED',
      expedienteDocId: 'expediente-001',
      generatedDocumentId,
    });

    const createArgs = firstCallArgument<{
      data: Record<string, unknown>;
      select: { id: true };
    }>(mockExpedienteDocCreate);
    expect(createArgs.data).toMatchObject({
      contratoId: null,
      categoria: 'CERTIFICADO',
      generatedDocumentId,
      storageKey: 'pdfs/tenant-001-generated-document-001.pdf',
    });
    expect(createArgs.select).toEqual({ id: true });
    expect(mockAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CERTIFICATION_DOCUMENT_PUBLISHED',
        entityId: 'expediente-001',
      }),
      expect.anything(),
    );
  });

  it('rechaza publicar metadata PDF que no corresponde al documento y tenant', async () => {
    await expect(
      service.publishGeneratedDocument(
        tenantId,
        userId,
        generatedDocumentId,
        makeMaterialization({
          pdfStorageKey: 'pdfs/tenant-002-other-document.pdf',
          pdfUrl: '/uploads/pdfs/tenant-002-other-document.pdf',
        }),
      ),
    ).rejects.toThrow('La materialización no corresponde');

    expect(mockTransaction).toHaveBeenCalledTimes(1);
    expect(mockGeneratedDocumentUpdate).not.toHaveBeenCalled();
    expect(mockExpedienteDocCreate).not.toHaveBeenCalled();
  });

  it('mantiene el requisito de contrato para publicar CONTRACT', async () => {
    mockGeneratedDocumentFindFirst.mockResolvedValue(
      makeGeneratedDocument({ contratoId: null }),
    );

    await expect(
      service.publishGeneratedDocument(
        tenantId,
        userId,
        generatedDocumentId,
        makeMaterialization(),
      ),
    ).rejects.toThrow('Los documentos CONTRACT requieren un contrato');

    expect(mockGeneratedDocumentUpdate).not.toHaveBeenCalled();
    expect(mockExpedienteDocCreate).not.toHaveBeenCalled();
  });

  it('mantiene fuera de publicación los tipos no aprobados', async () => {
    mockGeneratedDocumentFindFirst.mockResolvedValue(
      makeGeneratedDocument({ contratoId: null, tipo: 'LETTER' }),
    );

    await expect(
      service.publishGeneratedDocument(
        tenantId,
        userId,
        generatedDocumentId,
        makeMaterialization(),
      ),
    ).rejects.toThrow(
      'Solo se pueden publicar documentos CONTRACT o CERTIFICATION',
    );

    expect(mockGeneratedDocumentUpdate).not.toHaveBeenCalled();
    expect(mockExpedienteDocCreate).not.toHaveBeenCalled();
  });

  it('devuelve el índice existente sin crear ni auditar otra publicación', async () => {
    mockExpedienteDocFindFirst.mockResolvedValue({ id: 'expediente-existing' });

    await expect(
      service.publishGeneratedDocument(
        tenantId,
        userId,
        generatedDocumentId,
        makeMaterialization(),
      ),
    ).resolves.toEqual({
      outcome: 'EXISTING',
      expedienteDocId: 'expediente-existing',
      generatedDocumentId,
    });

    expect(mockExpedienteDocCreate).not.toHaveBeenCalled();
    expect(mockAuditLog).not.toHaveBeenCalled();
  });

  it('bloquea la publicación con metadata de otra materialización', async () => {
    await expect(
      service.publishGeneratedDocument(
        tenantId,
        userId,
        generatedDocumentId,
        makeMaterialization({ id: 'otro-documento' }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(mockGeneratedDocumentUpdate).not.toHaveBeenCalled();
    expect(mockExpedienteDocCreate).not.toHaveBeenCalled();
  });

  it('mantiene el aislamiento tenant al buscar el documento a publicar', async () => {
    mockGeneratedDocumentFindFirst.mockResolvedValue(null);

    await expect(
      service.publishGeneratedDocument(
        'tenant-otro',
        userId,
        generatedDocumentId,
        makeMaterialization(),
      ),
    ).rejects.toThrow('Documento generado no encontrado');

    const findArgs = firstCallArgument<{
      where: Record<string, unknown>;
    }>(mockGeneratedDocumentFindFirst);
    expect(findArgs.where).toEqual({
      id: generatedDocumentId,
      tenantId: 'tenant-otro',
    });
    expect(mockGeneratedDocumentUpdate).not.toHaveBeenCalled();
    expect(mockExpedienteDocCreate).not.toHaveBeenCalled();
  });

  it('converge al índice ganador si una creación concurrente viola la unicidad', async () => {
    mockExpedienteDocCreate.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '5.0.0',
        meta: { target: ['generatedDocumentId'] },
      }),
    );
    mockExpedienteDocFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'expediente-concurrent' });

    await expect(
      service.publishGeneratedDocument(
        tenantId,
        userId,
        generatedDocumentId,
        makeMaterialization(),
      ),
    ).resolves.toEqual({
      outcome: 'EXISTING',
      expedienteDocId: 'expediente-concurrent',
      generatedDocumentId,
    });

    expect(mockAuditLog).not.toHaveBeenCalled();
  });

  it('revierte metadata e índice si falla la auditoría y publica el mismo PDF al reintentar', async () => {
    const materialization = makeMaterialization();
    type PersistedMetadata = {
      pdfStorageKey: string;
      pdfSizeBytes: number;
      pdfUrl: string;
    };
    let persistedMetadata: PersistedMetadata | null = null;
    let persistedExpediente: { id: string } | null = null;

    mockGeneratedDocumentFindFirst.mockImplementation(() =>
      Promise.resolve(
        makeGeneratedDocument(
          persistedMetadata ?? {
            pdfStorageKey: null,
            pdfSizeBytes: null,
            pdfUrl: null,
          },
        ),
      ),
    );
    mockTransaction.mockImplementation(
      async (work: (tx: unknown) => Promise<unknown>) => {
        let stagedMetadata = persistedMetadata;
        let stagedExpediente = persistedExpediente;
        const result = await work({
          generatedDocument: {
            findFirst: mockGeneratedDocumentFindFirst,
            update: ({ data }: { data: PersistedMetadata }) => {
              stagedMetadata = data;
              return Promise.resolve({ id: generatedDocumentId });
            },
          },
          expedienteDoc: {
            findFirst: () => Promise.resolve(stagedExpediente),
            create: () => {
              stagedExpediente = { id: 'expediente-001' };
              return Promise.resolve(stagedExpediente);
            },
          },
          expedienteDocFamily: {
            create: () => Promise.resolve({ id: 'family-001' }),
          },
        });
        persistedMetadata = stagedMetadata;
        persistedExpediente = stagedExpediente;
        return result;
      },
    );
    mockAuditLog.mockRejectedValueOnce(new Error('Fallo de auditoría'));

    await expect(
      service.publishGeneratedDocument(
        tenantId,
        userId,
        generatedDocumentId,
        materialization,
      ),
    ).rejects.toThrow('Fallo de auditoría');

    expect(persistedMetadata).toBeNull();
    expect(persistedExpediente).toBeNull();

    await expect(
      service.publishGeneratedDocument(
        tenantId,
        userId,
        generatedDocumentId,
        materialization,
      ),
    ).resolves.toEqual({
      outcome: 'CREATED',
      expedienteDocId: 'expediente-001',
      generatedDocumentId,
    });
    await expect(
      service.publishGeneratedDocument(
        tenantId,
        userId,
        generatedDocumentId,
        materialization,
      ),
    ).resolves.toEqual({
      outcome: 'EXISTING',
      expedienteDocId: 'expediente-001',
      generatedDocumentId,
    });

    expect(persistedMetadata).toEqual({
      pdfStorageKey: materialization.pdfStorageKey,
      pdfSizeBytes: materialization.pdfSizeBytes,
      pdfSha256: materialization.pdfSha256,
      pdfUrl: materialization.pdfUrl,
      estado: 'MATERIALIZADO',
    });
    expect(persistedExpediente).toEqual({ id: 'expediente-001' });
  });
});
