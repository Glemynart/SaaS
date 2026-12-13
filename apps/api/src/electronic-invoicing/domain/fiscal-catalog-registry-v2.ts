import type {
  FiscalCatalogCandidateV2,
  FiscalCatalogIdV2,
  FiscalCatalogReferenceV2,
  FiscalCatalogResolutionV2,
} from '@saas/types';
import {
  DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2,
  DIAN_FE_TOOLBOX_TABLES_V1_9_2026_2,
} from './dian-fe-toolbox-v1_9-2026_2';

export type FiscalCatalogId = FiscalCatalogIdV2;
export type FiscalCatalogResolution = FiscalCatalogResolutionV2;

interface CatalogEntry {
  readonly code: string;
  readonly label: string;
  readonly sourceCell?: string;
  readonly sourceFields?: readonly {
    readonly name: string;
    readonly sourceCell: string;
    readonly value: string | null;
  }[];
  readonly sourceCode?: string;
  readonly note?: string;
}

interface CatalogDescriptor {
  readonly id: FiscalCatalogId;
  readonly source: string;
  readonly version: string | null;
  readonly validFrom: string | null;
  readonly validTo?: string;
  readonly sourceWorkbookPath?: string;
  readonly sourceWorkbookSha256?: string;
  readonly worksheet?: string;
  readonly controlChangeEvidence?: string;
  readonly authorityReference?: string;
  readonly entries: readonly CatalogEntry[];
}

const ANNEX_VERSION_START = '2024-05-01';

function toolboxCatalog(
  id: FiscalCatalogId,
  tableKey: keyof typeof DIAN_FE_TOOLBOX_TABLES_V1_9_2026_2,
): CatalogDescriptor {
  const table = DIAN_FE_TOOLBOX_TABLES_V1_9_2026_2[tableKey];
  return {
    id,
    source: 'DIAN_FE_TOOLBOX',
    version: table.catalogVersion,
    validFrom: table.validFrom,
    sourceWorkbookPath: table.sourceWorkbookPath,
    sourceWorkbookSha256: table.sourceWorkbookSha256,
    worksheet: table.worksheet,
    controlChangeEvidence: table.controlChangeEvidence,
    authorityReference:
      'authorityReference' in table ? table.authorityReference : undefined,
    entries: table.entries,
  };
}

/**
 * Resolved entries require a proven validity interval. A Toolbox table is
 * resolvable only when its own Annex reference, legal adoption date, pinned
 * workbook and source cell are documented. Other Toolbox tables remain
 * candidates until their individual validity is established. No MATIAS
 * identifiers belong in this registry.
 */
export const FISCAL_CATALOGS_V2: readonly CatalogDescriptor[] = [
  {
    id: 'DIAN_FE_DOCUMENT_TYPE',
    source: 'DIAN_FE_ANNEX',
    version: '1.9',
    validFrom: ANNEX_VERSION_START,
    entries: [{ code: '01', label: 'Factura electrónica de venta' }],
  },
  {
    id: 'DIAN_FE_CURRENCY',
    source: 'DIAN_FE_ANNEX',
    version: '1.9',
    validFrom: ANNEX_VERSION_START,
    entries: [{ code: 'COP', label: 'Peso colombiano' }],
  },
  {
    ...toolboxCatalog('DIAN_FE_IDENTIFICATION_TYPE', 'identificationType'),
  },
  {
    ...toolboxCatalog('DIAN_FE_PERSON_TYPE', 'personType'),
  },
  {
    ...toolboxCatalog('DIAN_FE_COUNTRY', 'country'),
  },
  {
    ...toolboxCatalog('DIAN_FE_DEPARTMENT', 'department'),
  },
  {
    ...toolboxCatalog('DIAN_FE_MUNICIPALITY', 'municipality'),
  },
  {
    ...toolboxCatalog('DIAN_FE_UNIT_OF_MEASURE', 'unitOfMeasure'),
  },
  {
    ...toolboxCatalog('DIAN_FE_PRODUCT_SCHEME', 'productScheme'),
  },
  {
    id: 'DIAN_FE_PRODUCT_SERVICE',
    source: 'UNSPSC_OR_APPROVED_SOURCE',
    version: null,
    validFrom: null,
    entries: [],
  },
  {
    ...toolboxCatalog('DIAN_FE_TAX_RESPONSIBILITY', 'taxResponsibility'),
  },
  {
    ...toolboxCatalog('DIAN_FE_PAYMENT_FORM', 'paymentForm'),
  },
  {
    ...toolboxCatalog('DIAN_FE_PAYMENT_MEANS', 'paymentMeans'),
  },
  {
    ...toolboxCatalog('DIAN_FE_TAX_TYPE', 'taxType'),
  },
  {
    id: 'DIAN_FE_TAX_CLASSIFICATION',
    source: 'DIAN_FE_ANNEX',
    version: '1.9',
    validFrom: ANNEX_VERSION_START,
    entries: [],
  },
] as const;

export function resolveFiscalCatalogReference(
  catalogId: FiscalCatalogId,
  code: string,
  asOfDate: string | null,
): FiscalCatalogResolution {
  const catalog = FISCAL_CATALOGS_V2.find(
    (candidate) => candidate.id === catalogId,
  );
  if (!catalog) {
    return {
      status: 'PENDING',
      catalogId,
      source: 'UNVERIFIED_SOURCE',
      catalogVersion: null,
      reason: 'ENTRY_NOT_CURATED',
    };
  }

  if (asOfDate === null) {
    return {
      status: 'PENDING',
      catalogId,
      source: catalog.source,
      catalogVersion: catalog.version,
      reason: 'EVALUATION_DATE_UNAVAILABLE',
    };
  }

  if (!isIsoDate(asOfDate)) {
    return {
      status: 'PENDING',
      catalogId,
      source: catalog.source,
      catalogVersion: catalog.version,
      reason: 'INVALID_AS_OF_DATE',
    };
  }

  if (
    catalog.validFrom !== null &&
    (asOfDate < catalog.validFrom ||
      (catalog.validTo !== undefined && asOfDate > catalog.validTo))
  ) {
    return {
      status: 'PENDING',
      catalogId,
      source: catalog.source,
      catalogVersion: catalog.version,
      reason: 'OUTSIDE_CATALOG_VALIDITY',
    };
  }

  if (catalog.entries.length === 0) {
    return {
      status: 'PENDING',
      catalogId,
      source: catalog.source,
      catalogVersion: catalog.version,
      reason: 'ENTRY_NOT_CURATED',
    };
  }

  const matchingEntries = catalog.entries.filter(
    (candidate) => candidate.code === code,
  );
  if (matchingEntries.length === 0) {
    return {
      status: 'PENDING',
      catalogId,
      source: catalog.source,
      catalogVersion: catalog.version,
      reason: 'CODE_NOT_FOUND',
    };
  }

  if (matchingEntries.length > 1) {
    return {
      status: 'PENDING',
      catalogId,
      source: catalog.source,
      catalogVersion: catalog.version,
      reason: 'SOURCE_CODE_AMBIGUOUS',
      candidates: matchingEntries.flatMap((entry) => {
        const candidate = toCandidate(catalog, entry, true);
        return candidate ? [candidate] : [];
      }),
    };
  }

  const entry = matchingEntries[0];

  if (catalog.version === null || catalog.validFrom === null) {
    const candidate = toCandidate(catalog, entry);
    return {
      status: 'PENDING',
      catalogId,
      source: catalog.source,
      catalogVersion: catalog.version,
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      ...(candidate ? { candidate } : {}),
    };
  }

  const sourceEvidence = toSourceEvidence(catalog, entry);
  return {
    status: 'RESOLVED',
    applicability: 'PREPARATION_DATE_ONLY',
    reference: {
      source: catalog.source,
      catalogId: catalog.id,
      catalogVersion: catalog.version,
      code: entry.code,
      label: entry.label,
      validFrom: catalog.validFrom,
      ...(catalog.validTo ? { validTo: catalog.validTo } : {}),
      ...(sourceEvidence ? { sourceEvidence } : {}),
    },
  };
}

export function findFiscalCatalogCandidates(
  catalogId: FiscalCatalogId,
  matches: (entry: Pick<CatalogEntry, 'code' | 'label'>) => boolean,
  options: { readonly includeCatalogsWithVerifiedValidity?: boolean } = {},
): readonly FiscalCatalogCandidateV2[] {
  const catalog = FISCAL_CATALOGS_V2.find(
    (candidate) => candidate.id === catalogId,
  );
  if (!catalog) return [];
  return catalog.entries.flatMap((entry) => {
    if (!matches(entry)) return [];
    const candidate = toCandidate(
      catalog,
      entry,
      options.includeCatalogsWithVerifiedValidity ?? false,
    );
    return candidate ? [candidate] : [];
  });
}

function toCandidate(
  catalog: CatalogDescriptor,
  entry: CatalogEntry,
  includeCatalogsWithVerifiedValidity = false,
): FiscalCatalogCandidateV2 | null {
  const hasVersion = catalog.version !== null;
  const hasValidFrom = catalog.validFrom !== null;
  if (
    catalog.source !== 'DIAN_FE_TOOLBOX' ||
    hasVersion !== hasValidFrom ||
    (hasVersion && !includeCatalogsWithVerifiedValidity) ||
    !catalog.sourceWorkbookPath ||
    !catalog.sourceWorkbookSha256 ||
    !catalog.worksheet ||
    !entry.sourceCell
  ) {
    return null;
  }
  const source = {
    provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED',
    catalogId: catalog.id,
    source: 'DIAN_FE_TOOLBOX',
    sourceReleaseLabel: DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.packageLabel,
    sourceArchiveSha256: DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.archiveSha256,
    archiveSignature: DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.archiveSignature,
    officialReferenceUrl:
      DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.officialReferencePage,
    directDownloadUrl: DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.directDownload,
    sourceWorkbookPath: catalog.sourceWorkbookPath,
    sourceWorkbookSha256: catalog.sourceWorkbookSha256,
    worksheet: catalog.worksheet,
    sourceCell: entry.sourceCell,
    ...(entry.sourceFields ? { sourceFields: entry.sourceFields } : {}),
    verifiedAt: DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.verifiedAt,
    code: entry.code,
    label: entry.label,
    ...(catalog.authorityReference
      ? { authorityReference: catalog.authorityReference }
      : {}),
    ...(entry.sourceCode ? { sourceCode: entry.sourceCode } : {}),
    ...(entry.note ? { note: entry.note } : {}),
  } as const;
  if (catalog.version !== null && catalog.validFrom !== null) {
    return {
      ...source,
      status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_WITH_CATALOG_VALIDITY',
      catalogVersion: catalog.version,
      validFrom: catalog.validFrom,
    };
  }
  return {
    ...source,
    status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN',
    catalogVersion: null,
    validFrom: null,
  };
}

function toSourceEvidence(
  catalog: CatalogDescriptor,
  entry: CatalogEntry,
): FiscalCatalogReferenceV2['sourceEvidence'] | undefined {
  if (
    catalog.source !== 'DIAN_FE_TOOLBOX' ||
    !catalog.authorityReference ||
    !catalog.sourceWorkbookPath ||
    !catalog.sourceWorkbookSha256 ||
    !catalog.worksheet ||
    !entry.sourceCell
  ) {
    return undefined;
  }

  return {
    provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED',
    verifiedAt: DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.verifiedAt,
    officialReferenceUrl:
      DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.officialReferencePage,
    directDownloadUrl: DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.directDownload,
    sourceReleaseLabel: DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.packageLabel,
    archiveSha256: DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.archiveSha256,
    sourceWorkbookPath: catalog.sourceWorkbookPath,
    sourceWorkbookSha256: catalog.sourceWorkbookSha256,
    worksheet: catalog.worksheet,
    sourceCell: entry.sourceCell,
    authorityReference: catalog.authorityReference,
  };
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00.000Z');
  return (
    !Number.isNaN(parsed.valueOf()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}
