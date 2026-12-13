import { renderToStaticMarkup } from 'react-dom/server';
import { useState } from 'react';
import type { PrivateIdentityReadState } from '@/features/auth/private-identity-read-state';
import type { AuthUser } from '@/types/auth';
import {
  ElectronicInvoicePreparationWorkspace,
  refreshElectronicInvoicePreparationAfterPersist,
} from './electronic-invoice-preparation-workspace';
import { useElectronicInvoicePreparationDraft } from '../hooks/use-electronic-invoice-preparation';
import { electronicInvoicePreparationDraftFixture } from '../test-fixtures/electronic-invoice-preparation-draft.fixture';
import { ElectronicInvoicePreparationApiError } from '../services/electronic-invoice-preparation-api';

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href as string} {...props}>
      {children}
    </a>
  ),
}));
jest.mock('react', () => ({
  ...jest.requireActual<typeof import('react')>('react'),
  useState: jest.fn(),
}));
jest.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: undefined, isLoading: false, isFetching: false, isError: false }),
  useMutation: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useQueryClient: () => ({ invalidateQueries: jest.fn().mockResolvedValue(undefined) }),
}));
jest.mock('../hooks/use-electronic-invoice-preparation', () => ({
  useElectronicInvoicePreparationDraft: jest.fn(),
}));

const preparationQuery = jest.mocked(useElectronicInvoicePreparationDraft);
const workspaceState = jest.mocked(useState);
const admin: AuthUser = {
  id: 'admin-synthetic-1',
  email: 'admin@example.test',
  rol: 'ADMIN',
  tenantId: 'tenant-synthetic-1',
};

function renderWorkspace(input: { user?: AuthUser; identityState?: PrivateIdentityReadState }) {
  return renderToStaticMarkup(
    <ElectronicInvoicePreparationWorkspace
      invoiceId="invoice-synthetic-1"
      user={input.user}
      identityState={input.identityState ?? 'ready'}
    />,
  );
}

describe('electronic invoice preparation administrative workspace', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    workspaceState.mockReturnValue(['', jest.fn()] as never);
    preparationQuery.mockReturnValue({
      data: undefined,
      error: null,
      isError: false,
      isFetching: false,
      isLoading: false,
      refetch: jest.fn(),
    } as never);
  });

  it('waits for the tenant-scoped draft history to refresh after persistence', async () => {
    const historyRefreshStarted = deferred<void>();
    const finishHistoryRefresh = deferred<void>();
    const refetchedDraft = { isError: false };
    const refetchDraft = jest.fn().mockResolvedValue(refetchedDraft);
    const invalidateQueries = jest.fn(({ queryKey }: { queryKey: readonly unknown[] }) => {
      if (queryKey[1] === 'preparation-draft-history') {
        historyRefreshStarted.resolve();
        return finishHistoryRefresh.promise;
      }
      return Promise.resolve();
    });
    const operation = refreshElectronicInvoicePreparationAfterPersist({
      refetchDraft,
      queryClient: { invalidateQueries } as never,
      identity: { tenantId: 'tenant-synthetic-1', userId: 'admin-synthetic-1' },
      invoiceId: 'invoice-synthetic-1',
      environment: 'HABILITACION',
    });

    await historyRefreshStarted.promise;
    expect(refetchDraft).toHaveBeenCalledTimes(1);
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: [
        'electronic-invoicing',
        'preparation-draft-history',
        'tenant-synthetic-1',
        'admin-synthetic-1',
        'invoice-synthetic-1',
        'HABILITACION',
      ],
    });
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: [
        'electronic-invoicing',
        'draft-tax-treatment-status',
        'tenant-synthetic-1',
        'admin-synthetic-1',
        'invoice-synthetic-1',
        'HABILITACION',
      ],
    });

    let refreshCompleted = false;
    void operation.then(() => {
      refreshCompleted = true;
    });
    await Promise.resolve();
    expect(refreshCompleted).toBe(false);

    finishHistoryRefresh.resolve();
    await expect(operation).resolves.toBe(refetchedDraft);
  });

  it('does not request or render private invoice data while identity is loading', () => {
    const markup = renderWorkspace({ user: admin, identityState: 'loading' });

    expect(markup).toContain('Verificando la sesión y la empresa activa');
    expect(markup).not.toContain('Factura interna SYNTH-001');
    expect(preparationQuery).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }));
  });

  it('denies a non-admin user before rendering invoice details', () => {
    const markup = renderWorkspace({
      user: { ...admin, id: 'operator-1', rol: 'OPERADOR' },
    });

    expect(markup).toContain('únicamente para usuarios administradores');
    expect(markup).not.toContain('Factura interna SYNTH-001');
    expect(preparationQuery).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }));
  });

  it('requires an explicit environment and does not choose a fiscal environment by default', () => {
    const markup = renderWorkspace({ user: admin });
    const queryInput = jest.mocked(preparationQuery).mock.calls[0][0];

    expect(markup).toContain('Seleccione un ambiente');
    expect(markup).toContain('No se asignará un ambiente por defecto');
    expect(markup).not.toContain('Factura interna SYNTH-001');
    expect(queryInput.environment).toBe('');
  });

  it('shows exact decimal amounts, unresolved fiscal references, and read-only authorization', () => {
    const draft = electronicInvoicePreparationDraftFixture();
    workspaceState.mockReturnValue(['HABILITACION', jest.fn()] as never);
    preparationQuery.mockReturnValue({
      data: draft,
      error: null,
      isError: false,
      isFetching: false,
      isLoading: false,
      refetch: jest.fn(),
    } as never);

    const markup = renderWorkspace({ user: admin });

    expect(markup).toContain('Estado de preparación: <strong>INCOMPLETE</strong>');
    expect(markup).toContain('<strong>NOT_AUTHORIZED</strong>');
    expect(markup).toContain('1.234.567,89');
    expect(markup).toContain('No disponible');
    expect(markup).toContain('Las reglas tributarias aplicables todavía no están aprobadas.');
    expect(markup).toContain('El contrato y el sandbox del proveedor no están verificados.');
    expect(markup).toMatch(/<button\b[^>]*disabled=""/i);
    expect(markup).not.toContain('Emitir factura fiscal');
    expect(markup).toContain('Tipo de persona congelado');
    expect(markup).toContain('No informado en la factura');
    expect(markup).toContain('No existe en el snapshot histórico');
    expect(markup).toContain('no reemplaza el tipo congelado en la factura');
    expect(markup).toContain('Candidato de tipo de persona');
    expect(draft.sideEffects.providerCalls).toBe(false);
  });

  it('shows frozen product references as company-entered and unverified', () => {
    const base = electronicInvoicePreparationDraftFixture();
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
    } as const;
    const draft = {
      ...base,
      lines: [
        {
          ...base.lines[0],
          productServiceReference: {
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
          },
        },
      ],
    } as typeof base;
    workspaceState.mockReturnValue(['HABILITACION', jest.fn()] as never);
    preparationQuery.mockReturnValue({
      data: draft,
      error: null,
      isError: false,
      isFetching: false,
      isLoading: false,
      refetch: jest.fn(),
    } as never);

    const markup = renderWorkspace({ user: admin });
    expect(markup).toContain('Estándar 001 (UNSPSC)');
    expect(markup).toContain('código <code>12345678</code>');
    expect(markup).toContain('agencia 10');
    expect(markup).toContain('Informadas por la empresa');
    expect(markup).toContain('pertenencia al catálogo y vigencia sin verificar');
  });

  it('blocks persistence until its API eligibility preconditions pass without blocking incomplete drafts', () => {
    workspaceState
      .mockReturnValueOnce(['HABILITACION', jest.fn()] as never)
      .mockReturnValueOnce([null, jest.fn()] as never)
      .mockReturnValueOnce([false, jest.fn()] as never)
      .mockReturnValueOnce([null, jest.fn()] as never)
      .mockReturnValueOnce([null, jest.fn()] as never)
      .mockReturnValueOnce([false, jest.fn()] as never)
      .mockReturnValue([null, jest.fn()] as never);
    const base = electronicInvoicePreparationDraftFixture();
    const resolvedCop = {
      status: 'RESOLVED',
      applicability: 'PREPARATION_DATE_ONLY',
      reference: {
        source: 'DIAN_FE_ANNEX',
        catalogId: 'DIAN_FE_CURRENCY',
        catalogVersion: '1.9',
        code: 'COP',
        label: 'Peso colombiano',
        validFrom: '2024-01-01',
      },
    } as const;
    const persistableIncompleteDraft = {
      ...base,
      eligibility: {
        ...base.eligibility,
        commercial: { status: 'ELIGIBLE', blockers: [] },
        fiscal: { status: 'NO_CONFLICTS', conflicts: [] },
        pendingOperationalConditions: ['MATIAS_CONTRACT_AND_SANDBOX_NOT_VERIFIED'],
      },
      totals: { ...base.totals, currency: resolvedCop },
      references: { ...base.references, currency: resolvedCop },
      dates: {
        ...base.dates,
        timeZone: 'America/Bogota',
        timeZoneStatus: 'VALID',
        timeZoneSource: {
          kind: 'ISSUER_PROFILE_ENVIRONMENT',
          profileId: 'issuer-profile-synthetic',
          environment: 'HABILITACION',
        },
        preparationDate: '2026-12-03',
        catalogEvaluationDate: '2026-12-03',
      },
    } as typeof base;
    preparationQuery.mockReturnValue({
      data: persistableIncompleteDraft,
      error: null,
      isError: false,
      isFetching: false,
      isLoading: false,
      refetch: jest.fn(),
    } as never);

    const issuedMarkup = renderWorkspace({ user: admin });
    expect(issuedMarkup).toContain('Guardar borrador incompleto');
    expect(issuedMarkup).toContain('no se asigna numeración');
    expect(issuedMarkup).toContain('Estado de preparación: <strong>INCOMPLETE</strong>');
    expect(issuedMarkup).not.toMatch(
      /<button\b(?=[^>]*disabled="")[^>]*>Guardar borrador incompleto<\/button>/i,
    );

    const missingTimeZone = {
      ...persistableIncompleteDraft,
      eligibility: {
        ...persistableIncompleteDraft.eligibility,
        fiscal: { status: 'NO_CONFLICTS', conflicts: [] },
      },
      totals: { ...persistableIncompleteDraft.totals, currency: base.totals.currency },
      references: { ...persistableIncompleteDraft.references, currency: base.references.currency },
      dates: {
        ...persistableIncompleteDraft.dates,
        timeZone: null,
        timeZoneStatus: 'MISSING',
        timeZoneSource: null,
        preparationDate: null,
        catalogEvaluationDate: null,
      },
    } as typeof base;
    workspaceState
      .mockReset()
      .mockReturnValueOnce(['HABILITACION', jest.fn()] as never)
      .mockReturnValueOnce([null, jest.fn()] as never)
      .mockReturnValueOnce([false, jest.fn()] as never)
      .mockReturnValueOnce([null, jest.fn()] as never)
      .mockReturnValueOnce([null, jest.fn()] as never)
      .mockReturnValueOnce([false, jest.fn()] as never)
      .mockReturnValue([null, jest.fn()] as never);
    preparationQuery.mockReturnValue({
      data: missingTimeZone,
      error: null,
      isError: false,
      isFetching: false,
      isLoading: false,
      refetch: jest.fn(),
    } as never);
    const blockedMarkup = renderWorkspace({ user: admin });
    expect(blockedMarkup).toMatch(
      /<button\b(?=[^>]*disabled="")[^>]*>Guardar borrador incompleto<\/button>/i,
    );
    expect(blockedMarkup).toContain(
      'Configure una zona horaria fiscal válida para evaluar la fecha local y resolver la moneda COP antes de guardar.',
    );
    expect(blockedMarkup).toContain('href="/facturacion/electronica"');

    const unissued = {
      ...base,
      source: { ...base.source, commercialStatus: 'DRAFT' as const },
    };
    workspaceState
      .mockReset()
      .mockReturnValueOnce(['HABILITACION', jest.fn()] as never)
      .mockReturnValueOnce([null, jest.fn()] as never)
      .mockReturnValue([null, jest.fn()] as never);
    preparationQuery.mockReturnValue({
      data: unissued,
      error: null,
      isError: false,
      isFetching: false,
      isLoading: false,
      refetch: jest.fn(),
    } as never);
    const draftMarkup = renderWorkspace({ user: admin });
    expect(draftMarkup).not.toContain('Guardar borrador incompleto');
  });

  it('shows literal issuer declarations separately from an explicitly selected pending candidate', () => {
    const base = electronicInvoicePreparationDraftFixture();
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
    const draft = {
      ...base,
      issuer: {
        ...base.issuer,
        profile: {
          status: 'DECLARED_NOT_VERIFIED',
          id: 'issuer-profile-synthetic',
          environment: 'HABILITACION',
          activeNumberingRangeCount: 0,
          taxResponsibilityEvidence: 'ADMIN_DECLARATION_NOT_OFFICIAL_RUT_VERIFICATION',
          declaredTaxResponsibilities: [
            {
              sourceValue: 'DECLARACION-SINTETICA',
              selectedReference: {
                declarationValue: 'DECLARACION-SINTETICA',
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
    workspaceState.mockReturnValue(['HABILITACION', jest.fn()] as never);
    preparationQuery.mockReturnValue({
      data: draft,
      error: null,
      isError: false,
      isFetching: false,
      isLoading: false,
      refetch: jest.fn(),
    } as never);

    const markup = renderWorkspace({ user: admin });

    expect(markup).toContain('Responsabilidades declaradas');
    expect(markup).toContain('Declaración literal: DECLARACION-SINTETICA');
    expect(markup).toContain('Candidato seleccionado: O-13 — Gran contribuyente');
    expect(markup).toContain('13.2.6.1 Responsabilidades fiscales.xlsx · Hoja1!B3');
    expect(markup).toContain('SHA-256 del workbook:');
    expect(markup).toContain('versión y vigencia no acreditadas');
    expect(markup).toContain('no verifica oficialmente el RUT');
    expect(markup).toContain('<strong>NOT_AUTHORIZED</strong>');
  });

  it('shows a resolved payment-form reference without authorizing fiscal issuance', () => {
    const sourceDraft = electronicInvoicePreparationDraftFixture();
    const draft = {
      ...sourceDraft,
      payment: {
        ...sourceDraft.payment,
        status: 'TERMS_DECLARED' as const,
        declaration: {
          id: 'declaration-synthetic-credit-1',
          revision: 1,
          paymentForm: 'CREDITO' as const,
          paymentDueDate: '2026-12-30',
          source: 'ADMIN_ATTESTATION_OF_SALE_TERMS' as const,
          captureStage: 'AFTER_BILLING_ISSUE' as const,
          legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1' as const,
          technicalReferenceVersion: 'FEV_1.9' as const,
          attestedTermsAtSale: true as const,
          actorType: 'HUMAN' as const,
          declaredAt: '2026-12-04T12:00:00.000Z',
          capturedAt: '2026-12-04T12:00:00.000Z',
        },
        formCatalogResolution: {
          status: 'RESOLVED' as const,
          applicability: 'PREPARATION_DATE_ONLY' as const,
          reference: {
            source: 'DIAN_FE_TOOLBOX',
            catalogId: 'DIAN_FE_PAYMENT_FORM' as const,
            catalogVersion: '1.9',
            code: '2',
            label: 'Crédito',
            validFrom: '2024-05-01',
          },
        },
        means: {
          ...sourceDraft.payment.means,
          declaration: null,
          reason:
            'La Resolución 227 limita el requisito de declarar el medio a contado, pero FAN03 del Anexo exige PaymentMeansCode; esa diferencia no está reconciliada y no se inventa un código.',
        },
      },
    };
    workspaceState.mockReturnValue(['HABILITACION', jest.fn()] as never);
    preparationQuery.mockReturnValue({
      data: draft,
      error: null,
      isError: false,
      isFetching: false,
      isLoading: false,
      refetch: jest.fn(),
    } as never);

    const markup = renderWorkspace({ user: admin });

    expect(markup).toContain('Referencia DIAN de forma de pago');
    expect(markup).toContain('Crédito (2), catálogo 1.9; aplica a la fecha de preparación.');
    expect(markup).toContain('Estado de preparación: <strong>INCOMPLETE</strong>');
    expect(markup).toContain('<strong>NOT_AUTHORIZED</strong>');
    expect(markup).toContain('Representación DIAN del medio (PaymentMeansCode)');
    expect(markup).toContain('no se inventa un código');
  });

  it('shows the commercial payment means separately from its resolved DIAN representation', () => {
    const sourceDraft = electronicInvoicePreparationDraftFixture();
    const draft = {
      ...sourceDraft,
      payment: {
        ...sourceDraft.payment,
        status: 'TERMS_DECLARED' as const,
        declaration: {
          id: 'declaration-synthetic-cash-1',
          revision: 1,
          paymentForm: 'CONTADO' as const,
          paymentDueDate: null,
          source: 'ADMIN_ATTESTATION_OF_SALE_TERMS' as const,
          captureStage: 'AFTER_BILLING_ISSUE' as const,
          legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1' as const,
          technicalReferenceVersion: 'FEV_1.9' as const,
          attestedTermsAtSale: true as const,
          actorType: 'HUMAN' as const,
          declaredAt: '2026-12-04T12:00:00.000Z',
          capturedAt: '2026-12-04T12:00:00.000Z',
        },
        formCatalogResolution: {
          status: 'RESOLVED' as const,
          applicability: 'PREPARATION_DATE_ONLY' as const,
          reference: {
            source: 'DIAN_FE_TOOLBOX',
            catalogId: 'DIAN_FE_PAYMENT_FORM' as const,
            catalogVersion: '1.9',
            code: '1',
            label: 'Contado',
            validFrom: '2024-05-01',
          },
        },
        means: {
          ...sourceDraft.payment.means,
          status: 'RESOLVED' as const,
          declaration: {
            value: 'CASH' as const,
            otherDescription: null,
            source: 'ADMIN_ATTESTATION_OF_SALE_TERMS' as const,
            captureStage: 'AFTER_BILLING_ISSUE' as const,
            legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1' as const,
            actorType: 'HUMAN' as const,
            declaredAt: '2026-12-04T12:00:00.000Z',
            capturedAt: '2026-12-04T12:00:00.000Z',
          },
          catalogResolution: {
            status: 'RESOLVED' as const,
            applicability: 'PREPARATION_DATE_ONLY' as const,
            reference: {
              source: 'DIAN_FE_TOOLBOX',
              catalogId: 'DIAN_FE_PAYMENT_MEANS' as const,
              catalogVersion: '1.9',
              code: '10',
              label: 'Efectivo',
              validFrom: '2024-05-01',
            },
          },
          reason: 'La categoría declarada tiene una equivalencia DIAN inequívoca.',
        },
      },
    };
    workspaceState.mockReturnValue(['HABILITACION', jest.fn()] as never);
    preparationQuery.mockReturnValue({
      data: draft,
      error: null,
      isError: false,
      isFetching: false,
      isLoading: false,
      refetch: jest.fn(),
    } as never);

    const markup = renderWorkspace({ user: admin });

    expect(markup).toContain('Medio declarado');
    expect(markup).toContain('<dd>Efectivo</dd>');
    expect(markup).toContain('Representación DIAN del medio (PaymentMeansCode)');
    expect(markup).toContain('Efectivo (10), catálogo 1.9; aplica a la fecha de preparación.');
    expect(markup).toContain('Estado de preparación: <strong>INCOMPLETE</strong>');
    expect(markup).toContain('<strong>NOT_AUTHORIZED</strong>');
    expect(draft.sideEffects.providerCalls).toBe(false);
  });

  it('explains a known Billing totals blocker instead of using a generic message', () => {
    const sourceDraft = electronicInvoicePreparationDraftFixture();
    const draft = {
      ...sourceDraft,
      eligibility: {
        ...sourceDraft.eligibility,
        commercial: {
          status: 'BLOCKED' as const,
          blockers: ['SOURCE_TOTALS_INCONSISTENT' as const],
        },
      },
    };
    workspaceState.mockReturnValue(['HABILITACION', jest.fn()] as never);
    preparationQuery.mockReturnValue({
      data: draft,
      error: null,
      isError: false,
      isFetching: false,
      isLoading: false,
      refetch: jest.fn(),
    } as never);

    const markup = renderWorkspace({ user: admin });

    expect(markup).toContain('Los totales de la factura interna no son consistentes.');
    expect(markup).not.toContain('Condición local que requiere revisión.');
  });

  it('explains buyer master mismatches without replacing or echoing identity values', () => {
    const sourceDraft = electronicInvoicePreparationDraftFixture();
    const draft = {
      ...sourceDraft,
      sourceIntegrity: {
        status: 'REQUIRES_REVIEW' as const,
        issues: [
          {
            code: 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT' as const,
            path: 'buyer.currentMasterSuggestions.customer.taxId',
          },
        ],
      },
    };
    workspaceState.mockReturnValue(['HABILITACION', jest.fn()] as never);
    preparationQuery.mockReturnValue({
      data: draft,
      error: null,
      isError: false,
      isFetching: false,
      isLoading: false,
      refetch: jest.fn(),
    } as never);

    const markup = renderWorkspace({ user: admin });

    expect(markup).toContain('Revisión de integridad del origen de la factura');
    expect(markup).toContain('El maestro actual difiere del dato congelado en la factura.');
    expect(markup).toContain('Campo: Identificación del cliente.');
    expect(markup).toContain('Los datos congelados de Billing se conservaron');
    expect(markup).not.toContain('900000002');
  });

  it('shows the frozen buyer person type, its source, and mutable master differences separately', () => {
    const sourceDraft = electronicInvoicePreparationDraftFixture();
    const draft = {
      ...sourceDraft,
      buyer: {
        ...sourceDraft.buyer,
        commercialSnapshot: {
          ...sourceDraft.buyer.commercialSnapshot,
          thirdParty: {
            ...sourceDraft.buyer.commercialSnapshot.thirdParty,
            personType: 'JURIDICA',
          },
        },
        currentMasterSuggestions: {
          ...sourceDraft.buyer.currentMasterSuggestions,
          thirdParty: {
            id: 'third-party-synthetic-1',
            legalName: 'Cliente sintético',
            commercialName: null,
            documentType: 'NIT',
            documentNumber: '900000001',
            verificationDigit: '1',
            personType: 'NATURAL',
            address: null,
            municipality: null,
            fiscalLocation: {
              address: null,
              municipality: null,
              catalogId: null,
              catalogVersion: null,
              capturedAt: null,
            },
          },
        },
        personType: {
          ...sourceDraft.buyer.personType,
          sourceValue: 'JURIDICA',
        },
      },
      sourceIntegrity: {
        status: 'REQUIRES_REVIEW' as const,
        issues: [
          {
            code: 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT' as const,
            path: 'buyer.currentMasterSuggestions.thirdParty.personType',
          },
        ],
      },
    };
    workspaceState.mockReturnValue(['HABILITACION', jest.fn()] as never);
    preparationQuery.mockReturnValue({
      data: draft,
      error: null,
      isError: false,
      isFetching: false,
      isLoading: false,
      refetch: jest.fn(),
    } as never);

    const markup = renderWorkspace({ user: admin });

    expect(markup).toContain('Tipo de persona congelado');
    expect(markup).toContain('JURIDICA');
    expect(markup).toContain('Tercero contable vinculado y validado al emitir esta factura.');
    expect(markup).toContain('Tipo de persona en el maestro actual (referencia mutable): NATURAL.');
    expect(markup).toContain('Campo: Tipo de persona del tercero.');
    expect(markup).not.toContain('Emitir factura fiscal');
    expect(markup).toContain('<strong>NOT_AUTHORIZED</strong>');
  });

  it('shows a safe retry state without exposing internal error details', () => {
    workspaceState.mockReturnValue(['HABILITACION', jest.fn()] as never);
    preparationQuery.mockReturnValue({
      data: undefined,
      error: new ElectronicInvoicePreparationApiError(500, 'error seguro'),
      isError: true,
      isFetching: false,
      isLoading: false,
      refetch: jest.fn(),
    } as never);

    const markup = renderWorkspace({ user: admin });

    expect(markup).toContain('No se pudo obtener la preparación fiscal.');
    expect(markup).toContain('Reintentar consulta');
    expect(markup).not.toContain('stack');
  });

  it('hides a previously loaded draft when the server revokes access', () => {
    workspaceState.mockReturnValue(['HABILITACION', jest.fn()] as never);
    preparationQuery.mockReturnValue({
      data: electronicInvoicePreparationDraftFixture(),
      error: new ElectronicInvoicePreparationApiError(403, 'Sin permiso'),
      isError: true,
      isFetching: false,
      isLoading: false,
      refetch: jest.fn(),
    } as never);

    const markup = renderWorkspace({ user: admin });

    expect(markup).toContain('Acceso no autorizado.');
    expect(markup).not.toContain('Factura interna SYNTH-001');
    expect(markup).not.toContain('1.234.567,89');
  });
});

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}
