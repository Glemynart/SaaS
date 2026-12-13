'use client';

import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { ElectronicInvoicePreparationDraftV3, FiscalDecimalV2 } from '@saas/types';
import { Button } from '@/components/ui/button';
import {
  FISCAL_PAYMENT_MEANS_DECLARATION_VALUES,
  type FiscalPaymentMeansDeclaration,
} from '@saas/types';
import type { PrivateIdentityReadState } from '@/features/auth/private-identity-read-state';
import { getUserFacingError } from '@/lib/error-message';
import type { AuthUser } from '@/types/auth';
import { useProductTaxDeclarations } from '@/features/billing/hooks/use-product-tax-declarations';
import type { ProductTaxDecisionRecord } from '@/features/billing/services/product-tax-declarations-api';
import {
  useElectronicInvoicePreparationDraft,
  type PreparationDraftIdentity,
} from '../hooks/use-electronic-invoice-preparation';
import {
  ElectronicInvoicePreparationApiError,
  recordElectronicInvoicePaymentTerms,
  persistElectronicInvoicePreparationDraft,
  getElectronicInvoicePreparationDraftHistory,
  replaceElectronicInvoicePreparationDraft,
  applyDraftLineTaxTreatment,
  getDraftTaxTreatmentStatus,
  type RecordFiscalPaymentTermsInput,
  type PreparationEnvironment,
} from '../services/electronic-invoice-preparation-api';

const requirementLabels: Record<string, string> = {
  ISSUER_IDENTITY_FIELDS_REVIEW: 'Revisar los datos fiscales de la empresa emisora.',
  ISSUER_PROFILE_NOT_CONFIGURED: 'Configurar el perfil para el ambiente seleccionado.',
  ISSUER_IDENTIFICATION_TYPE_MAPPING:
    'Verificar la referencia del tipo de identificación del emisor.',
  ISSUER_MUNICIPALITY_REFERENCE: 'Verificar la referencia oficial del municipio del emisor.',
  BUYER_FISCAL_LOCATION_REQUIRED:
    'La factura no conserva una ubicación fiscal declarada del adquirente; los datos actuales no se usan como sustituto histórico.',
  BUYER_MUNICIPALITY_REFERENCE:
    'La referencia municipal DANE está conservada, pero su equivalencia y vigencia DIAN siguen pendientes.',
  ISSUER_TAX_RESPONSIBILITY_MAPPING: 'Verificar las responsabilidades tributarias declaradas.',
  BUYER_IDENTIFICATION_TYPE_MAPPING: 'Verificar la identificación congelada del adquirente.',
  BUYER_PERSON_TYPE_MAPPING:
    'Verificar el tipo de persona congelado del adquirente; el candidato DIAN sigue pendiente.',
  UNIT_OF_MEASURE_REFERENCE: 'Definir y verificar la unidad de medida fiscal de cada línea.',
  PRODUCT_SERVICE_REFERENCE: 'Definir y verificar la referencia fiscal del producto o servicio.',
  TAX_CLASSIFICATION: 'Definir la clasificación fiscal; la tasa comercial no la sustituye.',
  PAYMENT_DECLARATION: 'Falta una declaración fiscal explícita de la forma de pago.',
  FISCAL_ISSUE_INSTANT: 'Falta definir el instante fiscal de expedición.',
  FISCAL_TIME_ZONE: 'Falta definir la zona horaria fiscal aplicable.',
  NUMBERING_REVALIDATION:
    'La numeración debe revalidarse y reservarse en el futuro flujo autorizado.',
  ISSUANCE_PRECONDITIONS: 'Una condición de origen requiere revisión antes de continuar.',
  SOURCE_DECIMAL_INVALID: 'Un importe de origen no puede representarse con la escala esperada.',
  DIAN_TAX_RULES_NOT_APPROVED: 'Las reglas tributarias aplicables todavía no están aprobadas.',
  PAYMENT_TERMS_MAPPING_NOT_VERIFIED:
    'La equivalencia técnica de la forma y el plazo de pago no está verificada.',
  PAYMENT_MEANS_CODE_MAPPING_NOT_VERIFIED:
    'La categoría declarada no tiene todavía un código DIAN verificado.',
  NUMBERING_REJECTION_POLICY_NOT_APPROVED:
    'La política de numeración ante rechazos está pendiente.',
  MATIAS_CONTRACT_AND_SANDBOX_NOT_VERIFIED:
    'El contrato y el sandbox del proveedor no están verificados.',
  PRIVATE_EVIDENCE_AND_RETENTION_NOT_VERIFIED:
    'El almacenamiento privado y la retención de evidencias no están verificados.',
  ISSUER_CONFIGURATION_AND_CREDENTIALS_NOT_VERIFIED:
    'La configuración operativa del emisor no está verificada.',
};

const sourceIntegrityLabels: Record<string, string> = {
  CUSTOMER_MASTER_NOT_FOUND_IN_TENANT:
    'No se encontró el maestro de cliente dentro de la empresa activa.',
  THIRD_PARTY_MASTER_NOT_FOUND_IN_TENANT:
    'No se encontró el maestro de tercero dentro de la empresa activa.',
  BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT:
    'El maestro actual difiere del dato congelado en la factura.',
  BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT:
    'La ubicación fiscal actual del tercero difiere de la que quedó congelada en la factura.',
  BUYER_FISCAL_LOCATION_SNAPSHOT_INVALID:
    'La ubicación fiscal congelada no tiene una procedencia o fecha de captura consistente.',
  BILLING_STATUS_CHANGED_DURING_PREPARATION:
    'El estado de la factura cambió durante la preparación; vuelva a consultar.',
};

const sourceIntegrityPathLabels: Record<string, string> = {
  'buyer.currentMasterSuggestions.customer.legalName': 'Razón social del cliente',
  'buyer.currentMasterSuggestions.customer.taxId': 'Identificación del cliente',
  'buyer.currentMasterSuggestions.thirdParty.legalName': 'Nombre del tercero',
  'buyer.currentMasterSuggestions.thirdParty.documentType': 'Tipo de documento del tercero',
  'buyer.currentMasterSuggestions.thirdParty.personType': 'Tipo de persona del tercero',
  'buyer.currentMasterSuggestions.thirdParty.documentNumber': 'Número de documento del tercero',
  'buyer.currentMasterSuggestions.thirdParty.verificationDigit':
    'Dígito de verificación del tercero',
  'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.address':
    'Dirección fiscal declarada actual',
  'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.municipalityCode':
    'Código DANE del municipio fiscal actual',
  'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.departmentCode':
    'Código DANE del departamento fiscal actual',
};

const eligibilityBlockerLabels: Record<string, string> = {
  SOURCE_STATUS_DRAFT: 'La factura interna todavía es un borrador.',
  SOURCE_STATUS_CANCELLED: 'La factura interna está cancelada.',
  SOURCE_IDENTITY_SNAPSHOT_INCOMPLETE: 'Faltan datos históricos de identidad del tercero.',
  SOURCE_HAS_NO_LINES: 'La factura interna no tiene líneas.',
  SOURCE_LINE_TAX_SNAPSHOT_INCOMPLETE: 'Faltan datos tributarios históricos en una línea.',
  SOURCE_TOTALS_INCONSISTENT: 'Los totales de la factura interna no son consistentes.',
  FISCAL_DOCUMENT_ALREADY_ACCEPTED:
    'Ya existe un resultado fiscal aceptado que requiere conciliación.',
  FISCAL_TRANSMISSION_ACTIVE: 'Hay una transmisión fiscal activa.',
  FISCAL_RECONCILIATION_PENDING: 'Hay una conciliación fiscal pendiente.',
  FISCAL_OUTCOME_AMBIGUOUS: 'El resultado fiscal anterior es ambiguo.',
  FISCAL_REJECTION_HISTORY_REQUIRES_REVIEW: 'El historial de rechazos requiere revisión.',
  FISCAL_TECHNICAL_FAILURE_REQUIRES_REVIEW: 'Un fallo técnico anterior requiere revisión.',
  FISCAL_DOCUMENT_HISTORY_REQUIRES_REVIEW: 'El historial del documento requiere revisión.',
  FISCAL_DOCUMENT_RESULT_STATE_MISMATCH: 'El estado fiscal y su resultado no coinciden.',
  FISCAL_TENANT_ORIGIN_MISMATCH: 'La empresa u origen fiscal no coincide.',
};

const paymentMeansLabels: Record<FiscalPaymentMeansDeclaration, string> = {
  CASH: 'Efectivo',
  CREDIT_CARD: 'Tarjeta crédito',
  DEBIT_CARD: 'Tarjeta débito',
  ELECTRONIC_TRANSFER: 'Transferencia electrónica',
  OTHER: 'Otro medio aplicable',
};

function formatFiscalDecimal(value: FiscalDecimalV2 | null): string {
  if (value === null) return 'No disponible';
  const coefficient = BigInt(value.coefficient);
  const negative = coefficient < BigInt(0);
  const digits = (negative ? -coefficient : coefficient).toString().padStart(value.scale + 1, '0');
  const wholeDigits = value.scale ? digits.slice(0, -value.scale) : digits;
  const fraction = value.scale ? digits.slice(-value.scale) : '';
  const whole = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 }).format(
    BigInt(wholeDigits || '0'),
  );
  return `${negative ? '-' : ''}${whole}${fraction ? `,${fraction}` : ''}`;
}

function resolutionLabel(
  resolution: ElectronicInvoicePreparationDraftV3['references']['currency'],
): string {
  if (resolution.status === 'PENDING') {
    if (resolution.reason === 'EVALUATION_DATE_UNAVAILABLE') {
      return 'Pendiente: configure una zona horaria fiscal válida para evaluar la vigencia.';
    }
    if (resolution.candidate) {
      return `Candidato fuente sin mapping aprobado: ${resolution.candidate.label} (${resolution.candidate.code}), ${resolution.candidate.sourceWorkbookPath} · ${resolution.candidate.worksheet}!${resolution.candidate.sourceCell}; versión y vigencia no acreditadas.`;
    }
    if (resolution.candidates?.length) {
      return `Hay ${resolution.candidates.length} candidatos ambiguos en ${resolution.source}; no se seleccionó ninguno.`;
    }
    return `Pendiente de verificación (${resolution.reason}; fuente ${resolution.source}).`;
  }
  return `${resolution.reference.label} (${resolution.reference.code}), catálogo ${resolution.reference.catalogVersion}; aplica a la fecha de preparación.`;
}

function RequirementList({ codes }: { codes: readonly string[] }) {
  if (codes.length === 0)
    return (
      <p className="text-sm text-muted-foreground">Sin pendientes adicionales identificados.</p>
    );
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm">
      {codes.map((code, index) => (
        <li key={`${code}-${index}`}>
          {requirementLabels[code] ?? 'Condición pendiente de revisión.'}
        </li>
      ))}
    </ul>
  );
}

export function electronicInvoicePreparationWorkspaceKey(
  invoiceId: string,
  identity?: PreparationDraftIdentity,
): string {
  return JSON.stringify([
    invoiceId,
    identity?.tenantId ?? '__unverified__',
    identity?.userId ?? '__unverified__',
    identity?.role ?? '__unverified__',
  ]);
}

export function ElectronicInvoicePreparationWorkspace(props: {
  readonly invoiceId: string;
  readonly user?: AuthUser;
  readonly identityState: PrivateIdentityReadState;
}) {
  const queryClient = useQueryClient();
  const [environment, setEnvironment] = useState<PreparationEnvironment | ''>('');
  const [paymentTermsNotice, setPaymentTermsNotice] = useState<{
    contextKey: string;
    message: string;
  } | null>(null);
  const identity: PreparationDraftIdentity | undefined =
    props.user?.id && props.user.tenantId
      ? { userId: props.user.id, tenantId: props.user.tenantId, role: props.user.rol }
      : undefined;
  const paymentTermsContextKey = electronicInvoicePreparationWorkspaceKey(
    props.invoiceId,
    identity,
  );
  const isAuthorized = props.identityState === 'ready' && props.user?.rol === 'ADMIN';
  const draftQuery = useElectronicInvoicePreparationDraft({
    invoiceId: props.invoiceId,
    environment,
    identity,
    enabled: isAuthorized,
  });

  if (props.identityState === 'loading') {
    return (
      <p role="status" className="p-6 text-sm">
        Verificando la sesión y la empresa activa…
      </p>
    );
  }
  if (props.identityState === 'unavailable') {
    return (
      <p role="alert" className="p-6 text-sm">
        No fue posible verificar la sesión. Vuelva a iniciar sesión.
      </p>
    );
  }
  if (props.user?.rol !== 'ADMIN') {
    return (
      <p role="alert" className="p-6 text-sm">
        Esta preparación está disponible únicamente para usuarios administradores.
      </p>
    );
  }

  // A failed revalidation (especially a 401/403 after session or permission changes)
  // must not keep showing the previously authorized response.
  const draft = draftQuery.isError ? undefined : draftQuery.data;
  const apiError =
    draftQuery.error instanceof ElectronicInvoicePreparationApiError ? draftQuery.error : null;
  const errorMessage = draftQuery.error
    ? getUserFacingError(draftQuery.error, 'No se pudo consultar la preparación fiscal.')
    : null;

  async function recordPaymentTerms(input: RecordFiscalPaymentTermsInput) {
    setPaymentTermsNotice(null);
    const saved = await recordElectronicInvoicePaymentTerms(props.invoiceId, input);
    await draftQuery.refetch();
    setPaymentTermsNotice({
      contextKey: paymentTermsContextKey,
      message:
        'Declaración guardada. La equivalencia técnica de pago sigue pendiente de verificación; la preparación continúa bloqueada.',
    });
    return saved;
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6" aria-labelledby="preparation-title">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={`/facturacion/facturas/${encodeURIComponent(props.invoiceId)}`}
          className="rounded-md border px-3 py-2 text-sm underline-offset-4 hover:underline"
        >
          Volver a la factura interna
        </Link>
        <span className="text-sm text-muted-foreground">Facturación electrónica · preparación</span>
      </div>

      <header className="space-y-2">
        <h1 id="preparation-title" className="text-xl font-semibold">
          Preparación fiscal
        </h1>
        <p className="text-sm text-muted-foreground">
          La consulta no modifica datos. Puede guardar un borrador fiscal incompleto para continuar
          la preparación; no se asigna numeración ni se autoriza la emisión.
        </p>
      </header>

      {paymentTermsNotice?.contextKey === paymentTermsContextKey && (
        <p role="status" className="text-sm">
          {paymentTermsNotice.message}
        </p>
      )}

      <section className="rounded-lg border bg-surface/50 p-5" aria-labelledby="environment-title">
        <label
          id="environment-title"
          htmlFor="preparation-environment"
          className="text-sm font-medium"
        >
          Ambiente de consulta
        </label>
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <select
            id="preparation-environment"
            className="h-10 min-w-56 rounded-md border bg-background px-3 text-sm"
            value={environment}
            onChange={(event) => setEnvironment(event.target.value as PreparationEnvironment | '')}
          >
            <option value="">Seleccione un ambiente</option>
            <option value="HABILITACION">Habilitación</option>
            <option value="PRODUCCION">Producción</option>
          </select>
          {draftQuery.isFetching && (
            <p role="status" className="text-sm">
              Consultando el borrador…
            </p>
          )}
        </div>
      </section>

      {!environment && (
        <p role="status" className="rounded-md border p-4 text-sm">
          Seleccione explícitamente un ambiente para consultar. No se asignará un ambiente por
          defecto.
        </p>
      )}

      {environment && draftQuery.isLoading && (
        <p role="status" className="rounded-md border p-4 text-sm">
          Cargando los datos disponibles de la factura…
        </p>
      )}

      {environment && draftQuery.isError && (
        <section className="rounded-md border border-destructive/40 p-4" role="alert">
          <p className="text-sm font-medium">
            {apiError?.status === 404
              ? 'Factura no encontrada o no disponible para esta empresa.'
              : apiError?.status === 403
                ? 'Acceso no autorizado.'
                : apiError?.status === 401
                  ? 'La sesión expiró o no está disponible.'
                  : 'No se pudo obtener la preparación fiscal.'}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{errorMessage}</p>
          {apiError?.status !== 401 && apiError?.status !== 403 && apiError?.status !== 404 && (
            <Button
              className="mt-3"
              variant="outline"
              onClick={() => void draftQuery.refetch()}
              disabled={draftQuery.isFetching}
            >
              {draftQuery.isFetching ? 'Reintentando…' : 'Reintentar consulta'}
            </Button>
          )}
        </section>
      )}

      {draft && (
        <>
          {draft.source.commercialStatus === 'ISSUED' &&
            environment &&
            identity?.role === 'ADMIN' && (
              <PersistPreparationDraftAction
                key={`${paymentTermsContextKey}:${environment}`}
                invoiceId={props.invoiceId}
                environment={environment}
                draft={draft}
                onRefresh={() =>
                  refreshElectronicInvoicePreparationAfterPersist({
                    refetchDraft: () => draftQuery.refetch(),
                    queryClient,
                    identity,
                    invoiceId: props.invoiceId,
                    environment,
                  })
                }
              />
            )}
          <PreparationDraftDetails
            draft={draft}
            onRecordPaymentTerms={recordPaymentTerms}
            onClearPaymentTermsNotice={() => setPaymentTermsNotice(null)}
          />
          {environment && identity && (
            <PreparationDraftHistoryPanel
              key={`${identity.tenantId}:${identity.userId}:${props.invoiceId}:${environment}`}
              invoiceId={props.invoiceId}
              environment={environment}
              tenantId={identity.tenantId}
              userId={identity.userId}
              onChanged={async () => {
                await Promise.all([
                  draftQuery.refetch(),
                  queryClient.invalidateQueries({
                    queryKey: [
                      'electronic-invoicing',
                      'preparation-draft-history',
                      identity.tenantId,
                      identity.userId,
                      props.invoiceId,
                      environment,
                    ],
                  }),
                  queryClient.invalidateQueries({
                    queryKey: [
                      'electronic-invoicing',
                      'draft-tax-treatment-status',
                      identity.tenantId,
                      identity.userId,
                      props.invoiceId,
                      environment,
                    ],
                  }),
                ]);
              }}
            />
          )}
          {environment && identity && (
            <DraftTaxTreatmentPanel
              key={`${identity.tenantId}:${identity.userId}:${props.invoiceId}:${environment}`}
              invoiceId={props.invoiceId}
              environment={environment}
              tenantId={identity.tenantId}
              userId={identity.userId}
            />
          )}
        </>
      )}
    </main>
  );
}

function PreparationDraftHistoryPanel({
  invoiceId,
  environment,
  tenantId,
  userId,
  onChanged,
}: {
  invoiceId: string;
  environment: PreparationEnvironment;
  tenantId: string;
  userId: string;
  onChanged: () => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const historyKey = [
    'electronic-invoicing',
    'preparation-draft-history',
    tenantId,
    userId,
    invoiceId,
    environment,
  ] as const;
  const history = useQuery({
    queryKey: historyKey,
    queryFn: ({ signal }) =>
      getElectronicInvoicePreparationDraftHistory(invoiceId, environment, signal),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const replace = useMutation({
    mutationFn: async () => {
      const current = history.data;
      const currentDraftId = current?.currentDraftId;
      if (!current || !currentDraftId || !current.canReplaceCurrent) {
        throw new Error('El borrador actual no se puede sustituir. Actualice el historial.');
      }
      const idempotencyKey = globalThis.crypto.randomUUID();
      return replaceElectronicInvoicePreparationDraft(invoiceId, environment, {
        expectedCurrentDraftId: currentDraftId,
        reason: reason.trim(),
        idempotencyKey,
      });
    },
    onSuccess: async (receipt) => {
      setError(null);
      setNotice(
        `Borrador sustituido por la revisión ${receipt.revision}. La factura comercial y sus importes no cambiaron; no se asignó numeración ni se transmitió.`,
      );
      await Promise.all([history.refetch(), onChanged()]);
    },
    onError: (cause) => {
      setNotice(null);
      setError(
        getUserFacingError(
          cause,
          'No se pudo sustituir el borrador. Actualice el historial antes de volver a intentarlo.',
        ),
      );
      void queryClient.invalidateQueries({ queryKey: historyKey });
    },
  });

  return (
    <section className="space-y-3 rounded-lg border p-5" aria-labelledby="draft-history-title">
      <div>
        <h2 id="draft-history-title" className="font-semibold">
          Historial de borradores fiscales
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Las revisiones anteriores se conservan inmutables. La sustitución sólo cambia el puntero
          actual y vuelve a preparar desde la factura comercial congelada.
        </p>
      </div>
      {history.isLoading && <p role="status">Consultando historial…</p>}
      {history.isError && (
        <div role="alert" className="space-y-2">
          <p>{getUserFacingError(history.error, 'No se pudo consultar el historial.')}</p>
          <Button
            variant="outline"
            onClick={() => void history.refetch()}
            disabled={history.isFetching}
          >
            {history.isFetching ? 'Actualizando…' : 'Actualizar historial'}
          </Button>
        </div>
      )}
      {history.data && (
        <>
          <p role="status" className="text-sm">
            Revisión actual: {history.data.currentRevision || 'ninguna'} ·{' '}
            {history.data.currentDraftId ?? 'sin borrador persistido'}
          </p>
          {history.data.revisions.length > 0 ? (
            <ol className="space-y-2">
              {history.data.revisions.map((revision) => (
                <li key={revision.revision} className="rounded-md border p-3 text-sm">
                  <p>
                    Revisión {revision.revision} · {revision.action}
                    {revision.isCurrent ? ' · actual' : ' · histórica'}
                  </p>
                  <p className="text-muted-foreground">
                    {new Date(revision.createdAt).toLocaleString()} · actor{' '}
                    {revision.actorId ?? 'no identificado'}
                  </p>
                  {revision.reason && <p>Motivo: {revision.reason}</p>}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted-foreground">Todavía no hay revisiones persistidas.</p>
          )}
          {history.data.currentDraftId && (
            <div className="space-y-2 rounded-md bg-muted/30 p-3">
              <label htmlFor="draft-replacement-reason" className="block text-sm font-medium">
                Motivo para sustituir el borrador actual
              </label>
              <textarea
                id="draft-replacement-reason"
                className="min-h-20 w-full rounded-md border bg-background p-2 text-sm"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                disabled={replace.isPending || !history.data.canReplaceCurrent}
              />
              <p className="text-xs text-muted-foreground">Entre 10 y 500 caracteres.</p>
              {!history.data.canReplaceCurrent && (
                <p role="status" className="text-sm">
                  No se puede sustituir: {history.data.replacementBlockers.join(', ')}.
                </p>
              )}
              <Button
                type="button"
                variant="outline"
                disabled={
                  !history.data.canReplaceCurrent ||
                  reason.trim().length < 10 ||
                  replace.isPending ||
                  history.isFetching
                }
                onClick={() => {
                  setNotice(null);
                  setError(null);
                  replace.mutate();
                }}
              >
                {replace.isPending ? 'Sustituyendo…' : 'Crear nueva revisión'}
              </Button>
            </div>
          )}
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}

function latestApprovedDecision(
  declarations: readonly {
    id: string;
    version: number;
    reviewStatus: string;
    decisions: readonly ProductTaxDecisionRecord[];
  }[],
): Array<{ declarationId: string; version: number; decision: ProductTaxDecisionRecord }> {
  return declarations.flatMap((declaration) => {
    const latest = declaration.decisions.reduce<ProductTaxDecisionRecord | undefined>(
      (current, candidate) =>
        !current || candidate.sequence > current.sequence ? candidate : current,
      undefined,
    );
    return declaration.reviewStatus === 'APPROVED' &&
      latest?.action === 'APPROVE' &&
      latest.applicabilityEvidenceId
      ? [{ declarationId: declaration.id, version: declaration.version, decision: latest }]
      : [];
  });
}

function DraftTaxTreatmentPanel({
  invoiceId,
  environment,
  tenantId,
  userId,
}: {
  invoiceId: string;
  environment: PreparationEnvironment;
  tenantId: string;
  userId: string;
}) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const queryKey = [
    'electronic-invoicing',
    'draft-tax-treatment-status',
    tenantId,
    userId,
    invoiceId,
    environment,
  ] as const;
  const status = useQuery({
    queryKey,
    queryFn: () => getDraftTaxTreatmentStatus(invoiceId, environment),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const apply = useMutation({
    mutationFn: ({
      lineId,
      decisionId,
      evidenceId,
      applicableOn,
    }: {
      lineId: string;
      decisionId: string;
      evidenceId: string;
      applicableOn: string;
    }) =>
      applyDraftLineTaxTreatment(lineId, {
        decisionId,
        applicabilityEvidenceId: evidenceId,
        applicableOn,
      }),
    onSuccess: async () => {
      setError(null);
      setNotice(
        'Captura registrada con la fecha explícita indicada. No determina por sí sola vigencia DIAN ni autoriza emitir; la preparación sigue INCOMPLETE y NOT_AUTHORIZED.',
      );
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: (cause) => {
      setNotice(null);
      setError(getUserFacingError(cause, 'No se pudo registrar la captura fiscal.'));
    },
  });

  return (
    <section className="space-y-4 rounded-lg border p-5" aria-labelledby="line-tax-treatment-title">
      <div>
        <h2 id="line-tax-treatment-title" className="font-semibold">
          Tratamiento declarado por línea
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Seleccione una decisión aprobada y una fecha explícita. La autoridad tributaria del
          servidor es independiente del rol ADMIN. Esta captura no cambia importes, Ledger,
          numeración ni estado de emisión.
        </p>
      </div>
      {status.isLoading && <p role="status">Consultando capturas del borrador…</p>}
      {status.isError && (
        <div role="alert" className="space-y-2">
          <p>{getUserFacingError(status.error, 'No se pudo consultar el estado fiscal.')}</p>
          <Button
            variant="outline"
            onClick={() => void status.refetch()}
            disabled={status.isFetching}
          >
            {status.isFetching ? 'Reintentando…' : 'Reintentar consulta'}
          </Button>
        </div>
      )}
      {status.data && !status.data.access.canConsult && (
        <p role="status" className="text-sm">
          El estado no está disponible: se requiere CONSULT_PROPOSALS. Un rol global no sustituye
          una capacidad tributaria delegada.
        </p>
      )}
      {status.data?.draftStatus === 'NOT_PERSISTED' && (
        <p role="status" className="text-sm">
          Guarde primero el borrador incompleto para consultar o capturar decisiones por línea.
        </p>
      )}
      {status.data?.draftStatus === 'PERSISTED' && (
        <div className="space-y-4">
          {status.data.lines.map((line) => (
            <DraftTaxTreatmentLine
              key={line.electronicInvoiceLineId}
              line={line}
              canConsult={status.data?.access.canConsult === true}
              canApply={status.data?.access.canApply === true}
              isSaving={apply.isPending}
              onApply={(input) => apply.mutate({ lineId: line.electronicInvoiceLineId, ...input })}
            />
          ))}
        </div>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}

function DraftTaxTreatmentLine({
  line,
  canConsult,
  canApply,
  isSaving,
  onApply,
}: {
  line: NonNullable<Awaited<ReturnType<typeof getDraftTaxTreatmentStatus>>['lines'][number]>;
  canConsult: boolean;
  canApply: boolean;
  isSaving: boolean;
  onApply: (input: { decisionId: string; evidenceId: string; applicableOn: string }) => void;
}) {
  const [decisionId, setDecisionId] = useState('');
  const [applicableOn, setApplicableOn] = useState('');
  const declarations = useProductTaxDeclarations(
    line.productServiceId ?? '',
    canConsult && Boolean(line.productServiceId),
  );
  const approved = latestApprovedDecision(declarations.data ?? []);
  const selected = approved.find((entry) => entry.decision.id === decisionId);

  return (
    <article className="space-y-3 rounded-md border p-4">
      <h3 className="text-sm font-medium">
        Línea {line.sourceBillingLineId ?? line.electronicInvoiceLineId}
      </h3>
      {line.treatment.status === 'CAPTURED' ? (
        <p role="status" className="text-sm">
          Decisión aprobada {line.treatment.declarationVersion} aplicada para la fecha explícita{' '}
          {line.treatment.applicableOn}. El hash es de integridad del snapshot, no una validación
          DIAN.
        </p>
      ) : (
        <>
          {!line.productServiceId && (
            <p className="text-sm">
              La línea no tiene producto asociado para consultar decisiones.
            </p>
          )}
          {declarations.isLoading && (
            <p role="status" className="text-sm">
              Consultando decisiones aprobadas…
            </p>
          )}
          {declarations.isError && (
            <p role="alert" className="text-sm">
              No se pudieron consultar las decisiones tributarias del producto.
            </p>
          )}
          {canConsult && canApply && line.productServiceId && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span>Decisión aprobada</span>
                <select
                  className="w-full rounded-md border bg-background px-3 py-2"
                  value={decisionId}
                  onChange={(event) => setDecisionId(event.target.value)}
                  disabled={isSaving || declarations.isLoading || declarations.isError}
                >
                  <option value="">Seleccione una decisión</option>
                  {approved.map((entry) => (
                    <option key={entry.decision.id} value={entry.decision.id}>
                      Declaración v{entry.version} · decisión {entry.decision.sequence}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-sm">
                <span>Fecha explícita declarada por el actor</span>
                <input
                  type="date"
                  className="w-full rounded-md border bg-background px-3 py-2"
                  value={applicableOn}
                  onChange={(event) => setApplicableOn(event.target.value)}
                  disabled={isSaving}
                />
              </label>
              <Button
                type="button"
                className="sm:col-span-2"
                disabled={!selected || !applicableOn || isSaving}
                onClick={() => {
                  if (selected?.decision.applicabilityEvidenceId && applicableOn) {
                    onApply({
                      decisionId: selected.decision.id,
                      evidenceId: selected.decision.applicabilityEvidenceId,
                      applicableOn,
                    });
                  }
                }}
              >
                {isSaving ? 'Guardando captura…' : 'Registrar captura explícita'}
              </Button>
              {approved.length === 0 && !declarations.isLoading && (
                <p className="sm:col-span-2 text-sm text-muted-foreground">
                  No hay una decisión aprobada vigente para seleccionar.
                </p>
              )}
            </div>
          )}
          {selected && (
            <p className="text-sm text-muted-foreground">
              Fundamento de aprobación: {selected.decision.reason}. Se utilizará la evidencia de
              aplicabilidad ya vinculada; no se expone su referencia privada.
            </p>
          )}
        </>
      )}
      {(!canConsult || !canApply) && (
        <p className="text-sm text-muted-foreground">
          Se requieren CONSULT_PROPOSALS y APPLY_TREATMENT para esta operación.
        </p>
      )}
    </article>
  );
}

function PersistPreparationDraftAction({
  invoiceId,
  environment,
  draft,
  onRefresh,
}: {
  invoiceId: string;
  environment: PreparationEnvironment;
  draft: ElectronicInvoicePreparationDraftV3;
  onRefresh: () => Promise<unknown>;
}) {
  const [isSaving, setIsSaving] = useState(false);
  const [receipt, setReceipt] = useState<Awaited<
    ReturnType<typeof persistElectronicInvoicePreparationDraft>
  > | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const inFlight = useRef(false);
  const persistenceBlockReason = getPersistDraftBlockReason(draft);
  const needsFiscalTimeZone =
    (draft.totals.currency.status !== 'RESOLVED' ||
      draft.totals.currency.reference.code !== 'COP') &&
    (draft.dates.timeZoneStatus !== 'VALID' || draft.dates.preparationDate === null);

  async function saveDraft() {
    if (inFlight.current) return;
    inFlight.current = true;
    setIsSaving(true);
    setError(null);
    setRefreshFailed(false);
    try {
      const saved = await persistElectronicInvoicePreparationDraft(invoiceId, environment);
      setReceipt(saved);
      try {
        const refreshed = (await onRefresh()) as { isError?: boolean };
        setRefreshFailed(refreshed.isError === true);
      } catch {
        setRefreshFailed(true);
      }
    } catch (saveError) {
      setError(getUserFacingError(saveError, 'No se pudo guardar el borrador fiscal.'));
    } finally {
      inFlight.current = false;
      setIsSaving(false);
    }
  }

  return (
    <section
      className="rounded-lg border border-warning/40 bg-warning/8 p-4"
      aria-label="Borrador persistente"
    >
      <p className="text-sm">
        Guardar crea o recupera un único borrador incompleto para esta empresa, factura y ambiente.
        No crea un documento listo para emitir.
      </p>
      <Button
        className="mt-3"
        onClick={() => void saveDraft()}
        disabled={isSaving || persistenceBlockReason !== null}
      >
        {isSaving ? 'Guardando borrador…' : 'Guardar borrador incompleto'}
      </Button>
      {persistenceBlockReason && (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {persistenceBlockReason}{' '}
          {needsFiscalTimeZone && (
            <Link className="underline" href="/facturacion/electronica">
              Revisar configuración fiscal
            </Link>
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {receipt && (
        <p role="status" className="mt-2 text-sm">
          Borrador {receipt.persistence === 'CREATED' ? 'guardado' : 'recuperado'}; sigue INCOMPLETE
          y NOT_AUTHORIZED. No se reservó numeración ni se creó un asiento contable.
        </p>
      )}
      {refreshFailed && (
        <p role="status" className="mt-2 text-sm">
          El borrador fue confirmado por la API, pero no se pudo actualizar la consulta. Puede
          reintentar la consulta sin volver a crear otro borrador.
        </p>
      )}
    </section>
  );
}

export async function refreshElectronicInvoicePreparationAfterPersist({
  refetchDraft,
  queryClient,
  identity,
  invoiceId,
  environment,
}: {
  refetchDraft: () => Promise<unknown>;
  queryClient: Pick<QueryClient, 'invalidateQueries'>;
  identity: Pick<PreparationDraftIdentity, 'tenantId' | 'userId'> | null;
  invoiceId: string;
  environment: PreparationEnvironment;
}) {
  const refreshed = await refetchDraft();
  if (!identity) return refreshed;

  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: [
        'electronic-invoicing',
        'preparation-draft-history',
        identity.tenantId,
        identity.userId,
        invoiceId,
        environment,
      ],
    }),
    queryClient.invalidateQueries({
      queryKey: [
        'electronic-invoicing',
        'draft-tax-treatment-status',
        identity.tenantId,
        identity.userId,
        invoiceId,
        environment,
      ],
    }),
  ]);
  return refreshed;
}

function getPersistDraftBlockReason(draft: ElectronicInvoicePreparationDraftV3): string | null {
  if (
    draft.source.commercialStatus !== 'ISSUED' ||
    draft.eligibility.commercial.status !== 'ELIGIBLE'
  ) {
    return 'La factura interna requiere revisión comercial antes de guardar el borrador.';
  }
  if (draft.eligibility.fiscal.status !== 'NO_CONFLICTS') {
    return 'Hay conflictos fiscales que deben revisarse antes de guardar el borrador.';
  }
  if (
    draft.totals.currency.status !== 'RESOLVED' ||
    draft.totals.currency.reference.code !== 'COP'
  ) {
    if (draft.dates.timeZoneStatus !== 'VALID' || draft.dates.preparationDate === null) {
      return 'Configure una zona horaria fiscal válida para evaluar la fecha local y resolver la moneda COP antes de guardar.';
    }
    return 'La referencia de moneda COP no está resuelta para la fecha de preparación.';
  }
  return null;
}

function PreparationDraftDetails({
  draft,
  onRecordPaymentTerms,
  onClearPaymentTermsNotice,
}: {
  draft: ElectronicInvoicePreparationDraftV3;
  onRecordPaymentTerms: (input: RecordFiscalPaymentTermsInput) => Promise<unknown>;
  onClearPaymentTermsNotice: () => void;
}) {
  const currency =
    draft.totals.currency.status === 'RESOLVED'
      ? draft.totals.currency.reference.code
      : 'Moneda pendiente';
  const commercialStatus =
    draft.source.commercialStatus === 'ISSUED'
      ? 'Emitida internamente'
      : draft.source.commercialStatus === 'CANCELLED'
        ? 'Anulada'
        : 'Borrador comercial';

  return (
    <div className="space-y-6">
      <section className="rounded-lg border bg-surface/50 p-5" aria-labelledby="source-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="source-title" className="text-base font-semibold">
              Factura interna {draft.source.invoiceNumber}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {commercialStatus} · fecha comercial {draft.source.commercialIssuedAt.slice(0, 10)}
            </p>
          </div>
          <span className="rounded-full border px-3 py-1 text-sm font-medium">
            Borrador fiscal incompleto
          </span>
        </div>
        <p className="mt-3 text-sm" role="status">
          Estado de preparación: <strong>INCOMPLETE</strong>. Autorización final:{' '}
          <strong>NOT_AUTHORIZED</strong>.
        </p>
        <div className="mt-2 space-y-1 text-xs text-muted-foreground">
          <p>
            Instante de preparación UTC: <code>{draft.dates.preparedAt}</code>
          </p>
          <p>
            Zona fiscal: {draft.dates.timeZone ?? 'sin configurar'} ·{' '}
            {draft.dates.timeZoneStatus === 'VALID'
              ? 'válida'
              : draft.dates.timeZoneStatus === 'INVALID'
                ? 'inválida'
                : 'pendiente de configuración'}
          </p>
          <p>
            Procedencia:{' '}
            {draft.dates.timeZoneSource
              ? `perfil emisor ${draft.dates.timeZoneSource.profileId} · ${draft.dates.timeZoneSource.environment}`
              : 'perfil emisor no configurado'}
          </p>
          <p>Fecha local de preparación: {draft.dates.preparationDate ?? 'no disponible'}</p>
          <p>
            Fecha para vigencia de catálogos:{' '}
            {draft.dates.catalogEvaluationDate ?? 'no evaluada por falta de fecha local válida'}
          </p>
          <p>SHA-256 snapshot Billing {draft.context.billingSnapshotHash}</p>
          <p>SHA-256 de preparación {draft.context.sourceHash}</p>
        </div>
      </section>

      <section className="rounded-lg border bg-surface/50 p-5" aria-labelledby="totals-title">
        <h2 id="totals-title" className="text-base font-semibold">
          Resumen comercial
        </h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">Subtotal congelado</dt>
            <dd className="text-sm font-medium">
              {currency} {formatFiscalDecimal(draft.totals.subtotal)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Impuestos registrados comercialmente</dt>
            <dd className="text-sm font-medium">
              {currency} {formatFiscalDecimal(draft.totals.taxes)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Total congelado</dt>
            <dd className="text-sm font-medium">
              {currency} {formatFiscalDecimal(draft.totals.total)}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">
          Los importes provienen de Billing. Los impuestos comerciales no confirman una
          clasificación fiscal.
        </p>
        <p className="mt-1 text-xs">Moneda: {resolutionLabel(draft.totals.currency)}</p>
      </section>

      <PaymentTermsDeclarationForm
        key={draft.payment.declaration?.revision ?? 0}
        invoiceId={draft.context.billingInvoiceId}
        invoiceStatus={draft.source.commercialStatus}
        payment={draft.payment}
        onRecord={onRecordPaymentTerms}
        onClearNotice={onClearPaymentTermsNotice}
      />

      <section
        className="grid gap-6 lg:grid-cols-2"
        aria-label="Identidad del emisor y del adquirente"
      >
        <article className="rounded-lg border bg-surface/50 p-5">
          <h2 className="text-base font-semibold">
            Emisor · identidad y ubicación fiscal configurada
          </h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Razón social</dt>
              <dd>{draft.issuer.legalName || 'No informada'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">NIT</dt>
              <dd>
                {draft.issuer.taxId || 'No informado'}-{draft.issuer.verificationDigit || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Dirección fiscal configurada</dt>
              <dd>{draft.issuer.address || 'No informada'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Municipio</dt>
              <dd>{draft.issuer.municipality?.name ?? 'No disponible'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Procedencia de la ubicación</dt>
              <dd>
                {draft.issuer.locationSource === 'TENANT_ELECTRONIC_INVOICE_ISSUER_LOCATION'
                  ? `Configuración fiscal del emisor · ${draft.issuer.municipalityCatalog?.id} ${draft.issuer.municipalityCatalog?.version}`
                  : 'No configurada'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Referencia DIAN de municipio</dt>
              <dd>{resolutionLabel(draft.issuer.municipalityReference)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Tipo de identificación</dt>
              <dd>{resolutionLabel(draft.issuer.documentType.resolution)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Perfil</dt>
              <dd>
                {draft.issuer.profile.status === 'NOT_CONFIGURED'
                  ? 'No configurado para este ambiente'
                  : 'Declarado, aún no verificado'}
              </dd>
            </div>
          </dl>
          {draft.issuer.profile.status === 'DECLARED_NOT_VERIFIED' && (
            <div
              className="mt-4 space-y-2 border-t pt-3"
              aria-label="Responsabilidades tributarias del emisor"
            >
              <h3 className="text-sm font-medium">Responsabilidades declaradas</h3>
              {draft.issuer.profile.declaredTaxResponsibilities.length === 0 ? (
                <p className="text-xs text-muted-foreground">No hay declaraciones disponibles.</p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {draft.issuer.profile.declaredTaxResponsibilities.map((responsibility, index) => (
                    <li
                      key={`${responsibility.sourceValue}-${index}`}
                      className="rounded-md bg-muted/30 p-2"
                    >
                      <p>Declaración literal: {responsibility.sourceValue}</p>
                      {responsibility.selectedReference ? (
                        <>
                          <p className="mt-1 font-medium">
                            Candidato seleccionado:{' '}
                            {responsibility.selectedReference.candidate.code} —{' '}
                            {responsibility.selectedReference.candidate.label}
                          </p>
                          <p className="text-muted-foreground">
                            {responsibility.selectedReference.candidate.sourceReleaseLabel} ·{' '}
                            {responsibility.selectedReference.candidate.sourceWorkbookPath} ·{' '}
                            {responsibility.selectedReference.candidate.worksheet}!
                            {responsibility.selectedReference.candidate.sourceCell}
                          </p>
                          <p className="break-all text-muted-foreground">
                            SHA-256 del workbook:{' '}
                            {responsibility.selectedReference.candidate.sourceWorkbookSha256}
                          </p>
                        </>
                      ) : (
                        <p className="mt-1 text-muted-foreground">
                          Sin candidato DIAN asociado explícitamente.
                        </p>
                      )}
                      <p className="mt-1">{resolutionLabel(responsibility.resolution)}</p>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-muted-foreground">
                La declaración del ADMIN no verifica oficialmente el RUT ni determina por sí sola
                una responsabilidad acreditada.
              </p>
            </div>
          )}
        </article>
        <article className="rounded-lg border bg-surface/50 p-5">
          <h2 className="text-base font-semibold">Adquirente · snapshot comercial</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Este snapshot es la fuente histórica; el maestro actual no lo reemplaza.
          </p>
          <dl className="mt-3 space-y-2 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Cliente</dt>
              <dd>
                {draft.buyer.commercialSnapshot.customer.legalName ?? 'No informado en la factura'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Identificación</dt>
              <dd>
                {draft.buyer.commercialSnapshot.customer.taxId ?? 'No informada en la factura'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Tercero comercial</dt>
              <dd>
                {draft.buyer.commercialSnapshot.thirdParty.legalName ??
                  'No informado en la factura'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Documento del tercero</dt>
              <dd>
                {draft.buyer.commercialSnapshot.thirdParty.documentType ?? 'No informado'} ·{' '}
                {draft.buyer.commercialSnapshot.thirdParty.documentNumber ?? 'No informado'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Tipo de persona congelado</dt>
              <dd>
                {draft.buyer.commercialSnapshot.thirdParty.personType ??
                  'No informado en la factura'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Origen del tipo de persona</dt>
              <dd>
                {draft.buyer.commercialSnapshot.thirdParty.personType
                  ? 'Tercero contable vinculado y validado al emitir esta factura.'
                  : 'No existe en el snapshot histórico; no se completa desde el maestro actual.'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Referencia fiscal</dt>
              <dd>{resolutionLabel(draft.buyer.documentType.resolution)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Candidato de tipo de persona</dt>
              <dd>{resolutionLabel(draft.buyer.personType.resolution)}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            Maestro actual disponible:{' '}
            {draft.buyer.currentMasterSuggestions.customer ? 'sí, solo como referencia' : 'no'}.
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            Tipo de persona en el maestro actual (referencia mutable):{' '}
            {draft.buyer.currentMasterSuggestions.thirdParty?.personType ?? 'no disponible'}. Esta
            referencia no reemplaza el tipo congelado en la factura.
          </p>
        </article>
      </section>

      <section className="grid gap-6 lg:grid-cols-2" aria-label="Ubicación fiscal del adquirente">
        <article className="rounded-lg border bg-surface/50 p-5">
          <h2 className="text-base font-semibold">Adquirente · ubicación fiscal congelada</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {draft.buyer.fiscalLocationSnapshot.source === 'BILLING_FROZEN_SNAPSHOT'
              ? 'Fuente: snapshot inmutable de Billing al emitir la factura interna.'
              : draft.buyer.fiscalLocationSnapshot.source === 'INCONSISTENT_SNAPSHOT'
                ? 'El snapshot tiene datos incompletos o procedencia inconsistente; requiere revisión.'
                : 'Esta factura histórica no congeló ubicación fiscal. El maestro actual no la completa retroactivamente.'}
          </p>
          <dl className="mt-3 space-y-2 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Dirección fiscal declarada</dt>
              <dd>{draft.buyer.fiscalLocationSnapshot.address ?? 'No capturada en la factura'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Municipio y departamento DANE</dt>
              <dd>
                {draft.buyer.fiscalLocationSnapshot.municipality
                  ? `${draft.buyer.fiscalLocationSnapshot.municipality.name} (${draft.buyer.fiscalLocationSnapshot.municipality.daneCode}) · ${draft.buyer.fiscalLocationSnapshot.municipality.departmentName} (${draft.buyer.fiscalLocationSnapshot.municipality.departmentDaneCode})`
                  : 'No capturados en la factura'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Catálogo DANE y captura</dt>
              <dd>
                {draft.buyer.fiscalLocationSnapshot.catalogId
                  ? `${draft.buyer.fiscalLocationSnapshot.catalogId} ${draft.buyer.fiscalLocationSnapshot.catalogVersion ?? ''} · ${draft.buyer.fiscalLocationSnapshot.capturedAt ? new Date(draft.buyer.fiscalLocationSnapshot.capturedAt).toLocaleString('es-CO') : 'fecha no disponible'}`
                  : 'Sin referencia de catálogo congelada'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Referencia técnica DIAN</dt>
              <dd>{resolutionLabel(draft.buyer.fiscalLocationReference)}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            Los datos DANE indican la procedencia del municipio capturado; no certifican dirección,
            domicilio fiscal ni validación por la DIAN.
          </p>
        </article>
        <article className="rounded-lg border bg-surface/50 p-5">
          <h2 className="text-base font-semibold">Tercero · declaración fiscal actual</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Referencia mutable del maestro, separada de la factura y nunca usada como sustituto del
            snapshot histórico.
          </p>
          <dl className="mt-3 space-y-2 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Dirección fiscal declarada actual</dt>
              <dd>
                {draft.buyer.currentMasterSuggestions.thirdParty?.fiscalLocation.address ??
                  'No declarada en el maestro'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Municipio fiscal DANE actual</dt>
              <dd>
                {draft.buyer.currentMasterSuggestions.thirdParty?.fiscalLocation.municipality
                  ? `${draft.buyer.currentMasterSuggestions.thirdParty.fiscalLocation.municipality.name} (${draft.buyer.currentMasterSuggestions.thirdParty.fiscalLocation.municipality.daneCode}) · ${draft.buyer.currentMasterSuggestions.thirdParty.fiscalLocation.municipality.departmentName} (${draft.buyer.currentMasterSuggestions.thirdParty.fiscalLocation.municipality.departmentDaneCode})`
                  : 'No declarado en el maestro'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">
                Referencia DIAN aplicable al snapshot
              </dt>
              <dd>{resolutionLabel(draft.buyer.fiscalLocationReference)}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            La ubicación actual es una sugerencia administrativa y no una validación DIAN.
          </p>
        </article>
      </section>

      <section className="rounded-lg border bg-surface/50 p-5" aria-labelledby="lines-title">
        <h2 id="lines-title" className="text-base font-semibold">
          Líneas comerciales
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <caption className="sr-only">
              Detalle de las líneas comerciales y referencias fiscales pendientes
            </caption>
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th scope="col" className="p-2">
                  Descripción
                </th>
                <th scope="col" className="p-2">
                  Cantidad
                </th>
                <th scope="col" className="p-2">
                  Precio
                </th>
                <th scope="col" className="p-2">
                  Subtotal
                </th>
                <th scope="col" className="p-2">
                  Impuesto comercial
                </th>
                <th scope="col" className="p-2">
                  Referencias fiscales
                </th>
              </tr>
            </thead>
            <tbody>
              {draft.lines.map((line) => (
                <tr key={line.sourceBillingLineId} className="border-b align-top">
                  <td className="p-2">{line.description}</td>
                  <td className="p-2">{formatFiscalDecimal(line.quantity)}</td>
                  <td className="p-2">{formatFiscalDecimal(line.unitPrice)}</td>
                  <td className="p-2">{formatFiscalDecimal(line.commercialAmounts.subtotal)}</td>
                  <td className="p-2">
                    {formatFiscalDecimal(line.commercialAmounts.taxes)}
                    {line.commercialAmounts.taxRate
                      ? ` · tasa ${formatFiscalDecimal(line.commercialAmounts.taxRate)}%`
                      : ''}
                    <span className="block text-xs text-muted-foreground">
                      No es clasificación fiscal
                    </span>
                  </td>
                  <td className="p-2 text-xs">
                    <ul className="space-y-1">
                      <li>Unidad: {resolutionLabel(line.references.unitOfMeasure)}</li>
                      <li>
                        Producto/servicio: {resolutionLabel(line.references.productService)}
                        {line.productServiceReference?.selection ? (
                          <div className="mt-1 space-y-1">
                            <p>Referencias congeladas en la línea:</p>
                            <ul className="list-disc space-y-1 pl-4">
                              {line.productServiceReference.selection.references.map(
                                (reference, referenceIndex) => (
                                  <li key={`${reference.schemeId}-${referenceIndex}`}>
                                    Estándar {reference.schemeId} ({reference.schemeName}) · código{' '}
                                    <code>{reference.code}</code> · agencia{' '}
                                    {reference.schemeAgencyId ?? 'no aplica'}
                                  </li>
                                ),
                              )}
                            </ul>
                            <p className="text-muted-foreground">
                              Informadas por la empresa; pertenencia al catálogo y vigencia sin
                              verificar. La fuente no aporta versión ni vigencia para estos esquemas
                              o códigos.
                            </p>
                          </div>
                        ) : (
                          <p className="mt-1 text-muted-foreground">
                            {line.productServiceReference?.selectionSource === 'NOT_SELECTED'
                              ? 'Sin referencia seleccionada al crear la línea; no se sustituye con el producto actual.'
                              : 'Referencia no congelada históricamente; no se sustituye con el producto actual.'}
                          </p>
                        )}
                      </li>
                      <li>Impuesto: {resolutionLabel(line.references.taxClassification)}</li>
                    </ul>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {draft.lines.length === 0 && (
          <p className="mt-2 text-sm">La factura no tiene líneas disponibles.</p>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          Billing no almacena el total calculado por línea; la interfaz no lo recalcula.
        </p>
      </section>

      <section className="rounded-lg border bg-surface/50 p-5" aria-labelledby="eligibility-title">
        <h2 id="eligibility-title" className="text-base font-semibold">
          Elegibilidad local y preparación
        </h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Comercial</dt>
            <dd>
              {draft.eligibility.commercial.status === 'ELIGIBLE'
                ? 'Sin bloqueos comerciales conocidos'
                : 'Bloqueada'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Contable</dt>
            <dd>
              {draft.eligibility.accounting.status === 'COHERENT'
                ? 'Coherente localmente'
                : 'Requiere revisión'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Conflictos previos</dt>
            <dd>
              {draft.eligibility.fiscal.conflicts.length === 0
                ? 'Sin conflictos locales conocidos'
                : 'Hay conflictos que requieren revisión'}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">
          Estas verificaciones son informativas, no un resultado ni una aceptación de DIAN.
        </p>
        {(draft.eligibility.commercial.blockers.length > 0 ||
          draft.eligibility.accounting.blockers.length > 0 ||
          draft.eligibility.fiscal.conflicts.length > 0) && (
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
            {[
              ...draft.eligibility.commercial.blockers,
              ...draft.eligibility.accounting.blockers,
              ...draft.eligibility.fiscal.conflicts,
            ].map((code, index) => (
              <li key={`${code}-${index}`}>
                {eligibilityBlockerLabels[code] ??
                  requirementLabels[code] ??
                  'Condición local que requiere revisión.'}
              </li>
            ))}
          </ul>
        )}
        {draft.sourceIntegrity.issues.length > 0 && (
          <div
            className="mt-3 rounded-md border border-warning/40 bg-warning/8 p-3 text-sm"
            role="alert"
            aria-label="Revisión de integridad del origen de la factura"
          >
            <p className="font-medium">
              El origen requiere revisión antes de continuar. Los datos congelados de Billing se
              conservaron y no se reemplazaron con los maestros actuales.
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {draft.sourceIntegrity.issues.map((issue, index) => (
                <li key={`${issue.code}-${issue.path}-${index}`}>
                  {sourceIntegrityLabels[issue.code] ??
                    'Una fuente del adquirente requiere revisión.'}
                  {sourceIntegrityPathLabels[issue.path]
                    ? ` Campo: ${sourceIntegrityPathLabels[issue.path]}.`
                    : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
        <h3 className="mt-5 text-sm font-semibold">Campos y decisiones pendientes</h3>
        <RequirementList codes={draft.pendingRequirements.map(({ code }) => code)} />
        <h3 className="mt-5 text-sm font-semibold">Dependencias fiscales y operativas</h3>
        <RequirementList
          codes={[
            ...draft.eligibility.pendingFiscalConditions,
            ...draft.eligibility.pendingOperationalConditions,
          ]}
        />
      </section>

      <section
        className="rounded-lg border border-warning/40 bg-warning/8 p-5"
        aria-labelledby="not-issued-title"
      >
        <h2 id="not-issued-title" className="text-base font-semibold">
          Documento fiscal no expedido
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li>La preparación permanece INCOMPLETE y no construye el snapshot fiscal v2.</li>
          <li>No se asignó ni reservó un consecutivo fiscal.</li>
          <li>La autorización final es NOT_AUTHORIZED.</li>
          <li>No se transmitió información a DIAN ni al proveedor.</li>
        </ul>
      </section>
    </div>
  );
}

function PaymentTermsDeclarationForm({
  invoiceId,
  invoiceStatus,
  payment,
  onRecord,
  onClearNotice,
}: {
  invoiceId: string;
  invoiceStatus: ElectronicInvoicePreparationDraftV3['source']['commercialStatus'];
  payment: ElectronicInvoicePreparationDraftV3['payment'];
  onRecord: (input: RecordFiscalPaymentTermsInput) => Promise<unknown>;
  onClearNotice: () => void;
}) {
  const declaration = payment.declaration;
  const [paymentForm, setPaymentForm] = useState<'CONTADO' | 'CREDITO' | ''>(
    declaration?.paymentForm ?? '',
  );
  const [paymentDueDate, setPaymentDueDate] = useState(declaration?.paymentDueDate ?? '');
  const [paymentMeans, setPaymentMeans] = useState<FiscalPaymentMeansDeclaration | ''>(
    payment.means.declaration?.value ?? '',
  );
  const [otherPaymentMeansDescription, setOtherPaymentMeansDescription] = useState(
    payment.means.declaration?.otherDescription ?? '',
  );
  const [attested, setAttested] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const pendingRequest = useRef<{ signature: string; idempotencyKey: string } | null>(null);

  const currentRevision = declaration?.revision ?? 0;
  const validForm = paymentForm === 'CONTADO' || paymentForm === 'CREDITO';
  const validDueDate = paymentForm === 'CREDITO' ? isCalendarDate(paymentDueDate) : !paymentDueDate;
  const validMeans =
    paymentForm === 'CONTADO'
      ? FISCAL_PAYMENT_MEANS_DECLARATION_VALUES.includes(
          paymentMeans as FiscalPaymentMeansDeclaration,
        ) &&
        (paymentMeans === 'OTHER'
          ? otherPaymentMeansDescription.trim().length > 0 &&
            otherPaymentMeansDescription.trim().length <= 250
          : !otherPaymentMeansDescription)
      : paymentForm === 'CREDITO' && !paymentMeans && !otherPaymentMeansDescription;
  const canSubmit =
    invoiceStatus === 'ISSUED' && validForm && validDueDate && validMeans && attested && !isSaving;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!canSubmit || !validForm || inFlight.current) return;

    let idempotencyKey: string;
    const signature = JSON.stringify([
      invoiceId,
      currentRevision,
      paymentForm,
      paymentDueDate,
      paymentMeans,
      otherPaymentMeansDescription.trim(),
    ]);
    if (pendingRequest.current?.signature === signature) {
      idempotencyKey = pendingRequest.current.idempotencyKey;
    } else {
      if (typeof window === 'undefined' || typeof window.crypto?.randomUUID !== 'function') {
        setError(
          'Esta sesión no puede crear una clave segura de reintento. No se envió la declaración.',
        );
        return;
      }
      idempotencyKey = window.crypto.randomUUID();
      pendingRequest.current = { signature, idempotencyKey };
    }

    inFlight.current = true;
    setIsSaving(true);
    try {
      await onRecord({
        paymentForm,
        ...(paymentForm === 'CREDITO' ? { paymentDueDate } : {}),
        ...(paymentForm === 'CONTADO'
          ? {
              paymentMeans: paymentMeans as FiscalPaymentMeansDeclaration,
              ...(paymentMeans === 'OTHER'
                ? { otherPaymentMeansDescription: otherPaymentMeansDescription.trim() }
                : {}),
            }
          : {}),
        expectedRevision: currentRevision,
        idempotencyKey,
        attestsTermsAtSale: true,
      });
      pendingRequest.current = null;
      setAttested(false);
    } catch (requestError) {
      setError(
        getUserFacingError(
          requestError,
          'No se pudo confirmar la declaración. Recargue la preparación antes de volver a intentarlo.',
        ),
      );
    } finally {
      inFlight.current = false;
      setIsSaving(false);
    }
  }

  return (
    <section className="rounded-lg border bg-surface/50 p-5" aria-labelledby="payment-terms-title">
      <h2 id="payment-terms-title" className="text-base font-semibold">
        Condiciones fiscales de pago
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Declare lo que las partes acordaron al realizar la venta. Esta captura posterior requiere
        confirmación del administrador y no prueba cuándo se formalizó el acuerdo.
      </p>
      {declaration && (
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted-foreground">Declaración vigente</dt>
            <dd>
              Revisión {declaration.revision} ·{' '}
              {declaration.paymentForm === 'CONTADO' ? 'Contado' : 'Crédito'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Fecha de vencimiento acordada</dt>
            <dd>{declaration.paymentDueDate ?? 'No aplica para contado'}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Referencia DIAN de forma de pago</dt>
            <dd>
              {payment.formCatalogResolution
                ? resolutionLabel(payment.formCatalogResolution)
                : 'Sin resolución de catálogo disponible.'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Medio declarado</dt>
            <dd>
              {payment.means.declaration
                ? `${paymentMeansLabels[payment.means.declaration.value]}${payment.means.declaration.otherDescription ? ` — ${payment.means.declaration.otherDescription}` : ''}`
                : declaration.paymentForm === 'CREDITO'
                  ? 'No aplica según la forma declarada'
                  : 'Pendiente'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">
              Representación DIAN del medio (PaymentMeansCode)
            </dt>
            <dd>
              {payment.means.catalogResolution?.status === 'RESOLVED'
                ? resolutionLabel(payment.means.catalogResolution)
                : payment.means.reason}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Declarada por</dt>
            <dd>
              {declaration.actorType} ·{' '}
              <time dateTime={declaration.declaredAt}>{declaration.declaredAt}</time>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Fuente</dt>
            <dd>Atestación administrativa de términos de venta</dd>
          </div>
        </dl>
      )}
      <p className="mt-3 rounded-md border border-warning/40 p-3 text-sm">
        La categoría comercial declarada y la referencia fiscal son datos distintos. El borrador
        resuelve una referencia DIAN únicamente cuando existe una equivalencia inequívoca y vigente
        para la fecha de preparación; los casos ambiguos permanecen pendientes. Esto no registra un
        pago ni autoriza o genera una factura fiscal.
      </p>
      <p className="mt-2 text-xs text-muted-foreground">
        Guardar no registra dinero recibido, no cambia el saldo, la cartera ni el Ledger, y no
        expide ni transmite una factura fiscal.
      </p>
      {invoiceStatus !== 'ISSUED' ? (
        <p role="status" className="mt-3 text-sm">
          Solo se puede declarar sobre una factura interna emitida.
        </p>
      ) : (
        <form className="mt-4 space-y-4" onSubmit={(event) => void submit(event)}>
          <div className="space-y-1.5">
            <label htmlFor="fiscal-payment-form" className="text-sm font-medium">
              Forma acordada al vender
            </label>
            <select
              id="fiscal-payment-form"
              className="h-10 w-full max-w-md rounded-md border bg-background px-3 text-sm"
              value={paymentForm}
              onChange={(event) => {
                const next = event.target.value as 'CONTADO' | 'CREDITO' | '';
                setPaymentForm(next);
                if (next !== 'CREDITO') setPaymentDueDate('');
                if (next !== 'CONTADO') {
                  setPaymentMeans('');
                  setOtherPaymentMeansDescription('');
                }
                setAttested(false);
                onClearNotice();
              }}
              disabled={isSaving}
              required
            >
              <option value="">Seleccione según lo acordado</option>
              <option value="CONTADO">Contado</option>
              <option value="CREDITO">Crédito</option>
            </select>
          </div>
          {paymentForm === 'CONTADO' && (
            <div className="space-y-1.5">
              <label htmlFor="fiscal-payment-means" className="text-sm font-medium">
                Medio acordado al vender
              </label>
              <select
                id="fiscal-payment-means"
                className="h-10 w-full max-w-md rounded-md border bg-background px-3 text-sm"
                value={paymentMeans}
                onChange={(event) => {
                  const next = event.target.value as FiscalPaymentMeansDeclaration | '';
                  setPaymentMeans(next);
                  if (next !== 'OTHER') setOtherPaymentMeansDescription('');
                  setAttested(false);
                  onClearNotice();
                }}
                disabled={isSaving}
                required
              >
                <option value="">Seleccione según lo acordado</option>
                {FISCAL_PAYMENT_MEANS_DECLARATION_VALUES.map((value) => (
                  <option key={value} value={value}>
                    {paymentMeansLabels[value]}
                  </option>
                ))}
              </select>
              {paymentMeans === 'OTHER' && (
                <div className="space-y-1.5">
                  <label htmlFor="fiscal-payment-means-other" className="text-sm font-medium">
                    Describa el otro medio
                  </label>
                  <input
                    id="fiscal-payment-means-other"
                    className="h-10 w-full max-w-md rounded-md border bg-background px-3 text-sm"
                    value={otherPaymentMeansDescription}
                    onChange={(event) => {
                      setOtherPaymentMeansDescription(event.target.value);
                      setAttested(false);
                      onClearNotice();
                    }}
                    maxLength={250}
                    disabled={isSaving}
                    required
                  />
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Las opciones describen el acuerdo comercial; todavía no son códigos DIAN.
              </p>
            </div>
          )}
          {paymentForm === 'CREDITO' && (
            <div className="space-y-1.5">
              <label htmlFor="fiscal-payment-due-date" className="text-sm font-medium">
                Fecha de vencimiento acordada
              </label>
              <input
                id="fiscal-payment-due-date"
                type="date"
                className="h-10 rounded-md border bg-background px-3 text-sm"
                value={paymentDueDate}
                onChange={(event) => {
                  setPaymentDueDate(event.target.value);
                  setAttested(false);
                  onClearNotice();
                }}
                disabled={isSaving}
                required
              />
              <p className="text-xs text-muted-foreground">
                No se copia automáticamente la fecha comercial de Billing.
              </p>
            </div>
          )}
          <label className="flex max-w-3xl items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={attested}
              onChange={(event) => setAttested(event.target.checked)}
              disabled={isSaving}
              required
            />
            <span>
              Confirmo que la forma, el vencimiento cuando aplica y el medio de pago cuando es de
              contado reflejan los términos acordados por las partes al realizar esta venta.
            </span>
          </label>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={!canSubmit}>
            {isSaving
              ? 'Guardando…'
              : declaration
                ? 'Guardar nueva revisión'
                : 'Registrar declaración'}
          </Button>
        </form>
      )}
    </section>
  );
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
