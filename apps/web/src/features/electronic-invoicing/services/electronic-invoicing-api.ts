import type {
  ElectronicInvoicePreflightResult,
  FiscalCatalogCandidateV2,
  IssuerTaxResponsibilityReferenceV1,
} from '@saas/types';

export type IssuerEnvironment = 'HABILITACION' | 'PRODUCCION';
export type NumberingRangeStatus = 'INACTIVO' | 'AGOTADO' | 'FUTURO' | 'VENCIDO' | 'VIGENTE';

export interface ElectronicInvoiceNumberingRange {
  id: string;
  createdAt: string;
  numeroAutorizacion: string;
  fechaAutorizacion: string;
  vigenciaDesde: string;
  vigenciaHasta: string;
  prefijo: string;
  numeroDesde: number;
  numeroHasta: number;
  ultimoNumeroAsignado: number;
  siguienteNumero: number | null;
  estado: 'ACTIVO' | 'INACTIVO';
  estadoOperativo: NumberingRangeStatus;
  motivoInactivacion: string | null;
}

export interface ElectronicInvoiceIssuerProfile {
  id: string;
  ambiente: IssuerEnvironment;
  responsabilidadesTributarias: string[];
  responsabilidadesTributariasReferencias?: IssuerTaxResponsibilityReferenceV1[];
  zonaHorariaFiscal: string | null;
  rangos: ElectronicInvoiceNumberingRange[];
}

export interface ElectronicInvoiceConfiguration {
  identidadFiscal: {
    razonSocial: string;
    nombre: string;
    nit: string;
    digitoVerif: string;
    direccion: string | null;
    ciudad: string | null;
    departamento: string | null;
    municipioId: string | null;
    telefono: string | null;
    email: string | null;
  };
  perfiles: ElectronicInvoiceIssuerProfile[];
  catalogoCandidatosResponsabilidadesTributarias: FiscalCatalogCandidateV2[];
}

export interface IssuerFiscalLocation {
  direccion: string;
  municipioId: string;
  municipioCodigo: string;
  municipioNombre: string;
  departamento: string;
  catalogId: 'DANE_DIVIPOLA_MGN_2025';
  catalogVersion: '2025';
}

export interface IssuerFiscalLocationResponse {
  ubicacionFiscal: IssuerFiscalLocation | null;
  referencia: {
    catalogId: 'DANE_DIVIPOLA_MGN_2025';
    catalogVersion: '2025';
  };
}

export type ElectronicInvoiceStatus =
  | 'BORRADOR'
  | 'LISTA_PARA_EMITIR'
  | 'EN_COLA'
  | 'EN_TRANSMISION'
  | 'PENDIENTE_CONCILIACION'
  | 'ACEPTADA'
  | 'RECHAZADA'
  | 'ERROR_TECNICO';

export type ElectronicInvoiceAttemptResultStatus =
  | 'ACEPTADO'
  | 'RECHAZADO'
  | 'PENDIENTE'
  | 'DESCONOCIDO'
  | 'ERROR_TECNICO';

export interface RecentElectronicInvoiceTransmission {
  id: string;
  createdAt: string;
  providerId: string;
  contractVersion: string;
  invoice: {
    status: ElectronicInvoiceStatus;
    prefix: string | null;
    number: number | null;
    issuedAt: string | null;
  };
  latestAttempt: {
    number: number;
    type: 'ENVIO' | 'CONCILIACION';
    startedAt: string;
    result: {
      status: ElectronicInvoiceAttemptResultStatus;
      errorCode: string | null;
      finishedAt: string;
    } | null;
  } | null;
}

type ApiEnvelope = { message?: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const body = (await response.json().catch(() => ({}))) as ApiEnvelope;
  if (!response.ok) throw new Error(body.message ?? 'No fue posible guardar la configuración.');
  return body as T;
}

const commercialBlockers = [
  'SOURCE_STATUS_DRAFT',
  'SOURCE_STATUS_CANCELLED',
  'SOURCE_IDENTITY_SNAPSHOT_INCOMPLETE',
  'SOURCE_HAS_NO_LINES',
  'SOURCE_LINE_TAX_SNAPSHOT_INCOMPLETE',
  'SOURCE_TOTALS_INCONSISTENT',
] as const;
const accountingBlockers = [
  'LEDGER_VOUCHER_MISSING',
  'LEDGER_VOUCHER_DUPLICATE',
  'LEDGER_VOUCHER_ORIGIN_MISMATCH',
  'LEDGER_VOUCHER_NOT_POSTED',
  'LEDGER_VOUCHER_REVERSED',
  'LEDGER_VOUCHER_UNBALANCED',
  'LEDGER_VOUCHER_AMOUNT_MISMATCH',
] as const;
const fiscalConflicts = [
  'FISCAL_DOCUMENT_ALREADY_ACCEPTED',
  'FISCAL_TRANSMISSION_ACTIVE',
  'FISCAL_RECONCILIATION_PENDING',
  'FISCAL_OUTCOME_AMBIGUOUS',
  'FISCAL_REJECTION_HISTORY_REQUIRES_REVIEW',
  'FISCAL_TECHNICAL_FAILURE_REQUIRES_REVIEW',
  'FISCAL_DOCUMENT_HISTORY_REQUIRES_REVIEW',
  'FISCAL_DOCUMENT_RESULT_STATE_MISMATCH',
  'FISCAL_TENANT_ORIGIN_MISMATCH',
] as const;
const pendingConditions = [
  'DIAN_TAX_RULES_NOT_APPROVED',
  'PAYMENT_TERMS_MAPPING_NOT_VERIFIED',
  'NUMBERING_REJECTION_POLICY_NOT_APPROVED',
  'MATIAS_CONTRACT_AND_SANDBOX_NOT_VERIFIED',
  'PRIVATE_EVIDENCE_AND_RETENTION_NOT_VERIFIED',
  'ISSUER_CONFIGURATION_AND_CREDENTIALS_NOT_VERIFIED',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOneOf<const T extends readonly string[]>(
  value: unknown,
  allowed: T,
): value is T[number] {
  return typeof value === 'string' && allowed.includes(value);
}

function isArrayOf<const T extends readonly string[]>(value: unknown, allowed: T): boolean {
  return Array.isArray(value) && value.every((entry) => isOneOf(entry, allowed));
}

function isElectronicInvoicePreflightResult(
  value: unknown,
): value is ElectronicInvoicePreflightResult {
  if (!isRecord(value) || !isRecord(value.source)) return false;
  if (!isRecord(value.commercial) || !isRecord(value.accounting) || !isRecord(value.fiscal)) {
    return false;
  }

  return (
    isOneOf(value.evaluation, ['LOCAL_CHECKS_PASSED', 'BLOCKED']) &&
    typeof value.source.invoiceId === 'string' &&
    isOneOf(value.source.commercialStatus, ['DRAFT', 'ISSUED', 'CANCELLED']) &&
    value.source.tenantScoped === true &&
    isOneOf(value.commercial.status, ['ELIGIBLE', 'BLOCKED']) &&
    isArrayOf(value.commercial.blockers, commercialBlockers) &&
    isOneOf(value.accounting.status, ['COHERENT', 'BLOCKED']) &&
    isArrayOf(value.accounting.blockers, accountingBlockers) &&
    isOneOf(value.fiscal.status, ['NO_CONFLICTS', 'REQUIRES_REVIEW']) &&
    isArrayOf(value.fiscal.conflicts, fiscalConflicts) &&
    isArrayOf(value.pendingFiscalConditions, pendingConditions) &&
    isArrayOf(value.pendingOperationalConditions, pendingConditions) &&
    value.finalIssuanceAuthorization === 'NOT_AUTHORIZED' &&
    value.consistency === 'ADVISORY_READ_ONLY_RECHECK_REQUIRED_BEFORE_ISSUANCE' &&
    value.businessSideEffects === 'NONE'
  );
}

async function getBillingInvoicePreflight(
  invoiceId: string,
): Promise<ElectronicInvoicePreflightResult> {
  const path = `/api/electronic-invoicing/invoices/${encodeURIComponent(invoiceId)}/preflight`;
  const response = await fetch(path, { method: 'GET', cache: 'no-store' });
  const body = (await response.json().catch(() => ({}))) as ApiEnvelope;
  if (!response.ok) throw new Error(body.message ?? 'No se pudo consultar la revisión fiscal.');
  if (!isElectronicInvoicePreflightResult(body)) {
    throw new Error('La revisión fiscal devolvió una respuesta inesperada.');
  }
  return body;
}

export const electronicInvoicingApi = {
  getConfiguration: () =>
    request<ElectronicInvoiceConfiguration>('/api/electronic-invoicing/configuration'),
  getRecentTransmissions: () =>
    request<{ items: RecentElectronicInvoiceTransmission[] }>(
      '/api/electronic-invoicing/transmissions',
    ),
  getBillingInvoicePreflight,
  getIssuerFiscalLocation: () =>
    request<IssuerFiscalLocationResponse>('/api/electronic-invoicing/issuer-location', {
      cache: 'no-store',
    }),
  updateIssuerFiscalLocation: (input: { direccion: string; municipioId: string; motivo: string }) =>
    request<{
      ubicacionFiscal: IssuerFiscalLocation;
      changed: boolean;
    }>('/api/electronic-invoicing/issuer-location', {
      method: 'PUT',
      cache: 'no-store',
      body: JSON.stringify(input),
    }),
  upsertProfile: (input: {
    ambiente: IssuerEnvironment;
    responsabilidadesTributarias: string[];
    responsabilidadesTributariasReferencias: {
      declarationValue: string;
      dianCode: string;
    }[];
    zonaHorariaFiscal: string | null;
    motivo: string;
  }) =>
    request<ElectronicInvoiceIssuerProfile>('/api/electronic-invoicing/profiles', {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  createRange: (input: {
    ambiente: IssuerEnvironment;
    numeroAutorizacion: string;
    fechaAutorizacion: string;
    vigenciaDesde: string;
    vigenciaHasta: string;
    prefijo: string;
    numeroDesde: number;
    numeroHasta: number;
    motivo: string;
  }) =>
    request<ElectronicInvoiceNumberingRange>('/api/electronic-invoicing/ranges', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  deactivateRange: (id: string, motivo: string) =>
    request<ElectronicInvoiceNumberingRange>(
      `/api/electronic-invoicing/ranges/${encodeURIComponent(id)}/deactivate`,
      { method: 'PATCH', body: JSON.stringify({ motivo }) },
    ),
};
