import { AuthRequestError } from '@/lib/auth-client';
import { authRateLimitCooldownSeconds } from './use-auth-rate-limit-cooldown';

describe('auth rate-limit cooldown', () => {
  it('disables another attempt until the server-provided Retry-After expires', () => {
    expect(
      authRateLimitCooldownSeconds(new AuthRequestError('Too Many Requests', 429, 61), true),
    ).toBe(61);
    expect(
      authRateLimitCooldownSeconds(new AuthRequestError('Too Many Requests', 429, 61), false),
    ).toBe(0);
    expect(authRateLimitCooldownSeconds(new AuthRequestError('Unauthorized', 401, 61), true)).toBe(
      0,
    );
  });
});
