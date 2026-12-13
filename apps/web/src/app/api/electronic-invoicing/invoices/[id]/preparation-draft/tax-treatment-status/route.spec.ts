import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser } from '@/lib/server-api';
import { GET } from './route';

jest.mock('@/lib/server-api', () => ({
  backendFetch: jest.fn(),
  getAuthenticatedUser: jest.fn(),
  jsonError: jest.fn(() => NextResponse.json({ message: 'Error' }, { status: 502 })),
}));

const authenticate = jest.mocked(getAuthenticatedUser);
const callBackend = jest.mocked(backendFetch);

describe('draft tax-treatment status BFF', () => {
  beforeEach(() => jest.clearAllMocks());

  it('forwards the authenticated tenant session and explicit environment privately', async () => {
    const session = NextResponse.json({ refreshed: true });
    session.cookies.set('synthetic-session', 'cookie', { httpOnly: true, path: '/' });
    authenticate.mockResolvedValue({
      user: { userId: 'user-a', tenantId: 'tenant-a', rol: 'OPERADOR', email: 'a@test' },
      response: session,
      token: 'synthetic-token',
    } as never);
    const status = { draftStatus: 'NOT_AVAILABLE', lines: [] };
    callBackend.mockResolvedValue(status);

    const response = await GET(
      new NextRequest(
        'http://localhost/api/electronic-invoicing/invoices/invoice-a/preparation-draft/tax-treatment-status?environment=PRODUCCION',
      ),
      { params: Promise.resolve({ id: 'invoice-a' }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.cookies.get('synthetic-session')?.value).toBe('cookie');
    expect(await response.json()).toEqual(status);
    expect(callBackend).toHaveBeenCalledWith(
      '/electronic-invoicing/invoices/invoice-a/preparation-draft/tax-treatment-status?environment=PRODUCCION',
      { method: 'GET' },
      'synthetic-token',
    );
  });

  it('rejects unsupported environments before calling the API', async () => {
    authenticate.mockResolvedValue({
      user: { userId: 'user-a', tenantId: 'tenant-a', rol: 'ADMIN', email: 'a@test' },
      response: NextResponse.json({}),
      token: 'synthetic-token',
    } as never);

    const response = await GET(
      new NextRequest(
        'http://localhost/api/electronic-invoicing/invoices/invoice-a/preparation-draft/tax-treatment-status?environment=UNKNOWN',
      ),
      { params: Promise.resolve({ id: 'invoice-a' }) },
    );

    expect(response.status).toBe(400);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(callBackend).not.toHaveBeenCalled();
  });
});
