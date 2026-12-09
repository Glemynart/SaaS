/* global process, URL, Buffer */

const { spawn } = require('node:child_process');
const { existsSync, lstatSync, readFileSync } = require('node:fs');

const MAX_CAPTURE_BYTES = 8 * 1024 * 1024;
const BASE_ENVIRONMENT_KEYS = [
  'PATH',
  'HOME',
  'PNPM_HOME',
  'COREPACK_HOME',
  'PLAYWRIGHT_BROWSERS_PATH',
  'TMPDIR',
  'TEMP',
  'CI',
  'NODE_ENV',
];
const PLAYWRIGHT_ENVIRONMENT_KEYS = [
  ...BASE_ENVIRONMENT_KEYS,
  'APP_ENVIRONMENT',
  'DATABASE_URL_FILE',
  'AUDIT_LOG_SIGNING_KEY_FILE',
  'AUDIT_LOG_SIGNING_KEY_ID',
  'STAGING_SECRET_FILE_OWNER_UID',
  'STAGING_SECRET_FILE_GROUP_GID',
  'PLAYWRIGHT_EXTERNAL_SERVERS',
  'PLAYWRIGHT_IGNORE_HTTPS_ERRORS',
  'PLAYWRIGHT_OUTPUT_DIR',
  'PLAYWRIGHT_HTML_OUTPUT_DIR',
  'PLAYWRIGHT_WEB_URL',
  'PLAYWRIGHT_API_URL',
  'PLAYWRIGHT_MAIL_SINK_URL',
];

function readDatabaseUrlForRedaction(environmentName, expectedPath, expectedUser, expectedGid) {
  const path = process.env[environmentName];
  if (path !== expectedPath) {
    throw new Error('E2E database secret path is not an isolated staging mount.');
  }
  const metadata = lstatSync(path);
  if (
    !metadata.isFile() ||
    metadata.isSymbolicLink() ||
    metadata.uid !== 0 ||
    metadata.gid !== expectedGid ||
    (metadata.mode & 0o7777) !== 0o440
  ) {
    throw new Error('E2E database secret is not a regular file.');
  }
  const value = readFileSync(path, 'utf8').replace(/\r?\n$/u, '');
  const parsed = new URL(value);
  if (
    parsed.username !== expectedUser ||
    parsed.hostname !== 'postgres' ||
    parsed.pathname !== '/dusema_release_control_disposable'
  ) {
    throw new Error('E2E database identity is not the disposable runtime role.');
  }
  return value;
}

function collect(stream) {
  const chunks = [];
  let size = 0;
  stream.on('data', (chunk) => {
    if (size >= MAX_CAPTURE_BYTES) return;
    const buffer = Buffer.from(chunk);
    const accepted = buffer.subarray(0, MAX_CAPTURE_BYTES - size);
    chunks.push(accepted);
    size += accepted.length;
  });
  return () => Buffer.concat(chunks).toString('utf8');
}

function allowlistedEnvironment(keys) {
  return Object.fromEntries(
    keys.flatMap((key) => (process.env[key] === undefined ? [] : [[key, process.env[key]]])),
  );
}

function run(command, args, environment) {
  const child = spawn(command, args, {
    cwd: '/workspace',
    env: environment,
    shell: false,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const stdout = collect(child.stdout);
  const stderr = collect(child.stderr);
  return new Promise((resolve, reject) => {
    child.once('error', () => reject(new Error(`${command} process failed to start.`)));
    child.once('close', (code) =>
      resolve({ exitCode: code ?? 1, stdout: stdout(), stderr: stderr() }),
    );
  });
}

function redact(output, databaseUrls) {
  return databaseUrls.reduce((safeOutput, databaseUrl) => {
    const parsed = new URL(databaseUrl);
    return safeOutput
      .replaceAll(databaseUrl, '[DATABASE_URL REDACTED]')
      .replaceAll(decodeURIComponent(parsed.password), '[DB PASSWORD REDACTED]')
      .replaceAll(decodeURIComponent(parsed.username), '[DB USER REDACTED]');
  }, output);
}

async function main() {
  const databaseUrls = [
    readDatabaseUrlForRedaction(
      'DATABASE_URL_FILE',
      '/run/secrets/database-url',
      'staging_runtime',
      1000,
    ),
  ];
  if (!existsSync('/workspace/packages/types/dist/index.js')) {
    process.stderr.write(
      'E2E prerequisite missing: @saas/types must be built into the runner image.\n',
    );
    process.exitCode = 1;
    return;
  }

  const playwright = await run(
    'pnpm',
    ['exec', 'playwright', 'test', ...process.argv.slice(2)],
    allowlistedEnvironment(PLAYWRIGHT_ENVIRONMENT_KEYS),
  );
  process.stdout.write(redact(playwright.stdout, databaseUrls));
  process.stderr.write(redact(playwright.stderr, databaseUrls));
  process.exitCode = Number(playwright.exitCode);
}

void main().catch(() => {
  process.stderr.write('E2E run failed; sensitive values were suppressed.\n');
  process.exitCode = 1;
});
