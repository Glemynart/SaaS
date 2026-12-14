import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';
import { POST } from './route';

jest.mock('@/lib/server-api', () => ({
  backendFetch: jest.fn(),
  getAuthenticatedUser: jest.fn(),
  jsonError: jest.fn((error: unknown, sessionResponse?: NextResponse) => {
    const response = NextResponse.json({ message: 'Error inesperado' }, { status: 502 });
    sessionResponse?.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  }),
}));

const authenticate = jest.mocked(getAuthenticatedUser);
const callBackend = jest.mocked(backendFetch);
const requestError = jest.mocked(jsonError);

function makeRequest(url = 'http://localhost/api/accounting/provisioning') {
  return new NextRequest(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tenantId: 'attacker-selected-tenant' }),
  });
}

function authenticateAs(rol: 'ADMIN' | 'OPERADOR' = 'ADMIN') {
  const authResponse = NextResponse.json({ refreshed: true });
  authResponse.cookies.set('synthetic-session-refresh', 'synthetic-cookie', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
  const auth = {
    user: {
      userId: 'user-1',
      tenantId: 'tenant-from-session',
      rol,
      email: 'admin@example.test',
    },
    response: authResponse,
    token: 'synthetic-access-token',
  } as never;
  authenticate.mockResolvedValue(auth);
}

describe('accounting provisioning BFF', () => {
  beforeEach(() => jest.clearAllMocks());

  it('requires an authenticated session', async () => {
    authenticate.mockResolvedValue(null);

    const response = await POST(makeRequest());

    expect(response.status).toBe(401);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(callBackend).not.toHaveBeenCalled();
  });

  it('requires ADMIN before calling the API', async () => {
    authenticateAs('OPERADOR');

    const response = await POST(makeRequest());

    expect(response.status).toBe(403);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(callBackend).not.toHaveBeenCalled();
  });

  it('provisions only the authenticated tenant and forwards refreshed cookies', async () => {
    authenticateAs();
    const result = { status: 'provisioned', cuentas: 42, mapeos: 12 };
    callBackend.mockResolvedValue(result);

    const response = await POST(
      makeRequest('http://localhost/api/accounting/provisioning?tenantId=other-tenant'),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual(result);
    expect(response.cookies.get('synthetic-session-refresh')?.value).toBe('synthetic-cookie');
    expect(callBackend).toHaveBeenCalledWith(
      '/accounting/provisioning/tenant-from-session',
      { method: 'POST' },
      'synthetic-access-token',
    );
    expect(JSON.stringify(callBackend.mock.calls[0])).not.toContain('attacker-selected-tenant');
  });

  it('maps API errors and preserves refreshed cookies', async () => {
    authenticateAs();
    const failure = new Error('synthetic backend failure');
    callBackend.mockRejectedValue(failure);

    const response = await POST(makeRequest());

    expect(response.status).toBe(502);
    expect(requestError).toHaveBeenCalledWith(failure);
    expect(response.cookies.get('synthetic-session-refresh')?.value).toBe('synthetic-cookie');
  });
});
