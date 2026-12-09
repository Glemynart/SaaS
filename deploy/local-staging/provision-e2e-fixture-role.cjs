/* global process */

const { PrismaClient } = require('/app/apps/api/node_modules/@prisma/client');
const { resolveSecretEnvironment } = require('/app/apps/api/dist/src/config/secret-files.js');

const DATABASE = 'dusema_release_control_disposable';
const ROLE = 'staging_e2e_fixture';
const FIXTURE_TABLES = [
  'public.users',
  'public.tax_authority_evidence',
  'public.tax_authority_designations',
  'public.tax_capability_grants',
  'public.tax_capability_grant_capabilities',
];
const FIXTURE_ID_TABLES = FIXTURE_TABLES.filter(
  (table) => table !== 'public.tax_capability_grant_capabilities',
);

function requiredSecret(name) {
  return resolveSecretEnvironment(name, { required: true });
}

async function main() {
  const bootstrapPassword = requiredSecret('STAGING_DB_BOOTSTRAP_PASSWORD');
  const fixturePassword = requiredSecret('STAGING_DB_E2E_FIXTURE_PASSWORD');
  if (!/^[a-f0-9]{64}$/u.test(bootstrapPassword) || !/^[a-f0-9]{64}$/u.test(fixturePassword)) {
    throw new Error('Disposable E2E fixture provisioning inputs are invalid.');
  }

  const databaseUrl = `postgresql://staging_bootstrap:${bootstrapPassword}@postgres:5432/${DATABASE}?schema=public`;
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });

  try {
    const [identity] = await prisma.$queryRaw`
      SELECT
        current_user AS role,
        current_database() AS database,
        (SELECT rolcanlogin FROM pg_catalog.pg_roles WHERE rolname = current_user) AS can_login,
        (SELECT rolsuper FROM pg_catalog.pg_roles WHERE rolname = current_user) AS is_superuser
    `;
    if (
      identity?.role !== 'staging_bootstrap' ||
      identity.database !== DATABASE ||
      identity.can_login !== true ||
      identity.is_superuser !== true
    ) {
      throw new Error('Disposable E2E fixture provisioning identity is invalid.');
    }

    await prisma.$transaction(async (tx) => {
      const [existingRole] = await tx.$queryRaw`
        SELECT 1 AS found FROM pg_catalog.pg_roles WHERE rolname = ${ROLE}
      `;
      if (existingRole) {
        throw new Error('Disposable E2E fixture role already exists.');
      }

      await tx.$queryRaw`
        SELECT set_config('dusema.staging.e2e_fixture_password', ${fixturePassword}, true)
      `;
      await tx.$executeRaw`
        DO $fixture_role$
        DECLARE
          fixture_password text := current_setting('dusema.staging.e2e_fixture_password');
        BEGIN
          EXECUTE format(
            'CREATE ROLE staging_e2e_fixture LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT BYPASSRLS PASSWORD %L',
            fixture_password
          );
        END
        $fixture_role$
      `;
      await tx.$executeRawUnsafe(`GRANT CONNECT ON DATABASE ${DATABASE} TO ${ROLE}`);
      await tx.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO ${ROLE}`);
      await tx.$executeRawUnsafe(`GRANT INSERT ON TABLE ${FIXTURE_TABLES.join(', ')} TO ${ROLE}`);
      await tx.$executeRawUnsafe(
        `GRANT SELECT (id) ON TABLE ${FIXTURE_ID_TABLES.join(', ')} TO ${ROLE}`,
      );
      await tx.$executeRawUnsafe(`GRANT UPDATE (rol) ON TABLE public.users TO ${ROLE}`);

      const fixtureTableNames = FIXTURE_TABLES.map((table) => table.split('.')[1]);
      const fixtureTableNamesSql = fixtureTableNames.map((table) => `'${table}'`).join(', ');
      const fixtureIdTableSql = FIXTURE_ID_TABLES.map((table) => `'${table}'`).join(', ');
      const fixtureIdTableNames = FIXTURE_ID_TABLES.map((table) => table.split('.')[1]);
      const fixtureIdTableNamesSql = fixtureIdTableNames.map((table) => `'${table}'`).join(', ');
      const [privileges] = await tx.$queryRawUnsafe(`
        SELECT
          role.rolsuper AS is_superuser,
          role.rolcreatedb AS can_create_database,
          role.rolcreaterole AS can_create_roles,
          role.rolinherit AS can_inherit,
          role.rolreplication AS can_replicate,
          role.rolbypassrls AS bypasses_rls,
          pg_catalog.has_database_privilege('${ROLE}', current_database(), 'CONNECT') AS can_connect,
          pg_catalog.has_database_privilege('${ROLE}', current_database(), 'CREATE') AS can_create_schema,
          pg_catalog.has_schema_privilege('${ROLE}', 'public', 'USAGE') AS can_use_schema,
          pg_catalog.has_schema_privilege('${ROLE}', 'public', 'CREATE') AS can_create_objects,
          privileges.can_insert_all_fixture_tables,
          privileges.can_select_only_fixture_ids,
          pg_catalog.has_column_privilege('${ROLE}', 'public.users', 'rol', 'UPDATE') AS can_update_user_role,
          pg_catalog.has_table_privilege('${ROLE}', 'public.users', 'SELECT') AS can_read_all_user_columns,
          pg_catalog.has_column_privilege('${ROLE}', 'public.users', 'passwordHash', 'SELECT') AS can_read_password_hash,
          pg_catalog.has_table_privilege('${ROLE}', 'public.users', 'UPDATE') AS can_update_all_user_columns,
          pg_catalog.has_table_privilege('${ROLE}', 'public.users', 'DELETE') AS can_delete_users,
          pg_catalog.has_table_privilege('${ROLE}', 'public._prisma_migrations', 'SELECT') AS can_read_migrations,
          privileges.table_level_grant_count,
          privileges.table_level_grants_are_exact,
          privileges.column_level_grant_count,
          privileges.column_level_grants_are_exact
        FROM pg_catalog.pg_roles AS role
        CROSS JOIN LATERAL (
          SELECT
            pg_catalog.bool_and(pg_catalog.has_table_privilege('${ROLE}', table_name, 'INSERT')) AS can_insert_all_fixture_tables,
            pg_catalog.bool_and(
              pg_catalog.has_column_privilege('${ROLE}', table_name, 'id', 'SELECT')
            ) AS can_select_only_fixture_ids,
            (SELECT count(*)::integer
             FROM information_schema.table_privileges
             WHERE grantee = '${ROLE}') AS table_level_grant_count,
            (SELECT pg_catalog.bool_and(
               privilege_type = 'INSERT' AND table_name = ANY(ARRAY[${fixtureTableNamesSql}]::text[])
             )
             FROM information_schema.table_privileges
             WHERE grantee = '${ROLE}') AS table_level_grants_are_exact,
            (SELECT count(*)::integer
             FROM information_schema.column_privileges
             WHERE grantee = '${ROLE}') AS column_level_grant_count,
            (SELECT pg_catalog.bool_and(
               (privilege_type = 'SELECT' AND column_name = 'id' AND table_name = ANY(ARRAY[${fixtureIdTableNamesSql}]::text[])) OR
               (privilege_type = 'UPDATE' AND table_name = 'users' AND column_name = 'rol')
             )
             FROM information_schema.column_privileges
             WHERE grantee = '${ROLE}') AS column_level_grants_are_exact
          FROM unnest(ARRAY[${fixtureIdTableSql}]::text[]) AS fixture_tables(table_name)
        ) AS privileges
        WHERE role.rolname = '${ROLE}'
      `);

      if (
        !privileges ||
        privileges.is_superuser ||
        privileges.can_create_database ||
        privileges.can_create_roles ||
        privileges.can_inherit ||
        privileges.can_replicate ||
        !privileges.bypasses_rls ||
        !privileges.can_connect ||
        privileges.can_create_schema ||
        !privileges.can_use_schema ||
        privileges.can_create_objects ||
        !privileges.can_insert_all_fixture_tables ||
        !privileges.can_select_only_fixture_ids ||
        !privileges.can_update_user_role ||
        privileges.can_read_all_user_columns ||
        privileges.can_read_password_hash ||
        privileges.can_update_all_user_columns ||
        privileges.can_delete_users ||
        privileges.can_read_migrations ||
        privileges.table_level_grant_count !== FIXTURE_TABLES.length ||
        !privileges.table_level_grants_are_exact ||
        privileges.column_level_grant_count !== FIXTURE_ID_TABLES.length + 1 ||
        !privileges.column_level_grants_are_exact
      ) {
        throw new Error('Disposable E2E fixture role has unexpected privileges.');
      }
    });

    process.stdout.write('Disposable E2E fixture identity provisioned and privilege-checked.\n');
  } catch {
    process.stderr.write(
      'Disposable E2E fixture identity provisioning failed; details were suppressed.\n',
    );
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

void main().catch(() => {
  process.stderr.write(
    'Disposable E2E fixture identity provisioning failed; details were suppressed.\n',
  );
  process.exitCode = 1;
});
