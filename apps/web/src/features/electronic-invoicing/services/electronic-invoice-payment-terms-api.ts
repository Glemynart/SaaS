import {
  FISCAL_PAYMENT_MEANS_DECLARATION_VALUES,
  type RecordFiscalPaymentTermsRequestV1,
  type RecordedFiscalPaymentTermsV1,
} from '@saas/types';

export class ElectronicInvoicePaymentTermsApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ElectronicInvoicePaymentTermsApiError';
  }
}

export type RecordedFiscalPaymentTerms = RecordedFiscalPaymentTermsV1;
export type RecordFiscalPaymentTermsRequest = RecordFiscalPaymentTermsRequestV1;

function isPaymentMeans(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    FISCAL_PAYMENT_MEANS_DECLARATION_VALUES.some((candidate) => candidate === value)
  );
}

function isRecorded(value: unknown): value is RecordedFiscalPaymentTerms {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  const validSource =
    record.source === 'ADMIN_ATTESTATION_OF_SALE_TERMS' ||
    record.source === 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS';
  const validStage =
    record.captureStage === 'BEFORE_BILLING_ISSUE' || record.captureStage === 'AFTER_BILLING_ISSUE';
  return (
    typeof record.id === 'string' &&
    typeof record.billingInvoiceId === 'string' &&
    typeof record.revision === 'number' &&
    Number.isInteger(record.revision) &&
    (record.paymentForm === 'CONTADO' || record.paymentForm === 'CREDITO') &&
    (record.paymentDueDate === null || typeof record.paymentDueDate === 'string') &&
    (record.paymentMeans === null || isPaymentMeans(record.paymentMeans)) &&
    (record.otherPaymentMeansDescription === null ||
      typeof record.otherPaymentMeansDescription === 'string') &&
    record.technicalPaymentMeansCode === null &&
    validSource &&
    validStage &&
    typeof record.legalReference === 'string' &&
    typeof record.technicalReferenceVersion === 'string' &&
    record.attestedTermsAtSale === true &&
    record.actorType === 'HUMAN' &&
    typeof record.declaredAt === 'string' &&
    typeof record.capturedAt === 'string' &&
    typeof record.idempotentReplay === 'boolean'
  );
}

function isNullableRecorded(value: unknown): value is RecordedFiscalPaymentTerms | null {
  return value === null || isRecorded(value);
}

async function readResponse<T>(
  response: Response,
  parse: (value: unknown) => value is T,
): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof body === 'object' &&
      body !== null &&
      'message' in body &&
      typeof body.message === 'string'
        ? body.message
        : 'No se pudieron consultar o guardar las condiciones de pago.';
    throw new ElectronicInvoicePaymentTermsApiError(message, response.status);
  }
  if (!parse(body)) {
    throw new ElectronicInvoicePaymentTermsApiError(
      'La respuesta de condiciones de pago no tiene el formato esperado.',
      502,
    );
  }
  return body;
}

function preIssuePath(invoiceId: string) {
  return (
    '/api/electronic-invoicing/invoices/' +
    encodeURIComponent(invoiceId) +
    '/payment-declaration/pre-issue'
  );
}

export async function getPreIssueElectronicInvoicePaymentTerms(
  invoiceId: string,
  signal?: AbortSignal,
): Promise<RecordedFiscalPaymentTerms | null> {
  const response = await fetch(preIssuePath(invoiceId), {
    method: 'GET',
    cache: 'no-store',
    signal,
  });
  return readResponse(response, isNullableRecorded);
}

export async function recordPreIssueElectronicInvoicePaymentTerms(
  invoiceId: string,
  body: RecordFiscalPaymentTermsRequest,
): Promise<RecordedFiscalPaymentTerms> {
  const response = await fetch(preIssuePath(invoiceId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify(body),
  });
  return readResponse(response, isRecorded);
}
