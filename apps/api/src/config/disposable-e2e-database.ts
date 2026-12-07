import { assertDisposableDatabaseUrl } from './disposable-database-url';
import { resolveSecretEnvironment } from './secret-files';

const STAGING_DATABASE = 'dusema_release_control_disposable';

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

/** Resolve the file-backed staging secret, rejecting targets outside the lab. */
export function resolveDisposableE2eDatabaseUrl(): string {
  const value = resolveSecretEnvironment('DATABASE_URL', { required: true });
  if (!value)
    throw new Error('DATABASE_URL is required for disposable E2E tests.');
  assertDisposableE2eDatabaseUrl(value, process.env.APP_ENVIRONMENT);
  return value;
}
