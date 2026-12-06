const { PrismaClient } = require('/app/apps/api/node_modules/@prisma/client');
const { resolveSecretEnvironment } = require('/app/apps/api/dist/src/config/secret-files.js');

async function main() {
  let stage = 'read-bootstrap-secret';
  const bootstrapPassword = resolveSecretEnvironment('STAGING_DB_BOOTSTRAP_PASSWORD', {
    required: true,
  });
  const url = `postgresql://staging_bootstrap:${bootstrapPassword}@postgres:5432/dusema_release_control_disposable?schema=public`;
  const prisma = new PrismaClient({ datasourceUrl: url });

  try {
    stage = 'verify-bootstrap-preconditions';
    await prisma.$transaction(async (tx) => {
      const [identity] = await tx.$queryRaw`
        SELECT
          current_user AS role,
          current_database() AS database,
          (SELECT rolsuper FROM pg_catalog.pg_roles WHERE rolname = current_user) AS is_superuser,
          EXISTS (
            SELECT 1 FROM pg_catalog.pg_auth_members AS membership
            JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
            JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
            WHERE member.rolname = 'staging_migrator'
              AND granted.rolname = 'saas_audit_log_function_owner'
              AND membership.set_option
              AND NOT membership.inherit_option
              AND NOT membership.admin_option
          ) AS migrator_function_owner_membership_exists,
          EXISTS (
            SELECT 1 FROM audit_private.audit_log_signing_keys
            WHERE key_id = ${'staging-local-v1'}
              AND octet_length(key_material) >= 32
          ) AS signing_key_exists
      `;
      if (
        identity?.role !== 'staging_bootstrap' ||
        identity.database !== 'dusema_release_control_disposable' ||
        identity.is_superuser !== true ||
        identity.migrator_function_owner_membership_exists !== false ||
        identity.signing_key_exists !== true
      ) {
        throw new Error('Disposable bootstrap finalization preconditions failed.');
      }
    });

    stage = 'disable-bootstrap-login';
    await prisma.$executeRawUnsafe('ALTER ROLE staging_bootstrap NOLOGIN');

    stage = 'verify-bootstrap-login-disabled';
    const [bootstrapRole] = await prisma.$queryRaw`
      SELECT rolcanlogin AS can_login, rolsuper AS is_superuser
      FROM pg_catalog.pg_roles
      WHERE rolname = 'staging_bootstrap'
    `;
    if (bootstrapRole?.can_login !== false || bootstrapRole?.is_superuser !== true) {
      throw new Error('Disposable bootstrap role did not retain its expected locked state.');
    }

    process.stdout.write(
      'Bootstrap login disabled; the PostgreSQL initialization superuser remains non-login.\n',
    );
  } catch (error) {
    const candidateCode =
      error !== null && typeof error === 'object' ? (error.meta?.code ?? error.code) : undefined;
    const safeCode =
      typeof candidateCode === 'string' && /^[A-Z0-9_]{1,16}$/.test(candidateCode)
        ? ` ${candidateCode}`
        : '';
    process.stderr.write(
      `Disposable bootstrap finalization failed at ${stage}${safeCode}; details were suppressed.\n`,
    );
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

void main().catch(() => {
  process.stderr.write('Disposable bootstrap finalization failed; details were suppressed.\n');
  process.exitCode = 1;
});
