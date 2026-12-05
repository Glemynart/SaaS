import { assertDisposableDatabaseUrl } from './disposable-database-url';

describe('assertDisposableDatabaseUrl', () => {
  it.each([
    'test',
    'saas_test',
    'saas-ci-run-1',
    'integration_disposable_20261127',
    'saas_e2e',
  ])('accepts a loopback disposable database named %s', (databaseName) => {
    expect(() =>
      assertDisposableDatabaseUrl(
        `postgresql://synthetic-user:synthetic-password@127.0.0.1:5432/${databaseName}`,
        'DATABASE_URL',
      ),
    ).not.toThrow();
  });

  it.each([
    'latest',
    'contest',
    'saas-production-test',
    'saas_staging',
    'saas_prod',
  ])('rejects a database name that is not disposable: %s', (databaseName) => {
    expect(() =>
      assertDisposableDatabaseUrl(
        `postgresql://synthetic-user:synthetic-password@127.0.0.1:5432/${databaseName}`,
        'DATABASE_URL',
      ),
    ).toThrow('must target a loopback PostgreSQL database');
  });

  it.each([
    'postgresql://synthetic-user:synthetic-password@127.0.0.1:5432/saas_test?hostaddr=203.0.113.10',
    'postgresql://synthetic-user:synthetic-password@127.0.0.1:5432/saas_test?host=database.example.test',
    'postgresql://synthetic-user:synthetic-password@127.0.0.1:5432/saas_test?service=production',
  ])('rejects a URL with a non-loopback connection override', (url) => {
    expect(() => assertDisposableDatabaseUrl(url, 'DATABASE_URL')).toThrow(
      'must target a loopback PostgreSQL database',
    );
  });

  it('does not expose URL credentials in validation errors', () => {
    const unsafeUrl =
      'postgresql://synthetic-canary-user:synthetic-canary-password@db.example.test:5432/saas_e2e';

    let validationError: unknown;
    try {
      assertDisposableDatabaseUrl(unsafeUrl, 'DATABASE_URL');
    } catch (error) {
      validationError = error;
    }

    expect(validationError).toBeInstanceOf(Error);
    expect((validationError as Error).message).not.toContain(
      'synthetic-canary-user',
    );
    expect((validationError as Error).message).not.toContain(
      'synthetic-canary-password',
    );
  });
});
