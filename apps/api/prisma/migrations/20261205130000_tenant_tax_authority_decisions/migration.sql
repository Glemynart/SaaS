BEGIN;

DO $$
DECLARE
  snapshot_owner_oid OID;
  session_user_oid OID;
  session_user_is_superuser BOOLEAN;
BEGIN
  SELECT oid, rolsuper INTO session_user_oid, session_user_is_superuser
    FROM pg_catalog.pg_roles WHERE rolname = session_user;
  SELECT oid INTO snapshot_owner_oid
    FROM pg_catalog.pg_roles
   WHERE rolname = 'saas_fiscal_snapshot_function_owner';
  IF snapshot_owner_oid IS NULL THEN
    IF NOT session_user_is_superuser THEN
      RAISE EXCEPTION 'Pre-create saas_fiscal_snapshot_function_owner and grant temporary SET-only membership to the migration identity';
    END IF;
    CREATE ROLE saas_fiscal_snapshot_function_owner
      NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT
      NOREPLICATION NOBYPASSRLS;
    SELECT oid INTO snapshot_owner_oid
      FROM pg_catalog.pg_roles
     WHERE rolname = 'saas_fiscal_snapshot_function_owner';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles
     WHERE oid = snapshot_owner_oid
       AND (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit
            OR rolreplication OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'saas_fiscal_snapshot_function_owner has unsafe role attributes';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_auth_members
     WHERE member = snapshot_owner_oid
  ) THEN
    RAISE EXCEPTION 'saas_fiscal_snapshot_function_owner must not inherit another role';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_auth_members
     WHERE roleid = snapshot_owner_oid AND member <> session_user_oid
  ) THEN
    RAISE EXCEPTION 'Only the migration identity may temporarily SET saas_fiscal_snapshot_function_owner';
  END IF;
  IF NOT session_user_is_superuser
     AND NOT EXISTS (
       SELECT 1 FROM pg_catalog.pg_auth_members
        WHERE roleid = snapshot_owner_oid
          AND member = session_user_oid
          AND set_option
          AND NOT inherit_option
          AND NOT admin_option
     ) THEN
    RAISE EXCEPTION 'Migration identity must have temporary SET-only membership in saas_fiscal_snapshot_function_owner';
  END IF;
END;
$$;

CREATE TYPE "TaxAuthorityEvidenceKind" AS ENUM (
  'AUTHORITY_DESIGNATION', 'TAX_APPLICABILITY', 'SELF_REVIEW_EXCEPTION', 'OFFICIAL_REFERENCE'
);
CREATE TYPE public."TaxAuthorityCapability" AS ENUM (
  'CONSULT_PROPOSALS', 'CREATE_PROPOSALS', 'REVIEW_PROPOSALS', 'APPROVE_PROPOSALS',
  'REJECT_PROPOSALS', 'SUPERSEDE_DECISIONS', 'REVOKE_DECISIONS',
  'MANAGE_DELEGATIONS', 'APPLY_TREATMENT', 'SELF_REVIEW_EXCEPTION'
);
CREATE TYPE "ProductTaxDecisionAction" AS ENUM ('APPROVE', 'REJECT', 'REVOKE', 'SUPERSEDE');

ALTER TABLE "product_tax_declarations"
  ADD CONSTRAINT "product_tax_declarations_snapshot_key"
  UNIQUE ("id", "tenantId", "productServiceId", "version", "contentHash");

ALTER TABLE "lineas_facturas_electronicas"
  ADD COLUMN "productServiceId" TEXT,
  ADD CONSTRAINT "lineas_fe_id_tenant_product_key"
    UNIQUE ("id", "tenantId", "productServiceId"),
  ADD CONSTRAINT "lineas_fe_product_tenant_fkey"
    FOREIGN KEY ("productServiceId", "tenantId")
    REFERENCES "product_services"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "tax_authority_evidence" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tenantId" TEXT NOT NULL,
  "kind" "TaxAuthorityEvidenceKind" NOT NULL,
  "objectKey" VARCHAR(500) NOT NULL,
  "sha256" CHAR(64) NOT NULL,
  "sourceLabel" VARCHAR(160) NOT NULL,
  "sourceReference" VARCHAR(500),
  "recordedByUserId" TEXT NOT NULL,
  CONSTRAINT "tax_authority_evidence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "tax_authority_evidence_id_tenant_key" UNIQUE ("id", "tenantId"),
  CONSTRAINT "tax_authority_evidence_object_key" UNIQUE ("tenantId", "objectKey"),
  CONSTRAINT "tax_authority_evidence_tenant_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_authority_evidence_recorder_tenant_fkey"
    FOREIGN KEY ("tenantId", "recordedByUserId") REFERENCES "users"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_authority_evidence_hash_check" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "tax_authority_evidence_private_key_check"
    CHECK ("objectKey" LIKE ('tenants/' || "tenantId" || '/tax-authority/%') AND "objectKey" !~ '(^/|\\|://|(^|/)\.\.(/|$))'),
  CONSTRAINT "tax_authority_evidence_source_check" CHECK (length(btrim("sourceLabel")) > 0)
);
CREATE INDEX "tax_authority_evidence_tenant_kind_created_idx"
  ON "tax_authority_evidence"("tenantId", "kind", "createdAt");

CREATE TABLE "tax_authority_designations" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tenantId" TEXT NOT NULL,
  "subjectUserId" TEXT NOT NULL,
  "verifiedByUserId" TEXT NOT NULL,
  "evidenceId" TEXT NOT NULL,
  "scope" JSONB NOT NULL,
  "validFrom" DATE NOT NULL,
  "validUntil" DATE,
  CONSTRAINT "tax_authority_designations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "tax_authority_designations_id_tenant_key" UNIQUE ("id", "tenantId"),
  CONSTRAINT "tax_authority_designations_tenant_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_authority_designations_subject_tenant_fkey"
    FOREIGN KEY ("tenantId", "subjectUserId") REFERENCES "users"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_authority_designations_verifier_tenant_fkey"
    FOREIGN KEY ("tenantId", "verifiedByUserId") REFERENCES "users"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_authority_designations_evidence_tenant_fkey"
    FOREIGN KEY ("evidenceId", "tenantId") REFERENCES "tax_authority_evidence"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_authority_designations_scope_check"
    CHECK (jsonb_typeof("scope") = 'object' AND jsonb_typeof("scope" -> 'capabilities') = 'array'),
  CONSTRAINT "tax_authority_designations_dates_check"
    CHECK ("validUntil" IS NULL OR "validFrom" <= "validUntil")
);
CREATE INDEX "tax_authority_designations_subject_validity_idx"
  ON "tax_authority_designations"("tenantId", "subjectUserId", "validFrom", "validUntil");

CREATE TABLE "tax_authority_designation_revocations" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tenantId" TEXT NOT NULL,
  "designationId" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  CONSTRAINT "tax_authority_designation_revocations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "tax_auth_design_rev_design_tenant_key" UNIQUE ("designationId", "tenantId"),
  CONSTRAINT "tax_auth_design_rev_id_tenant_key" UNIQUE ("id", "tenantId"),
  CONSTRAINT "tax_authority_designation_revocations_designation_tenant_fkey"
    FOREIGN KEY ("designationId", "tenantId") REFERENCES "tax_authority_designations"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_authority_designation_revocations_actor_tenant_fkey"
    FOREIGN KEY ("tenantId", "actorUserId") REFERENCES "users"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_authority_designation_revocations_reason_check" CHECK (length(btrim("reason")) > 0)
);

CREATE TABLE "tax_capability_grants" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tenantId" TEXT NOT NULL,
  "granteeUserId" TEXT NOT NULL,
  "createdByUserId" TEXT NOT NULL,
  "sourceDesignationId" TEXT,
  "parentGrantId" TEXT,
  "authorityEvidenceId" TEXT,
  "reason" VARCHAR(500) NOT NULL,
  "idempotencyKey" VARCHAR(36) NOT NULL,
  "validFrom" DATE NOT NULL,
  "validUntil" DATE,
  CONSTRAINT "tax_capability_grants_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "tax_capability_grants_id_tenant_key" UNIQUE ("id", "tenantId"),
  CONSTRAINT "tax_capability_grants_idempotency_key" UNIQUE ("tenantId", "idempotencyKey"),
  CONSTRAINT "tax_capability_grants_tenant_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_capability_grants_grantee_tenant_fkey"
    FOREIGN KEY ("tenantId", "granteeUserId") REFERENCES "users"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_capability_grants_creator_tenant_fkey"
    FOREIGN KEY ("tenantId", "createdByUserId") REFERENCES "users"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_capability_grants_designation_tenant_fkey"
    FOREIGN KEY ("sourceDesignationId", "tenantId") REFERENCES "tax_authority_designations"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_capability_grants_parent_tenant_fkey"
    FOREIGN KEY ("parentGrantId", "tenantId") REFERENCES "tax_capability_grants"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_capability_grants_authority_evidence_tenant_fkey"
    FOREIGN KEY ("authorityEvidenceId", "tenantId") REFERENCES "tax_authority_evidence"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_capability_grants_origin_check"
    CHECK (("sourceDesignationId" IS NOT NULL) <> ("parentGrantId" IS NOT NULL)),
  CONSTRAINT "tax_capability_grants_dates_check"
    CHECK (("validUntil" IS NULL OR "validFrom" <= "validUntil") AND length(btrim("reason")) > 0)
);
CREATE INDEX "tax_capability_grants_grantee_validity_idx"
  ON "tax_capability_grants"("tenantId", "granteeUserId", "validFrom", "validUntil");
CREATE INDEX "tax_capability_grants_parent_idx"
  ON "tax_capability_grants"("tenantId", "parentGrantId");

CREATE TABLE "tax_capability_grant_capabilities" (
  "tenantId" TEXT NOT NULL,
  "grantId" TEXT NOT NULL,
  "capability" public."TaxAuthorityCapability" NOT NULL,
  CONSTRAINT "tax_capability_grant_capabilities_pkey" PRIMARY KEY ("tenantId", "grantId", "capability"),
  CONSTRAINT "tax_capability_grant_capabilities_grant_tenant_fkey"
    FOREIGN KEY ("grantId", "tenantId") REFERENCES "tax_capability_grants"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "tax_capability_grant_revocations" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tenantId" TEXT NOT NULL,
  "grantId" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "idempotencyKey" VARCHAR(36) NOT NULL,
  CONSTRAINT "tax_capability_grant_revocations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "tax_grant_rev_grant_tenant_key" UNIQUE ("grantId", "tenantId"),
  CONSTRAINT "tax_grant_rev_id_tenant_key" UNIQUE ("id", "tenantId"),
  CONSTRAINT "tax_grant_rev_idempotency_key" UNIQUE ("tenantId", "idempotencyKey"),
  CONSTRAINT "tax_capability_grant_revocations_grant_tenant_fkey"
    FOREIGN KEY ("grantId", "tenantId") REFERENCES "tax_capability_grants"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_capability_grant_revocations_actor_tenant_fkey"
    FOREIGN KEY ("tenantId", "actorUserId") REFERENCES "users"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tax_capability_grant_revocations_reason_check" CHECK (length(btrim("reason")) > 0)
);

CREATE TABLE "product_tax_decisions" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tenantId" TEXT NOT NULL,
  "productServiceId" TEXT NOT NULL,
  "declarationId" TEXT NOT NULL,
  "declarationVersion" INTEGER NOT NULL,
  "declarationHash" CHAR(64) NOT NULL,
  "sequence" INTEGER NOT NULL,
  "action" "ProductTaxDecisionAction" NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "authorityGrantId" TEXT NOT NULL,
  "selfReviewExceptionGrantId" TEXT,
  "applicabilityEvidenceId" TEXT,
  "relatedDecisionId" TEXT,
  "replacementDecisionId" TEXT,
  "reason" VARCHAR(500) NOT NULL,
  "idempotencyKey" VARCHAR(36) NOT NULL,
  "validFrom" DATE,
  "validUntil" DATE,
  CONSTRAINT "product_tax_decisions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_tax_decisions_id_tenant_key" UNIQUE ("id", "tenantId"),
  CONSTRAINT "product_tax_decisions_snapshot_key" UNIQUE ("id", "tenantId", "productServiceId", "declarationId", "declarationVersion", "declarationHash"),
  CONSTRAINT "product_tax_decisions_sequence_key" UNIQUE ("tenantId", "declarationId", "sequence"),
  CONSTRAINT "product_tax_decisions_idempotency_key" UNIQUE ("tenantId", "declarationId", "idempotencyKey"),
  CONSTRAINT "product_tax_decisions_tenant_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_tax_decisions_product_tenant_fkey"
    FOREIGN KEY ("productServiceId", "tenantId") REFERENCES "product_services"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_tax_decisions_declaration_snapshot_fkey"
    FOREIGN KEY ("declarationId", "tenantId", "productServiceId", "declarationVersion", "declarationHash")
    REFERENCES "product_tax_declarations"("id", "tenantId", "productServiceId", "version", "contentHash") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_tax_decisions_actor_tenant_fkey"
    FOREIGN KEY ("tenantId", "actorUserId") REFERENCES "users"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_tax_decisions_authority_grant_tenant_fkey"
    FOREIGN KEY ("authorityGrantId", "tenantId") REFERENCES "tax_capability_grants"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_tax_decisions_self_review_grant_tenant_fkey"
    FOREIGN KEY ("selfReviewExceptionGrantId", "tenantId") REFERENCES "tax_capability_grants"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_tax_decisions_evidence_tenant_fkey"
    FOREIGN KEY ("applicabilityEvidenceId", "tenantId") REFERENCES "tax_authority_evidence"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_tax_decisions_related_tenant_fkey"
    FOREIGN KEY ("relatedDecisionId", "tenantId") REFERENCES "product_tax_decisions"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_tax_decisions_replacement_tenant_fkey"
    FOREIGN KEY ("replacementDecisionId", "tenantId") REFERENCES "product_tax_decisions"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_tax_decisions_values_check"
    CHECK ("sequence" > 0 AND "declarationVersion" > 0 AND length(btrim("reason")) > 0),
  CONSTRAINT "product_tax_decisions_validity_check"
    CHECK ("validUntil" IS NULL OR ("validFrom" IS NOT NULL AND "validFrom" <= "validUntil")),
  CONSTRAINT "product_tax_decisions_action_shape_check"
    CHECK (
      ("action" = 'APPROVE' AND "applicabilityEvidenceId" IS NOT NULL AND "validFrom" IS NOT NULL AND "relatedDecisionId" IS NULL AND "replacementDecisionId" IS NULL)
      OR ("action" = 'REJECT' AND "relatedDecisionId" IS NULL AND "replacementDecisionId" IS NULL)
      OR ("action" = 'REVOKE' AND "relatedDecisionId" IS NOT NULL AND "replacementDecisionId" IS NULL)
      OR ("action" = 'SUPERSEDE' AND "relatedDecisionId" IS NOT NULL AND "replacementDecisionId" IS NOT NULL)
    )
);
CREATE INDEX "product_tax_decisions_tenant_product_created_idx"
  ON "product_tax_decisions"("tenantId", "productServiceId", "createdAt");

CREATE TABLE "fiscal_tax_treatment_snapshots" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tenantId" TEXT NOT NULL,
  "electronicInvoiceLineId" TEXT NOT NULL,
  "productServiceId" TEXT NOT NULL,
  "declarationId" TEXT NOT NULL,
  "declarationVersion" INTEGER NOT NULL,
  "declarationHash" CHAR(64) NOT NULL,
  "decisionId" TEXT NOT NULL,
  "applicationGrantId" TEXT NOT NULL,
  "applicabilityEvidenceId" TEXT NOT NULL,
  "capturedByUserId" TEXT NOT NULL,
  "applicableOn" DATE NOT NULL,
  "subtotalSnapshot" DECIMAL(14,2) NOT NULL,
  "taxRateSnapshot" DECIMAL(5,2),
  "taxAmountSnapshot" DECIMAL(14,2) NOT NULL,
  "componentsSnapshot" JSONB NOT NULL,
  "snapshotHash" CHAR(64) NOT NULL,
  CONSTRAINT "fiscal_tax_treatment_snapshots_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fiscal_tax_treatment_snapshots_line_key" UNIQUE ("tenantId", "electronicInvoiceLineId"),
  CONSTRAINT "fiscal_tax_treatment_snapshots_id_tenant_key" UNIQUE ("id", "tenantId"),
  CONSTRAINT "fiscal_tax_treatment_snapshots_line_product_key" UNIQUE ("electronicInvoiceLineId", "tenantId", "productServiceId"),
  CONSTRAINT "fiscal_tax_treatment_snapshots_tenant_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "fiscal_tax_treatment_snapshots_line_product_tenant_fkey"
    FOREIGN KEY ("electronicInvoiceLineId", "tenantId", "productServiceId") REFERENCES "lineas_facturas_electronicas"("id", "tenantId", "productServiceId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "fiscal_tax_treatment_snapshots_product_tenant_fkey"
    FOREIGN KEY ("productServiceId", "tenantId") REFERENCES "product_services"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "fiscal_tax_treatment_snapshots_declaration_fkey"
    FOREIGN KEY ("declarationId", "tenantId", "productServiceId", "declarationVersion", "declarationHash") REFERENCES "product_tax_declarations"("id", "tenantId", "productServiceId", "version", "contentHash") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "fiscal_tax_treatment_snapshots_decision_fkey"
    FOREIGN KEY ("decisionId", "tenantId", "productServiceId", "declarationId", "declarationVersion", "declarationHash") REFERENCES "product_tax_decisions"("id", "tenantId", "productServiceId", "declarationId", "declarationVersion", "declarationHash") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "fiscal_tax_treatment_snapshots_application_grant_tenant_fkey"
    FOREIGN KEY ("applicationGrantId", "tenantId") REFERENCES "tax_capability_grants"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "fiscal_tax_treatment_snapshots_evidence_tenant_fkey"
    FOREIGN KEY ("applicabilityEvidenceId", "tenantId") REFERENCES "tax_authority_evidence"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "fiscal_tax_treatment_snapshots_captor_tenant_fkey"
    FOREIGN KEY ("tenantId", "capturedByUserId") REFERENCES "users"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "fiscal_tax_treatment_snapshots_amounts_check"
    CHECK ("subtotalSnapshot" >= 0 AND "taxAmountSnapshot" >= 0 AND ("taxRateSnapshot" IS NULL OR "taxRateSnapshot" BETWEEN 0 AND 100)),
  CONSTRAINT "fiscal_tax_treatment_snapshots_hash_check"
    CHECK ("declarationHash" ~ '^[0-9a-f]{64}$' AND "snapshotHash" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "fiscal_tax_treatment_snapshots_components_check"
    CHECK (jsonb_typeof("componentsSnapshot") = 'array')
);
CREATE INDEX "fiscal_tax_treatment_snapshots_tenant_product_date_idx"
  ON "fiscal_tax_treatment_snapshots"("tenantId", "productServiceId", "applicableOn");

GRANT SELECT ("id", "snapshotHash", "tenantId", "electronicInvoiceLineId")
ON TABLE public.fiscal_tax_treatment_snapshots
TO saas_fiscal_snapshot_function_owner;
SET ROLE saas_audit_log_function_owner;
GRANT USAGE ON SCHEMA audit_private TO saas_fiscal_snapshot_function_owner;
GRANT CREATE ON SCHEMA audit_private TO saas_fiscal_snapshot_function_owner;
RESET ROLE;
SET ROLE saas_fiscal_snapshot_function_owner;
CREATE FUNCTION audit_private.protect_fiscal_snapshotted_invoice_line() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.fiscal_tax_treatment_snapshots snapshot
     WHERE snapshot."tenantId" = OLD."tenantId"
       AND snapshot."electronicInvoiceLineId" = OLD."id"
  ) THEN
    RAISE EXCEPTION 'A line with a fiscal treatment snapshot is immutable'
      USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION audit_private.protect_fiscal_snapshotted_invoice_line() FROM PUBLIC;
DO $$
BEGIN
  EXECUTE format(
    'GRANT EXECUTE ON FUNCTION audit_private.protect_fiscal_snapshotted_invoice_line() TO %I',
    session_user
  );
END;
$$;
RESET ROLE;
CREATE TRIGGER "lineas_fe_fiscal_snapshot_immutability"
  BEFORE UPDATE OR DELETE ON "lineas_facturas_electronicas"
  FOR EACH ROW EXECUTE FUNCTION audit_private.protect_fiscal_snapshotted_invoice_line();
SET ROLE saas_fiscal_snapshot_function_owner;
DO $$
BEGIN
  EXECUTE format(
    'REVOKE EXECUTE ON FUNCTION audit_private.protect_fiscal_snapshotted_invoice_line() FROM %I',
    session_user
  );
END;
$$;
RESET ROLE;

CREATE FUNCTION public.reject_tax_authority_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Tax authority, decision, and snapshot records are append-only'
    USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION public.reject_tax_authority_mutation() FROM PUBLIC;

DO $$
DECLARE table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'tax_authority_evidence', 'tax_authority_designations',
    'tax_authority_designation_revocations', 'tax_capability_grants',
    'tax_capability_grant_capabilities', 'tax_capability_grant_revocations',
    'product_tax_decisions', 'fiscal_tax_treatment_snapshots'
  ] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.reject_tax_authority_mutation()', table_name || '_append_only', table_name);
  END LOOP;
END;
$$;

GRANT SELECT ON TABLE
  public.tax_authority_evidence, public.tax_authority_designations,
  public.tax_authority_designation_revocations, public.tax_capability_grants,
  public.tax_capability_grant_capabilities, public.tax_capability_grant_revocations
TO saas_audit_log_function_owner;
SET ROLE saas_audit_log_function_owner;
CREATE FUNCTION audit_private.tax_actor_has_capability(
  p_tenant_id TEXT,
  p_actor_id TEXT,
  p_grant_id TEXT,
  p_capability public."TaxAuthorityCapability"
) RETURNS BOOLEAN
LANGUAGE SQL STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  WITH RECURSIVE grant_chain AS (
    SELECT g."id", g."tenantId", g."granteeUserId", g."createdByUserId",
           g."sourceDesignationId", g."parentGrantId", g."authorityEvidenceId", g."validFrom", g."validUntil",
           ARRAY[g."id"]::TEXT[] AS path
      FROM public.tax_capability_grants g
     WHERE g."id" = p_grant_id AND g."tenantId" = p_tenant_id
       AND g."granteeUserId" = p_actor_id
    UNION ALL
    SELECT parent."id", parent."tenantId", parent."granteeUserId", parent."createdByUserId",
           parent."sourceDesignationId", parent."parentGrantId", parent."authorityEvidenceId", parent."validFrom", parent."validUntil",
           child.path || parent."id"
      FROM public.tax_capability_grants parent
      JOIN grant_chain child ON child."parentGrantId" = parent."id" AND child."tenantId" = parent."tenantId"
     WHERE NOT parent."id" = ANY(child.path)
  )
  SELECT p_tenant_id IS NOT DISTINCT FROM audit_private.current_tenant_id()
     AND p_actor_id IS NOT DISTINCT FROM audit_private.current_actor_id()
     AND EXISTS (
    SELECT 1
      FROM grant_chain leaf
     WHERE leaf."id" = p_grant_id
       AND EXISTS (SELECT 1 FROM public.tax_capability_grant_capabilities c
                    WHERE c."tenantId" = p_tenant_id AND c."grantId" = p_grant_id AND c."capability" = p_capability)
       AND NOT EXISTS (
         SELECT 1 FROM grant_chain g
          WHERE g."validFrom" > CURRENT_DATE OR (g."validUntil" IS NOT NULL AND g."validUntil" < CURRENT_DATE)
             OR EXISTS (SELECT 1 FROM public.tax_capability_grant_revocations r
                         WHERE r."tenantId" = g."tenantId" AND r."grantId" = g."id")
       )
       AND EXISTS (
         SELECT 1 FROM grant_chain root
         JOIN public.tax_authority_designations d
           ON d."id" = root."sourceDesignationId" AND d."tenantId" = root."tenantId"
         JOIN public.tax_authority_evidence designation_evidence
           ON designation_evidence."id" = d."evidenceId"
          AND designation_evidence."tenantId" = d."tenantId"
          AND designation_evidence."kind" = 'AUTHORITY_DESIGNATION'
         JOIN public.tax_capability_grant_capabilities rc
           ON rc."tenantId" = root."tenantId" AND rc."grantId" = root."id" AND rc."capability" = p_capability
         WHERE root."parentGrantId" IS NULL
           AND d."subjectUserId" = root."granteeUserId"
           AND d."validFrom" <= CURRENT_DATE
           AND (d."validUntil" IS NULL OR d."validUntil" >= CURRENT_DATE)
           AND d."scope" -> 'capabilities' ? p_capability::TEXT
           AND (p_capability <> 'SELF_REVIEW_EXCEPTION'::public."TaxAuthorityCapability"
                OR EXISTS (
                  SELECT 1 FROM public.tax_authority_evidence exception_evidence
                   WHERE exception_evidence."id" = root."authorityEvidenceId"
                     AND exception_evidence."tenantId" = root."tenantId"
                     AND exception_evidence."kind" = 'SELF_REVIEW_EXCEPTION'
                ))
           AND NOT EXISTS (SELECT 1 FROM public.tax_authority_designation_revocations dr
                            WHERE dr."tenantId" = d."tenantId" AND dr."designationId" = d."id")
       )
       AND NOT EXISTS (
         SELECT 1
           FROM grant_chain child
           JOIN public.tax_capability_grants parent
             ON parent."id" = child."parentGrantId" AND parent."tenantId" = child."tenantId"
          WHERE NOT (
            EXISTS (SELECT 1 FROM public.tax_capability_grant_capabilities pc
                     WHERE pc."tenantId" = parent."tenantId" AND pc."grantId" = parent."id"
                       AND pc."capability" = 'MANAGE_DELEGATIONS'::public."TaxAuthorityCapability")
            AND EXISTS (SELECT 1 FROM public.tax_capability_grant_capabilities pc
                         WHERE pc."tenantId" = parent."tenantId" AND pc."grantId" = parent."id"
                           AND pc."capability" = p_capability)
          )
       )
  )
$$;
REVOKE ALL ON FUNCTION audit_private.tax_actor_has_capability(TEXT, TEXT, TEXT, public."TaxAuthorityCapability") FROM PUBLIC;
GRANT EXECUTE ON FUNCTION audit_private.tax_actor_has_capability(TEXT, TEXT, TEXT, public."TaxAuthorityCapability")
  TO saas_fiscal_snapshot_function_owner;
RESET ROLE;
SET ROLE saas_fiscal_snapshot_function_owner;
CREATE FUNCTION audit_private.find_fiscal_treatment_snapshot(
  p_tenant_id TEXT,
  p_line_id TEXT,
  p_application_grant_id TEXT
) RETURNS TABLE (id TEXT, "snapshotHash" TEXT)
LANGUAGE SQL STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT snapshot."id", snapshot."snapshotHash"
    FROM public.fiscal_tax_treatment_snapshots AS snapshot
   WHERE snapshot."tenantId" = p_tenant_id
     AND snapshot."electronicInvoiceLineId" = p_line_id
     AND p_tenant_id IS NOT NULL
     AND p_tenant_id IS NOT DISTINCT FROM audit_private.current_tenant_id()
     AND audit_private.current_actor_id() IS NOT NULL
     AND audit_private.tax_actor_has_capability(
       p_tenant_id,
       audit_private.current_actor_id(),
       p_application_grant_id,
       'APPLY_TREATMENT'::public."TaxAuthorityCapability"
     )
$$;
REVOKE ALL ON FUNCTION audit_private.find_fiscal_treatment_snapshot(TEXT, TEXT, TEXT) FROM PUBLIC;
DO $$
DECLARE runtime_role RECORD;
BEGIN
  FOR runtime_role IN SELECT rolname FROM pg_catalog.pg_roles WHERE rolname IN ('saas_api_runtime', 'saas_ci_runtime') LOOP
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION audit_private.find_fiscal_treatment_snapshot(TEXT, TEXT, TEXT) TO %I',
      runtime_role.rolname
    );
  END LOOP;
END;
$$;
RESET ROLE;
SET ROLE saas_audit_log_function_owner;
REVOKE CREATE ON SCHEMA audit_private FROM saas_fiscal_snapshot_function_owner;
RESET ROLE;

-- Replace tenant-only proposal access with the explicit tenant-scoped
-- authority model. A global ADMIN role is not a tax capability.
DROP POLICY IF EXISTS "product_tax_declarations_tenant_policy" ON "product_tax_declarations";
CREATE POLICY "product_tax_declarations_tenant_policy"
  ON "product_tax_declarations"
  USING (
    "tenantId" = (SELECT audit_private.current_tenant_id())
    AND EXISTS (
      SELECT 1
        FROM public.tax_capability_grants g
        JOIN public.tax_capability_grant_capabilities c
          ON c."tenantId" = g."tenantId" AND c."grantId" = g."id"
       WHERE g."tenantId" = "product_tax_declarations"."tenantId"
         AND g."granteeUserId" = (SELECT audit_private.current_actor_id())
         AND c."capability" IN ('CONSULT_PROPOSALS', 'REVIEW_PROPOSALS', 'APPLY_TREATMENT')
         AND audit_private.tax_actor_has_capability(
           g."tenantId", g."granteeUserId", g."id", c."capability"
         )
    )
  )
  WITH CHECK (
    "tenantId" = (SELECT audit_private.current_tenant_id())
    AND "actorId" = (SELECT audit_private.current_actor_id())
    AND EXISTS (
      SELECT 1
        FROM public.tax_capability_grants g
       WHERE g."tenantId" = "product_tax_declarations"."tenantId"
         AND g."granteeUserId" = (SELECT audit_private.current_actor_id())
         AND audit_private.tax_actor_has_capability(
           g."tenantId", g."granteeUserId", g."id", 'CREATE_PROPOSALS'
         )
    )
  );

DROP POLICY IF EXISTS "product_tax_declaration_components_tenant_policy" ON "product_tax_declaration_components";
CREATE POLICY "product_tax_declaration_components_tenant_policy"
  ON "product_tax_declaration_components"
  USING (
    "tenantId" = (SELECT audit_private.current_tenant_id())
    AND EXISTS (
      SELECT 1 FROM public.product_tax_declarations d
       WHERE d."id" = "product_tax_declaration_components"."declarationId"
         AND d."tenantId" = "product_tax_declaration_components"."tenantId"
    )
  )
  WITH CHECK (
    "tenantId" = (SELECT audit_private.current_tenant_id())
    AND EXISTS (
      SELECT 1 FROM public.product_tax_declarations d
       WHERE d."id" = "product_tax_declaration_components"."declarationId"
         AND d."tenantId" = "product_tax_declaration_components"."tenantId"
         AND d."actorId" = (SELECT audit_private.current_actor_id())
         AND EXISTS (
           SELECT 1 FROM public.tax_capability_grants g
            WHERE g."tenantId" = d."tenantId"
              AND g."granteeUserId" = (SELECT audit_private.current_actor_id())
              AND audit_private.tax_actor_has_capability(
                g."tenantId", g."granteeUserId", g."id", 'CREATE_PROPOSALS'
              )
         )
    )
  );

ALTER TABLE "tax_authority_evidence" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tax_authority_evidence" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tax_authority_evidence_tenant_policy" ON "tax_authority_evidence"
  USING ("tenantId" = (SELECT audit_private.current_tenant_id()));

ALTER TABLE "tax_authority_designations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tax_authority_designations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tax_authority_designations_tenant_policy" ON "tax_authority_designations"
  USING ("tenantId" = (SELECT audit_private.current_tenant_id()));

ALTER TABLE "tax_authority_designation_revocations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tax_authority_designation_revocations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tax_authority_designation_revocations_tenant_policy" ON "tax_authority_designation_revocations"
  USING ("tenantId" = (SELECT audit_private.current_tenant_id()));

ALTER TABLE "tax_capability_grants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tax_capability_grants" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tax_capability_grants_tenant_policy" ON "tax_capability_grants"
  USING (
    "tenantId" = (SELECT audit_private.current_tenant_id())
    AND (
      "granteeUserId" = (SELECT audit_private.current_actor_id())
      OR "createdByUserId" = (SELECT audit_private.current_actor_id())
    )
  )
  WITH CHECK (
    "tenantId" = (SELECT audit_private.current_tenant_id())
    AND "createdByUserId" = (SELECT audit_private.current_actor_id())
    AND "granteeUserId" <> (SELECT audit_private.current_actor_id())
    AND "sourceDesignationId" IS NULL AND "parentGrantId" IS NOT NULL
    AND audit_private.tax_actor_has_capability("tenantId", (SELECT audit_private.current_actor_id()), "parentGrantId", 'MANAGE_DELEGATIONS')
  );

ALTER TABLE "tax_capability_grant_capabilities" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tax_capability_grant_capabilities" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tax_capability_grant_capabilities_tenant_policy" ON "tax_capability_grant_capabilities"
  USING (
    "tenantId" = (SELECT audit_private.current_tenant_id())
    AND EXISTS (
      SELECT 1 FROM public.tax_capability_grants g
       WHERE g."id" = "grantId" AND g."tenantId" = "tenantId"
         AND (g."granteeUserId" = (SELECT audit_private.current_actor_id())
              OR g."createdByUserId" = (SELECT audit_private.current_actor_id()))
    )
  )
  WITH CHECK (
    "tenantId" = (SELECT audit_private.current_tenant_id())
    AND "capability" NOT IN ('MANAGE_DELEGATIONS', 'SELF_REVIEW_EXCEPTION')
    AND EXISTS (
      SELECT 1 FROM public.tax_capability_grants g
       WHERE g."id" = "grantId" AND g."tenantId" = "tenantId"
         AND g."createdByUserId" = (SELECT audit_private.current_actor_id())
         AND g."parentGrantId" IS NOT NULL
         AND audit_private.tax_actor_has_capability("tenantId", (SELECT audit_private.current_actor_id()), g."parentGrantId", 'MANAGE_DELEGATIONS')
         AND audit_private.tax_actor_has_capability("tenantId", (SELECT audit_private.current_actor_id()), g."parentGrantId", "capability")
    )
  );

-- The dedicated checker is NOLOGIN and receives only SELECT on authority-chain tables.
CREATE POLICY "tax_authority_evidence_function_owner_select" ON "tax_authority_evidence" FOR SELECT TO saas_audit_log_function_owner USING (true);
CREATE POLICY "tax_authority_designations_function_owner_select" ON "tax_authority_designations" FOR SELECT TO saas_audit_log_function_owner USING (true);
CREATE POLICY "tax_authority_designation_revocations_function_owner_select" ON "tax_authority_designation_revocations" FOR SELECT TO saas_audit_log_function_owner USING (true);
CREATE POLICY "tax_capability_grants_function_owner_select" ON "tax_capability_grants" FOR SELECT TO saas_audit_log_function_owner USING (true);
CREATE POLICY "tax_capability_grant_capabilities_function_owner_select" ON "tax_capability_grant_capabilities" FOR SELECT TO saas_audit_log_function_owner USING (true);
CREATE POLICY "tax_capability_grant_revocations_function_owner_select" ON "tax_capability_grant_revocations" FOR SELECT TO saas_audit_log_function_owner USING (true);
ALTER TABLE "tax_capability_grant_revocations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tax_capability_grant_revocations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tax_capability_grant_revocations_tenant_policy" ON "tax_capability_grant_revocations"
  USING (
    "tenantId" = (SELECT audit_private.current_tenant_id())
    AND EXISTS (
      SELECT 1 FROM public.tax_capability_grants g
       WHERE g."id" = "grantId" AND g."tenantId" = "tenantId"
         AND (g."granteeUserId" = (SELECT audit_private.current_actor_id())
              OR g."createdByUserId" = (SELECT audit_private.current_actor_id()))
    )
  )
  WITH CHECK (
    "tenantId" = (SELECT audit_private.current_tenant_id())
    AND "actorUserId" = (SELECT audit_private.current_actor_id())
    AND EXISTS (SELECT 1 FROM public.tax_capability_grants g
                 WHERE g."id" = "grantId" AND g."tenantId" = "tenantId"
                   AND g."createdByUserId" = (SELECT audit_private.current_actor_id())
                   AND g."parentGrantId" IS NOT NULL)
  );

ALTER TABLE "product_tax_decisions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "product_tax_decisions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "product_tax_decisions_tenant_policy" ON "product_tax_decisions"
  USING (
    "tenantId" = (SELECT audit_private.current_tenant_id())
    AND EXISTS (
      SELECT 1
        FROM public.tax_capability_grants reader_grant
        JOIN public.tax_capability_grant_capabilities reader_capability
          ON reader_capability."tenantId" = reader_grant."tenantId"
         AND reader_capability."grantId" = reader_grant."id"
       WHERE reader_grant."tenantId" = "product_tax_decisions"."tenantId"
         AND reader_grant."granteeUserId" = (SELECT audit_private.current_actor_id())
         AND reader_capability."capability" IN (
           'REVIEW_PROPOSALS', 'REVOKE_DECISIONS', 'SUPERSEDE_DECISIONS', 'APPLY_TREATMENT'
         )
         AND audit_private.tax_actor_has_capability(
           reader_grant."tenantId", reader_grant."granteeUserId", reader_grant."id", reader_capability."capability"
         )
    )
  )
  WITH CHECK (
    "tenantId" = (SELECT audit_private.current_tenant_id())
    AND "actorUserId" = (SELECT audit_private.current_actor_id())
    AND audit_private.tax_actor_has_capability("tenantId", "actorUserId", "authorityGrantId", 'REVIEW_PROPOSALS')
    AND audit_private.tax_actor_has_capability("tenantId", "actorUserId", "authorityGrantId",
      CASE "action" WHEN 'APPROVE' THEN 'APPROVE_PROPOSALS'::public."TaxAuthorityCapability"
           WHEN 'REJECT' THEN 'REJECT_PROPOSALS'::public."TaxAuthorityCapability"
           WHEN 'REVOKE' THEN 'REVOKE_DECISIONS'::public."TaxAuthorityCapability"
           ELSE 'SUPERSEDE_DECISIONS'::public."TaxAuthorityCapability" END)
    AND ("action" <> 'APPROVE' OR NOT EXISTS (SELECT 1 FROM public.product_tax_declarations d
                      WHERE d."id" = "declarationId" AND d."tenantId" = "tenantId"
                        AND d."actorId" = "actorUserId")
         OR ("selfReviewExceptionGrantId" IS NOT NULL
             AND audit_private.tax_actor_has_capability("tenantId", "actorUserId", "selfReviewExceptionGrantId", 'SELF_REVIEW_EXCEPTION')
             AND EXISTS (SELECT 1 FROM public.tax_capability_grants x
                          WHERE x."id" = "selfReviewExceptionGrantId" AND x."tenantId" = "tenantId"
                            AND x."sourceDesignationId" IS NOT NULL AND x."createdByUserId" <> "actorUserId")))
    AND ("action" <> 'APPROVE' OR EXISTS (SELECT 1 FROM public.tax_authority_evidence e
                                           WHERE e."id" = "applicabilityEvidenceId" AND e."tenantId" = "tenantId"
                                             AND e."kind" = 'TAX_APPLICABILITY'))
  );

ALTER TABLE "fiscal_tax_treatment_snapshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fiscal_tax_treatment_snapshots" FORCE ROW LEVEL SECURITY;
CREATE POLICY "fiscal_tax_treatment_snapshots_tenant_policy" ON "fiscal_tax_treatment_snapshots"
  FOR INSERT
  WITH CHECK (
    "tenantId" = (SELECT audit_private.current_tenant_id())
    AND "capturedByUserId" = (SELECT audit_private.current_actor_id())
    AND EXISTS (
      SELECT 1 FROM public.product_tax_decisions d
       WHERE d."id" = "decisionId" AND d."tenantId" = "tenantId"
         AND d."action" = 'APPROVE'
         AND d."applicabilityEvidenceId" = "applicabilityEvidenceId"
         AND d."declarationId" = "declarationId"
         AND d."declarationVersion" = "declarationVersion"
         AND d."declarationHash" = "declarationHash"
         AND d."validFrom" <= "applicableOn"
         AND (d."validUntil" IS NULL OR d."validUntil" >= "applicableOn")
         AND NOT EXISTS (
           SELECT 1 FROM public.product_tax_decisions newer
            WHERE newer."tenantId" = d."tenantId"
              AND newer."declarationId" = d."declarationId"
              AND newer."sequence" > d."sequence"
         )
         AND audit_private.tax_actor_has_capability("tenantId", "capturedByUserId", "applicationGrantId", 'APPLY_TREATMENT')
    )
    AND EXISTS (SELECT 1 FROM public.tax_authority_evidence e
                 WHERE e."id" = "applicabilityEvidenceId" AND e."tenantId" = "tenantId"
                   AND e."kind" = 'TAX_APPLICABILITY')
  );
CREATE POLICY "fiscal_tax_treatment_snapshots_function_owner_select"
  ON "fiscal_tax_treatment_snapshots" FOR SELECT TO saas_fiscal_snapshot_function_owner
  USING (true);

REVOKE ALL PRIVILEGES ON TABLE
  "tax_authority_evidence", "tax_authority_designations", "tax_authority_designation_revocations",
  "tax_capability_grants", "tax_capability_grant_capabilities", "tax_capability_grant_revocations",
  "product_tax_decisions", "fiscal_tax_treatment_snapshots"
FROM PUBLIC;

SET ROLE saas_audit_log_function_owner;
DO $$
DECLARE runtime_role RECORD;
BEGIN
  FOR runtime_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('saas_api_runtime', 'saas_ci_runtime') LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION audit_private.tax_actor_has_capability(TEXT, TEXT, TEXT, public."TaxAuthorityCapability") TO %I', runtime_role.rolname);
  END LOOP;
END;
$$;
RESET ROLE;

DO $$
DECLARE runtime_role RECORD;
BEGIN
  FOR runtime_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('saas_api_runtime', 'saas_ci_runtime') LOOP
    EXECUTE format('GRANT SELECT ON tax_authority_evidence, tax_authority_designations, tax_authority_designation_revocations TO %I', runtime_role.rolname);
    EXECUTE format('GRANT SELECT, INSERT ON tax_capability_grants, tax_capability_grant_capabilities, tax_capability_grant_revocations TO %I', runtime_role.rolname);
    EXECUTE format('GRANT SELECT, INSERT ON product_tax_decisions TO %I', runtime_role.rolname);
    EXECUTE format('GRANT INSERT ON fiscal_tax_treatment_snapshots TO %I', runtime_role.rolname);
    EXECUTE format('REVOKE ALL PRIVILEGES ON fiscal_tax_treatment_snapshots FROM %I', runtime_role.rolname);
    EXECUTE format('GRANT INSERT ON fiscal_tax_treatment_snapshots TO %I', runtime_role.rolname);
    EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON tax_authority_evidence, tax_authority_designations, tax_authority_designation_revocations, tax_capability_grants, tax_capability_grant_capabilities, tax_capability_grant_revocations, product_tax_decisions FROM %I', runtime_role.rolname);
  END LOOP;
END;
$$;


COMMIT;
