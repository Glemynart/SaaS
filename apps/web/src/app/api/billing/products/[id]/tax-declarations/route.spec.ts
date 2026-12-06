import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser } from '@/lib/server-api';
import { GET, POST } from './route';

jest.mock('@/lib/server-api', () => ({
  backendFetch: jest.fn(),
  getAuthenticatedUser: jest.fn(),
  jsonError: jest.fn(() => NextResponse.json({ message: 'Error de prueba' }, { status: 502 })),
}));

const authenticate = jest.mocked(getAuthenticatedUser);
const callBackend = jest.mocked(backendFetch);
const productId = '00000000-0000-4000-8000-000000000001';

function adminContext() {
  const response = NextResponse.json({});
  response.cookies.set('session', 'synthetic-session', { httpOnly: true });
  authenticate.mockResolvedValue({
    user: { userId: 'admin-a', tenantId: 'tenant-a', rol: 'ADMIN' },
    token: 'synthetic-token',
    response,
  } as never);
  return response;
}

describe('product tax declaration BFF', () => {
  beforeEach(() => jest.clearAllMocks());

  it('requires an authenticated session and keeps the response private', async () => {
    authenticate.mockResolvedValue(null);
    const response = await GET(
      new NextRequest(`http://localhost/api/billing/products/${productId}/tax-declarations`),
      { params: Promise.resolve({ id: productId }) },
    );

    expect(response.status).toBe(401);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(callBackend).not.toHaveBeenCalled();
  });

  it('lists only through the tenant-authenticated API and copies refreshed cookies', async () => {
    adminContext();
    const payload = [{ id: 'proposal-a', status: 'PENDING_REVIEW' }];
    callBackend.mockResolvedValue(payload);
    const response = await GET(
      new NextRequest(`http://localhost/api/billing/products/${productId}/tax-declarations`),
      { params: Promise.resolve({ id: productId }) },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.cookies.get('session')?.value).toBe('synthetic-session');
    expect(await response.json()).toEqual(payload);
    expect(callBackend).toHaveBeenCalledWith(
      `/billing/products/${productId}/tax-declarations`,
      { method: 'GET' },
      'synthetic-token',
    );
  });

  it('forwards a proposal without changing its declared source fields', async () => {
    adminContext();
    const body = JSON.stringify({
      idempotencyKey: 'b8c1a299-52bf-4460-a836-c208bc134aa1',
      components: [
        {
          componentKind: 'TAX_REFERENCE',
          referenceSystem: 'DIAN',
          referenceCode: '01',
          referenceLabelSnapshot: 'IVA',
          sourceLabel: 'DIAN FEV 1.9',
          declaredRate: 0,
        },
      ],
    });
    callBackend.mockResolvedValue({ id: 'proposal-a', status: 'PENDING_REVIEW' });
    const response = await POST(
      new NextRequest(`http://localhost/api/billing/products/${productId}/tax-declarations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      }),
      { params: Promise.resolve({ id: productId }) },
    );

    expect(response.status).toBe(200);
    expect(callBackend).toHaveBeenCalledWith(
      `/billing/products/${productId}/tax-declarations`,
      { method: 'POST', body, headers: { 'Content-Type': 'application/json' } },
      'synthetic-token',
    );
  });

  it('preserves refreshed auth cookies when the submitted JSON is invalid', async () => {
    const authResponse = adminContext();
    const response = await POST(
      new NextRequest(`http://localhost/api/billing/products/${productId}/tax-declarations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid',
      }),
      { params: Promise.resolve({ id: productId }) },
    );

    expect(response.status).toBe(400);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(authResponse.cookies.get('session')?.value).toBe('synthetic-session');
    expect(response.cookies.get('session')?.value).toBe('synthetic-session');
    expect(response.cookies.get('session')?.httpOnly).toBe(true);
    expect(callBackend).not.toHaveBeenCalled();
  });

  it('rejects malformed product identifiers before forwarding', async () => {
    adminContext();
    const response = await GET(
      new NextRequest('http://localhost/api/billing/products/not-a-uuid/tax-declarations'),
      { params: Promise.resolve({ id: 'not-a-uuid' }) },
    );

    expect(response.status).toBe(400);
    expect(callBackend).not.toHaveBeenCalled();
  });
});
