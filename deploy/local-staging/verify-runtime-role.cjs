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
        EXISTS (
          SELECT 1 FROM pg_catalog.pg_auth_members AS membership
          WHERE membership.member = r.oid
        ) AS has_role_membership,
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
        EXISTS (
          SELECT 1 FROM pg_catalog.pg_auth_members AS membership
          WHERE membership.roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'saas_audit_log_function_owner')
             OR membership.member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'saas_audit_log_function_owner')
        ) AS function_owner_has_members,
        EXISTS (
          SELECT 1 FROM pg_catalog.pg_auth_members AS membership
          WHERE membership.roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'saas_fiscal_snapshot_function_owner')
             OR membership.member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'saas_fiscal_snapshot_function_owner')
        ) AS fiscal_snapshot_function_owner_has_members
      FROM pg_catalog.pg_roles AS r
      WHERE r.rolname = current_user
    `;
    const expected =
      identity &&
      identity.role === 'staging_runtime' &&
      identity.database === 'dusema_release_control_disposable' &&
      identity.is_superuser === false &&
      identity.can_login === true &&
      identity.can_create_database === false &&
      identity.can_create_roles === false &&
      identity.can_inherit === false &&
      identity.can_replicate === false &&
      identity.can_bypass_rls === false &&
      identity.can_create_schema_objects === false &&
      identity.can_create_database_objects === false &&
      identity.can_read_migrations === false &&
      identity.can_insert_migrations === false &&
      identity.can_update_migrations === false &&
      identity.can_delete_migrations === false &&
      identity.can_truncate_migrations === false &&
      identity.can_execute_tax_capability_helper === true &&
      identity.has_role_membership === false &&
      identity.bootstrap_is_no_login === true &&
      identity.migrator_is_limited === true &&
      identity.function_owner_is_limited === true &&
      identity.function_owner_has_members === false &&
      identity.fiscal_snapshot_function_owner_is_limited === true &&
      identity.fiscal_snapshot_function_owner_has_members === false;
    if (!expected) {
      process.stderr.write('Runtime role privilege contract failed.\n');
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
    process.stdout.write(
      'PASS: authenticated staging_runtime has no elevated roles or DDL, can execute the tenant-bound tax capability helper, both function-owner roles are limited and unassigned, and _prisma_migrations is inaccessible.\n',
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

void main().catch(() => {
  process.stderr.write('Runtime role verification failed.\n');
  process.exitCode = 1;
});
