import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';
import { GET, POST } from './route';

jest.mock('@/lib/server-api', () => ({
  backendFetch: jest.fn(),
  getAuthenticatedUser: jest.fn(),
  jsonError: jest.fn(() => NextResponse.json({ message: 'Error inesperado' }, { status: 502 })),
}));

const authenticate = jest.mocked(getAuthenticatedUser);
const callBackend = jest.mocked(backendFetch);
const requestError = jest.mocked(jsonError);

function getRequest(id: string) {
  return new NextRequest(
    `http://localhost/api/electronic-invoicing/invoices/${id}/payment-declaration/pre-issue`,
  );
}

function postRequest(id: string, body = '{"paymentForm":"CONTADO"}') {
  return new NextRequest(
    `http://localhost/api/electronic-invoicing/invoices/${id}/payment-declaration/pre-issue`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body },
  );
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

describe('pre-issue fiscal payment declaration BFF', () => {
  beforeEach(() => jest.clearAllMocks());

  it('requires authentication for reads and writes', async () => {
    authenticate.mockResolvedValue(null);
    const read = await GET(getRequest('invoice-a'), context('invoice-a'));
    const write = await POST(postRequest('invoice-a'), context('invoice-a'));
    expect(read.status).toBe(401);
    expect(write.status).toBe(401);
    expect(read.headers.get('Cache-Control')).toBe('private, no-store');
    expect(write.headers.get('Cache-Control')).toBe('private, no-store');
    expect(callBackend).not.toHaveBeenCalled();
  });

  it('forwards a private GET to the tenant-authorized API and copies refreshed cookies', async () => {
    authenticateAsAdmin();
    callBackend.mockResolvedValue({ declaration: null });

    const result = await GET(getRequest('invoice-a'), context('invoice-a'));

    expect(result.status).toBe(200);
    expect(result.headers.get('Cache-Control')).toBe('private, no-store');
    expect(result.cookies.get('synthetic-refresh')?.value).toBe('synthetic-cookie');
    expect(await result.json()).toBeNull();
    expect(callBackend).toHaveBeenCalledWith(
      '/electronic-invoicing/invoices/invoice-a/payment-declaration/pre-issue',
      { method: 'GET', cache: 'no-store' },
      'synthetic-token',
    );
  });

  it('forwards writes only to the dedicated pre-issue endpoint', async () => {
    authenticateAsAdmin();
    const body = '{"paymentForm":"CONTADO","expectedRevision":0}';
    callBackend.mockResolvedValue({ id: 'declaration-a' });

    const result = await POST(postRequest('invoice-a', body), context('invoice-a'));

    expect(result.status).toBe(200);
    expect(result.headers.get('Cache-Control')).toBe('private, no-store');
    expect(callBackend).toHaveBeenCalledWith(
      '/electronic-invoicing/invoices/invoice-a/payment-declaration/pre-issue',
      { method: 'POST', body, headers: { 'Content-Type': 'application/json' } },
      'synthetic-token',
    );
  });

  it('rejects invalid invoice identifiers before forwarding either method', async () => {
    authenticateAsAdmin();
    const read = await GET(getRequest('bad/id'), context('bad/id'));
    const write = await POST(postRequest('bad/id'), context('bad/id'));
    expect(read.status).toBe(400);
    expect(write.status).toBe(400);
    expect(callBackend).not.toHaveBeenCalled();
  });

  it('maps backend failures privately and retains refreshed cookies', async () => {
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
