import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser } from '@/lib/server-api';
import { GET } from './route';

jest.mock('@/lib/server-api', () => ({
  backendFetch: jest.fn(),
  getAuthenticatedUser: jest.fn(),
  jsonError: jest.fn(() => NextResponse.json({ message: 'Error de prueba' }, { status: 502 })),
}));

const authenticate = jest.mocked(getAuthenticatedUser);
const callBackend = jest.mocked(backendFetch);

describe('fiscal unit catalog BFF', () => {
  beforeEach(() => jest.clearAllMocks());

  it('requires an authenticated session and does not call the API when absent', async () => {
    authenticate.mockResolvedValue(null);

    const response = await GET(
      new NextRequest(
        'http://localhost/api/electronic-invoicing/catalogs/unit-of-measure?search=Hora',
      ),
    );

    expect(response.status).toBe(401);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(callBackend).not.toHaveBeenCalled();
  });

  it('forwards only the encoded search term with the authenticated token and preserves refreshed cookies', async () => {
    const authResponse = NextResponse.json({});
    authResponse.cookies.set('session', 'synthetic-session', { httpOnly: true });
    authenticate.mockResolvedValue({
      user: { userId: 'user-a', tenantId: 'tenant-a', rol: 'ADMIN' },
      token: 'synthetic-token',
      response: authResponse,
    } as never);
    callBackend.mockResolvedValue({ candidates: [], ambiguousCodes: [], truncated: false });

    const response = await GET(
      new NextRequest(
        'http://localhost/api/electronic-invoicing/catalogs/unit-of-measure?search=hora%20y%20unidad',
      ),
    );

    expect(callBackend).toHaveBeenCalledWith(
      '/electronic-invoicing/catalogs/unit-of-measure?search=hora+y+unidad',
      { method: 'GET' },
      'synthetic-token',
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.cookies.get('session')?.value).toBe('synthetic-session');
  });
});
