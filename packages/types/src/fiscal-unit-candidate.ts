/**
 * A unit row copied from a byte-identified DIAN toolbox workbook. The source
 * version and effective date of the individual table remain unverified, so a
 * candidate is not a legal-validity assertion or authorization to transmit.
 */
export interface FiscalUnitCandidateV2 {
  readonly status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN';
  readonly provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED';
  readonly source: 'DIAN_FE_TOOLBOX';
  readonly catalogId: 'DIAN_FE_UNIT_OF_MEASURE';
  readonly catalogVersion: null;
  readonly validFrom: null;
  readonly sourceReleaseLabel: string;
  readonly sourceArchiveSha256: string;
  readonly sourceWorkbookPath: string;
  readonly sourceWorkbookSha256: string;
  readonly worksheet: string;
  readonly controlChangeEvidence: string;
  readonly controlChangeRow: number;
  readonly controlChangeLabel: string;
  readonly verifiedAt: string;
  readonly code: string;
  readonly label: string;
  readonly sourceCell: string;
  readonly sourceCode?: string;
  readonly note?: string;
}
