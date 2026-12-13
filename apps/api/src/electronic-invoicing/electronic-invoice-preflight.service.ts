import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EstadoComprobante,
  EstadoFacturaElectronica,
  EstadoResultadoIntentoFacturaElectronica,
  InvoiceStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import type {
  AccountingBlockerCode,
  CommercialBlockerCode,
  ElectronicInvoicePreflightResult,
  FiscalConflictCode,
} from '@saas/types';
export type { ElectronicInvoicePreflightResult } from '@saas/types';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION } from './domain/electronic-invoice-preparation-draft';

type ReusablePreparationDraftIdentity = Readonly<{
  environment: 'HABILITACION' | 'PRODUCCION';
  billingSnapshotHash: string;
  preparationHash: string;
  replaceCurrentDraftId?: string;
}>;

const BILLING_INVOICE_ORIGIN = {
  type: 'BILLING_INVOICE',
  event: 'ISSUED',
} as const;

/**
 * Read-only local eligibility check for an already-issued Billing invoice.
 *
 * The authenticated ADMIN endpoint exposing this result remains advisory. It
 * does not create or change an electronic invoice, reserve a number, create a
 * Ledger entry, or contact a provider. Its result must be recomputed inside
 * any future issuance transaction.
 */
@Injectable()
export class ElectronicInvoicePreflightService {
  constructor(private readonly tenantPrisma: TenantPrismaService) {}

  async evaluateBillingInvoice(
    billingInvoiceId: string,
    reusableDraftIdentity?: ReusablePreparationDraftIdentity,
  ): Promise<ElectronicInvoicePreflightResult> {
    return this.tenantPrisma.execute(async (prisma, context) => {
      const tenantId = context.tenantId;
      if (context.rol !== UserRole.ADMIN) {
        throw new ForbiddenException(
          'Se requiere rol ADMIN para evaluar la preparación fiscal.',
        );
      }

      const activeTenant = await prisma.tenant.findFirst({
        where: { id: tenantId, activo: true },
        select: { id: true },
      });
      if (!activeTenant) {
        throw new BadRequestException(
          'La empresa está inactiva o no disponible para esta operación.',
        );
      }

      const invoice = await prisma.invoice.findFirst({
        where: { id: billingInvoiceId, tenantId },
        select: {
          id: true,
          tenantId: true,
          status: true,
          subtotal: true,
          impuestos: true,
          total: true,
          customerRazonSocialSnapshot: true,
          customerNitSnapshot: true,
          terceroRazonSocialSnapshot: true,
          terceroTipoDocumentoSnapshot: true,
          terceroNumeroDocumentoSnapshot: true,
          items: {
            select: {
              id: true,
              subtotal: true,
              porcentajeImpuesto: true,
              valorImpuesto: true,
            },
          },
        },
      });

      // A missing and a cross-tenant invoice are intentionally indistinguishable.
      if (
        !invoice ||
        invoice.id !== billingInvoiceId ||
        invoice.tenantId !== tenantId
      ) {
        throw new NotFoundException('Factura origen no encontrada.');
      }

      const [ledgerVouchers, fiscalDocuments, preparationCurrents] =
        await Promise.all([
          prisma.comprobanteContable.findMany({
            where: {
              tenantId,
              origenTipo: BILLING_INVOICE_ORIGIN.type,
              origenId: invoice.id,
              origenEvento: BILLING_INVOICE_ORIGIN.event,
            },
            select: {
              id: true,
              tenantId: true,
              origenTipo: true,
              origenId: true,
              origenEvento: true,
              estado: true,
              totalDebito: true,
              totalCredito: true,
              reversos: { select: { id: true } },
            },
            take: 2,
          }),
          prisma.facturaElectronica.findMany({
            where: { tenantId, billingInvoiceId: invoice.id },
            select: {
              id: true,
              tenantId: true,
              billingInvoiceId: true,
              estado: true,
              prefijo: true,
              numero: true,
              fechaEmision: true,
              rangoNumeracionId: true,
              cufe: true,
              ambientePreparacion: true,
              versionBorradorPreparacion: true,
              hashOrigenPreparacion: true,
              hashContextoPreparacion: true,
              lineasBorradorEsperadas: true,
              lineas: { select: { id: true, productoSnapshot: true } },
              preparationRevisionEvents: {
                select: { revision: true },
                take: 1,
              },
              transiciones: { select: { id: true }, take: 1 },
              transmisiones: {
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: {
                  intentos: {
                    orderBy: { numeroIntento: 'desc' },
                    take: 1,
                    select: {
                      resultado: { select: { estado: true } },
                    },
                  },
                },
              },
            },
          }),
          prisma.electronicInvoicePreparationCurrent.findMany({
            where: { tenantId, billingInvoiceId: invoice.id },
            select: { environment: true, currentDraftId: true },
          }),
        ]);

      const commercialBlockers = this.checkCommercialEligibility(invoice);
      const accountingBlockers = this.checkAccountingEligibility(
        tenantId,
        invoice.id,
        invoice.total,
        ledgerVouchers,
      );
      const fiscalConflicts = this.findFiscalConflicts(
        tenantId,
        invoice.id,
        invoice.items.map(({ id }) => id),
        fiscalDocuments,
        new Map(
          preparationCurrents.map((row) => [
            row.environment,
            row.currentDraftId,
          ]),
        ),
        reusableDraftIdentity,
      );

      const blocked =
        commercialBlockers.length > 0 ||
        accountingBlockers.length > 0 ||
        fiscalConflicts.length > 0;

      return {
        evaluation: blocked ? 'BLOCKED' : 'LOCAL_CHECKS_PASSED',
        source: {
          invoiceId: invoice.id,
          commercialStatus: invoice.status,
          tenantScoped: true,
        },
        commercial: {
          status: commercialBlockers.length ? 'BLOCKED' : 'ELIGIBLE',
          blockers: commercialBlockers,
        },
        accounting: {
          status: accountingBlockers.length ? 'BLOCKED' : 'COHERENT',
          blockers: accountingBlockers,
        },
        fiscal: {
          status: fiscalConflicts.length ? 'REQUIRES_REVIEW' : 'NO_CONFLICTS',
          conflicts: fiscalConflicts,
        },
        pendingFiscalConditions: [
          'DIAN_TAX_RULES_NOT_APPROVED',
          'PAYMENT_TERMS_MAPPING_NOT_VERIFIED',
          'NUMBERING_REJECTION_POLICY_NOT_APPROVED',
        ],
        pendingOperationalConditions: [
          'MATIAS_CONTRACT_AND_SANDBOX_NOT_VERIFIED',
          'PRIVATE_EVIDENCE_AND_RETENTION_NOT_VERIFIED',
          'ISSUER_CONFIGURATION_AND_CREDENTIALS_NOT_VERIFIED',
        ],
        finalIssuanceAuthorization: 'NOT_AUTHORIZED',
        consistency: 'ADVISORY_READ_ONLY_RECHECK_REQUIRED_BEFORE_ISSUANCE',
        businessSideEffects: 'NONE',
      };
    });
  }

  private checkCommercialEligibility(invoice: {
    status: InvoiceStatus;
    subtotal: Prisma.Decimal;
    impuestos: Prisma.Decimal;
    total: Prisma.Decimal;
    customerRazonSocialSnapshot: string | null;
    customerNitSnapshot: string | null;
    terceroRazonSocialSnapshot: string | null;
    terceroTipoDocumentoSnapshot: string | null;
    terceroNumeroDocumentoSnapshot: string | null;
    items: readonly {
      subtotal: Prisma.Decimal;
      porcentajeImpuesto: Prisma.Decimal | null;
      valorImpuesto: Prisma.Decimal | null;
    }[];
  }): CommercialBlockerCode[] {
    const blockers: CommercialBlockerCode[] = [];

    if (invoice.status === InvoiceStatus.DRAFT) {
      blockers.push('SOURCE_STATUS_DRAFT');
    } else if (invoice.status === InvoiceStatus.CANCELLED) {
      blockers.push('SOURCE_STATUS_CANCELLED');
    }

    const identitySnapshots = [
      invoice.customerRazonSocialSnapshot,
      invoice.customerNitSnapshot,
      invoice.terceroRazonSocialSnapshot,
      invoice.terceroTipoDocumentoSnapshot,
      invoice.terceroNumeroDocumentoSnapshot,
    ];
    if (
      identitySnapshots.some(
        (value) => value === null || value.trim().length === 0,
      )
    ) {
      blockers.push('SOURCE_IDENTITY_SNAPSHOT_INCOMPLETE');
    }

    if (invoice.items.length === 0) {
      blockers.push('SOURCE_HAS_NO_LINES');
    }

    const taxSnapshotsComplete = invoice.items.every(
      (item) => item.porcentajeImpuesto !== null && item.valorImpuesto !== null,
    );
    if (!taxSnapshotsComplete) {
      blockers.push('SOURCE_LINE_TAX_SNAPSHOT_INCOMPLETE');
    }

    const lineSubtotal = invoice.items.reduce(
      (sum, item) => sum.plus(item.subtotal),
      new Prisma.Decimal(0),
    );
    const lineTax = taxSnapshotsComplete
      ? invoice.items.reduce(
          (sum, item) => sum.plus(item.valorImpuesto!),
          new Prisma.Decimal(0),
        )
      : null;
    if (
      !lineSubtotal.eq(invoice.subtotal) ||
      !invoice.subtotal.plus(invoice.impuestos).eq(invoice.total) ||
      (lineTax !== null && !lineTax.eq(invoice.impuestos))
    ) {
      blockers.push('SOURCE_TOTALS_INCONSISTENT');
    }

    return [...new Set(blockers)].sort();
  }

  private checkAccountingEligibility(
    tenantId: string,
    invoiceId: string,
    invoiceTotal: Prisma.Decimal,
    vouchers: readonly {
      tenantId: string;
      origenTipo: string | null;
      origenId: string | null;
      origenEvento: string | null;
      estado: EstadoComprobante;
      totalDebito: Prisma.Decimal;
      totalCredito: Prisma.Decimal;
      reversos: readonly { id: string }[];
    }[],
  ): AccountingBlockerCode[] {
    const blockers: AccountingBlockerCode[] = [];

    if (vouchers.length === 0) {
      blockers.push('LEDGER_VOUCHER_MISSING');
    }
    if (vouchers.length > 1) {
      blockers.push('LEDGER_VOUCHER_DUPLICATE');
    }

    for (const voucher of vouchers) {
      if (
        voucher.tenantId !== tenantId ||
        voucher.origenTipo !== BILLING_INVOICE_ORIGIN.type ||
        voucher.origenId !== invoiceId ||
        voucher.origenEvento !== BILLING_INVOICE_ORIGIN.event
      ) {
        blockers.push('LEDGER_VOUCHER_ORIGIN_MISMATCH');
      }
      if (voucher.estado !== EstadoComprobante.CONTABILIZADO) {
        blockers.push('LEDGER_VOUCHER_NOT_POSTED');
      }
      if (
        voucher.reversos.length > 0 ||
        voucher.estado === EstadoComprobante.ANULADO
      ) {
        blockers.push('LEDGER_VOUCHER_REVERSED');
      }
      if (!voucher.totalDebito.eq(voucher.totalCredito)) {
        blockers.push('LEDGER_VOUCHER_UNBALANCED');
      }
      if (
        !voucher.totalDebito.eq(invoiceTotal) ||
        !voucher.totalCredito.eq(invoiceTotal)
      ) {
        blockers.push('LEDGER_VOUCHER_AMOUNT_MISMATCH');
      }
    }

    return [...new Set(blockers)].sort();
  }

  private findFiscalConflicts(
    tenantId: string,
    invoiceId: string,
    expectedLineIds: readonly string[],
    documents: readonly {
      id: string;
      tenantId: string;
      billingInvoiceId: string | null;
      estado: EstadoFacturaElectronica;
      prefijo: string | null;
      numero: number | null;
      fechaEmision: Date | null;
      rangoNumeracionId: string | null;
      cufe: string | null;
      ambientePreparacion: string | null;
      versionBorradorPreparacion: string | null;
      hashOrigenPreparacion: string | null;
      hashContextoPreparacion: string | null;
      lineasBorradorEsperadas: number | null;
      lineas: readonly {
        id: string;
        productoSnapshot: Prisma.JsonValue | null;
      }[];
      preparationRevisionEvents: readonly { revision: number }[];
      transiciones: readonly { id: string }[];
      transmisiones: readonly {
        intentos: readonly {
          resultado: {
            estado: EstadoResultadoIntentoFacturaElectronica;
          } | null;
        }[];
      }[];
    }[],
    currentDraftByEnvironment: ReadonlyMap<string, string>,
    reusableDraftIdentity?: ReusablePreparationDraftIdentity,
  ): FiscalConflictCode[] {
    const conflicts: FiscalConflictCode[] = [];

    for (const document of documents) {
      if (
        document.tenantId !== tenantId ||
        document.billingInvoiceId !== invoiceId
      ) {
        conflicts.push('FISCAL_TENANT_ORIGIN_MISMATCH');
        continue;
      }

      const isSafeUnnumberedDraft =
        document.versionBorradorPreparacion ===
          ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION &&
        document.estado === EstadoFacturaElectronica.BORRADOR &&
        document.prefijo === null &&
        document.numero === null &&
        document.fechaEmision === null &&
        document.rangoNumeracionId === null &&
        document.cufe === null &&
        document.transmisiones.length === 0 &&
        document.transiciones.length === 0 &&
        expectedLineIds.length > 0 &&
        document.lineasBorradorEsperadas === expectedLineIds.length &&
        document.hashOrigenPreparacion !== null &&
        /^[a-f0-9]{64}$/.test(document.hashOrigenPreparacion) &&
        isCompletePreparationDraftLineSet(
          document.lineas,
          expectedLineIds,
          document.hashOrigenPreparacion,
        );
      const currentDraftId = document.ambientePreparacion
        ? currentDraftByEnvironment.get(document.ambientePreparacion)
        : undefined;
      const isCurrentDraft = currentDraftId === document.id;
      const isSafeSupersededDraft =
        isSafeUnnumberedDraft &&
        document.preparationRevisionEvents.length > 0 &&
        currentDraftId !== undefined &&
        currentDraftId !== document.id;
      if (isSafeSupersededDraft) continue;
      // A complete v3 draft is independent by environment. Its stable Billing
      // snapshot must match in either environment; reuse in the same environment
      // additionally requires the current contextual preparation hash.
      if (
        isCurrentDraft &&
        isSafeUnnumberedDraft &&
        document.versionBorradorPreparacion ===
          ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION &&
        reusableDraftIdentity !== undefined &&
        document.ambientePreparacion !== null &&
        document.hashOrigenPreparacion ===
          reusableDraftIdentity.billingSnapshotHash &&
        /^[a-f0-9]{64}$/.test(reusableDraftIdentity.billingSnapshotHash) &&
        document.estado === EstadoFacturaElectronica.BORRADOR &&
        document.transmisiones.length === 0 &&
        expectedLineIds.length > 0 &&
        document.lineasBorradorEsperadas === expectedLineIds.length &&
        isCompletePreparationDraftLineSet(
          document.lineas,
          expectedLineIds,
          reusableDraftIdentity.billingSnapshotHash,
        ) &&
        (reusableDraftIdentity.replaceCurrentDraftId === document.id ||
          document.ambientePreparacion !== reusableDraftIdentity.environment ||
          (document.hashContextoPreparacion ===
            reusableDraftIdentity.preparationHash &&
            /^[a-f0-9]{64}$/.test(reusableDraftIdentity.preparationHash)))
      ) {
        continue;
      }

      const latestResult =
        document.transmisiones[0]?.intentos[0]?.resultado?.estado;
      if (
        (latestResult === EstadoResultadoIntentoFacturaElectronica.ACEPTADO &&
          document.estado !== EstadoFacturaElectronica.ACEPTADA) ||
        (latestResult === EstadoResultadoIntentoFacturaElectronica.RECHAZADO &&
          document.estado !== EstadoFacturaElectronica.RECHAZADA)
      ) {
        conflicts.push('FISCAL_DOCUMENT_RESULT_STATE_MISMATCH');
      }

      switch (document.estado) {
        case EstadoFacturaElectronica.ACEPTADA:
          conflicts.push('FISCAL_DOCUMENT_ALREADY_ACCEPTED');
          break;
        case EstadoFacturaElectronica.EN_COLA:
        case EstadoFacturaElectronica.EN_TRANSMISION:
          conflicts.push('FISCAL_TRANSMISSION_ACTIVE');
          break;
        case EstadoFacturaElectronica.PENDIENTE_CONCILIACION:
          conflicts.push('FISCAL_RECONCILIATION_PENDING');
          break;
        case EstadoFacturaElectronica.RECHAZADA:
          conflicts.push('FISCAL_REJECTION_HISTORY_REQUIRES_REVIEW');
          break;
        case EstadoFacturaElectronica.ERROR_TECNICO:
          conflicts.push('FISCAL_TECHNICAL_FAILURE_REQUIRES_REVIEW');
          break;
        case EstadoFacturaElectronica.BORRADOR:
        case EstadoFacturaElectronica.LISTA_PARA_EMITIR:
          conflicts.push('FISCAL_DOCUMENT_HISTORY_REQUIRES_REVIEW');
          break;
      }

      if (
        latestResult === EstadoResultadoIntentoFacturaElectronica.DESCONOCIDO
      ) {
        conflicts.push('FISCAL_OUTCOME_AMBIGUOUS');
      } else if (
        latestResult === EstadoResultadoIntentoFacturaElectronica.PENDIENTE
      ) {
        conflicts.push('FISCAL_RECONCILIATION_PENDING');
      }
    }

    return [...new Set(conflicts)].sort();
  }
}

function isCompletePreparationDraftLineSet(
  lines: readonly { id: string; productoSnapshot: Prisma.JsonValue | null }[],
  expectedSourceLineIds: readonly string[],
  sourceHash: string,
): boolean {
  if (lines.length !== expectedSourceLineIds.length) return false;
  const expected = new Set(expectedSourceLineIds);
  if (expected.size !== expectedSourceLineIds.length) return false;
  const represented = new Set<string>();

  for (const line of lines) {
    const snapshot = line.productoSnapshot;
    if (
      snapshot === null ||
      typeof snapshot !== 'object' ||
      Array.isArray(snapshot) ||
      snapshot.source !== 'BILLING_FROZEN_LINE' ||
      snapshot.sourceHash !== sourceHash ||
      typeof snapshot.sourceBillingLineId !== 'string' ||
      !expected.has(snapshot.sourceBillingLineId) ||
      represented.has(snapshot.sourceBillingLineId)
    ) {
      return false;
    }
    represented.add(snapshot.sourceBillingLineId);
  }

  return represented.size === expected.size;
}
