'use client';

import { useEffect, useState } from 'react';
import { isRateLimitedAuthError } from '@/lib/auth-client';

export function authRateLimitCooldownSeconds(error: unknown, active: boolean): number {
  if (!active || !isRateLimitedAuthError(error)) return 0;
  return Math.max(0, error.retryAfterSeconds ?? 0);
}

export function useAuthRateLimitCooldown(error: unknown, active: boolean): number {
  const cooldownSeconds = authRateLimitCooldownSeconds(error, active);
  const retryAfterSeconds = cooldownSeconds > 0 ? cooldownSeconds : undefined;
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  useEffect(() => {
    if (retryAfterSeconds === undefined || retryAfterSeconds <= 0) {
      setRemainingSeconds(0);
      return;
    }

    const retryAt = Date.now() + retryAfterSeconds * 1000;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setRemainingSeconds(remaining);
      if (remaining > 0) timeout = setTimeout(updateRemaining, 1000);
    };

    updateRemaining();
    return () => {
      if (timeout) clearTimeout(timeout);
    };
  }, [retryAfterSeconds]);

  return remainingSeconds;
}
