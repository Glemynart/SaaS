'use strict';

const { spawn } = require('node:child_process');
const process = require('node:process');

const CONFIRMATION = 'ENABLE_R2_AND_OCI_FOR_DUSEMA_DEV';
const API_MAIN = 'apps/api/dist/src/main.js';
const SECRET_PATHS = Object.freeze({
  R2_ACCESS_KEY_ID_FILE: '/run/secrets/r2-access-key-id',
  R2_SECRET_ACCESS_KEY_FILE: '/run/secrets/r2-secret-access-key',
  EMAIL_SMTP_USER_FILE: '/run/secrets/oci-smtp-user',
  EMAIL_SMTP_PASSWORD_FILE: '/run/secrets/oci-smtp-password',
});

function validateExternalDeliveryEnvironment(environment, args) {
  if (environment.DUSEMA_ENVIRONMENT_ID !== 'dusema-dev-clean-demo') {
    return 'environment identity mismatch';
  }
  if (environment.DUSEMA_EXTERNAL_DELIVERY_CONFIRMATION !== CONFIRMATION) {
    return 'explicit activation confirmation missing';
  }
  if (
    environment.APP_ENVIRONMENT !== 'staging' ||
    environment.NODE_ENV !== 'production' ||
    environment.STAGING_SECRET_FILE_OWNER_UID !== '0' ||
    environment.STAGING_SECRET_FILE_GROUP_GID !== '1000' ||
    environment.STORAGE_PROVIDER !== 'r2' ||
    environment.REQUIRE_REAL_EMAIL !== 'true' ||
    environment.EMAIL_FAKE_STAGING_SMTP !== 'false'
  ) {
    return 'external delivery configuration mismatch';
  }
  for (const [name, path] of Object.entries(SECRET_PATHS)) {
    if (environment[name] !== path) return 'file-backed secret path mismatch';
  }
  for (const name of [
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
    'EMAIL_SMTP_USER',
    'EMAIL_SMTP_PASSWORD',
  ]) {
    if (Object.hasOwn(environment, name)) return 'plaintext secret environment is forbidden';
  }
  if (Object.keys(environment).some((name) => /^(MATIAS|DIAN)_/u.test(name))) {
    return 'fiscal provider configuration is outside this activation';
  }
  if (
    !/^https:\/\/[a-f0-9]{32}(?:\.(?:eu|fedramp|us))?\.r2\.cloudflarestorage\.com$/iu.test(
      environment.R2_ENDPOINT ?? '',
    )
  ) {
    return 'R2 endpoint is not an official HTTPS account endpoint';
  }
  if (!environment.R2_BUCKET?.trim() || /[\r\n]/u.test(environment.R2_BUCKET)) {
    return 'R2 bucket is missing';
  }
  if (
    !/^smtp\.email\.[a-z0-9-]+\.oci\.oraclecloud\.com$/iu.test(environment.EMAIL_SMTP_HOST ?? '')
  ) {
    return 'OCI regional SMTP endpoint is invalid';
  }
  if (
    environment.EMAIL_SMTP_PORT !== '587' ||
    environment.EMAIL_SMTP_SECURE !== 'false' ||
    environment.EMAIL_SMTP_REQUIRE_TLS !== 'true'
  ) {
    return 'SMTP must use mandatory STARTTLS on port 587';
  }
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(environment.EMAIL_FROM ?? '') ||
    /[\r\n]/u.test(environment.EMAIL_FROM ?? '')
  ) {
    return 'approved sender is missing';
  }
  if (args.length !== 1 || args[0] !== API_MAIN) {
    return 'fixed API entrypoint required';
  }
  return null;
}

function startApi(
  environment = process.env,
  args = process.argv.slice(2),
  spawnProcess = spawn,
  writeError = (message) => process.stderr.write(message),
) {
  const failure = validateExternalDeliveryEnvironment(environment, args);
  if (failure) {
    writeError(`External delivery startup refused: ${failure}.\n`);
    return 78;
  }

  const child = spawnProcess(process.execPath, [API_MAIN], {
    cwd: '/app',
    env: environment,
    stdio: 'inherit',
  });
  const forward = (signal) => {
    if (child && child.exitCode === null && child.signalCode === null) child.kill(signal);
  };
  const onSigterm = () => forward('SIGTERM');
  const onSigint = () => forward('SIGINT');
  process.once('SIGTERM', onSigterm);
  process.once('SIGINT', onSigint);

  child.once('error', () => {
    writeError('External delivery startup failed: API process could not start.\n');
    process.exitCode = 1;
  });
  child.once('exit', (code, signal) => {
    process.removeListener('SIGTERM', onSigterm);
    process.removeListener('SIGINT', onSigint);
    if (signal) process.kill(process.pid, signal);
    else process.exitCode = code ?? 1;
  });
  return null;
}

if (require.main === module) {
  const result = startApi();
  if (result !== null) process.exitCode = result;
}

module.exports = {
  API_MAIN,
  CONFIRMATION,
  SECRET_PATHS,
  startApi,
  validateExternalDeliveryEnvironment,
};
