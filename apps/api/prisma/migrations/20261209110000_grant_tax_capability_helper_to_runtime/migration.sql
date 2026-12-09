BEGIN;

-- The API evaluates this SECURITY DEFINER helper directly while serving
-- tenant-scoped tax-authority requests. Keep EXECUTE private and grant it only
-- to the project's explicitly identified runtime roles.
SET ROLE saas_audit_log_function_owner;
DO $$
DECLARE
  runtime_role record;
BEGIN
  FOR runtime_role IN
    SELECT oid, rolname, rolcanlogin, rolsuper, rolcreatedb,
           rolcreaterole, rolinherit, rolreplication, rolbypassrls
      FROM pg_catalog.pg_roles
     WHERE (rolname = 'saas_api_runtime' AND current_database() = 'oficina_nitida')
        OR rolname = 'saas_ci_runtime'
        OR pg_catalog.shobj_description(oid, 'pg_authid') = 'dusema:goal01-staging-runtime'
  LOOP
    IF NOT runtime_role.rolcanlogin
       OR runtime_role.rolsuper
       OR runtime_role.rolcreatedb
       OR runtime_role.rolcreaterole
       OR runtime_role.rolinherit
       OR runtime_role.rolreplication
       OR runtime_role.rolbypassrls THEN
      RAISE EXCEPTION 'Runtime role % has unsafe administrative attributes', runtime_role.rolname;
    END IF;

    IF EXISTS (
      SELECT 1
        FROM pg_catalog.pg_auth_members AS membership
       WHERE membership.member = runtime_role.oid
    ) THEN
      RAISE EXCEPTION 'Runtime role % must not inherit or assume another role', runtime_role.rolname;
    END IF;

    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION audit_private.tax_actor_has_capability(TEXT, TEXT, TEXT, public."TaxAuthorityCapability") TO %I',
      runtime_role.rolname
    );

    IF NOT pg_catalog.has_function_privilege(
      runtime_role.oid,
      'audit_private.tax_actor_has_capability(text,text,text,public."TaxAuthorityCapability")',
      'EXECUTE'
    ) THEN
      RAISE EXCEPTION 'Runtime role % cannot execute tax-authority capability helper', runtime_role.rolname;
    END IF;
  END LOOP;
END;
$$;
RESET ROLE;

COMMIT;
