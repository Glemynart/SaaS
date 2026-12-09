/* global process */

const { PrismaClient } = require('/app/apps/api/node_modules/@prisma/client');
const { resolveSecretEnvironment } = require('/app/apps/api/dist/src/config/secret-files.js');

const bootstrapPassword = resolveSecretEnvironment('STAGING_DB_BOOTSTRAP_PASSWORD', {
  required: true,
});
const databaseUrl = `postgresql://staging_bootstrap:${bootstrapPassword}@postgres:5432/dusema_release_control_disposable?schema=public`;
const prisma = new PrismaClient({ datasourceUrl: databaseUrl });

const membershipStatusSql = `
CREATE FUNCTION maintenance_private.migrator_membership_status()
RETURNS TABLE (
  granted_role name,
  grantor name,
  admin_option boolean,
  set_option boolean,
  inherit_option boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF session_user <> 'dusema_db_maintenance' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'maintenance identity required';
  END IF;

  RETURN QUERY
  SELECT granted.rolname, grantor.rolname, membership.admin_option,
         membership.set_option, membership.inherit_option
    FROM pg_catalog.pg_auth_members AS membership
    JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
    JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
    JOIN pg_catalog.pg_roles AS grantor ON grantor.oid = membership.grantor
   WHERE member.rolname = 'staging_migrator'
   ORDER BY granted.rolname;
END
$function$`;

const grantMembershipsSql = `
CREATE FUNCTION maintenance_private.grant_migrator_memberships()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF session_user <> 'dusema_db_maintenance' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'maintenance identity required';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles
     WHERE rolname = 'staging_migrator' AND rolcanlogin
       AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
       AND NOT rolreplication AND NOT rolbypassrls AND NOT rolinherit
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles
     WHERE rolname = 'dusema_migration_membership_broker'
       AND NOT rolcanlogin AND NOT rolsuper AND NOT rolcreatedb
       AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls
       AND NOT rolinherit
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'migration role contract is invalid';
  END IF;

  IF (
    SELECT count(*) = 2 AND bool_and(
      granted.rolname IN (
        'saas_audit_log_function_owner',
        'saas_fiscal_snapshot_function_owner'
      )
      AND membership.admin_option
      AND NOT membership.set_option
      AND NOT membership.inherit_option
    )
      FROM pg_catalog.pg_auth_members AS membership
      JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
      JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
     WHERE member.rolname = 'dusema_migration_membership_broker'
  ) IS DISTINCT FROM TRUE OR EXISTS (
    SELECT 1
      FROM pg_catalog.pg_auth_members AS membership
      JOIN pg_catalog.pg_roles AS broker ON broker.oid = membership.roleid
     WHERE broker.rolname = 'dusema_migration_membership_broker'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'membership broker contract is invalid';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_catalog.pg_auth_members AS membership
      JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
      JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
     WHERE member.rolname = 'staging_migrator'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'residual migration memberships require recovery';
  END IF;

  EXECUTE 'GRANT saas_audit_log_function_owner TO staging_migrator WITH ADMIN FALSE, SET TRUE, INHERIT FALSE';
  EXECUTE 'GRANT saas_fiscal_snapshot_function_owner TO staging_migrator WITH ADMIN FALSE, SET TRUE, INHERIT FALSE';

  IF (
    SELECT count(*)
      FROM pg_catalog.pg_auth_members AS membership
      JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
      JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
      JOIN pg_catalog.pg_roles AS grantor ON grantor.oid = membership.grantor
     WHERE member.rolname = 'staging_migrator'
       AND granted.rolname IN (
         'saas_audit_log_function_owner',
         'saas_fiscal_snapshot_function_owner'
       )
       AND grantor.rolname = 'dusema_migration_membership_broker'
       AND NOT membership.admin_option
       AND membership.set_option
       AND NOT membership.inherit_option
  ) <> 2 THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'temporary migration membership verification failed';
  END IF;
  RETURN TRUE;
END
$function$`;

const revokeMembershipsSql = `
CREATE FUNCTION maintenance_private.revoke_migrator_memberships()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  target_role name;
BEGIN
  IF session_user <> 'dusema_db_maintenance' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'maintenance identity required';
  END IF;

  FOREACH target_role IN ARRAY ARRAY[
    'saas_audit_log_function_owner'::name,
    'saas_fiscal_snapshot_function_owner'::name
  ] LOOP
    IF EXISTS (
      SELECT 1
        FROM pg_catalog.pg_auth_members AS membership
        JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
        JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
        JOIN pg_catalog.pg_roles AS grantor ON grantor.oid = membership.grantor
       WHERE member.rolname = 'staging_migrator'
         AND granted.rolname = target_role
         AND grantor.rolname = 'dusema_migration_membership_broker'
    ) THEN
      EXECUTE format(
        'REVOKE %I FROM staging_migrator GRANTED BY dusema_migration_membership_broker RESTRICT',
        target_role
      );
    END IF;
  END LOOP;
  RETURN TRUE;
END
$function$`;

async function main() {
  try {
    await prisma.$transaction(async (tx) => {
      const [identity] = await tx.$queryRaw`
        SELECT current_user AS role,
               current_database() AS database,
               (SELECT rolsuper FROM pg_catalog.pg_roles WHERE rolname = current_user) AS is_superuser,
               (SELECT count(*) FROM pg_catalog.pg_auth_members AS membership
                 JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
                WHERE member.rolname = 'dusema_migration_membership_broker') AS broker_memberships,
               (SELECT count(*) FROM pg_catalog.pg_auth_members AS membership
                  JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
                  JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
                 WHERE member.rolname = 'staging_migrator'
                   AND granted.rolname IN (
                     'saas_audit_log_function_owner',
                     'saas_fiscal_snapshot_function_owner'
                   )) AS initial_migrator_memberships
      `;
      if (
        identity?.role !== 'staging_bootstrap' ||
        identity.database !== 'dusema_release_control_disposable' ||
        identity.is_superuser !== true ||
        Number(identity.broker_memberships) !== 0 ||
        Number(identity.initial_migrator_memberships) !== 2
      ) {
        throw new Error('Maintenance bootstrap identity contract failed.');
      }

      const initialMemberships = await tx.$queryRaw`
        SELECT granted.rolname AS granted_role,
               member.rolname AS member,
               grantor.rolname AS grantor,
               membership.admin_option,
               membership.set_option,
               membership.inherit_option
          FROM pg_catalog.pg_auth_members AS membership
          JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
          JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
          JOIN pg_catalog.pg_roles AS grantor ON grantor.oid = membership.grantor
         WHERE granted.rolname IN (
           'saas_audit_log_function_owner',
           'saas_fiscal_snapshot_function_owner'
         )
         ORDER BY granted.rolname
      `;
      const expectedOwners = new Set([
        'saas_audit_log_function_owner',
        'saas_fiscal_snapshot_function_owner',
      ]);
      if (
        initialMemberships.length !== expectedOwners.size ||
        initialMemberships.some(
          (row) =>
            !expectedOwners.has(row.granted_role) ||
            row.member !== 'staging_migrator' ||
            row.grantor !== 'staging_bootstrap' ||
            row.admin_option !== false ||
            row.set_option !== true ||
            row.inherit_option !== false,
        )
      ) {
        throw new Error('Initial migrator membership contract failed.');
      }

      const [existing] = await tx.$queryRaw`
        SELECT pg_catalog.to_regnamespace('maintenance_private') IS NOT NULL AS schema_exists
      `;
      if (existing?.schema_exists) {
        throw new Error('Maintenance schema already exists; refusing to replace it.');
      }

      await tx.$executeRawUnsafe(
        'CREATE SCHEMA maintenance_private AUTHORIZATION dusema_migration_membership_broker',
      );
      await tx.$executeRawUnsafe('REVOKE ALL ON SCHEMA maintenance_private FROM PUBLIC');
      await tx.$executeRawUnsafe(
        'GRANT USAGE ON SCHEMA maintenance_private TO dusema_db_maintenance',
      );
      await tx.$executeRawUnsafe(
        'GRANT saas_audit_log_function_owner TO dusema_migration_membership_broker WITH ADMIN TRUE, SET FALSE, INHERIT FALSE',
      );
      await tx.$executeRawUnsafe(
        'GRANT saas_fiscal_snapshot_function_owner TO dusema_migration_membership_broker WITH ADMIN TRUE, SET FALSE, INHERIT FALSE',
      );
      await tx.$executeRawUnsafe(
        'REVOKE saas_audit_log_function_owner FROM staging_migrator GRANTED BY staging_bootstrap RESTRICT',
      );
      await tx.$executeRawUnsafe(
        'REVOKE saas_fiscal_snapshot_function_owner FROM staging_migrator GRANTED BY staging_bootstrap RESTRICT',
      );
      await tx.$executeRawUnsafe('SET LOCAL ROLE dusema_migration_membership_broker');
      await tx.$executeRawUnsafe(membershipStatusSql);
      await tx.$executeRawUnsafe(grantMembershipsSql);
      await tx.$executeRawUnsafe(revokeMembershipsSql);
      await tx.$executeRawUnsafe(
        'REVOKE ALL ON FUNCTION maintenance_private.migrator_membership_status() FROM PUBLIC',
      );
      await tx.$executeRawUnsafe(
        'REVOKE ALL ON FUNCTION maintenance_private.grant_migrator_memberships() FROM PUBLIC',
      );
      await tx.$executeRawUnsafe(
        'REVOKE ALL ON FUNCTION maintenance_private.revoke_migrator_memberships() FROM PUBLIC',
      );
      await tx.$executeRawUnsafe(
        'GRANT EXECUTE ON FUNCTION maintenance_private.migrator_membership_status() TO dusema_db_maintenance',
      );
      await tx.$executeRawUnsafe(
        'GRANT EXECUTE ON FUNCTION maintenance_private.grant_migrator_memberships() TO dusema_db_maintenance',
      );
      await tx.$executeRawUnsafe(
        'GRANT EXECUTE ON FUNCTION maintenance_private.revoke_migrator_memberships() TO dusema_db_maintenance',
      );
      await tx.$executeRawUnsafe('RESET ROLE');

      const [postcondition] = await tx.$queryRaw`
        SELECT
          (SELECT count(*) FROM pg_catalog.pg_auth_members AS membership
            JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
            JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
           WHERE member.rolname = 'dusema_migration_membership_broker'
             AND granted.rolname IN (
               'saas_audit_log_function_owner',
               'saas_fiscal_snapshot_function_owner'
             )
             AND membership.admin_option
             AND NOT membership.set_option
             AND NOT membership.inherit_option) AS exact_broker_memberships,
          (SELECT count(*) FROM pg_catalog.pg_auth_members AS membership
            JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
            JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
           WHERE member.rolname = 'staging_migrator') AS migrator_memberships,
          (SELECT count(*) FROM pg_catalog.pg_auth_members AS membership
            JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
            JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
           WHERE granted.rolname IN (
             'saas_audit_log_function_owner',
             'saas_fiscal_snapshot_function_owner'
           )) AS owner_role_memberships
      `;
      if (
        Number(postcondition?.exact_broker_memberships) !== expectedOwners.size ||
        Number(postcondition?.migrator_memberships) !== 0 ||
        Number(postcondition?.owner_role_memberships) !== expectedOwners.size
      ) {
        throw new Error('Maintenance bootstrap postcondition failed.');
      }
    });
    process.stdout.write('Dedicated PostgreSQL migration-maintenance routines provisioned.\n');
  } catch {
    process.stderr.write('Migration-maintenance bootstrap failed; details were suppressed.\n');
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

void main().catch(() => {
  process.stderr.write('Migration-maintenance bootstrap failed; details were suppressed.\n');
  process.exitCode = 1;
});
