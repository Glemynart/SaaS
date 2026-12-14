import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { CreateGeneratedDocumentDto } from './dto/create-generated-document.dto';
import { GeneratedDocumentQueryDto } from './dto/generated-document-query.dto';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { ExpedienteDocsService } from '../expediente-docs/expediente-docs.service';
import { StorageService } from '../storage/storage.service';
import {
  assertStorageObjectSha256,
  assertStorageObjectSize,
  calculateStorageObjectSha256,
  getStorageObjectIntegrityStatus,
  StorageObjectNotFoundError,
} from '../storage/storage.types';
import { PdfRenderService } from '../pdf-render/pdf-render.service';
import { escapeHtml } from '../pdf-render/template-html';
import { formatNombreCompleto } from '@saas/types';
import { isImmutablePublishedDocumentType } from './document-invariants';
import { getCanonicalGeneratedDocumentStorageKey } from './generated-document-storage-key';

interface ReplacementContext {
  NOMBRE_COMPLETO: string;
  DOCUMENTO: string;
  CARGO: string;
  SALARIO: string;
  TIPO_CONTRATO: string;
  FECHA_INGRESO: string;
  SEDE: string;
  EMPRESA: string;
  NIT: string;
  REPRESENTANTE_LEGAL: string;
  LOGO_EMPRESA: string;
  FIRMA_REPRESENTANTE: string;
}

export interface PdfMaterializationResult {
  id: string;
  pdfStorageKey: string;
  pdfSizeBytes: number;
  pdfSha256: string | null;
  pdfUrl: string;
  materialized: boolean;
}

const TRUSTED_HTML_PLACEHOLDERS = new Set([
  'LOGO_EMPRESA',
  'FIRMA_REPRESENTANTE',
]);

@Injectable()
export class GeneratedDocumentsService {
  private readonly logger = new Logger(GeneratedDocumentsService.name);

  constructor(
    private prisma: PrismaService,
    private readonly tenantPrisma: TenantPrismaService,
    private expedienteDocsService: ExpedienteDocsService,
    private auditService: AuditService,
    private storage: StorageService,
    private pdfRender: PdfRenderService,
  ) {}

  async generate(
    tenantId: string,
    userId: string,
    dto: CreateGeneratedDocumentDto,
  ) {
    const employee = await this.tenantPrisma.execute((prisma) =>
      prisma.empleado.findFirst({
        where: { id: dto.employeeId, tenantId, deletedAt: null },
        include: { sedeRef: { select: { nombre: true } } },
      }),
    );
    if (!employee) {
      throw new NotFoundException('Empleado no encontrado');
    }

    const template = await this.tenantPrisma.execute((prisma) =>
      prisma.documentTemplate.findFirst({
        where: { id: dto.templateId, tenantId, deletedAt: null },
      }),
    );
    if (!template) {
      throw new NotFoundException('Plantilla no encontrada');
    }

    if (!template.activo) {
      throw new BadRequestException('La plantilla seleccionada está inactiva');
    }

    if (template.tipo === 'CONTRACT') {
      throw new BadRequestException(
        'Los documentos CONTRACT deben generarse desde el contrato.',
      );
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (!tenant) {
      throw new NotFoundException('Empresa no encontrada');
    }

    const context: ReplacementContext = {
      NOMBRE_COMPLETO: formatNombreCompleto({
        primerNombre: employee.primerNombre,
        segundoNombre: employee.segundoNombre,
        primerApellido: employee.primerApellido,
        segundoApellido: employee.segundoApellido,
      }),
      DOCUMENTO: `${employee.tipoDocumento} ${employee.cedula}`,
      CARGO: employee.cargo,
      SALARIO: new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }).format(Number(employee.salario)),
      TIPO_CONTRATO: this.formatTipoContrato(employee.tipoContrato),
      FECHA_INGRESO: new Date(employee.fechaIngreso).toLocaleDateString(
        'es-CO',
        {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        },
      ),
      SEDE: employee.sedeRef?.nombre ?? '',
      EMPRESA: tenant.razonSocial ?? tenant.nombre,
      NIT: tenant.nit,
      REPRESENTANTE_LEGAL: tenant.representanteLegal ?? 'No definido',
      LOGO_EMPRESA: tenant.logoUrl
        ? `<img src="${escapeHtml(tenant.logoUrl)}" alt="Logo ${escapeHtml(tenant.nombre)}" style="max-width:200px;height:auto;" />`
        : '',
      FIRMA_REPRESENTANTE: tenant.firmaRepresentanteUrl
        ? `<img src="${escapeHtml(tenant.firmaRepresentanteUrl)}" alt="Firma representante legal" style="max-width:180px;height:auto;" />`
        : '',
    };

    const contenidoFinal = this.replaceVariables(template.contenido, context);

    const data = {
      tenantId,
      employeeId: dto.employeeId,
      templateId: dto.templateId,
      nombre: dto.nombre,
      contenidoFinal,
      tipo: template.tipo,
    };

    if (template.tipo !== 'CERTIFICATION') {
      return this.tenantPrisma.execute((tx) =>
        tx.generatedDocument.create({ data }),
      );
    }

    return this.tenantPrisma.execute(async (tx) => {
      const document = await tx.generatedDocument.create({ data });

      await this.auditService.log(
        {
          tenantId,
          userId,
          action: 'CERTIFICATION_ISSUED',
          entityType: 'GeneratedDocument',
          entityId: document.id,
          metadata: {
            employeeId: dto.employeeId,
            templateId: dto.templateId,
          },
        },
        tx,
      );

      return document;
    });
  }

  async findAll(tenantId: string, query: GeneratedDocumentQueryDto) {
    const { page = 1, limit = 10, search, employeeId, tipo } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.GeneratedDocumentWhereInput = {
      tenantId,
      ...(employeeId && { employeeId }),
      ...(tipo && { tipo }),
    };

    if (search) {
      where.OR = [
        { nombre: { contains: search, mode: 'insensitive' } },
        { contenidoFinal: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [data, total] = await this.tenantPrisma.execute((prisma) =>
      Promise.all([
        prisma.generatedDocument.findMany({
          where,
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
          include: {
            employee: {
              select: {
                id: true,
                primerNombre: true,
                segundoNombre: true,
                primerApellido: true,
                segundoApellido: true,
                cedula: true,
                cargo: true,
                sedeRef: { select: { id: true, nombre: true } },
              },
            },
            template: {
              select: { id: true, nombre: true, tipo: true },
            },
          },
        }),
        prisma.generatedDocument.count({ where }),
      ]),
    );

    return {
      data: data.map((document) => {
        const { pdfSha256, ...publicDocument } = document;
        return {
          ...publicDocument,
          integrityStatus:
            document.pdfStorageKey || document.pdfUrl
              ? getStorageObjectIntegrityStatus(pdfSha256)
              : 'NOT_AVAILABLE',
        };
      }),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(tenantId: string, id: string) {
    const doc = await this.tenantPrisma.execute((prisma) =>
      prisma.generatedDocument.findFirst({
        where: { id, tenantId },
        include: {
          employee: {
            select: {
              id: true,
              primerNombre: true,
              segundoNombre: true,
              primerApellido: true,
              segundoApellido: true,
              cedula: true,
              cargo: true,
              tipoDocumento: true,
              sedeRef: { select: { id: true, nombre: true } },
            },
          },
          template: {
            select: { id: true, nombre: true, tipo: true },
          },
        },
      }),
    );

    if (!doc) {
      throw new NotFoundException('Documento generado no encontrado');
    }

    return doc;
  }

  async getPdfForDownload(tenantId: string, id: string) {
    const doc = await this.tenantPrisma.execute((tx) =>
      tx.generatedDocument.findFirst({
        where: { id, tenantId },
        select: {
          id: true,
          nombre: true,
          pdfStorageKey: true,
          pdfUrl: true,
          pdfSizeBytes: true,
          pdfSha256: true,
        },
      }),
    );

    if (!doc) {
      throw new NotFoundException('Documento generado no encontrado');
    }
    if (!doc.pdfStorageKey && !doc.pdfUrl) {
      throw new NotFoundException('PDF no generado aún');
    }

    const candidates = new Set<string>();
    const canonicalStorageKey = getCanonicalGeneratedDocumentStorageKey(
      tenantId,
      doc.id,
    );
    if (doc.pdfStorageKey === canonicalStorageKey) {
      candidates.add(doc.pdfStorageKey);
    }
    candidates.add(canonicalStorageKey);

    const legacyStorageKey = this.getStorageKeyFromLegacyUrl(doc.pdfUrl);
    if (legacyStorageKey === canonicalStorageKey) {
      candidates.add(legacyStorageKey);
    }

    for (const storageKey of candidates) {
      try {
        const body = await this.storage.getObject(storageKey);
        assertStorageObjectSize(body, doc.pdfSizeBytes);
        assertStorageObjectSha256(body, doc.pdfSha256);
        return { nombre: doc.nombre, body };
      } catch (error) {
        if (!(error instanceof StorageObjectNotFoundError)) throw error;
      }
    }

    throw new NotFoundException('Archivo PDF no encontrado');
  }

  async remove(tenantId: string, id: string) {
    return this.tenantPrisma.execute(async (tx) => {
      const doc = await tx.generatedDocument.findFirst({
        where: { id, tenantId },
        select: { id: true, tipo: true },
      });
      if (!doc) {
        throw new NotFoundException('Documento generado no encontrado');
      }

      const isPublishedCertification =
        doc.tipo === 'CERTIFICATION' &&
        Boolean(
          await tx.expedienteDoc.findFirst({
            where: { tenantId, generatedDocumentId: doc.id },
            select: { id: true },
          }),
        );

      if (
        isImmutablePublishedDocumentType(doc.tipo) &&
        (doc.tipo === 'CONTRACT' || isPublishedCertification)
      ) {
        throw new BadRequestException(
          `Los documentos ${doc.tipo} publicados son inmutables y no se pueden eliminar.`,
        );
      }
      return tx.generatedDocument.delete({ where: { id: doc.id } });
    });
  }

  /**
   * Materializa el snapshot textual ya generado sin consultar empleado,
   * plantilla ni tenant. Es idempotente sobre la clave canónica del documento.
   */
  async materializePdf(
    tenantId: string,
    id: string,
  ): Promise<PdfMaterializationResult> {
    const doc = await this.tenantPrisma.execute((tx) =>
      tx.generatedDocument.findFirst({
        where: { id, tenantId },
        select: {
          id: true,
          tenantId: true,
          contenidoFinal: true,
          pdfStorageKey: true,
          pdfSizeBytes: true,
          pdfSha256: true,
          pdfUrl: true,
          estado: true,
        },
      }),
    );
    if (!doc) {
      throw new NotFoundException('Documento generado no encontrado');
    }

    const storageKey = getCanonicalGeneratedDocumentStorageKey(
      doc.tenantId,
      doc.id,
    );
    const pdfUrl = this.getPdfUrl(storageKey);
    let pdfSizeBytes: number;
    let pdfSha256 = doc.pdfSha256 ?? null;
    let materialized = false;

    if (await this.storage.objectExists(storageKey)) {
      const existingPdf = await this.storage.getObject(storageKey);
      assertStorageObjectSize(existingPdf, doc.pdfSizeBytes);
      pdfSizeBytes = existingPdf.length;
      assertStorageObjectSha256(existingPdf, doc.pdfSha256);
    } else {
      const stored = await this.renderAndStorePdf(
        doc.tenantId,
        doc.id,
        this.buildCanonicalPdfHtml(doc.contenidoFinal),
      );
      pdfSizeBytes = stored.size;
      pdfSha256 = stored.sha256;
      materialized = true;
    }

    if (
      doc.pdfStorageKey !== storageKey ||
      doc.pdfSizeBytes !== pdfSizeBytes ||
      doc.pdfSha256 !== pdfSha256 ||
      doc.pdfUrl !== pdfUrl ||
      doc.estado !== 'MATERIALIZADO'
    ) {
      await this.tenantPrisma.execute((tx) =>
        tx.generatedDocument.update({
          where: { id: doc.id },
          data: {
            pdfStorageKey: storageKey,
            pdfSizeBytes,
            pdfSha256,
            pdfUrl,
            estado: 'MATERIALIZADO',
          },
        }),
      );
    }

    return {
      id: doc.id,
      pdfStorageKey: storageKey,
      pdfSizeBytes,
      pdfSha256,
      pdfUrl,
      materialized,
    };
  }

  async generatePdf(tenantId: string, userId: string, id: string) {
    const documentReference = await this.tenantPrisma.execute((tx) =>
      tx.generatedDocument.findFirst({
        where: { id, tenantId },
        select: { id: true, nombre: true, tipo: true },
      }),
    );
    if (!documentReference) {
      throw new NotFoundException('Documento no encontrado');
    }

    if (documentReference.tipo === 'CONTRACT') {
      throw new BadRequestException(
        'Los documentos CONTRACT deben renderizarse desde el contrato.',
      );
    }

    if (documentReference.tipo === 'CERTIFICATION') {
      const materialized = await this.materializePdf(tenantId, id);
      await this.expedienteDocsService.publishGeneratedDocument(
        tenantId,
        userId,
        documentReference.id,
        materialized,
      );
      return {
        id: documentReference.id,
        pdfUrl: materialized.pdfUrl,
        nombre: documentReference.nombre,
      };
    }

    const doc = await this.findOne(tenantId, id);

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (!tenant) throw new NotFoundException('Empresa no encontrada');

    const html = this.buildPdfHtml(doc.contenidoFinal, tenant, doc.employee);
    const storageKey = getCanonicalGeneratedDocumentStorageKey(tenantId, id);
    const publishedIndexHint = await this.tenantPrisma.execute((tx) =>
      tx.expedienteDoc.findFirst({
        where: { tenantId, generatedDocumentId: id },
        select: { id: true },
      }),
    );
    let renderedPdf: Buffer | undefined;

    // Use preflight reads only as hints. The transaction repeats every check
    // after taking the row lock, but rendering need not hold that lock open.
    if (!publishedIndexHint && !(await this.storage.objectExists(storageKey))) {
      renderedPdf = Buffer.from(await this.pdfRender.renderPdf(html));
    }

    const updated = await this.tenantPrisma.execute(
      async (tx) => {
        // Serialize generation for this document before writing to its canonical
        // storage key. A retry must reuse the published artifact rather than
        // overwrite immutable bytes or create a second expediente index.
        const lockedDocument = await tx.$queryRaw<
          Array<{
            id: string;
            pdfSizeBytes: number | null;
            pdfSha256: string | null;
          }>
        >`
        SELECT "id", "pdfSizeBytes", "pdfSha256"
        FROM "generated_documents"
        WHERE "id" = ${id} AND "tenantId" = ${tenantId}
        FOR UPDATE
      `;
        if (lockedDocument.length === 0) {
          throw new NotFoundException('Documento no encontrado');
        }

        const existingExpedienteDoc = await tx.expedienteDoc.findFirst({
          where: { tenantId, generatedDocumentId: id },
          select: { storageKey: true },
        });
        if (existingExpedienteDoc) {
          if (
            !(await this.storage.objectExists(existingExpedienteDoc.storageKey))
          ) {
            throw new ConflictException(
              'El PDF publicado no está disponible y requiere una reparación controlada.',
            );
          }

          const pdfUrl = this.getPdfUrl(existingExpedienteDoc.storageKey);
          await this.auditService.log(
            {
              tenantId,
              userId,
              action: 'PDF_GENERATE',
              entityType: 'GeneratedDocument',
              entityId: documentReference.id,
              metadata: { pdfUrl },
            },
            tx,
          );

          return {
            id: documentReference.id,
            tenantId,
            pdfUrl,
            nombre: documentReference.nombre,
          };
        }

        const pdfUrl = this.getPdfUrl(storageKey);
        let pdfSizeBytes: number;
        let pdfSha256: string | null;

        // A previous attempt may have stored the canonical object before its
        // database transaction failed. Reuse that artifact on retry instead
        // of overwriting it with a newly rendered PDF.
        if (await this.storage.objectExists(storageKey)) {
          const existingPdf = await this.storage.getObject(storageKey);
          assertStorageObjectSize(existingPdf, lockedDocument[0].pdfSizeBytes);
          pdfSizeBytes = existingPdf.length;
          pdfSha256 = lockedDocument[0].pdfSha256;
          assertStorageObjectSha256(existingPdf, pdfSha256);
        } else {
          // A concurrent cleanup can invalidate the preflight hint. Render on
          // demand in that exceptional case rather than writing an empty PDF.
          const pdfBuffer =
            renderedPdf ?? Buffer.from(await this.pdfRender.renderPdf(html));
          const stored = await this.storePdfBuffer(tenantId, id, pdfBuffer);
          pdfSizeBytes = stored.size;
          pdfSha256 = stored.sha256;
        }

        const result = await tx.generatedDocument.update({
          where: { id },
          data: {
            pdfStorageKey: storageKey,
            pdfSizeBytes,
            pdfSha256,
            pdfUrl,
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

        await this.expedienteDocsService.createFromGeneratedDoc(
          result.tenantId,
          result.id,
          result.employeeId,
          result.nombre,
          result.tipo,
          { key: storageKey, size: pdfSizeBytes, sha256: pdfSha256 },
          tx,
          result.contratoId,
        );
        await this.auditService.log(
          {
            tenantId: result.tenantId,
            userId,
            action: 'PDF_GENERATE',
            entityType: 'GeneratedDocument',
            entityId: result.id,
            metadata: { pdfUrl: result.pdfUrl },
          },
          tx,
        );

        return result;
      },
      { maxWait: 10_000, timeout: 30_000 },
    );

    return { id: updated.id, pdfUrl: updated.pdfUrl, nombre: updated.nombre };
  }

  private buildPdfHtml(
    content: string,
    tenant: {
      razonSocial: string | null;
      nombre: string;
      logoUrl: string | null;
    },
    employee: {
      primerNombre: string;
      segundoNombre: string | null;
      primerApellido: string;
      segundoApellido: string | null;
      cedula: string;
    },
  ) {
    const backendUrl = process.env.BACKEND_URL ?? 'http://localhost:4000';
    const logoHtml = tenant.logoUrl
      ? `<img src="${escapeHtml(`${backendUrl}${tenant.logoUrl}`)}" alt="${escapeHtml(tenant.nombre)}" />`
      : '';
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; font-size: 12pt; line-height: 1.7; color: #1a1a1a; padding: 0; }
  .header { border-bottom: 2px solid #2563eb; padding-bottom: 16px; margin-bottom: 32px; display: flex; align-items: center; gap: 20px; }
  .header img { max-width: 160px; max-height: 64px; object-fit: contain; }
  .header-info { flex: 1; }
  .header-info h1 { font-size: 14pt; margin: 0 0 4px 0; color: #2563eb; }
  .header-info p { font-size: 9pt; color: #666; margin: 0; }
  h2 { font-size: 14pt; font-weight: 700; margin: 24px 0 8px 0; }
  h3 { font-size: 12pt; font-weight: 600; margin: 16px 0 6px 0; }
  p { margin: 4px 0; }
  ul, ol { padding-left: 24px; margin: 8px 0; }
  li { margin: 3px 0; }
  blockquote { border-left: 3px solid #e5e7eb; padding-left: 16px; margin: 12px 0; color: #666; font-style: italic; }
  hr { border: none; border-top: 1px solid #e5e7eb; margin: 16px 0; }
  strong { font-weight: 600; }
  img { max-width: 100%; height: auto; }
  .footer { margin-top: 48px; padding-top: 16px; border-top: 1px solid #e5e7eb; font-size: 8pt; color: #999; text-align: center; }
  .footer p { margin: 2px 0; }
</style>
</head>
<body>
  <div class="header">
    ${logoHtml}
    <div class="header-info">
      <h1>${escapeHtml(tenant.razonSocial ?? tenant.nombre)}</h1>
      <p>Documento generado para: ${escapeHtml(formatNombreCompleto({ primerNombre: employee.primerNombre, segundoNombre: employee.segundoNombre, primerApellido: employee.primerApellido, segundoApellido: employee.segundoApellido }))} — ${escapeHtml(employee.cedula)}</p>
    </div>
  </div>
  ${content}
  <div class="footer">
    <p>Este documento es un snapshot generado automáticamente por La Oficina Nítida.</p>
    <p>Los datos reflejan el estado al momento de la generación.</p>
  </div>
</body>
</html>`;
  }

  private buildCanonicalPdfHtml(content: string): string {
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; font-size: 12pt; line-height: 1.7; color: #1a1a1a; }
  h2 { font-size: 14pt; font-weight: 700; margin: 24px 0 8px 0; }
  h3 { font-size: 12pt; font-weight: 600; margin: 16px 0 6px 0; }
  p { margin: 4px 0; }
  ul, ol { padding-left: 24px; margin: 8px 0; }
  li { margin: 3px 0; }
  blockquote { border-left: 3px solid #e5e7eb; padding-left: 16px; margin: 12px 0; color: #666; font-style: italic; }
  hr { border: none; border-top: 1px solid #e5e7eb; margin: 16px 0; }
  strong { font-weight: 600; }
  img { max-width: 100%; height: auto; }
</style>
</head>
<body>
  ${content}
</body>
</html>`;
  }

  private async renderAndStorePdf(
    tenantId: string,
    documentId: string,
    html: string,
  ) {
    const pdfBuffer = Buffer.from(await this.pdfRender.renderPdf(html));
    return this.storePdfBuffer(tenantId, documentId, pdfBuffer);
  }

  private async storePdfBuffer(
    tenantId: string,
    documentId: string,
    pdfBuffer: Buffer,
  ) {
    const sha256 = calculateStorageObjectSha256(pdfBuffer);
    const storageKey = getCanonicalGeneratedDocumentStorageKey(
      tenantId,
      documentId,
    );
    const stored = await this.storage.putObject({
      key: storageKey,
      body: pdfBuffer,
      contentType: 'application/pdf',
    });

    return {
      ...stored,
      storageKey,
      pdfUrl: this.getPdfUrl(storageKey),
      sha256,
    };
  }

  private getPdfUrl(storageKey: string): string {
    return `/uploads/${storageKey}`;
  }

  private getStorageKeyFromLegacyUrl(pdfUrl: string | null): string | null {
    const prefix = '/uploads/';
    if (!pdfUrl?.startsWith(prefix)) return null;

    const storageKey = pdfUrl.slice(prefix.length);
    return storageKey || null;
  }

  private replaceVariables(
    template: string,
    context: ReplacementContext,
  ): string {
    let result = template;
    for (const [key, value] of Object.entries(context)) {
      result = result.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), () =>
        TRUSTED_HTML_PLACEHOLDERS.has(key)
          ? String(value)
          : escapeHtml(String(value)),
      );
    }
    return result;
  }

  private formatTipoContrato(tipo: string): string {
    const labels: Record<string, string> = {
      TERMINO_FIJO: 'Término Fijo',
      TERMINO_INDEFINIDO: 'Término Indefinido',
      OBRA_LABOR: 'Obra o Labor',
      APRENDIZAJE: 'Aprendizaje',
      PRESTACION_SERVICIOS: 'Prestación de Servicios',
    };
    return labels[tipo] ?? tipo.replace(/_/g, ' ');
  }
}
