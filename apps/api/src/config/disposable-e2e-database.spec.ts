import { assertDisposableE2eDatabaseUrl } from './disposable-e2e-database';

describe('assertDisposableE2eDatabaseUrl', () => {
  const stagingUrl =
    'postgresql://staging_runtime:synthetic-password@postgres:5432/dusema_release_control_disposable';

  it('accepts only the dedicated authenticated staging runtime database', () => {
    expect(() =>
      assertDisposableE2eDatabaseUrl(stagingUrl, 'staging'),
    ).not.toThrow();
  });

  it.each([
    'postgresql://staging_runtime:synthetic-password@external.example/dusema_release_control_disposable',
    'postgresql://other_role:synthetic-password@postgres/dusema_release_control_disposable',
    'postgresql://staging_runtime:synthetic-password@postgres/production',
    'postgresql://staging_runtime:synthetic-password@postgres/dusema_release_control_disposable?host=external.example',
    'postgresql://staging_runtime:synthetic-password@postgres/dusema_release_control_disposable?hostaddr=192.0.2.1',
    'postgresql://staging_runtime:synthetic-password@postgres/dusema_release_control_disposable?service=external',
    'postgresql://staging_runtime:synthetic-password@postgres/dusema_release_control_disposable#other',
  ])('rejects an unsafe staging destination without disclosing it', (value) => {
    try {
      assertDisposableE2eDatabaseUrl(value, 'staging');
      throw new Error('Expected the unsafe destination to be rejected.');
    } catch (error) {
      expect((error as Error).message).toBe(
        'DATABASE_URL must identify the disposable staging runtime database.',
      );
      expect((error as Error).message).not.toContain('synthetic-password');
    }
  });

  it('retains the loopback-only guard outside staging', () => {
    expect(() =>
      assertDisposableE2eDatabaseUrl(
        'postgresql://runtime:synthetic-password@127.0.0.1:5432/saas_test',
        'test',
      ),
    ).not.toThrow();
    expect(() =>
      assertDisposableE2eDatabaseUrl(stagingUrl, 'development'),
    ).toThrow(
      'DATABASE_URL must target a loopback PostgreSQL database named for tests, CI, or disposable use.',
    );
  });
});
