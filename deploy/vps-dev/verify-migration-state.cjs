/* global process, URL */

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { PrismaClient } = require('/app/apps/api/node_modules/@prisma/client');
const { resolveSecretEnvironment } = require('/app/apps/api/dist/src/config/secret-files.js');

function sourceMigrationManifest() {
  const migrationsRoot = '/app/apps/api/prisma/migrations';
  return fs
    .readdirSync(migrationsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const name = entry.name;
      const migrationFile = path.join(migrationsRoot, name, 'migration.sql');
      if (!fs.statSync(migrationFile).isFile()) {
        throw new Error('Source migration file is missing.');
      }
      return {
        name,
        checksum: createHash('sha256').update(fs.readFileSync(migrationFile)).digest('hex'),
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

async function main() {
  const expected = Number(process.env.DUSEMA_EXPECTED_MIGRATIONS);
  if (!Number.isSafeInteger(expected) || expected <= 0) {
    throw new Error('Expected migration count is invalid.');
  }
  const manifest = sourceMigrationManifest();
  if (manifest.length !== expected) {
    throw new Error('Source migration count does not match the pinned manifest.');
  }

  const databaseUrl = resolveSecretEnvironment('DATABASE_URL', {
    required: true,
  });
  const parsed = new URL(databaseUrl);
  if (
    parsed.username !== 'staging_migrator' ||
    parsed.hostname !== 'postgres' ||
    parsed.pathname !== '/dusema_release_control_disposable'
  ) {
    throw new Error('Migration verifier database identity is invalid.');
  }

  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  try {
    const [identity] = await prisma.$queryRaw`
      SELECT current_user AS role, current_database() AS database
    `;
    if (
      identity?.role !== 'staging_migrator' ||
      identity.database !== 'dusema_release_control_disposable'
    ) {
      throw new Error('Authenticated migration identity is invalid.');
    }

    const rows = await prisma.$queryRaw`
      SELECT migration_name, checksum, finished_at, rolled_back_at
      FROM public._prisma_migrations
      ORDER BY migration_name, started_at
    `;
    const applied = rows
      .filter((row) => row.finished_at !== null && row.rolled_back_at === null)
      .map((row) => ({ name: row.migration_name, checksum: row.checksum }))
      .sort((left, right) => left.name.localeCompare(right.name));
    const unfinished = rows.filter(
      (row) => row.finished_at === null && row.rolled_back_at === null,
    ).length;
    const rolledBack = rows.filter((row) => row.rolled_back_at !== null).length;
    const exactManifest =
      applied.length === manifest.length &&
      applied.every(
        (row, index) =>
          row.name === manifest[index].name && row.checksum === manifest[index].checksum,
      );

    if (!exactManifest || rows.length !== expected || unfinished !== 0 || rolledBack !== 0) {
      throw new Error('Applied migration state does not match the source SHA.');
    }

    process.stdout.write(
      `Migration state verified: role=staging_migrator database=${identity.database} applied=${applied.length} expected=${expected} exact_source_manifest=true unfinished=0 rolled_back=0.\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch(() => {
  process.stderr.write('Migration state verification failed; details were suppressed.\n');
  process.exitCode = 1;
});
