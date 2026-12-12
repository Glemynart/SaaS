import type {
  FiscalCatalogCandidateV2,
  FiscalCatalogResolutionV2,
  IssuerTaxResponsibilityReferenceV1,
} from '@saas/types';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTaxResponsibilityCandidate(
  value: unknown,
): value is FiscalCatalogCandidateV2 {
  if (!isObject(value)) return false;
  return (
    value.catalogId === 'DIAN_FE_TAX_RESPONSIBILITY' &&
    value.source === 'DIAN_FE_TOOLBOX' &&
    value.provenance === 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED' &&
    typeof value.sourceReleaseLabel === 'string' &&
    /^[a-f0-9]{64}$/.test(String(value.sourceArchiveSha256)) &&
    typeof value.sourceWorkbookPath === 'string' &&
    /^[a-f0-9]{64}$/.test(String(value.sourceWorkbookSha256)) &&
    typeof value.worksheet === 'string' &&
    typeof value.sourceCell === 'string' &&
    typeof value.verifiedAt === 'string' &&
    !Number.isNaN(Date.parse(value.verifiedAt)) &&
    typeof value.code === 'string' &&
    typeof value.label === 'string' &&
    ((value.status === 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN' &&
      value.catalogVersion === null &&
      value.validFrom === null) ||
      (value.status === 'SOURCE_ARCHIVE_VALUE_VERIFIED_WITH_CATALOG_VALIDITY' &&
        typeof value.catalogVersion === 'string' &&
        typeof value.validFrom === 'string' &&
        !Number.isNaN(Date.parse(value.validFrom))))
  );
}

export function isIssuerTaxResponsibilityReference(
  value: unknown,
): value is IssuerTaxResponsibilityReferenceV1 {
  return (
    isObject(value) &&
    typeof value.declarationValue === 'string' &&
    value.declarationValue.trim().length > 0 &&
    value.declarationValue.trim() === value.declarationValue &&
    value.selectionSource === 'ADMIN_EXPLICIT_CANDIDATE_SELECTION' &&
    typeof value.selectedAt === 'string' &&
    !Number.isNaN(Date.parse(value.selectedAt)) &&
    new Date(value.selectedAt).toISOString() === value.selectedAt &&
    isTaxResponsibilityCandidate(value.candidate)
  );
}

export function readIssuerTaxResponsibilityReferences(
  value: unknown,
): IssuerTaxResponsibilityReferenceV1[] {
  if (!Array.isArray(value)) return [];
  const valid = value.filter(isIssuerTaxResponsibilityReference);
  const counts = new Map<string, number>();
  for (const reference of valid) {
    counts.set(
      reference.declarationValue,
      (counts.get(reference.declarationValue) ?? 0) + 1,
    );
  }
  return valid.filter(
    (reference) => counts.get(reference.declarationValue) === 1,
  );
}

export function sameTaxResponsibilityCandidateSnapshot(
  left: FiscalCatalogCandidateV2,
  right: FiscalCatalogCandidateV2,
): boolean {
  return (
    left.status === right.status &&
    left.catalogId === right.catalogId &&
    left.source === right.source &&
    left.provenance === right.provenance &&
    left.sourceReleaseLabel === right.sourceReleaseLabel &&
    left.sourceArchiveSha256 === right.sourceArchiveSha256 &&
    left.archiveSignature === right.archiveSignature &&
    left.officialReferenceUrl === right.officialReferenceUrl &&
    left.directDownloadUrl === right.directDownloadUrl &&
    left.sourceWorkbookPath === right.sourceWorkbookPath &&
    left.sourceWorkbookSha256 === right.sourceWorkbookSha256 &&
    left.worksheet === right.worksheet &&
    left.sourceCell === right.sourceCell &&
    left.verifiedAt === right.verifiedAt &&
    left.code === right.code &&
    left.label === right.label &&
    left.sourceCode === right.sourceCode &&
    left.note === right.note &&
    left.authorityReference === right.authorityReference &&
    left.catalogVersion === right.catalogVersion &&
    left.validFrom === right.validFrom
  );
}

export function isCurrentTaxResponsibilityCandidateSelection(
  candidate: FiscalCatalogCandidateV2,
  resolution: FiscalCatalogResolutionV2,
): boolean {
  if (resolution.status !== 'RESOLVED') return false;
  const reference = resolution.reference;
  const evidence = reference.sourceEvidence;
  return (
    candidate.status ===
      'SOURCE_ARCHIVE_VALUE_VERIFIED_WITH_CATALOG_VALIDITY' &&
    evidence !== undefined &&
    candidate.catalogId === reference.catalogId &&
    candidate.source === reference.source &&
    candidate.code === reference.code &&
    candidate.label === reference.label &&
    candidate.catalogVersion === reference.catalogVersion &&
    candidate.validFrom === reference.validFrom &&
    candidate.sourceReleaseLabel === evidence.sourceReleaseLabel &&
    candidate.sourceArchiveSha256 === evidence.archiveSha256 &&
    candidate.officialReferenceUrl === evidence.officialReferenceUrl &&
    candidate.directDownloadUrl === evidence.directDownloadUrl &&
    candidate.sourceWorkbookPath === evidence.sourceWorkbookPath &&
    candidate.sourceWorkbookSha256 === evidence.sourceWorkbookSha256 &&
    candidate.worksheet === evidence.worksheet &&
    candidate.sourceCell === evidence.sourceCell
  );
}
