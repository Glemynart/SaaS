const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const POSTGRES_PROTOCOLS = new Set(['postgres:', 'postgresql:']);

/**
 * Require a clearly disposable, loopback PostgreSQL URL before test code can
 * start services or write rows. This cannot detect an SSH tunnel or another
 * port-forward to a remote database; the operator must verify the listener.
 */
export function assertDisposableDatabaseUrl(
  value: string | undefined,
  variableName: string,
): asserts value is string {
  if (!value) {
    throw new Error(
      `${variableName} is required for disposable PostgreSQL tests.`,
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${variableName} must be a valid PostgreSQL URL.`);
  }

  let databaseName: string;
  try {
    databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  } catch {
    throw new Error(`${variableName} must identify a disposable database.`);
  }

  const namedAsDisposable =
    /(?:^|[_-])(?:test|tests|ci|disposable)(?:$|[_-])/i.test(databaseName);
  const namedAsPersistent =
    /(?:^|[_-])(?:prod|production|live|staging|stage)(?:$|[_-])/i.test(
      databaseName,
    );
  const isWorkflowE2eDatabase = databaseName === 'saas_e2e';
  const hostOverrides = parsed.searchParams.getAll('host');
  const hasUnsafeConnectionOverride =
    parsed.searchParams.has('hostaddr') ||
    parsed.searchParams.has('service') ||
    parsed.searchParams.has('servicefile') ||
    hostOverrides.some((host) => !LOOPBACK_HOSTS.has(host));
  if (
    !POSTGRES_PROTOCOLS.has(parsed.protocol) ||
    !LOOPBACK_HOSTS.has(parsed.hostname) ||
    hasUnsafeConnectionOverride ||
    namedAsPersistent ||
    (!namedAsDisposable && !isWorkflowE2eDatabase)
  ) {
    throw new Error(
      `${variableName} must target a loopback PostgreSQL database named for tests, CI, or disposable use.`,
    );
  }
}
