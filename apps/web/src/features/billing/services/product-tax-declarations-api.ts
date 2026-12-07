export type ProductTaxComponentKind =
  | 'TAX_REFERENCE'
  | 'CLASSIFICATION_REFERENCE'
  | 'OTHER_REFERENCE';
export type ProductTaxReferenceSystem = 'DIAN' | 'MATIAS' | 'INTERNAL' | 'OTHER';

export interface ProductTaxDeclarationComponentInput {
  componentKind: ProductTaxComponentKind;
  referenceSystem: ProductTaxReferenceSystem;
  referenceCode: string;
  referenceLabelSnapshot: string;
  sourceLabel: string;
  sourceVersion?: string | null;
  sourceReference?: string | null;
  declaredRate?: number | null;
}

export interface CreateProductTaxDeclarationInput {
  idempotencyKey: string;
  declaredEffectiveFrom?: string | null;
  declaredEffectiveTo?: string | null;
  components: ProductTaxDeclarationComponentInput[];
}

export interface ProductTaxDeclaration {
  id: string;
  version: number;
  status: 'PENDING_REVIEW';
  reviewStatus: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUPERSEDED' | 'REVOKED' | 'EXPIRED';
  authoredByCurrentUser: boolean;
  contentHash: string | null;
  declaredEffectiveFrom: string | null;
  declaredEffectiveTo: string | null;
  createdAt: string;
  idempotentReplay?: boolean;
  components: Array<{
    position: number;
    componentKind: ProductTaxComponentKind;
    referenceSystem: ProductTaxReferenceSystem;
    referenceCode: string;
    referenceLabelSnapshot: string;
    sourceLabel: string;
    sourceVersion: string | null;
    sourceReference: string | null;
    declaredRate: string | null;
  }>;
  decisions: ProductTaxDecisionRecord[];
}

export type ProductTaxReviewAction = 'APPROVE' | 'REJECT';

export interface ProductTaxDeclarationAccess {
  CONSULT_PROPOSALS: boolean;
  CREATE_PROPOSALS: boolean;
  REVIEW_PROPOSALS: boolean;
  APPROVE_PROPOSALS: boolean;
  REJECT_PROPOSALS: boolean;
  SUPERSEDE_DECISIONS: boolean;
  REVOKE_DECISIONS: boolean;
  MANAGE_DELEGATIONS: boolean;
  APPLY_TREATMENT: boolean;
  SELF_REVIEW_EXCEPTION: boolean;
}

export interface ProductTaxApplicabilityEvidence {
  id: string;
  sha256: string;
  sourceLabel: string;
  sourceReference: string | null;
  createdAt: string;
}

export interface RecordProductTaxDecisionInput {
  idempotencyKey: string;
  action: ProductTaxReviewAction;
  reason: string;
  applicabilityEvidenceId?: string | null;
  validFrom?: string | null;
  validUntil?: string | null;
}

export interface ProductTaxDecisionRecord {
  id: string;
  declarationId: string;
  declarationVersion: number;
  declarationHash: string;
  sequence: number;
  action: 'APPROVE' | 'REJECT' | 'REVOKE' | 'SUPERSEDE';
  actorUserId: string;
  authorityGrantId: string;
  selfReviewExceptionGrantId: string | null;
  applicabilityEvidenceId: string | null;
  relatedDecisionId: string | null;
  replacementDecisionId: string | null;
  reason: string;
  validFrom: string | null;
  validUntil: string | null;
  createdAt: string;
  idempotentReplay?: boolean;
}

export interface TransitionProductTaxDecisionInput {
  idempotencyKey: string;
  reason: string;
  replacementDecisionId?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isNullableSha256(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && /^[a-f0-9]{64}$/.test(value));
}

function isComponent(value: unknown): value is ProductTaxDeclaration['components'][number] {
  return (
    isRecord(value) &&
    Number.isInteger(value.position) &&
    ['TAX_REFERENCE', 'CLASSIFICATION_REFERENCE', 'OTHER_REFERENCE'].includes(
      String(value.componentKind),
    ) &&
    ['DIAN', 'MATIAS', 'INTERNAL', 'OTHER'].includes(String(value.referenceSystem)) &&
    typeof value.referenceCode === 'string' &&
    typeof value.referenceLabelSnapshot === 'string' &&
    typeof value.sourceLabel === 'string' &&
    isNullableString(value.sourceVersion) &&
    isNullableString(value.sourceReference) &&
    isNullableString(value.declaredRate)
  );
}

function isDeclaration(value: unknown): value is ProductTaxDeclaration {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    Number.isInteger(value.version) &&
    value.status === 'PENDING_REVIEW' &&
    ['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'SUPERSEDED', 'REVOKED', 'EXPIRED'].includes(
      String(value.reviewStatus),
    ) &&
    typeof value.authoredByCurrentUser === 'boolean' &&
    isNullableSha256(value.contentHash) &&
    isNullableString(value.declaredEffectiveFrom) &&
    isNullableString(value.declaredEffectiveTo) &&
    typeof value.createdAt === 'string' &&
    Array.isArray(value.components) &&
    value.components.every(isComponent) &&
    Array.isArray(value.decisions) &&
    value.decisions.every(isDecision) &&
    (value.idempotentReplay === undefined || typeof value.idempotentReplay === 'boolean')
  );
}

function isDecision(value: unknown): value is ProductTaxDecisionRecord {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.declarationId === 'string' &&
    Number.isInteger(value.declarationVersion) &&
    typeof value.declarationHash === 'string' &&
    /^[a-f0-9]{64}$/.test(value.declarationHash) &&
    Number.isInteger(value.sequence) &&
    ['APPROVE', 'REJECT', 'REVOKE', 'SUPERSEDE'].includes(String(value.action)) &&
    typeof value.actorUserId === 'string' &&
    typeof value.authorityGrantId === 'string' &&
    isNullableString(value.selfReviewExceptionGrantId) &&
    isNullableString(value.applicabilityEvidenceId) &&
    isNullableString(value.relatedDecisionId) &&
    isNullableString(value.replacementDecisionId) &&
    typeof value.reason === 'string' &&
    isNullableString(value.validFrom) &&
    isNullableString(value.validUntil) &&
    typeof value.createdAt === 'string' &&
    (value.idempotentReplay === undefined || typeof value.idempotentReplay === 'boolean')
  );
}

export class ProductTaxDeclarationApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ProductTaxDeclarationApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const message = isRecord(body) ? body.message : undefined;
    throw new ProductTaxDeclarationApiError(
      typeof message === 'string'
        ? message
        : 'No fue posible consultar o guardar la declaración propuesta.',
      response.status,
    );
  }
  return body as T;
}

export const productTaxDeclarationsApi = {
  async list(productServiceId: string): Promise<ProductTaxDeclaration[]> {
    const result: unknown = await request(
      `/api/billing/products/${encodeURIComponent(productServiceId)}/tax-declarations`,
    );
    if (!Array.isArray(result) || !result.every(isDeclaration)) {
      throw new TypeError('No se pudo confirmar el historial de declaraciones tributarias.');
    }
    return result;
  },

  async create(
    productServiceId: string,
    input: CreateProductTaxDeclarationInput,
  ): Promise<ProductTaxDeclaration> {
    const result: unknown = await request(
      `/api/billing/products/${encodeURIComponent(productServiceId)}/tax-declarations`,
      { method: 'POST', body: JSON.stringify(input) },
    );
    if (!isDeclaration(result)) {
      throw new TypeError('No se pudo confirmar la declaración tributaria propuesta.');
    }
    return result;
  },

  async access(productServiceId: string): Promise<ProductTaxDeclarationAccess> {
    const result: unknown = await request(
      `/api/billing/products/${encodeURIComponent(productServiceId)}/tax-declarations/access`,
    );
    const keys = [
      'CONSULT_PROPOSALS',
      'CREATE_PROPOSALS',
      'REVIEW_PROPOSALS',
      'APPROVE_PROPOSALS',
      'REJECT_PROPOSALS',
      'SUPERSEDE_DECISIONS',
      'REVOKE_DECISIONS',
      'MANAGE_DELEGATIONS',
      'APPLY_TREATMENT',
      'SELF_REVIEW_EXCEPTION',
    ];
    if (!isRecord(result) || keys.some((key) => typeof result[key] !== 'boolean')) {
      throw new TypeError('No se pudo confirmar la autoridad tributaria disponible.');
    }
    return result as unknown as ProductTaxDeclarationAccess;
  },

  async applicabilityEvidence(): Promise<ProductTaxApplicabilityEvidence[]> {
    const result: unknown = await request('/api/billing/tax-authority/applicability-evidence');
    if (
      !Array.isArray(result) ||
      !result.every(
        (entry) =>
          isRecord(entry) &&
          typeof entry.id === 'string' &&
          typeof entry.sha256 === 'string' &&
          typeof entry.sourceLabel === 'string' &&
          isNullableString(entry.sourceReference) &&
          typeof entry.createdAt === 'string',
      )
    ) {
      throw new TypeError('No se pudo confirmar la evidencia tributaria disponible.');
    }
    return result as ProductTaxApplicabilityEvidence[];
  },

  async decide(
    productServiceId: string,
    declarationId: string,
    input: RecordProductTaxDecisionInput,
  ): Promise<ProductTaxDecisionRecord> {
    const result: unknown = await request(
      `/api/billing/products/${encodeURIComponent(productServiceId)}/tax-declarations/${encodeURIComponent(declarationId)}/decisions`,
      { method: 'POST', body: JSON.stringify(input) },
    );
    if (!isDecision(result)) {
      throw new TypeError('No se pudo confirmar la decisión tributaria.');
    }
    return result;
  },

  async transition(
    productServiceId: string,
    declarationId: string,
    decisionId: string,
    action: 'revoke' | 'supersede',
    input: TransitionProductTaxDecisionInput,
  ): Promise<ProductTaxDecisionRecord> {
    const result: unknown = await request(
      `/api/billing/products/${encodeURIComponent(productServiceId)}/tax-declarations/${encodeURIComponent(declarationId)}/decisions/${encodeURIComponent(decisionId)}/${action}`,
      { method: 'POST', body: JSON.stringify(input) },
    );
    if (!isDecision(result)) {
      throw new TypeError('No se pudo confirmar el cambio de la decisión tributaria.');
    }
    return result;
  },
};
