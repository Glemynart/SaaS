'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { getUserFacingError } from '@/lib/error-message';
import type { ElectronicInvoicePreflightResult } from '@saas/types';
import { electronicInvoicingApi } from '../services/electronic-invoicing-api';

const blockerLabels: Record<string, string> = {
  SOURCE_STATUS_DRAFT: 'La factura interna todavía es un borrador.',
  SOURCE_STATUS_CANCELLED: 'La factura interna está cancelada.',
  SOURCE_IDENTITY_SNAPSHOT_INCOMPLETE: 'Faltan datos históricos de identidad del tercero.',
  SOURCE_HAS_NO_LINES: 'La factura interna no tiene líneas.',
  SOURCE_LINE_TAX_SNAPSHOT_INCOMPLETE: 'Faltan datos tributarios históricos en una línea.',
  SOURCE_TOTALS_INCONSISTENT: 'Los totales de la factura interna no son consistentes.',
  LEDGER_VOUCHER_MISSING: 'No se encontró el comprobante contable de emisión.',
  LEDGER_VOUCHER_DUPLICATE: 'Se encontraron varios comprobantes contables de emisión.',
  LEDGER_VOUCHER_ORIGIN_MISMATCH: 'El origen del comprobante contable requiere revisión.',
  LEDGER_VOUCHER_NOT_POSTED: 'El comprobante contable no está contabilizado.',
  LEDGER_VOUCHER_REVERSED: 'El comprobante contable tiene un reverso.',
  LEDGER_VOUCHER_UNBALANCED: 'El comprobante contable está descuadrado.',
  LEDGER_VOUCHER_AMOUNT_MISMATCH: 'El valor contable no coincide con la factura.',
  FISCAL_DOCUMENT_ALREADY_ACCEPTED: 'Ya existe un documento fiscal aceptado.',
  FISCAL_TRANSMISSION_ACTIVE: 'Hay una transmisión fiscal activa.',
  FISCAL_RECONCILIATION_PENDING: 'Hay una conciliación fiscal pendiente.',
  FISCAL_OUTCOME_AMBIGUOUS: 'El resultado fiscal anterior es ambiguo.',
  FISCAL_REJECTION_HISTORY_REQUIRES_REVIEW: 'El historial de rechazos requiere revisión.',
  FISCAL_TECHNICAL_FAILURE_REQUIRES_REVIEW: 'Un fallo técnico anterior requiere revisión.',
  FISCAL_DOCUMENT_HISTORY_REQUIRES_REVIEW: 'El historial del documento requiere revisión.',
  FISCAL_DOCUMENT_RESULT_STATE_MISMATCH: 'El estado fiscal y su resultado no coinciden.',
  FISCAL_TENANT_ORIGIN_MISMATCH: 'La empresa u origen fiscal no coincide.',
};

const pendingConditionLabels: Record<string, string> = {
  DIAN_TAX_RULES_NOT_APPROVED: 'Falta aprobar las reglas tributarias aplicables.',
  PAYMENT_TERMS_MAPPING_NOT_VERIFIED: 'Falta verificar la equivalencia de condiciones de pago.',
  NUMBERING_REJECTION_POLICY_NOT_APPROVED: 'Falta aprobar el manejo de numeración ante rechazos.',
  MATIAS_CONTRACT_AND_SANDBOX_NOT_VERIFIED: 'Falta validar el contrato y sandbox del proveedor.',
  PRIVATE_EVIDENCE_AND_RETENTION_NOT_VERIFIED:
    'Falta validar almacenamiento y retención de evidencias.',
  ISSUER_CONFIGURATION_AND_CREDENTIALS_NOT_VERIFIED:
    'Falta validar la configuración del emisor y sus credenciales.',
};

function labelsFor(codes: readonly string[], labels: Record<string, string>) {
  return codes.map((code) => labels[code] ?? 'Hay una condición que requiere revisión.');
}

export function BillingInvoicePreflightSummary({
  result,
}: {
  result: ElectronicInvoicePreflightResult;
}) {
  const blockedItems = [
    ...labelsFor(result.commercial.blockers, blockerLabels),
    ...labelsFor(result.accounting.blockers, blockerLabels),
    ...labelsFor(result.fiscal.conflicts, blockerLabels),
  ];
  const pendingItems = [
    ...labelsFor(result.pendingFiscalConditions, pendingConditionLabels),
    ...labelsFor(result.pendingOperationalConditions, pendingConditionLabels),
  ];

  return (
    <section
      aria-labelledby="billing-invoice-preflight-title"
      className="mt-4 rounded-lg border bg-surface/50 p-4"
    >
      <h3 id="billing-invoice-preflight-title" className="text-sm font-semibold">
        Revisión preliminar de facturación electrónica
      </h3>
      <p role="status" className="mt-2 text-sm">
        {result.evaluation === 'BLOCKED'
          ? 'La factura requiere revisión antes de continuar.'
          : 'Las verificaciones locales no detectaron bloqueos conocidos.'}
      </p>
      {blockedItems.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
          {blockedItems.map((item, index) => (
            <li key={`${index}-${item}`}>{item}</li>
          ))}
        </ul>
      )}
      {pendingItems.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-medium">Pendiente de validación</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            {pendingItems.map((item, index) => (
              <li key={`${index}-${item}`}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-3 rounded-md border border-warning/25 bg-warning/8 p-3 text-xs text-warning">
        Esta revisión es informativa y no autoriza la emisión. No reserva numeración, no modifica
        datos contables y no contacta al proveedor fiscal. El resultado debe recalcularse antes de
        cualquier emisión futura.
      </p>
    </section>
  );
}

export function BillingInvoicePreflightAction({ invoiceId }: { invoiceId: string }) {
  const [result, setResult] = useState<ElectronicInvoicePreflightResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  async function evaluate() {
    setIsLoading(true);
    setError(null);
    setResult(null);
    try {
      setResult(await electronicInvoicingApi.getBillingInvoicePreflight(invoiceId));
    } catch (cause) {
      setError(
        getUserFacingError(cause, 'No se pudo consultar la revisión preliminar de la factura.'),
      );
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <section className="mb-6 rounded-lg border bg-surface/50 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Facturación electrónica</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Consulte bloqueos locales conocidos sin iniciar una emisión.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" disabled={isLoading} onClick={evaluate}>
          {isLoading ? 'Consultando…' : result ? 'Volver a consultar' : 'Consultar revisión'}
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {result && <BillingInvoicePreflightSummary result={result} />}
    </section>
  );
}
