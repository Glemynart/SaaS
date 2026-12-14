import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { StorageService } from '../storage/storage.service';
import {
  calculateStorageObjectSha256,
  StorageObjectIntegrityError,
  StorageObjectNotFoundError,
} from '../storage/storage.types';
import { GeneratedDocumentAccessService } from './generated-document-access.service';

describe('GeneratedDocumentAccessService', () => {
  const findFirst = jest.fn();
  const execute = jest.fn(
    (
      work: (prisma: {
        generatedDocument: { findFirst: typeof findFirst };
      }) => unknown,
    ) => work({ generatedDocument: { findFirst } }),
  );
  const getObject = jest.fn();
  const auditLog = jest.fn();
  const service = new GeneratedDocumentAccessService(
    { execute } as unknown as TenantPrismaService,
    { getObject } as unknown as StorageService,
    { log: auditLog } as unknown as AuditService,
  );
  const viewer = {
    userId: 'viewer-001',
    tenantId: 'tenant-001',
    rol: UserRole.VIEWER,
    email: 'viewer@example.com',
  };

  beforeEach(() => {
    findFirst.mockReset();
    getObject.mockReset();
    auditLog.mockReset();
    execute.mockClear();
  });

  it('aplica la política de lectura incluso fuera del controller', async () => {
    await expect(
      service.getMetadata(viewer, 'document-001'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.getDownload(viewer, 'document-001'),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(findFirst).not.toHaveBeenCalled();
    expect(getObject).not.toHaveBeenCalled();
    expect(auditLog).not.toHaveBeenCalled();
  });

  it('traduce la ausencia de metadata del tenant a not found', async () => {
    findFirst.mockResolvedValue(null);

    await expect(
      service.getMetadata(
        { ...viewer, rol: UserRole.OPERADOR },
        'document-001',
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('lee la relación employee dentro del contexto tenant', async () => {
    const scopedFindFirst = jest.fn().mockResolvedValue({
      id: 'document-001',
      employeeId: 'employee-001',
      templateId: 'template-001',
      nombre: 'Contrato de prueba',
      tipo: 'CONTRACT',
      estado: 'MATERIALIZADO',
      pdfStorageKey: 'pdfs/test.pdf',
      pdfUrl: null,
      pdfSizeBytes: 10,
      createdAt: new Date('2026-10-26T00:00:00Z'),
      employee: { id: 'employee-001' },
      template: { id: 'template-001' },
    });
    findFirst.mockRejectedValue(new Error('Lectura global sin empleado'));
    execute.mockImplementationOnce((work) =>
      work({ generatedDocument: { findFirst: scopedFindFirst } }),
    );

    const metadata = await service.getMetadata(
      { ...viewer, rol: UserRole.OPERADOR },
      'document-001',
    );

    expect(metadata.pdfAvailable).toBe(true);
    expect(metadata.integrityStatus).toBe('UNVERIFIED');
    expect(metadata).not.toHaveProperty('pdfSha256');
    expect(scopedFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'document-001', tenantId: 'tenant-001' },
      }),
    );
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('ignora claves PDF que no pertenecen al documento y tenant consultados', async () => {
    const documentId = 'document-a';
    const canonicalKey = `pdfs/${viewer.tenantId}-${documentId}.pdf`;
    findFirst.mockResolvedValue({
      id: documentId,
      nombre: 'Contrato',
      tipo: 'CONTRACT',
      pdfStorageKey: 'pdfs/tenant-b-document-b.pdf',
      pdfUrl: '/uploads/pdfs/tenant-b-document-b.pdf',
      pdfSizeBytes: Buffer.byteLength('PDF del tenant propio'),
      pdfSha256: calculateStorageObjectSha256(
        Buffer.from('PDF del tenant propio'),
      ),
    });
    getObject.mockImplementation((key: string) => {
      if (key === canonicalKey) return Buffer.from('PDF del tenant propio');
      return Promise.reject(new StorageObjectNotFoundError(key));
    });

    await expect(
      service.getDownload({ ...viewer, rol: UserRole.OPERADOR }, documentId),
    ).resolves.toMatchObject({ body: Buffer.from('PDF del tenant propio') });

    expect(getObject).toHaveBeenCalledTimes(1);
    expect(getObject).toHaveBeenCalledWith(canonicalKey);
    expect(auditLog).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: documentId }),
    );
  });

  it('no accede a una clave cruzada si el PDF canónico tampoco existe', async () => {
    const documentId = 'document-a';
    const canonicalKey = `pdfs/${viewer.tenantId}-${documentId}.pdf`;
    findFirst.mockResolvedValue({
      id: documentId,
      nombre: 'Contrato',
      tipo: 'CONTRACT',
      pdfStorageKey: 'pdfs/tenant-b-document-b.pdf',
      pdfUrl: '/uploads/pdfs/tenant-b-document-b.pdf',
    });
    getObject.mockRejectedValue(new StorageObjectNotFoundError(canonicalKey));

    await expect(
      service.getDownload({ ...viewer, rol: UserRole.OPERADOR }, documentId),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(getObject).toHaveBeenCalledTimes(1);
    expect(getObject).toHaveBeenCalledWith(canonicalKey);
    expect(auditLog).not.toHaveBeenCalled();
  });

  it('rechaza un PDF almacenado cuyo tamaño no coincide con la metadata', async () => {
    const documentId = 'document-a';
    const canonicalKey = `pdfs/${viewer.tenantId}-${documentId}.pdf`;
    findFirst.mockResolvedValue({
      id: documentId,
      nombre: 'Contrato',
      tipo: 'CONTRACT',
      pdfStorageKey: canonicalKey,
      pdfUrl: `/uploads/${canonicalKey}`,
      pdfSizeBytes: 10,
    });
    getObject.mockResolvedValue(Buffer.from('truncated'));

    await expect(
      service.getDownload({ ...viewer, rol: UserRole.OPERADOR }, documentId),
    ).rejects.toBeInstanceOf(StorageObjectIntegrityError);

    expect(getObject).toHaveBeenCalledWith(canonicalKey);
    expect(auditLog).not.toHaveBeenCalled();
  });

  it('rechaza corrupción de contenido que conserva el tamaño del PDF', async () => {
    const documentId = 'document-a';
    const canonicalKey = `pdfs/${viewer.tenantId}-${documentId}.pdf`;
    const original = Buffer.from('ORIGINAL');
    findFirst.mockResolvedValue({
      id: documentId,
      nombre: 'Contrato',
      tipo: 'CONTRACT',
      pdfStorageKey: canonicalKey,
      pdfUrl: `/uploads/${canonicalKey}`,
      pdfSizeBytes: original.length,
      pdfSha256: calculateStorageObjectSha256(original),
    });
    getObject.mockResolvedValue(Buffer.from('TAMPERED'));

    await expect(
      service.getDownload({ ...viewer, rol: UserRole.OPERADOR }, documentId),
    ).rejects.toBeInstanceOf(StorageObjectIntegrityError);

    expect(auditLog).not.toHaveBeenCalled();
  });
});
