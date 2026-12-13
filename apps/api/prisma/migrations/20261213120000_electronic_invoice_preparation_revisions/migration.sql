BEGIN;

-- Backfill tenant-local lifecycle metadata under a table lock. RLS remains
-- enabled; FORCE is removed only inside this transaction so the migration owner
-- can see every tagged draft. The ACCESS EXCLUSIVE lock prevents app readers
-- from observing the temporary owner behavior.
LOCK TABLE public.facturas_electronicas, public.lineas_facturas_electronicas, public.transmisiones_facturas_electronicas, public.transiciones_facturas_electronicas IN ACCESS EXCLUSIVE MODE;
ALTER TABLE public.facturas_electronicas NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.lineas_facturas_electronicas NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.transmisiones_facturas_electronicas NO FORCE ROW LEVEL SECURITY;
ALTER TABLE public.transiciones_facturas_electronicas NO FORCE ROW LEVEL SECURITY;

CREATE TABLE public.electronic_invoice_preparation_revisions (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "billingInvoiceId" TEXT NOT NULL,
  "environment" public."AmbienteEmisorElectronico" NOT NULL,
  "revision" INTEGER NOT NULL,
  "draftId" TEXT NOT NULL,
  "previousDraftId" TEXT,
  "action" VARCHAR(32) NOT NULL,
  "actorId" TEXT,
  "reason" VARCHAR(500),
  "idempotencyKey" UUID,
  "requestHash" CHAR(64),
  "auditEventId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "electronic_invoice_preparation_revisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "electronic_invoice_preparation_revisions_revision_key"
    UNIQUE ("tenantId", "billingInvoiceId", "environment", "revision"),
  CONSTRAINT "electronic_invoice_preparation_revisions_draft_key"
    UNIQUE ("tenantId", "draftId"),
  CONSTRAINT "electronic_invoice_preparation_revisions_idempotency_key"
    UNIQUE ("tenantId", "idempotencyKey"),
  CONSTRAINT "electronic_invoice_preparation_revisions_audit_event_key"
    UNIQUE ("auditEventId"),
  CONSTRAINT "electronic_invoice_preparation_revisions_revision_positive_check"
    CHECK ("revision" > 0),
  CONSTRAINT "electronic_invoice_preparation_revisions_action_check"
    CHECK ("action" IN ('BASELINE_IMPORTED', 'CREATED', 'REPLACED')),
  CONSTRAINT "electronic_invoice_preparation_revisions_request_hash_check"
    CHECK ("requestHash" IS NULL OR "requestHash" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "electronic_invoice_preparation_revisions_action_fields_check"
    CHECK (
      ("action" = 'BASELINE_IMPORTED' AND "previousDraftId" IS NULL
        AND "reason" IS NULL AND "idempotencyKey" IS NULL AND "requestHash" IS NULL)
      OR
      ("action" = 'CREATED' AND "previousDraftId" IS NULL
        AND "reason" IS NULL AND "idempotencyKey" IS NULL AND "requestHash" IS NULL
        AND "actorId" IS NOT NULL AND "auditEventId" IS NOT NULL)
      OR
      ("action" = 'REPLACED' AND "previousDraftId" IS NOT NULL
        AND "actorId" IS NOT NULL AND length(btrim("reason")) >= 10
        AND "idempotencyKey" IS NOT NULL AND "requestHash" ~ '^[a-f0-9]{64}$'
        AND "auditEventId" IS NOT NULL)
    ),
  CONSTRAINT "electronic_invoice_preparation_revisions_tenant_fkey"
    FOREIGN KEY ("tenantId") REFERENCES public."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "electronic_invoice_preparation_revisions_invoice_tenant_fkey"
    FOREIGN KEY ("billingInvoiceId", "tenantId") REFERENCES public."invoices"("id", "tenantId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "electronic_invoice_preparation_revisions_draft_tenant_fkey"
    FOREIGN KEY ("draftId", "tenantId") REFERENCES public."facturas_electronicas"("id", "tenantId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "electronic_invoice_preparation_revisions_previous_draft_tenant_fkey"
    FOREIGN KEY ("previousDraftId", "tenantId") REFERENCES public."facturas_electronicas"("id", "tenantId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "electronic_invoice_preparation_revisions_audit_event_fkey"
    FOREIGN KEY ("auditEventId") REFERENCES public."audit_logs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX "electronic_invoice_preparation_revisions_history_idx"
  ON public.electronic_invoice_preparation_revisions("tenantId", "billingInvoiceId", "environment", "createdAt");

CREATE TABLE public.electronic_invoice_preparation_currents (
  "tenantId" TEXT NOT NULL,
  "billingInvoiceId" TEXT NOT NULL,
  "environment" public."AmbienteEmisorElectronico" NOT NULL,
  "currentDraftId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "electronic_invoice_preparation_currents_pkey"
    PRIMARY KEY ("tenantId", "billingInvoiceId", "environment"),
  CONSTRAINT "electronic_invoice_preparation_currents_draft_key"
    UNIQUE ("tenantId", "currentDraftId"),
  CONSTRAINT "electronic_invoice_preparation_currents_revision_positive_check"
    CHECK ("revision" > 0 AND "version" > 0),
  CONSTRAINT "electronic_invoice_preparation_currents_tenant_fkey"
    FOREIGN KEY ("tenantId") REFERENCES public."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "electronic_invoice_preparation_currents_invoice_tenant_fkey"
    FOREIGN KEY ("billingInvoiceId", "tenantId") REFERENCES public."invoices"("id", "tenantId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "electronic_invoice_preparation_currents_draft_tenant_fkey"
    FOREIGN KEY ("currentDraftId", "tenantId") REFERENCES public."facturas_electronicas"("id", "tenantId") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX "electronic_invoice_preparation_currents_invoice_idx"
  ON public.electronic_invoice_preparation_currents("tenantId", "billingInvoiceId");

-- Existing tagged drafts are preserved byte-for-byte. This migration only
-- records lifecycle metadata; unsafe legacy records abort instead of being
-- adopted as replaceable drafts.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM public.facturas_electronicas AS draft
     WHERE draft."versionBorradorPreparacion" = 'electronic-invoice-preparation-draft/v3'
       AND (
         draft."estado" <> 'BORRADOR'
         OR draft."billingInvoiceId" IS NULL
         OR draft."ambientePreparacion" IS NULL
         OR draft."prefijo" IS NOT NULL
         OR draft."numero" IS NOT NULL
         OR draft."fechaEmision" IS NOT NULL
         OR draft."rangoNumeracionId" IS NOT NULL
         OR draft."cufe" IS NOT NULL
         OR EXISTS (SELECT 1 FROM public.transmisiones_facturas_electronicas t WHERE t."tenantId" = draft."tenantId" AND t."facturaElectronicaId" = draft."id")
         OR EXISTS (SELECT 1 FROM public.transiciones_facturas_electronicas t WHERE t."tenantId" = draft."tenantId" AND t."facturaElectronicaId" = draft."id")
         OR draft."lineasBorradorEsperadas" IS NULL
         OR draft."lineasBorradorEsperadas" <> (SELECT count(*) FROM public.lineas_facturas_electronicas l WHERE l."tenantId" = draft."tenantId" AND l."facturaElectronicaId" = draft."id")
       )
  ) THEN
    RAISE EXCEPTION 'Unsafe persisted preparation draft prevents lifecycle baseline import; no draft was changed';
  END IF;
END;
$$;

INSERT INTO public.electronic_invoice_preparation_revisions (
  "id", "tenantId", "billingInvoiceId", "environment", "revision",
  "draftId", "previousDraftId", "action", "actorId", "reason",
  "idempotencyKey", "requestHash", "auditEventId", "createdAt"
)
SELECT
  'preparation-baseline:' || draft."id",
  draft."tenantId",
  draft."billingInvoiceId",
  draft."ambientePreparacion",
  1,
  draft."id",
  NULL,
  'BASELINE_IMPORTED',
  NULL,
  NULL,
  NULL,
  NULL,
  NULL,
  draft."createdAt"
FROM public.facturas_electronicas AS draft
WHERE draft."versionBorradorPreparacion" = 'electronic-invoice-preparation-draft/v3';

INSERT INTO public.electronic_invoice_preparation_currents (
  "tenantId", "billingInvoiceId", "environment", "currentDraftId",
  "revision", "version", "createdAt", "updatedAt"
)
SELECT draft."tenantId", draft."billingInvoiceId", draft."ambientePreparacion",
       draft."id", 1, 1, draft."createdAt", draft."updatedAt"
FROM public.facturas_electronicas AS draft
WHERE draft."versionBorradorPreparacion" = 'electronic-invoice-preparation-draft/v3';

CREATE FUNCTION public.is_safe_electronic_invoice_preparation_draft(
  p_draft_id TEXT,
  p_tenant_id TEXT,
  p_billing_invoice_id TEXT,
  p_environment public."AmbienteEmisorElectronico"
) RETURNS BOOLEAN
LANGUAGE SQL STABLE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.facturas_electronicas AS draft
     WHERE draft."id" = p_draft_id
       AND draft."tenantId" = p_tenant_id
       AND draft."billingInvoiceId" = p_billing_invoice_id
       AND draft."ambientePreparacion" = p_environment
       AND draft."versionBorradorPreparacion" = 'electronic-invoice-preparation-draft/v3'
       AND draft."estado" = 'BORRADOR'
       AND draft."prefijo" IS NULL
       AND draft."numero" IS NULL
       AND draft."fechaEmision" IS NULL
       AND draft."rangoNumeracionId" IS NULL
       AND draft."cufe" IS NULL
       AND draft."hashOrigenPreparacion" ~ '^[a-f0-9]{64}$'
       AND draft."hashContextoPreparacion" ~ '^[a-f0-9]{64}$'
       AND NOT EXISTS (SELECT 1 FROM public.transmisiones_facturas_electronicas t WHERE t."tenantId" = p_tenant_id AND t."facturaElectronicaId" = p_draft_id)
       AND NOT EXISTS (SELECT 1 FROM public.transiciones_facturas_electronicas t WHERE t."tenantId" = p_tenant_id AND t."facturaElectronicaId" = p_draft_id)
       AND draft."lineasBorradorEsperadas" = (
         SELECT count(*)
           FROM public.lineas_facturas_electronicas l
          WHERE l."tenantId" = p_tenant_id
            AND l."facturaElectronicaId" = p_draft_id
       )
       AND draft."hashOrigenPreparacion" ~ '^[a-f0-9]{64}$'
       AND draft."hashContextoPreparacion" ~ '^[a-f0-9]{64}$'
       AND draft."lineasBorradorEsperadas" = (
         SELECT count(DISTINCT l."productoSnapshot"->>'sourceBillingLineId')
           FROM public.lineas_facturas_electronicas l
          WHERE l."tenantId" = p_tenant_id
            AND l."facturaElectronicaId" = p_draft_id
            AND jsonb_typeof(l."productoSnapshot") = 'object'
            AND l."productoSnapshot"->>'source' = 'BILLING_FROZEN_LINE'
            AND l."productoSnapshot"->>'sourceHash' = draft."hashOrigenPreparacion"
            AND NULLIF(btrim(l."productoSnapshot"->>'sourceBillingLineId'), '') IS NOT NULL
       )
  )
$$;
REVOKE ALL ON FUNCTION public.is_safe_electronic_invoice_preparation_draft(TEXT, TEXT, TEXT, public."AmbienteEmisorElectronico") FROM PUBLIC;

CREATE FUNCTION public.reject_electronic_invoice_preparation_revision_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Electronic invoice preparation revisions are append-only';
END;
$$;
REVOKE ALL ON FUNCTION public.reject_electronic_invoice_preparation_revision_mutation() FROM PUBLIC;
CREATE TRIGGER "electronic_invoice_preparation_revisions_append_only"
  BEFORE UPDATE OR DELETE ON public.electronic_invoice_preparation_revisions
  FOR EACH ROW EXECUTE FUNCTION public.reject_electronic_invoice_preparation_revision_mutation();

CREATE FUNCTION public.guard_electronic_invoice_preparation_revision_insert()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  active_row public.electronic_invoice_preparation_currents%ROWTYPE;
BEGIN
  IF NOT public.is_safe_electronic_invoice_preparation_draft(
    NEW."draftId", NEW."tenantId", NEW."billingInvoiceId", NEW."environment"
  ) THEN
    RAISE EXCEPTION 'Lifecycle revision target is not a safe unnumbered preparation draft';
  END IF;

  IF NEW."action" = 'BASELINE_IMPORTED' THEN
    IF current_user IN ('saas_api_runtime', 'saas_ci_runtime') THEN
      RAISE EXCEPTION 'Runtime cannot create imported lifecycle baselines';
    END IF;
    IF NEW."revision" <> 1 OR NEW."previousDraftId" IS NOT NULL THEN
      RAISE EXCEPTION 'Imported lifecycle baseline must be revision 1';
    END IF;
  ELSIF NEW."action" = 'CREATED' THEN
    IF NEW."revision" <> 1 OR NEW."previousDraftId" IS NOT NULL THEN
      RAISE EXCEPTION 'Initial lifecycle revision must be revision 1';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.electronic_invoice_preparation_currents current_row
       WHERE current_row."tenantId" = NEW."tenantId"
         AND current_row."billingInvoiceId" = NEW."billingInvoiceId"
         AND current_row."environment" = NEW."environment"
    ) THEN
      RAISE EXCEPTION 'Initial lifecycle revision already has a current pointer';
    END IF;
  ELSIF NEW."action" = 'REPLACED' THEN
    SELECT * INTO active_row
      FROM public.electronic_invoice_preparation_currents current_row
     WHERE current_row."tenantId" = NEW."tenantId"
       AND current_row."billingInvoiceId" = NEW."billingInvoiceId"
       AND current_row."environment" = NEW."environment";
    IF NOT FOUND
       OR active_row."currentDraftId" <> NEW."previousDraftId"
       OR active_row."revision" + 1 <> NEW."revision"
       OR NOT public.is_safe_electronic_invoice_preparation_draft(
         NEW."previousDraftId", NEW."tenantId", NEW."billingInvoiceId", NEW."environment"
       ) THEN
      RAISE EXCEPTION 'Replacement lifecycle event does not match the active safe draft';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unsupported preparation lifecycle action';
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_electronic_invoice_preparation_revision_insert() FROM PUBLIC;
CREATE TRIGGER "electronic_invoice_preparation_revisions_insert_guard"
  BEFORE INSERT ON public.electronic_invoice_preparation_revisions
  FOR EACH ROW EXECUTE FUNCTION public.guard_electronic_invoice_preparation_revision_insert();

CREATE FUNCTION public.guard_electronic_invoice_preparation_current()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  lifecycle_row public.electronic_invoice_preparation_revisions%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'The current preparation pointer cannot be deleted';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW."revision" <> 1 OR NEW."version" <> 1 THEN
      RAISE EXCEPTION 'Initial current pointer must start at revision and version 1';
    END IF;
    SELECT * INTO lifecycle_row
      FROM public.electronic_invoice_preparation_revisions event
     WHERE event."tenantId" = NEW."tenantId"
       AND event."billingInvoiceId" = NEW."billingInvoiceId"
       AND event."environment" = NEW."environment"
       AND event."revision" = NEW."revision"
       AND event."draftId" = NEW."currentDraftId"
       AND event."action" IN ('BASELINE_IMPORTED', 'CREATED');
    IF NOT FOUND OR NOT public.is_safe_electronic_invoice_preparation_draft(
      NEW."currentDraftId", NEW."tenantId", NEW."billingInvoiceId", NEW."environment"
    ) THEN
      RAISE EXCEPTION 'Initial pointer must target its safe lifecycle revision';
    END IF;
    RETURN NEW;
  END IF;

  IF ROW(OLD."tenantId", OLD."billingInvoiceId", OLD."environment")
       IS DISTINCT FROM ROW(NEW."tenantId", NEW."billingInvoiceId", NEW."environment")
     OR NEW."currentDraftId" = OLD."currentDraftId"
     OR NEW."revision" <> OLD."revision" + 1
     OR NEW."version" <> OLD."version" + 1 THEN
    RAISE EXCEPTION 'Current preparation pointer identity or version is invalid';
  END IF;

  SELECT * INTO lifecycle_row
    FROM public.electronic_invoice_preparation_revisions event
   WHERE event."tenantId" = NEW."tenantId"
     AND event."billingInvoiceId" = NEW."billingInvoiceId"
     AND event."environment" = NEW."environment"
     AND event."revision" = NEW."revision"
     AND event."draftId" = NEW."currentDraftId"
     AND event."previousDraftId" = OLD."currentDraftId"
     AND event."action" = 'REPLACED';
  IF NOT FOUND
     OR NOT public.is_safe_electronic_invoice_preparation_draft(
       OLD."currentDraftId", OLD."tenantId", OLD."billingInvoiceId", OLD."environment"
     )
     OR NOT public.is_safe_electronic_invoice_preparation_draft(
       NEW."currentDraftId", NEW."tenantId", NEW."billingInvoiceId", NEW."environment"
     ) THEN
    RAISE EXCEPTION 'Pointer replacement requires an audited event and safe drafts on both sides';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_electronic_invoice_preparation_current() FROM PUBLIC;
CREATE TRIGGER "electronic_invoice_preparation_currents_guard"
  BEFORE INSERT OR UPDATE OR DELETE ON public.electronic_invoice_preparation_currents
  FOR EACH ROW EXECUTE FUNCTION public.guard_electronic_invoice_preparation_current();

CREATE FUNCTION public.assert_electronic_invoice_preparation_lifecycle()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."versionBorradorPreparacion" = 'electronic-invoice-preparation-draft/v3'
     AND NOT EXISTS (
       SELECT 1 FROM public.electronic_invoice_preparation_revisions event
        WHERE event."tenantId" = NEW."tenantId" AND event."draftId" = NEW."id"
     ) THEN
    RAISE EXCEPTION 'Every tagged preparation draft requires an immutable lifecycle event';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.assert_electronic_invoice_preparation_lifecycle() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER "facturas_electronicas_preparation_lifecycle_required"
  AFTER INSERT ON public.facturas_electronicas
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.assert_electronic_invoice_preparation_lifecycle();

CREATE FUNCTION public.assert_electronic_invoice_preparation_revision_is_current()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.electronic_invoice_preparation_currents current_row
     WHERE current_row."tenantId" = NEW."tenantId"
       AND current_row."billingInvoiceId" = NEW."billingInvoiceId"
       AND current_row."environment" = NEW."environment"
       AND current_row."revision" = NEW."revision"
       AND current_row."currentDraftId" = NEW."draftId"
  ) THEN
    RAISE EXCEPTION 'A preparation lifecycle revision must commit as the current pointer';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.assert_electronic_invoice_preparation_revision_is_current() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER "electronic_invoice_preparation_revision_current_required"
  AFTER INSERT ON public.electronic_invoice_preparation_revisions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.assert_electronic_invoice_preparation_revision_is_current();

-- Replace the former one-draft unique key only after baseline lifecycle rows
-- and pointers exist. Every subsequent tagged insert must add its event before
-- transaction commit, enforced by the deferred constraint above.
DROP INDEX public."facturas_electronicas_preparation_draft_identity_key";
CREATE INDEX "facturas_electronicas_preparation_draft_identity_idx"
  ON public.facturas_electronicas("tenantId", "billingInvoiceId", "ambientePreparacion")
  WHERE "billingInvoiceId" IS NOT NULL AND "versionBorradorPreparacion" IS NOT NULL;

ALTER TABLE public.electronic_invoice_preparation_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.electronic_invoice_preparation_revisions FORCE ROW LEVEL SECURITY;
CREATE POLICY "electronic_invoice_preparation_revisions_tenant_policy"
  ON public.electronic_invoice_preparation_revisions
  USING ("tenantId" = (SELECT audit_private.current_tenant_id()))
  WITH CHECK ("tenantId" = (SELECT audit_private.current_tenant_id()));

ALTER TABLE public.electronic_invoice_preparation_currents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.electronic_invoice_preparation_currents FORCE ROW LEVEL SECURITY;
CREATE POLICY "electronic_invoice_preparation_currents_tenant_policy"
  ON public.electronic_invoice_preparation_currents
  USING ("tenantId" = (SELECT audit_private.current_tenant_id()))
  WITH CHECK ("tenantId" = (SELECT audit_private.current_tenant_id()));

REVOKE ALL PRIVILEGES ON TABLE public.electronic_invoice_preparation_revisions FROM PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE public.electronic_invoice_preparation_currents FROM PUBLIC;
DO $$
DECLARE runtime_role RECORD;
BEGIN
  FOR runtime_role IN
    SELECT rolname FROM pg_catalog.pg_roles
     WHERE rolname IN ('saas_api_runtime', 'saas_ci_runtime')
  LOOP
    EXECUTE format('GRANT SELECT, INSERT ON TABLE public.electronic_invoice_preparation_revisions TO %I', runtime_role.rolname);
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION public.is_safe_electronic_invoice_preparation_draft(TEXT, TEXT, TEXT, public."AmbienteEmisorElectronico") TO %I',
      runtime_role.rolname
    );
    EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.electronic_invoice_preparation_revisions FROM %I', runtime_role.rolname);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE public.electronic_invoice_preparation_currents TO %I', runtime_role.rolname);
    EXECUTE format('REVOKE DELETE, TRUNCATE ON TABLE public.electronic_invoice_preparation_currents FROM %I', runtime_role.rolname);
  END LOOP;
END;
$$;

ALTER TABLE public.facturas_electronicas FORCE ROW LEVEL SECURITY;
ALTER TABLE public.lineas_facturas_electronicas FORCE ROW LEVEL SECURITY;
ALTER TABLE public.transmisiones_facturas_electronicas FORCE ROW LEVEL SECURITY;
ALTER TABLE public.transiciones_facturas_electronicas FORCE ROW LEVEL SECURITY;

COMMIT;
