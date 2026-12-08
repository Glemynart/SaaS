export interface CatalogComparisonEntry {
  readonly code: string;
  readonly label: string;
  readonly internalId?: string;
  readonly active?: boolean | null;
}

export type CatalogComparisonFindingKind =
  | 'EXACT_CODE_AND_LABEL'
  | 'SAME_CODE_LABEL_DIFFERENCE'
  | 'DUPLICATE_DIAN_CODE'
  | 'DUPLICATE_MATIAS_CODE'
  | 'DUPLICATE_MATIAS_INTERNAL_ID'
  | 'DIAN_CODE_MISSING_IN_MATIAS'
  | 'MATIAS_CODE_ADDITIONAL'
  | 'AMBIGUOUS_MAPPING_CANDIDATE'
  | 'DUPLICATE_LABEL';

export interface CatalogComparisonFinding {
  readonly kind: CatalogComparisonFindingKind;
  readonly dian?: CatalogComparisonEntry | readonly CatalogComparisonEntry[];
  readonly matias?: readonly CatalogComparisonEntry[];
  readonly code?: string;
  readonly note: string;
}

export interface DianMatiasCatalogComparison {
  readonly dianCount: number;
  readonly matiasCount: number;
  readonly exactCodeAndLabelCount: number;
  readonly findings: readonly CatalogComparisonFinding[];
  readonly validity: 'UNKNOWN';
  readonly mappingSelected: false;
}

function normalizeCode(code: string): string {
  return code.normalize('NFKC').trim();
}

function normalizeLabel(label: string): string {
  return label
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('es');
}

function normalizeLabelForCandidateSearch(label: string): string {
  return normalizeLabel(label)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function groupByCode(
  entries: readonly CatalogComparisonEntry[],
): Map<string, CatalogComparisonEntry[]> {
  const grouped = new Map<string, CatalogComparisonEntry[]>();
  for (const entry of entries) {
    const code = normalizeCode(entry.code);
    const rows = grouped.get(code) ?? [];
    rows.push(entry);
    grouped.set(code, rows);
  }
  return grouped;
}

function groupByComparableLabel(
  entries: readonly CatalogComparisonEntry[],
): Map<string, CatalogComparisonEntry[]> {
  const grouped = new Map<string, CatalogComparisonEntry[]>();
  for (const entry of entries) {
    const label = normalizeLabelForCandidateSearch(entry.label);
    if (!label) continue;
    const rows = grouped.get(label) ?? [];
    rows.push(entry);
    grouped.set(label, rows);
  }
  return grouped;
}

/**
 * Compares source codes and labels without asserting legal equivalence.
 * MATIAS internal IDs remain attached to findings and are never treated as
 * DIAN codes. Candidate label similarity is a review signal, not a mapping.
 */
export function compareDianMatiasCatalogs(
  dianEntries: readonly CatalogComparisonEntry[],
  matiasEntries: readonly CatalogComparisonEntry[],
): DianMatiasCatalogComparison {
  const dianByCode = groupByCode(dianEntries);
  const matiasByCode = groupByCode(matiasEntries);
  const matiasByLabel = groupByComparableLabel(matiasEntries);
  const dianByLabel = groupByComparableLabel(dianEntries);
  const findings: CatalogComparisonFinding[] = [];
  const exactPairs = new Set<string>();

  for (const [code, entries] of dianByCode) {
    if (entries.length > 1) {
      findings.push({
        kind: 'DUPLICATE_DIAN_CODE',
        code,
        matias: [],
        note: `La fuente DIAN contiene ${entries.length} filas con el mismo código.`,
      });
    }
  }
  for (const [code, entries] of matiasByCode) {
    if (entries.length > 1) {
      findings.push({
        kind: 'DUPLICATE_MATIAS_CODE',
        code,
        matias: entries,
        note: `El catálogo MATIAS contiene ${entries.length} filas con el mismo código; los IDs internos se conservan por fila.`,
      });
    }
  }

  const matiasByInternalId = new Map<string, CatalogComparisonEntry[]>();
  for (const entry of matiasEntries) {
    if (!entry.internalId) continue;
    const rows = matiasByInternalId.get(entry.internalId) ?? [];
    rows.push(entry);
    matiasByInternalId.set(entry.internalId, rows);
  }
  for (const [internalId, entries] of matiasByInternalId) {
    if (entries.length > 1) {
      findings.push({
        kind: 'DUPLICATE_MATIAS_INTERNAL_ID',
        code: internalId,
        matias: entries,
        note: 'El ID interno MATIAS aparece en más de una fila; se preservan todas y no se selecciona un mapping.',
      });
    }
  }

  for (const [code, dianRows] of dianByCode) {
    if (dianRows.length !== 1) continue;
    const dian = dianRows[0];
    const sameCode = matiasByCode.get(code) ?? [];
    if (sameCode.length === 1) {
      const matias = sameCode[0];
      if (normalizeLabel(dian.label) === normalizeLabel(matias.label)) {
        exactPairs.add(`${code}\u0000${matias.internalId ?? ''}`);
        findings.push({
          kind: 'EXACT_CODE_AND_LABEL',
          dian,
          matias: [matias],
          code,
          note: 'Código y etiqueta normalizada coinciden; no se selecciona un mapping operativo.',
        });
      } else {
        findings.push({
          kind: 'SAME_CODE_LABEL_DIFFERENCE',
          dian,
          matias: [matias],
          code,
          note: 'El código coincide, pero las etiquetas difieren y requieren revisión semántica.',
        });
      }
      continue;
    }
    if (sameCode.length > 1) {
      findings.push({
        kind: 'AMBIGUOUS_MAPPING_CANDIDATE',
        dian,
        matias: sameCode,
        code,
        note: 'El código coincide con más de una fila MATIAS; no se elige una automáticamente.',
      });
      continue;
    }

    const similarLabels =
      matiasByLabel.get(normalizeLabelForCandidateSearch(dian.label)) ?? [];
    if (similarLabels.length > 0) {
      findings.push({
        kind: 'AMBIGUOUS_MAPPING_CANDIDATE',
        dian,
        matias: similarLabels,
        code,
        note: 'Etiqueta parecida con código distinto; coincidencia textual no demuestra equivalencia.',
      });
    } else {
      findings.push({
        kind: 'DIAN_CODE_MISSING_IN_MATIAS',
        dian,
        code,
        note: 'No aparece el código DIAN en las filas MATIAS consultadas.',
      });
    }
  }

  for (const [code, matiasRows] of matiasByCode) {
    if (dianByCode.has(code)) continue;
    if (matiasRows.length !== 1) continue;
    const matias = matiasRows[0];
    const similarLabels =
      dianByLabel.get(normalizeLabelForCandidateSearch(matias.label)) ?? [];
    if (similarLabels.length > 0) {
      findings.push({
        kind: 'AMBIGUOUS_MAPPING_CANDIDATE',
        dian: similarLabels,
        matias: [matias],
        code,
        note: 'Código MATIAS no presente en DIAN y etiqueta similar; ID interno/código no se convierte en código DIAN.',
      });
    } else {
      findings.push({
        kind: 'MATIAS_CODE_ADDITIONAL',
        matias: [matias],
        code,
        note: 'Código MATIAS adicional respecto del catálogo DIAN comparado.',
      });
    }
  }

  const appendDuplicateLabels = (
    entries: readonly CatalogComparisonEntry[],
    source: 'DIAN' | 'MATIAS',
  ) => {
    for (const rows of groupByComparableLabel(entries).values()) {
      const distinctCodes = new Set(rows.map((row) => normalizeCode(row.code)));
      if (rows.length > 1 && distinctCodes.size > 1) {
        findings.push({
          kind: 'DUPLICATE_LABEL',
          dian: source === 'DIAN' ? rows : undefined,
          matias: source === 'MATIAS' ? rows : undefined,
          note: `${source} contiene etiquetas iguales o normalizadas iguales bajo códigos distintos; cualquier cruce exige revisión manual.`,
        });
      }
    }
  };
  appendDuplicateLabels(dianEntries, 'DIAN');
  appendDuplicateLabels(matiasEntries, 'MATIAS');

  return {
    dianCount: dianEntries.length,
    matiasCount: matiasEntries.length,
    exactCodeAndLabelCount: exactPairs.size,
    findings,
    validity: 'UNKNOWN',
    mappingSelected: false,
  };
}
