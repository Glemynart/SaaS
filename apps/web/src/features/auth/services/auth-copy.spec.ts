import { AuthRequestError } from '@/lib/auth-client';
import {
  authErrors,
  mapForgotError,
  mapLoginError,
  mapRegisterError,
  mapResetError,
  mapResetValidationError,
  shouldClearLoginPassword,
} from './auth-copy';

describe('authentication rate-limit copy', () => {
  it('distinguishes HTTP 429 from invalid login credentials and preserves the password', () => {
    const error = new AuthRequestError('Too Many Requests', 429, 61);

    expect(mapLoginError(error)).toBe(
      'Demasiados intentos. Espera 2 minutos antes de volver a intentarlo.',
    );
    expect(shouldClearLoginPassword(error)).toBe(false);
    expect(mapLoginError(new AuthRequestError('Unauthorized', 401))).toBe(
      authErrors.invalidCredentials,
    );
    expect(shouldClearLoginPassword(new AuthRequestError('Unauthorized', 401))).toBe(true);
  });

  it('shows the Retry-After wait for registration, recovery, and reset flows', () => {
    const register = mapRegisterError(new AuthRequestError('Too Many Requests', 429, 60));
    expect(register).toEqual({
      message: 'Demasiados intentos. Espera 1 minuto antes de volver a intentarlo.',
      nitTaken: false,
    });
    expect(mapForgotError(new AuthRequestError('Too Many Requests', 429, 3600))).toBe(
      'Demasiados intentos. Espera 1 hora antes de volver a intentarlo.',
    );
    expect(mapResetError(new AuthRequestError('Too Many Requests', 429, 30))).toEqual({
      message: 'Demasiados intentos. Espera 30 segundos antes de volver a intentarlo.',
      invalidToken: false,
    });
    expect(mapResetValidationError(new AuthRequestError('Too Many Requests', 429, 30))).toBe(
      'Demasiados intentos. Espera 30 segundos antes de volver a intentarlo.',
    );
    expect(mapResetValidationError(new TypeError('Failed to fetch'))).toBe(
      'No pudimos comprobar este enlace ahora. Inténtalo de nuevo en unos minutos.',
    );
  });
});
