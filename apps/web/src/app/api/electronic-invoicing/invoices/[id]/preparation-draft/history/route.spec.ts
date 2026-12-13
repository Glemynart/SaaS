import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser } from '@/lib/server-api';
import { GET } from './route';

jest.mock('@/lib/server-api', () => ({
  backendFetch: jest.fn(),
  getAuthenticatedUser: jest.fn(),
  jsonError: jest.fn((error: unknown) =>
    NextResponse.json({ message: String(error) }, { status: 502 }),
  ),
}));

const authenticate = jest.mocked(getAuthenticatedUser);
const callBackend = jest.mocked(backendFetch);

describe('preparation draft history BFF', () => {
  beforeEach(() => jest.clearAllMocks());

  it('requires authentication and forwards only the selected invoice/environment', async () => {
    authenticate.mockResolvedValue(null);
    const denied = await GET(
      new NextRequest(
        'http://localhost/api/electronic-invoicing/invoices/invoice-a/preparation-draft/history?environment=HABILITACION',
      ),
      { params: Promise.resolve({ id: 'invoice-a' }) },
    );
    expect(denied.status).toBe(401);
    expect(callBackend).not.toHaveBeenCalled();

    authenticate.mockResolvedValue({
      user: { userId: 'user-a', tenantId: 'tenant-a', rol: 'ADMIN', email: 'a@example.test' },
      response: NextResponse.next(),
      token: 'synthetic-token',
    } as never);
    const history = { contractVersion: 'electronic-invoice-preparation-draft-history/v1' };
    callBackend.mockResolvedValue(history);
    const response = await GET(
      new NextRequest(
        'http://localhost/api/electronic-invoicing/invoices/invoice-a/preparation-draft/history?environment=PRODUCCION',
      ),
      { params: Promise.resolve({ id: 'invoice-a' }) },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    expect(await response.json()).toEqual(history);
    expect(callBackend).toHaveBeenCalledWith(
      '/electronic-invoicing/invoices/invoice-a/preparation-draft/history?environment=PRODUCCION',
      { method: 'GET' },
      'synthetic-token',
    );
  });
});
