import type { FiscalUnitCandidateV2 } from '@saas/types';

export interface FiscalUnitCandidateSearchResult {
  readonly candidates: readonly FiscalUnitCandidateV2[];
  readonly ambiguousCodes: readonly string[];
  readonly truncated: boolean;
}

export class FiscalUnitCandidateApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FiscalUnitCandidateApiError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCandidate(value: unknown): value is FiscalUnitCandidateV2 {
  if (!isRecord(value)) return false;
  return (
    value.status === 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN' &&
    value.provenance === 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED' &&
    value.source === 'DIAN_FE_TOOLBOX' &&
    value.catalogId === 'DIAN_FE_UNIT_OF_MEASURE' &&
    value.catalogVersion === null &&
    value.validFrom === null &&
    typeof value.sourceReleaseLabel === 'string' &&
    /^[a-f0-9]{64}$/.test(String(value.sourceArchiveSha256)) &&
    typeof value.sourceWorkbookPath === 'string' &&
    /^[a-f0-9]{64}$/.test(String(value.sourceWorkbookSha256)) &&
    typeof value.worksheet === 'string' &&
    typeof value.controlChangeEvidence === 'string' &&
    typeof value.controlChangeRow === 'number' &&
    typeof value.controlChangeLabel === 'string' &&
    typeof value.verifiedAt === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.verifiedAt) &&
    typeof value.code === 'string' &&
    value.code.trim().length > 0 &&
    typeof value.label === 'string' &&
    value.label.trim().length > 0 &&
    typeof value.sourceCell === 'string' &&
    value.sourceCell.trim().length > 0
  );
}

export async function getFiscalUnitCandidates(
  search: string,
  signal?: AbortSignal,
): Promise<FiscalUnitCandidateSearchResult> {
  const query = new URLSearchParams({ search: search.trim() });
  let response: Response;
  try {
    response = await fetch(
      `/api/electronic-invoicing/catalogs/unit-of-measure?${query.toString()}`,
      { method: 'GET', cache: 'no-store', signal },
    );
  } catch {
    throw new FiscalUnitCandidateApiError('No se pudo consultar el catálogo de unidades.');
  }
  if (!response.ok) {
    throw new FiscalUnitCandidateApiError(
      response.status === 401
        ? 'La sesión no está disponible. Inicie sesión nuevamente.'
        : response.status === 403
          ? 'Su usuario no tiene permiso para consultar unidades.'
          : 'No se pudo consultar el catálogo de unidades.',
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new FiscalUnitCandidateApiError('La respuesta del catálogo no es válida.');
  }
  if (
    !isRecord(body) ||
    !Array.isArray(body.candidates) ||
    !body.candidates.every(isCandidate) ||
    !Array.isArray(body.ambiguousCodes) ||
    !body.ambiguousCodes.every((code) => typeof code === 'string') ||
    typeof body.truncated !== 'boolean'
  ) {
    throw new FiscalUnitCandidateApiError('La respuesta del catálogo no cumple el contrato.');
  }
  return body as unknown as FiscalUnitCandidateSearchResult;
}
