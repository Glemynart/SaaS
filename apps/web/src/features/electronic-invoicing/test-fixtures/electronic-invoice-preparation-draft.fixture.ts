import type { ElectronicInvoicePreparationDraftV3 } from '@saas/types';

const pendingCurrency = {
  status: 'PENDING',
  catalogId: 'DIAN_FE_CURRENCY',
  source: 'DIAN_FE_ANNEX',
  catalogVersion: '1.9',
  reason: 'EVALUATION_DATE_UNAVAILABLE',
} as const;

const pendingDocumentType = {
  status: 'PENDING',
  catalogId: 'DIAN_FE_IDENTIFICATION_TYPE',
  source: 'DIAN_FE_TOOLBOX',
  catalogVersion: '1.9',
  reason: 'EVALUATION_DATE_UNAVAILABLE',
} as const;

const pendingMunicipality = {
  status: 'PENDING',
  catalogId: 'DIAN_FE_MUNICIPALITY',
  source: 'DIAN_FE_TOOLBOX',
  catalogVersion: null,
  reason: 'EVALUATION_DATE_UNAVAILABLE',
} as const;

export function electronicInvoicePreparationDraftFixture(): ElectronicInvoicePreparationDraftV3 {
  return {
    contractVersion: 'electronic-invoice-preparation-draft/v3',
    status: 'INCOMPLETE',
    context: {
      tenantId: 'tenant-synthetic-1',
      billingInvoiceId: 'invoice-synthetic-1',
      environment: 'HABILITACION',
      preparedAt: '2026-12-03T12:00:00.000Z',
      sourceHash: 'a'.repeat(64),
      consistency: 'ADVISORY_READ_ONLY_RECHECK_REQUIRED_BEFORE_ISSUANCE',
    },
    eligibility: {
      preflightEvaluation: 'BLOCKED',
      commercial: { status: 'ELIGIBLE', blockers: [] },
      accounting: { status: 'COHERENT', blockers: [] },
      fiscal: { status: 'REQUIRES_REVIEW', conflicts: [] },
      pendingFiscalConditions: ['DIAN_TAX_RULES_NOT_APPROVED'],
      pendingOperationalConditions: ['MATIAS_CONTRACT_AND_SANDBOX_NOT_VERIFIED'],
    },
    source: {
      authority: 'BILLING_FROZEN_SOURCE',
      invoiceNumber: 'SYNTH-001',
      commercialStatus: 'ISSUED',
      commercialIssuedAt: '2026-12-03T10:00:00.000Z',
      commercialDueDate: null,
      customerId: 'customer-synthetic-1',
      thirdPartyId: null,
    },
    issuer: {
      source: 'TENANT_TAX_IDENTITY',
      locationSource: 'NOT_CONFIGURED',
      municipalityCatalog: null,
      municipalityReference: pendingMunicipality,
      legalName: 'Empresa Sintética S.A.S.',
      taxId: '900000000',
      verificationDigit: '1',
      address: null,
      city: null,
      department: null,
      municipality: null,
      documentType: { sourceValue: 'NIT', resolution: pendingDocumentType },
      profile: { status: 'NOT_CONFIGURED' },
    },
    buyer: {
      authority: 'BILLING_FROZEN_SNAPSHOTS',
      commercialSnapshot: {
        customer: { legalName: 'Cliente Sintético', taxId: '900000001' },
        thirdParty: {
          legalName: null,
          documentType: null,
          personType: null,
          documentNumber: null,
          verificationDigit: null,
        },
      },
      fiscalLocationSnapshot: {
        source: 'NOT_CAPTURED_HISTORICALLY',
        address: null,
        municipality: null,
        catalogId: null,
        catalogVersion: null,
        capturedAt: null,
      },
      fiscalLocationReference: pendingMunicipality,
      currentMasterSuggestions: {
        customer: null,
        thirdParty: null,
        mustNotReplaceCommercialSnapshot: true,
      },
      documentType: { sourceValue: null, resolution: pendingDocumentType },
      personType: {
        sourceValue: null,
        resolution: {
          status: 'PENDING',
          catalogId: 'DIAN_FE_PERSON_TYPE',
          source: 'DIAN_FE_TOOLBOX',
          catalogVersion: '1.9',
          reason: 'EVALUATION_DATE_UNAVAILABLE',
        },
      },
    },
    lines: [
      {
        sourceBillingLineId: 'line-synthetic-1',
        productServiceId: null,
        description: 'Servicio sintético',
        unitSnapshots: {
          commercial: {
            value: null,
            source: 'NOT_CAPTURED_HISTORICALLY',
            capturedAt: null,
          },
          fiscal: {
            code: null,
            label: null,
            source: 'NOT_CAPTURED_HISTORICALLY',
            capturedAt: null,
          },
        },
        quantity: { coefficient: '1', scale: 0 },
        unitPrice: { coefficient: '123456789', scale: 2 },
        commercialAmounts: {
          subtotal: { coefficient: '123456789', scale: 2 },
          taxes: null,
          lineTotal: null,
          lineTotalSource: 'NOT_STORED_ON_BILLING_LINE',
          taxRate: null,
          taxRateIsClassification: false,
        },
        references: {
          unitOfMeasure: {
            status: 'PENDING',
            catalogId: 'DIAN_FE_UNIT_OF_MEASURE',
            source: 'DIAN_FE_TOOLBOX',
            catalogVersion: null,
            reason: 'EVALUATION_DATE_UNAVAILABLE',
          },
          productService: {
            status: 'PENDING',
            catalogId: 'DIAN_FE_PRODUCT_SERVICE',
            source: 'UNSPSC_OR_APPROVED_SOURCE',
            catalogVersion: null,
            reason: 'EVALUATION_DATE_UNAVAILABLE',
          },
          taxClassification: {
            status: 'PENDING',
            catalogId: 'DIAN_FE_TAX_CLASSIFICATION',
            source: 'DIAN_FE_ANNEX',
            catalogVersion: '1.9',
            reason: 'EVALUATION_DATE_UNAVAILABLE',
          },
        },
      },
    ],
    totals: {
      subtotal: { coefficient: '123456789', scale: 2 },
      taxes: null,
      total: { coefficient: '123456789', scale: 2 },
      currency: pendingCurrency,
      currencyScale: 2,
      amountsSource: 'BILLING_INVOICE_FROZEN_TOTALS',
    },
    payment: {
      status: 'UNDECLARED',
      declaration: null,
      formCatalogResolution: null,
      means: {
        status: 'UNRESOLVED',
        declaration: null,
        catalogId: 'DIAN_FE_PAYMENT_MEANS',
        catalogVersion: '1.9',
        catalogResolution: null,
        sourceReleaseLabel: 'Caja de herramientas FE - V1.9 - (v2026-2)',
        candidates: [],
        reason: 'NO_PAYMENT_DECLARATION',
      },
      customerReceiptsConsulted: false,
      commercialDueDateIsNotFiscalPaymentTerms: true,
    },
    dates: {
      commercialIssuedAt: '2026-12-03T10:00:00.000Z',
      commercialDueDate: null,
      preparedAt: '2026-12-03T12:00:00.000Z',
      fiscalIssueInstant: null,
      timeZone: null,
      preparationDate: null,
      catalogEvaluationDate: null,
      timeZoneStatus: 'MISSING',
      timeZoneSource: null,
    },
    references: { documentType: pendingDocumentType, currency: pendingCurrency },
    numbering: {
      status: 'NOT_ALLOCATED',
      configuredActiveRangeCount: 0,
      number: null,
      consecutiveReserved: false,
    },
    sourceIntegrity: { status: 'CONSISTENT', issues: [] },
    pendingRequirements: [
      {
        code: 'ISSUER_PROFILE_NOT_CONFIGURED',
        path: 'issuer.profile',
        source: 'SYNTHETIC_FIXTURE',
        reason: 'Synthetic unresolved state.',
      },
      {
        code: 'FISCAL_TIME_ZONE',
        path: 'issuer.profile.zonaHorariaFiscal',
        source: 'SYNTHETIC_FIXTURE',
        reason: 'A valid explicit fiscal time zone is unavailable.',
      },
    ],
    candidateSnapshotV2: {
      status: 'NOT_BUILDABLE',
      snapshot: null,
      blockers: ['MATIAS_CONTRACT_AND_SANDBOX_NOT_VERIFIED'],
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
