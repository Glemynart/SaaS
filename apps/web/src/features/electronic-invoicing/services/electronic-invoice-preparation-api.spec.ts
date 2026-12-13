import { electronicInvoicePreparationDraftFixture } from '../test-fixtures/electronic-invoice-preparation-draft.fixture';
import {
  ElectronicInvoicePreparationApiError,
  electronicInvoicePreparationApiContract,
  getElectronicInvoicePreparationDraftHistory,
  getPreIssueElectronicInvoicePaymentTerms,
  getElectronicInvoicePreparationDraft,
  getDraftTaxTreatmentStatus,
  applyDraftLineTaxTreatment,
  persistElectronicInvoicePreparationDraft,
  replaceElectronicInvoicePreparationDraft,
  recordPreIssueElectronicInvoicePaymentTerms,
} from './electronic-invoice-preparation-api';

describe('electronic invoice preparation API client', () => {
  afterEach(() => jest.restoreAllMocks());

  it('accepts no catalog evaluation date only when the fiscal time zone is missing', () => {
    const draft = electronicInvoicePreparationDraftFixture();
    expect(electronicInvoicePreparationApiContract.isPreparationDraft(draft)).toBe(true);

    const inconsistent = structuredClone(draft) as unknown as {
      dates: { preparationDate: string | null; catalogEvaluationDate: string | null };
    };
    inconsistent.dates.preparationDate = '2026-12-03';
    inconsistent.dates.catalogEvaluationDate = '2026-12-03';

    expect(electronicInvoicePreparationApiContract.isPreparationDraft(inconsistent)).toBe(false);
  });

  it('requests the encoded invoice and explicit environment without browser caching', async () => {
    const draft = electronicInvoicePreparationDraftFixture();
    const expectedDraft = {
      ...draft,
      context: { ...draft.context, billingInvoiceId: 'invoice/a' },
    };
    const controller = new AbortController();
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => expectedDraft,
    } as Response);

    await expect(
      getElectronicInvoicePreparationDraft(
        'invoice/a',
        'HABILITACION',
        controller.signal,
        'tenant-synthetic-1',
      ),
    ).resolves.toEqual(expectedDraft);

    expect(fetch).toHaveBeenCalledWith(
      '/api/electronic-invoicing/invoices/invoice%2Fa/preparation-draft?environment=HABILITACION',
      { method: 'GET', cache: 'no-store', signal: controller.signal },
    );
  });

  it('persists only a validated incomplete draft receipt for the requested invoice and environment', async () => {
    const receipt = {
      contractVersion: 'electronic-invoice-persisted-preparation-draft/v1',
      id: 'fiscal-draft-1',
      billingInvoiceId: 'invoice-a',
      environment: 'HABILITACION',
      status: 'BORRADOR',
      preparationStatus: 'INCOMPLETE',
      billingSnapshotHash: 'b'.repeat(64),
      preparationHash: 'a'.repeat(64),
      createdAt: '2026-12-12T15:00:00.000Z',
      persistence: 'CREATED',
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      sideEffects: {
        ledgerEntriesCreated: false,
        numberingConsumed: false,
        transmissionsCreated: false,
        providerCalls: false,
      },
    };
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => receipt,
    } as Response);

    await expect(
      persistElectronicInvoicePreparationDraft('invoice-a', 'HABILITACION'),
    ).resolves.toEqual(receipt);
    expect(fetch).toHaveBeenCalledWith(
      '/api/electronic-invoicing/invoices/invoice-a/preparation-draft?environment=HABILITACION',
      { method: 'POST', cache: 'no-store' },
    );

    const invalid = { ...receipt, environment: 'PRODUCCION' };
    fetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => invalid } as Response);
    await expect(
      persistElectronicInvoicePreparationDraft('invoice-a', 'HABILITACION'),
    ).rejects.toThrow('no confirma un borrador fiscal persistido válido');
  });

  it('reads a validated snapshot-free revision history for the selected environment', async () => {
    const history = {
      contractVersion: 'electronic-invoice-preparation-draft-history/v1',
      billingInvoiceId: 'invoice/a',
      environment: 'HABILITACION',
      currentDraftId: 'draft-current',
      currentRevision: 2,
      canReplaceCurrent: true,
      replacementBlockers: [],
      revisions: [
        {
          revision: 1,
          draftId: 'draft-old',
          previousDraftId: null,
          action: 'CREATED',
          actorId: 'admin-a',
          reason: null,
          createdAt: '2026-12-13T10:00:00.000Z',
          isCurrent: false,
        },
        {
          revision: 2,
          draftId: 'draft-current',
          previousDraftId: 'draft-old',
          action: 'REPLACED',
          actorId: 'admin-a',
          reason: 'Actualizar datos',
          createdAt: '2026-12-13T10:10:00.000Z',
          isCurrent: true,
        },
      ],
    };
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => history,
    } as Response);
    const controller = new AbortController();

    await expect(
      getElectronicInvoicePreparationDraftHistory('invoice/a', 'HABILITACION', controller.signal),
    ).resolves.toEqual(history);
    expect(fetch).toHaveBeenCalledWith(
      '/api/electronic-invoicing/invoices/invoice%2Fa/preparation-draft/history?environment=HABILITACION',
      { method: 'GET', cache: 'no-store', signal: controller.signal },
    );
    fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ...history, environment: 'PRODUCCION' }),
    } as Response);
    await expect(
      getElectronicInvoicePreparationDraftHistory('invoice/a', 'HABILITACION'),
    ).rejects.toThrow('no corresponde a la factura y ambiente');
  });

  it('submits an explicit compare-and-swap reason and idempotency key', async () => {
    const input = {
      expectedCurrentDraftId: 'draft-old',
      reason: 'Actualizar contexto comercial capturado',
      idempotencyKey: '02b0ba45-ea99-42ad-a4df-8b3e25ea3702',
    };
    const receipt = {
      contractVersion: 'electronic-invoice-preparation-draft-replacement/v1',
      billingInvoiceId: 'invoice-a',
      environment: 'PRODUCCION',
      id: 'draft-next',
      replacedDraftId: 'draft-old',
      revision: 2,
      status: 'BORRADOR',
      reason: input.reason,
      createdAt: '2026-12-13T10:00:00.000Z',
      persistence: 'CREATED',
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      sideEffects: {
        ledgerEntriesCreated: false,
        numberingConsumed: false,
        transmissionsCreated: false,
        providerCalls: false,
      },
    };
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => receipt,
    } as Response);

    await expect(
      replaceElectronicInvoicePreparationDraft('invoice-a', 'PRODUCCION', input),
    ).resolves.toEqual(receipt);
    expect(fetch).toHaveBeenCalledWith(
      '/api/electronic-invoicing/invoices/invoice-a/preparation-draft/replace?environment=PRODUCCION',
      {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    );
    fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ...receipt, replacedDraftId: 'another-draft' }),
    } as Response);
    await expect(
      replaceElectronicInvoicePreparationDraft('invoice-a', 'PRODUCCION', input),
    ).rejects.toThrow('no confirma la sustitución solicitada');
  });

  it('accepts nullable source decimals without converting them to a fabricated value', () => {
    const draft = electronicInvoicePreparationDraftFixture();
    const nullableDraft = {
      ...draft,
      lines: [
        {
          ...draft.lines[0],
          quantity: null,
          unitPrice: null,
          commercialAmounts: {
            ...draft.lines[0].commercialAmounts,
            subtotal: null,
            taxes: null,
            taxRate: null,
          },
        },
      ],
      totals: { ...draft.totals, subtotal: null, taxes: null, total: null },
    };

    expect(electronicInvoicePreparationApiContract.isPreparationDraft(nullableDraft)).toBe(true);
  });

  it('requires a dated, versioned DANE reference for a frozen buyer municipality', () => {
    const valid = structuredClone(electronicInvoicePreparationDraftFixture());
    valid.buyer.fiscalLocationSnapshot = {
      source: 'BILLING_FROZEN_SNAPSHOT',
      address: 'Dirección fiscal declarada',
      municipality: {
        id: 'municipality-a',
        daneCode: '05001',
        name: 'Medellín',
        departmentDaneCode: '05',
        departmentName: 'Antioquia',
      },
      catalogId: 'DANE_DIVIPOLA_MGN_2025',
      catalogVersion: '2025',
      capturedAt: '2026-12-02T11:00:00.000Z',
    };
    expect(electronicInvoicePreparationApiContract.isPreparationDraft(valid)).toBe(true);

    const missingVersion = structuredClone(valid);
    missingVersion.buyer.fiscalLocationSnapshot.catalogVersion = null;
    const malformedCode = structuredClone(valid);
    malformedCode.buyer.fiscalLocationSnapshot.municipality!.daneCode = '5001';
    const undated = structuredClone(valid);
    undated.buyer.fiscalLocationSnapshot.capturedAt = null;

    expect(electronicInvoicePreparationApiContract.isPreparationDraft(missingVersion)).toBe(false);
    expect(electronicInvoicePreparationApiContract.isPreparationDraft(malformedCode)).toBe(false);
    expect(electronicInvoicePreparationApiContract.isPreparationDraft(undated)).toBe(false);
  });

  it('does not let historical absence conceal values and keeps inconsistent evidence inspectable', () => {
    const draft = structuredClone(electronicInvoicePreparationDraftFixture());
    draft.buyer.fiscalLocationSnapshot.address = 'Ubicación heredada sin captura';
    expect(electronicInvoicePreparationApiContract.isPreparationDraft(draft)).toBe(false);

    draft.buyer.fiscalLocationSnapshot.source = 'INCONSISTENT_SNAPSHOT';
    expect(electronicInvoicePreparationApiContract.isPreparationDraft(draft)).toBe(true);
  });

  it('rejects unknown catalog references and impossible issuance claims', () => {
    const valid = electronicInvoicePreparationDraftFixture();
    const unknownCatalog = structuredClone(valid) as unknown as {
      references: { documentType: { status: string; catalogId: string } };
    };
    unknownCatalog.references.documentType = {
      status: 'PENDING',
      catalogId: 'UNTRUSTED_CATALOG',
    };
    const authorized = structuredClone(valid) as unknown as {
      finalIssuanceAuthorization: string;
    };
    authorized.finalIssuanceAuthorization = 'AUTHORIZED';
    const sideEffect = structuredClone(valid) as unknown as {
      sideEffects: { providerCalls: boolean };
    };
    sideEffect.sideEffects.providerCalls = true;

    expect(electronicInvoicePreparationApiContract.isPreparationDraft(unknownCatalog)).toBe(false);
    expect(electronicInvoicePreparationApiContract.isPreparationDraft(authorized)).toBe(false);
    expect(electronicInvoicePreparationApiContract.isPreparationDraft(sideEffect)).toBe(false);
  });

  it('accepts the structured buyer master mismatch integrity issue', () => {
    const draft = electronicInvoicePreparationDraftFixture();
    const withBuyerMismatch = {
      ...draft,
      sourceIntegrity: {
        status: 'REQUIRES_REVIEW',
        issues: [
          {
            code: 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT',
            path: 'buyer.currentMasterSuggestions.customer.taxId',
          },
        ],
      },
    };

    expect(electronicInvoicePreparationApiContract.isPreparationDraft(withBuyerMismatch)).toBe(
      true,
    );
  });

  it('accepts an unmapped buyer identification type as pending review', () => {
    const draft = electronicInvoicePreparationDraftFixture();
    const withUnmappedType = {
      ...draft,
      buyer: {
        ...draft.buyer,
        documentType: {
          sourceValue: 'PC',
          resolution: {
            status: 'PENDING',
            catalogId: 'DIAN_FE_IDENTIFICATION_TYPE',
            source: 'INTERNAL_DOCUMENT_TYPE',
            catalogVersion: null,
            reason: 'INTERNAL_MAPPING_NOT_CURATED',
          },
        },
      },
    };

    expect(electronicInvoicePreparationApiContract.isPreparationDraft(withUnmappedType)).toBe(true);
  });

  it('accepts source-traced catalog candidates while keeping them unresolved', () => {
    const draft = electronicInvoicePreparationDraftFixture();
    const unitCandidate = {
      status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN',
      provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED',
      catalogId: 'DIAN_FE_UNIT_OF_MEASURE',
      source: 'DIAN_FE_TOOLBOX',
      catalogVersion: null,
      validFrom: null,
      sourceReleaseLabel: 'Caja de herramientas FE - V1.9 - (v2026-2)',
      sourceArchiveSha256: '868bc7ac184f646b47a61e2b3a978c0c195fc958e8ec7b54e95010717aa477e5',
      sourceWorkbookPath: 'Anexo técnico/Tablas referenciadas/13.3.6 UnitCode.xlsx',
      sourceWorkbookSha256: '64600b5f43e79b80e41f1b23f2f906e316b47e2aa8325a24f0fcbfc962656770',
      worksheet: 'Hoja1',
      sourceCell: 'F3',
      verifiedAt: '2026-12-04',
      code: 'HUR',
      label: 'Hora',
    };
    const formCandidate = {
      ...unitCandidate,
      catalogId: 'DIAN_FE_PAYMENT_FORM',
      sourceWorkbookPath: 'Anexo técnico/Tablas referenciadas/13.3.4.1 PaymentMeans ID.xlsx',
      sourceWorkbookSha256: 'c21d2095f77defade00d98bf730e0e9b695111bc38fa303e5cf749cb45e89da8',
      sourceCell: 'B5',
      code: '1',
      label: 'Contado',
    };
    const candidateDraft = {
      ...draft,
      lines: [
        {
          ...draft.lines[0],
          unitSnapshots: {
            commercial: {
              value: 'Caja de 6',
              source: 'PRODUCT_DEFAULT',
              capturedAt: '2026-12-04T12:00:00.000Z',
            },
            fiscal: {
              code: 'HUR',
              label: 'Hora',
              source: 'PRODUCT_DEFAULT',
              capturedAt: '2026-12-04T12:00:00.000Z',
            },
          },
          references: {
            ...draft.lines[0].references,
            unitOfMeasure: {
              status: 'PENDING',
              catalogId: 'DIAN_FE_UNIT_OF_MEASURE',
              source: 'DIAN_FE_TOOLBOX',
              catalogVersion: null,
              reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
              candidate: unitCandidate,
            },
          },
        },
      ],
      payment: {
        ...draft.payment,
        status: 'TERMS_DECLARED',
        declaration: {
          id: 'declaration-synthetic-1',
          revision: 1,
          paymentForm: 'CONTADO',
          paymentDueDate: null,
          source: 'ADMIN_ATTESTATION_OF_SALE_TERMS',
          captureStage: 'AFTER_BILLING_ISSUE',
          legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
          technicalReferenceVersion: 'FEV_1.9',
          attestedTermsAtSale: true,
          actorType: 'HUMAN',
          declaredAt: '2026-12-04T12:00:00.000Z',
          capturedAt: '2026-12-04T12:00:00.000Z',
        },
        formCatalogResolution: {
          status: 'PENDING',
          catalogId: 'DIAN_FE_PAYMENT_FORM',
          source: 'DIAN_FE_TOOLBOX',
          catalogVersion: null,
          reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
          candidate: formCandidate,
        },
        means: {
          ...draft.payment.means,
          declaration: {
            value: 'CASH',
            otherDescription: null,
            source: 'ADMIN_ATTESTATION_OF_SALE_TERMS',
            captureStage: 'AFTER_BILLING_ISSUE',
            legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
            actorType: 'HUMAN',
            declaredAt: '2026-12-04T12:00:00.000Z',
            capturedAt: '2026-12-04T12:00:00.000Z',
          },
          status: 'RESOLVED',
          catalogVersion: '1.9',
          catalogResolution: {
            status: 'RESOLVED',
            applicability: 'PREPARATION_DATE_ONLY',
            reference: {
              source: 'DIAN_FE_TOOLBOX',
              catalogId: 'DIAN_FE_PAYMENT_MEANS',
              catalogVersion: '1.9',
              code: '10',
              label: 'Efectivo',
              validFrom: '2024-05-01',
            },
          },
          sourceReleaseLabel: 'Caja de herramientas FE - V1.9 - (v2026-2)',
        },
      },
    };

    const unitCandidateDraft = {
      ...draft,
      lines: candidateDraft.lines,
    };
    expect(electronicInvoicePreparationApiContract.isPreparationDraft(unitCandidateDraft)).toBe(
      true,
    );
    const paymentCandidateDraft = {
      ...draft,
      payment: candidateDraft.payment,
    };
    const versionedTransferCandidate = {
      ...formCandidate,
      status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_WITH_CATALOG_VALIDITY',
      catalogId: 'DIAN_FE_PAYMENT_MEANS',
      catalogVersion: '1.9',
      validFrom: '2024-05-01',
      sourceWorkbookPath: 'Anexo técnico/Tablas referenciadas/13.3.4.2 PaymentMeansCode.xlsx',
      sourceWorkbookSha256: 'c085486ff9b939d97e72276a4323126f8c462f74f6f7b3aca1ea3fc1b9f291e1',
      sourceCell: 'D4',
      code: '47',
      label: 'Transferencia Débito Bancaria',
      authorityReference: 'Anexo Técnico FEV 1.9 §13.2.8.4.2',
    };
    const secondVersionedTransferCandidate = {
      ...versionedTransferCandidate,
      code: '45',
      label: 'Transferencia Crédito Bancario',
      sourceCell: 'D22',
    };
    const unresolvedTransferCandidateDraft = {
      ...draft,
      payment: {
        ...candidateDraft.payment,
        means: {
          ...candidateDraft.payment.means,
          status: 'UNRESOLVED',
          catalogVersion: '1.9',
          catalogResolution: {
            status: 'PENDING',
            catalogId: 'DIAN_FE_PAYMENT_MEANS',
            source: 'DIAN_FE_TOOLBOX',
            catalogVersion: '1.9',
            reason: 'SOURCE_CODE_AMBIGUOUS',
            candidates: [versionedTransferCandidate, secondVersionedTransferCandidate],
          },
        },
      },
    };
    expect(
      electronicInvoicePreparationApiContract.isPreparationDraft({
        ...draft,
        payment: {
          ...candidateDraft.payment,
          formCatalogResolution: null,
        },
      }),
    ).toBe(true);
    expect(
      electronicInvoicePreparationApiContract.isPreparationDraft({
        ...draft,
        payment: {
          ...candidateDraft.payment,
          means: {
            ...candidateDraft.payment.means,
            candidates: [],
          },
        },
      }),
    ).toBe(true);
    expect(electronicInvoicePreparationApiContract.isPreparationDraft(paymentCandidateDraft)).toBe(
      true,
    );
    expect(
      electronicInvoicePreparationApiContract.isPreparationDraft(unresolvedTransferCandidateDraft),
    ).toBe(true);
    expect(electronicInvoicePreparationApiContract.isPreparationDraft(candidateDraft)).toBe(true);

    const invalidCandidateDraft = {
      ...candidateDraft,
      lines: [
        {
          ...candidateDraft.lines[0],
          references: {
            ...candidateDraft.lines[0].references,
            unitOfMeasure: {
              ...candidateDraft.lines[0].references.unitOfMeasure,
              candidate: { ...unitCandidate, sourceWorkbookSha256: 'not-a-sha256' },
            },
          },
        },
      ],
    };
    expect(electronicInvoicePreparationApiContract.isPreparationDraft(invalidCandidateDraft)).toBe(
      false,
    );

    expect(
      electronicInvoicePreparationApiContract.isPreparationDraft({
        ...candidateDraft,
        lines: [
          {
            ...candidateDraft.lines[0],
            unitSnapshots: {
              ...candidateDraft.lines[0].unitSnapshots,
              fiscal: {
                ...candidateDraft.lines[0].unitSnapshots.fiscal,
                source: 'PRODUCT_DEFAULT',
                capturedAt: null,
              },
            },
          },
        ],
      }),
    ).toBe(false);
  });

  it('validates frozen product references as company-entered and still unverified', () => {
    const draft = structuredClone(electronicInvoicePreparationDraftFixture());
    const schemeCandidate = {
      status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN',
      provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED',
      catalogId: 'DIAN_FE_PRODUCT_SCHEME',
      source: 'DIAN_FE_TOOLBOX',
      catalogVersion: null,
      validFrom: null,
      sourceReleaseLabel: 'Caja de herramientas FE - V1.9 - (v2026-2)',
      sourceArchiveSha256: 'a'.repeat(64),
      sourceWorkbookPath: '13.3.5 Productos schemeID schemeName schemeAgencyID.xlsx',
      sourceWorkbookSha256: 'b'.repeat(64),
      worksheet: 'Hoja1',
      sourceCell: 'B3',
      sourceFields: [{ name: 'schemeAgencyID', sourceCell: 'D3', value: '10' }],
      verifiedAt: '2026-12-04',
      code: '001',
      label: 'UNSPSC',
    };
    draft.lines[0].productServiceReference = {
      selectionSource: 'PRODUCT_DEFAULT',
      capturedAt: '2026-12-12T15:00:00.000Z',
      selection: {
        contractVersion: 'fiscal-product-service-reference-snapshot/v1',
        references: [
          {
            schemeId: '001',
            schemeName: 'UNSPSC',
            schemeAgencyId: '10',
            schemeCandidate,
            schemeVersion: null,
            schemeValidFrom: null,
            code: '12345678',
            codeSource: 'TENANT_ASSERTED',
            codeCatalogVersion: null,
            codeValidFrom: null,
            codeValidation: 'UNSPSC_SHAPE_ONLY',
          },
        ],
      },
    };

    expect(electronicInvoicePreparationApiContract.isPreparationDraft(draft)).toBe(true);

    const invalid = structuredClone(draft);
    invalid.lines[0].productServiceReference!.selection!.references[0].schemeAgencyId = '999';
    expect(electronicInvoicePreparationApiContract.isPreparationDraft(invalid)).toBe(false);
  });

  it('validates issuer responsibility candidate provenance without treating it as a verified RUT mapping', () => {
    const draft = electronicInvoicePreparationDraftFixture();
    const candidate = {
      status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN',
      provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED',
      catalogId: 'DIAN_FE_TAX_RESPONSIBILITY',
      source: 'DIAN_FE_TOOLBOX',
      catalogVersion: null,
      validFrom: null,
      sourceReleaseLabel: 'Caja de herramientas FE - V1.9 - (v2026-2)',
      sourceArchiveSha256: 'a'.repeat(64),
      sourceWorkbookPath: '13.2.6.1 Responsabilidades fiscales.xlsx',
      sourceWorkbookSha256: 'b'.repeat(64),
      worksheet: 'Hoja1',
      sourceCell: 'B3',
      verifiedAt: '2026-12-04',
      code: 'O-13',
      label: 'Gran contribuyente',
    } as const;
    const configured = {
      ...draft,
      issuer: {
        ...draft.issuer,
        profile: {
          status: 'DECLARED_NOT_VERIFIED',
          id: 'issuer-profile-a',
          environment: 'PRODUCCION',
          activeNumberingRangeCount: 0,
          taxResponsibilityEvidence: 'ADMIN_DECLARATION_NOT_OFFICIAL_RUT_VERIFICATION',
          declaredTaxResponsibilities: [
            {
              sourceValue: 'O-13',
              selectedReference: {
                declarationValue: 'O-13',
                selectionSource: 'ADMIN_EXPLICIT_CANDIDATE_SELECTION',
                selectedAt: '2026-12-11T12:00:00.000Z',
                candidate,
              },
              resolution: {
                status: 'PENDING',
                catalogId: 'DIAN_FE_TAX_RESPONSIBILITY',
                source: 'DIAN_FE_TOOLBOX',
                catalogVersion: null,
                reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
                candidate,
              },
            },
          ],
        },
      },
    };

    expect(electronicInvoicePreparationApiContract.isPreparationDraft(configured)).toBe(true);

    const invalidSelection = structuredClone(configured);
    invalidSelection.issuer.profile.declaredTaxResponsibilities[0].selectedReference.selectedAt =
      'not-a-date';
    expect(electronicInvoicePreparationApiContract.isPreparationDraft(invalidSelection)).toBe(
      false,
    );
  });

  it('continues to accept a pre-extension v3 issuer profile without optional responsibility provenance fields', () => {
    const draft = electronicInvoicePreparationDraftFixture();
    const legacy = {
      ...draft,
      issuer: {
        ...draft.issuer,
        profile: {
          status: 'DECLARED_NOT_VERIFIED',
          id: 'issuer-profile-legacy',
          environment: 'PRODUCCION',
          activeNumberingRangeCount: 0,
          declaredTaxResponsibilities: [
            {
              sourceValue: 'O-13',
              resolution: {
                status: 'PENDING',
                catalogId: 'DIAN_FE_TAX_RESPONSIBILITY',
                source: 'ISSUER_PROFILE_DECLARATION',
                catalogVersion: null,
                reason: 'INTERNAL_MAPPING_NOT_CURATED',
              },
            },
          ],
        },
      },
    };

    expect(electronicInvoicePreparationApiContract.isPreparationDraft(legacy)).toBe(true);
  });

  it('accepts a resolved payment-form reference while keeping payment means separate', () => {
    const draft = electronicInvoicePreparationDraftFixture();
    const withResolvedForm = {
      ...draft,
      payment: {
        ...draft.payment,
        status: 'TERMS_DECLARED',
        declaration: {
          id: 'declaration-synthetic-credit-1',
          revision: 1,
          paymentForm: 'CREDITO',
          paymentDueDate: '2026-12-30',
          source: 'ADMIN_ATTESTATION_OF_SALE_TERMS',
          captureStage: 'AFTER_BILLING_ISSUE',
          legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
          technicalReferenceVersion: 'FEV_1.9',
          attestedTermsAtSale: true,
          actorType: 'HUMAN',
          declaredAt: '2026-12-04T12:00:00.000Z',
          capturedAt: '2026-12-04T12:00:00.000Z',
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
          },
        },
        means: {
          ...draft.payment.means,
          declaration: null,
        },
      },
    };

    expect(electronicInvoicePreparationApiContract.isPreparationDraft(withResolvedForm)).toBe(true);
    expect(
      electronicInvoicePreparationApiContract.isPreparationDraft({
        ...withResolvedForm,
        payment: {
          ...withResolvedForm.payment,
          formCatalogResolution: {
            ...withResolvedForm.payment.formCatalogResolution,
            reference: {
              ...withResolvedForm.payment.formCatalogResolution.reference,
              catalogId: 'DIAN_FE_PAYMENT_MEANS',
            },
          },
        },
      }),
    ).toBe(false);
  });

  it('rejects a valid-looking draft for another invoice, environment, or tenant', async () => {
    const draft = electronicInvoicePreparationDraftFixture();
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => draft,
    } as Response);

    await expect(
      getElectronicInvoicePreparationDraft(
        'invoice-other',
        'HABILITACION',
        undefined,
        'tenant-synthetic-1',
      ),
    ).rejects.toThrow('no cumple el contrato v2');
    await expect(
      getElectronicInvoicePreparationDraft(
        'invoice-synthetic-1',
        'PRODUCCION',
        undefined,
        'tenant-synthetic-1',
      ),
    ).rejects.toThrow('no cumple el contrato v2');
    await expect(
      getElectronicInvoicePreparationDraft(
        'invoice-synthetic-1',
        'HABILITACION',
        undefined,
        'tenant-other',
      ),
    ).rejects.toThrow('no cumple el contrato v2');
  });

  it('maps API failures to safe messages without exposing response bodies', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ message: 'sensitive internal diagnostic' }),
    } as Response);

    await expect(getElectronicInvoicePreparationDraft('invoice-1', 'PRODUCCION')).rejects.toEqual(
      expect.objectContaining<ElectronicInvoicePreparationApiError>({
        status: 403,
        message: 'Su usuario no tiene permiso para consultar esta preparación.',
      }),
    );
  });

  it('reports transport failures without leaking implementation details', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('private transport detail'));

    await expect(getElectronicInvoicePreparationDraft('invoice-1', 'HABILITACION')).rejects.toThrow(
      'No se pudo conectar con la preparación fiscal. Intente de nuevo.',
    );
  });

  it('loads a pre-issue capture through the private no-store API contract', async () => {
    const declaration = {
      id: 'declaration-synthetic-2',
      billingInvoiceId: 'invoice-synthetic-1',
      revision: 1,
      paymentForm: 'CREDITO',
      paymentDueDate: '2026-12-20',
      paymentMeans: null,
      otherPaymentMeansDescription: null,
      technicalPaymentMeansCode: null,
      source: 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS',
      captureStage: 'BEFORE_BILLING_ISSUE',
      legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
      technicalReferenceVersion: 'FEV_1.9',
      attestedTermsAtSale: true,
      actorType: 'HUMAN',
      declaredAt: '2026-12-04T12:00:00.000Z',
      capturedAt: '2026-12-04T12:00:00.000Z',
      idempotentReplay: false,
    };
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => declaration,
    } as Response);

    await expect(getPreIssueElectronicInvoicePaymentTerms('invoice-synthetic-1')).resolves.toEqual(
      declaration,
    );
    expect(fetch).toHaveBeenCalledWith(
      '/api/electronic-invoicing/invoices/invoice-synthetic-1/payment-declaration/pre-issue',
      { method: 'GET', cache: 'no-store', signal: undefined },
    );
  });

  it('rejects mismatched pre-issue source/stage responses and preserves request idempotency data', async () => {
    const declaration = {
      id: 'declaration-synthetic-2',
      billingInvoiceId: 'invoice-synthetic-1',
      revision: 1,
      paymentForm: 'CONTADO',
      paymentDueDate: null,
      paymentMeans: 'CASH',
      otherPaymentMeansDescription: null,
      technicalPaymentMeansCode: null,
      source: 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS',
      captureStage: 'AFTER_BILLING_ISSUE',
      legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
      technicalReferenceVersion: 'FEV_1.9',
      attestedTermsAtSale: true,
      actorType: 'HUMAN',
      declaredAt: '2026-12-04T12:00:00.000Z',
      capturedAt: '2026-12-04T12:00:00.000Z',
      idempotentReplay: false,
    };
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => declaration,
    } as Response);
    const input = {
      paymentForm: 'CONTADO' as const,
      paymentMeans: 'CASH' as const,
      expectedRevision: 0,
      idempotencyKey: '3efc66dc-f5e1-42ba-9df4-c9b926c85bfa',
      attestsTermsAtSale: true as const,
    };

    await expect(
      recordPreIssueElectronicInvoicePaymentTerms('invoice-synthetic-1', input),
    ).rejects.toThrow('no confirma una captura previa válida');
    expect(fetch).toHaveBeenCalledWith(
      '/api/electronic-invoicing/invoices/invoice-synthetic-1/payment-declaration/pre-issue',
      {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    );
  });

  it('reads only the requested persisted tax-treatment status without caching', async () => {
    const status = {
      contractVersion: 'electronic-invoice-preparation-line-tax-treatment/v1',
      billingInvoiceId: 'invoice-synthetic-1',
      environment: 'HABILITACION',
      draftStatus: 'PERSISTED',
      preparationStatus: 'INCOMPLETE',
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      access: { canConsult: true, canApply: true },
      lines: [],
    };
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => status,
    } as Response);

    await expect(
      getDraftTaxTreatmentStatus('invoice-synthetic-1', 'HABILITACION'),
    ).resolves.toEqual(status);
    expect(fetch).toHaveBeenCalledWith(
      '/api/electronic-invoicing/invoices/invoice-synthetic-1/preparation-draft/tax-treatment-status?environment=HABILITACION',
      { method: 'GET', cache: 'no-store' },
    );
  });

  it('submits an explicit decision, evidence and date and validates the receipt', async () => {
    const input = {
      decisionId: 'decision-synthetic-1',
      applicabilityEvidenceId: 'evidence-synthetic-1',
      applicableOn: '2026-12-10',
    };
    const receipt = {
      id: 'snapshot-synthetic-1',
      snapshotHash: 'f'.repeat(64),
      idempotentReplay: false,
    };
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => receipt,
    } as Response);

    await expect(applyDraftLineTaxTreatment('line-synthetic-1', input)).resolves.toEqual(receipt);
    expect(fetch).toHaveBeenCalledWith(
      '/api/electronic-invoicing/lines/line-synthetic-1/tax-treatment-snapshot',
      {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    );
  });
});
