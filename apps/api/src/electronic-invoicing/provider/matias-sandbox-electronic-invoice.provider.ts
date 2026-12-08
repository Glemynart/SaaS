import { createHash } from 'node:crypto';
import {
  ElectronicInvoiceProviderNotSentError,
  type ElectronicInvoiceProviderOutcome,
  type ElectronicInvoiceReconciliation,
  type ElectronicInvoiceSubmission,
  type ElectronicInvoiceProviderPort,
} from './electronic-invoice-provider.port';

export const MATIAS_SANDBOX_API_BASE_URL =
  'https://sandbox-api.matias-api.com/api/ubl2.1';

const MAX_REQUEST_BYTES = 5 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const MAX_EVIDENCE_MANIFEST_ENTRIES = 10;
const DEFAULT_TIMEOUT_MS = 12_000;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UUID_NAMESPACE = Buffer.from('3d497a4d0fc74b8eac5df0dc9c97a121', 'hex');

export type MatiasSandboxTenantCredentials = Readonly<{
  /** The resolver must prove this credential belongs to the requested tenant. */
  tenantId: string;
  bearerToken: string;
  clientUuid?: string;
}>;

export interface MatiasSandboxCredentialResolver {
  resolveForTenant(
    tenantId: string,
  ): Promise<MatiasSandboxTenantCredentials | null>;
}

/** Provider mapping must be explicit and versioned; no DIAN/MATIAS mapping is guessed here. */
export interface MatiasSandboxInvoicePayloadMapper {
  map(submission: ElectronicInvoiceSubmission): unknown;
}

export type MatiasEvidenceManifestEntry = Readonly<{
  documentUuid: string;
  artifactId: string;
  type: string;
  fileName: string;
}>;

export type MatiasEvidenceManifestResult = Readonly<{
  status: 'AVAILABLE' | 'NOT_FOUND' | 'UNAVAILABLE';
  files: readonly MatiasEvidenceManifestEntry[];
}>;

type JsonHttpResult = Readonly<{
  kind: 'JSON';
  status: number;
  bytes: Buffer;
  value: unknown;
}>;

type HttpResult =
  | JsonHttpResult
  | Readonly<{ kind: 'UNAVAILABLE' }>
  | Readonly<{ kind: 'NOT_SENT'; code: 'PROVIDER_REQUEST_REJECTED' }>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function scalar(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function stableJson(value: unknown, ancestors = new Set<object>()): string {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return JSON.stringify(value);
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return JSON.stringify(value);
  }
  if (typeof value !== 'object' || ancestors.has(value)) {
    throw new Error('invalid JSON value');
  }

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return `[${value.map((item) => stableJson(item, ancestors)).join(',')}]`;
    }
    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new Error('invalid JSON object');
    }
    const record = value as Record<string, unknown>;
    const entries = Object.keys(record)
      .sort()
      .map((key) => {
        if (record[key] === undefined) throw new Error('undefined JSON value');
        return `${JSON.stringify(key)}:${stableJson(record[key], ancestors)}`;
      });
    return `{${entries.join(',')}}`;
  } finally {
    ancestors.delete(value);
  }
}

function containsCredentialField(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsCredentialField);
  if (!isRecord(value)) return false;
  return Object.entries(value).some(([key, nested]) => {
    const normalized = key.toLowerCase().replace(/[-_]/g, '');
    return (
      [
        'authorization',
        'token',
        'bearertoken',
        'accesstoken',
        'apikey',
        'password',
        'secret',
      ].includes(normalized) || containsCredentialField(nested)
    );
  });
}

/** RFC 4122 v5-compatible deterministic UUID from the durable internal event identity. */
export function deriveMatiasSandboxUuid(
  submission: Pick<
    ElectronicInvoiceSubmission,
    'tenantId' | 'invoiceId' | 'eventId' | 'idempotencyKey'
  >,
): string {
  const name = [
    submission.tenantId,
    submission.invoiceId,
    submission.eventId,
    submission.idempotencyKey,
  ].join('\u0000');
  const digest = createHash('sha1')
    .update(UUID_NAMESPACE)
    .update(name, 'utf8')
    .digest();
  const bytes = Buffer.from(digest.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * MATIAS Sandbox transport. It is deliberately not registered in Nest.
 * Credentials and the provider mapper are injected per caller; the host is
 * fixed, redirects are blocked, and ambiguous responses are never retried.
 */
export class MatiasSandboxElectronicInvoiceProvider implements ElectronicInvoiceProviderPort {
  readonly providerId = 'matias-sandbox';
  readonly contractVersion = 'matias-sandbox-contract-v1';

  constructor(
    private readonly credentialResolver: MatiasSandboxCredentialResolver,
    private readonly mapper: MatiasSandboxInvoicePayloadMapper,
    private readonly fetcher: typeof fetch = globalThis.fetch,
    private readonly timeoutMs = DEFAULT_TIMEOUT_MS,
  ) {}

  async submit(
    submission: ElectronicInvoiceSubmission,
  ): Promise<ElectronicInvoiceProviderOutcome> {
    const credentials = await this.resolveCredentials(submission.tenantId);
    const uuid = deriveMatiasSandboxUuid(submission);
    let mapped: unknown;
    try {
      mapped = await this.mapper.map(submission);
    } catch {
      throw new ElectronicInvoiceProviderNotSentError(
        'PROVIDER_MAPPING_UNAVAILABLE',
      );
    }
    if (!isRecord(mapped) || Array.isArray(mapped)) {
      throw new ElectronicInvoiceProviderNotSentError(
        'PROVIDER_MAPPING_UNAVAILABLE',
      );
    }
    if (mapped.uuid !== undefined && mapped.uuid !== uuid) {
      throw new ElectronicInvoiceProviderNotSentError(
        'PROVIDER_MAPPING_UNAVAILABLE',
      );
    }
    const payload = { ...mapped, uuid };
    if (containsCredentialField(payload)) {
      throw new ElectronicInvoiceProviderNotSentError(
        'PROVIDER_MAPPING_UNAVAILABLE',
      );
    }

    let body: string;
    try {
      body = stableJson(payload);
    } catch {
      throw new ElectronicInvoiceProviderNotSentError(
        'PROVIDER_MAPPING_UNAVAILABLE',
      );
    }
    if (Buffer.byteLength(body, 'utf8') > MAX_REQUEST_BYTES) {
      throw new ElectronicInvoiceProviderNotSentError(
        'PROVIDER_MAPPING_UNAVAILABLE',
      );
    }

    const result = await this.requestJson('POST', 'invoice', credentials, body);
    if (result.kind === 'NOT_SENT') {
      throw new ElectronicInvoiceProviderNotSentError(result.code);
    }
    if (result.kind !== 'JSON') {
      return { status: 'UNKNOWN' };
    }
    return classifySubmissionResponse(result);
  }

  async reconcile(
    request: ElectronicInvoiceReconciliation,
  ): Promise<ElectronicInvoiceProviderOutcome> {
    const credentials = await this.resolveCredentials(request.tenantId);
    const uuid = deriveMatiasSandboxUuid(request);
    const result = await this.requestJson(
      'GET',
      `documents/${encodeURIComponent(uuid)}`,
      credentials,
    );
    if (result.kind !== 'JSON' || result.status < 200 || result.status >= 300) {
      return { status: 'UNKNOWN' };
    }
    if (!isRecord(result.value) || result.value.success !== true) {
      return { status: 'UNKNOWN', evidence: responseEvidence(result.bytes) };
    }
    const dataRecord = result.value.dataRecord;
    if (dataRecord === null) {
      return { status: 'UNKNOWN' };
    }
    if (!isRecord(dataRecord)) {
      return { status: 'UNKNOWN', evidence: responseEvidence(result.bytes) };
    }
    const document = isRecord(dataRecord.shipping_history)
      ? dataRecord.shipping_history
      : dataRecord;
    const providerReference = providerReferenceFrom(document);
    const validity = document.is_valid;
    if (validity === 1 || validity === true) {
      if (!providerReference) {
        return { status: 'UNKNOWN', evidence: responseEvidence(result.bytes) };
      }
      // The documented status response has no provider acceptance timestamp;
      // do not substitute this process's observation time.
      return {
        status: 'ACCEPTED',
        providerReference,
        evidence: responseEvidence(result.bytes),
      };
    }

    const response = isRecord(document.response)
      ? document.response
      : undefined;
    const statusCode = scalar(response?.StatusCode);
    if (response?.IsValid === 'false' && statusCode && statusCode !== '98') {
      return {
        status: 'REJECTED',
        ...(providerReference ? { providerReference } : {}),
        issues: [{ code: 'MATIAS_FISCAL_REJECTED' }],
        evidence: responseEvidence(result.bytes),
      };
    }
    return {
      status: 'PENDING',
      ...(providerReference ? { providerReference } : {}),
      evidence: responseEvidence(result.bytes),
    };
  }

  /**
   * Reads MATIAS' documented files manifest after reconciliation. Provider
   * paths/URLs are intentionally discarded and never followed; the response
   * contains metadata only, not downloaded or persisted files.
   */
  async listEvidenceManifest(
    request: ElectronicInvoiceReconciliation,
  ): Promise<MatiasEvidenceManifestResult> {
    const credentials = await this.resolveCredentials(request.tenantId);
    const antiDuplicateUuid = deriveMatiasSandboxUuid(request);
    const lookup = await this.requestJson(
      'GET',
      `documents/${encodeURIComponent(antiDuplicateUuid)}`,
      credentials,
    );
    if (
      lookup.kind !== 'JSON' ||
      lookup.status < 200 ||
      lookup.status >= 300 ||
      !isRecord(lookup.value) ||
      lookup.value.success !== true
    ) {
      return { status: 'UNAVAILABLE', files: [] };
    }
    if (lookup.value.dataRecord === null) {
      return { status: 'NOT_FOUND', files: [] };
    }
    if (!isRecord(lookup.value.dataRecord)) {
      return { status: 'UNAVAILABLE', files: [] };
    }
    const dataRecord = lookup.value.dataRecord;
    const shippingHistory = isRecord(dataRecord.shipping_history)
      ? dataRecord.shipping_history
      : dataRecord;
    const documentUuid = [
      dataRecord.document_uuid,
      shippingHistory.uuid,
      dataRecord.uuid,
    ].find(isUuid);
    if (!isUuid(documentUuid)) {
      return { status: 'UNAVAILABLE', files: [] };
    }

    const manifest = await this.requestJson(
      'GET',
      `documents/${encodeURIComponent(documentUuid)}/files`,
      credentials,
    );
    if (
      manifest.kind !== 'JSON' ||
      manifest.status < 200 ||
      manifest.status >= 300 ||
      !isRecord(manifest.value) ||
      manifest.value.success !== true ||
      !isRecord(manifest.value.dataRecords) ||
      !Array.isArray(manifest.value.dataRecords.data) ||
      manifest.value.dataRecords.data.length > MAX_EVIDENCE_MANIFEST_ENTRIES
    ) {
      return { status: 'UNAVAILABLE', files: [] };
    }

    const files: MatiasEvidenceManifestEntry[] = [];
    for (const entry of manifest.value.dataRecords.data) {
      if (!isRecord(entry)) return { status: 'UNAVAILABLE', files: [] };
      const artifactId = scalar(entry.uuid);
      const type = scalar(entry.type);
      const fileName = scalar(entry.file_name);
      if (entry.document_uuid !== documentUuid) {
        return { status: 'UNAVAILABLE', files: [] };
      }
      if (
        !artifactId ||
        artifactId.length > 200 ||
        !/^[a-zA-Z0-9_-]+$/.test(artifactId) ||
        !type ||
        type.length > 40 ||
        !/^[a-zA-Z0-9 _-]+$/.test(type) ||
        !fileName ||
        fileName.length > 180 ||
        fileName.includes('/') ||
        fileName.includes('\\') ||
        [...fileName].some((character) => character.charCodeAt(0) < 0x20)
      ) {
        return { status: 'UNAVAILABLE', files: [] };
      }
      files.push({ documentUuid, artifactId, type, fileName });
    }
    return { status: 'AVAILABLE', files };
  }

  private async resolveCredentials(
    tenantId: string,
  ): Promise<MatiasSandboxTenantCredentials> {
    let credentials: MatiasSandboxTenantCredentials | null;
    try {
      credentials = await this.credentialResolver.resolveForTenant(tenantId);
    } catch {
      throw new ElectronicInvoiceProviderNotSentError(
        'PROVIDER_CREDENTIALS_UNAVAILABLE',
      );
    }
    if (
      !credentials ||
      credentials.tenantId !== tenantId ||
      !credentials.bearerToken.trim() ||
      credentials.bearerToken.length > 8192 ||
      /[\r\n]/.test(credentials.bearerToken) ||
      (credentials.clientUuid !== undefined && !isUuid(credentials.clientUuid))
    ) {
      throw new ElectronicInvoiceProviderNotSentError(
        'PROVIDER_CREDENTIALS_UNAVAILABLE',
      );
    }
    return credentials;
  }

  private async requestJson(
    method: 'GET' | 'POST',
    path: string,
    credentials: MatiasSandboxTenantCredentials,
    body?: string,
  ): Promise<HttpResult> {
    const url = new URL(`${MATIAS_SANDBOX_API_BASE_URL}/${path}`);
    if (credentials.clientUuid) {
      url.searchParams.set('client_uuid', credentials.clientUuid);
    }
    if (
      url.protocol !== 'https:' ||
      url.origin !== new URL(MATIAS_SANDBOX_API_BASE_URL).origin ||
      !url.pathname.startsWith('/api/ubl2.1/')
    ) {
      return { kind: 'UNAVAILABLE' };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      let response: Response;
      try {
        response = await this.fetcher(url, {
          method,
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${credentials.bearerToken}`,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(body ? { body } : {}),
          cache: 'no-store',
          redirect: 'manual',
          signal: controller.signal,
        });
      } catch {
        return { kind: 'UNAVAILABLE' };
      }

      let responseLeftSandbox = false;
      try {
        responseLeftSandbox =
          response.url !== '' &&
          new URL(response.url).origin !==
            new URL(MATIAS_SANDBOX_API_BASE_URL).origin;
      } catch {
        responseLeftSandbox = true;
      }
      if (
        response.redirected ||
        (response.status >= 300 && response.status < 400) ||
        responseLeftSandbox
      ) {
        return { kind: 'UNAVAILABLE' };
      }
      if (
        response.headers.get('x-matias-environment')?.trim().toLowerCase() !==
        'sandbox'
      ) {
        return { kind: 'UNAVAILABLE' };
      }
      if ([401, 403, 422].includes(response.status)) {
        return { kind: 'NOT_SENT', code: 'PROVIDER_REQUEST_REJECTED' };
      }
      if (
        !response.headers
          .get('content-type')
          ?.toLowerCase()
          .includes('application/json')
      ) {
        return { kind: 'UNAVAILABLE' };
      }

      const bytes = await readBoundedBody(response, controller.signal);
      if (!bytes) return { kind: 'UNAVAILABLE' };
      let value: unknown;
      try {
        value = JSON.parse(bytes.toString('utf8'));
      } catch {
        return { kind: 'UNAVAILABLE' };
      }
      return { kind: 'JSON', status: response.status, bytes, value };
    } finally {
      clearTimeout(timeout);
    }
  }
}

async function readBoundedBody(
  response: Response,
  signal: AbortSignal,
): Promise<Buffer | undefined> {
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    return undefined;
  }
  if (!response.body || signal.aborted) return undefined;
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES || signal.aborted) {
        await reader.cancel().catch(() => undefined);
        return undefined;
      }
      chunks.push(Buffer.from(value));
    }
  } catch {
    return undefined;
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

function providerReferenceFrom(
  value: Record<string, unknown>,
): string | undefined {
  const response = isRecord(value.response) ? value.response : undefined;
  for (const candidate of [
    value.uuid,
    value.XmlDocumentKey,
    response?.XmlDocumentKey,
  ]) {
    const reference = scalar(candidate);
    if (reference && reference.length <= 200) return reference;
  }
  return undefined;
}

function responseEvidence(bytes: Buffer) {
  return {
    contentType: 'application/json',
    bytes: Buffer.from(bytes),
  } as const;
}

function classifySubmissionResponse(
  result: JsonHttpResult,
): ElectronicInvoiceProviderOutcome {
  if (!isRecord(result.value)) {
    return { status: 'UNKNOWN', evidence: responseEvidence(result.bytes) };
  }
  const response = isRecord(result.value.response)
    ? result.value.response
    : undefined;
  const statusCode = scalar(response?.StatusCode);
  const code = scalar(result.value.code);
  if (
    result.status === 409 &&
    (code === 'DOCUMENT_IN_TRANSMISSION' || code === 'DOCUMENT_IN_VALIDATION')
  ) {
    return { status: 'PENDING', evidence: responseEvidence(result.bytes) };
  }
  if (result.status < 200 || result.status >= 300) {
    return { status: 'UNKNOWN', evidence: responseEvidence(result.bytes) };
  }
  const messageCode = [code, result.value.errorCode, result.value.message]
    .map(scalar)
    .filter((value): value is string => value !== undefined);
  if (statusCode === '98' || messageCode.includes('DOCUMENT_IN_TRANSMISSION')) {
    return { status: 'PENDING', evidence: responseEvidence(result.bytes) };
  }
  if (messageCode.includes('DOCUMENT_POSSIBLY_SENT')) {
    return { status: 'UNKNOWN', evidence: responseEvidence(result.bytes) };
  }

  const providerReference = providerReferenceFrom(result.value);
  if (
    response?.IsValid === 'true' &&
    statusCode === '00' &&
    providerReference
  ) {
    return {
      status: 'ACCEPTED',
      providerReference,
      evidence: responseEvidence(result.bytes),
    };
  }
  if (response?.IsValid === 'false' && statusCode && statusCode !== '98') {
    return {
      status: 'REJECTED',
      ...(providerReference ? { providerReference } : {}),
      issues: [{ code: 'MATIAS_FISCAL_REJECTED' }],
      evidence: responseEvidence(result.bytes),
    };
  }
  return { status: 'UNKNOWN', evidence: responseEvidence(result.bytes) };
}
