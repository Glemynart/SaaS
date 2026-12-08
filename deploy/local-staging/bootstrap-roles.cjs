const { PrismaClient } = require('/app/apps/api/node_modules/@prisma/client');
const { resolveSecretEnvironment } = require('/app/apps/api/dist/src/config/secret-files.js');

function secret(name) {
  return resolveSecretEnvironment(name, { required: true });
}

async function main() {
  const bootstrapPassword = secret('STAGING_DB_BOOTSTRAP_PASSWORD');
  const migratorPassword = secret('STAGING_DB_MIGRATOR_PASSWORD');
  const runtimePassword = secret('STAGING_DB_RUNTIME_PASSWORD');
  const url = `postgresql://staging_bootstrap:${bootstrapPassword}@postgres:5432/dusema_release_control_disposable?schema=public`;
  const prisma = new PrismaClient({ datasourceUrl: url });

  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public');
      await tx.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public');
      await tx.$executeRaw`
        SELECT
          set_config('dusema.staging.migrator_password', ${migratorPassword}, true),
          set_config('dusema.staging.runtime_password', ${runtimePassword}, true)
      `;
      await tx.$executeRaw`
        DO $roles$
        DECLARE
          migrator_password text := current_setting('dusema.staging.migrator_password');
          runtime_password text := current_setting('dusema.staging.runtime_password');
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname IN ('staging_migrator', 'staging_runtime', 'saas_audit_log_function_owner', 'saas_fiscal_snapshot_function_owner')) THEN
            RAISE EXCEPTION 'staging roles already exist';
          END IF;
          EXECUTE format(
            'CREATE ROLE staging_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT PASSWORD %L',
            migrator_password
          );
          EXECUTE format(
            'CREATE ROLE staging_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT PASSWORD %L',
            runtime_password
          );
          CREATE ROLE saas_audit_log_function_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT NOBYPASSRLS;
          CREATE ROLE saas_fiscal_snapshot_function_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT NOBYPASSRLS;
        END
        $roles$
      `;
      await tx.$executeRawUnsafe(
        "COMMENT ON ROLE staging_runtime IS 'dusema:goal01-staging-runtime'",
      );
      await tx.$executeRawUnsafe(
        'GRANT saas_audit_log_function_owner TO staging_migrator WITH INHERIT FALSE, SET TRUE, ADMIN FALSE',
      );
      await tx.$executeRawUnsafe(
        'GRANT saas_fiscal_snapshot_function_owner TO staging_migrator WITH INHERIT FALSE, SET TRUE, ADMIN FALSE',
      );
      await tx.$executeRawUnsafe(
        'ALTER DATABASE dusema_release_control_disposable OWNER TO staging_migrator',
      );
      await tx.$executeRawUnsafe('ALTER SCHEMA public OWNER TO staging_migrator');
      await tx.$executeRawUnsafe(
        'REVOKE CONNECT ON DATABASE dusema_release_control_disposable FROM PUBLIC',
      );
      await tx.$executeRawUnsafe(
        'GRANT CONNECT ON DATABASE dusema_release_control_disposable TO staging_migrator, staging_runtime',
      );
      await tx.$executeRawUnsafe('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
      await tx.$executeRawUnsafe('GRANT USAGE ON SCHEMA public TO staging_runtime');
      await tx.$executeRawUnsafe(
        'ALTER DEFAULT PRIVILEGES FOR ROLE staging_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO staging_runtime',
      );
      await tx.$executeRawUnsafe(
        'ALTER DEFAULT PRIVILEGES FOR ROLE staging_migrator IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO staging_runtime',
      );
    });
    process.stdout.write('Disposable PostgreSQL roles and extensions provisioned.\n');
  } catch {
    process.stderr.write('Disposable PostgreSQL role bootstrap failed; details were suppressed.\n');
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

void main().catch(() => {
  process.stderr.write('Disposable PostgreSQL role bootstrap failed; details were suppressed.\n');
  process.exitCode = 1;
});
