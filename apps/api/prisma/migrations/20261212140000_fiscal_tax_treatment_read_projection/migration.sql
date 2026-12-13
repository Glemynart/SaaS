BEGIN;

-- Expose a minimal tenant-authorized status projection without granting the
-- API runtime SELECT on fiscal snapshot rows. Private evidence objects,
-- storage keys, actor/grant identities, amounts, and source references are not
-- returned by this function.
GRANT SELECT (
  "decisionId", "declarationId", "declarationVersion", "declarationHash",
  "applicableOn"
)
ON TABLE public.fiscal_tax_treatment_snapshots
TO saas_fiscal_snapshot_function_owner;

SET ROLE saas_audit_log_function_owner;
GRANT USAGE ON SCHEMA audit_private TO saas_fiscal_snapshot_function_owner;
GRANT CREATE ON SCHEMA audit_private TO saas_fiscal_snapshot_function_owner;
RESET ROLE;

SET ROLE saas_fiscal_snapshot_function_owner;
CREATE FUNCTION audit_private.read_fiscal_tax_treatment_status(
  p_tenant_id TEXT,
  p_line_id TEXT,
  p_consult_grant_id TEXT
) RETURNS TABLE (
  "decisionId" TEXT,
  "declarationId" TEXT,
  "declarationVersion" INTEGER,
  "declarationHash" CHAR(64),
  "applicableOn" DATE,
  "snapshotHash" CHAR(64)
)
LANGUAGE SQL STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT snapshot."decisionId",
         snapshot."declarationId",
         snapshot."declarationVersion",
         snapshot."declarationHash",
         snapshot."applicableOn",
         snapshot."snapshotHash"
    FROM public.fiscal_tax_treatment_snapshots AS snapshot
   WHERE snapshot."tenantId" = p_tenant_id
     AND snapshot."electronicInvoiceLineId" = p_line_id
     AND p_tenant_id IS NOT NULL
     AND p_tenant_id IS NOT DISTINCT FROM audit_private.current_tenant_id()
     AND audit_private.current_actor_id() IS NOT NULL
     AND audit_private.tax_actor_has_capability(
       p_tenant_id,
       audit_private.current_actor_id(),
       p_consult_grant_id,
       'CONSULT_PROPOSALS'::public."TaxAuthorityCapability"
     )
$$;
REVOKE ALL ON FUNCTION audit_private.read_fiscal_tax_treatment_status(TEXT, TEXT, TEXT) FROM PUBLIC;

DO $$
DECLARE runtime_role RECORD;
BEGIN
  FOR runtime_role IN
    SELECT rolname
      FROM pg_catalog.pg_roles
     WHERE rolname IN ('saas_api_runtime', 'saas_ci_runtime')
  LOOP
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION audit_private.read_fiscal_tax_treatment_status(TEXT, TEXT, TEXT) TO %I',
      runtime_role.rolname
    );
  END LOOP;
END;
$$;
RESET ROLE;

SET ROLE saas_audit_log_function_owner;
REVOKE CREATE ON SCHEMA audit_private FROM saas_fiscal_snapshot_function_owner;
RESET ROLE;

COMMIT;
