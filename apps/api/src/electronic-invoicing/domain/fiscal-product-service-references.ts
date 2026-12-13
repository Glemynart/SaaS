import type {
  FiscalCatalogCandidateV2,
  FiscalProductServiceReferenceInputV1,
  FiscalProductServiceReferenceEntryV1,
  FiscalProductServiceReferenceSnapshotV1,
  ProductServiceReferenceSchemeIdV1,
} from '@saas/types';
import { findFiscalCatalogCandidates } from './fiscal-catalog-registry-v2';

export type ProductServiceReferenceValidation =
  | {
      readonly status: 'VALID';
      readonly selection: FiscalProductServiceReferenceEntryV1;
    }
  | { readonly status: 'INVALID'; readonly reason: string };

export type ProductServiceReferenceSnapshotValidation =
  | {
      readonly status: 'VALID';
      readonly selection: FiscalProductServiceReferenceSnapshotV1;
    }
  | { readonly status: 'INVALID'; readonly reason: string };

const PRODUCT_SCHEME_IDS = ['001', '010', '020', '999'] as const;
const PRODUCT_SCHEME_LABELS: Record<ProductServiceReferenceSchemeIdV1, string> =
  {
    '001': 'UNSPSC',
    '010': 'GTIN',
    '020': 'Partida Arancelarias',
    '999': 'Estándar de adopción del contribuyente',
  };
const PRODUCT_SCHEME_AGENCIES: Record<
  ProductServiceReferenceSchemeIdV1,
  string | null
> = { '001': '10', '010': '9', '020': '195', '999': null };

export function createFiscalProductServiceReferenceEntry(
  input: FiscalProductServiceReferenceInputV1,
): ProductServiceReferenceValidation {
  if (!PRODUCT_SCHEME_IDS.includes(input.schemeId)) {
    return {
      status: 'INVALID',
      reason: 'El estándar DIAN seleccionado no es válido.',
    };
  }

  const code = input.code.trim();
  if (!code) {
    return {
      status: 'INVALID',
      reason: 'El código del producto o servicio es obligatorio.',
    };
  }
  if (code.length > 512) {
    return {
      status: 'INVALID',
      reason: 'El código no puede superar 512 caracteres.',
    };
  }

  const schemeCandidate = findFiscalCatalogCandidates(
    'DIAN_FE_PRODUCT_SCHEME',
    (candidate) => candidate.code === input.schemeId,
  )[0];
  if (!schemeCandidate) {
    return {
      status: 'INVALID',
      reason: 'El estándar DIAN no tiene una referencia fuente disponible.',
    };
  }

  const schemeName =
    input.schemeId === '999' ? input.schemeName?.trim() : schemeCandidate.label;
  if (!schemeName) {
    return {
      status: 'INVALID',
      reason:
        'El estándar 999 requiere el nombre de esquema declarado por la empresa.',
    };
  }
  if (schemeName.length > 512) {
    return {
      status: 'INVALID',
      reason: 'El nombre del estándar no puede superar 512 caracteres.',
    };
  }
  if (
    input.schemeId !== '999' &&
    input.schemeName != null &&
    input.schemeName.trim() !== schemeCandidate.label
  ) {
    return {
      status: 'INVALID',
      reason:
        'El nombre del estándar no coincide con la referencia DIAN seleccionada.',
    };
  }

  const schemeAgencyId = sourceAgencyId(schemeCandidate);
  if (input.schemeId !== '999' && schemeAgencyId === null) {
    return {
      status: 'INVALID',
      reason: 'El estándar DIAN no tiene una agencia fuente disponible.',
    };
  }
  if (input.schemeId === '999' && schemeAgencyId !== null) {
    return {
      status: 'INVALID',
      reason: 'El estándar 999 no admite un código de agencia.',
    };
  }

  let codeValidation: FiscalProductServiceReferenceEntryV1['codeValidation'];
  switch (input.schemeId) {
    case '001':
      if (!/^\d{8}$/.test(code)) {
        return {
          status: 'INVALID',
          reason: 'UNSPSC debe tener ocho dígitos numéricos.',
        };
      }
      codeValidation = 'UNSPSC_SHAPE_ONLY';
      break;
    case '010':
      if (!isValidGtin(code)) {
        return {
          status: 'INVALID',
          reason:
            'GTIN debe tener 8, 12, 13 o 14 dígitos y un dígito de control válido.',
        };
      }
      codeValidation = 'GTIN_CHECK_DIGIT_VALIDATED';
      break;
    case '020':
      if (!/^\d{10}$/.test(code)) {
        return {
          status: 'INVALID',
          reason: 'La partida arancelaria debe tener diez dígitos numéricos.',
        };
      }
      codeValidation = 'TARIFF_POSITION_SHAPE_ONLY';
      break;
    case '999':
      codeValidation = 'TAXPAYER_ASSERTED';
      break;
  }

  return {
    status: 'VALID',
    selection: {
      schemeId: input.schemeId,
      schemeName,
      schemeAgencyId,
      schemeCandidate,
      schemeVersion: null,
      schemeValidFrom: null,
      code,
      codeSource: 'TENANT_ASSERTED',
      codeCatalogVersion: null,
      codeValidFrom: null,
      codeValidation,
    },
  };
}

export function createFiscalProductServiceReferenceSnapshot(
  inputs: readonly FiscalProductServiceReferenceInputV1[],
): ProductServiceReferenceSnapshotValidation {
  if (inputs.length < 1 || inputs.length > 3) {
    return {
      status: 'INVALID',
      reason: 'Selecciona de una a tres referencias de producto o servicio.',
    };
  }

  const references: FiscalProductServiceReferenceEntryV1[] = [];
  for (const input of inputs) {
    const result = createFiscalProductServiceReferenceEntry(input);
    if (result.status === 'INVALID') return result;
    references.push(result.selection);
  }
  return {
    status: 'VALID',
    selection: {
      contractVersion: 'fiscal-product-service-reference-snapshot/v1',
      references,
    },
  };
}

export function isFiscalProductServiceReferenceSnapshot(
  value: unknown,
): value is FiscalProductServiceReferenceSnapshotV1 {
  if (
    !isRecord(value) ||
    value.contractVersion !== 'fiscal-product-service-reference-snapshot/v1' ||
    !Array.isArray(value.references) ||
    value.references.length < 1 ||
    value.references.length > 3
  ) {
    return false;
  }
  return value.references.every(isFiscalProductServiceReferenceEntrySnapshot);
}

export function isProductServiceReferenceSchemeId(
  value: unknown,
): value is ProductServiceReferenceSchemeIdV1 {
  return isProductSchemeId(value);
}

function sourceAgencyId(candidate: FiscalCatalogCandidateV2): string | null {
  if (candidate.code === '999') return null;
  const agency = candidate.sourceFields?.find(
    (field) => field.name === 'schemeAgencyID',
  )?.value;
  return typeof agency === 'string' ? agency : null;
}

function isValidGtin(value: string): boolean {
  if (!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(value)) return false;
  const digits = [...value].map(Number);
  const checkDigit = digits.pop();
  if (checkDigit === undefined) return false;
  const weightedSum = digits.reduce((sum, digit, index) => {
    const distanceFromRight = digits.length - index;
    return sum + digit * (distanceFromRight % 2 === 1 ? 3 : 1);
  }, 0);
  return (10 - (weightedSum % 10)) % 10 === checkDigit;
}

function isFiscalProductServiceReferenceEntrySnapshot(
  value: unknown,
): value is FiscalProductServiceReferenceEntryV1 {
  if (
    !isRecord(value) ||
    !isProductSchemeId(value.schemeId) ||
    !isNonEmptyString(value.schemeName) ||
    value.schemeName !== value.schemeName.trim() ||
    !(
      value.schemeAgencyId === null || isNonEmptyString(value.schemeAgencyId)
    ) ||
    !isProductSchemeCandidateSnapshot(value.schemeCandidate, value.schemeId) ||
    value.schemeVersion !== null ||
    value.schemeValidFrom !== null ||
    !isNonEmptyString(value.code) ||
    value.code !== value.code.trim() ||
    value.code.length > 512 ||
    value.codeSource !== 'TENANT_ASSERTED' ||
    value.codeCatalogVersion !== null ||
    value.codeValidFrom !== null
  ) {
    return false;
  }

  const expected: Record<
    ProductServiceReferenceSchemeIdV1,
    {
      readonly schemeName: string;
      readonly agencyId: string | null;
      readonly validation: string;
    }
  > = {
    '001': {
      schemeName: 'UNSPSC',
      agencyId: '10',
      validation: 'UNSPSC_SHAPE_ONLY',
    },
    '010': {
      schemeName: 'GTIN',
      agencyId: '9',
      validation: 'GTIN_CHECK_DIGIT_VALIDATED',
    },
    '020': {
      schemeName: 'Partida Arancelarias',
      agencyId: '195',
      validation: 'TARIFF_POSITION_SHAPE_ONLY',
    },
    '999': {
      schemeName: value.schemeName,
      agencyId: null,
      validation: 'TAXPAYER_ASSERTED',
    },
  };
  const metadata = expected[value.schemeId];
  if (
    value.schemeName !== metadata.schemeName ||
    value.schemeAgencyId !== metadata.agencyId ||
    value.codeValidation !== metadata.validation
  ) {
    return false;
  }

  if (value.schemeId === '001') return /^\d{8}$/.test(value.code);
  if (value.schemeId === '010') return isValidGtin(value.code);
  if (value.schemeId === '020') return /^\d{10}$/.test(value.code);
  return isNonEmptyString(value.code);
}

function isProductSchemeCandidateSnapshot(
  value: unknown,
  schemeId: ProductServiceReferenceSchemeIdV1,
): value is FiscalCatalogCandidateV2 {
  if (
    !isRecord(value) ||
    value.provenance !== 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED' ||
    value.catalogId !== 'DIAN_FE_PRODUCT_SCHEME' ||
    value.source !== 'DIAN_FE_TOOLBOX' ||
    !isNonEmptyString(value.sourceReleaseLabel) ||
    typeof value.sourceArchiveSha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.sourceArchiveSha256) ||
    !isNonEmptyString(value.sourceWorkbookPath) ||
    typeof value.sourceWorkbookSha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.sourceWorkbookSha256) ||
    !isNonEmptyString(value.worksheet) ||
    !isNonEmptyString(value.sourceCell) ||
    !isIsoDate(value.verifiedAt) ||
    value.code !== schemeId ||
    value.status !== 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN' ||
    value.catalogVersion !== null ||
    value.validFrom !== null
  ) {
    return false;
  }
  const expectedLabel = PRODUCT_SCHEME_LABELS[schemeId];
  if (value.label !== expectedLabel || !isUnknownArray(value.sourceFields)) {
    return false;
  }
  const agencyField = value.sourceFields.find(
    (field: unknown) => isRecord(field) && field.name === 'schemeAgencyID',
  );
  return (
    isRecord(agencyField) &&
    agencyField.value === PRODUCT_SCHEME_AGENCIES[schemeId]
  );
}

function isProductSchemeId(
  value: unknown,
): value is ProductServiceReferenceSchemeIdV1 {
  return (
    typeof value === 'string' &&
    PRODUCT_SCHEME_IDS.includes(value as ProductServiceReferenceSchemeIdV1)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}
