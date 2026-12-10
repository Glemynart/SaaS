import { NextRequest } from 'next/server';
import { BackendError, backendFetch } from '@/lib/server-api';
import { POST } from './route';

jest.mock('@/lib/server-api', () => {
  const actual = jest.requireActual('@/lib/server-api') as typeof import('@/lib/server-api');
  return { ...actual, backendFetch: jest.fn() };
});

describe('POST /api/auth/login throttling', () => {
  afterEach(() => jest.clearAllMocks());

  it('passes 429 and the normalized Retry-After without translating it to invalid credentials', async () => {
    jest.mocked(backendFetch).mockRejectedValue(new BackendError('Too Many Requests', 429, 61));

    const response = await POST(
      new NextRequest('http://localhost/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          tenantNit: '900000001',
          email: 'admin@example.test',
          passwordPlain: 'synthetic',
        }),
      }),
    );

    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('61');
    await expect(response.json()).resolves.toEqual({
      message: 'Demasiadas solicitudes. Espera el tiempo indicado antes de volver a intentarlo.',
    });
  });
});
