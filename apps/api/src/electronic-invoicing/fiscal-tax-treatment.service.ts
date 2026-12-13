import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EstadoFacturaElectronica,
  ProductTaxDecisionAction,
  TaxAuthorityCapability,
  TaxAuthorityEvidenceKind,
  type Prisma,
} from '@prisma/client';
import type { ElectronicInvoicePreparationLineTaxTreatmentStatusV1 } from '@saas/types';
import { AuditService } from '../audit/audit.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { computeProductTaxDeclarationContentHash } from '../billing/product-tax-declaration-content-hash';
import { TaxAuthorityCapabilityService } from '../billing/tax-authority-capability.service';
import { ApplyFiscalTaxTreatmentDto } from './dto/apply-fiscal-tax-treatment.dto';
import {
  computeBillingInvoiceSnapshotHash,
  ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION,
  type PreparationInvoiceSource,
} from './domain/electronic-invoice-preparation-draft';

type PersistedDraftLineIdentity = {
  id: string;
  productServiceId: string | null;
  descripcion: string;
  unidad: string | null;
  cantidad: Prisma.Decimal;
  valorUnitario: Prisma.Decimal;
  descuento: Prisma.Decimal;
  porcentajeImpuesto: Prisma.Decimal | null;
  subtotal: Prisma.Decimal;
  impuestos: Prisma.Decimal;
  total: Prisma.Decimal;
  productoSnapshot: Prisma.JsonValue | null;
};

export function isExactPersistedDraftBillingSource(input: {
  tenantId: string;
  billingInvoiceId: string;
  expectedBillingSnapshotHash: string;
  expectedLineCount: number | null;
  source: PreparationInvoiceSource;
  persistedLines: readonly PersistedDraftLineIdentity[];
}): boolean {
  const { source, persistedLines } = input;
  if (
    source.tenantId !== input.tenantId ||
    source.id !== input.billingInvoiceId ||
    computeBillingInvoiceSnapshotHash(input.tenantId, source) !==
      input.expectedBillingSnapshotHash ||
    !input.expectedLineCount ||
    source.lines.length !== input.expectedLineCount ||
    persistedLines.length !== input.expectedLineCount
  ) {
    return false;
  }

  const expected = new Map(source.lines.map((line) => [line.id, line]));
  if (expected.size !== source.lines.length || expected.has('')) return false;
  const represented = new Set<string>();
  for (const line of persistedLines) {
    const snapshot = line.productoSnapshot;
    if (
      snapshot === null ||
      typeof snapshot !== 'object' ||
      Array.isArray(snapshot) ||
      snapshot.source !== 'BILLING_FROZEN_LINE' ||
      snapshot.sourceHash !== input.expectedBillingSnapshotHash ||
      typeof snapshot.sourceBillingLineId !== 'string' ||
      snapshot.sourceBillingLineId.length === 0 ||
      represented.has(snapshot.sourceBillingLineId)
    ) {
      return false;
    }
    const billingLine = expected.get(snapshot.sourceBillingLineId);
    if (!billingLine || !matchesPersistedBillingLine(line, billingLine)) {
      return false;
    }
    represented.add(snapshot.sourceBillingLineId);
  }
  return represented.size === expected.size;
}

function matchesPersistedBillingLine(
  persisted: PersistedDraftLineIdentity,
  source: PreparationInvoiceSource['lines'][number],
): boolean {
  const snapshot = persisted.productoSnapshot;
  if (
    snapshot === null ||
    typeof snapshot !== 'object' ||
    Array.isArray(snapshot) ||
    persisted.productServiceId !== source.productServiceId ||
    persisted.descripcion !== source.description ||
    persisted.cantidad.toFixed(3) !== source.quantity ||
    persisted.valorUnitario.toFixed(2) !== source.unitPrice ||
    persisted.subtotal.toFixed(2) !== source.subtotal ||
    source.taxRate === null ||
    persisted.porcentajeImpuesto?.toFixed(2) !== source.taxRate ||
    source.taxes === null ||
    persisted.impuestos.toFixed(2) !== source.taxes ||
    persisted.descuento.toFixed(2) !== '0.00' ||
    persisted.subtotal.plus(persisted.impuestos).toFixed(2) !==
      persisted.total.toFixed(2) ||
    !isMatchingCommercialUnitSnapshot(snapshot.commercialUnit, source)
  ) {
    return false;
  }

  const unitResolution = snapshot.fiscalUnitResolution;
  if (
    !unitResolution ||
    typeof unitResolution !== 'object' ||
    Array.isArray(unitResolution)
  ) {
    return false;
  }
  if (unitResolution.status === 'RESOLVED') {
    const reference = unitResolution.reference;
    return (
      !!reference &&
      typeof reference === 'object' &&
      !Array.isArray(reference) &&
      'code' in reference &&
      typeof reference.code === 'string' &&
      persisted.unidad === reference.code
    );
  }
  return persisted.unidad === null;
}

function isMatchingCommercialUnitSnapshot(
  value: Prisma.JsonValue | undefined,
  source: PreparationInvoiceSource['lines'][number],
): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const expectedSource =
    source.commercialUnitSource ?? 'NOT_CAPTURED_HISTORICALLY';
  const expectedCapturedAt =
    source.commercialUnitCapturedAt?.toISOString() ?? null;
  return (
    value.value === source.commercialUnitSnapshot &&
    value.source === expectedSource &&
    value.capturedAt === expectedCapturedAt
  );
}

async function loadBillingSnapshot(
  tx: Prisma.TransactionClient,
  tenantId: string,
  billingInvoiceId: string,
): Promise<PreparationInvoiceSource | null> {
  const invoice = await tx.invoice.findFirst({
    where: { id: billingInvoiceId, tenantId },
    select: {
      id: true,
      tenantId: true,
      numero: true,
      status: true,
      fechaEmision: true,
      fechaVencimiento: true,
      subtotal: true,
      impuestos: true,
      total: true,
      customerId: true,
      terceroId: true,
      customerRazonSocialSnapshot: true,
      customerNitSnapshot: true,
      terceroRazonSocialSnapshot: true,
      terceroTipoDocumentoSnapshot: true,
      terceroTipoPersonaSnapshot: true,
      terceroNumeroDocumentoSnapshot: true,
      terceroDigitoVerificacionSnapshot: true,
      terceroDireccionFiscalSnapshot: true,
      terceroMunicipioFiscalIdSnapshot: true,
      terceroMunicipioFiscalCodigoDaneSnapshot: true,
      terceroMunicipioFiscalNombreSnapshot: true,
      terceroDepartamentoFiscalCodigoDaneSnapshot: true,
      terceroDepartamentoFiscalSnapshot: true,
      terceroCatalogoMunicipioFiscalIdSnapshot: true,
      terceroCatalogoMunicipioFiscalVersionSnapshot: true,
      terceroUbicacionFiscalOrigenSnapshot: true,
      terceroUbicacionFiscalCapturadaEnSnapshot: true,
      items: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          productServiceId: true,
          descripcion: true,
          cantidad: true,
          valorUnitario: true,
          subtotal: true,
          porcentajeImpuesto: true,
          valorImpuesto: true,
          unidadComercialSnapshot: true,
          unidadComercialSource: true,
          unidadComercialCapturedAt: true,
          fiscalUnitCandidateSnapshot: true,
          fiscalUnitSelectionSource: true,
          fiscalUnitCapturedAt: true,
        },
      },
    },
  });
  if (!invoice || invoice.tenantId !== tenantId) return null;
  return {
    id: invoice.id,
    tenantId: invoice.tenantId,
    number: invoice.numero,
    status: invoice.status,
    commercialIssuedAt: invoice.fechaEmision.toISOString(),
    commercialDueDate:
      invoice.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
    subtotal: invoice.subtotal.toFixed(2),
    taxes: invoice.impuestos.toFixed(2),
    total: invoice.total.toFixed(2),
    customerId: invoice.customerId,
    thirdPartyId: invoice.terceroId,
    customerLegalNameSnapshot: invoice.customerRazonSocialSnapshot,
    customerTaxIdSnapshot: invoice.customerNitSnapshot,
    thirdPartyLegalNameSnapshot: invoice.terceroRazonSocialSnapshot,
    thirdPartyDocumentTypeSnapshot: invoice.terceroTipoDocumentoSnapshot,
    thirdPartyPersonTypeSnapshot: invoice.terceroTipoPersonaSnapshot,
    thirdPartyDocumentNumberSnapshot: invoice.terceroNumeroDocumentoSnapshot,
    thirdPartyVerificationDigitSnapshot:
      invoice.terceroDigitoVerificacionSnapshot,
    thirdPartyFiscalAddressSnapshot: invoice.terceroDireccionFiscalSnapshot,
    thirdPartyFiscalMunicipalityIdSnapshot:
      invoice.terceroMunicipioFiscalIdSnapshot,
    thirdPartyFiscalMunicipalityDaneCodeSnapshot:
      invoice.terceroMunicipioFiscalCodigoDaneSnapshot,
    thirdPartyFiscalMunicipalityNameSnapshot:
      invoice.terceroMunicipioFiscalNombreSnapshot,
    thirdPartyFiscalDepartmentDaneCodeSnapshot:
      invoice.terceroDepartamentoFiscalCodigoDaneSnapshot,
    thirdPartyFiscalDepartmentNameSnapshot:
      invoice.terceroDepartamentoFiscalSnapshot,
    thirdPartyFiscalMunicipalityCatalogIdSnapshot:
      invoice.terceroCatalogoMunicipioFiscalIdSnapshot,
    thirdPartyFiscalMunicipalityCatalogVersionSnapshot:
      invoice.terceroCatalogoMunicipioFiscalVersionSnapshot,
    thirdPartyFiscalLocationSourceSnapshot:
      invoice.terceroUbicacionFiscalOrigenSnapshot,
    thirdPartyFiscalLocationCapturedAtSnapshot:
      invoice.terceroUbicacionFiscalCapturadaEnSnapshot?.toISOString() ?? null,
    lines: invoice.items.map((item) => ({
      id: item.id,
      productServiceId: item.productServiceId,
      description: item.descripcion,
      commercialUnitSnapshot: item.unidadComercialSnapshot,
      commercialUnitSource: parseUnitCaptureSource(item.unidadComercialSource),
      commercialUnitCapturedAt: item.unidadComercialCapturedAt,
      fiscalUnitCandidateSnapshot: item.fiscalUnitCandidateSnapshot,
      fiscalUnitSelectionSource: parseUnitCaptureSource(
        item.fiscalUnitSelectionSource,
      ),
      fiscalUnitCapturedAt: item.fiscalUnitCapturedAt,
      quantity: item.cantidad.toFixed(3),
      unitPrice: item.valorUnitario.toFixed(2),
      subtotal: item.subtotal.toFixed(2),
      taxRate: item.porcentajeImpuesto?.toFixed(2) ?? null,
      taxes: item.valorImpuesto?.toFixed(2) ?? null,
    })),
  };
}

function day(value: Date | null): string | null {
  return value?.toISOString().slice(0, 10) ?? null;
}

function parseUnitCaptureSource(
  value: string | null,
): 'PRODUCT_DEFAULT' | 'INVOICE_LINE_OVERRIDE' | 'NOT_SELECTED' | null {
  return value === 'PRODUCT_DEFAULT' ||
    value === 'INVOICE_LINE_OVERRIDE' ||
    value === 'NOT_SELECTED'
    ? value
    : null;
}

function parsePreparationEnvironment(
  value: string | undefined,
): 'HABILITACION' | 'PRODUCCION' {
  if (value === 'HABILITACION' || value === 'PRODUCCION') return value;
  throw new BadRequestException(
    'El ambiente debe ser HABILITACION o PRODUCCION.',
  );
}

@Injectable()
export class FiscalTaxTreatmentService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly capabilities: TaxAuthorityCapabilityService,
    private readonly audit: AuditService,
  ) {}

  async readDraftLineStatus(
    userId: string,
    billingInvoiceId: string,
    environmentInput: string | undefined,
  ): Promise<ElectronicInvoicePreparationLineTaxTreatmentStatusV1> {
    const environment = parsePreparationEnvironment(environmentInput);
    return this.tenantPrisma.execute(async (tx, context) => {
      if (context.userId !== userId) {
        throw new ForbiddenException(
          'El actor no coincide con la identidad autenticada.',
        );
      }
      const canConsult = await this.capabilities.has(
        tx,
        context.tenantId,
        userId,
        TaxAuthorityCapability.CONSULT_PROPOSALS,
      );
      const canApply = await this.capabilities.has(
        tx,
        context.tenantId,
        userId,
        TaxAuthorityCapability.APPLY_TREATMENT,
      );
      const access = { canConsult, canApply };
      const base = {
        contractVersion:
          'electronic-invoice-preparation-line-tax-treatment/v1' as const,
        billingInvoiceId,
        environment,
        preparationStatus: 'INCOMPLETE' as const,
        finalIssuanceAuthorization: 'NOT_AUTHORIZED' as const,
        access,
      };
      if (!canConsult) {
        return { ...base, draftStatus: 'NOT_AVAILABLE', lines: [] };
      }

      const consultGrantId = await this.capabilities.require(
        tx,
        context.tenantId,
        userId,
        TaxAuthorityCapability.CONSULT_PROPOSALS,
      );
      const current = await tx.electronicInvoicePreparationCurrent.findUnique({
        where: {
          tenantId_billingInvoiceId_environment: {
            tenantId: context.tenantId,
            billingInvoiceId,
            environment,
          },
        },
        select: { currentDraftId: true },
      });
      if (!current) {
        return { ...base, draftStatus: 'NOT_PERSISTED', lines: [] };
      }
      const draft = await tx.facturaElectronica.findFirst({
        where: {
          id: current.currentDraftId,
          tenantId: context.tenantId,
          billingInvoiceId,
          ambientePreparacion: environment,
          versionBorradorPreparacion:
            ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION,
          estado: EstadoFacturaElectronica.BORRADOR,
        },
        select: {
          id: true,
          hashOrigenPreparacion: true,
          lineasBorradorEsperadas: true,
          lineas: {
            select: {
              id: true,
              productServiceId: true,
              descripcion: true,
              unidad: true,
              cantidad: true,
              valorUnitario: true,
              descuento: true,
              porcentajeImpuesto: true,
              subtotal: true,
              impuestos: true,
              total: true,
              productoSnapshot: true,
            },
          },
        },
      });
      if (!draft) {
        return { ...base, draftStatus: 'NOT_PERSISTED', lines: [] };
      }

      const sourceHash = draft.hashOrigenPreparacion;
      if (
        !sourceHash ||
        !/^[a-f0-9]{64}$/.test(sourceHash) ||
        !draft.lineasBorradorEsperadas ||
        draft.lineas.length !== draft.lineasBorradorEsperadas
      ) {
        throw new ConflictException(
          'Las líneas persistidas no cumplen el contrato del borrador; se oculta el estado fiscal hasta su conciliación.',
        );
      }
      const billingSource = await loadBillingSnapshot(
        tx,
        context.tenantId,
        billingInvoiceId,
      );
      if (
        !billingSource ||
        !isExactPersistedDraftBillingSource({
          tenantId: context.tenantId,
          billingInvoiceId,
          expectedBillingSnapshotHash: sourceHash,
          expectedLineCount: draft.lineasBorradorEsperadas,
          source: billingSource,
          persistedLines: draft.lineas,
        })
      ) {
        throw new ConflictException(
          'El borrador no coincide exactamente con las líneas congeladas de la factura origen.',
        );
      }
      const seenSourceLineIds = new Set<string>();
      const lines = await Promise.all(
        draft.lineas.map(async (line) => {
          const snapshot = line.productoSnapshot;
          if (
            !snapshot ||
            typeof snapshot !== 'object' ||
            Array.isArray(snapshot) ||
            snapshot.source !== 'BILLING_FROZEN_LINE' ||
            snapshot.sourceHash !== sourceHash ||
            typeof snapshot.sourceBillingLineId !== 'string' ||
            snapshot.sourceBillingLineId.length === 0 ||
            seenSourceLineIds.has(snapshot.sourceBillingLineId)
          ) {
            throw new ConflictException(
              'La identidad del snapshot comercial de una línea requiere conciliación.',
            );
          }
          seenSourceLineIds.add(snapshot.sourceBillingLineId);
          const [captured] = await tx.$queryRaw<
            {
              decisionId: string;
              declarationId: string;
              declarationVersion: number;
              declarationHash: string;
              applicableOn: Date;
              snapshotHash: string;
            }[]
          >`
            SELECT "decisionId", "declarationId", "declarationVersion",
                   "declarationHash", "applicableOn", "snapshotHash"
              FROM audit_private.read_fiscal_tax_treatment_status(
                ${context.tenantId}, ${line.id}, ${consultGrantId}
              )
          `;
          return {
            electronicInvoiceLineId: line.id,
            sourceBillingLineId: snapshot.sourceBillingLineId,
            productServiceId: line.productServiceId,
            treatment: captured
              ? {
                  status: 'CAPTURED' as const,
                  decisionId: captured.decisionId,
                  declarationId: captured.declarationId,
                  declarationVersion: captured.declarationVersion,
                  declarationHash: captured.declarationHash.trim(),
                  applicableOn: day(captured.applicableOn)!,
                  snapshotHash: captured.snapshotHash.trim(),
                }
              : { status: 'NOT_CAPTURED' as const },
          };
        }),
      );
      return { ...base, draftStatus: 'PERSISTED', lines };
    });
  }

  async apply(userId: string, lineId: string, dto: ApplyFiscalTaxTreatmentDto) {
    return this.tenantPrisma.execute(async (tx, context) => {
      if (context.userId !== userId) {
        throw new ForbiddenException(
          'El actor no coincide con la identidad autenticada.',
        );
      }
      const applicationGrantId = await this.capabilities.require(
        tx,
        context.tenantId,
        userId,
        TaxAuthorityCapability.APPLY_TREATMENT,
      );
      const [candidate] = await tx.$queryRaw<
        {
          lineId: string;
          draftId: string;
          billingInvoiceId: string | null;
          environment: string | null;
        }[]
      >`
        SELECT line."id" AS "lineId", invoice."id" AS "draftId",
               invoice."billingInvoiceId", invoice."ambientePreparacion" AS "environment"
          FROM "lineas_facturas_electronicas" AS line
          JOIN "facturas_electronicas" AS invoice
            ON invoice."id" = line."facturaElectronicaId"
           AND invoice."tenantId" = line."tenantId"
         WHERE line."id" = ${lineId}
           AND line."tenantId" = ${context.tenantId}
      `;
      if (!candidate)
        throw new NotFoundException(
          'La línea de factura electrónica no existe.',
        );
      if (
        !candidate.billingInvoiceId ||
        (candidate.environment !== 'HABILITACION' &&
          candidate.environment !== 'PRODUCCION')
      ) {
        throw new ConflictException(
          'El tratamiento solo se puede capturar en un borrador de preparación persistido y etiquetado.',
        );
      }

      // Draft replacement uses the same Billing → current-pointer lock order.
      // Taking both locks before the line/document prevents a concurrent
      // replacement from superseding this draft between validation and insert.
      const [lockedBillingInvoice] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "invoices"
         WHERE "id" = ${candidate.billingInvoiceId}
           AND "tenantId" = ${context.tenantId}
         FOR UPDATE
      `;
      if (!lockedBillingInvoice) {
        throw new NotFoundException('Factura origen no encontrada.');
      }
      const [current] = await tx.$queryRaw<{ currentDraftId: string }[]>`
        SELECT "currentDraftId"
          FROM "electronic_invoice_preparation_currents"
         WHERE "tenantId" = ${context.tenantId}
           AND "billingInvoiceId" = ${candidate.billingInvoiceId}
           AND "environment" = ${candidate.environment}::"AmbienteEmisorElectronico"
         FOR UPDATE
      `;
      if (current?.currentDraftId !== candidate.draftId) {
        throw new ConflictException(
          'El tratamiento sólo se puede consultar o aplicar en la revisión fiscal actual.',
        );
      }

      const [lockedLine] = await tx.$queryRaw<{ id: string }[]>`
        SELECT line."id"
          FROM "lineas_facturas_electronicas" AS line
          JOIN "facturas_electronicas" AS invoice
            ON invoice."id" = line."facturaElectronicaId"
           AND invoice."tenantId" = line."tenantId"
         WHERE line."id" = ${lineId}
           AND line."tenantId" = ${context.tenantId}
           AND invoice."id" = ${candidate.draftId}
           AND invoice."billingInvoiceId" = ${candidate.billingInvoiceId}
           AND invoice."ambientePreparacion" = ${candidate.environment}::"AmbienteEmisorElectronico"
         FOR UPDATE OF line, invoice
      `;
      if (!lockedLine)
        throw new NotFoundException(
          'La línea de factura electrónica no existe.',
        );

      const line = await tx.lineaFacturaElectronica.findFirst({
        where: { id: lineId, tenantId: context.tenantId },
        include: {
          facturaElectronica: {
            select: {
              estado: true,
              id: true,
              billingInvoiceId: true,
              ambientePreparacion: true,
              versionBorradorPreparacion: true,
              hashOrigenPreparacion: true,
              lineasBorradorEsperadas: true,
            },
          },
        },
      });
      if (!line)
        throw new NotFoundException(
          'La línea de factura electrónica no existe.',
        );
      if (
        line.facturaElectronica.id !== candidate.draftId ||
        line.facturaElectronica.billingInvoiceId !==
          candidate.billingInvoiceId ||
        line.facturaElectronica.ambientePreparacion !== candidate.environment
      ) {
        throw new ConflictException(
          'La identidad de la línea fiscal cambió durante la validación.',
        );
      }
      if (
        line.facturaElectronica.estado !== EstadoFacturaElectronica.BORRADOR
      ) {
        throw new ConflictException(
          'El tratamiento solo se puede fijar en un borrador no numerado.',
        );
      }
      if (
        line.facturaElectronica.versionBorradorPreparacion !==
          ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION ||
        !line.facturaElectronica.billingInvoiceId ||
        !line.facturaElectronica.ambientePreparacion
      ) {
        throw new ConflictException(
          'El tratamiento solo se puede capturar en un borrador de preparación persistido y etiquetado.',
        );
      }
      const billingInvoiceId = line.facturaElectronica.billingInvoiceId;
      const billingSnapshotHash = line.facturaElectronica.hashOrigenPreparacion;
      if (!billingInvoiceId || !billingSnapshotHash) {
        throw new ConflictException(
          'El borrador no conserva la identidad de su factura origen.',
        );
      }
      const billingSource = await loadBillingSnapshot(
        tx,
        context.tenantId,
        billingInvoiceId,
      );
      const persistedDraftLines = await tx.lineaFacturaElectronica.findMany({
        where: {
          tenantId: context.tenantId,
          facturaElectronicaId: line.facturaElectronica.id,
        },
        select: {
          id: true,
          productServiceId: true,
          descripcion: true,
          unidad: true,
          cantidad: true,
          valorUnitario: true,
          descuento: true,
          porcentajeImpuesto: true,
          subtotal: true,
          impuestos: true,
          total: true,
          productoSnapshot: true,
        },
      });
      if (
        !billingSource ||
        !isExactPersistedDraftBillingSource({
          tenantId: context.tenantId,
          billingInvoiceId,
          expectedBillingSnapshotHash: billingSnapshotHash,
          expectedLineCount: line.facturaElectronica.lineasBorradorEsperadas,
          source: billingSource,
          persistedLines: persistedDraftLines,
        }) ||
        !persistedDraftLines.some((draftLine) => draftLine.id === line.id)
      ) {
        throw new ConflictException(
          'La línea no corresponde exactamente al snapshot de la factura origen del borrador.',
        );
      }
      const sourceSnapshot: unknown = line.productoSnapshot;
      if (
        !sourceSnapshot ||
        typeof sourceSnapshot !== 'object' ||
        Array.isArray(sourceSnapshot) ||
        !('source' in sourceSnapshot) ||
        sourceSnapshot.source !== 'BILLING_FROZEN_LINE' ||
        !('sourceHash' in sourceSnapshot) ||
        sourceSnapshot.sourceHash !==
          line.facturaElectronica.hashOrigenPreparacion ||
        !('sourceBillingLineId' in sourceSnapshot) ||
        typeof sourceSnapshot.sourceBillingLineId !== 'string' ||
        sourceSnapshot.sourceBillingLineId.length === 0
      ) {
        throw new ConflictException(
          'La línea no conserva la identidad íntegra del snapshot comercial del borrador.',
        );
      }
      if (!line.productServiceId) {
        throw new ConflictException(
          'La línea no está vinculada a un producto o servicio del tenant.',
        );
      }
      const productLock = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "product_services"
        WHERE "id" = ${line.productServiceId} AND "tenantId" = ${context.tenantId}
        FOR UPDATE
      `;
      if (!productLock[0])
        throw new NotFoundException('El producto de la línea no existe.');

      const decision = await tx.productTaxDecision.findFirst({
        where: {
          id: dto.decisionId,
          tenantId: context.tenantId,
          productServiceId: line.productServiceId,
          action: ProductTaxDecisionAction.APPROVE,
        },
        include: {
          declaration: {
            include: { components: { orderBy: { position: 'asc' } } },
          },
        },
      });
      if (!decision || !decision.applicabilityEvidenceId) {
        throw new ConflictException(
          'No existe una aprobación aplicable al producto de esta línea.',
        );
      }
      if (decision.applicabilityEvidenceId !== dto.applicabilityEvidenceId) {
        throw new ConflictException(
          'La evidencia no coincide con la decisión aprobada.',
        );
      }
      const latest = await tx.productTaxDecision.findFirst({
        where: {
          tenantId: context.tenantId,
          declarationId: decision.declarationId,
        },
        orderBy: { sequence: 'desc' },
        select: { id: true, action: true, validFrom: true, validUntil: true },
      });
      if (
        latest?.id !== decision.id ||
        latest.action !== ProductTaxDecisionAction.APPROVE
      ) {
        throw new ConflictException('La aprobación fue revocada o sustituida.');
      }

      const applicableDay = dto.applicableOn;
      const decisionFrom = day(decision.validFrom);
      const decisionUntil = day(decision.validUntil);
      const declarationFrom = day(decision.declaration.declaredEffectiveFrom);
      const declarationUntil = day(decision.declaration.declaredEffectiveTo);
      if (
        !decisionFrom ||
        applicableDay < decisionFrom ||
        (decisionUntil && applicableDay > decisionUntil) ||
        (declarationFrom && applicableDay < declarationFrom) ||
        (declarationUntil && applicableDay > declarationUntil)
      ) {
        throw new ConflictException(
          'La decisión no está vigente para la fecha de aplicabilidad.',
        );
      }
      const evidence = await tx.taxAuthorityEvidence.findFirst({
        where: {
          id: dto.applicabilityEvidenceId,
          tenantId: context.tenantId,
          kind: TaxAuthorityEvidenceKind.TAX_APPLICABILITY,
        },
        select: { id: true },
      });
      if (!evidence)
        throw new ConflictException(
          'La evidencia de aplicabilidad no está disponible.',
        );

      const declaration = decision.declaration;
      if (!declaration.contentHash) {
        throw new ConflictException(
          'No se puede crear un snapshot desde una versión sin hash.',
        );
      }
      const computedHash = computeProductTaxDeclarationContentHash({
        tenantId: declaration.tenantId,
        productServiceId: declaration.productServiceId,
        version: declaration.version,
        actorId: declaration.actorId,
        declaredEffectiveFrom: day(declaration.declaredEffectiveFrom),
        declaredEffectiveTo: day(declaration.declaredEffectiveTo),
        components: declaration.components.map((component) => ({
          position: component.position,
          componentKind: component.componentKind,
          referenceSystem: component.referenceSystem,
          referenceCode: component.referenceCode,
          referenceLabelSnapshot: component.referenceLabelSnapshot,
          sourceLabel: component.sourceLabel,
          sourceVersion: component.sourceVersion,
          sourceReference: component.sourceReference,
          declaredRate: component.declaredRate?.toFixed(4) ?? null,
        })),
      });
      if (
        computedHash !== declaration.contentHash ||
        computedHash !== decision.declarationHash
      ) {
        throw new ConflictException(
          'El contenido aprobado no coincide con el hash actual de la propuesta.',
        );
      }

      // MATIAS references are provider mappings, not fiscal treatment. They
      // remain separately stored and are deliberately excluded from this snapshot.
      const componentsSnapshot = declaration.components
        .filter((component) => component.referenceSystem !== 'MATIAS')
        .map((component) => ({
          position: component.position,
          componentKind: component.componentKind,
          referenceSystem: component.referenceSystem,
          referenceCode: component.referenceCode,
          referenceLabelSnapshot: component.referenceLabelSnapshot,
          sourceLabel: component.sourceLabel,
          sourceVersion: component.sourceVersion,
          sourceReference: component.sourceReference,
          declaredRate: component.declaredRate?.toFixed(4) ?? null,
        }));
      if (componentsSnapshot.length === 0) {
        throw new ConflictException(
          'La propuesta no contiene componentes fiscales independientes del proveedor.',
        );
      }

      const snapshotPayload = {
        format: 'dusema.fiscal-tax-treatment-snapshot.v1',
        tenantId: context.tenantId,
        lineId: line.id,
        productServiceId: line.productServiceId,
        declarationId: declaration.id,
        declarationVersion: declaration.version,
        declarationHash: declaration.contentHash,
        decisionId: decision.id,
        applicationGrantId,
        applicabilityEvidenceId: evidence.id,
        capturedByUserId: userId,
        applicableOn: dto.applicableOn,
        subtotal: line.subtotal.toFixed(2),
        taxRate: line.porcentajeImpuesto?.toFixed(2) ?? null,
        taxAmount: line.impuestos.toFixed(2),
        components: componentsSnapshot,
      };
      const snapshotHash = createHash('sha256')
        .update(JSON.stringify(snapshotPayload), 'utf8')
        .digest('hex');
      const [prior] = await tx.$queryRaw<
        { id: string; snapshotHash: string }[]
      >`
        SELECT snapshot.id, snapshot."snapshotHash"
          FROM audit_private.find_fiscal_treatment_snapshot(
            ${context.tenantId}, ${line.id}, ${applicationGrantId}
          ) AS snapshot
      `;
      if (prior) {
        if (prior.snapshotHash !== snapshotHash) {
          throw new ConflictException(
            'La línea ya tiene un snapshot fiscal distinto e inmutable.',
          );
        }
        return {
          id: prior.id,
          snapshotHash: prior.snapshotHash,
          idempotentReplay: true,
        };
      }

      // The line row is already locked in this transaction, so competing
      // requests serialize before the prior-snapshot lookup. Avoid ON CONFLICT
      // here because its conflict target would require runtime SELECT access.
      const inserted = await tx.$executeRaw`
        INSERT INTO public.fiscal_tax_treatment_snapshots (
          "id", "tenantId", "electronicInvoiceLineId", "productServiceId",
          "declarationId", "declarationVersion", "declarationHash", "decisionId",
          "applicationGrantId", "applicabilityEvidenceId", "capturedByUserId",
          "applicableOn", "subtotalSnapshot", "taxRateSnapshot", "taxAmountSnapshot",
          "componentsSnapshot", "snapshotHash"
        ) VALUES (
          ${randomUUID()}, ${context.tenantId}, ${line.id}, ${line.productServiceId},
          ${declaration.id}, ${declaration.version}, ${declaration.contentHash}, ${decision.id},
          ${applicationGrantId}, ${evidence.id}, ${userId}, ${applicableDay}::date,
          ${line.subtotal.toString()}::numeric, ${line.porcentajeImpuesto?.toString() ?? null}::numeric,
          ${line.impuestos.toString()}::numeric, ${JSON.stringify(componentsSnapshot)}::jsonb,
          ${snapshotHash}
        )
      `;
      const [snapshot] = await tx.$queryRaw<
        { id: string; snapshotHash: string }[]
      >`
        SELECT existing.id, existing."snapshotHash"
          FROM audit_private.find_fiscal_treatment_snapshot(
            ${context.tenantId}, ${line.id}, ${applicationGrantId}
          ) AS existing
      `;
      if (!snapshot) {
        throw new ConflictException(
          'No fue posible recuperar el snapshot fiscal de esta línea.',
        );
      }
      if (snapshot.snapshotHash !== snapshotHash) {
        throw new ConflictException(
          'La línea ya tiene un snapshot fiscal distinto e inmutable.',
        );
      }
      if (inserted === 1) {
        await this.audit.log(
          {
            tenantId: context.tenantId,
            userId,
            action: 'FISCAL_TAX_TREATMENT_SNAPSHOT_CREATED',
            entityType: 'FiscalTaxTreatmentSnapshot',
            entityId: snapshot.id,
            metadata: {
              electronicInvoiceLineId: line.id,
              productServiceId: line.productServiceId,
              declarationId: declaration.id,
              declarationVersion: declaration.version,
              declarationHash: declaration.contentHash,
              decisionId: decision.id,
              applicationGrantId,
              snapshotHash,
              transmission: false,
              financialMutation: false,
            },
          },
          tx,
        );
      }
      return { ...snapshot, idempotentReplay: inserted === 0 };
    });
  }
}
