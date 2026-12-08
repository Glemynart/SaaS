import { getPrivateIdentityReadState } from './private-identity-read-state';

describe('getPrivateIdentityReadState', () => {
  it('keeps private reads in a loading state while identity is being verified', () => {
    expect(
      getPrivateIdentityReadState({ isLoading: true, isError: false, userId: undefined }),
    ).toBe('loading');
  });

  it('does not treat stale identity data as verified after an auth query error', () => {
    expect(
      getPrivateIdentityReadState({
        isLoading: false,
        isError: true,
        userId: 'user-a',
        tenantId: 'tenant-a',
      }),
    ).toBe('unavailable');
  });

  it('requires both user and tenant identity before private reads are ready', () => {
    expect(
      getPrivateIdentityReadState({
        isLoading: false,
        isError: false,
        userId: 'user-a',
      }),
    ).toBe('unavailable');

    expect(
      getPrivateIdentityReadState({
        isLoading: false,
        isError: false,
        userId: 'user-a',
        tenantId: 'tenant-a',
      }),
    ).toBe('ready');
  });
});
