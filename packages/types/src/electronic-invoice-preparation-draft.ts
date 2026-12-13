/** Shared read-only API/Web contract. This is not a provider DTO or an issuance authorization. */
import type {
  FiscalPaymentCaptureStageV1,
  FiscalPaymentDeclarationSourceV1,
  FiscalPaymentMeansDeclaration,
} from './electronic-invoice-payment-terms';

export type FiscalCatalogIdV2 =
  | 'DIAN_FE_DOCUMENT_TYPE'
  | 'DIAN_FE_CURRENCY'
  | 'DIAN_FE_COUNTRY'
  | 'DIAN_FE_DEPARTMENT'
  | 'DIAN_FE_IDENTIFICATION_TYPE'
  | 'DIAN_FE_PERSON_TYPE'
  | 'DIAN_FE_MUNICIPALITY'
  | 'DIAN_FE_UNIT_OF_MEASURE'
  | 'DIAN_FE_PRODUCT_SCHEME'
  | 'DIAN_FE_PRODUCT_SERVICE'
  | 'DIAN_FE_TAX_RESPONSIBILITY'
  | 'DIAN_FE_PAYMENT_FORM'
  | 'DIAN_FE_PAYMENT_MEANS'
  | 'DIAN_FE_TAX_TYPE'
  | 'DIAN_FE_TAX_CLASSIFICATION';

/** Exact decimal stored as an integer coefficient and an explicit scale; never a JS number. */
export interface FiscalDecimalV2 {
  readonly coefficient: string;
  readonly scale: number;
}

export interface FiscalCatalogReferenceV2 {
  readonly source: string;
  readonly catalogId: string;
  readonly catalogVersion: string;
  readonly code: string;
  readonly label: string;
  readonly validFrom: string;
  readonly validTo?: string;
  readonly sourceEvidence?: {
    readonly provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED';
    readonly verifiedAt: string;
    readonly officialReferenceUrl: string;
    readonly directDownloadUrl: string;
    readonly sourceReleaseLabel: string;
    readonly archiveSha256: string;
    readonly sourceWorkbookPath: string;
    readonly sourceWorkbookSha256: string;
    readonly worksheet: string;
    readonly sourceCell: string;
    readonly authorityReference: string;
  };
}

/** A source-backed value offered for review, not by itself an internal mapping decision. */
interface FiscalCatalogCandidateBaseV2 {
  readonly provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED';
  readonly catalogId: FiscalCatalogIdV2;
  readonly source: 'DIAN_FE_TOOLBOX';
  readonly sourceReleaseLabel: string;
  readonly sourceArchiveSha256: string;
  readonly archiveSignature?: 'NOT_PUBLISHED_OR_VERIFIED';
  readonly officialReferenceUrl?: string;
  readonly directDownloadUrl?: string;
  readonly sourceWorkbookPath: string;
  readonly sourceWorkbookSha256: string;
  readonly worksheet: string;
  readonly sourceCell: string;
  readonly sourceFields?: readonly {
    readonly name: string;
    readonly sourceCell: string;
    readonly value: string | null;
  }[];
  readonly verifiedAt: string;
  readonly code: string;
  readonly label: string;
  readonly sourceCode?: string;
  readonly note?: string;
  readonly authorityReference?: string;
}

/**
 * A source-backed catalog row for which the individual table's version and
 * effective date are not established. It cannot resolve an issued snapshot.
 */
export type FiscalCatalogCandidateV2 =
  | (FiscalCatalogCandidateBaseV2 & {
      readonly status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN';
      readonly catalogVersion: null;
      readonly validFrom: null;
    })
  /** A dated source row offered only because the internal declaration is ambiguous. */
  | (FiscalCatalogCandidateBaseV2 & {
      readonly status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_WITH_CATALOG_VALIDITY';
      readonly catalogVersion: string;
      readonly validFrom: string;
    });

export type ProductServiceReferenceSchemeIdV1 = '001' | '010' | '020' | '999';

/** Input for an explicit tenant catalog selection; source/version facts are server-derived. */
export interface FiscalProductServiceReferenceInputV1 {
  readonly schemeId: ProductServiceReferenceSchemeIdV1;
  readonly code: string;
  /** Required only for scheme 999, which uses the taxpayer's own scheme name. */
  readonly schemeName?: string | null;
}

/**
 * Explicit product code selection. The scheme candidate is DIAN-source-backed,
 * while the tenant-entered product code has no verified catalog/version/date.
 */
export interface FiscalProductServiceReferenceEntryV1 {
  readonly schemeId: ProductServiceReferenceSchemeIdV1;
  readonly schemeName: string;
  readonly schemeAgencyId: string | null;
  readonly schemeCandidate: FiscalCatalogCandidateV2;
  readonly schemeVersion: null;
  readonly schemeValidFrom: null;
  readonly code: string;
  readonly codeSource: 'TENANT_ASSERTED';
  readonly codeCatalogVersion: null;
  readonly codeValidFrom: null;
  readonly codeValidation:
    | 'UNSPSC_SHAPE_ONLY'
    | 'GTIN_CHECK_DIGIT_VALIDATED'
    | 'TARIFF_POSITION_SHAPE_ONLY'
    | 'TAXPAYER_ASSERTED';
}

export interface FiscalProductServiceReferenceSnapshotV1 {
  readonly contractVersion: 'fiscal-product-service-reference-snapshot/v1';
  readonly references: readonly FiscalProductServiceReferenceEntryV1[];
}

export interface FiscalProductServiceReferenceCaptureV1 {
  readonly selectionSource: 'PRODUCT_DEFAULT' | 'NOT_SELECTED' | 'NOT_CAPTURED_HISTORICALLY';
  readonly capturedAt: string | null;
  readonly selection: FiscalProductServiceReferenceSnapshotV1 | null;
}

export type FiscalCatalogResolutionV2 =
  | {
      readonly status: 'RESOLVED';
      readonly applicability: 'PREPARATION_DATE_ONLY';
      readonly reference: FiscalCatalogReferenceV2;
    }
  | {
      readonly status: 'PENDING';
      readonly catalogId: FiscalCatalogIdV2;
      readonly source: string;
      readonly catalogVersion: string | null;
      readonly reason:
        | 'ENTRY_NOT_CURATED'
        | 'CODE_NOT_FOUND'
        | 'INVALID_AS_OF_DATE'
        | 'EVALUATION_DATE_UNAVAILABLE'
        | 'OUTSIDE_CATALOG_VALIDITY'
        | 'SOURCE_VALUE_MISSING'
        | 'INTERNAL_MAPPING_NOT_CURATED'
        | 'CATALOG_VALIDITY_NOT_VERIFIED'
        | 'SOURCE_CODE_AMBIGUOUS'
        | 'SOURCE_CANDIDATE_STALE';
      readonly candidate?: FiscalCatalogCandidateV2;
      readonly candidates?: readonly FiscalCatalogCandidateV2[];
    };

/**
 * Explicit ADMIN association between a literal issuer RUT declaration and a
 * source-backed DIAN TaxLevelCode candidate. This records the selection and
 * provenance; it does not verify the RUT declaration or the candidate's legal
 * effective date.
 */
export interface IssuerTaxResponsibilityReferenceV1 {
  readonly declarationValue: string;
  readonly selectionSource: 'ADMIN_EXPLICIT_CANDIDATE_SELECTION';
  readonly selectedAt: string;
  readonly candidate: FiscalCatalogCandidateV2;
}

export type PreparationPendingCodeV2 =
  | 'ISSUER_IDENTITY_FIELDS_REVIEW'
  | 'ISSUER_PROFILE_NOT_CONFIGURED'
  | 'ISSUER_IDENTIFICATION_TYPE_MAPPING'
  | 'ISSUER_MUNICIPALITY_REFERENCE'
  | 'BUYER_FISCAL_LOCATION_REQUIRED'
  | 'BUYER_MUNICIPALITY_REFERENCE'
  | 'ISSUER_TAX_RESPONSIBILITY_MAPPING'
  | 'BUYER_IDENTIFICATION_TYPE_MAPPING'
  | 'BUYER_PERSON_TYPE_MAPPING'
  | 'UNIT_OF_MEASURE_REFERENCE'
  | 'PRODUCT_SERVICE_REFERENCE'
  | 'TAX_CLASSIFICATION'
  | 'PAYMENT_DECLARATION'
  | 'PAYMENT_TERMS_MAPPING_NOT_VERIFIED'
  | 'PAYMENT_MEANS_CODE_MAPPING_NOT_VERIFIED'
  | 'FISCAL_ISSUE_INSTANT'
  | 'FISCAL_TIME_ZONE'
  | 'NUMBERING_REVALIDATION'
  | 'ISSUANCE_PRECONDITIONS'
  | 'SOURCE_DECIMAL_INVALID';

export interface PreparationPendingRequirementV2 {
  readonly code: PreparationPendingCodeV2;
  readonly path: string;
  readonly catalogId?: FiscalCatalogIdV2;
  readonly source: string;
  readonly reason: string;
}

export type PreparationSourceIntegrityCodeV2 =
  | 'CUSTOMER_MASTER_NOT_FOUND_IN_TENANT'
  | 'THIRD_PARTY_MASTER_NOT_FOUND_IN_TENANT'
  | 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT'
  | 'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT'
  | 'BUYER_FISCAL_LOCATION_SNAPSHOT_INVALID'
  | 'BILLING_STATUS_CHANGED_DURING_PREPARATION';

export interface PreparationSourceIntegrityIssueV2 {
  readonly code: PreparationSourceIntegrityCodeV2;
  readonly path: string;
}

export interface PreparationCustomerMasterSuggestionV2 {
  readonly id: string;
  readonly legalName: string;
  readonly taxId: string;
  readonly address: string | null;
  readonly status: string;
}

export interface PreparationThirdPartyMasterSuggestionV2 {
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
  /** Explicit mutable fiscal declaration; never a replacement for an invoice snapshot. */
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

export interface PreparationFiscalLocationSnapshotV3 {
  readonly source:
    | 'BILLING_FROZEN_SNAPSHOT'
    | 'NOT_CAPTURED_HISTORICALLY'
    | 'INCONSISTENT_SNAPSHOT';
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
}

export interface ElectronicInvoicePreparationDraftV3 {
  readonly contractVersion: 'electronic-invoice-preparation-draft/v3';
  readonly status: 'INCOMPLETE';
  readonly context: {
    readonly tenantId: string;
    readonly billingInvoiceId: string;
    readonly environment: 'HABILITACION' | 'PRODUCCION';
    readonly preparedAt: string;
    /** Stable hash of the tenant-scoped, frozen Billing invoice and line snapshot. */
    readonly billingSnapshotHash: string;
    /** Contextual preparation hash, including environment, date, issuer profile, and catalog evidence. */
    readonly sourceHash: string;
    readonly consistency: 'ADVISORY_READ_ONLY_RECHECK_REQUIRED_BEFORE_ISSUANCE';
  };
  readonly eligibility: {
    readonly preflightEvaluation: 'LOCAL_CHECKS_PASSED' | 'BLOCKED';
    readonly commercial: {
      readonly status: 'ELIGIBLE' | 'BLOCKED';
      readonly blockers: readonly string[];
    };
    readonly accounting: {
      readonly status: 'COHERENT' | 'BLOCKED';
      readonly blockers: readonly string[];
    };
    readonly fiscal: {
      readonly status: 'NO_CONFLICTS' | 'REQUIRES_REVIEW';
      readonly conflicts: readonly string[];
    };
    readonly pendingFiscalConditions: readonly string[];
    readonly pendingOperationalConditions: readonly string[];
  };
  readonly source: {
    readonly authority: 'BILLING_FROZEN_SOURCE';
    readonly invoiceNumber: string;
    readonly commercialStatus: 'DRAFT' | 'ISSUED' | 'CANCELLED';
    readonly commercialIssuedAt: string;
    readonly commercialDueDate: string | null;
    readonly customerId: string;
    readonly thirdPartyId: string | null;
  };
  readonly issuer: {
    readonly source: 'TENANT_TAX_IDENTITY';
    readonly locationSource: 'TENANT_ELECTRONIC_INVOICE_ISSUER_LOCATION' | 'NOT_CONFIGURED';
    readonly municipalityCatalog: {
      readonly id: string;
      readonly version: string;
    } | null;
    readonly municipalityReference: FiscalCatalogResolutionV2;
    readonly legalName: string;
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
    } | null;
    readonly documentType: {
      readonly sourceValue: 'NIT';
      readonly resolution: FiscalCatalogResolutionV2;
    };
    readonly profile:
      | {
          readonly status: 'DECLARED_NOT_VERIFIED';
          readonly id: string;
          readonly environment: 'HABILITACION' | 'PRODUCCION';
          readonly declaredTaxResponsibilities: readonly {
            readonly sourceValue: string;
            readonly resolution: FiscalCatalogResolutionV2;
            readonly selectedReference?: IssuerTaxResponsibilityReferenceV1 | null;
          }[];
          readonly taxResponsibilityEvidence?: 'ADMIN_DECLARATION_NOT_OFFICIAL_RUT_VERIFICATION';
          readonly activeNumberingRangeCount: number;
        }
      | { readonly status: 'NOT_CONFIGURED' };
  };
  readonly buyer: {
    readonly authority: 'BILLING_FROZEN_SNAPSHOTS';
    readonly commercialSnapshot: {
      readonly customer: {
        readonly legalName: string | null;
        readonly taxId: string | null;
      };
      readonly thirdParty: {
        readonly legalName: string | null;
        readonly documentType: string | null;
        readonly personType: string | null;
        readonly documentNumber: string | null;
        readonly verificationDigit: string | null;
      };
    };
    /** Frozen only at future Billing issuance; historical invoices remain explicitly unknown. */
    readonly fiscalLocationSnapshot: PreparationFiscalLocationSnapshotV3;
    readonly fiscalLocationReference: FiscalCatalogResolutionV2;
    readonly currentMasterSuggestions: {
      readonly customer: PreparationCustomerMasterSuggestionV2 | null;
      readonly thirdParty: PreparationThirdPartyMasterSuggestionV2 | null;
      readonly mustNotReplaceCommercialSnapshot: true;
    };
    readonly documentType: {
      readonly sourceValue: string | null;
      readonly resolution: FiscalCatalogResolutionV2;
    };
    readonly personType: {
      readonly sourceValue: string | null;
      readonly resolution: FiscalCatalogResolutionV2;
    };
  };
  readonly lines: readonly {
    readonly sourceBillingLineId: string;
    readonly productServiceId: string | null;
    readonly description: string;
    readonly unitSnapshots: {
      readonly commercial: {
        readonly value: string | null;
        readonly source:
          | 'PRODUCT_DEFAULT'
          | 'INVOICE_LINE_OVERRIDE'
          | 'NOT_SELECTED'
          | 'NOT_CAPTURED_HISTORICALLY';
        readonly capturedAt: string | null;
      };
      readonly fiscal: {
        readonly code: string | null;
        readonly label: string | null;
        readonly source:
          | 'PRODUCT_DEFAULT'
          | 'INVOICE_LINE_OVERRIDE'
          | 'NOT_SELECTED'
          | 'NOT_CAPTURED_HISTORICALLY';
        readonly capturedAt: string | null;
      };
    };
    /** Candidate only; never implies a valid catalog mapping or tax treatment. */
    readonly productServiceReference?: FiscalProductServiceReferenceCaptureV1;
    readonly quantity: FiscalDecimalV2 | null;
    readonly unitPrice: FiscalDecimalV2 | null;
    readonly commercialAmounts: {
      readonly subtotal: FiscalDecimalV2 | null;
      readonly taxes: FiscalDecimalV2 | null;
      readonly lineTotal: null;
      readonly lineTotalSource: 'NOT_STORED_ON_BILLING_LINE';
      readonly taxRate: FiscalDecimalV2 | null;
      readonly taxRateIsClassification: false;
    };
    readonly references: {
      readonly unitOfMeasure: FiscalCatalogResolutionV2;
      readonly productService: FiscalCatalogResolutionV2;
      readonly taxClassification: FiscalCatalogResolutionV2;
    };
  }[];
  readonly totals: {
    readonly subtotal: FiscalDecimalV2 | null;
    readonly taxes: FiscalDecimalV2 | null;
    readonly total: FiscalDecimalV2 | null;
    readonly currency: FiscalCatalogResolutionV2;
    readonly currencyScale: 2;
    readonly amountsSource: 'BILLING_INVOICE_FROZEN_TOTALS';
  };
  readonly payment: {
    readonly status: 'UNDECLARED' | 'TERMS_DECLARED';
    readonly declaration: {
      readonly id: string;
      readonly revision: number;
      readonly paymentForm: 'CONTADO' | 'CREDITO';
      readonly paymentDueDate: string | null;
      readonly source: FiscalPaymentDeclarationSourceV1;
      readonly captureStage: FiscalPaymentCaptureStageV1;
      readonly legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1';
      readonly technicalReferenceVersion: 'FEV_1.9';
      readonly attestedTermsAtSale: true;
      readonly actorType: 'HUMAN';
      readonly declaredAt: string;
      readonly capturedAt: string;
    } | null;
    /** Resolved or pending evidence for preparation only; never authorizes issuance. */
    readonly formCatalogResolution?: FiscalCatalogResolutionV2 | null;
    readonly means: {
      readonly status: 'RESOLVED' | 'UNRESOLVED';
      readonly declaration: {
        readonly value: FiscalPaymentMeansDeclaration;
        readonly otherDescription: string | null;
        readonly source: FiscalPaymentDeclarationSourceV1;
        readonly captureStage: FiscalPaymentCaptureStageV1;
        readonly legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1';
        readonly actorType: 'HUMAN';
        readonly declaredAt: string;
        readonly capturedAt: string;
      } | null;
      readonly catalogId: 'DIAN_FE_PAYMENT_MEANS';
      readonly catalogVersion: string | null;
      /** Fiscal representation of the declaration, separate from its commercial source. */
      readonly catalogResolution: FiscalCatalogResolutionV2 | null;
      readonly reason: string;
      readonly sourceReleaseLabel?: string;
      readonly candidates?: readonly FiscalCatalogCandidateV2[];
    };
    readonly customerReceiptsConsulted: false;
    readonly commercialDueDateIsNotFiscalPaymentTerms: true;
  };
  readonly dates: {
    readonly commercialIssuedAt: string;
    readonly commercialDueDate: string | null;
    readonly preparedAt: string;
    /** Local calendar date derived from preparedAt using the explicit issuer-profile zone. */
    readonly preparationDate: string | null;
    /** Calendar date used to evaluate catalog validity; null means no date was evaluated. */
    readonly catalogEvaluationDate: string | null;
    readonly fiscalIssueInstant: null;
    /** Raw explicitly configured IANA identifier, retained for traceability. */
    readonly timeZone: string | null;
    readonly timeZoneStatus: 'VALID' | 'MISSING' | 'INVALID';
    readonly timeZoneSource: {
      readonly kind: 'ISSUER_PROFILE_ENVIRONMENT';
      readonly profileId: string;
      readonly environment: 'HABILITACION' | 'PRODUCCION';
    } | null;
  };
  readonly references: {
    readonly documentType: FiscalCatalogResolutionV2;
    readonly currency: FiscalCatalogResolutionV2;
  };
  readonly numbering: {
    readonly status: 'NOT_ALLOCATED';
    readonly configuredActiveRangeCount: number;
    readonly number: null;
    readonly consecutiveReserved: false;
  };
  readonly sourceIntegrity: {
    readonly status: 'CONSISTENT' | 'REQUIRES_REVIEW';
    readonly issues: readonly PreparationSourceIntegrityIssueV2[];
  };
  readonly pendingRequirements: readonly PreparationPendingRequirementV2[];
  readonly candidateSnapshotV2: {
    readonly status: 'NOT_BUILDABLE';
    readonly snapshot: null;
    readonly blockers: readonly string[];
  };
  readonly finalIssuanceAuthorization: 'NOT_AUTHORIZED';
  readonly sideEffects: {
    readonly databaseWrites: false;
    readonly ledgerEntriesCreated: false;
    readonly numberingConsumed: false;
    readonly transmissionsCreated: false;
    readonly providerCalls: false;
  };
}

/** Minimal receipt returned by the explicit create-or-get draft action. */
export interface PersistedElectronicInvoicePreparationDraftV1 {
  readonly contractVersion: 'electronic-invoice-persisted-preparation-draft/v1';
  readonly id: string;
  readonly billingInvoiceId: string;
  readonly environment: 'HABILITACION' | 'PRODUCCION';
  readonly status: 'BORRADOR';
  readonly preparationStatus: 'INCOMPLETE';
  readonly billingSnapshotHash: string;
  readonly preparationHash: string;
  readonly createdAt: string;
  readonly persistence: 'CREATED' | 'REUSED';
  readonly finalIssuanceAuthorization: 'NOT_AUTHORIZED';
  readonly sideEffects: {
    readonly ledgerEntriesCreated: false;
    readonly numberingConsumed: false;
    readonly transmissionsCreated: false;
    readonly providerCalls: false;
  };
}

/** Tenant-scoped, snapshot-free lifecycle projection for local preparation drafts. */
export interface ElectronicInvoicePreparationDraftHistoryV1 {
  readonly contractVersion: 'electronic-invoice-preparation-draft-history/v1';
  readonly billingInvoiceId: string;
  readonly environment: 'HABILITACION' | 'PRODUCCION';
  readonly currentDraftId: string | null;
  readonly currentRevision: number;
  readonly canReplaceCurrent: boolean;
  readonly replacementBlockers: readonly (
    | 'NO_CURRENT_DRAFT'
    | 'NOT_CURRENT_DRAFT'
    | 'NUMBERING_PRESENT'
    | 'TRANSMISSION_OR_TRANSITION_HISTORY'
    | 'NON_DRAFT_STATUS'
    | 'INCOMPLETE_LIFECYCLE'
  )[];
  readonly revisions: readonly {
    readonly revision: number;
    readonly draftId: string;
    readonly previousDraftId: string | null;
    readonly action: 'BASELINE_IMPORTED' | 'CREATED' | 'REPLACED';
    readonly actorId: string | null;
    readonly reason: string | null;
    readonly createdAt: string;
    readonly isCurrent: boolean;
  }[];
}

/** Receipt for an explicit compare-and-swap draft replacement. */
export interface ElectronicInvoicePreparationDraftReplacementReceiptV1 {
  readonly contractVersion: 'electronic-invoice-preparation-draft-replacement/v1';
  readonly billingInvoiceId: string;
  readonly environment: 'HABILITACION' | 'PRODUCCION';
  readonly id: string;
  readonly replacedDraftId: string;
  readonly revision: number;
  readonly status: 'BORRADOR';
  readonly reason: string;
  readonly createdAt: string;
  readonly persistence: 'CREATED' | 'REPLAYED';
  readonly finalIssuanceAuthorization: 'NOT_AUTHORIZED';
  readonly sideEffects: {
    readonly ledgerEntriesCreated: false;
    readonly numberingConsumed: false;
    readonly transmissionsCreated: false;
    readonly providerCalls: false;
  };
}
/** Narrow authorized projection used to display tax-treatment captures on a draft. */
export interface ElectronicInvoicePreparationLineTaxTreatmentStatusV1 {
  readonly contractVersion: 'electronic-invoice-preparation-line-tax-treatment/v1';
  readonly billingInvoiceId: string;
  readonly environment: 'HABILITACION' | 'PRODUCCION';
  readonly draftStatus: 'PERSISTED' | 'NOT_PERSISTED' | 'NOT_AVAILABLE';
  readonly preparationStatus: 'INCOMPLETE';
  readonly finalIssuanceAuthorization: 'NOT_AUTHORIZED';
  readonly access: { readonly canConsult: boolean; readonly canApply: boolean };
  readonly lines: readonly {
    readonly electronicInvoiceLineId: string;
    readonly sourceBillingLineId: string | null;
    readonly productServiceId: string | null;
    readonly treatment:
      | { readonly status: 'NOT_CAPTURED' }
      | {
          readonly status: 'CAPTURED';
          readonly decisionId: string;
          readonly declarationId: string;
          readonly declarationVersion: number;
          readonly declarationHash: string;
          readonly applicableOn: string;
          readonly snapshotHash: string;
        };
  }[];
}

/** Receipt for the one-time append-only application of an approved treatment. */
export interface FiscalTaxTreatmentApplicationReceiptV1 {
  readonly id: string;
  readonly snapshotHash: string;
  readonly idempotentReplay: boolean;
}
