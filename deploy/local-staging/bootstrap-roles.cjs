/* global process */

const { PrismaClient } = require('/app/apps/api/node_modules/@prisma/client');
const { resolveSecretEnvironment } = require('/app/apps/api/dist/src/config/secret-files.js');

function secret(name, options = {}) {
  return resolveSecretEnvironment(name, { required: true, ...options });
}

async function main() {
  let stage = 'read-secret-files';
  let prisma;

  try {
    stage = 'read-bootstrap-secret';
    const bootstrapPassword = secret('STAGING_DB_BOOTSTRAP_PASSWORD');
    stage = 'read-migrator-secret';
    const migratorPassword = secret('STAGING_DB_MIGRATOR_PASSWORD');
    stage = 'read-runtime-secret';
    const runtimePassword = secret('STAGING_DB_RUNTIME_PASSWORD');
    stage = 'read-maintenance-secret';
    const maintenancePassword = secret('STAGING_DB_MAINTENANCE_PASSWORD', {
      expectedGroupId: 1007,
    });
    if (!/^[a-f0-9]{64}$/.test(maintenancePassword)) {
      throw new Error('Maintenance password format is invalid.');
    }
    const url = `postgresql://staging_bootstrap:${bootstrapPassword}@postgres:5432/dusema_release_control_disposable?schema=public`;
    prisma = new PrismaClient({ datasourceUrl: url });
    stage = 'connect-bootstrap-identity';
    await prisma.$connect();
    stage = 'create-roles-and-extensions';
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public');
      await tx.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public');
      await tx.$executeRaw`
        SELECT
          set_config('dusema.staging.migrator_password', ${migratorPassword}, true),
            set_config('dusema.staging.runtime_password', ${runtimePassword}, true),
            set_config('dusema.staging.maintenance_password', ${maintenancePassword}, true)
      `;
      await tx.$executeRaw`
        DO $roles$
        DECLARE
          migrator_password text := current_setting('dusema.staging.migrator_password');
          runtime_password text := current_setting('dusema.staging.runtime_password');
          maintenance_password text := current_setting('dusema.staging.maintenance_password');
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname IN (
            'staging_migrator', 'staging_runtime', 'dusema_db_maintenance',
            'dusema_migration_membership_broker', 'saas_audit_log_function_owner',
            'saas_fiscal_snapshot_function_owner'
          )) THEN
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
          EXECUTE format(
            'CREATE ROLE dusema_db_maintenance LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT NOBYPASSRLS CONNECTION LIMIT 1 PASSWORD %L',
            maintenance_password
          );
          CREATE ROLE dusema_migration_membership_broker
            NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT NOBYPASSRLS;
          CREATE ROLE saas_audit_log_function_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT NOBYPASSRLS;
          CREATE ROLE saas_fiscal_snapshot_function_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT NOBYPASSRLS;
        END
        $roles$
      `;
      await tx.$executeRawUnsafe(
        "COMMENT ON ROLE staging_runtime IS 'dusema:goal01-staging-runtime'",
      );
      // The initial migration validates that the migrator is the only member of
      // each function-owner role. Create temporary SET-only memberships here;
      // the independent maintenance broker is activated only after all initial
      // migrations and AuditLog key provisioning have completed.
      await tx.$executeRawUnsafe(
        'GRANT saas_audit_log_function_owner TO staging_migrator WITH ADMIN FALSE, SET TRUE, INHERIT FALSE',
      );
      await tx.$executeRawUnsafe(
        'GRANT saas_fiscal_snapshot_function_owner TO staging_migrator WITH ADMIN FALSE, SET TRUE, INHERIT FALSE',
      );
      await tx.$executeRawUnsafe(
        'ALTER DATABASE dusema_release_control_disposable OWNER TO staging_migrator',
      );
      await tx.$executeRawUnsafe('ALTER SCHEMA public OWNER TO staging_migrator');
      await tx.$executeRawUnsafe(
        'REVOKE CONNECT ON DATABASE dusema_release_control_disposable FROM PUBLIC',
      );
      await tx.$executeRawUnsafe(
        'GRANT CONNECT ON DATABASE dusema_release_control_disposable TO staging_migrator, staging_runtime, dusema_db_maintenance',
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
  } catch (error) {
    const candidateCode =
      error !== null && typeof error === 'object' ? (error.meta?.code ?? error.code) : undefined;
    const safeCode =
      typeof candidateCode === 'string' && /^[A-Z0-9_]{1,16}$/.test(candidateCode)
        ? ` ${candidateCode}`
        : '';
    process.stderr.write(`Disposable PostgreSQL role bootstrap failed at ${stage}${safeCode}.\n`);
    process.exitCode = 1;
  } finally {
    await prisma?.$disconnect().catch(() => undefined);
  }
}

void main().catch((error) => {
  const candidateCode =
    error !== null && typeof error === 'object' ? (error.meta?.code ?? error.code) : undefined;
  const safeCode =
    typeof candidateCode === 'string' && /^[A-Z0-9_]{1,16}$/.test(candidateCode)
      ? ` ${candidateCode}`
      : '';
  process.stderr.write(`Disposable PostgreSQL role bootstrap failed unexpectedly${safeCode}.\n`);
  process.exitCode = 1;
});
