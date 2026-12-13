import { FISCAL_PAYMENT_MEANS_DECLARATION_VALUES } from '@saas/types';
import type {
  ElectronicInvoicePreparationDraftV3,
  ElectronicInvoicePreparationDraftHistoryV1,
  ElectronicInvoicePreparationDraftReplacementReceiptV1,
  ElectronicInvoicePreparationLineTaxTreatmentStatusV1,
  FiscalTaxTreatmentApplicationReceiptV1,
  PersistedElectronicInvoicePreparationDraftV1,
  FiscalDecimalV2,
  FiscalPaymentCaptureStageV1,
  FiscalCatalogCandidateV2,
  FiscalCatalogIdV2,
  FiscalCatalogResolutionV2,
  FiscalProductServiceReferenceCaptureV1,
  FiscalPaymentDeclarationSourceV1,
  PreparationPendingCodeV2,
} from '@saas/types';

export type PreparationEnvironment = 'HABILITACION' | 'PRODUCCION';

export interface ApplyFiscalTaxTreatmentInput {
  readonly decisionId: string;
  readonly applicabilityEvidenceId: string;
  readonly applicableOn: string;
}

export class ElectronicInvoicePreparationApiError extends Error {
  constructor(
    readonly status: number | null,
    message: string,
  ) {
    super(message);
    this.name = 'ElectronicInvoicePreparationApiError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isNullableString(value: unknown): value is string | null {
  return value === null || isString(value);
}

function isOneOf<const T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && allowed.includes(value as T);
}

function isFiscalDecimal(value: unknown): value is FiscalDecimalV2 {
  return (
    isRecord(value) &&
    typeof value.coefficient === 'string' &&
    /^-?\d+$/.test(value.coefficient) &&
    Number.isInteger(value.scale) &&
    Number(value.scale) >= 0 &&
    Number(value.scale) <= 6
  );
}

function isNullableFiscalDecimal(value: unknown): value is FiscalDecimalV2 | null {
  return value === null || isFiscalDecimal(value);
}

const fiscalCatalogIds: readonly FiscalCatalogIdV2[] = [
  'DIAN_FE_DOCUMENT_TYPE',
  'DIAN_FE_CURRENCY',
  'DIAN_FE_COUNTRY',
  'DIAN_FE_DEPARTMENT',
  'DIAN_FE_IDENTIFICATION_TYPE',
  'DIAN_FE_PERSON_TYPE',
  'DIAN_FE_MUNICIPALITY',
  'DIAN_FE_UNIT_OF_MEASURE',
  'DIAN_FE_PRODUCT_SCHEME',
  'DIAN_FE_PRODUCT_SERVICE',
  'DIAN_FE_TAX_RESPONSIBILITY',
  'DIAN_FE_PAYMENT_FORM',
  'DIAN_FE_PAYMENT_MEANS',
  'DIAN_FE_TAX_TYPE',
  'DIAN_FE_TAX_CLASSIFICATION',
];

const pendingCodes: readonly PreparationPendingCodeV2[] = [
  'ISSUER_IDENTITY_FIELDS_REVIEW',
  'ISSUER_PROFILE_NOT_CONFIGURED',
  'ISSUER_IDENTIFICATION_TYPE_MAPPING',
  'ISSUER_MUNICIPALITY_REFERENCE',
  'BUYER_FISCAL_LOCATION_REQUIRED',
  'BUYER_MUNICIPALITY_REFERENCE',
  'ISSUER_TAX_RESPONSIBILITY_MAPPING',
  'BUYER_IDENTIFICATION_TYPE_MAPPING',
  'BUYER_PERSON_TYPE_MAPPING',
  'UNIT_OF_MEASURE_REFERENCE',
  'PRODUCT_SERVICE_REFERENCE',
  'TAX_CLASSIFICATION',
  'PAYMENT_DECLARATION',
  'PAYMENT_TERMS_MAPPING_NOT_VERIFIED',
  'PAYMENT_MEANS_CODE_MAPPING_NOT_VERIFIED',
  'FISCAL_ISSUE_INSTANT',
  'FISCAL_TIME_ZONE',
  'NUMBERING_REVALIDATION',
  'ISSUANCE_PRECONDITIONS',
  'SOURCE_DECIMAL_INVALID',
];

function isFiscalCatalogId(value: unknown): value is FiscalCatalogIdV2 {
  return typeof value === 'string' && fiscalCatalogIds.includes(value as FiscalCatalogIdV2);
}

function isCatalogResolution(value: unknown): value is FiscalCatalogResolutionV2 {
  if (!isRecord(value)) return false;
  if (value.status === 'RESOLVED') {
    return (
      value.applicability === 'PREPARATION_DATE_ONLY' &&
      isRecord(value.reference) &&
      isNonEmptyString(value.reference.source) &&
      isFiscalCatalogId(value.reference.catalogId) &&
      isNonEmptyString(value.reference.catalogVersion) &&
      isNonEmptyString(value.reference.code) &&
      isNonEmptyString(value.reference.label) &&
      isIsoDate(value.reference.validFrom) &&
      (value.reference.validTo === undefined || isIsoDate(value.reference.validTo))
    );
  }
  const validPending =
    value.status === 'PENDING' &&
    isFiscalCatalogId(value.catalogId) &&
    isNonEmptyString(value.source) &&
    isNullableString(value.catalogVersion) &&
    [
      'ENTRY_NOT_CURATED',
      'CODE_NOT_FOUND',
      'INVALID_AS_OF_DATE',
      'EVALUATION_DATE_UNAVAILABLE',
      'OUTSIDE_CATALOG_VALIDITY',
      'SOURCE_VALUE_MISSING',
      'INTERNAL_MAPPING_NOT_CURATED',
      'CATALOG_VALIDITY_NOT_VERIFIED',
      'SOURCE_CODE_AMBIGUOUS',
    ].includes(String(value.reason));
  if (!validPending) return false;

  const candidateIsValid = (candidate: unknown) =>
    isFiscalCatalogCandidate(candidate) && candidate.catalogId === value.catalogId;
  const hasCandidate = value.candidate !== undefined;
  const hasCandidates = value.candidates !== undefined;
  if (
    (hasCandidate && !candidateIsValid(value.candidate)) ||
    (hasCandidates &&
      (!Array.isArray(value.candidates) || !value.candidates.every(candidateIsValid)))
  ) {
    return false;
  }
  if (value.reason === 'CATALOG_VALIDITY_NOT_VERIFIED' && !hasCandidate) {
    return false;
  }
  if (
    value.reason === 'SOURCE_CODE_AMBIGUOUS' &&
    (!Array.isArray(value.candidates) || value.candidates.length < 2)
  ) {
    return false;
  }
  return true;
}

function isProductServiceReferenceCapture(
  value: unknown,
): value is FiscalProductServiceReferenceCaptureV1 {
  if (
    !isRecord(value) ||
    !isOneOf(value.selectionSource, [
      'PRODUCT_DEFAULT',
      'NOT_SELECTED',
      'NOT_CAPTURED_HISTORICALLY',
    ]) ||
    !(value.capturedAt === null || isValidDateTime(value.capturedAt))
  ) {
    return false;
  }
  if (value.selection === null) {
    return (
      (value.selectionSource === 'NOT_SELECTED' && isValidDateTime(value.capturedAt)) ||
      (value.selectionSource === 'NOT_CAPTURED_HISTORICALLY' && value.capturedAt === null)
    );
  }
  return (
    value.selectionSource === 'PRODUCT_DEFAULT' &&
    isValidDateTime(value.capturedAt) &&
    isProductServiceReferenceSnapshot(value.selection)
  );
}

function isProductServiceReferenceSnapshot(value: unknown): boolean {
  return (
    isRecord(value) &&
    value.contractVersion === 'fiscal-product-service-reference-snapshot/v1' &&
    Array.isArray(value.references) &&
    value.references.length >= 1 &&
    value.references.length <= 3 &&
    value.references.every(isProductServiceReferenceEntry)
  );
}

function isProductServiceReferenceEntry(value: unknown): boolean {
  if (
    !isRecord(value) ||
    !isOneOf(value.schemeId, ['001', '010', '020', '999']) ||
    !isNonEmptyString(value.schemeName) ||
    !(value.schemeAgencyId === null || isNonEmptyString(value.schemeAgencyId)) ||
    !isFiscalCatalogCandidate(value.schemeCandidate) ||
    value.schemeCandidate.catalogId !== 'DIAN_FE_PRODUCT_SCHEME' ||
    value.schemeCandidate.code !== value.schemeId ||
    value.schemeCandidate.status !== 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN' ||
    value.schemeCandidate.catalogVersion !== null ||
    value.schemeCandidate.validFrom !== null ||
    value.schemeVersion !== null ||
    value.schemeValidFrom !== null ||
    !isNonEmptyString(value.code) ||
    value.codeSource !== 'TENANT_ASSERTED' ||
    value.codeCatalogVersion !== null ||
    value.codeValidFrom !== null
  ) {
    return false;
  }
  const expected = {
    '001': { label: 'UNSPSC', agency: '10', validation: 'UNSPSC_SHAPE_ONLY' },
    '010': { label: 'GTIN', agency: '9', validation: 'GTIN_CHECK_DIGIT_VALIDATED' },
    '020': {
      label: 'Partida Arancelarias',
      agency: '195',
      validation: 'TARIFF_POSITION_SHAPE_ONLY',
    },
    '999': {
      label: 'Estándar de adopción del contribuyente',
      agency: null,
      validation: 'TAXPAYER_ASSERTED',
    },
  }[value.schemeId];
  const agencyField = Array.isArray(value.schemeCandidate.sourceFields)
    ? value.schemeCandidate.sourceFields.find(
        (field) => isRecord(field) && field.name === 'schemeAgencyID',
      )
    : undefined;
  if (!isRecord(agencyField)) return false;
  const sourceAgency = agencyField.value;
  if (
    value.schemeCandidate.label !== expected.label ||
    value.schemeAgencyId !== expected.agency ||
    sourceAgency !== expected.agency ||
    value.codeValidation !== expected.validation
  ) {
    return false;
  }
  if (value.schemeId === '001') return /^\d{8}$/.test(value.code);
  if (value.schemeId === '010') return isValidGtin(value.code);
  if (value.schemeId === '020') return /^\d{10}$/.test(value.code);
  return isNonEmptyString(value.code);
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

export function isFiscalCatalogCandidate(value: unknown): value is FiscalCatalogCandidateV2 {
  if (!isRecord(value)) return false;
  const sourceFieldsAreValid =
    value.provenance === 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED' &&
    isFiscalCatalogId(value.catalogId) &&
    value.source === 'DIAN_FE_TOOLBOX' &&
    isNonEmptyString(value.sourceReleaseLabel) &&
    typeof value.sourceArchiveSha256 === 'string' &&
    /^[a-f0-9]{64}$/.test(value.sourceArchiveSha256) &&
    isNonEmptyString(value.sourceWorkbookPath) &&
    typeof value.sourceWorkbookSha256 === 'string' &&
    /^[a-f0-9]{64}$/.test(value.sourceWorkbookSha256) &&
    isNonEmptyString(value.worksheet) &&
    isNonEmptyString(value.sourceCell) &&
    isIsoDate(value.verifiedAt) &&
    isNonEmptyString(value.code) &&
    isNonEmptyString(value.label) &&
    (value.sourceCode === undefined || isString(value.sourceCode)) &&
    (value.note === undefined || isString(value.note)) &&
    (value.authorityReference === undefined || isNonEmptyString(value.authorityReference));
  if (!sourceFieldsAreValid) return false;

  return (
    (value.status === 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN' &&
      value.catalogVersion === null &&
      value.validFrom === null) ||
    (value.status === 'SOURCE_ARCHIVE_VALUE_VERIFIED_WITH_CATALOG_VALIDITY' &&
      isNonEmptyString(value.catalogVersion) &&
      isIsoDate(value.validFrom))
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isFiscalTimeZoneSource(value: unknown): boolean {
  return (
    value === null ||
    (isRecord(value) &&
      value.kind === 'ISSUER_PROFILE_ENVIRONMENT' &&
      isNonEmptyString(value.profileId) &&
      (value.environment === 'HABILITACION' || value.environment === 'PRODUCCION'))
  );
}

function isValidDateTime(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && !Number.isNaN(Date.parse(value));
}

function isPaymentCaptureStage(
  source: unknown,
  captureStage: unknown,
): source is FiscalPaymentDeclarationSourceV1 {
  return (
    (source === 'ADMIN_ATTESTATION_OF_SALE_TERMS' && captureStage === 'AFTER_BILLING_ISSUE') ||
    (source === 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS' && captureStage === 'BEFORE_BILLING_ISSUE')
  );
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

function isPreparationDraft(value: unknown): value is ElectronicInvoicePreparationDraftV3 {
  if (!isRecord(value) || !isRecord(value.context) || !isRecord(value.source)) {
    return false;
  }
  if (
    value.contractVersion !== 'electronic-invoice-preparation-draft/v3' ||
    value.status !== 'INCOMPLETE' ||
    (value.context.environment !== 'HABILITACION' && value.context.environment !== 'PRODUCCION') ||
    !isString(value.context.tenantId) ||
    !isString(value.context.billingInvoiceId) ||
    !isValidDateTime(value.context.preparedAt) ||
    !/^[a-f0-9]{64}$/.test(String(value.context.billingSnapshotHash)) ||
    !/^[a-f0-9]{64}$/.test(String(value.context.sourceHash)) ||
    value.context.consistency !== 'ADVISORY_READ_ONLY_RECHECK_REQUIRED_BEFORE_ISSUANCE' ||
    value.source.authority !== 'BILLING_FROZEN_SOURCE' ||
    !isNonEmptyString(value.source.invoiceNumber) ||
    !['DRAFT', 'ISSUED', 'CANCELLED'].includes(String(value.source.commercialStatus)) ||
    !isString(value.source.commercialIssuedAt) ||
    !isNullableString(value.source.commercialDueDate) ||
    !isNonEmptyString(value.source.customerId) ||
    !isNullableString(value.source.thirdPartyId) ||
    value.finalIssuanceAuthorization !== 'NOT_AUTHORIZED' ||
    !isRecord(value.sideEffects) ||
    value.sideEffects.databaseWrites !== false ||
    value.sideEffects.ledgerEntriesCreated !== false ||
    value.sideEffects.numberingConsumed !== false ||
    value.sideEffects.transmissionsCreated !== false ||
    value.sideEffects.providerCalls !== false ||
    !isRecord(value.candidateSnapshotV2) ||
    value.candidateSnapshotV2.status !== 'NOT_BUILDABLE' ||
    value.candidateSnapshotV2.snapshot !== null ||
    !isStringArray(value.candidateSnapshotV2.blockers) ||
    !isRecord(value.eligibility) ||
    !['LOCAL_CHECKS_PASSED', 'BLOCKED'].includes(String(value.eligibility.preflightEvaluation)) ||
    !isRecord(value.eligibility.commercial) ||
    !['ELIGIBLE', 'BLOCKED'].includes(String(value.eligibility.commercial.status)) ||
    !isRecord(value.eligibility.accounting) ||
    !['COHERENT', 'BLOCKED'].includes(String(value.eligibility.accounting.status)) ||
    !isRecord(value.eligibility.fiscal) ||
    !['NO_CONFLICTS', 'REQUIRES_REVIEW'].includes(String(value.eligibility.fiscal.status)) ||
    !isStringArray(value.eligibility.commercial.blockers) ||
    !isStringArray(value.eligibility.accounting.blockers) ||
    !isStringArray(value.eligibility.fiscal.conflicts) ||
    !isStringArray(value.eligibility.pendingFiscalConditions) ||
    !isStringArray(value.eligibility.pendingOperationalConditions) ||
    !isRecord(value.issuer) ||
    value.issuer.source !== 'TENANT_TAX_IDENTITY' ||
    !isOneOf(value.issuer.locationSource, [
      'TENANT_ELECTRONIC_INVOICE_ISSUER_LOCATION',
      'NOT_CONFIGURED',
    ]) ||
    !isNullableIssuerMunicipalityCatalog(value.issuer.municipalityCatalog) ||
    !isCatalogResolution(value.issuer.municipalityReference) ||
    !isString(value.issuer.legalName) ||
    !isString(value.issuer.taxId) ||
    !isString(value.issuer.verificationDigit) ||
    !isNullableString(value.issuer.address) ||
    !isNullableString(value.issuer.city) ||
    !isNullableString(value.issuer.department) ||
    !isNullableMunicipality(value.issuer.municipality) ||
    !isRecord(value.issuer.documentType) ||
    value.issuer.documentType.sourceValue !== 'NIT' ||
    !isCatalogResolution(value.issuer.documentType.resolution) ||
    !isIssuerProfile(value.issuer.profile) ||
    !isRecord(value.buyer) ||
    value.buyer.authority !== 'BILLING_FROZEN_SNAPSHOTS' ||
    !isRecord(value.buyer.commercialSnapshot) ||
    !isRecord(value.buyer.commercialSnapshot.customer) ||
    !isNullableString(value.buyer.commercialSnapshot.customer.legalName) ||
    !isNullableString(value.buyer.commercialSnapshot.customer.taxId) ||
    !isRecord(value.buyer.commercialSnapshot.thirdParty) ||
    !isNullableString(value.buyer.commercialSnapshot.thirdParty.legalName) ||
    !isNullableString(value.buyer.commercialSnapshot.thirdParty.documentType) ||
    !isNullableString(value.buyer.commercialSnapshot.thirdParty.personType) ||
    !isNullableString(value.buyer.commercialSnapshot.thirdParty.documentNumber) ||
    !isNullableString(value.buyer.commercialSnapshot.thirdParty.verificationDigit) ||
    !isFiscalLocationSnapshot(value.buyer.fiscalLocationSnapshot) ||
    !isCatalogResolution(value.buyer.fiscalLocationReference) ||
    !isRecord(value.buyer.currentMasterSuggestions) ||
    !isNullableCustomerSuggestion(value.buyer.currentMasterSuggestions.customer) ||
    !isNullableThirdPartySuggestion(value.buyer.currentMasterSuggestions.thirdParty) ||
    value.buyer.currentMasterSuggestions.mustNotReplaceCommercialSnapshot !== true ||
    !isRecord(value.buyer.documentType) ||
    !isNullableString(value.buyer.documentType.sourceValue) ||
    !isCatalogResolution(value.buyer.documentType.resolution) ||
    !isRecord(value.buyer.personType) ||
    !isNullableString(value.buyer.personType.sourceValue) ||
    !isCatalogResolution(value.buyer.personType.resolution) ||
    !isRecord(value.totals) ||
    !isNullableFiscalDecimal(value.totals.subtotal) ||
    !isNullableFiscalDecimal(value.totals.taxes) ||
    !isNullableFiscalDecimal(value.totals.total) ||
    !isCatalogResolution(value.totals.currency) ||
    value.totals.currencyScale !== 2 ||
    value.totals.amountsSource !== 'BILLING_INVOICE_FROZEN_TOTALS' ||
    !isFiscalPaymentDeclaration(value.payment) ||
    !isRecord(value.dates) ||
    !isValidDateTime(value.dates.commercialIssuedAt) ||
    !isNullableString(value.dates.commercialDueDate) ||
    !isValidDateTime(value.dates.preparedAt) ||
    value.dates.fiscalIssueInstant !== null ||
    !isNullableString(value.dates.timeZone) ||
    !isOneOf(value.dates.timeZoneStatus, ['VALID', 'MISSING', 'INVALID']) ||
    !(value.dates.preparationDate === null || isIsoDate(value.dates.preparationDate)) ||
    !(value.dates.catalogEvaluationDate === null || isIsoDate(value.dates.catalogEvaluationDate)) ||
    value.dates.catalogEvaluationDate !== value.dates.preparationDate ||
    !isFiscalTimeZoneSource(value.dates.timeZoneSource) ||
    (value.dates.timeZoneStatus === 'VALID' &&
      (value.dates.timeZone === null ||
        value.dates.preparationDate === null ||
        value.dates.timeZoneSource === null)) ||
    (value.dates.timeZoneStatus === 'MISSING' &&
      (value.dates.timeZone !== null || value.dates.preparationDate !== null)) ||
    (value.dates.timeZoneStatus === 'INVALID' &&
      (value.dates.timeZone === null ||
        value.dates.preparationDate !== null ||
        value.dates.timeZoneSource === null)) ||
    !isRecord(value.references) ||
    !isCatalogResolution(value.references.documentType) ||
    !isCatalogResolution(value.references.currency) ||
    !isRecord(value.numbering) ||
    value.numbering.status !== 'NOT_ALLOCATED' ||
    !isNonNegativeInteger(value.numbering.configuredActiveRangeCount) ||
    value.numbering.number !== null ||
    value.numbering.consecutiveReserved !== false ||
    !isRecord(value.sourceIntegrity) ||
    !['CONSISTENT', 'REQUIRES_REVIEW'].includes(String(value.sourceIntegrity.status)) ||
    !Array.isArray(value.sourceIntegrity.issues) ||
    !value.sourceIntegrity.issues.every(isSourceIntegrityIssue) ||
    !Array.isArray(value.lines) ||
    !value.lines.every(
      (line) =>
        isRecord(line) &&
        isNonEmptyString(line.sourceBillingLineId) &&
        isNullableString(line.productServiceId) &&
        isString(line.description) &&
        isUnitSnapshots(line.unitSnapshots) &&
        (line.productServiceReference === undefined ||
          isProductServiceReferenceCapture(line.productServiceReference)) &&
        isNullableFiscalDecimal(line.quantity) &&
        isNullableFiscalDecimal(line.unitPrice) &&
        isRecord(line.commercialAmounts) &&
        isNullableFiscalDecimal(line.commercialAmounts.subtotal) &&
        isNullableFiscalDecimal(line.commercialAmounts.taxes) &&
        isNullableFiscalDecimal(line.commercialAmounts.taxRate) &&
        line.commercialAmounts.lineTotal === null &&
        line.commercialAmounts.lineTotalSource === 'NOT_STORED_ON_BILLING_LINE' &&
        line.commercialAmounts.taxRateIsClassification === false &&
        isRecord(line.references) &&
        isCatalogResolution(line.references.unitOfMeasure) &&
        isCatalogResolution(line.references.productService) &&
        isCatalogResolution(line.references.taxClassification),
    ) ||
    !Array.isArray(value.pendingRequirements) ||
    !value.pendingRequirements.every((item) => isPendingRequirement(item))
  ) {
    return false;
  }
  return true;
}

function isPersistedPreparationDraftReceipt(
  value: unknown,
): value is PersistedElectronicInvoicePreparationDraftV1 {
  return (
    isRecord(value) &&
    value.contractVersion === 'electronic-invoice-persisted-preparation-draft/v1' &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.billingInvoiceId) &&
    (value.environment === 'HABILITACION' || value.environment === 'PRODUCCION') &&
    value.status === 'BORRADOR' &&
    value.preparationStatus === 'INCOMPLETE' &&
    typeof value.billingSnapshotHash === 'string' &&
    /^[a-f0-9]{64}$/.test(value.billingSnapshotHash) &&
    typeof value.preparationHash === 'string' &&
    /^[a-f0-9]{64}$/.test(value.preparationHash) &&
    isValidDateTime(value.createdAt) &&
    (value.persistence === 'CREATED' || value.persistence === 'REUSED') &&
    value.finalIssuanceAuthorization === 'NOT_AUTHORIZED' &&
    isRecord(value.sideEffects) &&
    value.sideEffects.ledgerEntriesCreated === false &&
    value.sideEffects.numberingConsumed === false &&
    value.sideEffects.transmissionsCreated === false &&
    value.sideEffects.providerCalls === false
  );
}

function isPreparationDraftHistory(
  value: unknown,
): value is ElectronicInvoicePreparationDraftHistoryV1 {
  const actions = ['BASELINE_IMPORTED', 'CREATED', 'REPLACED'];
  const blockers = [
    'NO_CURRENT_DRAFT',
    'NOT_CURRENT_DRAFT',
    'NUMBERING_PRESENT',
    'TRANSMISSION_OR_TRANSITION_HISTORY',
    'NON_DRAFT_STATUS',
    'INCOMPLETE_LIFECYCLE',
  ];
  return (
    isRecord(value) &&
    value.contractVersion === 'electronic-invoice-preparation-draft-history/v1' &&
    isNonEmptyString(value.billingInvoiceId) &&
    isOneOf(value.environment, ['HABILITACION', 'PRODUCCION'] as const) &&
    (value.currentDraftId === null || isNonEmptyString(value.currentDraftId)) &&
    isNonNegativeInteger(value.currentRevision) &&
    typeof value.canReplaceCurrent === 'boolean' &&
    Array.isArray(value.replacementBlockers) &&
    value.replacementBlockers.every((blocker) => blockers.includes(String(blocker))) &&
    Array.isArray(value.revisions) &&
    value.revisions.every(
      (revision) =>
        isRecord(revision) &&
        isNonNegativeInteger(revision.revision) &&
        isNonEmptyString(revision.draftId) &&
        (revision.previousDraftId === null || isNonEmptyString(revision.previousDraftId)) &&
        actions.includes(String(revision.action)) &&
        (revision.actorId === null || isNonEmptyString(revision.actorId)) &&
        (revision.reason === null || isString(revision.reason)) &&
        isValidDateTime(revision.createdAt) &&
        typeof revision.isCurrent === 'boolean',
    )
  );
}

function isDraftReplacementReceipt(
  value: unknown,
): value is ElectronicInvoicePreparationDraftReplacementReceiptV1 {
  return (
    isRecord(value) &&
    value.contractVersion === 'electronic-invoice-preparation-draft-replacement/v1' &&
    isNonEmptyString(value.billingInvoiceId) &&
    isOneOf(value.environment, ['HABILITACION', 'PRODUCCION'] as const) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.replacedDraftId) &&
    Number.isInteger(value.revision) &&
    Number(value.revision) > 1 &&
    value.status === 'BORRADOR' &&
    isString(value.reason) &&
    isValidDateTime(value.createdAt) &&
    isOneOf(value.persistence, ['CREATED', 'REPLAYED'] as const) &&
    value.finalIssuanceAuthorization === 'NOT_AUTHORIZED' &&
    isRecord(value.sideEffects) &&
    value.sideEffects.ledgerEntriesCreated === false &&
    value.sideEffects.numberingConsumed === false &&
    value.sideEffects.transmissionsCreated === false &&
    value.sideEffects.providerCalls === false
  );
}

function isUnitSnapshots(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.commercial) || !isRecord(value.fiscal)) {
    return false;
  }
  const captureSources = [
    'PRODUCT_DEFAULT',
    'INVOICE_LINE_OVERRIDE',
    'NOT_SELECTED',
    'NOT_CAPTURED_HISTORICALLY',
  ];
  const isCaptureTimeValid = (source: unknown, capturedAt: unknown) =>
    source === 'NOT_CAPTURED_HISTORICALLY' ? capturedAt === null : isValidDateTime(capturedAt);

  return (
    isNullableString(value.commercial.value) &&
    captureSources.includes(String(value.commercial.source)) &&
    isCaptureTimeValid(value.commercial.source, value.commercial.capturedAt) &&
    isNullableString(value.fiscal.code) &&
    isNullableString(value.fiscal.label) &&
    (value.fiscal.code === null) === (value.fiscal.label === null) &&
    captureSources.includes(String(value.fiscal.source)) &&
    isCaptureTimeValid(value.fiscal.source, value.fiscal.capturedAt)
  );
}

function isFiscalPaymentDeclaration(value: unknown): boolean {
  if (
    !isRecord(value) ||
    !isRecord(value.means) ||
    !['RESOLVED', 'UNRESOLVED'].includes(String(value.means.status)) ||
    value.means.catalogId !== 'DIAN_FE_PAYMENT_MEANS' ||
    !isNullableString(value.means.catalogVersion) ||
    !(
      value.means.catalogResolution === null || isCatalogResolution(value.means.catalogResolution)
    ) ||
    !isNonEmptyString(value.means.reason) ||
    (value.means.sourceReleaseLabel !== undefined &&
      !isNonEmptyString(value.means.sourceReleaseLabel)) ||
    (value.means.candidates !== undefined &&
      (!Array.isArray(value.means.candidates) ||
        !value.means.candidates.every(
          (candidate) =>
            isFiscalCatalogCandidate(candidate) && candidate.catalogId === 'DIAN_FE_PAYMENT_MEANS',
        ))) ||
    !isOptionalPaymentFormResolution(value.formCatalogResolution) ||
    !isPaymentMeansDeclaration(value.means.declaration) ||
    value.customerReceiptsConsulted !== false ||
    value.commercialDueDateIsNotFiscalPaymentTerms !== true
  ) {
    return false;
  }

  const meansResolution = value.means.catalogResolution;
  if (
    (meansResolution !== null &&
      (meansResolution.status === 'RESOLVED'
        ? meansResolution.reference.catalogId !== 'DIAN_FE_PAYMENT_MEANS'
        : meansResolution.catalogId !== 'DIAN_FE_PAYMENT_MEANS')) ||
    (value.means.status === 'RESOLVED' &&
      (meansResolution === null ||
        meansResolution.status !== 'RESOLVED' ||
        value.means.declaration === null)) ||
    (value.means.status === 'UNRESOLVED' && meansResolution?.status === 'RESOLVED')
  ) {
    return false;
  }

  if (value.status === 'UNDECLARED') {
    return (
      value.declaration === null &&
      value.means.declaration === null &&
      value.means.status === 'UNRESOLVED' &&
      meansResolution === null &&
      (value.means.candidates === undefined ||
        (Array.isArray(value.means.candidates) && value.means.candidates.length === 0)) &&
      (value.formCatalogResolution === undefined || value.formCatalogResolution === null)
    );
  }
  if (value.status !== 'TERMS_DECLARED' || !isRecord(value.declaration)) return false;

  const declaration = value.declaration;
  return (
    isNonEmptyString(declaration.id) &&
    Number.isSafeInteger(declaration.revision) &&
    Number(declaration.revision) > 0 &&
    (declaration.paymentForm === 'CONTADO' || declaration.paymentForm === 'CREDITO') &&
    (declaration.paymentDueDate === null || isIsoDate(declaration.paymentDueDate)) &&
    ((declaration.paymentForm === 'CONTADO' && declaration.paymentDueDate === null) ||
      (declaration.paymentForm === 'CREDITO' && declaration.paymentDueDate !== null)) &&
    isPaymentCaptureStage(declaration.source, declaration.captureStage) &&
    declaration.legalReference === 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1' &&
    declaration.technicalReferenceVersion === 'FEV_1.9' &&
    declaration.attestedTermsAtSale === true &&
    declaration.actorType === 'HUMAN' &&
    isValidDateTime(declaration.declaredAt) &&
    isValidDateTime(declaration.capturedAt) &&
    (declaration.paymentForm === 'CONTADO'
      ? value.means.declaration !== null
      : value.means.declaration === null)
  );
}

function isOptionalPaymentFormResolution(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (!isCatalogResolution(value)) return false;
  return value.status === 'PENDING'
    ? value.catalogId === 'DIAN_FE_PAYMENT_FORM'
    : value.reference.catalogId === 'DIAN_FE_PAYMENT_FORM';
}

function isPaymentMeansDeclaration(value: unknown): boolean {
  if (value === null) return true;
  if (!isRecord(value)) return false;
  return (
    FISCAL_PAYMENT_MEANS_DECLARATION_VALUES.includes(
      value.value as (typeof FISCAL_PAYMENT_MEANS_DECLARATION_VALUES)[number],
    ) &&
    (value.value === 'OTHER'
      ? isNonEmptyString(value.otherDescription)
      : value.otherDescription === null) &&
    isPaymentCaptureStage(value.source, value.captureStage) &&
    value.legalReference === 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1' &&
    value.actorType === 'HUMAN' &&
    isValidDateTime(value.declaredAt) &&
    isValidDateTime(value.capturedAt)
  );
}

function isNullableMunicipality(value: unknown): boolean {
  return (
    value === null ||
    (isRecord(value) &&
      isNonEmptyString(value.id) &&
      isNonEmptyString(value.code) &&
      isNonEmptyString(value.name) &&
      isNonEmptyString(value.department))
  );
}

function isDaneFiscalMunicipality(value: unknown): boolean {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    typeof value.daneCode === 'string' &&
    /^\d{5}$/.test(value.daneCode) &&
    isNonEmptyString(value.name) &&
    typeof value.departmentDaneCode === 'string' &&
    /^\d{2}$/.test(value.departmentDaneCode) &&
    value.daneCode.startsWith(value.departmentDaneCode) &&
    isNonEmptyString(value.departmentName)
  );
}

function isNullableIssuerMunicipalityCatalog(value: unknown): boolean {
  return (
    value === null ||
    (isRecord(value) && value.id === 'DANE_DIVIPOLA_MGN_2025' && value.version === '2025')
  );
}

function isFiscalLocationSnapshot(value: unknown): boolean {
  if (
    !isRecord(value) ||
    !isOneOf(value.source, [
      'BILLING_FROZEN_SNAPSHOT',
      'NOT_CAPTURED_HISTORICALLY',
      'INCONSISTENT_SNAPSHOT',
    ]) ||
    !isNullableString(value.address) ||
    !(value.municipality === null || isFiscalMunicipalityShape(value.municipality)) ||
    !isNullableString(value.catalogId) ||
    !isNullableString(value.catalogVersion) ||
    !(value.capturedAt === null || isValidDateTime(value.capturedAt))
  ) {
    return false;
  }

  const hasLocationData =
    (value.address !== null && value.address.trim().length > 0) ||
    value.municipality !== null ||
    value.catalogId !== null ||
    value.catalogVersion !== null;
  if (value.source === 'NOT_CAPTURED_HISTORICALLY') {
    return (
      value.address === null &&
      value.municipality === null &&
      value.catalogId === null &&
      value.catalogVersion === null &&
      value.capturedAt === null
    );
  }
  if (value.source === 'INCONSISTENT_SNAPSHOT') {
    // Keep malformed-but-typed historical evidence renderable so the operator
    // can inspect it; an inconsistent value can never pass as a frozen record.
    return true;
  }

  if (!hasLocationData || !isValidDateTime(value.capturedAt)) return false;
  if (value.municipality === null) {
    return value.catalogId === null && value.catalogVersion === null;
  }
  return (
    isDaneFiscalMunicipality(value.municipality) &&
    value.catalogId === 'DANE_DIVIPOLA_MGN_2025' &&
    value.catalogVersion === '2025'
  );
}

function isFiscalMunicipalityShape(value: unknown): boolean {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isString(value.daneCode) &&
    isNonEmptyString(value.name) &&
    isString(value.departmentDaneCode) &&
    isNonEmptyString(value.departmentName)
  );
}

function isIssuerProfile(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.status === 'NOT_CONFIGURED') return true;
  return (
    value.status === 'DECLARED_NOT_VERIFIED' &&
    isNonEmptyString(value.id) &&
    (value.environment === 'HABILITACION' || value.environment === 'PRODUCCION') &&
    isNonNegativeInteger(value.activeNumberingRangeCount) &&
    (value.taxResponsibilityEvidence === undefined ||
      value.taxResponsibilityEvidence === 'ADMIN_DECLARATION_NOT_OFFICIAL_RUT_VERIFICATION') &&
    Array.isArray(value.declaredTaxResponsibilities) &&
    value.declaredTaxResponsibilities.every((entry) => {
      if (
        !isRecord(entry) ||
        !isString(entry.sourceValue) ||
        !isCatalogResolution(entry.resolution)
      ) {
        return false;
      }
      if (entry.selectedReference === undefined || entry.selectedReference === null) {
        return true;
      }
      if (!isRecord(entry.selectedReference)) return false;
      return (
        entry.selectedReference.declarationValue === entry.sourceValue &&
        entry.selectedReference.selectionSource === 'ADMIN_EXPLICIT_CANDIDATE_SELECTION' &&
        isValidDateTime(entry.selectedReference.selectedAt) &&
        isFiscalCatalogCandidate(entry.selectedReference.candidate) &&
        entry.selectedReference.candidate.catalogId === 'DIAN_FE_TAX_RESPONSIBILITY'
      );
    })
  );
}

function isNullableCustomerSuggestion(value: unknown): boolean {
  return (
    value === null ||
    (isRecord(value) &&
      isNonEmptyString(value.id) &&
      isString(value.legalName) &&
      isString(value.taxId) &&
      isNullableString(value.address) &&
      isString(value.status))
  );
}

function isNullableThirdPartySuggestion(value: unknown): boolean {
  if (value === null) return true;
  if (!isRecord(value) || !isNonEmptyString(value.id)) return false;
  if (
    !isNullableString(value.legalName) ||
    !isNullableString(value.commercialName) ||
    !isString(value.documentType) ||
    !isString(value.documentNumber) ||
    !isNullableString(value.verificationDigit) ||
    !isString(value.personType) ||
    !isNullableString(value.address)
  ) {
    return false;
  }
  if (!isNullableMunicipality(value.municipality) || !isRecord(value.fiscalLocation)) {
    return false;
  }
  const fiscalLocation = value.fiscalLocation;
  const hasFiscalMunicipality = fiscalLocation.municipality !== null;
  return (
    isNullableString(fiscalLocation.address) &&
    (fiscalLocation.municipality === null ||
      isDaneFiscalMunicipality(fiscalLocation.municipality)) &&
    isNullableString(fiscalLocation.catalogId) &&
    isNullableString(fiscalLocation.catalogVersion) &&
    ((fiscalLocation.catalogId === null &&
      fiscalLocation.catalogVersion === null &&
      !hasFiscalMunicipality) ||
      (fiscalLocation.catalogId === 'DANE_DIVIPOLA_MGN_2025' &&
        fiscalLocation.catalogVersion === '2025' &&
        hasFiscalMunicipality)) &&
    (fiscalLocation.capturedAt === null || isValidDateTime(fiscalLocation.capturedAt))
  );
}

function isPendingRequirement(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.code === 'string' &&
    pendingCodes.includes(value.code as PreparationPendingCodeV2) &&
    isNonEmptyString(value.path) &&
    isNonEmptyString(value.source) &&
    isNonEmptyString(value.reason) &&
    (value.catalogId === undefined || isFiscalCatalogId(value.catalogId))
  );
}

function isSourceIntegrityIssue(value: unknown): boolean {
  return (
    isRecord(value) &&
    [
      'CUSTOMER_MASTER_NOT_FOUND_IN_TENANT',
      'THIRD_PARTY_MASTER_NOT_FOUND_IN_TENANT',
      'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT',
      'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
      'BUYER_FISCAL_LOCATION_SNAPSHOT_INVALID',
      'BILLING_STATUS_CHANGED_DURING_PREPARATION',
    ].includes(String(value.code)) &&
    isNonEmptyString(value.path)
  );
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function safeMessageForStatus(status: number): string {
  if (status === 401) return 'La sesión no está disponible. Inicie sesión nuevamente.';
  if (status === 403) return 'Su usuario no tiene permiso para consultar esta preparación.';
  if (status === 404) return 'La factura no existe o no está disponible para esta empresa.';
  if (status === 400) return 'Seleccione un ambiente válido para preparar la consulta.';
  if (status === 409)
    return 'La declaración cambió o ya existe un conflicto. Recargue la preparación.';
  return 'No se pudo consultar la preparación fiscal. Intente de nuevo.';
}

export interface RecordFiscalPaymentTermsInput {
  readonly paymentForm: 'CONTADO' | 'CREDITO';
  readonly paymentDueDate?: string;
  readonly paymentMeans?: (typeof FISCAL_PAYMENT_MEANS_DECLARATION_VALUES)[number];
  readonly otherPaymentMeansDescription?: string;
  readonly expectedRevision: number;
  readonly idempotencyKey: string;
  readonly attestsTermsAtSale: true;
}

export interface RecordedFiscalPaymentTerms {
  readonly id: string;
  readonly billingInvoiceId: string;
  readonly revision: number;
  readonly paymentForm: 'CONTADO' | 'CREDITO';
  readonly paymentDueDate: string | null;
  readonly paymentMeans: (typeof FISCAL_PAYMENT_MEANS_DECLARATION_VALUES)[number] | null;
  readonly otherPaymentMeansDescription: string | null;
  readonly technicalPaymentMeansCode: null;
  readonly source: FiscalPaymentDeclarationSourceV1;
  readonly captureStage: FiscalPaymentCaptureStageV1;
  readonly legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1';
  readonly technicalReferenceVersion: 'FEV_1.9';
  readonly attestedTermsAtSale: true;
  readonly actorType: 'HUMAN';
  readonly declaredAt: string;
  readonly capturedAt: string;
  readonly idempotentReplay: boolean;
}

function isRecordedFiscalPaymentTerms(value: unknown): value is RecordedFiscalPaymentTerms {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.billingInvoiceId) &&
    Number.isSafeInteger(value.revision) &&
    Number(value.revision) > 0 &&
    (value.paymentForm === 'CONTADO' || value.paymentForm === 'CREDITO') &&
    (value.paymentDueDate === null || isIsoDate(value.paymentDueDate)) &&
    ((value.paymentForm === 'CONTADO' && value.paymentDueDate === null) ||
      (value.paymentForm === 'CREDITO' && value.paymentDueDate !== null)) &&
    (value.paymentForm === 'CONTADO'
      ? FISCAL_PAYMENT_MEANS_DECLARATION_VALUES.includes(
          value.paymentMeans as (typeof FISCAL_PAYMENT_MEANS_DECLARATION_VALUES)[number],
        ) &&
        (value.paymentMeans === 'OTHER'
          ? isNonEmptyString(value.otherPaymentMeansDescription)
          : value.otherPaymentMeansDescription === null)
      : value.paymentMeans === null && value.otherPaymentMeansDescription === null) &&
    value.technicalPaymentMeansCode === null &&
    isPaymentCaptureStage(value.source, value.captureStage) &&
    value.legalReference === 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1' &&
    value.technicalReferenceVersion === 'FEV_1.9' &&
    value.attestedTermsAtSale === true &&
    value.actorType === 'HUMAN' &&
    isValidDateTime(value.declaredAt) &&
    isValidDateTime(value.capturedAt) &&
    typeof value.idempotentReplay === 'boolean'
  );
}

export async function recordElectronicInvoicePaymentTerms(
  invoiceId: string,
  input: RecordFiscalPaymentTermsInput,
): Promise<RecordedFiscalPaymentTerms> {
  let response: Response;
  try {
    response = await fetch(
      `/api/electronic-invoicing/invoices/${encodeURIComponent(invoiceId)}/payment-declaration`,
      {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    );
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      null,
      'No se pudo confirmar si la declaración quedó guardada. Recargue la preparación antes de repetirla.',
    );
  }

  if (!response.ok) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      safeMessageForStatus(response.status),
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La respuesta de declaración no tiene un formato válido.',
    );
  }
  if (!isRecordedFiscalPaymentTerms(body) || body.billingInvoiceId !== invoiceId) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La respuesta de declaración no cumple el contrato esperado.',
    );
  }
  return body;
}

export async function getPreIssueElectronicInvoicePaymentTerms(
  invoiceId: string,
  signal?: AbortSignal,
): Promise<RecordedFiscalPaymentTerms | null> {
  let response: Response;
  try {
    response = await fetch(
      `/api/electronic-invoicing/invoices/${encodeURIComponent(invoiceId)}/payment-declaration/pre-issue`,
      { method: 'GET', cache: 'no-store', signal },
    );
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      null,
      'No se pudo consultar la captura de condiciones. Intente de nuevo.',
    );
  }
  if (!response.ok) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      safeMessageForStatus(response.status),
    );
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La respuesta de captura no tiene un formato válido.',
    );
  }
  if (body === null) return null;
  if (!isRecordedFiscalPaymentTerms(body) || body.billingInvoiceId !== invoiceId) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La respuesta de captura no cumple el contrato esperado.',
    );
  }
  if (
    body.source !== 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS' ||
    body.captureStage !== 'BEFORE_BILLING_ISSUE'
  ) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La respuesta no corresponde a una captura previa a la emisión interna.',
    );
  }
  return body;
}

export async function recordPreIssueElectronicInvoicePaymentTerms(
  invoiceId: string,
  input: RecordFiscalPaymentTermsInput,
): Promise<RecordedFiscalPaymentTerms> {
  let response: Response;
  try {
    response = await fetch(
      `/api/electronic-invoicing/invoices/${encodeURIComponent(invoiceId)}/payment-declaration/pre-issue`,
      {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    );
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      null,
      'No se pudo confirmar si la captura quedó guardada. Consulte el borrador antes de repetirla.',
    );
  }
  if (!response.ok) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      safeMessageForStatus(response.status),
    );
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La respuesta de captura no tiene un formato válido.',
    );
  }
  if (
    !isRecordedFiscalPaymentTerms(body) ||
    body.billingInvoiceId !== invoiceId ||
    body.source !== 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS' ||
    body.captureStage !== 'BEFORE_BILLING_ISSUE'
  ) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La respuesta no confirma una captura previa válida.',
    );
  }
  return body;
}

export async function getElectronicInvoicePreparationDraft(
  invoiceId: string,
  environment: PreparationEnvironment,
  signal?: AbortSignal,
  expectedTenantId?: string,
): Promise<ElectronicInvoicePreparationDraftV3> {
  let response: Response;
  try {
    response = await fetch(
      `/api/electronic-invoicing/invoices/${encodeURIComponent(invoiceId)}/preparation-draft?environment=${environment}`,
      { method: 'GET', cache: 'no-store', signal },
    );
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      null,
      'No se pudo conectar con la preparación fiscal. Intente de nuevo.',
    );
  }

  if (!response.ok) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      safeMessageForStatus(response.status),
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La respuesta de preparación fiscal no tiene un formato válido.',
    );
  }
  if (
    !isPreparationDraft(body) ||
    body.context.billingInvoiceId !== invoiceId ||
    body.context.environment !== environment ||
    (expectedTenantId !== undefined && body.context.tenantId !== expectedTenantId)
  ) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La respuesta de preparación fiscal no cumple el contrato v2.',
    );
  }
  return body;
}

export async function persistElectronicInvoicePreparationDraft(
  invoiceId: string,
  environment: PreparationEnvironment,
): Promise<PersistedElectronicInvoicePreparationDraftV1> {
  let response: Response;
  try {
    response = await fetch(
      `/api/electronic-invoicing/invoices/${encodeURIComponent(invoiceId)}/preparation-draft?environment=${environment}`,
      { method: 'POST', cache: 'no-store' },
    );
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      null,
      'No se pudo conectar con la preparación fiscal. Puede volver a intentar; guardar el borrador es idempotente.',
    );
  }

  if (!response.ok) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      safeMessageForStatus(response.status),
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La respuesta del borrador guardado no tiene un formato válido.',
    );
  }
  if (
    !isPersistedPreparationDraftReceipt(body) ||
    body.billingInvoiceId !== invoiceId ||
    body.environment !== environment
  ) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La respuesta no confirma un borrador fiscal persistido válido.',
    );
  }
  return body;
}

export async function getElectronicInvoicePreparationDraftHistory(
  invoiceId: string,
  environment: PreparationEnvironment,
  signal?: AbortSignal,
): Promise<ElectronicInvoicePreparationDraftHistoryV1> {
  let response: Response;
  try {
    response = await fetch(
      `/api/electronic-invoicing/invoices/${encodeURIComponent(invoiceId)}/preparation-draft/history?environment=${environment}`,
      { method: 'GET', cache: 'no-store', signal },
    );
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      null,
      'No se pudo consultar el historial del borrador.',
    );
  }
  if (!response.ok) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      safeMessageForStatus(response.status),
    );
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'El historial del borrador no tiene un formato válido.',
    );
  }
  if (
    !isPreparationDraftHistory(body) ||
    body.billingInvoiceId !== invoiceId ||
    body.environment !== environment
  ) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'El historial recibido no corresponde a la factura y ambiente consultados.',
    );
  }
  return body;
}

export async function replaceElectronicInvoicePreparationDraft(
  invoiceId: string,
  environment: PreparationEnvironment,
  input: {
    readonly expectedCurrentDraftId: string;
    readonly reason: string;
    readonly idempotencyKey: string;
  },
): Promise<ElectronicInvoicePreparationDraftReplacementReceiptV1> {
  let response: Response;
  try {
    response = await fetch(
      `/api/electronic-invoicing/invoices/${encodeURIComponent(invoiceId)}/preparation-draft/replace?environment=${environment}`,
      {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    );
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      null,
      'No se pudo confirmar la sustitución. Consulte el historial antes de volver a intentar.',
    );
  }
  if (!response.ok) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      safeMessageForStatus(response.status),
    );
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La confirmación de sustitución no tiene un formato válido.',
    );
  }
  if (
    !isDraftReplacementReceipt(body) ||
    body.billingInvoiceId !== invoiceId ||
    body.environment !== environment ||
    body.replacedDraftId !== input.expectedCurrentDraftId ||
    body.reason !== input.reason.trim()
  ) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La respuesta no confirma la sustitución solicitada. Consulte el historial antes de reintentar.',
    );
  }
  return body;
}

export const electronicInvoicePreparationApiContract = {
  isPreparationDraft,
  isPersistedPreparationDraftReceipt,
};

function isTaxTreatmentStatus(
  value: unknown,
): value is ElectronicInvoicePreparationLineTaxTreatmentStatusV1 {
  if (
    !isRecord(value) ||
    value.contractVersion !== 'electronic-invoice-preparation-line-tax-treatment/v1' ||
    !isString(value.billingInvoiceId) ||
    !isOneOf(value.environment, ['HABILITACION', 'PRODUCCION'] as const) ||
    !isOneOf(value.draftStatus, ['PERSISTED', 'NOT_PERSISTED', 'NOT_AVAILABLE'] as const) ||
    value.preparationStatus !== 'INCOMPLETE' ||
    value.finalIssuanceAuthorization !== 'NOT_AUTHORIZED' ||
    !isRecord(value.access) ||
    typeof value.access.canConsult !== 'boolean' ||
    typeof value.access.canApply !== 'boolean' ||
    !Array.isArray(value.lines)
  ) {
    return false;
  }
  return value.lines.every(
    (line) =>
      isRecord(line) &&
      isString(line.electronicInvoiceLineId) &&
      isNullableString(line.sourceBillingLineId) &&
      isNullableString(line.productServiceId) &&
      isRecord(line.treatment) &&
      (line.treatment.status === 'NOT_CAPTURED' ||
        (line.treatment.status === 'CAPTURED' &&
          isString(line.treatment.decisionId) &&
          isString(line.treatment.declarationId) &&
          Number.isInteger(line.treatment.declarationVersion) &&
          typeof line.treatment.declarationHash === 'string' &&
          /^[a-f0-9]{64}$/.test(line.treatment.declarationHash) &&
          isIsoDate(line.treatment.applicableOn) &&
          typeof line.treatment.snapshotHash === 'string' &&
          /^[a-f0-9]{64}$/.test(line.treatment.snapshotHash))),
  );
}

export async function getDraftTaxTreatmentStatus(
  invoiceId: string,
  environment: PreparationEnvironment,
): Promise<ElectronicInvoicePreparationLineTaxTreatmentStatusV1> {
  const response = await fetch(
    `/api/electronic-invoicing/invoices/${encodeURIComponent(invoiceId)}/preparation-draft/tax-treatment-status?environment=${environment}`,
    { method: 'GET', cache: 'no-store' },
  );
  if (!response.ok) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      safeMessageForStatus(response.status),
    );
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La respuesta de tratamientos fiscales no tiene un formato válido.',
    );
  }
  if (
    !isTaxTreatmentStatus(body) ||
    body.billingInvoiceId !== invoiceId ||
    body.environment !== environment
  ) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La respuesta de tratamientos fiscales no coincide con la factura y ambiente solicitados.',
    );
  }
  return body;
}

export async function applyDraftLineTaxTreatment(
  lineId: string,
  input: ApplyFiscalTaxTreatmentInput,
): Promise<FiscalTaxTreatmentApplicationReceiptV1> {
  const response = await fetch(
    `/api/electronic-invoicing/lines/${encodeURIComponent(lineId)}/tax-treatment-snapshot`,
    {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  if (!response.ok) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      safeMessageForStatus(response.status),
    );
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La respuesta de aplicación fiscal no tiene un formato válido.',
    );
  }
  if (
    !isRecord(body) ||
    !isString(body.id) ||
    typeof body.snapshotHash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(body.snapshotHash) ||
    typeof body.idempotentReplay !== 'boolean'
  ) {
    throw new ElectronicInvoicePreparationApiError(
      response.status,
      'La aplicación no devolvió un comprobante válido.',
    );
  }
  return body as unknown as FiscalTaxTreatmentApplicationReceiptV1;
}
