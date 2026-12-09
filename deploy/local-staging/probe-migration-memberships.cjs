/* global process */

const { PrismaClient } = require('/app/apps/api/node_modules/@prisma/client');
const { resolveSecretEnvironment } = require('/app/apps/api/dist/src/config/secret-files.js');

const expectedOwners = ['saas_audit_log_function_owner', 'saas_fiscal_snapshot_function_owner'];
const expectedGrantors = new Set(['staging_bootstrap', 'dusema_migration_membership_broker']);

async function assertMigratorCannotGrantAdmin(tx) {
  await tx.$executeRawUnsafe('SAVEPOINT migration_admin_option_probe');
  let grantWasAllowed = false;
  try {
    await tx.$executeRawUnsafe(
      'GRANT saas_audit_log_function_owner TO staging_runtime WITH ADMIN TRUE',
    );
    grantWasAllowed = true;
  } catch {
    // Expected: the migrator has SET only and cannot administer membership.
  }
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT migration_admin_option_probe');
  await tx.$executeRawUnsafe('RELEASE SAVEPOINT migration_admin_option_probe');
  if (grantWasAllowed) throw new Error('Migrator unexpectedly acquired membership administration.');
}

async function main() {
  const databaseUrl = resolveSecretEnvironment('DATABASE_URL', { required: true });
  if (!databaseUrl) throw new Error('Migrator database URL is required.');
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });

  try {
    await prisma.$transaction(async (tx) => {
      const [identity] = await tx.$queryRaw`
        SELECT session_user AS session_role,
               current_user AS active_role,
               current_database() AS database,
               (SELECT rolcanlogin AND NOT rolsuper AND NOT rolcreatedb
                    AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls
                    AND NOT rolinherit
                  FROM pg_catalog.pg_roles WHERE rolname = session_user) AS migrator_is_limited,
               (SELECT count(*) FROM pg_catalog.pg_auth_members AS membership
                  JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
                 WHERE member.rolname = session_user) AS memberships
      `;
      if (
        identity?.session_role !== 'staging_migrator' ||
        identity.active_role !== 'staging_migrator' ||
        identity.database !== 'dusema_release_control_disposable' ||
        identity.migrator_is_limited !== true ||
        Number(identity.memberships) !== 2
      ) {
        throw new Error('Migrator identity or membership contract failed.');
      }

      const rows = await tx.$queryRaw`
        SELECT granted.rolname AS granted_role,
               grantor.rolname AS grantor,
               membership.admin_option,
               membership.set_option,
               membership.inherit_option
          FROM pg_catalog.pg_auth_members AS membership
          JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
          JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
          JOIN pg_catalog.pg_roles AS grantor ON grantor.oid = membership.grantor
         WHERE member.rolname = 'staging_migrator'
         ORDER BY granted.rolname
      `;
      if (
        rows.length !== 2 ||
        rows.some(
          (row) =>
            !expectedOwners.includes(row.granted_role) ||
            !expectedGrantors.has(row.grantor) ||
            row.admin_option !== false ||
            row.set_option !== true ||
            row.inherit_option !== false,
        ) ||
        new Set(rows.map((row) => row.grantor)).size !== 1
      ) {
        throw new Error('Migrator membership options differ from the temporary SET-only contract.');
      }

      for (const owner of expectedOwners) {
        await tx.$executeRawUnsafe(`SET LOCAL ROLE ${owner}`);
        const [active] = await tx.$queryRaw`SELECT current_user AS role`;
        if (active?.role !== owner)
          throw new Error('Migrator could not SET the required function owner.');
        await tx.$executeRawUnsafe('RESET ROLE');
      }
      await assertMigratorCannotGrantAdmin(tx);
    });
    process.stdout.write(
      'PASS: migrator can SET only the two approved function-owner roles and cannot grant memberships.\n',
    );
  } catch {
    process.stderr.write('Migration membership probe failed; database details were suppressed.\n');
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

void main().catch(() => {
  process.stderr.write('Migration membership probe failed; details were suppressed.\n');
  process.exitCode = 1;
});
