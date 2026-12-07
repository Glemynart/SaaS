import type { FiscalUnitCandidateV2 } from '@saas/types';
import { DIAN_FE_UNIT_CATALOG_SOURCE_V1_9_2026_2 } from './dian-fe-unit-catalog-v1_9-2026_2';

const MAX_UNIT_CANDIDATES = 100;

export type FiscalUnitCodeResolution =
  | { readonly status: 'UNIQUE'; readonly candidate: FiscalUnitCandidateV2 }
  | {
      readonly status: 'AMBIGUOUS';
      readonly candidates: readonly FiscalUnitCandidateV2[];
    }
  | { readonly status: 'NOT_FOUND' };

export interface FiscalUnitCandidateSearchResult {
  readonly candidates: readonly FiscalUnitCandidateV2[];
  readonly ambiguousCodes: readonly string[];
  readonly truncated: boolean;
}

interface SourceEntry {
  readonly code: string;
  readonly label: string;
  readonly sourceCell: string;
  readonly sourceCode?: string;
  readonly note?: string;
}

const sourceEntries: readonly SourceEntry[] =
  DIAN_FE_UNIT_CATALOG_SOURCE_V1_9_2026_2.entries;

function toCandidate(entry: SourceEntry): FiscalUnitCandidateV2 {
  return {
    status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN',
    provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED',
    source: 'DIAN_FE_TOOLBOX',
    catalogId: 'DIAN_FE_UNIT_OF_MEASURE',
    catalogVersion: null,
    validFrom: null,
    sourceReleaseLabel: DIAN_FE_UNIT_CATALOG_SOURCE_V1_9_2026_2.packageLabel,
    sourceArchiveSha256: DIAN_FE_UNIT_CATALOG_SOURCE_V1_9_2026_2.archiveSha256,
    sourceWorkbookPath:
      DIAN_FE_UNIT_CATALOG_SOURCE_V1_9_2026_2.sourceWorkbookPath,
    sourceWorkbookSha256:
      DIAN_FE_UNIT_CATALOG_SOURCE_V1_9_2026_2.sourceWorkbookSha256,
    worksheet: DIAN_FE_UNIT_CATALOG_SOURCE_V1_9_2026_2.worksheet,
    controlChangeEvidence:
      DIAN_FE_UNIT_CATALOG_SOURCE_V1_9_2026_2.controlChangeEvidence,
    controlChangeRow: DIAN_FE_UNIT_CATALOG_SOURCE_V1_9_2026_2.controlChangeRow,
    controlChangeLabel:
      DIAN_FE_UNIT_CATALOG_SOURCE_V1_9_2026_2.controlChangeLabel,
    verifiedAt: DIAN_FE_UNIT_CATALOG_SOURCE_V1_9_2026_2.verifiedAt,
    code: entry.code,
    label: entry.label,
    sourceCell: entry.sourceCell,
    ...(entry.sourceCode ? { sourceCode: entry.sourceCode } : {}),
    ...(entry.note ? { note: entry.note } : {}),
  };
}

const entriesByCode = new Map<string, readonly SourceEntry[]>();
for (const entry of sourceEntries) {
  const current = entriesByCode.get(entry.code) ?? [];
  entriesByCode.set(entry.code, [...current, entry]);
}

export function resolveFiscalUnitCandidate(
  code: string,
): FiscalUnitCodeResolution {
  const normalizedCode = code.trim();
  if (!normalizedCode) return { status: 'NOT_FOUND' };
  const matches = entriesByCode.get(normalizedCode) ?? [];
  if (matches.length === 0) return { status: 'NOT_FOUND' };
  const candidates = matches.map(toCandidate);
  if (candidates.length !== 1) return { status: 'AMBIGUOUS', candidates };
  return { status: 'UNIQUE', candidate: candidates[0] };
}

export function searchUniqueFiscalUnitCandidates(
  query: string,
): FiscalUnitCandidateSearchResult {
  const normalizedQuery = query.trim().toLocaleLowerCase('es-CO');
  if (!normalizedQuery) {
    return { candidates: [], ambiguousCodes: [], truncated: false };
  }

  const matchingEntries = sourceEntries.filter((entry) =>
    `${entry.code} ${entry.label}`
      .toLocaleLowerCase('es-CO')
      .includes(normalizedQuery),
  );
  const matchingCodes = [
    ...new Set(matchingEntries.map((entry) => entry.code)),
  ];
  const ambiguousCodes = matchingCodes
    .filter((code) => (entriesByCode.get(code)?.length ?? 0) > 1)
    .sort((left, right) => left.localeCompare(right, 'en'));
  const uniqueEntries = matchingCodes
    .flatMap((code) => {
      const sourceRows = entriesByCode.get(code) ?? [];
      return sourceRows.length === 1 ? sourceRows : [];
    })
    .sort((left, right) => left.code.localeCompare(right.code, 'en'));

  const exact = uniqueEntries.find((entry) => entry.code === query.trim());
  if (exact) {
    uniqueEntries.splice(uniqueEntries.indexOf(exact), 1);
    uniqueEntries.unshift(exact);
  }

  return {
    candidates: uniqueEntries.slice(0, MAX_UNIT_CANDIDATES).map(toCandidate),
    ambiguousCodes,
    truncated: uniqueEntries.length > MAX_UNIT_CANDIDATES,
  };
}

export function isFiscalUnitCandidateSnapshot(
  value: unknown,
): value is FiscalUnitCandidateV2 {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return false;
  const candidate = value as Record<string, unknown>;
  const resolution =
    typeof candidate.code === 'string'
      ? resolveFiscalUnitCandidate(candidate.code)
      : { status: 'NOT_FOUND' as const };
  return (
    resolution.status === 'UNIQUE' &&
    candidate.status ===
      'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN' &&
    candidate.provenance === 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED' &&
    candidate.source === 'DIAN_FE_TOOLBOX' &&
    candidate.catalogId === 'DIAN_FE_UNIT_OF_MEASURE' &&
    candidate.catalogVersion === null &&
    candidate.validFrom === null &&
    candidate.sourceArchiveSha256 ===
      DIAN_FE_UNIT_CATALOG_SOURCE_V1_9_2026_2.archiveSha256 &&
    candidate.sourceWorkbookSha256 ===
      DIAN_FE_UNIT_CATALOG_SOURCE_V1_9_2026_2.sourceWorkbookSha256 &&
    candidate.label === resolution.candidate.label &&
    candidate.sourceCell === resolution.candidate.sourceCell &&
    candidate.sourceReleaseLabel ===
      DIAN_FE_UNIT_CATALOG_SOURCE_V1_9_2026_2.packageLabel &&
    typeof candidate.verifiedAt === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(candidate.verifiedAt)
  );
}
