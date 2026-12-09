/* global process */

const { PrismaClient } = require('/app/apps/api/node_modules/@prisma/client');
const { resolveSecretEnvironment } = require('/app/apps/api/dist/src/config/secret-files.js');

const databaseUrl = resolveSecretEnvironment('DATABASE_URL', { required: true });
const prisma = new PrismaClient({ datasourceUrl: databaseUrl });

async function main() {
  try {
    const count = await prisma.tipoComprobante.count();
    if (count < 1) throw new Error('Synthetic global catalog is missing.');
    process.stdout.write('PASS: seeded global catalog persists through PostgreSQL restart.\n');
  } catch {
    process.stderr.write('Staging persistence verification failed; details were suppressed.\n');
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

void main().catch(() => {
  process.stderr.write('Staging persistence verification failed; details were suppressed.\n');
  process.exitCode = 1;
});
