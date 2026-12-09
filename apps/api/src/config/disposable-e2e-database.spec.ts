import {
  assertDisposableE2eDatabaseUrl,
  assertDisposableE2eFixtureDatabaseUrl,
} from './disposable-e2e-database';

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

describe('assertDisposableE2eFixtureDatabaseUrl', () => {
  const fixtureUrl =
    'postgresql://staging_e2e_fixture:synthetic-password@postgres:5432/dusema_release_control_disposable?schema=public';

  it('accepts only the dedicated staging fixture identity and database', () => {
    expect(() =>
      assertDisposableE2eFixtureDatabaseUrl(fixtureUrl, 'staging'),
    ).not.toThrow();
  });

  it.each([
    undefined,
    'not-a-url',
    'postgresql://staging_runtime:synthetic-password@postgres:5432/dusema_release_control_disposable',
    'postgresql://staging_e2e_fixture:synthetic-password@external.example:5432/dusema_release_control_disposable',
    'postgresql://staging_e2e_fixture:synthetic-password@postgres:5433/dusema_release_control_disposable',
    'postgresql://staging_e2e_fixture:synthetic-password@postgres:5432/production',
    'postgresql://staging_e2e_fixture:synthetic-password@postgres:5432/dusema_release_control_disposable?host=external.example',
    'postgresql://staging_e2e_fixture:synthetic-password@postgres:5432/dusema_release_control_disposable?hostaddr=192.0.2.1',
    'postgresql://staging_e2e_fixture:synthetic-password@postgres:5432/dusema_release_control_disposable?service=external',
    'postgresql://staging_e2e_fixture:synthetic-password@postgres:5432/dusema_release_control_disposable#other',
    'postgresql://staging_e2e_fixture:synthetic-password@127.0.0.1:5432/dusema_release_control_disposable',
    'postgresql://staging_e2e_fixture:synthetic-password@postgres:5432/dusema_release_control_disposable?schema=public\n',
  ])(
    'rejects an unsafe or missing fixture destination without disclosing it',
    (value) => {
      try {
        assertDisposableE2eFixtureDatabaseUrl(value, 'staging');
        throw new Error('Expected the unsafe destination to be rejected.');
      } catch (error) {
        expect((error as Error).message).toBe(
          value
            ? 'H2_FIXTURE_DATABASE_URL must identify the dedicated disposable fixture role.'
            : 'H2_FIXTURE_DATABASE_URL is required for disposable E2E fixtures.',
        );
        expect((error as Error).message).not.toContain('synthetic-password');
      }
    },
  );

  it('requires the dedicated role even for a loopback disposable database', () => {
    expect(() =>
      assertDisposableE2eFixtureDatabaseUrl(
        'postgresql://staging_e2e_fixture:synthetic-password@127.0.0.1:5432/saas_test',
        'test',
      ),
    ).not.toThrow();
    expect(() =>
      assertDisposableE2eFixtureDatabaseUrl(
        'postgresql://staging_runtime:synthetic-password@127.0.0.1:5432/saas_test',
        'test',
      ),
    ).toThrow(
      'H2_FIXTURE_DATABASE_URL must identify the dedicated disposable fixture role.',
    );
  });

  it('accepts the fixed GitHub Actions disposable database name only in test mode', () => {
    expect(() =>
      assertDisposableE2eFixtureDatabaseUrl(
        'postgresql://staging_e2e_fixture:synthetic-password@127.0.0.1:5432/saas_e2e',
        'test',
      ),
    ).not.toThrow();
    expect(() =>
      assertDisposableE2eFixtureDatabaseUrl(
        'postgresql://staging_e2e_fixture:synthetic-password@127.0.0.1:5432/saas_e2e',
        'production',
      ),
    ).toThrow(
      'H2_FIXTURE_DATABASE_URL must identify the dedicated disposable fixture role.',
    );
  });

  it('rejects loopback fixture URLs when the application environment is production', () => {
    expect(() =>
      assertDisposableE2eFixtureDatabaseUrl(
        'postgresql://staging_e2e_fixture:synthetic-password@127.0.0.1:5432/saas_test',
        'production',
      ),
    ).toThrow(
      'H2_FIXTURE_DATABASE_URL must identify the dedicated disposable fixture role.',
    );
  });
});
