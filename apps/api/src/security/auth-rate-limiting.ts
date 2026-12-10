import { applyDecorators, UseGuards } from '@nestjs/common';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';

export const AUTH_RATE_LIMIT_BUCKETS = {
  login: { limit: 5, testLimit: 50, ttl: 60_000 },
  register: { limit: 3, testLimit: 50, ttl: 60_000 },
  refresh: { limit: 10, testLimit: 50, ttl: 60_000 },
  forgotPassword: { limit: 3, testLimit: 50, ttl: 3_600_000 },
  resetPassword: { limit: 5, testLimit: 50, ttl: 900_000 },
  validateResetToken: { limit: 5, testLimit: 50, ttl: 900_000 },
} as const;

export type AuthRateLimitBucket = keyof typeof AUTH_RATE_LIMIT_BUCKETS;
export type AuthRateLimitProfile = 'production' | 'test';

export function authThrottlerOptions(
  profile: AuthRateLimitProfile = process.env.NODE_ENV === 'test'
    ? 'test'
    : 'production',
) {
  return Object.entries(AUTH_RATE_LIMIT_BUCKETS).map(([name, policy]) => ({
    name,
    ttl: policy.ttl,
    limit: profile === 'test' ? policy.testLimit : policy.limit,
  }));
}

/**
 * Apply exactly one named Auth throttler to a route. ThrottlerGuard evaluates
 * every configured bucket unless the others are explicitly skipped. Keeping
 * this in one decorator prevents endpoint policies from drifting apart.
 */
export function AuthRateLimited(bucket: AuthRateLimitBucket) {
  const skip = Object.fromEntries(
    Object.keys(AUTH_RATE_LIMIT_BUCKETS).map((name) => [name, name !== bucket]),
  ) as Record<AuthRateLimitBucket, boolean>;

  return applyDecorators(UseGuards(ThrottlerGuard), SkipThrottle(skip));
}
