import { AuthRequestError, authClient } from './auth-client';

describe('auth client HTTP errors', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('preserves status and Retry-After for authentication throttling', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ message: 'Demasiadas solicitudes.' }), {
        status: 429,
        headers: { 'Retry-After': '61' },
      }),
    );

    const error = await authClient
      .login({
        tenantNit: '900000001',
        email: 'admin@example.test',
        passwordPlain: 'synthetic',
      })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AuthRequestError);
    expect(error).toMatchObject({
      status: 429,
      retryAfterSeconds: 61,
      name: 'AuthRequestError',
    });
  });
});
