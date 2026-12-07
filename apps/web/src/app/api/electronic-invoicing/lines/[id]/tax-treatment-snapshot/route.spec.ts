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
const lineId = '00000000-0000-4000-8000-000000000001';

describe('fiscal tax treatment snapshot BFF', () => {
  beforeEach(() => jest.clearAllMocks());

  it('preserves refreshed auth cookies when snapshot JSON is invalid', async () => {
    const authResponse = NextResponse.json({});
    authResponse.cookies.set('session', 'synthetic-session', { httpOnly: true });
    authenticate.mockResolvedValue({
      user: { userId: 'user-a', tenantId: 'tenant-a', rol: 'ADMIN' },
      token: 'synthetic-token',
      response: authResponse,
    } as never);

    const response = await POST(
      new NextRequest(
        `http://localhost/api/electronic-invoicing/lines/${lineId}/tax-treatment-snapshot`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{invalid',
        },
      ),
      { params: Promise.resolve({ id: lineId }) },
    );

    expect(response.status).toBe(400);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.cookies.get('session')?.value).toBe('synthetic-session');
    expect(response.cookies.get('session')?.httpOnly).toBe(true);
    expect(callBackend).not.toHaveBeenCalled();
  });
});
