const { PrismaClient } = require('/app/apps/api/node_modules/@prisma/client');
const { resolveSecretEnvironment } = require('/app/apps/api/dist/src/config/secret-files.js');

async function main() {
  const password = resolveSecretEnvironment('STAGING_DB_BOOTSTRAP_PASSWORD', {
    required: true,
  });
  const databaseUrl = `postgresql://staging_bootstrap:${password}@postgres:5432/dusema_release_control_disposable?schema=public`;
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });

  try {
    await prisma.$transaction(async (tx) => {
      const [identity] = await tx.$queryRaw`
        SELECT
          current_user AS role,
          current_database() AS database,
          (SELECT rolsuper FROM pg_catalog.pg_roles WHERE rolname = current_user) AS is_superuser,
          EXISTS (
            SELECT 1
            FROM pg_catalog.pg_auth_members AS membership
            JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
            JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
            WHERE member.rolname = 'staging_migrator'
              AND granted.rolname = 'saas_audit_log_function_owner'
              AND membership.set_option
              AND NOT membership.inherit_option
              AND NOT membership.admin_option
          ) AS limited_temporary_membership_exists,
          EXISTS (
            SELECT 1
            FROM pg_catalog.pg_auth_members AS membership
            JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
            JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
            WHERE member.rolname = 'staging_migrator'
              AND granted.rolname = 'saas_audit_log_function_owner'
          ) AS any_membership_exists
      `;
      if (
        identity?.role !== 'staging_bootstrap' ||
        identity.database !== 'dusema_release_control_disposable' ||
        identity.is_superuser !== true
      ) {
        throw new Error('Bootstrap identity is not the disposable database administrator.');
      }
      if (identity.any_membership_exists && !identity.limited_temporary_membership_exists) {
        throw new Error('Migrator has unexpected function-owner membership.');
      }
      if (identity.limited_temporary_membership_exists) {
        await tx.$executeRawUnsafe('REVOKE saas_audit_log_function_owner FROM staging_migrator');
      }
      const [verification] = await tx.$queryRaw`
        SELECT EXISTS (
          SELECT 1
          FROM pg_catalog.pg_auth_members AS membership
          JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
          JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
          WHERE member.rolname = 'staging_migrator'
            AND granted.rolname = 'saas_audit_log_function_owner'
        ) AS membership_exists
      `;
      if (verification?.membership_exists !== false) {
        throw new Error('Migrator function-owner membership remains after revocation.');
      }
    });
    process.stdout.write('Migrator temporary function-owner membership is absent.\n');
  } catch {
    process.stderr.write('Migrator membership revocation failed; details were suppressed.\n');
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

void main().catch(() => {
  process.stderr.write('Migrator membership revocation failed; details were suppressed.\n');
  process.exitCode = 1;
});
