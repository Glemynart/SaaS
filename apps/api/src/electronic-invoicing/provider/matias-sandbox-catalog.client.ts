/**
 * Read-only access to MATIAS Sandbox's documented public catalogs.
 * This client is intentionally not an ElectronicInvoiceProviderPort and is not
 * registered in an application module: it cannot submit or reconcile invoices.
 */
export const MATIAS_SANDBOX_BASE_URL =
  'https://sandbox-api.matias-api.com/api/ubl2.1';

export const MATIAS_PUBLIC_CATALOG_PATHS = Object.freeze({
  destinationEnvironment: 'destination-environment',
  documentTypes: 'document-type',
  paymentMethods: 'payment-methods',
  paymentMeans: 'payment-means',
  identityDocuments: 'identity-documents',
  organizationTypes: 'organization-type',
  fiscalRegimes: 'fiscal-regime',
  accountingRegimes: 'accounting-regime',
  deliveryConditions: 'delivery-conditions',
  correctionNotes: 'correction-notes',
  discountCodes: 'discount-codes',
  operationTypes: 'operation-type',
  taxes: 'taxes',
  quantityUnits: 'quantity-units',
  itemIdentificationTypes: 'type-item-identifications',
  referencePrices: 'reference-price',
  cities: 'cities',
  departments: 'departments',
  countries: 'countries',
  currencies: 'currencies',
} as const);

export type MatiasPublicCatalog = keyof typeof MATIAS_PUBLIC_CATALOG_PATHS;

export type MatiasPublicCatalogResponse = Readonly<{
  success: true;
  dataRecords: Readonly<{ data: readonly Readonly<Record<string, unknown>>[] }>;
}>;

export type MatiasSandboxCatalogErrorCode =
  | 'INVALID_CATALOG'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'HTTP_ERROR'
  | 'REDIRECT_BLOCKED'
  | 'INVALID_CONTENT_TYPE'
  | 'INVALID_RESPONSE'
  | 'RESPONSE_TOO_LARGE';

export class MatiasSandboxCatalogError extends Error {
  constructor(
    readonly code: MatiasSandboxCatalogErrorCode,
    readonly statusCode?: number,
  ) {
    super('No fue posible consultar el catálogo público de MATIAS Sandbox.');
    this.name = 'MatiasSandboxCatalogError';
  }
}

const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 12_000;
const SANDBOX_ORIGIN = new URL(MATIAS_SANDBOX_BASE_URL).origin;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readBoundedJson(
  response: Response,
): Promise<MatiasPublicCatalogResponse> {
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) {
    throw new MatiasSandboxCatalogError('RESPONSE_TOO_LARGE');
  }
  if (!response.body) {
    throw new MatiasSandboxCatalogError('INVALID_RESPONSE');
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > MAX_RESPONSE_BYTES) {
          await reader.cancel();
          throw new MatiasSandboxCatalogError('RESPONSE_TOO_LARGE');
        }
        chunks.push(value);
      }
    } catch (error) {
      if (error instanceof MatiasSandboxCatalogError) throw error;
      throw new MatiasSandboxCatalogError('INVALID_RESPONSE');
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new MatiasSandboxCatalogError('INVALID_RESPONSE');
  }

  if (
    !isRecord(parsed) ||
    parsed.success !== true ||
    !isRecord(parsed.dataRecords) ||
    !Array.isArray(parsed.dataRecords.data) ||
    !parsed.dataRecords.data.every(isRecord)
  ) {
    throw new MatiasSandboxCatalogError('INVALID_RESPONSE');
  }

  return parsed as MatiasPublicCatalogResponse;
}

/**
 * The only accepted requests are GETs to the fixed Sandbox host and the
 * documented public catalog paths. No credentials or arbitrary URLs are used.
 */
export class MatiasSandboxCatalogClient {
  constructor(private readonly fetcher: typeof fetch = globalThis.fetch) {}

  async getPublicCatalog(
    catalog: MatiasPublicCatalog,
  ): Promise<MatiasPublicCatalogResponse> {
    if (
      !Object.prototype.hasOwnProperty.call(
        MATIAS_PUBLIC_CATALOG_PATHS,
        catalog,
      )
    ) {
      throw new MatiasSandboxCatalogError('INVALID_CATALOG');
    }

    const path = MATIAS_PUBLIC_CATALOG_PATHS[catalog];
    const url = new URL(`${MATIAS_SANDBOX_BASE_URL}/${path}`);
    if (
      url.protocol !== 'https:' ||
      url.origin !== SANDBOX_ORIGIN ||
      !url.pathname.startsWith('/api/ubl2.1/')
    ) {
      throw new MatiasSandboxCatalogError('INVALID_CATALOG');
    }

    const timeoutSignal = AbortSignal.timeout(TIMEOUT_MS);
    let response: Response;
    try {
      response = await this.fetcher(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'manual',
        signal: timeoutSignal,
      });
    } catch (error) {
      const name =
        isRecord(error) && typeof error.name === 'string' ? error.name : '';
      throw new MatiasSandboxCatalogError(
        name === 'TimeoutError' || name === 'AbortError'
          ? 'TIMEOUT'
          : 'NETWORK_ERROR',
      );
    }

    let responseLeftSandbox = false;
    try {
      responseLeftSandbox =
        response.url !== '' && new URL(response.url).origin !== SANDBOX_ORIGIN;
    } catch {
      responseLeftSandbox = true;
    }
    if (
      response.redirected ||
      responseLeftSandbox ||
      (response.status >= 300 && response.status < 400)
    ) {
      throw new MatiasSandboxCatalogError('REDIRECT_BLOCKED', response.status);
    }
    if (!response.ok) {
      throw new MatiasSandboxCatalogError('HTTP_ERROR', response.status);
    }
    if (
      !response.headers
        .get('content-type')
        ?.toLowerCase()
        .includes('application/json')
    ) {
      throw new MatiasSandboxCatalogError(
        'INVALID_CONTENT_TYPE',
        response.status,
      );
    }

    try {
      return await readBoundedJson(response);
    } catch (error) {
      if (timeoutSignal.aborted) {
        throw new MatiasSandboxCatalogError('TIMEOUT');
      }
      throw error;
    }
  }
}
