'use client';

import { useEffect, useState } from 'react';
import { FISCAL_PAYMENT_MEANS_DECLARATION_VALUES } from '@saas/types';
import { getUserFacingError } from '@/lib/error-message';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  ElectronicInvoicePaymentTermsApiError,
  getPreIssueElectronicInvoicePaymentTerms,
  recordPreIssueElectronicInvoicePaymentTerms,
  type RecordedFiscalPaymentTerms,
} from '../services/electronic-invoice-payment-terms-api';

type PaymentForm = '' | 'CONTADO' | 'CREDITO';
type PaymentMeans = (typeof FISCAL_PAYMENT_MEANS_DECLARATION_VALUES)[number];

const paymentMeansLabels: Record<PaymentMeans, string> = {
  CASH: 'Efectivo',
  CREDIT_CARD: 'Tarjeta de crédito',
  DEBIT_CARD: 'Tarjeta débito',
  ELECTRONIC_TRANSFER: 'Transferencia electrónica',
  OTHER: 'Otro medio acordado',
};

function errorMessage(error: unknown) {
  return error instanceof ElectronicInvoicePaymentTermsApiError
    ? error.message
    : getUserFacingError(error, 'No se pudo guardar la declaración. Revise e intente de nuevo.');
}

export function PreIssuePaymentTermsCapture({
  invoiceId,
  tenantId,
  userId,
}: {
  invoiceId: string;
  tenantId: string;
  userId: string;
}) {
  const [declaration, setDeclaration] = useState<RecordedFiscalPaymentTerms | null>(null);
  const [paymentForm, setPaymentForm] = useState<PaymentForm>('');
  const [paymentDueDate, setPaymentDueDate] = useState('');
  const [paymentMeans, setPaymentMeans] = useState<PaymentMeans | ''>('');
  const [otherDescription, setOtherDescription] = useState('');
  const [attested, setAttested] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setIsLoading(true);
    setError(null);

    void getPreIssueElectronicInvoicePaymentTerms(invoiceId, controller.signal)
      .then((value) => {
        if (!active) return;
        setDeclaration(value);
        setPaymentForm(value?.paymentForm ?? '');
        setPaymentDueDate(value?.paymentDueDate ?? '');
        setPaymentMeans(value?.paymentMeans ?? '');
        setOtherDescription(value?.otherPaymentMeansDescription ?? '');
        setAttested(false);
      })
      .catch((loadError: unknown) => {
        if (active) setError(errorMessage(loadError));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [invoiceId, tenantId, userId, reload]);

  const canSubmit =
    !isLoading &&
    !isSaving &&
    attested &&
    (paymentForm === 'CONTADO'
      ? paymentMeans !== '' && (paymentMeans !== 'OTHER' || otherDescription.trim().length > 0)
      : paymentForm === 'CREDITO' && paymentDueDate !== '');

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await recordPreIssueElectronicInvoicePaymentTerms(invoiceId, {
        paymentForm: paymentForm as 'CONTADO' | 'CREDITO',
        ...(paymentForm === 'CREDITO' ? { paymentDueDate } : {}),
        ...(paymentForm === 'CONTADO' && paymentMeans ? { paymentMeans } : {}),
        ...(paymentMeans === 'OTHER' && otherDescription.trim()
          ? { otherPaymentMeansDescription: otherDescription.trim() }
          : {}),
        expectedRevision: declaration?.revision ?? 0,
        idempotencyKey: crypto.randomUUID(),
        attestsTermsAtSale: true,
      });
      setDeclaration(result);
      setNotice(
        `Declaración ${result.idempotentReplay ? 'confirmada' : 'guardada'} · revisión ${result.revision} · captura ${new Date(result.capturedAt).toLocaleString('es-CO')}.`,
      );
      setAttested(false);
    } catch (saveError: unknown) {
      setError(errorMessage(saveError));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="mb-6 rounded-lg border border-primary/20 bg-surface/50 p-5">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold">Condiciones de pago para preparación fiscal</h2>
        <p className="text-xs text-muted-foreground">
          Captura opcional para esta factura en borrador. No determina si existe obligación de
          facturación electrónica, no habilita su emisión y no bloquea la emisión comercial.
        </p>
        <p className="text-xs text-muted-foreground">
          La fecha guardada identifica cuándo un administrador registró esta declaración; no
          demuestra por sí sola cuándo se acordaron los términos con el cliente. La ausencia de
          captura tampoco acredita una exención.
        </p>
        <p className="text-xs text-muted-foreground">
          Guardar solo añade una declaración append-only y su auditoría. No registra recaudos,
          movimientos contables, consecutivos ni transmisiones fiscales.
        </p>
      </div>

      {isLoading ? (
        <p className="mt-4 text-sm text-muted-foreground">Consultando captura existente…</p>
      ) : error ? (
        <div role="alert" className="mt-4 space-y-2 rounded-md border border-destructive/30 p-3">
          <p className="text-sm">{error}</p>
          <button
            type="button"
            className="text-sm underline"
            onClick={() => setReload((value) => value + 1)}
          >
            Volver a consultar
          </button>
        </div>
      ) : (
        <>
          {declaration && (
            <p role="status" className="mt-3 rounded-md border bg-muted/30 p-3 text-xs">
              Última declaración: {declaration.paymentForm === 'CONTADO' ? 'Contado' : 'Crédito'}
              {declaration.paymentForm === 'CREDITO' && declaration.paymentDueDate
                ? ` · vencimiento declarado ${declaration.paymentDueDate}`
                : ''}
              {' · '}capturada {new Date(declaration.capturedAt).toLocaleString('es-CO')} · revisión{' '}
              {declaration.revision}. Las revisiones anteriores se conservan en el historial.
            </p>
          )}
          <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={submit}>
            <div className="space-y-1.5">
              <Label htmlFor="preissue-payment-form">Forma declarada</Label>
              <select
                id="preissue-payment-form"
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={paymentForm}
                onChange={(event) => setPaymentForm(event.target.value as PaymentForm)}
                disabled={isSaving}
                required
              >
                <option value="">Seleccione según lo acordado</option>
                <option value="CONTADO">Contado</option>
                <option value="CREDITO">Crédito</option>
              </select>
            </div>

            {paymentForm === 'CREDITO' && (
              <div className="space-y-1.5">
                <Label htmlFor="preissue-payment-due-date">Fecha de vencimiento acordada</Label>
                <Input
                  id="preissue-payment-due-date"
                  type="date"
                  value={paymentDueDate}
                  onChange={(event) => setPaymentDueDate(event.target.value)}
                  disabled={isSaving}
                  required
                />
              </div>
            )}

            {paymentForm === 'CONTADO' && (
              <div className="space-y-1.5">
                <Label htmlFor="preissue-payment-means">Medio declarado</Label>
                <select
                  id="preissue-payment-means"
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  value={paymentMeans}
                  onChange={(event) => setPaymentMeans(event.target.value as PaymentMeans | '')}
                  disabled={isSaving}
                  required
                >
                  <option value="">Seleccione el medio acordado</option>
                  {FISCAL_PAYMENT_MEANS_DECLARATION_VALUES.map((value) => (
                    <option key={value} value={value}>
                      {paymentMeansLabels[value]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {paymentForm === 'CONTADO' && paymentMeans === 'OTHER' && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="preissue-other-means">Descripción del medio acordado</Label>
                <Input
                  id="preissue-other-means"
                  value={otherDescription}
                  onChange={(event) => setOtherDescription(event.target.value)}
                  maxLength={250}
                  required
                  disabled={isSaving}
                />
              </div>
            )}

            <label className="flex items-start gap-2 text-xs sm:col-span-2">
              <input
                type="checkbox"
                checked={attested}
                onChange={(event) => setAttested(event.target.checked)}
                disabled={isSaving}
                className="mt-0.5"
              />
              <span>
                Confirmo que esta declaración corresponde a los términos de pago que fueron
                acordados con el cliente. Registro una declaración administrativa; el sistema no
                verifica el acuerdo ni el desembolso.
              </span>
            </label>

            {error && (
              <p role="alert" className="text-sm text-destructive sm:col-span-2">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="text-sm text-success sm:col-span-2">
                {notice}
              </p>
            )}
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={!canSubmit}
                className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSaving
                  ? 'Guardando…'
                  : declaration
                    ? 'Guardar nueva revisión'
                    : 'Registrar condiciones declaradas'}
              </button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
