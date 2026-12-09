/* global URL */

const FIXTURE_FILE = '/run/e2e-fixture/database-url';
const FIXTURE_ROLE = 'staging_e2e_fixture';
const FIXTURE_DATABASE = 'dusema_release_control_disposable';

function hasControlCharacters(value) {
  return [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
}

function assertFixtureFileMetadata(filePath, metadata) {
  if (
    filePath !== FIXTURE_FILE ||
    !metadata.isFile() ||
    metadata.isSymbolicLink() ||
    metadata.uid !== 0 ||
    metadata.gid !== 1005 ||
    metadata.size <= 0 ||
    metadata.size > 1024 ||
    (metadata.mode & 0o7777) !== 0o440
  ) {
    throw new Error('E2E fixture database secret file metadata is invalid.');
  }
}

function assertFixtureDatabaseUrl(value) {
  let parsed;
  let databaseName;
  let username;
  try {
    if (value !== value.trim() || hasControlCharacters(value)) {
      throw new Error('Invalid fixture URL text.');
    }
    parsed = new URL(value);
    databaseName = decodeURIComponent(parsed.pathname.replace(/^\//u, ''));
    username = decodeURIComponent(parsed.username);
  } catch {
    throw new Error('E2E fixture database identity is invalid.');
  }
  const queryOptions = [...parsed.searchParams.entries()];
  const allowedOptions =
    queryOptions.length === 0 ||
    (queryOptions.length === 1 &&
      queryOptions[0][0].toLowerCase() === 'schema' &&
      queryOptions[0][1] === 'public');
  if (
    !['postgres:', 'postgresql:'].includes(parsed.protocol) ||
    username !== FIXTURE_ROLE ||
    !parsed.password ||
    parsed.hostname !== 'postgres' ||
    (parsed.port !== '' && parsed.port !== '5432') ||
    databaseName !== FIXTURE_DATABASE ||
    parsed.hash !== '' ||
    !allowedOptions
  ) {
    throw new Error('E2E fixture database identity is invalid.');
  }
}

function redactDatabaseSecrets(output, databaseUrls) {
  return databaseUrls.reduce((safeOutput, databaseUrl) => {
    const parsed = new URL(databaseUrl);
    return safeOutput
      .replaceAll(databaseUrl, '[DATABASE_URL REDACTED]')
      .replaceAll(decodeURIComponent(parsed.password), '[DB PASSWORD REDACTED]')
      .replaceAll(decodeURIComponent(parsed.username), '[DB USER REDACTED]');
  }, output);
}

module.exports = {
  assertFixtureDatabaseUrl,
  assertFixtureFileMetadata,
  redactDatabaseSecrets,
};
