import { createHash } from 'node:crypto';
import {
  DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2,
  DIAN_FE_TOOLBOX_TABLES_V1_9_2026_2,
} from '../src/electronic-invoicing/domain/dian-fe-toolbox-v1_9-2026_2';
import {
  compareDianMatiasCatalogs,
  type CatalogComparisonEntry,
} from '../src/electronic-invoicing/domain/dian-matias-catalog-comparison';
import {
  FISCAL_CATALOGS_V2,
  type FiscalCatalogId,
} from '../src/electronic-invoicing/domain/fiscal-catalog-registry-v2';
import {
  MATIAS_PUBLIC_CATALOG_PATHS,
  MatiasSandboxCatalogClient,
  type MatiasPublicCatalog,
  type MatiasPublicCatalogResponse,
} from '../src/electronic-invoicing/provider/matias-sandbox-catalog.client';

interface CatalogPair {
  readonly dianCatalogId: FiscalCatalogId;
  readonly matiasCatalog: MatiasPublicCatalog;
  readonly codeFields: readonly string[];
  readonly labelFields: readonly string[];
}

const catalogPairs: readonly CatalogPair[] = [
  {
    dianCatalogId: 'DIAN_FE_DOCUMENT_TYPE',
    matiasCatalog: 'documentTypes',
    codeFields: ['code'],
    labelFields: ['voucher_name', 'document_name', 'name', 'description'],
  },
  {
    dianCatalogId: 'DIAN_FE_CURRENCY',
    matiasCatalog: 'currencies',
    codeFields: ['CurrencyISO'],
    labelFields: ['CurrencyName'],
  },
  {
    dianCatalogId: 'DIAN_FE_IDENTIFICATION_TYPE',
    matiasCatalog: 'identityDocuments',
    codeFields: ['code'],
    labelFields: ['document_name', 'name', 'description'],
  },
  {
    dianCatalogId: 'DIAN_FE_COUNTRY',
    matiasCatalog: 'countries',
    codeFields: ['abbreviation_A2'],
    labelFields: ['country_name'],
  },
  {
    dianCatalogId: 'DIAN_FE_DEPARTMENT',
    matiasCatalog: 'departments',
    codeFields: ['code', 'department_code'],
    labelFields: ['department_name', 'name_department', 'name', 'description'],
  },
  {
    dianCatalogId: 'DIAN_FE_MUNICIPALITY',
    matiasCatalog: 'cities',
    codeFields: ['city_code', 'code'],
    labelFields: ['name_city', 'city_name', 'name', 'description'],
  },
  {
    dianCatalogId: 'DIAN_FE_UNIT_OF_MEASURE',
    matiasCatalog: 'quantityUnits',
    codeFields: ['code'],
    labelFields: ['name', 'description'],
  },
  {
    dianCatalogId: 'DIAN_FE_PAYMENT_FORM',
    matiasCatalog: 'paymentMethods',
    codeFields: ['code'],
    labelFields: ['payment_method', 'name', 'description'],
  },
  {
    dianCatalogId: 'DIAN_FE_PAYMENT_MEANS',
    matiasCatalog: 'paymentMeans',
    codeFields: ['code'],
    labelFields: ['payment_method', 'name', 'description'],
  },
  {
    dianCatalogId: 'DIAN_FE_TAX_TYPE',
    matiasCatalog: 'taxes',
    codeFields: ['code'],
    labelFields: ['name_taxe', 'description', 'name'],
  },
];

const pairedMatiasCatalogs = new Set(
  catalogPairs.map(({ matiasCatalog }) => matiasCatalog),
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function scalar(value: unknown): string | undefined {
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value);
  }
  return undefined;
}

function firstValue(
  row: Readonly<Record<string, unknown>>,
  fields: readonly string[],
): { field?: string; value?: string } {
  for (const field of fields) {
    const value = scalar(row[field]);
    if (value !== undefined && value.trim() !== '') return { field, value };
  }
  return {};
}

function hashRows(rows: readonly Readonly<Record<string, unknown>>[]): string {
  const canonicalRows = rows
    .map((row) =>
      JSON.stringify(
        Object.fromEntries(
          Object.entries(row).sort(([left], [right]) =>
            left.localeCompare(right),
          ),
        ),
      ),
    )
    .sort();
  return createHash('sha256')
    .update(JSON.stringify(canonicalRows))
    .digest('hex');
}

function currentActiveStatusCounts(
  rows: readonly Readonly<Record<string, unknown>>[],
) {
  return {
    activeTrue: rows.filter((row) => row.active === true).length,
    activeFalse: rows.filter((row) => row.active === false).length,
    noBooleanActiveField: rows.filter((row) => typeof row.active !== 'boolean')
      .length,
  };
}

function getDianCatalog(id: FiscalCatalogId) {
  const catalog = FISCAL_CATALOGS_V2.find((entry) => entry.id === id);
  if (!catalog) throw new Error(`DIAN catalog is not present: ${id}`);
  return catalog;
}

function extractComparableRows(
  rows: readonly Readonly<Record<string, unknown>>[],
  codeFields: readonly string[],
  labelFields: readonly string[],
) {
  const selectedCodeFields = new Set<string>();
  const selectedLabelFields = new Set<string>();
  const comparable: CatalogComparisonEntry[] = [];
  let missingCode = 0;
  let missingLabel = 0;

  for (const row of rows) {
    const code = firstValue(row, codeFields);
    const label = firstValue(row, labelFields);
    if (!code.value) missingCode++;
    if (!label.value) missingLabel++;
    if (!code.value || !label.value) continue;
    if (code.field) selectedCodeFields.add(code.field);
    if (label.field) selectedLabelFields.add(label.field);
    const internalId = scalar(row.id);
    const active = typeof row.active === 'boolean' ? row.active : null;
    comparable.push({
      code: code.value,
      label: label.value,
      ...(internalId !== undefined ? { internalId } : {}),
      ...(active !== null ? { active } : {}),
    });
  }

  return {
    comparable,
    missingCode,
    missingLabel,
    selectedCodeFields: [...selectedCodeFields].sort(),
    selectedLabelFields: [...selectedLabelFields].sort(),
  };
}

function summarizeFindings(
  findings: ReturnType<typeof compareDianMatiasCatalogs>['findings'],
) {
  const counts: Record<string, number> = {};
  const examples: Record<string, unknown[]> = {};
  for (const finding of findings) {
    counts[finding.kind] = (counts[finding.kind] ?? 0) + 1;
    const rows = examples[finding.kind] ?? (examples[finding.kind] = []);
    if (rows.length >= 5) continue;
    rows.push({
      code: finding.code,
      dian: Array.isArray(finding.dian)
        ? finding.dian.slice(0, 3)
        : finding.dian,
      matias: finding.matias?.slice(0, 3),
      note: finding.note,
    });
  }
  return { counts, examples };
}

async function fetchAllCatalogs() {
  const client = new MatiasSandboxCatalogClient();
  const catalogs = Object.keys(
    MATIAS_PUBLIC_CATALOG_PATHS,
  ) as MatiasPublicCatalog[];
  const result = new Map<MatiasPublicCatalog, MatiasPublicCatalogResponse>();
  for (const catalog of catalogs) {
    result.set(catalog, await client.getPublicCatalog(catalog));
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return result;
}

async function main() {
  const matias = await fetchAllCatalogs();
  const runAt = new Date().toISOString();
  const catalogInventory = [...matias.entries()].map(
    ([catalogId, response]) => {
      const rows = response.dataRecords.data;
      const schemaFields = [
        ...new Set(rows.flatMap((row) => Object.keys(row))),
      ].sort();
      return {
        catalogId,
        endpoint: MATIAS_PUBLIC_CATALOG_PATHS[catalogId],
        rowCount: rows.length,
        schemaFields,
        sha256CanonicalRows: hashRows(rows),
        currentActiveStatus: currentActiveStatusCounts(rows),
        directlyCompared: pairedMatiasCatalogs.has(catalogId),
      };
    },
  );

  const comparisons = catalogPairs.map((pair) => {
    const dian = getDianCatalog(pair.dianCatalogId);
    const response = matias.get(pair.matiasCatalog);
    if (!response)
      throw new Error(`MATIAS catalog missing: ${pair.matiasCatalog}`);
    const rows = response.dataRecords.data;
    const extracted = extractComparableRows(
      rows,
      pair.codeFields,
      pair.labelFields,
    );
    const result = compareDianMatiasCatalogs(
      dian.entries,
      extracted.comparable,
    );
    const findingSummary = summarizeFindings(result.findings);
    const toolboxSource = Object.values(
      DIAN_FE_TOOLBOX_TABLES_V1_9_2026_2,
    ).find((table) => table.entries === dian.entries);
    return {
      dian: {
        catalogId: pair.dianCatalogId,
        source: dian.source,
        version: dian.version,
        validFrom: dian.validFrom,
        sourceWorkbookPath: toolboxSource?.sourceWorkbookPath ?? null,
        sourceWorkbookSha256: toolboxSource?.sourceWorkbookSha256 ?? null,
        sourceArtifactPath:
          toolboxSource?.sourceWorkbookPath ??
          (dian.source === 'DIAN_FE_ANNEX'
            ? DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.annexTechnicalPdfPath
            : null),
        sourceArtifactSha256:
          toolboxSource?.sourceWorkbookSha256 ??
          (dian.source === 'DIAN_FE_ANNEX'
            ? DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.annexTechnicalPdfSha256
            : null),
        worksheet: toolboxSource?.worksheet ?? null,
        controlChangeEvidence: toolboxSource?.controlChangeEvidence ?? null,
        count: dian.entries.length,
      },
      matias: {
        catalogId: pair.matiasCatalog,
        endpoint: MATIAS_PUBLIC_CATALOG_PATHS[pair.matiasCatalog],
        returnedCount: rows.length,
        comparableCount: extracted.comparable.length,
        missingCodeRows: extracted.missingCode,
        missingLabelRows: extracted.missingLabel,
        selectedCodeFields: extracted.selectedCodeFields,
        selectedLabelFields: extracted.selectedLabelFields,
        sha256CanonicalRows: hashRows(rows),
        currentActiveStatus: currentActiveStatusCounts(rows),
      },
      structuralComparison: {
        exactCodeAndLabelCount: result.exactCodeAndLabelCount,
        findings: findingSummary,
        validity: result.validity,
        mappingSelected: result.mappingSelected,
      },
    };
  });

  const unpairedDian = FISCAL_CATALOGS_V2.filter(
    (catalog) =>
      !catalogPairs.some((pair) => pair.dianCatalogId === catalog.id),
  ).map((catalog) => ({
    catalogId: catalog.id,
    count: catalog.entries.length,
    source: catalog.source,
    version: catalog.version,
    validFrom: catalog.validFrom,
    disposition: 'NO_DIRECT_MATIAS_COUNTERPART_SELECTED',
  }));
  const unpairedMatias = catalogInventory.filter(
    (catalog) => !catalog.directlyCompared,
  );

  const report = {
    reportType: 'READ_ONLY_PUBLIC_CATALOG_COMPARISON',
    generatedAt: runAt,
    dianSource: {
      packageLabel: DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.packageLabel,
      archiveSha256: DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.archiveSha256,
      provenance: DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.provenance,
      signature: DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.archiveSignature,
      individualTableValidity:
        'UNKNOWN_WHERE_NOT_ESTABLISHED_BY_SOURCE_CONTROL_EVIDENCE',
    },
    matiasCatalogCount: catalogInventory.length,
    matiasCatalogs: catalogInventory,
    comparisons,
    unpairedDianCatalogs: unpairedDian,
    unpairedMatiasCatalogs: unpairedMatias,
    decisionBoundary: {
      allResultsAreStructuralCandidates: true,
      noLegalEquivalenceInferred: true,
      noOperationalMappingSelected: true,
      noCatalogValidityInferredFromFetchTime: true,
      MATIASInternalIdsAreNotDIANCodes: true,
      fiscalRegimesAndAccountingRegimesAreNotAutomaticallyMappedToTaxResponsibility: true,
    },
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

void main().catch((error: unknown) => {
  const code =
    isRecord(error) && typeof error.code === 'string' ? error.code : 'UNKNOWN';
  const statusCode =
    isRecord(error) && typeof error.statusCode === 'number'
      ? error.statusCode
      : undefined;
  process.stderr.write(
    `Public catalog comparison failed (${code}${statusCode ? `, HTTP ${statusCode}` : ''}).\n`,
  );
  process.exitCode = 1;
});
