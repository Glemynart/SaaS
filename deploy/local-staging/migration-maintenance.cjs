/* global process */

const { PrismaClient } = require('/app/apps/api/node_modules/@prisma/client');
const { resolveSecretEnvironment } = require('/app/apps/api/dist/src/config/secret-files.js');

const allowedActions = new Set(['status', 'grant', 'revoke']);
const args = process.argv.slice(2);
if (args.length !== 1 || !allowedActions.has(args[0])) {
  process.stderr.write('Use one maintenance action: status, grant, or revoke.\n');
  process.exit(2);
}

const action = args[0];
const maintenancePassword = resolveSecretEnvironment('STAGING_DB_MAINTENANCE_PASSWORD', {
  required: true,
});
if (!/^[a-f0-9]{64}$/.test(maintenancePassword)) {
  process.stderr.write('Migration-maintenance credential format is invalid.\n');
  process.exit(2);
}

const databaseUrl = `postgresql://dusema_db_maintenance:${maintenancePassword}@postgres:5432/dusema_release_control_disposable?schema=public`;
const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
const expectedRoles = new Set([
  'saas_audit_log_function_owner',
  'saas_fiscal_snapshot_function_owner',
]);

async function readMemberships() {
  return prisma.$queryRaw`
    SELECT granted.rolname AS granted_role,
           grantor.rolname AS grantor,
           membership.admin_option,
           membership.set_option,
           membership.inherit_option
      FROM maintenance_private.migrator_membership_status() AS membership
      JOIN pg_catalog.pg_roles AS granted ON granted.rolname = membership.granted_role
      JOIN pg_catalog.pg_roles AS grantor ON grantor.rolname = membership.grantor
     ORDER BY granted.rolname
  `;
}

function isExpectedTemporarySet(rows) {
  return (
    rows.length === 2 &&
    rows.every(
      (row) =>
        expectedRoles.has(row.granted_role) &&
        row.grantor === 'dusema_migration_membership_broker' &&
        row.admin_option === false &&
        row.set_option === true &&
        row.inherit_option === false,
    ) &&
    new Set(rows.map((row) => row.granted_role)).size === expectedRoles.size
  );
}

async function main() {
  let stage = 'authenticate-maintenance-identity';
  try {
    const [identity] = await prisma.$queryRaw`
      SELECT session_user AS role,
             current_database() AS database,
             (SELECT rolsuper FROM pg_catalog.pg_roles WHERE rolname = session_user) AS is_superuser,
             (SELECT rolcreatedb FROM pg_catalog.pg_roles WHERE rolname = session_user) AS can_create_database,
             (SELECT rolcreaterole FROM pg_catalog.pg_roles WHERE rolname = session_user) AS can_create_roles,
             (SELECT rolinherit FROM pg_catalog.pg_roles WHERE rolname = session_user) AS can_inherit,
             (SELECT rolreplication FROM pg_catalog.pg_roles WHERE rolname = session_user) AS can_replicate,
             (SELECT rolbypassrls FROM pg_catalog.pg_roles WHERE rolname = session_user) AS can_bypass_rls,
             EXISTS (
               SELECT 1 FROM pg_catalog.pg_auth_members AS membership
               WHERE membership.member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = session_user)
             ) AS has_memberships
    `;
    if (
      identity?.role !== 'dusema_db_maintenance' ||
      identity.database !== 'dusema_release_control_disposable' ||
      identity.is_superuser !== false ||
      identity.can_create_database !== false ||
      identity.can_create_roles !== false ||
      identity.can_inherit !== false ||
      identity.can_replicate !== false ||
      identity.can_bypass_rls !== false ||
      identity.has_memberships !== false
    ) {
      throw new Error('Maintenance identity contract failed.');
    }

    stage = 'read-migrator-memberships';
    let rows = await readMemberships();
    if (action === 'status') {
      process.stdout.write(
        rows.length === 0
          ? 'migration_memberships=none\n'
          : isExpectedTemporarySet(rows)
            ? 'migration_memberships=expected-set-only\n'
            : 'migration_memberships=unexpected\n',
      );
      if (rows.length !== 0 && !isExpectedTemporarySet(rows)) process.exitCode = 3;
      return;
    }

    if (action === 'grant') {
      if (rows.length !== 0) {
        throw new Error('Residual membership detected; revoke and verify before granting.');
      }
      stage = 'grant-temporary-migrator-memberships';
      const [grantResult] = await prisma.$queryRawUnsafe(
        'SELECT maintenance_private.grant_migrator_memberships() AS succeeded',
      );
      if (grantResult?.succeeded !== true) {
        throw new Error('Temporary membership grant did not report success.');
      }
      rows = await readMemberships();
      if (!isExpectedTemporarySet(rows)) {
        throw new Error('Temporary membership postcondition failed.');
      }
      process.stdout.write('migration_memberships=expected-set-only\n');
      return;
    }

    stage = 'revoke-temporary-migrator-memberships';
    const [revokeResult] = await prisma.$queryRawUnsafe(
      'SELECT maintenance_private.revoke_migrator_memberships() AS succeeded',
    );
    if (revokeResult?.succeeded !== true) {
      throw new Error('Temporary membership revoke did not report success.');
    }
    rows = await readMemberships();
    if (rows.length !== 0) throw new Error('Membership revocation postcondition failed.');
    process.stdout.write('migration_memberships=none\n');
  } catch (error) {
    const candidateCode =
      error !== null && typeof error === 'object' ? (error.meta?.code ?? error.code) : undefined;
    const safeCode =
      typeof candidateCode === 'string' && /^[A-Z0-9_]{1,16}$/.test(candidateCode)
        ? ` ${candidateCode}`
        : '';
    process.stderr.write(
      `Migration-maintenance action failed at ${stage}${safeCode}; details were suppressed.\n`,
    );
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

void main().catch(() => {
  process.stderr.write('Migration-maintenance action failed; details were suppressed.\n');
  process.exitCode = 1;
});
