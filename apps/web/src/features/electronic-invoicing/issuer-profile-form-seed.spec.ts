import {
  createIssuerProfileFormSeed,
  shouldApplyIssuerProfileFormSeed,
} from './issuer-profile-form-seed';

describe('createIssuerProfileFormSeed', () => {
  const identity = { tenantId: 'tenant-a', userId: 'admin-a' };
  const profile = {
    id: 'profile-a',
    responsabilidadesTributarias: ['O-13'],
    responsabilidadesTributariasReferencias: [],
    zonaHorariaFiscal: null,
  };

  it('does not provide a reset seed while the identity or configuration is temporarily unavailable', () => {
    expect(
      createIssuerProfileFormSeed({
        configurationReady: false,
        identity: undefined,
        environment: 'PRODUCCION',
        profile: undefined,
      }),
    ).toBeNull();
  });

  it('keeps the same snapshot key when a refetch restores the same issuer profile', () => {
    const loaded = createIssuerProfileFormSeed({
      configurationReady: true,
      identity,
      environment: 'PRODUCCION',
      profile,
    });
    const temporarilyUnavailable = createIssuerProfileFormSeed({
      configurationReady: false,
      identity: undefined,
      environment: 'PRODUCCION',
      profile: undefined,
    });
    const restored = createIssuerProfileFormSeed({
      configurationReady: true,
      identity,
      environment: 'PRODUCCION',
      profile,
    });

    expect(loaded).not.toBeNull();
    expect(temporarilyUnavailable).toBeNull();
    expect(restored?.key).toBe(loaded?.key);
    expect(shouldApplyIssuerProfileFormSeed(loaded?.key ?? null, null)).toBe(false);
    expect(shouldApplyIssuerProfileFormSeed(loaded?.key ?? null, restored?.key ?? null)).toBe(
      false,
    );
    expect(restored).toMatchObject({
      responsabilidadesTributarias: 'O-13',
      zonaHorariaFiscal: '',
    });
  });

  it('changes the snapshot key when the selected environment or profile values change', () => {
    const loaded = createIssuerProfileFormSeed({
      configurationReady: true,
      identity,
      environment: 'PRODUCCION',
      profile,
    });
    const changed = createIssuerProfileFormSeed({
      configurationReady: true,
      identity,
      environment: 'PRODUCCION',
      profile: { ...profile, zonaHorariaFiscal: 'America/Bogota' },
    });

    expect(changed?.key).not.toBe(loaded?.key);
    expect(shouldApplyIssuerProfileFormSeed(loaded?.key ?? null, changed?.key ?? null)).toBe(true);
  });

  it('preserves explicit candidate choices without changing the literal declaration', () => {
    const seed = createIssuerProfileFormSeed({
      configurationReady: true,
      identity,
      environment: 'PRODUCCION',
      profile: {
        ...profile,
        responsabilidadesTributariasReferencias: [
          { declarationValue: 'O-13', candidate: { code: 'O-13' } },
        ],
      },
    });

    expect(seed).toMatchObject({
      responsabilidadesTributarias: 'O-13',
      responsabilidadesTributariasReferencias: [{ declarationValue: 'O-13', dianCode: 'O-13' }],
    });
  });

  it.each([
    ['tenant', { tenantId: 'tenant-b', userId: 'admin-a' }],
    ['user', { tenantId: 'tenant-a', userId: 'admin-b' }],
  ])(
    'creates an applicable empty form seed when the authenticated %s changes',
    (_identityPart, nextIdentityValue) => {
      const previousIdentity = createIssuerProfileFormSeed({
        configurationReady: true,
        identity,
        environment: 'PRODUCCION',
        profile,
      });
      const nextIdentity = createIssuerProfileFormSeed({
        configurationReady: true,
        identity: nextIdentityValue,
        environment: 'PRODUCCION',
        profile: undefined,
      });

      expect(nextIdentity?.key).not.toBe(previousIdentity?.key);
      expect(nextIdentity).toMatchObject({
        responsabilidadesTributarias: '',
        zonaHorariaFiscal: '',
      });
      expect(
        shouldApplyIssuerProfileFormSeed(previousIdentity?.key ?? null, nextIdentity?.key ?? null),
      ).toBe(true);
    },
  );
});
