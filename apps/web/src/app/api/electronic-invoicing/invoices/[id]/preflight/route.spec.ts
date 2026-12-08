import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';
import { GET } from './route';

jest.mock('@/lib/server-api', () => ({
  backendFetch: jest.fn(),
  getAuthenticatedUser: jest.fn(),
  jsonError: jest.fn(() => NextResponse.json({ message: 'Error inesperado' }, { status: 502 })),
}));

const authenticate = jest.mocked(getAuthenticatedUser);
const callBackend = jest.mocked(backendFetch);
const requestError = jest.mocked(jsonError);

function getRequest(id: string) {
  return new NextRequest(`http://localhost/api/electronic-invoicing/invoices/${id}/preflight`);
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

function authenticateAsAdmin() {
  const response = NextResponse.json({ refreshed: true });
  response.cookies.set('synthetic-refresh', 'synthetic-cookie', { path: '/', httpOnly: true });
  const auth = {
    user: { userId: 'admin-a', tenantId: 'tenant-a', rol: 'ADMIN' },
    response,
    token: 'synthetic-token',
  } as never;
  authenticate.mockResolvedValue(auth);
  return auth;
}

describe('billing invoice fiscal preflight BFF', () => {
  beforeEach(() => jest.clearAllMocks());

  it('requires authentication and never caches the result', async () => {
    authenticate.mockResolvedValue(null);
    const result = await GET(getRequest('invoice-a'), context('invoice-a'));
    expect(result.status).toBe(401);
    expect(result.headers.get('Cache-Control')).toBe('private, no-store');
    expect(callBackend).not.toHaveBeenCalled();
  });

  it('forwards a tenant-authorized private GET and copies refreshed cookies', async () => {
    authenticateAsAdmin();
    callBackend.mockResolvedValue({ finalIssuanceAuthorization: 'NOT_AUTHORIZED' });

    const result = await GET(getRequest('invoice-a'), context('invoice-a'));

    expect(result.status).toBe(200);
    expect(result.headers.get('Cache-Control')).toBe('private, no-store');
    expect(result.cookies.get('synthetic-refresh')?.value).toBe('synthetic-cookie');
    expect(callBackend).toHaveBeenCalledWith(
      '/electronic-invoicing/invoices/invoice-a/preflight',
      { method: 'GET', cache: 'no-store' },
      'synthetic-token',
    );
  });

  it('rejects malformed invoice identifiers before forwarding', async () => {
    authenticateAsAdmin();
    const result = await GET(getRequest('bad/id'), context('bad/id'));
    expect(result.status).toBe(400);
    expect(result.headers.get('Cache-Control')).toBe('private, no-store');
    expect(callBackend).not.toHaveBeenCalled();
  });

  it('maps API errors privately and retains refreshed cookies', async () => {
    authenticateAsAdmin();
    const failure = new Error('synthetic backend failure');
    callBackend.mockRejectedValue(failure);

    const result = await GET(getRequest('invoice-a'), context('invoice-a'));

    expect(result.status).toBe(502);
    expect(result.headers.get('Cache-Control')).toBe('private, no-store');
    expect(requestError).toHaveBeenCalledWith(failure);
    expect(result.cookies.get('synthetic-refresh')?.value).toBe('synthetic-cookie');
  });
});
