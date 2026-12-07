import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';
import { POST } from './route';

jest.mock('@/lib/server-api', () => ({
  backendFetch: jest.fn(),
  getAuthenticatedUser: jest.fn(),
  jsonError: jest.fn(() => NextResponse.json({ message: 'Error inesperado' }, { status: 502 })),
}));

const authenticate = jest.mocked(getAuthenticatedUser);
const callBackend = jest.mocked(backendFetch);
const requestError = jest.mocked(jsonError);

function request(id: string, body = '{"paymentForm":"CONTADO"}') {
  return new NextRequest(
    `http://localhost/api/electronic-invoicing/invoices/${id}/payment-declaration`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    },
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

describe('fiscal payment declaration BFF', () => {
  beforeEach(() => jest.clearAllMocks());

  it('requires a session and returns a private response', async () => {
    authenticate.mockResolvedValue(null);
    const result = await POST(request('invoice-a'), context('invoice-a'));
    expect(result.status).toBe(401);
    expect(result.headers.get('Cache-Control')).toBe('private, no-store');
    expect(callBackend).not.toHaveBeenCalled();
  });

  it('forwards the declaration only to the invoice API, copies refreshed cookies, and stays private', async () => {
    authenticateAsAdmin();
    const payload = { id: 'declaration-1', billingInvoiceId: 'invoice-a', revision: 1 };
    callBackend.mockResolvedValue(payload);
    const body = '{"paymentForm":"CONTADO","expectedRevision":0,"attestsTermsAtSale":true}';

    const result = await POST(request('invoice-a', body), context('invoice-a'));

    expect(result.status).toBe(200);
    expect(result.headers.get('Cache-Control')).toBe('private, no-store');
    expect(result.cookies.get('synthetic-refresh')?.value).toBe('synthetic-cookie');
    expect(await result.json()).toEqual(payload);
    expect(callBackend).toHaveBeenCalledWith(
      '/electronic-invoicing/invoices/invoice-a/payment-declaration',
      { method: 'POST', body, headers: { 'Content-Type': 'application/json' } },
      'synthetic-token',
    );
  });

  it('rejects invalid invoice ids without forwarding', async () => {
    authenticateAsAdmin();
    const result = await POST(request('bad/id'), context('bad/id'));
    expect(result.status).toBe(400);
    expect(callBackend).not.toHaveBeenCalled();
  });

  it('maps backend errors privately and preserves refreshed cookies', async () => {
    authenticateAsAdmin();
    const failure = new Error('synthetic backend error');
    callBackend.mockRejectedValue(failure);
    const result = await POST(request('invoice-a'), context('invoice-a'));
    expect(result.status).toBe(502);
    expect(result.headers.get('Cache-Control')).toBe('private, no-store');
    expect(requestError).toHaveBeenCalledWith(failure);
    expect(result.cookies.get('synthetic-refresh')?.value).toBe('synthetic-cookie');
  });
});
