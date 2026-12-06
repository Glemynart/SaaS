const { spawn } = require('node:child_process');
const { PrismaClient } = require('/app/apps/api/node_modules/@prisma/client');
const { resolveSecretEnvironment } = require('/app/apps/api/dist/src/config/secret-files.js');

const MAX_CAPTURE_BYTES = 2 * 1024 * 1024;

function sanitize(output, databaseUrl) {
  const url = new URL(databaseUrl);
  return output
    .replaceAll(databaseUrl, '[DATABASE_URL REDACTED]')
    .replaceAll(decodeURIComponent(url.password), '[DB PASSWORD REDACTED]')
    .replaceAll(decodeURIComponent(url.username), '[DB USER REDACTED]');
}

function collect(stream) {
  const chunks = [];
  let size = 0;
  stream.on('data', (chunk) => {
    if (size >= MAX_CAPTURE_BYTES) return;
    const buffer = Buffer.from(chunk);
    const remaining = MAX_CAPTURE_BYTES - size;
    const accepted = buffer.subarray(0, remaining);
    chunks.push(accepted);
    size += accepted.length;
  });
  return () => Buffer.concat(chunks).toString('utf8');
}

async function main() {
  const databaseUrl = resolveSecretEnvironment('DATABASE_URL', {
    required: true,
  });
  if (!databaseUrl) throw new Error('Missing migration database URL.');

  const env = { ...process.env, DATABASE_URL: databaseUrl };
  const cli = '/app/apps/api/node_modules/prisma/build/index.js';
  const child = spawn(
    process.execPath,
    [cli, 'migrate', 'deploy', '--schema', '/app/apps/api/prisma/schema.prisma'],
    { cwd: '/app/apps/api', env, shell: false, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const stdout = collect(child.stdout);
  const stderr = collect(child.stderr);
  const exitCode = await new Promise((resolve, reject) => {
    child.once('error', () => reject(new Error('Prisma migration process failed to start.')));
    child.once('close', (code) => resolve(code ?? 1));
  });

  const safeStdout = sanitize(stdout(), databaseUrl);
  const safeStderr = sanitize(stderr(), databaseUrl);
  if (safeStdout) process.stdout.write(safeStdout);
  if (safeStderr) process.stderr.write(safeStderr);
  if (exitCode !== 0) {
    process.stderr.write('Prisma migrations failed; database credential output was redacted.\n');
    process.exitCode = Number(exitCode);
    return;
  }

  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  try {
    await prisma.$executeRaw`REVOKE ALL PRIVILEGES ON TABLE public."_prisma_migrations" FROM staging_runtime`;
    process.stdout.write('Runtime privileges on _prisma_migrations revoked.\n');
  } catch {
    process.stderr.write('Post-migration runtime privilege hardening failed.\n');
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

void main().catch(() => {
  process.stderr.write('Prisma migrations failed; database credential output was redacted.\n');
  process.exitCode = 1;
});
