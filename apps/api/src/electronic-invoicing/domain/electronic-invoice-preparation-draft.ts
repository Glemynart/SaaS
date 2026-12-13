import { createHash } from 'node:crypto';
import type { InvoiceStatus } from '@prisma/client';
import type {
  ElectronicInvoicePreparationDraftV3,
  FiscalPaymentCaptureStageV1,
  FiscalPaymentDeclarationSourceV1,
  FiscalCatalogCandidateV2,
  FiscalProductServiceReferenceCaptureV1,
  IssuerTaxResponsibilityReferenceV1,
  FiscalPaymentMeansDeclaration,
  PreparationPendingCodeV2,
  PreparationPendingRequirementV2,
  PreparationSourceIntegrityCodeV2,
  PreparationSourceIntegrityIssueV2,
} from '@saas/types';
import type { ElectronicInvoicePreflightResult } from '../electronic-invoice-preflight.service';
import type { FiscalDecimalV2 } from './electronic-invoice-snapshot-v2';
import {
  FISCAL_CATALOGS_V2,
  findFiscalCatalogCandidates,
  resolveFiscalCatalogReference,
  type FiscalCatalogId,
  type FiscalCatalogResolution,
} from './fiscal-catalog-registry-v2';
import { isFiscalUnitCandidateSnapshot } from './fiscal-unit-candidates';
import { isFiscalProductServiceReferenceSnapshot } from './fiscal-product-service-references';
import { isCurrentTaxResponsibilityCandidateSelection } from './tax-responsibility-references';
import {
  calendarDateAtTimeZone,
  resolveFiscalTimeZoneStatus,
  type FiscalTimeZoneStatus,
} from './fiscal-time-zone';
import {
  DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2,
  DIAN_FE_TOOLBOX_TABLES_V1_9_2026_2,
} from './dian-fe-toolbox-v1_9-2026_2';
import { DIVIPOLA_MGN_2025_MUNICIPALITIES } from '../../dane/divipola-mgn-2025';

export type { ElectronicInvoicePreparationDraftV3 } from '@saas/types';
export type PreparationPendingCode = PreparationPendingCodeV2;
export type PreparationPendingRequirement = PreparationPendingRequirementV2;
export type PreparationSourceIntegrityCode = PreparationSourceIntegrityCodeV2;
export type PreparationSourceIntegrityIssue = PreparationSourceIntegrityIssueV2;

export const ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION =
  'electronic-invoice-preparation-draft/v3' as const;

export interface PreparationInvoiceLineSource {
  readonly id: string;
  readonly productServiceId: string | null;
  readonly description: string;
  readonly commercialUnitSnapshot: string | null;
  readonly commercialUnitSource:
    | 'PRODUCT_DEFAULT'
    | 'INVOICE_LINE_OVERRIDE'
    | 'NOT_SELECTED'
    | null;
  readonly commercialUnitCapturedAt: Date | null;
  readonly fiscalUnitCandidateSnapshot: unknown;
  readonly fiscalUnitSelectionSource:
    | 'PRODUCT_DEFAULT'
    | 'INVOICE_LINE_OVERRIDE'
    | 'NOT_SELECTED'
    | null;
  readonly fiscalUnitCapturedAt: Date | null;
  readonly productServiceReferenceSnapshot?: unknown;
  readonly productServiceReferenceSelectionSource?: string | null;
  readonly productServiceReferenceCapturedAt?: Date | null;
  readonly quantity: string;
  readonly unitPrice: string;
  readonly subtotal: string;
  readonly taxRate: string | null;
  readonly taxes: string | null;
}

export interface PreparationInvoiceSource {
  readonly id: string;
  readonly tenantId: string;
  readonly number: string;
  readonly status: InvoiceStatus;
  readonly commercialIssuedAt: string;
  readonly commercialDueDate: string | null;
  readonly subtotal: string;
  readonly taxes: string;
  readonly total: string;
  readonly customerId: string;
  readonly thirdPartyId: string | null;
  readonly customerLegalNameSnapshot: string | null;
  readonly customerTaxIdSnapshot: string | null;
  readonly thirdPartyLegalNameSnapshot: string | null;
  readonly thirdPartyDocumentTypeSnapshot: string | null;
  readonly thirdPartyPersonTypeSnapshot: string | null;
  readonly thirdPartyDocumentNumberSnapshot: string | null;
  readonly thirdPartyVerificationDigitSnapshot: string | null;
  readonly thirdPartyFiscalAddressSnapshot: string | null;
  readonly thirdPartyFiscalMunicipalityIdSnapshot: string | null;
  readonly thirdPartyFiscalMunicipalityDaneCodeSnapshot: string | null;
  readonly thirdPartyFiscalMunicipalityNameSnapshot: string | null;
  readonly thirdPartyFiscalDepartmentDaneCodeSnapshot: string | null;
  readonly thirdPartyFiscalDepartmentNameSnapshot: string | null;
  readonly thirdPartyFiscalMunicipalityCatalogIdSnapshot: string | null;
  readonly thirdPartyFiscalMunicipalityCatalogVersionSnapshot: string | null;
  readonly thirdPartyFiscalLocationSourceSnapshot: string | null;
  readonly thirdPartyFiscalLocationCapturedAtSnapshot: string | null;
  readonly lines: readonly PreparationInvoiceLineSource[];
}

/** Stable hash for the tenant-scoped, frozen commercial Billing source.
 * Environment, preparation date, issuer configuration, and fiscal catalogs are
 * intentionally excluded so the same commercial snapshot can be prepared in
 * separate environments without treating those contexts as source identity.
 */
export function computeBillingInvoiceSnapshotHash(
  tenantId: string,
  invoice: PreparationInvoiceSource,
): string {
  return hashSource({
    contractVersion: ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION,
    tenantId,
    invoice,
  });
}

export interface PreparationTenantSource {
  readonly legalName: string;
  readonly displayName: string;
  readonly taxId: string;
  readonly verificationDigit: string;
  readonly address: string | null;
  readonly city: string | null;
  readonly department: string | null;
  readonly municipality: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly department: string;
    readonly catalogId: string;
    readonly catalogVersion: string;
  } | null;
}

export interface PreparationIssuerProfileSource {
  readonly id: string;
  readonly environment: 'HABILITACION' | 'PRODUCCION';
  readonly declaredTaxResponsibilities: readonly string[];
  readonly taxResponsibilityReferences: readonly IssuerTaxResponsibilityReferenceV1[];
  readonly activeNumberingRangeCount: number;
  readonly fiscalTimeZone: string | null;
}

export interface PreparationCustomerMasterSource {
  readonly id: string;
  readonly legalName: string;
  readonly taxId: string;
  readonly address: string | null;
  readonly status: string;
}

export interface PreparationThirdPartyMasterSource {
  readonly id: string;
  readonly legalName: string | null;
  readonly commercialName: string | null;
  readonly documentType: string;
  readonly documentNumber: string;
  readonly verificationDigit: string | null;
  readonly personType: string;
  readonly address: string | null;
  readonly municipality: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly department: string;
  } | null;
  readonly fiscalLocation: {
    readonly address: string | null;
    readonly municipality: {
      readonly id: string;
      readonly daneCode: string;
      readonly name: string;
      readonly departmentDaneCode: string;
      readonly departmentName: string;
    } | null;
    readonly catalogId: string | null;
    readonly catalogVersion: string | null;
    readonly capturedAt: string | null;
  };
}

export interface PreparationPaymentDeclarationSource {
  readonly id: string;
  readonly revision: number;
  readonly paymentForm: 'CONTADO' | 'CREDITO';
  readonly paymentDueDate: Date | null;
  readonly paymentMeans: FiscalPaymentMeansDeclaration | null;
  readonly otherPaymentMeansDescription: string | null;
  readonly source: FiscalPaymentDeclarationSourceV1;
  readonly captureStage: FiscalPaymentCaptureStageV1;
  readonly legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1';
  readonly technicalReferenceVersion: 'FEV_1.9';
  readonly attestedTerms: true;
  readonly actorType: 'HUMAN';
  readonly createdAt: Date;
}

export interface BuildElectronicInvoicePreparationDraftInput {
  readonly tenantId: string;
  readonly environment: 'HABILITACION' | 'PRODUCCION';
  readonly preparedAt: Date;
  readonly preflight: ElectronicInvoicePreflightResult;
  readonly invoice: PreparationInvoiceSource;
  readonly tenant: PreparationTenantSource;
  readonly issuerProfile: PreparationIssuerProfileSource | null;
  readonly customerMaster: PreparationCustomerMasterSource | null;
  readonly thirdPartyMaster: PreparationThirdPartyMasterSource | null;
  readonly paymentDeclaration: PreparationPaymentDeclarationSource | null;
  readonly sourceIntegrityIssues: readonly PreparationSourceIntegrityIssue[];
}

export function inspectFrozenBuyerFiscalLocation(
  invoice: Pick<
    PreparationInvoiceSource,
    | 'thirdPartyFiscalAddressSnapshot'
    | 'thirdPartyFiscalMunicipalityIdSnapshot'
    | 'thirdPartyFiscalMunicipalityDaneCodeSnapshot'
    | 'thirdPartyFiscalMunicipalityNameSnapshot'
    | 'thirdPartyFiscalDepartmentDaneCodeSnapshot'
    | 'thirdPartyFiscalDepartmentNameSnapshot'
    | 'thirdPartyFiscalMunicipalityCatalogIdSnapshot'
    | 'thirdPartyFiscalMunicipalityCatalogVersionSnapshot'
    | 'thirdPartyFiscalLocationSourceSnapshot'
    | 'thirdPartyFiscalLocationCapturedAtSnapshot'
  >,
): 'CAPTURED' | 'NOT_CAPTURED_HISTORICALLY' | 'INCONSISTENT' {
  const address = invoice.thirdPartyFiscalAddressSnapshot;
  const municipalityFields = [
    invoice.thirdPartyFiscalMunicipalityIdSnapshot,
    invoice.thirdPartyFiscalMunicipalityDaneCodeSnapshot,
    invoice.thirdPartyFiscalMunicipalityNameSnapshot,
    invoice.thirdPartyFiscalDepartmentDaneCodeSnapshot,
    invoice.thirdPartyFiscalDepartmentNameSnapshot,
    invoice.thirdPartyFiscalMunicipalityCatalogIdSnapshot,
    invoice.thirdPartyFiscalMunicipalityCatalogVersionSnapshot,
  ];
  const municipalityPresent = municipalityFields.some(
    (value) => value !== null,
  );
  const hasAnyData = address !== null || municipalityPresent;
  const allMunicipalityFieldsPresent = municipalityFields.every(
    (value) => typeof value === 'string' && value.trim().length > 0,
  );
  const municipalityCode =
    invoice.thirdPartyFiscalMunicipalityDaneCodeSnapshot ?? '';
  const departmentCode =
    invoice.thirdPartyFiscalDepartmentDaneCodeSnapshot ?? '';
  const validMunicipality =
    allMunicipalityFieldsPresent &&
    /^\d{5}$/.test(municipalityCode) &&
    /^\d{2}$/.test(departmentCode) &&
    municipalityCode.startsWith(departmentCode) &&
    invoice.thirdPartyFiscalMunicipalityCatalogIdSnapshot ===
      'DANE_DIVIPOLA_MGN_2025' &&
    invoice.thirdPartyFiscalMunicipalityCatalogVersionSnapshot === '2025' &&
    isDaneMunicipalitySnapshot(
      invoice.thirdPartyFiscalMunicipalityDaneCodeSnapshot,
      invoice.thirdPartyFiscalMunicipalityNameSnapshot,
      invoice.thirdPartyFiscalDepartmentDaneCodeSnapshot,
      invoice.thirdPartyFiscalDepartmentNameSnapshot,
    );
  const validAddress = typeof address === 'string' && address.trim().length > 0;
  const capturedAt = invoice.thirdPartyFiscalLocationCapturedAtSnapshot;
  const validCaptureTime =
    typeof capturedAt === 'string' &&
    !Number.isNaN(Date.parse(capturedAt)) &&
    new Date(capturedAt).toISOString() === capturedAt;

  if (
    invoice.thirdPartyFiscalLocationSourceSnapshot ===
      'THIRD_PARTY_DECLARED_FISCAL_LOCATION' &&
    validCaptureTime &&
    (validAddress || validMunicipality) &&
    (!municipalityPresent || validMunicipality)
  ) {
    return 'CAPTURED';
  }

  if (
    invoice.thirdPartyFiscalLocationSourceSnapshot === null &&
    capturedAt === null &&
    address === null &&
    municipalityFields.every((value) => value === null)
  ) {
    return 'NOT_CAPTURED_HISTORICALLY';
  }

  // Any partial, malformed or provenance-free values must remain visible as
  // inconsistent evidence rather than being treated as a historical absence.
  return hasAnyData ||
    capturedAt !== null ||
    invoice.thirdPartyFiscalLocationSourceSnapshot !== null
    ? 'INCONSISTENT'
    : 'NOT_CAPTURED_HISTORICALLY';
}

function isDaneMunicipalitySnapshot(
  code: string | null,
  name: string | null,
  departmentCode: string | null,
  departmentName: string | null,
): boolean {
  if (!code || !name || !departmentCode || !departmentName) return false;
  const matches = DIVIPOLA_MGN_2025_MUNICIPALITIES.filter(
    (municipality) => municipality.codigo === code,
  );
  return (
    matches.length === 1 &&
    normalizeCatalogLabel(matches[0].nombre) === normalizeCatalogLabel(name) &&
    matches[0].departamentoCodigo === departmentCode &&
    normalizeCatalogLabel(matches[0].departamento) ===
      normalizeCatalogLabel(departmentName)
  );
}

function resolveSelectedIssuerTaxResponsibilityReference(
  selectedReference: IssuerTaxResponsibilityReferenceV1,
  asOfDate: string | null,
): FiscalCatalogResolution {
  const currentResolution = resolveFiscalCatalogReference(
    'DIAN_FE_TAX_RESPONSIBILITY',
    selectedReference.candidate.code,
    asOfDate,
  );
  if (
    currentResolution.status !== 'RESOLVED' ||
    isCurrentTaxResponsibilityCandidateSelection(
      selectedReference.candidate,
      currentResolution,
    )
  ) {
    return currentResolution;
  }
  return {
    status: 'PENDING',
    catalogId: 'DIAN_FE_TAX_RESPONSIBILITY',
    source: 'DIAN_FE_TOOLBOX',
    catalogVersion: currentResolution.reference.catalogVersion,
    reason: 'SOURCE_CANDIDATE_STALE',
    candidate: selectedReference.candidate,
  };
}

const INTERNAL_TO_DIAN_IDENTIFICATION_CODE: Readonly<Record<string, string>> = {
  CC: '13',
  CE: '22',
  TI: '12',
  PA: '41',
  NIT: '31',
  PEP: '47',
  PPT: '48',
};

const INTERNAL_TO_DIAN_PERSON_TYPE_CANDIDATE: Readonly<Record<string, string>> =
  {
    JURIDICA: '1',
    NATURAL: '2',
  };

export function buildElectronicInvoicePreparationDraftV3(
  input: BuildElectronicInvoicePreparationDraftInput,
): ElectronicInvoicePreparationDraftV3 {
  const preparedAt = input.preparedAt.toISOString();
  const timeZone = input.issuerProfile?.fiscalTimeZone ?? null;
  const timeZoneStatus: FiscalTimeZoneStatus =
    resolveFiscalTimeZoneStatus(timeZone);
  const preparationDate =
    timeZoneStatus === 'VALID' && timeZone
      ? calendarDateAtTimeZone(input.preparedAt, timeZone)
      : null;
  const catalogEvaluationDate = preparationDate;
  const timeZoneSource = input.issuerProfile
    ? {
        kind: 'ISSUER_PROFILE_ENVIRONMENT' as const,
        profileId: input.issuerProfile.id,
        environment: input.issuerProfile.environment,
      }
    : null;
  const documentType = resolveFiscalCatalogReference(
    'DIAN_FE_DOCUMENT_TYPE',
    '01',
    preparationDate,
  );
  const currency = resolveFiscalCatalogReference(
    'DIAN_FE_CURRENCY',
    'COP',
    preparationDate,
  );
  const paymentFormCatalogResolution = input.paymentDeclaration
    ? resolveFiscalCatalogReference(
        'DIAN_FE_PAYMENT_FORM',
        input.paymentDeclaration.paymentForm === 'CONTADO' ? '1' : '2',
        preparationDate,
      )
    : null;
  const paymentMeansEvidence = resolvePaymentMeansCandidateEvidence(
    input.paymentDeclaration,
    preparationDate,
  );
  // The issuer document type is explicit in the tenant tax-identity model:
  // tenant.nit is represented as DIAN NIT (31). This does not validate the NIT.
  const issuerDocumentType = resolveFiscalCatalogReference(
    'DIAN_FE_IDENTIFICATION_TYPE',
    INTERNAL_TO_DIAN_IDENTIFICATION_CODE.NIT,
    preparationDate,
  );
  const buyerDocumentType = resolveInternalIdentificationTypeCandidate(
    input.invoice.thirdPartyDocumentTypeSnapshot,
    preparationDate,
  );
  const buyerPersonType = resolveInternalPersonTypeCandidate(
    input.invoice.thirdPartyPersonTypeSnapshot,
    preparationDate,
  );
  const issuerMunicipality = resolveDianMunicipalityReference(
    input.tenant.municipality?.name ?? null,
    input.tenant.municipality?.code.slice(0, 2) ?? null,
    input.tenant.municipality?.department ?? null,
    preparationDate,
  );
  const buyerFiscalMunicipality =
    input.invoice.thirdPartyFiscalMunicipalityIdSnapshot &&
    input.invoice.thirdPartyFiscalMunicipalityDaneCodeSnapshot &&
    input.invoice.thirdPartyFiscalMunicipalityNameSnapshot &&
    input.invoice.thirdPartyFiscalDepartmentDaneCodeSnapshot &&
    input.invoice.thirdPartyFiscalDepartmentNameSnapshot
      ? {
          id: input.invoice.thirdPartyFiscalMunicipalityIdSnapshot,
          daneCode: input.invoice.thirdPartyFiscalMunicipalityDaneCodeSnapshot,
          name: input.invoice.thirdPartyFiscalMunicipalityNameSnapshot,
          departmentDaneCode:
            input.invoice.thirdPartyFiscalDepartmentDaneCodeSnapshot,
          departmentName: input.invoice.thirdPartyFiscalDepartmentNameSnapshot,
        }
      : null;
  const buyerFiscalLocationState = inspectFrozenBuyerFiscalLocation(
    input.invoice,
  );
  const buyerFiscalLocationSnapshotValid =
    buyerFiscalLocationState === 'CAPTURED';
  const buyerFiscalLocationReference = resolveDianMunicipalityReference(
    buyerFiscalMunicipality?.name ?? null,
    buyerFiscalMunicipality?.departmentDaneCode ?? null,
    buyerFiscalMunicipality?.departmentName ?? null,
    preparationDate,
  );

  const declaredTaxResponsibilities = (
    input.issuerProfile?.declaredTaxResponsibilities ?? []
  ).map((sourceValue) => {
    const selectedReference =
      input.issuerProfile?.taxResponsibilityReferences.find(
        (reference) => reference.declarationValue === sourceValue,
      ) ?? null;
    return {
      sourceValue,
      selectedReference,
      resolution: selectedReference
        ? resolveSelectedIssuerTaxResponsibilityReference(
            selectedReference,
            preparationDate,
          )
        : {
            status: 'PENDING' as const,
            catalogId: 'DIAN_FE_TAX_RESPONSIBILITY' as const,
            source: 'ISSUER_PROFILE_DECLARATION',
            catalogVersion: null,
            reason: 'INTERNAL_MAPPING_NOT_CURATED' as const,
          },
    };
  });

  const pendingRequirements: PreparationPendingRequirement[] = [];
  const addPending = (
    code: PreparationPendingCode,
    path: string,
    source: string,
    reason: string,
    catalogId?: FiscalCatalogId,
  ) => {
    pendingRequirements.push({
      code,
      path,
      source,
      reason,
      ...(catalogId ? { catalogId } : {}),
    });
  };

  const unitOfMeasureResolutions = input.invoice.lines.map((line) => {
    const candidate = isFiscalUnitCandidateSnapshot(
      line.fiscalUnitCandidateSnapshot,
    )
      ? line.fiscalUnitCandidateSnapshot
      : null;
    return resolveFiscalUnitCandidateSnapshot(
      candidate,
      line.fiscalUnitCandidateSnapshot,
      preparationDate,
    );
  });
  const productServiceReferenceCaptures = input.invoice.lines.map((line) => {
    const source = line.productServiceReferenceSelectionSource ?? null;
    const snapshot = isFiscalProductServiceReferenceSnapshot(
      line.productServiceReferenceSnapshot,
    )
      ? line.productServiceReferenceSnapshot
      : null;
    const capturedAt = line.productServiceReferenceCapturedAt;
    const validCapturedAt =
      capturedAt instanceof Date && !Number.isNaN(capturedAt.getTime());
    const validProductDefault =
      source === 'PRODUCT_DEFAULT' && snapshot !== null && validCapturedAt;
    const validNotSelected =
      source === 'NOT_SELECTED' &&
      snapshot === null &&
      line.productServiceReferenceSnapshot == null &&
      validCapturedAt;
    const historical =
      source === null &&
      line.productServiceReferenceSnapshot == null &&
      capturedAt == null;
    const invalidSnapshot =
      (line.productServiceReferenceSnapshot !== null &&
        line.productServiceReferenceSnapshot !== undefined &&
        snapshot === null) ||
      (!validProductDefault && !validNotSelected && !historical) ||
      (snapshot !== null && source !== 'PRODUCT_DEFAULT') ||
      (source !== null &&
        source !== 'PRODUCT_DEFAULT' &&
        source !== 'NOT_SELECTED');
    const capture: FiscalProductServiceReferenceCaptureV1 = {
      selectionSource: validProductDefault
        ? 'PRODUCT_DEFAULT'
        : validNotSelected
          ? 'NOT_SELECTED'
          : 'NOT_CAPTURED_HISTORICALLY',
      capturedAt:
        (validProductDefault || validNotSelected) && capturedAt
          ? capturedAt.toISOString()
          : null,
      selection: validProductDefault ? snapshot : null,
    };
    return { capture, invalidSnapshot };
  });

  for (const issue of input.sourceIntegrityIssues) {
    addPending(
      'ISSUANCE_PRECONDITIONS',
      issue.path,
      'TENANT_SCOPED_SOURCE_CHECK',
      issue.code,
    );
  }

  if (
    !input.tenant.legalName.trim() ||
    !input.tenant.taxId.trim() ||
    !input.tenant.verificationDigit.trim() ||
    !input.tenant.address?.trim() ||
    !input.tenant.municipality
  ) {
    addPending(
      'ISSUER_IDENTITY_FIELDS_REVIEW',
      'issuer',
      'CURRENT_TENANT_MASTER',
      'One or more issuer identity fields used by the fiscal snapshot are absent; required fields need explicit review.',
    );
  }

  if (!input.issuerProfile) {
    addPending(
      'ISSUER_PROFILE_NOT_CONFIGURED',
      'issuer.profile',
      'TENANT_ELECTRONIC_INVOICE_PROFILE',
      'No profile exists for the selected electronic-invoice environment.',
    );
  }

  if (issuerDocumentType.status === 'PENDING') {
    addPending(
      'ISSUER_IDENTIFICATION_TYPE_MAPPING',
      'issuer.documentType',
      'TENANT_MASTER_NIT',
      issuerDocumentType.reason === 'OUTSIDE_CATALOG_VALIDITY'
        ? 'The issuer NIT type maps to DIAN code 31, but the preparation date is outside the verified validity interval.'
        : 'The issuer NIT type has no usable DIAN mapping for this preparation date.',
      'DIAN_FE_IDENTIFICATION_TYPE',
    );
  }
  if (issuerMunicipality.status === 'PENDING') {
    addPending(
      'ISSUER_MUNICIPALITY_REFERENCE',
      'issuer.municipalityReference',
      'DANE_DIVIPOLA_MGN_2025',
      input.tenant.municipality
        ? 'The configured issuer location is sourced from DANE DIVIPOLA MGN 2025. A DIAN CityName candidate is not a resolved DANE-to-DIAN mapping, and its table validity is unverified.'
        : 'No configured issuer fiscal location is available for review.',
      'DIAN_FE_MUNICIPALITY',
    );
  }
  if (input.invoice.thirdPartyFiscalLocationSourceSnapshot === null) {
    addPending(
      'BUYER_FISCAL_LOCATION_REQUIRED',
      'buyer.fiscalLocationSnapshot',
      'BILLING_FROZEN_SNAPSHOT',
      'This invoice has no frozen fiscal-location declaration; the current third-party master is shown only as a separate suggestion.',
    );
  } else if (!buyerFiscalLocationSnapshotValid) {
    addPending(
      'BUYER_FISCAL_LOCATION_REQUIRED',
      'buyer.fiscalLocationSnapshot',
      'BILLING_FROZEN_SNAPSHOT',
      'The frozen fiscal-location declaration is incomplete or has no capture timestamp and requires review.',
    );
  } else if (
    !buyerFiscalMunicipality ||
    buyerFiscalLocationReference.status === 'PENDING'
  ) {
    addPending(
      'BUYER_MUNICIPALITY_REFERENCE',
      'buyer.fiscalLocationReference',
      'DANE_DIVIPOLA_MGN_2025',
      'The frozen DANE municipality is preserved, but no effective, versioned DIAN CityName mapping has been established.',
      'DIAN_FE_MUNICIPALITY',
    );
  }
  if (declaredTaxResponsibilities.length === 0) {
    addPending(
      'ISSUER_TAX_RESPONSIBILITY_MAPPING',
      'issuer.profile.declaredTaxResponsibilities',
      'ISSUER_PROFILE_DECLARATION',
      'No tax responsibility declarations are available to review and map.',
      'DIAN_FE_TAX_RESPONSIBILITY',
    );
  }
  for (const [index, responsibility] of declaredTaxResponsibilities.entries()) {
    if (responsibility.resolution.status !== 'PENDING') continue;
    addPending(
      'ISSUER_TAX_RESPONSIBILITY_MAPPING',
      'issuer.profile.declaredTaxResponsibilities[' + index + ']',
      responsibility.selectedReference
        ? 'ADMIN_SELECTED_DIAN_CATALOG_CANDIDATE'
        : 'ISSUER_PROFILE_DECLARATION',
      !responsibility.selectedReference
        ? 'No explicit ADMIN association exists for this literal RUT declaration; the system does not infer a DIAN code by text similarity.'
        : responsibility.resolution.reason === 'CATALOG_VALIDITY_NOT_VERIFIED'
          ? 'The selected DIAN value is present in the official Toolbox snapshot, but this table has no established effective date or version; the mapping remains pending.'
          : responsibility.resolution.reason === 'SOURCE_CANDIDATE_STALE'
            ? 'The selected source snapshot no longer matches the catalog version and evidence applicable to this preparation date; an ADMIN must review and select the current candidate.'
            : 'The explicitly selected DIAN reference is not resolvable for this preparation date.',
      'DIAN_FE_TAX_RESPONSIBILITY',
    );
  }
  if (buyerDocumentType.status === 'PENDING') {
    addPending(
      'BUYER_IDENTIFICATION_TYPE_MAPPING',
      'buyer.commercialSnapshot.thirdParty.documentType',
      'BILLING_FROZEN_SNAPSHOT',
      !input.invoice.thirdPartyDocumentTypeSnapshot
        ? 'The frozen buyer document type is absent; current third-party data is not substituted.'
        : buyerDocumentType.reason === 'OUTSIDE_CATALOG_VALIDITY'
          ? 'The frozen buyer document type is outside the verified DIAN catalog validity interval.'
          : buyerDocumentType.reason === 'INTERNAL_MAPPING_NOT_CURATED'
            ? 'The frozen internal document type has no curated DIAN identification crosswalk.'
            : 'The frozen buyer document type has no usable DIAN mapping for this preparation date.',
      'DIAN_FE_IDENTIFICATION_TYPE',
    );
  }
  if (buyerPersonType.status === 'PENDING') {
    addPending(
      'BUYER_PERSON_TYPE_MAPPING',
      'buyer.commercialSnapshot.thirdParty.personType',
      'BILLING_FROZEN_SNAPSHOT',
      input.invoice.thirdPartyPersonTypeSnapshot
        ? buyerPersonType.reason === 'OUTSIDE_CATALOG_VALIDITY'
          ? 'The frozen buyer person type is outside the verified validity of the DIAN FEV 1.9 catalog.'
          : buyerPersonType.reason === 'CATALOG_VALIDITY_NOT_VERIFIED'
            ? 'The DIAN Toolbox table does not have a verified catalog version or effective date.'
            : 'The frozen internal person type has no curated DIAN mapping.'
        : 'This historical Billing invoice has no frozen buyer person type.',
      'DIAN_FE_PERSON_TYPE',
    );
  }

  for (const [index] of input.invoice.lines.entries()) {
    const unitResolution = unitOfMeasureResolutions[index];
    const productReference = productServiceReferenceCaptures[index];
    if (unitResolution.status !== 'RESOLVED') {
      addPending(
        'UNIT_OF_MEASURE_REFERENCE',
        'lines[' + index + '].unitOfMeasure',
        'BILLING_INVOICE_ITEM',
        `The explicit frozen DIAN unit is not resolved for this preparation (${unitResolution.reason}). Product master values are not substituted.`,
        'DIAN_FE_UNIT_OF_MEASURE',
      );
    }
    addPending(
      'PRODUCT_SERVICE_REFERENCE',
      'lines[' + index + '].productService',
      'BILLING_INVOICE_ITEM',
      productReference.invalidSnapshot
        ? 'The frozen product/service reference snapshot is invalid or inconsistent; the current ProductService master is not substituted.'
        : productReference.capture.selection
          ? `The line freezes ${productReference.capture.selection.references.length} tenant-entered product/service reference(s), but code-catalog membership, catalog version, and effective date are unverified. This selection is not a tax treatment or issuance authorization.`
          : productReference.capture.selectionSource === 'NOT_SELECTED'
            ? 'No DIAN product/service reference was explicitly selected when this Billing line was created; current ProductService data is not substituted.'
            : 'This historical Billing line has no frozen product/service reference; current ProductService data is not substituted.',
      'DIAN_FE_PRODUCT_SERVICE',
    );
    addPending(
      'TAX_CLASSIFICATION',
      'lines[' + index + '].taxTreatment',
      'BILLING_INVOICE_ITEM',
      'A stored tax percentage or zero amount is not a fiscal classification.',
      'DIAN_FE_TAX_CLASSIFICATION',
    );
  }
  if (!input.paymentDeclaration) {
    addPending(
      'PAYMENT_DECLARATION',
      'payment',
      'BILLING_INVOICE',
      'No hay una declaración explícita de las condiciones acordadas en la venta; la fecha comercial y los recaudos no se usan para inferirla.',
    );
  }
  if (paymentFormCatalogResolution?.status !== 'RESOLVED') {
    addPending(
      'PAYMENT_TERMS_MAPPING_NOT_VERIFIED',
      'payment.declaration.paymentForm',
      input.paymentDeclaration?.technicalReferenceVersion ??
        'DIAN_FE_ANNEX_1.9',
      paymentFormCatalogResolution?.status === 'PENDING'
        ? `The declared DIAN payment-form mapping is pending: ${paymentFormCatalogResolution.reason}. The agreed due date remains a separate declared fact; receivables and receipts are not used to infer it.`
        : 'No explicit payment-form declaration exists to map; commercial due dates, receivables, and later receipts are not used to infer one.',
      'DIAN_FE_PAYMENT_FORM',
    );
  }
  if (paymentMeansEvidence.resolution?.status !== 'RESOLVED') {
    addPending(
      'PAYMENT_MEANS_CODE_MAPPING_NOT_VERIFIED',
      'payment.means',
      input.paymentDeclaration?.technicalReferenceVersion ??
        'DIAN_FE_ANNEX_1.9',
      paymentMeansEvidence.reason,
      'DIAN_FE_PAYMENT_MEANS',
    );
  }
  addPending(
    'FISCAL_ISSUE_INSTANT',
    'dates.fiscalIssueInstant',
    'FUTURE_ISSUANCE_TRANSACTION',
    'The commercial issue timestamp and preparation timestamp do not define the future fiscal issue instant.',
  );
  if (timeZoneStatus !== 'VALID' || preparationDate === null) {
    addPending(
      'FISCAL_TIME_ZONE',
      'dates.timeZone',
      'ISSUER_PROFILE_ENVIRONMENT_CONFIGURATION',
      timeZoneStatus === 'INVALID'
        ? 'The fiscal IANA time zone configured for this issuer environment is invalid.'
        : 'No valid fiscal IANA time zone is configured for this issuer environment.',
    );
  }
  addPending(
    'NUMBERING_REVALIDATION',
    'numbering',
    'FUTURE_ISSUANCE_TRANSACTION',
    'The configured range is informational only and must be revalidated and reserved atomically at issuance.',
  );
  addPending(
    'ISSUANCE_PRECONDITIONS',
    'eligibility.pendingConditions',
    'PREFLIGHT_AND_OPERATION',
    'The advisory preflight and operational conditions must be rechecked before any future issuance.',
  );

  for (const [index, line] of input.invoice.lines.entries()) {
    if (
      !parseFiscalDecimal(line.quantity, 3) ||
      !parseFiscalDecimal(line.unitPrice, 2) ||
      !parseFiscalDecimal(line.subtotal, 2) ||
      (line.taxes !== null && !parseFiscalDecimal(line.taxes, 2)) ||
      (line.taxRate !== null && !parseFiscalDecimal(line.taxRate, 2))
    ) {
      addPending(
        'SOURCE_DECIMAL_INVALID',
        'lines[' + index + '].commercialAmounts',
        'BILLING_INVOICE_ITEM',
        'A persisted decimal could not be represented without precision loss.',
      );
    }
  }
  if (
    !parseFiscalDecimal(input.invoice.subtotal, 2) ||
    !parseFiscalDecimal(input.invoice.taxes, 2) ||
    !parseFiscalDecimal(input.invoice.total, 2)
  ) {
    addPending(
      'SOURCE_DECIMAL_INVALID',
      'totals',
      'BILLING_INVOICE',
      'A persisted decimal could not be represented without precision loss.',
    );
  }

  const billingSnapshotHash = computeBillingInvoiceSnapshotHash(
    input.tenantId,
    input.invoice,
  );
  const invoiceForSourceHash = {
    ...input.invoice,
    lines: input.invoice.lines.map((line) => {
      const {
        productServiceReferenceSnapshot,
        productServiceReferenceSelectionSource,
        productServiceReferenceCapturedAt,
        ...commercialLine
      } = line;
      return productServiceReferenceSnapshot == null &&
        productServiceReferenceSelectionSource == null &&
        productServiceReferenceCapturedAt == null
        ? commercialLine
        : {
            ...commercialLine,
            productServiceReferenceSnapshot,
            productServiceReferenceSelectionSource,
            productServiceReferenceCapturedAt,
          };
    }),
  };
  const sourceHash = hashSource({
    contractVersion: ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION,
    tenantId: input.tenantId,
    environment: input.environment,
    preparedAsOfDate: catalogEvaluationDate,
    preparationDate,
    catalogEvaluationDate,
    timeZone,
    timeZoneStatus,
    timeZoneSource,
    invoice: invoiceForSourceHash,
    tenant: input.tenant,
    issuerProfile: input.issuerProfile,
    customerMaster: input.customerMaster,
    thirdPartyMaster: input.thirdPartyMaster,
    paymentDeclaration: input.paymentDeclaration,
    sourceIntegrityIssues: input.sourceIntegrityIssues,
    catalogSource: DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2,
    catalogManifest: FISCAL_CATALOGS_V2.map(
      ({
        id,
        source,
        version,
        validFrom,
        validTo,
        sourceWorkbookPath,
        sourceWorkbookSha256,
        worksheet,
        controlChangeEvidence,
        entries,
      }) => ({
        id,
        source,
        version,
        validFrom,
        validTo: validTo ?? null,
        sourceWorkbookPath: sourceWorkbookPath ?? null,
        sourceWorkbookSha256: sourceWorkbookSha256 ?? null,
        worksheet: worksheet ?? null,
        controlChangeEvidence: controlChangeEvidence ?? null,
        entries,
      }),
    ),
    paymentCatalogEvidence: {
      paymentFormCatalogResolution,
      paymentMeansEvidence,
    },
    catalogReferences: {
      documentType,
      currency,
      issuerDocumentType,
      buyerDocumentType,
      issuerMunicipality,
      buyerFiscalLocationReference,
      declaredTaxResponsibilities,
    },
  });

  const activeRangeCount = input.issuerProfile?.activeNumberingRangeCount ?? 0;
  const buyerDocumentTypeResolution = buyerDocumentType;
  const lineDrafts = input.invoice.lines.map((line, index) => {
    const fiscalUnitCandidate = isFiscalUnitCandidateSnapshot(
      line.fiscalUnitCandidateSnapshot,
    )
      ? line.fiscalUnitCandidateSnapshot
      : null;

    return {
      sourceBillingLineId: line.id,
      productServiceId: line.productServiceId,
      description: line.description,
      unitSnapshots: {
        commercial: {
          value: line.commercialUnitSnapshot,
          source:
            line.commercialUnitSource ?? ('NOT_CAPTURED_HISTORICALLY' as const),
          capturedAt: line.commercialUnitCapturedAt?.toISOString() ?? null,
        },
        fiscal: {
          code: fiscalUnitCandidate?.code ?? null,
          label: fiscalUnitCandidate?.label ?? null,
          source:
            line.fiscalUnitSelectionSource ??
            ('NOT_CAPTURED_HISTORICALLY' as const),
          capturedAt: line.fiscalUnitCapturedAt?.toISOString() ?? null,
        },
      },
      productServiceReference: productServiceReferenceCaptures[index].capture,
      quantity: parseFiscalDecimal(line.quantity, 3),
      unitPrice: parseFiscalDecimal(line.unitPrice, 2),
      commercialAmounts: {
        subtotal: parseFiscalDecimal(line.subtotal, 2),
        taxes: line.taxes === null ? null : parseFiscalDecimal(line.taxes, 2),
        lineTotal: null,
        lineTotalSource: 'NOT_STORED_ON_BILLING_LINE' as const,
        taxRate:
          line.taxRate === null ? null : parseFiscalDecimal(line.taxRate, 2),
        taxRateIsClassification: false as const,
      },
      references: {
        unitOfMeasure: unitOfMeasureResolutions[index],
        productService: pendingResolution(
          'DIAN_FE_PRODUCT_SERVICE',
          preparationDate,
        ),
        taxClassification: pendingResolution(
          'DIAN_FE_TAX_CLASSIFICATION',
          preparationDate,
        ),
      },
    };
  });

  const blockers = [
    ...pendingRequirements.map((requirement) => requirement.code),
    ...input.preflight.commercial.blockers,
    ...input.preflight.accounting.blockers,
    ...input.preflight.fiscal.conflicts,
    ...input.preflight.pendingFiscalConditions,
    ...input.preflight.pendingOperationalConditions,
    ...input.sourceIntegrityIssues.map((issue) => issue.code),
  ];

  return {
    contractVersion: 'electronic-invoice-preparation-draft/v3',
    status: 'INCOMPLETE',
    context: {
      tenantId: input.tenantId,
      billingInvoiceId: input.invoice.id,
      environment: input.environment,
      preparedAt,
      billingSnapshotHash,
      sourceHash,
      consistency: 'ADVISORY_READ_ONLY_RECHECK_REQUIRED_BEFORE_ISSUANCE',
    },
    eligibility: {
      preflightEvaluation: input.preflight.evaluation,
      commercial: input.preflight.commercial,
      accounting: input.preflight.accounting,
      fiscal: input.preflight.fiscal,
      pendingFiscalConditions: input.preflight.pendingFiscalConditions,
      pendingOperationalConditions:
        input.preflight.pendingOperationalConditions,
    },
    source: {
      authority: 'BILLING_FROZEN_SOURCE',
      invoiceNumber: input.invoice.number,
      commercialStatus: input.invoice.status,
      commercialIssuedAt: input.invoice.commercialIssuedAt,
      commercialDueDate: input.invoice.commercialDueDate,
      customerId: input.invoice.customerId,
      thirdPartyId: input.invoice.thirdPartyId,
    },
    issuer: {
      source: 'TENANT_TAX_IDENTITY',
      locationSource: input.tenant.municipality
        ? 'TENANT_ELECTRONIC_INVOICE_ISSUER_LOCATION'
        : 'NOT_CONFIGURED',
      municipalityCatalog: input.tenant.municipality
        ? {
            id: input.tenant.municipality.catalogId,
            version: input.tenant.municipality.catalogVersion,
          }
        : null,
      municipalityReference: issuerMunicipality,
      legalName: input.tenant.legalName,
      taxId: input.tenant.taxId,
      verificationDigit: input.tenant.verificationDigit,
      address: input.tenant.address,
      city: input.tenant.city,
      department: input.tenant.department,
      municipality: input.tenant.municipality,
      documentType: {
        sourceValue: 'NIT',
        resolution: issuerDocumentType,
      },
      profile: input.issuerProfile
        ? {
            status: 'DECLARED_NOT_VERIFIED',
            id: input.issuerProfile.id,
            environment: input.issuerProfile.environment,
            declaredTaxResponsibilities,
            taxResponsibilityEvidence:
              'ADMIN_DECLARATION_NOT_OFFICIAL_RUT_VERIFICATION' as const,
            activeNumberingRangeCount: activeRangeCount,
          }
        : { status: 'NOT_CONFIGURED' },
    },
    buyer: {
      authority: 'BILLING_FROZEN_SNAPSHOTS',
      commercialSnapshot: {
        customer: {
          legalName: input.invoice.customerLegalNameSnapshot,
          taxId: input.invoice.customerTaxIdSnapshot,
        },
        thirdParty: {
          legalName: input.invoice.thirdPartyLegalNameSnapshot,
          documentType: input.invoice.thirdPartyDocumentTypeSnapshot,
          personType: input.invoice.thirdPartyPersonTypeSnapshot,
          documentNumber: input.invoice.thirdPartyDocumentNumberSnapshot,
          verificationDigit: input.invoice.thirdPartyVerificationDigitSnapshot,
        },
      },
      fiscalLocationSnapshot: {
        source:
          buyerFiscalLocationState === 'CAPTURED'
            ? 'BILLING_FROZEN_SNAPSHOT'
            : buyerFiscalLocationState === 'INCONSISTENT'
              ? 'INCONSISTENT_SNAPSHOT'
              : 'NOT_CAPTURED_HISTORICALLY',
        address: input.invoice.thirdPartyFiscalAddressSnapshot,
        municipality: buyerFiscalMunicipality,
        catalogId: input.invoice.thirdPartyFiscalMunicipalityCatalogIdSnapshot,
        catalogVersion:
          input.invoice.thirdPartyFiscalMunicipalityCatalogVersionSnapshot,
        capturedAt: input.invoice.thirdPartyFiscalLocationCapturedAtSnapshot,
      },
      fiscalLocationReference: buyerFiscalLocationReference,
      currentMasterSuggestions: {
        customer: input.customerMaster,
        thirdParty: input.thirdPartyMaster,
        mustNotReplaceCommercialSnapshot: true,
      },
      documentType: {
        sourceValue: input.invoice.thirdPartyDocumentTypeSnapshot,
        resolution: buyerDocumentTypeResolution,
      },
      personType: {
        sourceValue: input.invoice.thirdPartyPersonTypeSnapshot,
        resolution: buyerPersonType,
      },
    },
    lines: lineDrafts,
    totals: {
      subtotal: parseFiscalDecimal(input.invoice.subtotal, 2),
      taxes: parseFiscalDecimal(input.invoice.taxes, 2),
      total: parseFiscalDecimal(input.invoice.total, 2),
      currency,
      currencyScale: 2,
      amountsSource: 'BILLING_INVOICE_FROZEN_TOTALS',
    },
    payment: {
      status: input.paymentDeclaration ? 'TERMS_DECLARED' : 'UNDECLARED',
      declaration: input.paymentDeclaration
        ? {
            id: input.paymentDeclaration.id,
            revision: input.paymentDeclaration.revision,
            paymentForm: input.paymentDeclaration.paymentForm,
            paymentDueDate:
              input.paymentDeclaration.paymentDueDate
                ?.toISOString()
                .slice(0, 10) ?? null,
            source: input.paymentDeclaration.source,
            captureStage: input.paymentDeclaration.captureStage,
            legalReference: input.paymentDeclaration.legalReference,
            technicalReferenceVersion:
              input.paymentDeclaration.technicalReferenceVersion,
            attestedTermsAtSale: input.paymentDeclaration.attestedTerms,
            actorType: input.paymentDeclaration.actorType,
            declaredAt: input.paymentDeclaration.createdAt.toISOString(),
            capturedAt: input.paymentDeclaration.createdAt.toISOString(),
          }
        : null,
      formCatalogResolution: paymentFormCatalogResolution,
      means: {
        status:
          paymentMeansEvidence.resolution?.status === 'RESOLVED'
            ? 'RESOLVED'
            : 'UNRESOLVED',
        declaration:
          input.paymentDeclaration?.paymentMeans === null ||
          input.paymentDeclaration?.paymentMeans === undefined
            ? null
            : {
                value: input.paymentDeclaration.paymentMeans,
                otherDescription:
                  input.paymentDeclaration.otherPaymentMeansDescription,
                source: input.paymentDeclaration.source,
                captureStage: input.paymentDeclaration.captureStage,
                legalReference: input.paymentDeclaration.legalReference,
                actorType: input.paymentDeclaration.actorType,
                declaredAt: input.paymentDeclaration.createdAt.toISOString(),
                capturedAt: input.paymentDeclaration.createdAt.toISOString(),
              },
        catalogId: 'DIAN_FE_PAYMENT_MEANS',
        catalogVersion:
          DIAN_FE_TOOLBOX_TABLES_V1_9_2026_2.paymentMeans.catalogVersion,
        catalogResolution: paymentMeansEvidence.resolution,
        sourceReleaseLabel: DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2.packageLabel,
        reason: paymentMeansEvidence.reason,
      },
      customerReceiptsConsulted: false,
      commercialDueDateIsNotFiscalPaymentTerms: true,
    },
    dates: {
      commercialIssuedAt: input.invoice.commercialIssuedAt,
      commercialDueDate: input.invoice.commercialDueDate,
      preparedAt,
      preparationDate,
      catalogEvaluationDate,
      fiscalIssueInstant: null,
      timeZone,
      timeZoneStatus,
      timeZoneSource,
    },
    references: { documentType, currency },
    numbering: {
      status: 'NOT_ALLOCATED',
      configuredActiveRangeCount: activeRangeCount,
      number: null,
      consecutiveReserved: false,
    },
    sourceIntegrity: {
      status: input.sourceIntegrityIssues.length
        ? 'REQUIRES_REVIEW'
        : 'CONSISTENT',
      issues: input.sourceIntegrityIssues,
    },
    pendingRequirements,
    candidateSnapshotV2: {
      status: 'NOT_BUILDABLE',
      snapshot: null,
      blockers: [...new Set(blockers)].sort(),
    },
    finalIssuanceAuthorization: 'NOT_AUTHORIZED',
    sideEffects: {
      databaseWrites: false,
      ledgerEntriesCreated: false,
      numberingConsumed: false,
      transmissionsCreated: false,
      providerCalls: false,
    },
  };
}

function resolvePaymentMeansCandidateEvidence(
  declaration: PreparationPaymentDeclarationSource | null,
  asOfDate: string | null,
): {
  readonly resolution: FiscalCatalogResolution | null;
  readonly reason: string;
} {
  const catalogId = 'DIAN_FE_PAYMENT_MEANS';

  if (!declaration) {
    return { resolution: null, reason: 'NO_PAYMENT_DECLARATION' };
  }

  if (!declaration.paymentMeans) {
    return {
      resolution: null,
      reason:
        declaration.paymentForm === 'CREDITO'
          ? 'La Resolución 227 limita el requisito de declarar el medio a contado, pero FAN03 del Anexo exige PaymentMeansCode; esa diferencia no está reconciliada y no se inventa un código.'
          : 'No se declaró un medio para la forma contado.',
    };
  }

  const mappedCode: Partial<Record<FiscalPaymentMeansDeclaration, string>> = {
    CASH: '10',
    CREDIT_CARD: '48',
    DEBIT_CARD: '49',
  };
  const code = mappedCode[declaration.paymentMeans];
  if (code) {
    const resolution = resolveFiscalCatalogReference(catalogId, code, asOfDate);
    return {
      resolution,
      reason:
        resolution.status === 'RESOLVED'
          ? `La declaración comercial ${declaration.paymentMeans} tiene equivalencia literal DIAN ${code} (${resolution.reference.label}) para la fecha de preparación ${asOfDate}. Esta resolución es solo de preparación y no habilita emisión.`
          : `La equivalencia DIAN de ${declaration.paymentMeans} no aplica a la fecha de preparación ${asOfDate}: ${resolution.reason}.`,
    };
  }

  const ambiguous = declaration.paymentMeans === 'ELECTRONIC_TRANSFER';
  const candidateCodes = ambiguous
    ? new Set(['47', '45', '46', '30', '31'])
    : new Set(['ZZZ']);
  const candidates = findFiscalCatalogCandidates(
    catalogId,
    (entry) => candidateCodes.has(entry.code),
    { includeCatalogsWithVerifiedValidity: true },
  );
  const resolution: FiscalCatalogResolution = {
    status: 'PENDING',
    catalogId,
    source: 'DIAN_FE_TOOLBOX',
    catalogVersion:
      DIAN_FE_TOOLBOX_TABLES_V1_9_2026_2.paymentMeans.catalogVersion,
    reason: ambiguous
      ? 'SOURCE_CODE_AMBIGUOUS'
      : 'INTERNAL_MAPPING_NOT_CURATED',
    ...(candidates.length > 0 ? { candidates } : {}),
  };
  return {
    resolution,
    reason: ambiguous
      ? 'La declaración ELECTRONIC_TRANSFER es más amplia que la tabla DIAN: hay varios valores distintos de transferencia (incluidos 47, 45, 46, 30 y 31). No se elige código por semejanza ni por recaudos posteriores.'
      : 'La declaración OTHER no determina un código DIAN. La fila ZZZ “Otro*” conserva un asterisco sin aclaración suficiente; se mantiene pendiente.',
  };
}

function pendingResolution(
  catalogId: FiscalCatalogId,
  asOfDate: string | null,
): FiscalCatalogResolution {
  const catalog = FISCAL_CATALOGS_V2.find(
    (candidate) => candidate.id === catalogId,
  );
  if (catalog && catalog.entries.length > 0) {
    return {
      status: 'PENDING',
      catalogId,
      source: catalog.source,
      catalogVersion: catalog.version,
      reason: 'SOURCE_VALUE_MISSING',
    };
  }
  const descriptor = resolveFiscalCatalogReference(catalogId, '', asOfDate);
  return descriptor.status === 'PENDING'
    ? descriptor
    : {
        status: 'PENDING',
        catalogId,
        source: descriptor.reference.source,
        catalogVersion: descriptor.reference.catalogVersion,
        reason: 'ENTRY_NOT_CURATED',
      };
}

function resolveDianMunicipalityReference(
  municipalityName: string | null,
  departmentDaneCode: string | null,
  departmentName: string | null,
  asOfDate: string | null,
): FiscalCatalogResolution {
  const catalogId = 'DIAN_FE_MUNICIPALITY';
  const catalog = FISCAL_CATALOGS_V2.find((entry) => entry.id === catalogId);
  const source = catalog?.source ?? 'DIAN_FE_TOOLBOX';
  const catalogVersion = catalog?.version ?? null;
  const normalizedName = municipalityName
    ? normalizeCatalogLabel(municipalityName)
    : null;
  const labelCandidates = normalizedName
    ? findFiscalCatalogCandidates(
        catalogId,
        (entry) => normalizeCatalogLabel(entry.label) === normalizedName,
      )
    : [];
  const departmentPair =
    departmentDaneCode && departmentName
      ? `department ${departmentDaneCode} (${departmentName})`.toLocaleLowerCase(
          'en-US',
        )
      : null;
  const candidates = departmentPair
    ? labelCandidates.filter((candidate) =>
        candidate.note?.toLocaleLowerCase('en-US').includes(departmentPair),
      )
    : [];

  let reason:
    | 'ENTRY_NOT_CURATED'
    | 'SOURCE_CODE_AMBIGUOUS'
    | 'CATALOG_VALIDITY_NOT_VERIFIED'
    | 'EVALUATION_DATE_UNAVAILABLE';
  if (!asOfDate) {
    reason = 'EVALUATION_DATE_UNAVAILABLE';
  } else if (!municipalityName) {
    reason = 'ENTRY_NOT_CURATED';
  } else if (labelCandidates.length === 0) {
    reason = 'ENTRY_NOT_CURATED';
  } else if (candidates.length !== 1) {
    reason = 'SOURCE_CODE_AMBIGUOUS';
  } else {
    reason = 'CATALOG_VALIDITY_NOT_VERIFIED';
  }

  return {
    status: 'PENDING',
    catalogId,
    source,
    catalogVersion,
    reason,
    ...(candidates.length === 1 ? { candidate: candidates[0] } : {}),
    ...(candidates.length > 1 ? { candidates } : {}),
  };
}

function normalizeCatalogLabel(value: string): string {
  return value.normalize('NFKC').trim().toLocaleUpperCase('es-CO');
}

function resolveFiscalUnitCandidateSnapshot(
  candidate: FiscalCatalogCandidateV2 | null,
  persistedSnapshot: unknown,
  asOfDate: string | null,
): FiscalCatalogResolution {
  if (!candidate) {
    if (persistedSnapshot === null) {
      return pendingResolution('DIAN_FE_UNIT_OF_MEASURE', asOfDate);
    }
    const snapshotCode =
      typeof persistedSnapshot === 'object' &&
      persistedSnapshot !== null &&
      !Array.isArray(persistedSnapshot) &&
      typeof (persistedSnapshot as Record<string, unknown>).code === 'string'
        ? (persistedSnapshot as Record<string, string>).code
        : null;
    if (snapshotCode) {
      const sourceResolution = resolveFiscalCatalogReference(
        'DIAN_FE_UNIT_OF_MEASURE',
        snapshotCode,
        asOfDate,
      );
      if (
        sourceResolution.status === 'PENDING' &&
        sourceResolution.reason === 'SOURCE_CODE_AMBIGUOUS'
      ) {
        return sourceResolution;
      }
    }
    return {
      status: 'PENDING',
      catalogId: 'DIAN_FE_UNIT_OF_MEASURE',
      source: 'DIAN_FE_TOOLBOX',
      catalogVersion: null,
      reason: 'SOURCE_VALUE_MISSING',
    };
  }

  const resolution = resolveFiscalCatalogReference(
    'DIAN_FE_UNIT_OF_MEASURE',
    candidate.code,
    asOfDate,
  );
  if (
    resolution.status === 'PENDING' &&
    resolution.reason === 'EVALUATION_DATE_UNAVAILABLE'
  ) {
    return { ...resolution, candidate };
  }
  if (
    resolution.status === 'RESOLVED' &&
    !resolvedUnitReferenceMatchesCandidate(resolution, candidate)
  ) {
    return {
      status: 'PENDING',
      catalogId: 'DIAN_FE_UNIT_OF_MEASURE',
      source: candidate.source,
      catalogVersion: resolution.reference.catalogVersion,
      reason: 'SOURCE_VALUE_MISSING',
    };
  }
  return resolution;
}

function resolvedUnitReferenceMatchesCandidate(
  resolution: Extract<FiscalCatalogResolution, { status: 'RESOLVED' }>,
  candidate: FiscalCatalogCandidateV2,
): boolean {
  const evidence = resolution.reference.sourceEvidence;
  return (
    resolution.reference.source === candidate.source &&
    resolution.reference.catalogId === candidate.catalogId &&
    resolution.reference.code === candidate.code &&
    resolution.reference.label === candidate.label &&
    evidence?.provenance === candidate.provenance &&
    evidence.archiveSha256 === candidate.sourceArchiveSha256 &&
    evidence.sourceReleaseLabel === candidate.sourceReleaseLabel &&
    evidence.sourceWorkbookPath === candidate.sourceWorkbookPath &&
    evidence.sourceWorkbookSha256 === candidate.sourceWorkbookSha256 &&
    evidence.worksheet === candidate.worksheet &&
    evidence.sourceCell === candidate.sourceCell
  );
}

function resolveInternalIdentificationTypeCandidate(
  internalType: string | null,
  asOfDate: string | null,
): FiscalCatalogResolution {
  if (!internalType) {
    return pendingResolution('DIAN_FE_IDENTIFICATION_TYPE', asOfDate);
  }

  const candidateCode = INTERNAL_TO_DIAN_IDENTIFICATION_CODE[internalType];
  if (!candidateCode) {
    return {
      status: 'PENDING',
      catalogId: 'DIAN_FE_IDENTIFICATION_TYPE',
      source: 'INTERNAL_DOCUMENT_TYPE',
      catalogVersion: null,
      reason: 'INTERNAL_MAPPING_NOT_CURATED',
    };
  }

  return resolveFiscalCatalogReference(
    'DIAN_FE_IDENTIFICATION_TYPE',
    candidateCode,
    asOfDate,
  );
}

function resolveInternalPersonTypeCandidate(
  internalType: string | null,
  asOfDate: string | null,
): FiscalCatalogResolution {
  if (!internalType) {
    return pendingResolution('DIAN_FE_PERSON_TYPE', asOfDate);
  }

  const candidateCode = INTERNAL_TO_DIAN_PERSON_TYPE_CANDIDATE[internalType];
  if (!candidateCode) {
    return {
      status: 'PENDING',
      catalogId: 'DIAN_FE_PERSON_TYPE',
      source: 'INTERNAL_PERSON_TYPE',
      catalogVersion: null,
      reason: 'INTERNAL_MAPPING_NOT_CURATED',
    };
  }

  return resolveFiscalCatalogReference(
    'DIAN_FE_PERSON_TYPE',
    candidateCode,
    asOfDate,
  );
}

function parseFiscalDecimal(
  value: string,
  expectedScale: number,
): FiscalDecimalV2 | null {
  const match = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/.exec(value);
  if (!match) return null;
  const fraction = match[3] ?? '';
  if (fraction.length !== expectedScale) return null;
  const coefficient = BigInt(match[1] + match[2] + fraction).toString();
  return { coefficient, scale: expectedScale };
}

function hashSource(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(value), 'utf8')
    .digest('hex');
}
