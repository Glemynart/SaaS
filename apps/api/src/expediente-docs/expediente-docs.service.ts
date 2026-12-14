import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ExpedienteCategoria, Prisma } from '@prisma/client';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuditActor } from '../audit/audit-actor';
import { StorageService } from '../storage/storage.service';
import {
  assertStorageObjectSha256,
  assertStorageObjectSize,
  calculateStorageObjectSha256,
  getStorageObjectIntegrityStatus,
  StorageObjectNotFoundError,
} from '../storage/storage.types';
import type { StorageObjectMetadata } from '../storage/storage.types';
import type { PdfMaterializationResult } from '../generated-documents/generated-documents.service';
import { getCanonicalGeneratedDocumentStorageKey } from '../generated-documents/generated-document-storage-key';
import { validateManualDocument } from './manual-document-validation';
import {
  isExpedienteStorageKeyOwnedByIdentity,
  isServicePremiumStorageKeyOwnedByLine,
} from './expediente-storage-key';
import { randomUUID } from 'node:crypto';

const TIPO_TO_CATEGORIA: Record<string, ExpedienteCategoria> = {
  CONTRACT: ExpedienteCategoria.CONTRATO,
  CERTIFICATION: ExpedienteCategoria.CERTIFICADO,
  LETTER: ExpedienteCategoria.OTRO,
  MEMO: ExpedienteCategoria.OTRO,
};

const PUBLISHABLE_DOCUMENT_TYPES = new Set(['CONTRACT', 'CERTIFICATION']);

const PUBLISH_AUDIT_ACTION: Record<string, string> = {
  CONTRACT: 'CONTRACT_DOCUMENT_PUBLISHED',
  CERTIFICATION: 'CERTIFICATION_DOCUMENT_PUBLISHED',
};

export interface PublishGeneratedDocumentResult {
  outcome: 'CREATED' | 'EXISTING';
  expedienteDocId: string;
  generatedDocumentId: string;
}

export interface PublishServicePremiumDocumentInput {
  tenantId: string;
  actor: AuditActor;
  lineId: string;
  storageKey: string;
  sizeBytes: number;
  sha256: string;
}

@Injectable()
export class ExpedienteDocsService {
  private readonly logger = new Logger(ExpedienteDocsService.name);

  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly auditService: AuditService,
    private readonly storage: StorageService,
  ) {}

  async findByEmployee(tenantId: string, employeeId: string) {
    const employee = await this.tenantPrisma.execute((prisma) =>
      prisma.empleado.findFirst({
        where: { id: employeeId, tenantId, deletedAt: null },
      }),
    );
    if (!employee) throw new NotFoundException('Empleado no encontrado');

    const docs = await this.tenantPrisma.execute((prisma) =>
      prisma.expedienteDoc.findMany({
        where: { tenantId, empleadoId: employeeId, vigente: true },
        orderBy: { version: 'desc' },
        include: {
          familia: {
            select: { id: true, nombre: true, categoria: true },
          },
          generatedDocument: {
            select: { id: true, nombre: true, tipo: true },
          },
        },
      }),
    );

    const stats = await this.buildStats(tenantId, employeeId);

    return {
      docs: docs.map((doc) => this.withIntegrityStatus(doc)),
      stats,
    };
  }

  async findOne(tenantId: string, id: string) {
    const doc = await this.tenantPrisma.execute((prisma) =>
      prisma.expedienteDoc.findFirst({
        where: { id, tenantId },
        include: {
          familia: {
            select: { id: true, nombre: true, categoria: true },
          },
          empleado: {
            select: {
              id: true,
              primerNombre: true,
              segundoNombre: true,
              primerApellido: true,
              segundoApellido: true,
            },
          },
          generatedDocument: { select: { id: true, nombre: true, tipo: true } },
        },
      }),
    );
    if (!doc)
      throw new NotFoundException('Documento no encontrado en el expediente');
    return this.withIntegrityStatus(doc);
  }

  async findHistory(tenantId: string, id: string) {
    const { document, family } = await this.tenantPrisma.execute(async (tx) => {
      const document = await tx.expedienteDoc.findFirst({
        where: { id, tenantId },
        select: { familiaId: true, empleadoId: true },
      });
      if (!document) return { document: null, family: null };

      const family = await tx.expedienteDocFamily.findFirst({
        where: {
          id: document.familiaId,
          tenantId,
          empleadoId: document.empleadoId,
        },
        select: {
          id: true,
          tenantId: true,
          empleadoId: true,
          categoria: true,
          nombre: true,
          descripcion: true,
        },
      });
      return { document, family };
    });
    if (!document) {
      throw new NotFoundException('Documento no encontrado en el expediente');
    }
    if (!family) {
      throw new NotFoundException('Familia documental no encontrada');
    }

    const revisions = await this.tenantPrisma.execute((prisma) =>
      prisma.expedienteDoc.findMany({
        where: { tenantId, familiaId: family.id },
        orderBy: { version: 'desc' },
        include: {
          generatedDocument: {
            select: { id: true, nombre: true, tipo: true },
          },
        },
      }),
    );

    return {
      family,
      revisions: revisions.map((revision) =>
        this.withIntegrityStatus(revision),
      ),
    };
  }

  async download(tenantId: string, userId: string, id: string) {
    const document = await this.tenantPrisma.execute((tx) =>
      tx.expedienteDoc.findFirst({
        where: { id, tenantId },
        select: {
          id: true,
          empleadoId: true,
          nombre: true,
          mimeType: true,
          storageKey: true,
          familiaId: true,
          version: true,
          categoria: true,
          tamanoBytes: true,
          sha256: true,
          generatedDocumentId: true,
          servicePremiumLineId: true,
          contratoId: true,
        },
      }),
    );
    if (!document) {
      throw new NotFoundException('Documento no encontrado en el expediente');
    }
    if (
      !isExpedienteStorageKeyOwnedByIdentity({
        tenantId,
        employeeId: document.empleadoId,
        generatedDocumentId: document.generatedDocumentId,
        servicePremiumLineId: document.servicePremiumLineId,
        storageKey: document.storageKey,
      })
    ) {
      throw new NotFoundException('Archivo de expediente no encontrado');
    }

    let body: Buffer;
    try {
      body = await this.storage.getObject(document.storageKey);
    } catch (error) {
      if (error instanceof StorageObjectNotFoundError) {
        throw new NotFoundException('Archivo de expediente no encontrado');
      }
      throw error;
    }

    assertStorageObjectSize(body, document.tamanoBytes);
    assertStorageObjectSha256(body, document.sha256);

    await this.tenantPrisma.execute((tx) =>
      this.auditService.log(
        {
          tenantId,
          userId,
          action: 'EXPEDIENTE_DOCUMENT_ACCESS_GRANTED',
          entityType: 'ExpedienteDoc',
          entityId: document.id,
          metadata: {
            delivery: 'DOWNLOAD',
            familiaId: document.familiaId,
            version: document.version,
            categoria: document.categoria,
            generatedDocumentId: document.generatedDocumentId,
            contratoId: document.contratoId,
          },
        },
        tx,
      ),
    );

    return { nombre: document.nombre, mimeType: document.mimeType, body };
  }

  async remove(tenantId: string, id: string) {
    await this.findOne(tenantId, id);
    throw new BadRequestException(
      'Los documentos publicados son inmutables y no se pueden eliminar del expediente.',
    );
  }

  async uploadManual(
    tenantId: string,
    userId: string,
    userEmail: string,
    employeeId: string,
    categoria: ExpedienteCategoria,
    file: { originalname: string; buffer: Buffer },
    familiaId?: string | null,
  ) {
    const employee = await this.tenantPrisma.execute((prisma) =>
      prisma.empleado.findFirst({
        where: { id: employeeId, tenantId, deletedAt: null },
        select: { id: true },
      }),
    );
    if (!employee) throw new NotFoundException('Empleado no encontrado');

    const { family, currentRevision } = await this.tenantPrisma.execute(
      async (tx) => {
        const family = familiaId
          ? await tx.expedienteDocFamily.findFirst({
              where: { id: familiaId, tenantId, empleadoId: employeeId },
              select: { id: true, categoria: true },
            })
          : null;
        const currentRevision = family
          ? await tx.expedienteDoc.findFirst({
              where: {
                tenantId,
                empleadoId: employeeId,
                familiaId: family.id,
                vigente: true,
              },
              select: { id: true, version: true, generatedDocumentId: true },
            })
          : null;
        return { family, currentRevision };
      },
    );
    if (familiaId && !family) {
      throw new NotFoundException('Familia documental no encontrada');
    }
    if (family && family.categoria !== categoria) {
      throw new BadRequestException(
        'Una revisión debe conservar la familia documental y su categoría.',
      );
    }

    if (family && !currentRevision) {
      throw new ConflictException(
        'La familia documental no tiene una revisión vigente.',
      );
    }
    if (currentRevision?.generatedDocumentId) {
      throw new BadRequestException(
        'Los documentos generados requieren una nueva emisión para crear otra revisión.',
      );
    }

    const validated = validateManualDocument(file);
    const documentId = randomUUID();
    const resolvedFamilyId = family?.id ?? randomUUID();
    const version = (currentRevision?.version ?? 0) + 1;
    const safeName = (
      validated.originalName || `documento.${validated.extension}`
    )
      .replace(/[\\/]/g, '_')
      .slice(0, 180);
    const storageKey = `${tenantId}/expediente/${employeeId}/${categoria}/${resolvedFamilyId}_v${version}_${documentId}.${validated.extension}`;

    const stored = await this.storage.putObject({
      key: storageKey,
      body: file.buffer,
      contentType: validated.mimeType,
    });
    const sha256 = calculateStorageObjectSha256(file.buffer);

    try {
      const document = await this.tenantPrisma.execute(async (tx) => {
        if (!family) {
          await tx.expedienteDocFamily.create({
            data: {
              id: resolvedFamilyId,
              tenantId,
              empleadoId: employeeId,
              categoria,
              nombre: safeName,
            },
          });
        } else {
          await tx.expedienteDoc.update({
            where: { id: currentRevision!.id },
            data: { vigente: false },
          });
        }

        const document = await tx.expedienteDoc.create({
          data: {
            id: documentId,
            tenantId,
            empleadoId: employeeId,
            familiaId: resolvedFamilyId,
            reemplazaId: currentRevision?.id,
            categoria,
            nombre: safeName,
            version,
            vigente: true,
            storageKey,
            mimeType: validated.mimeType,
            tamanoBytes: stored.size,
            sha256,
            subidoPorId: userId,
            subidoPorNombre: userEmail,
          },
        });

        await this.auditService.log(
          {
            tenantId,
            userId,
            action: 'EXPEDIENTE_DOCUMENT_UPLOADED',
            entityType: 'ExpedienteDoc',
            entityId: document.id,
            metadata: {
              empleadoId: employeeId,
              familiaId: resolvedFamilyId,
              version,
              reemplazaId: currentRevision?.id ?? null,
              categoria,
              storageKey,
              mimeType: validated.mimeType,
              tamanoBytes: stored.size,
            },
          },
          tx,
        );

        return document;
      });
      return this.withIntegrityStatus(document);
    } catch (error) {
      await this.storage.deleteObject(storageKey).catch((cleanupError) => {
        this.logger.warn(
          `No se pudo limpiar el archivo manual ${storageKey}: ${String(cleanupError)}`,
        );
      });
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'La familia documental cambió mientras se creaba la revisión.',
        );
      }
      throw error;
    }
  }

  async createFromGeneratedDoc(
    tenantId: string,
    generatedDocId: string,
    employeeId: string,
    nombre: string,
    tipo: string,
    storageMetadata: Pick<StorageObjectMetadata, 'key' | 'size'> & {
      sha256?: string | null;
    },
    tx: Prisma.TransactionClient,
    contratoId?: string | null,
  ) {
    if (
      storageMetadata.key !==
      getCanonicalGeneratedDocumentStorageKey(tenantId, generatedDocId)
    ) {
      throw new BadRequestException(
        'La clave del PDF no corresponde al documento y empresa indicados.',
      );
    }

    const categoria = TIPO_TO_CATEGORIA[tipo] ?? ExpedienteCategoria.OTRO;
    const familiaId = randomUUID();

    await tx.expedienteDocFamily.create({
      data: {
        id: familiaId,
        tenantId,
        empleadoId: employeeId,
        categoria,
        nombre,
      },
    });

    return tx.expedienteDoc.create({
      data: {
        tenantId,
        empleadoId: employeeId,
        familiaId,
        generatedDocumentId: generatedDocId,
        contratoId: contratoId ?? undefined,
        categoria,
        nombre,
        version: 1,
        vigente: true,
        storageKey: storageMetadata.key,
        mimeType: 'application/pdf',
        tamanoBytes: storageMetadata.size,
        sha256: storageMetadata.sha256 ?? null,
        subidoPorNombre: 'sistema',
      },
    });
  }

  /**
   * Publica un contrato ya materializado como índice de expediente. El PDF
   * permanece bajo la identidad de GeneratedDocument; aquí sólo se registra
   * su referencia canónica y la auditoría en la misma transacción.
   */
  async publishGeneratedDocument(
    tenantId: string,
    userId: string,
    generatedDocumentId: string,
    materialization: PdfMaterializationResult,
  ): Promise<PublishGeneratedDocumentResult> {
    const generatedDocument = await this.tenantPrisma.execute((tx) =>
      tx.generatedDocument.findFirst({
        where: { id: generatedDocumentId, tenantId },
        select: {
          id: true,
          tenantId: true,
          employeeId: true,
          contratoId: true,
          nombre: true,
          tipo: true,
        },
      }),
    );
    if (!generatedDocument) {
      throw new NotFoundException('Documento generado no encontrado');
    }

    if (!PUBLISHABLE_DOCUMENT_TYPES.has(generatedDocument.tipo)) {
      throw new BadRequestException(
        'Solo se pueden publicar documentos CONTRACT o CERTIFICATION en esta fase.',
      );
    }

    if (
      generatedDocument.tipo === 'CONTRACT' &&
      generatedDocument.contratoId === null
    ) {
      throw new BadRequestException(
        'Los documentos CONTRACT requieren un contrato para publicarse.',
      );
    }

    const canonicalStorageKey = getCanonicalGeneratedDocumentStorageKey(
      tenantId,
      generatedDocument.id,
    );
    if (
      materialization.id !== generatedDocument.id ||
      materialization.pdfStorageKey !== canonicalStorageKey ||
      materialization.pdfUrl !== `/uploads/${canonicalStorageKey}`
    ) {
      throw new BadRequestException(
        'La materialización no corresponde al documento y empresa a publicar.',
      );
    }

    const { pdfStorageKey, pdfSizeBytes, pdfSha256, pdfUrl } = materialization;
    const categoria = TIPO_TO_CATEGORIA[generatedDocument.tipo];
    const auditAction = PUBLISH_AUDIT_ACTION[generatedDocument.tipo];
    const familiaId = randomUUID();

    try {
      return await this.tenantPrisma.execute(async (tx) => {
        const existing = await tx.expedienteDoc.findFirst({
          where: { tenantId, generatedDocumentId },
          select: { id: true },
        });
        if (existing) {
          return {
            outcome: 'EXISTING',
            expedienteDocId: existing.id,
            generatedDocumentId,
          };
        }

        await tx.generatedDocument.update({
          where: { id: generatedDocument.id },
          data: {
            pdfStorageKey,
            pdfSizeBytes,
            pdfSha256,
            pdfUrl,
            estado: 'MATERIALIZADO',
          },
        });

        await tx.expedienteDocFamily.create({
          data: {
            id: familiaId,
            tenantId,
            empleadoId: generatedDocument.employeeId,
            categoria,
            nombre: generatedDocument.nombre,
          },
        });

        const expedienteDoc = await tx.expedienteDoc.create({
          data: {
            tenantId,
            empleadoId: generatedDocument.employeeId,
            familiaId,
            contratoId: generatedDocument.contratoId,
            generatedDocumentId: generatedDocument.id,
            categoria,
            nombre: generatedDocument.nombre,
            version: 1,
            vigente: true,
            storageKey: pdfStorageKey,
            mimeType: 'application/pdf',
            tamanoBytes: pdfSizeBytes,
            sha256: pdfSha256,
            subidoPorId: userId,
            subidoPorNombre: 'sistema',
          },
          select: { id: true },
        });

        await this.auditService.log(
          {
            tenantId,
            userId,
            action: auditAction,
            entityType: 'ExpedienteDoc',
            entityId: expedienteDoc.id,
            metadata: {
              familiaId,
              version: 1,
              generatedDocumentId: generatedDocument.id,
              contratoId: generatedDocument.contratoId,
              pdfStorageKey,
              pdfSizeBytes,
            },
          },
          tx,
        );

        return {
          outcome: 'CREATED',
          expedienteDocId: expedienteDoc.id,
          generatedDocumentId,
        };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.tenantPrisma.execute((tx) =>
          tx.expedienteDoc.findFirst({
            where: { tenantId, generatedDocumentId },
            select: { id: true },
          }),
        );
        if (existing) {
          return {
            outcome: 'EXISTING',
            expedienteDocId: existing.id,
            generatedDocumentId,
          };
        }
      }
      throw error;
    }
  }

  /** Indexa una liquidación aprobada como documento inmutable del Expediente. */
  async publishServicePremiumDocument(
    input: PublishServicePremiumDocumentInput,
  ) {
    const { tenantId, actor, lineId, storageKey, sizeBytes, sha256 } = input;
    try {
      return await this.tenantPrisma.execute(async (tx) => {
        const line = await tx.servicePremiumLine.findFirst({
          where: { id: lineId, tenantId },
          select: {
            id: true,
            employeeId: true,
            batchId: true,
            amount: true,
            serviceDays360: true,
            sourceFingerprint: true,
            status: true,
            documentStorageKey: true,
            documentSizeBytes: true,
            documentSha256: true,
            batch: {
              select: {
                anio: true,
                semestre: true,
                version: true,
                status: true,
              },
            },
          },
        });
        if (!line)
          throw new NotFoundException('Liquidación de prima no encontrada.');
        if (
          !isServicePremiumStorageKeyOwnedByLine(tenantId, lineId, storageKey)
        ) {
          throw new BadRequestException(
            'La clave del PDF no corresponde a la línea y empresa indicadas.',
          );
        }
        const existing = await tx.expedienteDoc.findFirst({
          where: { tenantId, servicePremiumLineId: lineId },
          select: { id: true, storageKey: true, tamanoBytes: true },
        });
        if (existing) {
          if (
            existing.storageKey !== storageKey ||
            existing.tamanoBytes !== sizeBytes ||
            (line.documentStorageKey !== null &&
              line.documentStorageKey !== storageKey) ||
            (line.documentSizeBytes !== null &&
              line.documentSizeBytes !== sizeBytes) ||
            (line.documentSha256 !== null && line.documentSha256 !== sha256)
          ) {
            throw new ConflictException(
              'El documento de prima ya existe con otra huella o almacenamiento.',
            );
          }
          await tx.servicePremiumLine.updateMany({
            where: { id: lineId, tenantId },
            data: {
              status: 'DOCUMENTADA',
              documentStorageKey: storageKey,
              documentSizeBytes: sizeBytes,
              documentSha256: sha256,
            },
          });
          return { outcome: 'EXISTING' as const, expedienteDocId: existing.id };
        }
        if (
          line.status !== 'PROCESANDO' ||
          line.batch.status !== 'PROCESANDO' ||
          line.amount === null ||
          line.serviceDays360 === null ||
          !line.sourceFingerprint
        ) {
          throw new BadRequestException(
            'Solo se publica una liquidación aprobada y materializada por el worker.',
          );
        }

        const familyId = randomUUID();
        const nombre = `Prima de servicios ${line.batch.anio} S${line.batch.semestre} v${line.batch.version}.pdf`;
        await tx.expedienteDocFamily.create({
          data: {
            id: familyId,
            tenantId,
            empleadoId: line.employeeId,
            categoria: ExpedienteCategoria.PRIMA_SERVICIOS,
            nombre,
            descripcion:
              'Comprobante de liquidación semestral de prima de servicios.',
          },
        });
        const document = await tx.expedienteDoc.create({
          data: {
            tenantId,
            empleadoId: line.employeeId,
            familiaId: familyId,
            servicePremiumLineId: line.id,
            categoria: ExpedienteCategoria.PRIMA_SERVICIOS,
            nombre,
            version: 1,
            vigente: true,
            storageKey,
            mimeType: 'application/pdf',
            tamanoBytes: sizeBytes,
            sha256,
            subidoPorId: actor.id,
            subidoPorNombre: 'sistema',
          },
          select: { id: true },
        });
        await tx.servicePremiumLine.update({
          where: { id: line.id },
          data: {
            status: 'DOCUMENTADA',
            documentStorageKey: storageKey,
            documentSizeBytes: sizeBytes,
            documentSha256: sha256,
          },
        });
        await this.auditService.log(
          {
            tenantId,
            actor,
            action: 'SERVICE_PREMIUM_DOCUMENT_PUBLISHED',
            entityType: 'ExpedienteDoc',
            entityId: document.id,
            metadata: {
              servicePremiumLineId: line.id,
              batchId: line.batchId,
              familyId,
              storageKey,
              sizeBytes,
              sha256,
            },
          },
          tx,
        );
        return { outcome: 'CREATED' as const, expedienteDocId: document.id };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.tenantPrisma.execute(async (tx) => {
          const document = await tx.expedienteDoc.findFirst({
            where: { tenantId, servicePremiumLineId: lineId },
            select: { id: true, storageKey: true, tamanoBytes: true },
          });
          const line = await tx.servicePremiumLine.findFirst({
            where: { tenantId, id: lineId },
            select: { documentSha256: true },
          });
          return document && line ? { document, line } : null;
        });
        if (existing) {
          if (
            existing.document.storageKey !== storageKey ||
            existing.document.tamanoBytes !== sizeBytes ||
            (existing.line.documentSha256 !== null &&
              existing.line.documentSha256 !== sha256)
          ) {
            throw new ConflictException(
              'El documento de prima ya existe con otra huella o almacenamiento.',
            );
          }
          return {
            outcome: 'EXISTING' as const,
            expedienteDocId: existing.document.id,
          };
        }
      }
      throw error;
    }
  }

  private async buildStats(tenantId: string, employeeId: string) {
    const docs = await this.tenantPrisma.execute((tx) =>
      tx.expedienteDoc.findMany({
        where: { tenantId, empleadoId: employeeId, vigente: true },
        select: { categoria: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
    );

    const byCategory: Record<string, number> = {};
    for (const d of docs) {
      byCategory[d.categoria] = (byCategory[d.categoria] ?? 0) + 1;
    }

    return {
      total: docs.length,
      byCategory,
      ultimoDocumento: docs[0]?.createdAt?.toISOString() ?? null,
    };
  }

  private withIntegrityStatus<T extends { sha256?: string | null }>(
    document: T,
  ) {
    const { sha256, ...publicDocument } = document;
    return {
      ...publicDocument,
      integrityStatus: getStorageObjectIntegrityStatus(sha256),
    };
  }
}
