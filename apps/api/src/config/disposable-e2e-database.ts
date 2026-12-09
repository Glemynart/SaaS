import { assertDisposableDatabaseUrl } from './disposable-database-url';
import { resolveSecretEnvironment } from './secret-files';

const STAGING_DATABASE = 'dusema_release_control_disposable';
const STAGING_E2E_FIXTURE_ROLE = 'staging_e2e_fixture';

function hasControlCharacters(value: string): boolean {
  return [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
}

/** Validate an E2E database destination without ever including its URL in errors. */
export function assertDisposableE2eDatabaseUrl(
  value: string,
  appEnvironment: string | undefined,
): void {
  if (appEnvironment !== 'staging') {
    assertDisposableDatabaseUrl(value, 'DATABASE_URL');
    return;
  }

  let parsed: URL;
  let databaseName: string;
  let username: string;
  try {
    if (value !== value.trim() || hasControlCharacters(value)) {
      throw new Error('Invalid database URL text.');
    }
    parsed = new URL(value);
    databaseName = decodeURIComponent(parsed.pathname.replace(/^\//u, ''));
    username = decodeURIComponent(parsed.username);
  } catch {
    throw new Error(
      'DATABASE_URL must identify the disposable staging database.',
    );
  }

  if (
    !['postgres:', 'postgresql:'].includes(parsed.protocol) ||
    parsed.hostname !== 'postgres' ||
    (parsed.port !== '' && parsed.port !== '5432') ||
    username !== 'staging_runtime' ||
    !parsed.password ||
    databaseName !== STAGING_DATABASE ||
    parsed.hash !== '' ||
    parsed.searchParams.has('host') ||
    parsed.searchParams.has('hostaddr') ||
    parsed.searchParams.has('service') ||
    parsed.searchParams.has('servicefile')
  ) {
    throw new Error(
      'DATABASE_URL must identify the disposable staging runtime database.',
    );
  }
}

/**
 * Validate the narrowly scoped direct connection used only to create synthetic
 * Browser E2E authorization fixtures. It is never a runtime/API credential.
 */
export function assertDisposableE2eFixtureDatabaseUrl(
  value: string | undefined,
  appEnvironment: string | undefined,
): asserts value is string {
  if (!value) {
    throw new Error(
      'H2_FIXTURE_DATABASE_URL is required for disposable E2E fixtures.',
    );
  }

  let parsed: URL;
  let databaseName: string;
  let username: string;
  try {
    if (value !== value.trim() || hasControlCharacters(value)) {
      throw new Error('Invalid fixture URL text.');
    }
    parsed = new URL(value);
    databaseName = decodeURIComponent(parsed.pathname.replace(/^\//u, ''));
    username = decodeURIComponent(parsed.username);
  } catch {
    throw new Error(
      'H2_FIXTURE_DATABASE_URL must identify the dedicated disposable fixture role.',
    );
  }

  const queryOptions = [...parsed.searchParams.entries()];
  const allowedConnectionOptions =
    queryOptions.length === 0 ||
    (queryOptions.length === 1 &&
      queryOptions[0][0].toLowerCase() === 'schema' &&
      queryOptions[0][1] === 'public');
  const validStagingTarget =
    parsed.hostname === 'postgres' &&
    (parsed.port === '' || parsed.port === '5432') &&
    databaseName === STAGING_DATABASE;
  const validLoopbackTarget =
    ['test', 'development', undefined].includes(appEnvironment) &&
    parsed.port === '5432' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) &&
    (databaseName === 'saas_e2e' ||
      /(?:^|[_-])(?:test|tests|ci|disposable)(?:$|[_-])/iu.test(databaseName));

  if (
    !['postgres:', 'postgresql:'].includes(parsed.protocol) ||
    username !== STAGING_E2E_FIXTURE_ROLE ||
    !parsed.password ||
    parsed.hash !== '' ||
    !allowedConnectionOptions ||
    !(appEnvironment === 'staging' ? validStagingTarget : validLoopbackTarget)
  ) {
    throw new Error(
      'H2_FIXTURE_DATABASE_URL must identify the dedicated disposable fixture role.',
    );
  }
}

/** Resolve the file-backed staging secret, rejecting targets outside the lab. */
export function resolveDisposableE2eDatabaseUrl(): string {
  const value = resolveSecretEnvironment('DATABASE_URL', { required: true });
  if (!value)
    throw new Error('DATABASE_URL is required for disposable E2E tests.');
  assertDisposableE2eDatabaseUrl(value, process.env.APP_ENVIRONMENT);
  return value;
}
