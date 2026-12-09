/* global process */

const { Prisma, PrismaClient } = require('/app/apps/api/node_modules/@prisma/client');
const { resolveSecretEnvironment } = require('/app/apps/api/dist/src/config/secret-files.js');

async function main() {
  const databaseUrl = resolveSecretEnvironment('DATABASE_URL', {
    required: true,
  });
  if (!databaseUrl) throw new Error('Runtime database URL is required.');
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });

  try {
    const [identity] = await prisma.$queryRaw`
      SELECT
        current_user AS role,
        current_database() AS database,
        r.rolsuper AS is_superuser,
        r.rolcanlogin AS can_login,
        r.rolcreatedb AS can_create_database,
        r.rolcreaterole AS can_create_roles,
        r.rolinherit AS can_inherit,
        r.rolreplication AS can_replicate,
        r.rolbypassrls AS can_bypass_rls,
        has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_schema_objects,
        has_database_privilege(current_user, current_database(), 'CREATE') AS can_create_database_objects,
        has_table_privilege(current_user, 'public._prisma_migrations', 'SELECT') AS can_read_migrations,
        has_table_privilege(current_user, 'public._prisma_migrations', 'INSERT') AS can_insert_migrations,
        has_table_privilege(current_user, 'public._prisma_migrations', 'UPDATE') AS can_update_migrations,
        has_table_privilege(current_user, 'public._prisma_migrations', 'DELETE') AS can_delete_migrations,
        has_table_privilege(current_user, 'public._prisma_migrations', 'TRUNCATE') AS can_truncate_migrations,
        has_function_privilege(
          current_user,
          'audit_private.tax_actor_has_capability(text,text,text,public."TaxAuthorityCapability")',
          'EXECUTE'
        ) AS can_execute_tax_capability_helper,
        pg_catalog.pg_has_role(current_user, 'staging_bootstrap', 'MEMBER')
          OR pg_catalog.pg_has_role(current_user, 'staging_migrator', 'MEMBER')
          OR pg_catalog.pg_has_role(current_user, 'dusema_db_maintenance', 'MEMBER')
          OR pg_catalog.pg_has_role(current_user, 'dusema_migration_membership_broker', 'MEMBER')
          OR pg_catalog.pg_has_role(current_user, 'saas_audit_log_function_owner', 'MEMBER')
          OR pg_catalog.pg_has_role(current_user, 'saas_fiscal_snapshot_function_owner', 'MEMBER')
          AS has_role_membership,
        (SELECT NOT rolcanlogin AND rolsuper
          FROM pg_catalog.pg_roles WHERE rolname = 'staging_bootstrap') AS bootstrap_is_no_login,
        (SELECT rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
            AND NOT rolinherit AND NOT rolreplication AND NOT rolbypassrls
          FROM pg_catalog.pg_roles WHERE rolname = 'staging_migrator') AS migrator_is_limited,
        (SELECT NOT rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
            AND NOT rolinherit AND NOT rolreplication AND NOT rolbypassrls
          FROM pg_catalog.pg_roles WHERE rolname = 'saas_audit_log_function_owner') AS function_owner_is_limited,
        (SELECT NOT rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
            AND NOT rolinherit AND NOT rolreplication AND NOT rolbypassrls
          FROM pg_catalog.pg_roles WHERE rolname = 'saas_fiscal_snapshot_function_owner') AS fiscal_snapshot_function_owner_is_limited,
        (SELECT rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
            AND NOT rolinherit AND NOT rolreplication AND NOT rolbypassrls
          FROM pg_catalog.pg_roles WHERE rolname = 'dusema_db_maintenance') AS maintenance_role_is_limited,
        (SELECT NOT rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
            AND NOT rolinherit AND NOT rolreplication AND NOT rolbypassrls
          FROM pg_catalog.pg_roles WHERE rolname = 'dusema_migration_membership_broker') AS membership_broker_is_limited,
        NOT pg_catalog.pg_has_role(current_user, 'dusema_db_maintenance', 'MEMBER')
          AS runtime_is_not_maintenance_member,
        NOT pg_catalog.pg_has_role(current_user, 'saas_audit_log_function_owner', 'MEMBER')
          AS runtime_is_not_audit_owner_member,
        NOT pg_catalog.pg_has_role(current_user, 'saas_fiscal_snapshot_function_owner', 'MEMBER')
          AS runtime_is_not_fiscal_owner_member,
        NOT has_schema_privilege(current_user, 'maintenance_private', 'USAGE') AS runtime_cannot_use_maintenance_schema
      FROM pg_catalog.pg_roles AS r
      WHERE r.rolname = current_user
    `;
    const expected = {
      identity_is_staging_runtime: identity?.role === 'staging_runtime',
      database_is_disposable: identity?.database === 'dusema_release_control_disposable',
      not_superuser: identity?.is_superuser === false,
      can_login: identity?.can_login === true,
      cannot_create_database: identity?.can_create_database === false,
      cannot_create_roles: identity?.can_create_roles === false,
      no_role_inheritance: identity?.can_inherit === false,
      cannot_replicate: identity?.can_replicate === false,
      cannot_bypass_rls: identity?.can_bypass_rls === false,
      cannot_create_schema_objects: identity?.can_create_schema_objects === false,
      cannot_create_database_objects: identity?.can_create_database_objects === false,
      cannot_read_migrations: identity?.can_read_migrations === false,
      cannot_insert_migrations: identity?.can_insert_migrations === false,
      cannot_update_migrations: identity?.can_update_migrations === false,
      cannot_delete_migrations: identity?.can_delete_migrations === false,
      cannot_truncate_migrations: identity?.can_truncate_migrations === false,
      can_execute_tax_capability_helper: identity?.can_execute_tax_capability_helper === true,
      no_role_memberships: identity?.has_role_membership === false,
      bootstrap_no_login: identity?.bootstrap_is_no_login === true,
      migrator_limited: identity?.migrator_is_limited === true,
      function_owner_limited: identity?.function_owner_is_limited === true,
      fiscal_function_owner_limited: identity?.fiscal_snapshot_function_owner_is_limited === true,
      maintenance_role_limited: identity?.maintenance_role_is_limited === true,
      membership_broker_limited: identity?.membership_broker_is_limited === true,
      runtime_is_not_maintenance_member: identity?.runtime_is_not_maintenance_member === true,
      runtime_is_not_audit_owner_member: identity?.runtime_is_not_audit_owner_member === true,
      runtime_is_not_fiscal_owner_member: identity?.runtime_is_not_fiscal_owner_member === true,
      runtime_cannot_use_maintenance_schema:
        identity?.runtime_cannot_use_maintenance_schema === true,
    };
    const failures = Object.entries(expected)
      .filter(([, passed]) => !passed)
      .map(([check]) => check);
    if (failures.length > 0) {
      process.stderr.write(`Runtime role privilege contract failed: ${failures.join(', ')}.\n`);
      process.exitCode = 1;
      return;
    }

    await assertDdlDenied(prisma, 'CREATE TABLE public.__runtime_role_probe (id integer)');
    await assertDdlDenied(
      prisma,
      'ALTER TABLE public."_prisma_migrations" SET (autovacuum_enabled = true)',
    );
    await assertDdlDenied(prisma, 'DROP TABLE public."_prisma_migrations"');
    await assertDmlDenied(prisma, 'SELECT id FROM public."_prisma_migrations" LIMIT 1', 'query');
    await assertDmlDenied(
      prisma,
      `INSERT INTO public."_prisma_migrations" ("id") VALUES ('__runtime_probe__')`,
      'execute',
    );
    await assertDmlDenied(
      prisma,
      'UPDATE public."_prisma_migrations" SET "finished_at" = "finished_at" WHERE false',
      'execute',
    );
    await assertDmlDenied(prisma, 'DELETE FROM public."_prisma_migrations" WHERE false', 'execute');
    await assertDmlDenied(prisma, 'TRUNCATE TABLE public."_prisma_migrations"', 'execute');
    await assertDmlDenied(
      prisma,
      'SELECT * FROM maintenance_private.migrator_membership_status()',
      'query',
    );
    await assertDmlDenied(
      prisma,
      'SELECT maintenance_private.grant_migrator_memberships()',
      'query',
    );
    await assertDmlDenied(
      prisma,
      'SELECT maintenance_private.revoke_migrator_memberships()',
      'query',
    );
    process.stdout.write(
      'PASS: authenticated staging_runtime is restricted, cannot access migration maintenance or owner roles, and _prisma_migrations is inaccessible.\n',
    );
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

async function assertDdlDenied(prisma, statement) {
  await assertDenied(prisma, statement, 'execute', 'runtime_ddl_probe');
}

async function assertDmlDenied(prisma, statement, method) {
  await assertDenied(prisma, statement, method, 'runtime_dml_probe');
}

async function assertDenied(prisma, statement, method, savepoint) {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SAVEPOINT ${savepoint}`);
    let denied = false;
    try {
      if (method === 'query') await tx.$queryRawUnsafe(statement);
      else await tx.$executeRawUnsafe(statement);
    } catch (error) {
      denied =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2010' &&
        error.meta?.code === '42501';
    }
    await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${savepoint}`);
    await tx.$executeRawUnsafe(`RELEASE SAVEPOINT ${savepoint}`);
    if (!denied) throw new Error('Runtime unexpectedly accessed a protected object.');
  });
}

void main().catch((error) => {
  const code = error?.meta?.code || error?.code || 'unclassified';
  process.stderr.write(`Runtime role verification failed (${code}).\n`);
  process.exitCode = 1;
});
