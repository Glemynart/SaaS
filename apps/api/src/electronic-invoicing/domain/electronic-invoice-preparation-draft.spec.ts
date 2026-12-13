import { InvoiceStatus } from '@prisma/client';
import type { ElectronicInvoicePreflightResult } from '../electronic-invoice-preflight.service';
import { validateElectronicInvoiceSnapshotV2 } from './electronic-invoice-snapshot-v2';
import {
  buildElectronicInvoicePreparationDraftV3,
  type BuildElectronicInvoicePreparationDraftInput,
} from './electronic-invoice-preparation-draft';
import { findFiscalCatalogCandidates } from './fiscal-catalog-registry-v2';
import { createFiscalProductServiceReferenceSnapshot } from './fiscal-product-service-references';
import { resolveFiscalUnitCandidate } from './fiscal-unit-candidates';

const preflight: ElectronicInvoicePreflightResult = {
  evaluation: 'LOCAL_CHECKS_PASSED',
  source: {
    invoiceId: 'invoice-a',
    commercialStatus: InvoiceStatus.ISSUED,
    tenantScoped: true,
  },
  commercial: { status: 'ELIGIBLE', blockers: [] },
  accounting: { status: 'COHERENT', blockers: [] },
  fiscal: { status: 'NO_CONFLICTS', conflicts: [] },
  pendingFiscalConditions: ['DIAN_TAX_RULES_NOT_APPROVED'],
  pendingOperationalConditions: ['MATIAS_CONTRACT_AND_SANDBOX_NOT_VERIFIED'],
  finalIssuanceAuthorization: 'NOT_AUTHORIZED',
  consistency: 'ADVISORY_READ_ONLY_RECHECK_REQUIRED_BEFORE_ISSUANCE',
  businessSideEffects: 'NONE',
};

function input(
  overrides: Partial<BuildElectronicInvoicePreparationDraftInput> = {},
): BuildElectronicInvoicePreparationDraftInput {
  return {
    tenantId: 'tenant-a',
    environment: 'PRODUCCION',
    preparedAt: new Date('2026-12-03T12:00:00.000Z'),
    preflight,
    invoice: {
      id: 'invoice-a',
      tenantId: 'tenant-a',
      number: 'FAC-100',
      status: InvoiceStatus.ISSUED,
      commercialIssuedAt: '2026-12-02T14:30:00.000Z',
      commercialDueDate: '2026-12-16',
      subtotal: '100.00',
      taxes: '19.00',
      total: '119.00',
      customerId: 'customer-a',
      thirdPartyId: 'third-party-a',
      customerLegalNameSnapshot: 'Cliente congelado',
      customerTaxIdSnapshot: '900000001',
      thirdPartyLegalNameSnapshot: 'Tercero congelado',
      thirdPartyDocumentTypeSnapshot: 'NIT',
      thirdPartyPersonTypeSnapshot: 'JURIDICA',
      thirdPartyDocumentNumberSnapshot: '900000001',
      thirdPartyVerificationDigitSnapshot: '1',
      thirdPartyFiscalAddressSnapshot: null,
      thirdPartyFiscalMunicipalityIdSnapshot: null,
      thirdPartyFiscalMunicipalityDaneCodeSnapshot: null,
      thirdPartyFiscalMunicipalityNameSnapshot: null,
      thirdPartyFiscalDepartmentDaneCodeSnapshot: null,
      thirdPartyFiscalDepartmentNameSnapshot: null,
      thirdPartyFiscalMunicipalityCatalogIdSnapshot: null,
      thirdPartyFiscalMunicipalityCatalogVersionSnapshot: null,
      thirdPartyFiscalLocationSourceSnapshot: null,
      thirdPartyFiscalLocationCapturedAtSnapshot: null,
      lines: [
        {
          id: 'line-a',
          productServiceId: 'product-a',
          description: 'Servicio de prueba',
          commercialUnitSnapshot: null,
          commercialUnitSource: null,
          commercialUnitCapturedAt: null,
          fiscalUnitCandidateSnapshot: null,
          fiscalUnitSelectionSource: null,
          fiscalUnitCapturedAt: null,
          quantity: '1.250',
          unitPrice: '80.00',
          subtotal: '100.00',
          taxRate: '19.00',
          taxes: '19.00',
        },
      ],
    },
    tenant: {
      legalName: 'Emisor de prueba',
      displayName: 'Emisor',
      taxId: '800000001',
      verificationDigit: '1',
      address: 'Calle 1',
      city: 'Bogotá',
      department: 'Cundinamarca',
      municipality: {
        id: 'municipality-a',
        code: '11001',
        name: 'Bogotá, D.C.',
        department: 'Bogotá, D.C.',
        catalogId: 'DANE_DIVIPOLA_MGN_2025',
        catalogVersion: '2025',
      },
    },
    issuerProfile: {
      id: 'profile-a',
      environment: 'PRODUCCION',
      declaredTaxResponsibilities: ['O-13'],
      taxResponsibilityReferences: [],
      activeNumberingRangeCount: 1,
      fiscalTimeZone: 'America/Bogota',
    },
    customerMaster: {
      id: 'customer-a',
      legalName: 'Cliente actual',
      taxId: '900000001',
      address: 'Carrera 2',
      status: 'ACTIVE',
    },
    thirdPartyMaster: {
      id: 'third-party-a',
      legalName: 'Tercero actual',
      commercialName: null,
      documentType: 'NIT',
      documentNumber: '900000001',
      verificationDigit: '1',
      personType: 'JURIDICA',
      address: 'Carrera 2',
      municipality: null,
      fiscalLocation: {
        address: null,
        municipality: null,
        catalogId: null,
        catalogVersion: null,
        capturedAt: null,
      },
    },
    paymentDeclaration: null,
    sourceIntegrityIssues: [],
    ...overrides,
  };
}

describe('electronic invoice preparation draft v2', () => {
  it('preserves frozen Billing facts and exact decimal values without authorizing issuance', () => {
    const draft = buildElectronicInvoicePreparationDraftV3(input());

    expect(draft).toMatchObject({
      contractVersion: 'electronic-invoice-preparation-draft/v3',
      status: 'INCOMPLETE',
      source: {
        authority: 'BILLING_FROZEN_SOURCE',
        invoiceNumber: 'FAC-100',
        commercialIssuedAt: '2026-12-02T14:30:00.000Z',
      },
      buyer: {
        authority: 'BILLING_FROZEN_SNAPSHOTS',
        commercialSnapshot: {
          customer: { legalName: 'Cliente congelado', taxId: '900000001' },
          thirdParty: { personType: 'JURIDICA' },
        },
        currentMasterSuggestions: {
          customer: { legalName: 'Cliente actual' },
          mustNotReplaceCommercialSnapshot: true,
        },
      },
      totals: {
        subtotal: { coefficient: '10000', scale: 2 },
        taxes: { coefficient: '1900', scale: 2 },
        total: { coefficient: '11900', scale: 2 },
      },
      lines: [
        {
          quantity: { coefficient: '1250', scale: 3 },
          unitPrice: { coefficient: '8000', scale: 2 },
          commercialAmounts: {
            subtotal: { coefficient: '10000', scale: 2 },
            taxes: { coefficient: '1900', scale: 2 },
            lineTotal: null,
            taxRateIsClassification: false,
          },
        },
      ],
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      sideEffects: {
        databaseWrites: false,
        ledgerEntriesCreated: false,
        numberingConsumed: false,
        transmissionsCreated: false,
        providerCalls: false,
      },
    });
    expect(draft.status).not.toBe('READY');
    expect(
      validateElectronicInvoiceSnapshotV2(draft.candidateSnapshotV2.snapshot),
    ).toContainEqual({ path: '', code: 'INVALID_FORMAT' });
  });

  it('does not infer fiscal payment terms from due dates or receipts', () => {
    const draft = buildElectronicInvoicePreparationDraftV3(input());

    expect(draft.payment).toMatchObject({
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
        reason: 'NO_PAYMENT_DECLARATION',
      },
      customerReceiptsConsulted: false,
      commercialDueDateIsNotFiscalPaymentTerms: true,
    });
    expect(draft.dates).toMatchObject({
      commercialIssuedAt: '2026-12-02T14:30:00.000Z',
      commercialDueDate: '2026-12-16',
      preparationDate: '2026-12-03',
      catalogEvaluationDate: '2026-12-03',
      timeZone: 'America/Bogota',
      timeZoneStatus: 'VALID',
      timeZoneSource: {
        kind: 'ISSUER_PROFILE_ENVIRONMENT',
        profileId: 'profile-a',
        environment: 'PRODUCCION',
      },
      fiscalIssueInstant: null,
    });
  });

  it('keeps issuer municipality pending when the catalog evaluation date is unavailable', () => {
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        issuerProfile: {
          id: 'profile-a',
          environment: 'PRODUCCION',
          declaredTaxResponsibilities: ['O-13'],
          taxResponsibilityReferences: [],
          activeNumberingRangeCount: 1,
          fiscalTimeZone: null,
        },
      }),
    );

    expect(draft.issuer.municipalityReference).toMatchObject({
      status: 'PENDING',
      catalogId: 'DIAN_FE_MUNICIPALITY',
      reason: 'EVALUATION_DATE_UNAVAILABLE',
    });
    expect(draft.dates.preparationDate).toBeNull();
    expect(draft.pendingRequirements).toContainEqual(
      expect.objectContaining({ code: 'ISSUER_MUNICIPALITY_REFERENCE' }),
    );
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
  });

  it('does not treat a matching RUT string as an automatic DIAN responsibility mapping', () => {
    const draft = buildElectronicInvoicePreparationDraftV3(input());
    const [responsibility] =
      draft.issuer.profile.status === 'DECLARED_NOT_VERIFIED'
        ? draft.issuer.profile.declaredTaxResponsibilities
        : [];

    expect(responsibility).toMatchObject({
      sourceValue: 'O-13',
      selectedReference: null,
      resolution: {
        status: 'PENDING',
        catalogId: 'DIAN_FE_TAX_RESPONSIBILITY',
        source: 'ISSUER_PROFILE_DECLARATION',
        reason: 'INTERNAL_MAPPING_NOT_CURATED',
      },
    });
    expect(draft.issuer.profile.status).toBe('DECLARED_NOT_VERIFIED');
    if (draft.issuer.profile.status === 'DECLARED_NOT_VERIFIED') {
      expect(draft.issuer.profile.taxResponsibilityEvidence).toBe(
        'ADMIN_DECLARATION_NOT_OFFICIAL_RUT_VERIFICATION',
      );
    }
    expect(draft.pendingRequirements).toContainEqual(
      expect.objectContaining({ code: 'ISSUER_TAX_RESPONSIBILITY_MAPPING' }),
    );
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
    expect(draft.numbering.number).toBeNull();
    expect(draft.sideEffects).toEqual({
      databaseWrites: false,
      ledgerEntriesCreated: false,
      numberingConsumed: false,
      transmissionsCreated: false,
      providerCalls: false,
    });
  });

  it('preserves an explicit source-backed candidate but leaves its unverified validity pending', () => {
    const candidate = findFiscalCatalogCandidates(
      'DIAN_FE_TAX_RESPONSIBILITY',
      ({ code }) => code === 'O-13',
    )[0];
    expect(candidate).toBeDefined();
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        issuerProfile: {
          ...input().issuerProfile!,
          taxResponsibilityReferences: [
            {
              declarationValue: 'O-13',
              selectionSource: 'ADMIN_EXPLICIT_CANDIDATE_SELECTION',
              selectedAt: '2026-12-11T12:00:00.000Z',
              candidate,
            },
          ],
        },
      }),
    );
    const [responsibility] =
      draft.issuer.profile.status === 'DECLARED_NOT_VERIFIED'
        ? draft.issuer.profile.declaredTaxResponsibilities
        : [];

    expect(responsibility).toMatchObject({
      sourceValue: 'O-13',
      selectedReference: {
        declarationValue: 'O-13',
        selectionSource: 'ADMIN_EXPLICIT_CANDIDATE_SELECTION',
        candidate: {
          code: 'O-13',
          source: 'DIAN_FE_TOOLBOX',
          sourceReleaseLabel: 'Caja de herramientas FE - V1.9 - (v2026-2)',
          sourceWorkbookPath:
            'Anexo técnico/Tablas referenciadas/13.2.6.1 Responsabilidades fiscales.xlsx',
          worksheet: 'Hoja1',
          sourceCell: 'B3',
          sourceWorkbookSha256:
            'a74350a98f4400189044ab6fc0781075bb89145e0bacbe9589c801a3f4e3c755',
          validFrom: null,
          catalogVersion: null,
        },
      },
      resolution: {
        status: 'PENDING',
        reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
        candidate: { code: 'O-13' },
      },
    });
    expect(draft.pendingRequirements).toContainEqual(
      expect.objectContaining({
        code: 'ISSUER_TAX_RESPONSIBILITY_MAPPING',
        source: 'ADMIN_SELECTED_DIAN_CATALOG_CANDIDATE',
      }),
    );
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
    expect(draft.sideEffects.providerCalls).toBe(false);
  });

  it('ignores a stored candidate tied to a declaration that is no longer present', () => {
    const candidate = findFiscalCatalogCandidates(
      'DIAN_FE_TAX_RESPONSIBILITY',
      ({ code }) => code === 'O-13',
    )[0];
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        issuerProfile: {
          ...input().issuerProfile!,
          declaredTaxResponsibilities: ['O-15'],
          taxResponsibilityReferences: [
            {
              declarationValue: 'O-13',
              selectionSource: 'ADMIN_EXPLICIT_CANDIDATE_SELECTION',
              selectedAt: '2026-12-11T12:00:00.000Z',
              candidate,
            },
          ],
        },
      }),
    );
    const [responsibility] =
      draft.issuer.profile.status === 'DECLARED_NOT_VERIFIED'
        ? draft.issuer.profile.declaredTaxResponsibilities
        : [];

    expect(responsibility).toMatchObject({
      sourceValue: 'O-15',
      selectedReference: null,
      resolution: { status: 'PENDING', reason: 'INTERNAL_MAPPING_NOT_CURATED' },
    });
  });

  it('resolves evidenced identity mappings while keeping unrelated fiscal data pending', () => {
    const draft = buildElectronicInvoicePreparationDraftV3(input());

    expect(draft.references.documentType.status).toBe('RESOLVED');
    expect(draft.references.currency.status).toBe('RESOLVED');
    expect(draft.issuer.documentType).toMatchObject({
      sourceValue: 'NIT',
      resolution: {
        status: 'RESOLVED',
        applicability: 'PREPARATION_DATE_ONLY',
        reference: {
          catalogId: 'DIAN_FE_IDENTIFICATION_TYPE',
          catalogVersion: '1.9',
          code: '31',
          label: 'NIT',
          validFrom: '2024-05-01',
          sourceEvidence: {
            sourceCell: 'B9',
            sourceWorkbookSha256:
              'cddf3b2f221487925377c70650ed928d39fdfcf16e4ceb0f8122b34ea7e70fa2',
          },
        },
      },
    });
    if (draft.issuer.documentType.resolution.status !== 'RESOLVED') {
      throw new Error('Expected issuer identification type to resolve');
    }
    expect(
      draft.issuer.documentType.resolution.reference.sourceEvidence
        ?.authorityReference,
    ).toContain('13.2.7.1');
    expect(draft.buyer.documentType).toMatchObject({
      sourceValue: 'NIT',
      resolution: {
        status: 'RESOLVED',
        reference: { catalogId: 'DIAN_FE_IDENTIFICATION_TYPE', code: '31' },
      },
    });
    expect(draft.lines[0].references).toMatchObject({
      unitOfMeasure: {
        status: 'PENDING',
        source: 'DIAN_FE_TOOLBOX',
        catalogVersion: null,
        reason: 'SOURCE_VALUE_MISSING',
      },
      productService: { status: 'PENDING' },
      taxClassification: { status: 'PENDING' },
    });
    expect(draft.pendingRequirements.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        'ISSUER_MUNICIPALITY_REFERENCE',
        'ISSUER_TAX_RESPONSIBILITY_MAPPING',
        'UNIT_OF_MEASURE_REFERENCE',
        'PRODUCT_SERVICE_REFERENCE',
        'TAX_CLASSIFICATION',
        'PAYMENT_DECLARATION',
        'PAYMENT_TERMS_MAPPING_NOT_VERIFIED',
        'PAYMENT_MEANS_CODE_MAPPING_NOT_VERIFIED',
        'FISCAL_ISSUE_INSTANT',
        'NUMBERING_REVALIDATION',
      ]),
    );
    expect(draft.pendingRequirements.map(({ code }) => code)).not.toContain(
      'ISSUER_IDENTIFICATION_TYPE_MAPPING',
    );
    expect(draft.pendingRequirements.map(({ code }) => code)).not.toContain(
      'BUYER_IDENTIFICATION_TYPE_MAPPING',
    );
    expect(draft.pendingRequirements.map(({ code }) => code)).not.toContain(
      'FISCAL_TIME_ZONE',
    );
  });

  it('uses the explicit issuer-environment zone for catalog dates across the UTC adoption boundary', () => {
    const preparedAt = new Date('2024-05-01T02:30:00.000Z');
    const bogotaDraft = buildElectronicInvoicePreparationDraftV3(
      input({ preparedAt }),
    );

    expect(bogotaDraft.dates).toMatchObject({
      preparedAt: '2024-05-01T02:30:00.000Z',
      preparationDate: '2024-04-30',
      catalogEvaluationDate: '2024-04-30',
      timeZone: 'America/Bogota',
      timeZoneStatus: 'VALID',
      timeZoneSource: {
        kind: 'ISSUER_PROFILE_ENVIRONMENT',
        profileId: 'profile-a',
        environment: 'PRODUCCION',
      },
      fiscalIssueInstant: null,
    });
    expect(bogotaDraft.references.documentType).toMatchObject({
      status: 'PENDING',
      reason: 'OUTSIDE_CATALOG_VALIDITY',
    });

    const utcDraft = buildElectronicInvoicePreparationDraftV3(
      input({
        preparedAt,
        issuerProfile: {
          ...input().issuerProfile!,
          fiscalTimeZone: 'UTC',
        },
      }),
    );
    expect(utcDraft.dates.preparationDate).toBe('2024-05-01');
    expect(utcDraft.references.documentType.status).toBe('RESOLVED');
  });

  it.each([
    ['missing', null, 'MISSING'],
    ['invalid', 'America/Unknown', 'INVALID'],
  ] as const)(
    'fails closed when the issuer fiscal time zone is %s',
    (_label, fiscalTimeZone, timeZoneStatus) => {
      const base = input();
      const profile = base.issuerProfile!;
      const draft = buildElectronicInvoicePreparationDraftV3({
        ...base,
        issuerProfile: { ...profile, fiscalTimeZone },
      });

      expect(draft.dates).toMatchObject({
        timeZone: fiscalTimeZone,
        timeZoneStatus,
        preparationDate: null,
        catalogEvaluationDate: null,
        fiscalIssueInstant: null,
        commercialIssuedAt: base.invoice.commercialIssuedAt,
        commercialDueDate: base.invoice.commercialDueDate,
      });
      expect(draft.dates.timeZoneSource).toEqual({
        kind: 'ISSUER_PROFILE_ENVIRONMENT',
        profileId: 'profile-a',
        environment: 'PRODUCCION',
      });
      expect(draft.references.documentType).toMatchObject({
        status: 'PENDING',
        reason: 'EVALUATION_DATE_UNAVAILABLE',
      });
      expect(draft.pendingRequirements.map(({ code }) => code)).toContain(
        'FISCAL_TIME_ZONE',
      );
      expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
      expect(draft.numbering.number).toBeNull();
      expect(draft.sideEffects).toEqual({
        databaseWrites: false,
        ledgerEntriesCreated: false,
        numberingConsumed: false,
        transmissionsCreated: false,
        providerCalls: false,
      });
    },
  );

  it('includes the time zone configuration and catalog evaluation date in the preparation hash', () => {
    const base = input();
    const bogota = buildElectronicInvoicePreparationDraftV3(base);
    const utc = buildElectronicInvoicePreparationDraftV3(
      input({
        issuerProfile: {
          ...base.issuerProfile!,
          fiscalTimeZone: 'UTC',
        },
      }),
    );

    expect(bogota.context.sourceHash).not.toBe(utc.context.sourceHash);
    expect(bogota.dates.catalogEvaluationDate).toBe('2026-12-03');
    expect(utc.dates.catalogEvaluationDate).toBe('2026-12-03');
  });

  it('separates stable frozen Billing identity from environment and date dependent preparation context', () => {
    const base = input();
    const production = buildElectronicInvoicePreparationDraftV3(base);
    const habilitacion = buildElectronicInvoicePreparationDraftV3(
      input({
        environment: 'HABILITACION',
        preparedAt: new Date('2026-12-04T12:00:00.000Z'),
        issuerProfile: {
          ...base.issuerProfile!,
          environment: 'HABILITACION',
        },
      }),
    );

    expect(habilitacion.context.billingSnapshotHash).toBe(
      production.context.billingSnapshotHash,
    );
    expect(habilitacion.context.sourceHash).not.toBe(
      production.context.sourceHash,
    );
    expect(habilitacion.dates.preparationDate).not.toBe(
      production.dates.preparationDate,
    );

    const changedFrozenSnapshot = buildElectronicInvoicePreparationDraftV3(
      input({
        invoice: {
          ...base.invoice,
          customerLegalNameSnapshot: 'Nombre congelado diferente',
        },
      }),
    );
    expect(changedFrozenSnapshot.context.billingSnapshotHash).not.toBe(
      production.context.billingSnapshotHash,
    );
  });

  it('restores identity and payment-form blockers before the catalog adoption date', () => {
    const base = input();
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        preparedAt: new Date('2024-04-30T12:00:00.000Z'),
        paymentDeclaration: {
          id: 'pre-adoption-declaration',
          revision: 1,
          paymentForm: 'CREDITO',
          paymentDueDate: new Date('2024-05-10T00:00:00.000Z'),
          paymentMeans: null,
          otherPaymentMeansDescription: null,
          source: 'ADMIN_ATTESTATION_OF_SALE_TERMS',
          captureStage: 'AFTER_BILLING_ISSUE',
          legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
          technicalReferenceVersion: 'FEV_1.9',
          attestedTerms: true,
          actorType: 'HUMAN',
          createdAt: new Date('2024-04-30T12:00:00.000Z'),
        },
        invoice: { ...base.invoice, thirdPartyDocumentTypeSnapshot: 'NIT' },
      }),
    );

    expect(draft.issuer.documentType.resolution).toMatchObject({
      status: 'PENDING',
      reason: 'OUTSIDE_CATALOG_VALIDITY',
    });
    expect(draft.buyer.documentType.resolution).toMatchObject({
      status: 'PENDING',
      reason: 'OUTSIDE_CATALOG_VALIDITY',
    });
    expect(draft.payment.formCatalogResolution).toMatchObject({
      status: 'PENDING',
      reason: 'OUTSIDE_CATALOG_VALIDITY',
    });
    expect(draft.pendingRequirements.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        'ISSUER_IDENTIFICATION_TYPE_MAPPING',
        'BUYER_IDENTIFICATION_TYPE_MAPPING',
        'PAYMENT_TERMS_MAPPING_NOT_VERIFIED',
      ]),
    );
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
  });

  it('preserves line units and keeps source-backed unit references pending', () => {
    const resolved = resolveFiscalUnitCandidate('HUR');
    expect(resolved.status).toBe('UNIQUE');
    if (resolved.status !== 'UNIQUE') throw new Error('Expected unique HUR');

    const capturedAt = new Date('2026-12-03T09:15:00.000Z');
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        invoice: {
          ...input().invoice,
          lines: [
            {
              ...input().invoice.lines[0],
              commercialUnitSnapshot: 'Caja de 12',
              commercialUnitSource: 'INVOICE_LINE_OVERRIDE',
              commercialUnitCapturedAt: capturedAt,
              fiscalUnitCandidateSnapshot: resolved.candidate,
              fiscalUnitSelectionSource: 'INVOICE_LINE_OVERRIDE',
              fiscalUnitCapturedAt: capturedAt,
            },
          ],
        },
      }),
    );

    expect(draft.lines[0].unitSnapshots).toEqual({
      commercial: {
        value: 'Caja de 12',
        source: 'INVOICE_LINE_OVERRIDE',
        capturedAt: capturedAt.toISOString(),
      },
      fiscal: {
        code: 'HUR',
        label: resolved.candidate.label,
        source: 'INVOICE_LINE_OVERRIDE',
        capturedAt: capturedAt.toISOString(),
      },
    });
    expect(draft.lines[0].references.unitOfMeasure).toMatchObject({
      status: 'PENDING',
      catalogId: 'DIAN_FE_UNIT_OF_MEASURE',
      source: 'DIAN_FE_TOOLBOX',
      catalogVersion: null,
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      candidate: { code: 'HUR' },
    });
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
  });

  it('does not infer a fiscal unit from mutable product text or accept an altered frozen source row', () => {
    const base = input();
    const withoutFiscalSelection = buildElectronicInvoicePreparationDraftV3(
      input({
        invoice: {
          ...base.invoice,
          lines: [
            {
              ...base.invoice.lines[0],
              description: 'Hora de consultoría',
              commercialUnitSnapshot: 'Hora',
              commercialUnitSource: 'PRODUCT_DEFAULT',
              fiscalUnitCandidateSnapshot: null,
            },
          ],
        },
      }),
    );

    expect(
      withoutFiscalSelection.lines[0].references.unitOfMeasure,
    ).toMatchObject({
      status: 'PENDING',
      catalogId: 'DIAN_FE_UNIT_OF_MEASURE',
      reason: 'SOURCE_VALUE_MISSING',
    });
    expect(
      withoutFiscalSelection.lines[0].unitSnapshots.fiscal.code,
    ).toBeNull();
    expect(
      withoutFiscalSelection.pendingRequirements.filter(
        ({ code }) => code === 'UNIT_OF_MEASURE_REFERENCE',
      ),
    ).toHaveLength(1);

    const selection = resolveFiscalUnitCandidate('HUR');
    expect(selection.status).toBe('UNIQUE');
    if (selection.status !== 'UNIQUE') return;
    const alteredSelection = {
      ...selection.candidate,
      controlChangeEvidence: 'tampered evidence',
    };
    const alteredDraft = buildElectronicInvoicePreparationDraftV3(
      input({
        invoice: {
          ...base.invoice,
          lines: [
            {
              ...base.invoice.lines[0],
              fiscalUnitCandidateSnapshot: alteredSelection,
              fiscalUnitSelectionSource: 'INVOICE_LINE_OVERRIDE',
            },
          ],
        },
      }),
    );

    expect(alteredDraft.lines[0].references.unitOfMeasure).toMatchObject({
      status: 'PENDING',
      reason: 'SOURCE_VALUE_MISSING',
    });
    expect(alteredDraft.lines[0].unitSnapshots.fiscal.code).toBeNull();
    expect(alteredDraft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
  });

  it.each([
    ['CC', '13', 'Cédula de ciudadanía'],
    ['CE', '22', 'Cédula de extranjería **'],
    ['TI', '12', 'Tarjeta de identidad'],
    ['PA', '41', 'Pasaporte'],
    ['NIT', '31', 'NIT'],
    ['PEP', '47', 'PEP (Permiso Especial de Permanencia)'],
    ['PPT', '48', 'PPT (Permiso Protección Temporal)'],
  ])(
    'resolves the supported frozen %s identity type using DIAN evidence',
    (internalType, candidateCode, label) => {
      const base = input();
      const draft = buildElectronicInvoicePreparationDraftV3(
        input({
          invoice: {
            ...base.invoice,
            thirdPartyDocumentTypeSnapshot: internalType,
          },
        }),
      );

      expect(draft.buyer.documentType).toMatchObject({
        sourceValue: internalType,
        resolution: {
          status: 'RESOLVED',
          applicability: 'PREPARATION_DATE_ONLY',
          reference: {
            catalogId: 'DIAN_FE_IDENTIFICATION_TYPE',
            catalogVersion: '1.9',
            code: candidateCode,
            label,
            validFrom: '2024-05-01',
            sourceEvidence: {
              provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED',
              worksheet: 'Hoja1',
            },
          },
        },
      });
      if (draft.buyer.documentType.resolution.status !== 'RESOLVED') {
        throw new Error('Expected frozen buyer identity type to resolve');
      }
      expect(
        draft.buyer.documentType.resolution.reference.sourceEvidence
          ?.authorityReference,
      ).toContain('13.2.7.1');
      expect(draft.pendingRequirements).not.toContainEqual(
        expect.objectContaining({ code: 'BUYER_IDENTIFICATION_TYPE_MAPPING' }),
      );
      expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
    },
  );

  it('keeps the internal PEP-tutor type unresolved without a DIAN crosswalk', () => {
    const base = input();
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        invoice: {
          ...base.invoice,
          thirdPartyDocumentTypeSnapshot: 'PC',
        },
      }),
    );

    expect(draft.buyer.documentType.resolution).toMatchObject({
      status: 'PENDING',
      reason: 'INTERNAL_MAPPING_NOT_CURATED',
    });
    expect(draft.buyer.documentType.resolution).not.toHaveProperty('candidate');
    expect(draft.pendingRequirements).toContainEqual(
      expect.objectContaining({ code: 'BUYER_IDENTIFICATION_TYPE_MAPPING' }),
    );
  });

  it('keeps unknown internal identity types pending rather than guessing a DIAN code', () => {
    const base = input();
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        invoice: {
          ...base.invoice,
          thirdPartyDocumentTypeSnapshot: 'UNRECOGNIZED_INTERNAL_TYPE',
        },
      }),
    );

    expect(draft.buyer.documentType.resolution).toMatchObject({
      status: 'PENDING',
      reason: 'INTERNAL_MAPPING_NOT_CURATED',
    });
    expect(draft.pendingRequirements).toContainEqual(
      expect.objectContaining({ code: 'BUYER_IDENTIFICATION_TYPE_MAPPING' }),
    );
  });

  it('keeps the frozen buyer identity authoritative when the current master differs', () => {
    const base = input();
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        thirdPartyMaster: {
          ...base.thirdPartyMaster!,
          documentType: 'CC',
          documentNumber: '12345678',
          verificationDigit: null,
        },
        sourceIntegrityIssues: [
          {
            code: 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT',
            path: 'buyer.currentMasterSuggestions.thirdParty',
          },
        ],
      }),
    );

    expect(draft.buyer.documentType).toMatchObject({
      sourceValue: 'NIT',
      resolution: {
        status: 'RESOLVED',
        reference: { catalogId: 'DIAN_FE_IDENTIFICATION_TYPE', code: '31' },
      },
    });
    expect(draft.buyer.currentMasterSuggestions.thirdParty?.documentType).toBe(
      'CC',
    );
    expect(
      draft.buyer.currentMasterSuggestions.mustNotReplaceCommercialSnapshot,
    ).toBe(true);
    expect(draft.pendingRequirements).toContainEqual(
      expect.objectContaining({
        code: 'ISSUANCE_PRECONDITIONS',
        reason: 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT',
      }),
    );
  });

  it.each([
    ['JURIDICA', '1'],
    ['NATURAL', '2'],
  ])(
    'resolves the frozen %s party type using the versioned DIAN organization table',
    (personType, code) => {
      const base = input();
      const draft = buildElectronicInvoicePreparationDraftV3(
        input({
          invoice: {
            ...base.invoice,
            thirdPartyPersonTypeSnapshot: personType,
          },
        }),
      );

      expect(draft.buyer.personType).toMatchObject({
        sourceValue: personType,
        resolution: {
          status: 'RESOLVED',
          applicability: 'PREPARATION_DATE_ONLY',
          reference: {
            catalogId: 'DIAN_FE_PERSON_TYPE',
            catalogVersion: '1.9',
            code,
          },
        },
      });
      expect(draft.pendingRequirements).not.toContainEqual(
        expect.objectContaining({ code: 'BUYER_PERSON_TYPE_MAPPING' }),
      );
      expect(draft.candidateSnapshotV2.status).toBe('NOT_BUILDABLE');
      expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
    },
  );

  it('does not infer a buyer person type for historical invoices without the snapshot', () => {
    const base = input();
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        invoice: { ...base.invoice, thirdPartyPersonTypeSnapshot: null },
      }),
    );

    expect(draft.buyer.commercialSnapshot.thirdParty.personType).toBeNull();
    expect(draft.buyer.personType).toMatchObject({
      sourceValue: null,
      resolution: {
        status: 'PENDING',
        catalogId: 'DIAN_FE_PERSON_TYPE',
        reason: 'SOURCE_VALUE_MISSING',
      },
    });
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
  });

  it('distinguishes absent source values from unknown codes in available tables', () => {
    const base = input();
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        invoice: {
          ...base.invoice,
          thirdPartyDocumentTypeSnapshot: null,
        },
        tenant: { ...base.tenant, municipality: null },
      }),
    );

    expect(draft.buyer.documentType.resolution).toMatchObject({
      status: 'PENDING',
      catalogId: 'DIAN_FE_IDENTIFICATION_TYPE',
      reason: 'SOURCE_VALUE_MISSING',
    });
    expect(draft.pendingRequirements).toContainEqual(
      expect.objectContaining({
        code: 'BUYER_IDENTIFICATION_TYPE_MAPPING',
        source: 'BILLING_FROZEN_SNAPSHOT',
      }),
    );
  });

  it('resolves the declared DIAN payment form while preserving separate terms and unresolved means', () => {
    const declaredAt = new Date('2026-12-03T14:00:00.000Z');
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        paymentDeclaration: {
          id: 'declaration-1',
          revision: 1,
          paymentForm: 'CREDITO',
          paymentDueDate: new Date('2026-12-20T00:00:00.000Z'),
          paymentMeans: null,
          otherPaymentMeansDescription: null,
          source: 'ADMIN_ATTESTATION_OF_SALE_TERMS',
          captureStage: 'AFTER_BILLING_ISSUE',
          legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
          technicalReferenceVersion: 'FEV_1.9',
          attestedTerms: true,
          actorType: 'HUMAN',
          createdAt: declaredAt,
        },
      }),
    );

    expect(draft.payment).toMatchObject({
      status: 'TERMS_DECLARED',
      declaration: {
        id: 'declaration-1',
        revision: 1,
        paymentForm: 'CREDITO',
        paymentDueDate: '2026-12-20',
        technicalReferenceVersion: 'FEV_1.9',
        attestedTermsAtSale: true,
        actorType: 'HUMAN',
        declaredAt: declaredAt.toISOString(),
      },
      formCatalogResolution: {
        status: 'RESOLVED',
        applicability: 'PREPARATION_DATE_ONLY',
        reference: {
          source: 'DIAN_FE_TOOLBOX',
          catalogId: 'DIAN_FE_PAYMENT_FORM',
          catalogVersion: '1.9',
          code: '2',
          label: 'Crédito',
          validFrom: '2024-05-01',
          sourceEvidence: {
            sourceCell: 'B6',
            sourceWorkbookSha256:
              'c21d2095f77defade00d98bf730e0e9b695111bc38fa303e5cf749cb45e89da8',
          },
        },
      },
      means: {
        status: 'UNRESOLVED',
        declaration: null,
        catalogId: 'DIAN_FE_PAYMENT_MEANS',
        catalogVersion: '1.9',
        catalogResolution: null,
      },
      customerReceiptsConsulted: false,
    });
    const formResolution = draft.payment.formCatalogResolution;
    if (!formResolution || formResolution.status !== 'RESOLVED') {
      throw new Error('Expected declared payment form to resolve');
    }
    expect(
      formResolution.reference.sourceEvidence?.authorityReference,
    ).toContain('13.2.8.4.1');
    expect(draft.pendingRequirements.map(({ code }) => code)).not.toContain(
      'PAYMENT_TERMS_MAPPING_NOT_VERIFIED',
    );
    expect(draft.pendingRequirements.map(({ code }) => code)).toContain(
      'PAYMENT_MEANS_CODE_MAPPING_NOT_VERIFIED',
    );
    expect(draft.payment.means.reason).toContain('FAN03');
    expect(draft.pendingRequirements.map(({ code }) => code)).not.toContain(
      'PAYMENT_DECLARATION',
    );
    expect(draft.candidateSnapshotV2).toMatchObject({
      status: 'NOT_BUILDABLE',
      snapshot: null,
    });
    expect(Array.isArray(draft.candidateSnapshotV2.blockers)).toBe(true);
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
    expect(draft.numbering.consecutiveReserved).toBe(false);
    expect(draft.sideEffects).toEqual({
      databaseWrites: false,
      ledgerEntriesCreated: false,
      numberingConsumed: false,
      transmissionsCreated: false,
      providerCalls: false,
    });
  });

  it('keeps electronic transfers unresolved when the commercial category is ambiguous', () => {
    const declaredAt = new Date('2026-12-03T14:30:00.000Z');
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        paymentDeclaration: {
          id: 'cash-declaration-1',
          revision: 1,
          paymentForm: 'CONTADO',
          paymentDueDate: null,
          paymentMeans: 'ELECTRONIC_TRANSFER',
          otherPaymentMeansDescription: null,
          source: 'ADMIN_ATTESTATION_OF_SALE_TERMS',
          captureStage: 'AFTER_BILLING_ISSUE',
          legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
          technicalReferenceVersion: 'FEV_1.9',
          attestedTerms: true,
          actorType: 'HUMAN',
          createdAt: declaredAt,
        },
      }),
    );

    const means = draft.payment.means;
    expect(means).toMatchObject({
      status: 'UNRESOLVED',
      declaration: {
        value: 'ELECTRONIC_TRANSFER',
        otherDescription: null,
        source: 'ADMIN_ATTESTATION_OF_SALE_TERMS',
        legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
        actorType: 'HUMAN',
        declaredAt: declaredAt.toISOString(),
      },
      catalogId: 'DIAN_FE_PAYMENT_MEANS',
      catalogVersion: '1.9',
      catalogResolution: {
        status: 'PENDING',
        catalogId: 'DIAN_FE_PAYMENT_MEANS',
        source: 'DIAN_FE_TOOLBOX',
        catalogVersion: '1.9',
        reason: 'SOURCE_CODE_AMBIGUOUS',
      },
      sourceReleaseLabel: 'Caja de herramientas FE - V1.9 - (v2026-2)',
    });
    expect(means.reason).toContain('47, 45, 46, 30 y 31');
    expect(means.catalogResolution).toMatchObject({
      status: 'PENDING',
      reason: 'SOURCE_CODE_AMBIGUOUS',
      candidates: [
        {
          code: '47',
          label: 'Transferencia Débito Bancaria',
          sourceCell: 'D4',
        },
        {
          code: '45',
          label: 'Transferencia Crédito Bancario',
          sourceCell: 'D22',
        },
        {
          code: '46',
          label: 'Transferencia Débito Interbancario',
          sourceCell: 'D23',
        },
        { code: '30', label: 'Transferencia Crédito', sourceCell: 'B34' },
        { code: '31', label: 'Transferencia Débito', sourceCell: 'B35' },
      ],
    });
    expect(means.status).toBe('UNRESOLVED');
    expect(draft.pendingRequirements.map(({ code }) => code)).toContain(
      'PAYMENT_MEANS_CODE_MAPPING_NOT_VERIFIED',
    );
    expect(draft.payment.formCatalogResolution).toMatchObject({
      status: 'RESOLVED',
      reference: { code: '1', label: 'Contado', catalogVersion: '1.9' },
    });
    expect(draft.pendingRequirements.map(({ code }) => code)).not.toContain(
      'PAYMENT_TERMS_MAPPING_NOT_VERIFIED',
    );
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
    expect(draft.numbering.consecutiveReserved).toBe(false);
    expect(draft.sideEffects.providerCalls).toBe(false);
  });

  it('resolves a literal cash declaration with exact source and effective-date evidence', () => {
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        paymentDeclaration: {
          id: 'cash-declaration-2',
          revision: 1,
          paymentForm: 'CONTADO',
          paymentDueDate: null,
          paymentMeans: 'CASH',
          otherPaymentMeansDescription: null,
          source: 'ADMIN_ATTESTATION_OF_SALE_TERMS',
          captureStage: 'AFTER_BILLING_ISSUE',
          legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
          technicalReferenceVersion: 'FEV_1.9',
          attestedTerms: true,
          actorType: 'HUMAN',
          createdAt: new Date('2026-12-03T15:00:00.000Z'),
        },
      }),
    );

    expect(draft.payment.means).toMatchObject({
      status: 'RESOLVED',
      declaration: {
        value: 'CASH',
      },
      catalogVersion: '1.9',
      catalogResolution: {
        status: 'RESOLVED',
        applicability: 'PREPARATION_DATE_ONLY',
        reference: {
          catalogId: 'DIAN_FE_PAYMENT_MEANS',
          catalogVersion: '1.9',
          code: '10',
          label: 'Efectivo',
          validFrom: '2024-05-01',
          sourceEvidence: {
            sourceCell: 'B3',
            sourceWorkbookSha256:
              'c085486ff9b939d97e72276a4323126f8c462f74f6f7b3aca1ea3fc1b9f291e1',
          },
        },
      },
    });
    expect(
      draft.payment.means.catalogResolution?.status === 'RESOLVED'
        ? draft.payment.means.catalogResolution.reference.sourceEvidence
            ?.authorityReference
        : null,
    ).toContain('13.2.8.4.2');
    expect(draft.pendingRequirements.map(({ code }) => code)).not.toContain(
      'PAYMENT_MEANS_CODE_MAPPING_NOT_VERIFIED',
    );
    expect(draft.payment.means.declaration?.value).toBe('CASH');
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
    expect(draft.candidateSnapshotV2.status).toBe('NOT_BUILDABLE');
    expect(draft.numbering.consecutiveReserved).toBe(false);
    expect(draft.sideEffects).toMatchObject({
      databaseWrites: false,
      ledgerEntriesCreated: false,
      numberingConsumed: false,
      transmissionsCreated: false,
      providerCalls: false,
    });
  });

  it.each([
    ['CREDIT_CARD', '48', 'Tarjeta Crédito', 'D3'],
    ['DEBIT_CARD', '49', 'Tarjeta Débito', 'B4'],
  ] as const)(
    'resolves %s to DIAN code %s from the official table',
    (paymentMeans, code, label, sourceCell) => {
      const draft = buildElectronicInvoicePreparationDraftV3(
        input({
          paymentDeclaration: {
            id: `declaration-${paymentMeans.toLowerCase()}`,
            revision: 1,
            paymentForm: 'CONTADO',
            paymentDueDate: null,
            paymentMeans,
            otherPaymentMeansDescription: null,
            source: 'ADMIN_ATTESTATION_OF_SALE_TERMS',
            captureStage: 'AFTER_BILLING_ISSUE',
            legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
            technicalReferenceVersion: 'FEV_1.9',
            attestedTerms: true,
            actorType: 'HUMAN',
            createdAt: new Date('2026-12-03T15:15:00.000Z'),
          },
        }),
      );
      const resolution = draft.payment.means.catalogResolution;
      expect(draft.payment.means.status).toBe('RESOLVED');
      expect(resolution).toMatchObject({
        status: 'RESOLVED',
        reference: {
          code,
          label,
          validFrom: '2024-05-01',
          sourceEvidence: { sourceCell },
        },
      });
      expect(draft.pendingRequirements.map(({ code }) => code)).not.toContain(
        'PAYMENT_MEANS_CODE_MAPPING_NOT_VERIFIED',
      );
      expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
    },
  );

  it('does not apply a payment-means mapping before the Annex adoption date', () => {
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        preparedAt: new Date('2024-04-30T23:59:59.000Z'),
        paymentDeclaration: {
          id: 'pre-adoption-cash-declaration',
          revision: 1,
          paymentForm: 'CONTADO',
          paymentDueDate: null,
          paymentMeans: 'CASH',
          otherPaymentMeansDescription: null,
          source: 'ADMIN_ATTESTATION_OF_SALE_TERMS',
          captureStage: 'AFTER_BILLING_ISSUE',
          legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
          technicalReferenceVersion: 'FEV_1.9',
          attestedTerms: true,
          actorType: 'HUMAN',
          createdAt: new Date('2024-04-30T23:00:00.000Z'),
        },
      }),
    );

    expect(draft.payment.means).toMatchObject({
      status: 'UNRESOLVED',
      catalogResolution: {
        status: 'PENDING',
        catalogId: 'DIAN_FE_PAYMENT_MEANS',
        catalogVersion: '1.9',
        reason: 'OUTSIDE_CATALOG_VALIDITY',
      },
    });
    expect(draft.pendingRequirements.map(({ code }) => code)).toContain(
      'PAYMENT_MEANS_CODE_MAPPING_NOT_VERIFIED',
    );
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
  });

  it('preserves the DIAN ZZZ source row without mapping the internal OTHER category', () => {
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        paymentDeclaration: {
          id: 'other-payment-declaration',
          revision: 1,
          paymentForm: 'CONTADO',
          paymentDueDate: null,
          paymentMeans: 'OTHER',
          otherPaymentMeansDescription: 'Otro medio sintético',
          source: 'ADMIN_ATTESTATION_OF_SALE_TERMS',
          captureStage: 'AFTER_BILLING_ISSUE',
          legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
          technicalReferenceVersion: 'FEV_1.9',
          attestedTerms: true,
          actorType: 'HUMAN',
          createdAt: new Date('2026-12-03T14:00:00.000Z'),
        },
      }),
    );

    expect(draft.payment.means).toMatchObject({
      status: 'UNRESOLVED',
      catalogResolution: {
        status: 'PENDING',
        reason: 'INTERNAL_MAPPING_NOT_CURATED',
        candidates: [
          {
            status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_WITH_CATALOG_VALIDITY',
            catalogVersion: '1.9',
            validFrom: '2024-05-01',
            code: 'ZZZ',
            label: 'Otro*',
            sourceCell: 'B15',
          },
        ],
      },
    });
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
  });

  it('keeps OTHER pending without treating the ZZZ footnote as an approved mapping', () => {
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        paymentDeclaration: {
          id: 'other-means-declaration',
          revision: 1,
          paymentForm: 'CONTADO',
          paymentDueDate: null,
          paymentMeans: 'OTHER',
          otherPaymentMeansDescription: 'Cheque de prueba',
          source: 'ADMIN_ATTESTATION_OF_SALE_TERMS',
          captureStage: 'AFTER_BILLING_ISSUE',
          legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
          technicalReferenceVersion: 'FEV_1.9',
          attestedTerms: true,
          actorType: 'HUMAN',
          createdAt: new Date('2026-12-03T15:30:00.000Z'),
        },
      }),
    );

    expect(draft.payment.means).toMatchObject({
      status: 'UNRESOLVED',
      declaration: {
        value: 'OTHER',
        otherDescription: 'Cheque de prueba',
      },
      catalogResolution: {
        status: 'PENDING',
        reason: 'INTERNAL_MAPPING_NOT_CURATED',
      },
    });
    expect(draft.payment.means.reason).toContain('no determina un código DIAN');
    expect(draft.payment.means.reason).toContain('“Otro*”');
    expect(draft.pendingRequirements.map(({ code }) => code)).toContain(
      'PAYMENT_MEANS_CODE_MAPPING_NOT_VERIFIED',
    );
    expect(draft.payment.means.reason).toContain('se mantiene pendiente');
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
    expect(draft.sideEffects).toMatchObject({
      numberingConsumed: false,
      transmissionsCreated: false,
      providerCalls: false,
    });
  });

  it('marks incomplete issuer, absent profile, integrity issues and invalid decimals', () => {
    const draft = buildElectronicInvoicePreparationDraftV3(
      input({
        issuerProfile: null,
        tenant: {
          ...input().tenant,
          address: null,
          municipality: null,
        },
        invoice: {
          ...input().invoice,
          total: '119.0',
        },
        sourceIntegrityIssues: [
          {
            code: 'CUSTOMER_MASTER_NOT_FOUND_IN_TENANT',
            path: 'buyer.currentMasterSuggestions.customer',
          },
        ],
      }),
    );

    expect(draft.sourceIntegrity.status).toBe('REQUIRES_REVIEW');
    expect(draft.issuer.profile).toEqual({ status: 'NOT_CONFIGURED' });
    expect(draft.dates).toMatchObject({
      timeZone: null,
      timeZoneStatus: 'MISSING',
      preparationDate: null,
      catalogEvaluationDate: null,
      timeZoneSource: null,
    });
    expect(draft.pendingRequirements.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        'ISSUER_IDENTITY_FIELDS_REVIEW',
        'ISSUER_MUNICIPALITY_REFERENCE',
        'ISSUER_TAX_RESPONSIBILITY_MAPPING',
        'ISSUER_PROFILE_NOT_CONFIGURED',
        'FISCAL_TIME_ZONE',
        'SOURCE_DECIMAL_INVALID',
        'ISSUANCE_PRECONDITIONS',
      ]),
    );
  });

  it('is deterministic for identical source and preparation date, but changes across dates', () => {
    const first = buildElectronicInvoicePreparationDraftV3(input());
    const second = buildElectronicInvoicePreparationDraftV3(
      input({ preparedAt: new Date('2026-12-03T18:00:00.000Z') }),
    );

    expect(first.context.sourceHash).toMatch(/^[a-f0-9]{64}$/);
    expect(second.context.sourceHash).toBe(first.context.sourceHash);

    const nextDay = buildElectronicInvoicePreparationDraftV3(
      input({ preparedAt: new Date('2026-12-04T05:00:00.000Z') }),
    );
    expect(nextDay.context.sourceHash).not.toBe(first.context.sourceHash);
  });

  it('preserves historical source hashes when reference snapshot columns are null', () => {
    const legacyInput = input();
    const legacyLine = legacyInput.invoice.lines[0];
    const withNullSnapshotColumns = input({
      invoice: {
        ...legacyInput.invoice,
        lines: [
          {
            ...legacyLine,
            productServiceReferenceSnapshot: null,
            productServiceReferenceSelectionSource: null,
            productServiceReferenceCapturedAt: null,
          },
        ],
      },
    });

    const historicalDraft =
      buildElectronicInvoicePreparationDraftV3(legacyInput);
    const nullColumnsDraft = buildElectronicInvoicePreparationDraftV3(
      withNullSnapshotColumns,
    );

    expect(nullColumnsDraft.context.sourceHash).toBe(
      historicalDraft.context.sourceHash,
    );
    expect(nullColumnsDraft.lines[0].productServiceReference).toMatchObject({
      selectionSource: 'NOT_CAPTURED_HISTORICALLY',
      capturedAt: null,
      selection: null,
    });
    expect(nullColumnsDraft.lines[0].references.productService.status).toBe(
      'PENDING',
    );
  });

  it('exposes frozen product references as unverified and keeps the DIAN mapping pending', () => {
    const snapshot = createFiscalProductServiceReferenceSnapshot([
      { schemeId: '001', code: '12345678' },
      { schemeId: '010', code: '4006381333931' },
      { schemeId: '020', code: '0101210000' },
    ]);
    expect(snapshot.status).toBe('VALID');
    if (snapshot.status !== 'VALID') return;
    const base = input();
    const draft = buildElectronicInvoicePreparationDraftV3({
      ...base,
      invoice: {
        ...base.invoice,
        lines: [
          {
            ...base.invoice.lines[0],
            productServiceReferenceSnapshot: snapshot.selection,
            productServiceReferenceSelectionSource: 'PRODUCT_DEFAULT',
            productServiceReferenceCapturedAt: new Date(
              '2026-12-02T14:30:00.000Z',
            ),
          },
        ],
      },
    });

    expect(draft.lines[0].productServiceReference).toMatchObject({
      selectionSource: 'PRODUCT_DEFAULT',
      capturedAt: '2026-12-02T14:30:00.000Z',
      selection: snapshot.selection,
    });
    expect(
      draft.lines[0].productServiceReference?.selection?.references,
    ).toHaveLength(3);
    expect(draft.lines[0].references.productService.status).toBe('PENDING');
    const pendingReference = draft.pendingRequirements.find(
      (requirement) => requirement.code === 'PRODUCT_SERVICE_REFERENCE',
    );
    expect(pendingReference?.reason).toContain(
      'catalog version, and effective date are unverified',
    );
  });

  it('omits malformed snapshots from preparation while leaving the mapping pending', () => {
    const base = input();
    const draft = buildElectronicInvoicePreparationDraftV3({
      ...base,
      invoice: {
        ...base.invoice,
        lines: [
          {
            ...base.invoice.lines[0],
            productServiceReferenceSnapshot: {
              contractVersion: 'fiscal-product-service-reference-snapshot/v1',
              references: [{ schemeId: '010', code: 'not-a-gtin' }],
            },
            productServiceReferenceSelectionSource: 'PRODUCT_DEFAULT',
            productServiceReferenceCapturedAt: new Date(
              '2026-12-02T14:30:00.000Z',
            ),
          },
        ],
      },
    });

    expect(draft.lines[0].productServiceReference).toMatchObject({
      selectionSource: 'NOT_CAPTURED_HISTORICALLY',
      capturedAt: null,
      selection: null,
    });
    expect(draft.lines[0].references.productService.status).toBe('PENDING');
    const pendingReference = draft.pendingRequirements.find(
      (requirement) => requirement.code === 'PRODUCT_SERVICE_REFERENCE',
    );
    expect(pendingReference?.reason).toContain(
      'snapshot is invalid or inconsistent',
    );
  });
});
