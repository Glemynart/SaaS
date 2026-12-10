import { BackendError, backendFetch, jsonError, loginJsonError } from './server-api';

describe('server API rate-limit propagation', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('normalizes the throttler bucket delay for the browser without exposing its bucket', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ message: 'ThrottlerException: Too Many Requests' }), {
        status: 429,
        headers: { 'Retry-After-register': '61000' },
      }),
    );

    let caught: unknown;
    try {
      await backendFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ tenantNit: '900000001' }),
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(BackendError);
    expect(caught).toMatchObject({ status: 429, retryAfterSeconds: 61 });

    const response = jsonError(caught);
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('61');
    expect(response.headers.get('Retry-After-register')).toBeNull();
    await expect(response.json()).resolves.toEqual({
      message: 'Demasiadas solicitudes. Espera el tiempo indicado antes de volver a intentarlo.',
    });
  });

  it('keeps login throttling as 429 instead of mapping it to invalid credentials', async () => {
    const response = loginJsonError(
      new BackendError('ThrottlerException: Too Many Requests', 429, 60),
    );

    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('60');
    await expect(response.json()).resolves.toEqual({
      message: 'Demasiadas solicitudes. Espera el tiempo indicado antes de volver a intentarlo.',
    });
  });
});
