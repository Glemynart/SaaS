'use strict';

const assert = require('node:assert/strict');
const process = require('node:process');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');
const {
  API_MAIN,
  CONFIRMATION,
  SECRET_PATHS,
  startApi,
  validateExternalDeliveryEnvironment,
} = require('./external-delivery-entrypoint.cjs');

function validEnvironment() {
  return {
    APP_ENVIRONMENT: 'staging',
    NODE_ENV: 'production',
    STAGING_SECRET_FILE_OWNER_UID: '0',
    STAGING_SECRET_FILE_GROUP_GID: '1000',
    DUSEMA_ENVIRONMENT_ID: 'dusema-dev-clean-demo',
    DUSEMA_EXTERNAL_DELIVERY_CONFIRMATION: CONFIRMATION,
    STORAGE_PROVIDER: 'r2',
    REQUIRE_REAL_EMAIL: 'true',
    EMAIL_FAKE_STAGING_SMTP: 'false',
    R2_ENDPOINT: `https://${'a'.repeat(32)}.r2.cloudflarestorage.com`,
    R2_BUCKET: 'dusema-test-private-bucket',
    EMAIL_SMTP_HOST: 'smtp.email.sa-bogota-1.oci.oraclecloud.com',
    EMAIL_SMTP_PORT: '587',
    EMAIL_SMTP_SECURE: 'false',
    EMAIL_SMTP_REQUIRE_TLS: 'true',
    EMAIL_FROM: 'no-reply@example.test',
    ...SECRET_PATHS,
  };
}

test('accepts only the fixed Dusema Dev external-delivery contract', () => {
  assert.equal(validateExternalDeliveryEnvironment(validEnvironment(), [API_MAIN]), null);
});

test('accepts documented R2 jurisdiction endpoints when explicitly configured', () => {
  for (const jurisdiction of ['eu', 'fedramp', 'us']) {
    const environment = validEnvironment();
    environment.R2_ENDPOINT = `https://${'a'.repeat(32)}.${jurisdiction}.r2.cloudflarestorage.com`;
    assert.equal(validateExternalDeliveryEnvironment(environment, [API_MAIN]), null);
  }
});

test('rejects missing confirmation, wrong target, local defaults and plaintext credentials', () => {
  const cases = [
    (env) => delete env.DUSEMA_EXTERNAL_DELIVERY_CONFIRMATION,
    (env) => {
      env.DUSEMA_ENVIRONMENT_ID = 'la-oficina-nitida';
    },
    (env) => {
      env.STORAGE_PROVIDER = 'local';
    },
    (env) => {
      env.EMAIL_FAKE_STAGING_SMTP = 'true';
    },
    (env) => {
      env.R2_ACCESS_KEY_ID = 'synthetic-only';
    },
    (env) => {
      env.EMAIL_SMTP_PASSWORD = 'synthetic-only';
    },
    (env) => {
      env.R2_ENDPOINT = 'https://attacker.invalid';
    },
    (env) => {
      env.EMAIL_SMTP_PORT = '465';
    },
    (env) => {
      env.EMAIL_SMTP_SECURE = 'true';
    },
    (env) => {
      env.EMAIL_SMTP_REQUIRE_TLS = 'false';
    },
    (env) => {
      env.EMAIL_FROM = 'sender@example.test\nBcc: attacker@example.test';
    },
    (env) => {
      env.EMAIL_SMTP_USER_FILE = '/tmp/credential';
    },
  ];

  for (const mutate of cases) {
    const environment = validEnvironment();
    mutate(environment);
    assert.notEqual(validateExternalDeliveryEnvironment(environment, [API_MAIN]), null);
  }
});

test('refuses arbitrary process arguments without spawning API', () => {
  let spawned = false;
  const environment = validEnvironment();
  const result = startApi(
    environment,
    [API_MAIN, '--inspect=0.0.0.0'],
    () => {
      spawned = true;
      throw new Error('must not spawn');
    },
    () => undefined,
  );
  assert.equal(result, 78);
  assert.equal(spawned, false);
});

test('executable guard fails closed before spawning the API with no explicit environment', () => {
  const result = spawnSync(
    process.execPath,
    [
      path.join(
        path.dirname(require.resolve('./external-delivery-entrypoint.cjs')),
        'external-delivery-entrypoint.cjs',
      ),
      API_MAIN,
    ],
    {
      env: { PATH: process.env.PATH ?? '' },
      encoding: 'utf8',
      timeout: 5_000,
      windowsHide: true,
    },
  );
  assert.equal(result.status, 78);
  assert.match(result.stderr, /startup refused/u);
  assert.doesNotMatch(result.stderr, /synthetic-only|password|access-key/iu);
});
