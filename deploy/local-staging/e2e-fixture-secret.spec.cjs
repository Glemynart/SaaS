const test = require('node:test');
const assert = require('node:assert/strict');
const {
  assertFixtureDatabaseUrl,
  assertFixtureFileMetadata,
  redactDatabaseSecrets,
} = require('./e2e-fixture-secret.cjs');

const fixtureUrl =
  'postgresql://staging_e2e_fixture:synthetic-password@postgres:5432/dusema_release_control_disposable?schema=public';

test('accepts only a root-owned, dedicated-group, read-only regular fixture URL file', () => {
  assert.doesNotThrow(() =>
    assertFixtureFileMetadata('/run/e2e-fixture/database-url', {
      isFile: () => true,
      isSymbolicLink: () => false,
      uid: 0,
      gid: 1005,
      size: 128,
      mode: 0o100440,
    }),
  );
});

test('rejects unexpected fixture secret file paths and metadata', () => {
  const validMetadata = {
    isFile: () => true,
    isSymbolicLink: () => false,
    uid: 0,
    gid: 1005,
    size: 128,
    mode: 0o100440,
  };
  for (const [filePath, metadata] of [
    ['/run/secrets/database-url', validMetadata],
    ['/run/e2e-fixture/database-url', { ...validMetadata, uid: 1000 }],
    ['/run/e2e-fixture/database-url', { ...validMetadata, gid: 1000 }],
    ['/run/e2e-fixture/database-url', { ...validMetadata, mode: 0o100644 }],
    ['/run/e2e-fixture/database-url', { ...validMetadata, isSymbolicLink: () => true }],
    ['/run/e2e-fixture/database-url', { ...validMetadata, isFile: () => false }],
  ]) {
    assert.throws(() => assertFixtureFileMetadata(filePath, metadata), {
      message: 'E2E fixture database secret file metadata is invalid.',
    });
  }
});

test('accepts only the isolated fixture role and exact disposable database', () => {
  assert.doesNotThrow(() => assertFixtureDatabaseUrl(fixtureUrl));
});

test('rejects wrong identities, hosts, databases, connection overrides, and secrets without echoing them', () => {
  const invalidUrls = [
    'not-a-url',
    'postgresql://staging_runtime:synthetic-password@postgres:5432/dusema_release_control_disposable',
    'postgresql://staging_e2e_fixture:synthetic-password@external.example:5432/dusema_release_control_disposable',
    'postgresql://staging_e2e_fixture:synthetic-password@postgres:5432/production',
    'postgresql://staging_e2e_fixture:synthetic-password@postgres:5432/dusema_release_control_disposable?host=external.example',
    'postgresql://staging_e2e_fixture:synthetic-password@postgres:5432/dusema_release_control_disposable?service=external',
    'postgresql://staging_e2e_fixture:synthetic-password@postgres:5432/dusema_release_control_disposable#fragment',
    'postgresql://staging_e2e_fixture:synthetic-password@postgres:5432/dusema_release_control_disposable?schema=public\n',
  ];
  for (const value of invalidUrls) {
    assert.throws(
      () => assertFixtureDatabaseUrl(value),
      (error) => {
        assert.equal(error.message, 'E2E fixture database identity is invalid.');
        assert.equal(error.message.includes('synthetic-password'), false);
        return true;
      },
    );
  }
});

test('redacts full fixture URLs and credential components from child output', () => {
  const output = `failed connecting to ${fixtureUrl}; password=synthetic-password role=staging_e2e_fixture`;
  const redacted = redactDatabaseSecrets(output, [fixtureUrl]);
  assert.equal(redacted.includes(fixtureUrl), false);
  assert.equal(redacted.includes('synthetic-password'), false);
  assert.equal(redacted.includes('staging_e2e_fixture'), false);
  assert.match(redacted, /DATABASE_URL REDACTED/u);
});
