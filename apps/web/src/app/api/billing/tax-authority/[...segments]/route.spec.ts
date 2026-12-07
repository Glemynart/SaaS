import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser } from '@/lib/server-api';
import { POST } from './route';

jest.mock('@/lib/server-api', () => ({
  backendFetch: jest.fn(),
  getAuthenticatedUser: jest.fn(),
  jsonError: jest.fn(() => NextResponse.json({ message: 'Error de prueba' }, { status: 502 })),
}));

const authenticate = jest.mocked(getAuthenticatedUser);
const callBackend = jest.mocked(backendFetch);

describe('tax authority BFF', () => {
  beforeEach(() => jest.clearAllMocks());

  it('preserves refreshed auth cookies when delegation JSON is invalid', async () => {
    const authResponse = NextResponse.json({});
    authResponse.cookies.set('session', 'synthetic-session', { httpOnly: true });
    authenticate.mockResolvedValue({
      user: { userId: 'user-a', tenantId: 'tenant-a', rol: 'ADMIN' },
      token: 'synthetic-token',
      response: authResponse,
    } as never);

    const response = await POST(
      new NextRequest('http://localhost/api/billing/tax-authority/delegations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid',
      }),
      { params: Promise.resolve({ segments: ['delegations'] }) },
    );

    expect(response.status).toBe(400);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.cookies.get('session')?.value).toBe('synthetic-session');
    expect(response.cookies.get('session')?.httpOnly).toBe(true);
    expect(callBackend).not.toHaveBeenCalled();
  });
});
