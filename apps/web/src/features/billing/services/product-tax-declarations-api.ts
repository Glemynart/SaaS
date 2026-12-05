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
    isNullableSha256(value.contentHash) &&
    isNullableString(value.declaredEffectiveFrom) &&
    isNullableString(value.declaredEffectiveTo) &&
    typeof value.createdAt === 'string' &&
    Array.isArray(value.components) &&
    value.components.every(isComponent) &&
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
};
