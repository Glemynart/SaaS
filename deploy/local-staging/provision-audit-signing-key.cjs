const { PrismaClient } = require('/app/apps/api/node_modules/@prisma/client');
const { resolveSecretEnvironment } = require('/app/apps/api/dist/src/config/secret-files.js');

const KEY_ID = 'staging-local-v1';

async function main() {
  const databaseUrl = resolveSecretEnvironment('DATABASE_URL', {
    required: true,
  });
  const encodedKey = resolveSecretEnvironment('AUDIT_LOG_SIGNING_KEY', {
    required: true,
  });
  if (!databaseUrl || !encodedKey || !/^[A-Za-z0-9+/]+={0,2}$/.test(encodedKey)) {
    throw new Error('AuditLog key provisioning inputs are invalid.');
  }

  const url = new URL(databaseUrl);
  if (
    url.username !== 'staging_migrator' ||
    url.hostname !== 'postgres' ||
    url.pathname !== '/dusema_release_control_disposable'
  ) {
    throw new Error('AuditLog key provisioning database identity is invalid.');
  }

  const key = Buffer.from(encodedKey, 'base64');
  if (key.length < 32 || key.toString('base64') !== encodedKey) {
    key.fill(0);
    throw new Error('AuditLog key provisioning input is invalid.');
  }

  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL ROLE saas_audit_log_function_owner');
      await tx.$executeRaw`
        INSERT INTO audit_private.audit_log_signing_keys (key_id, key_material)
        VALUES (${KEY_ID}, ${key})
        ON CONFLICT (key_id) DO NOTHING
      `;
      const [result] = await tx.$queryRaw`
        SELECT key_material = ${key} AS matches
        FROM audit_private.audit_log_signing_keys
        WHERE key_id = ${KEY_ID}
      `;
      if (result?.matches !== true) {
        throw new Error('AuditLog signing key does not match the stored key.');
      }
    });
    process.stdout.write('AuditLog signing key provisioned and verified.\n');
  } catch {
    process.stderr.write('AuditLog key provisioning failed; secret values were suppressed.\n');
    process.exitCode = 1;
  } finally {
    key.fill(0);
    await prisma.$disconnect().catch(() => undefined);
  }
}

void main().catch(() => {
  process.stderr.write('AuditLog key provisioning failed; secret values were suppressed.\n');
  process.exitCode = 1;
});
