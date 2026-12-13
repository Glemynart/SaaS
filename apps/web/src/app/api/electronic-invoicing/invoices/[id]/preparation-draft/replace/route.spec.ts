import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser } from '@/lib/server-api';
import { POST } from './route';

jest.mock('@/lib/server-api', () => ({
  backendFetch: jest.fn(),
  getAuthenticatedUser: jest.fn(),
  jsonError: jest.fn((error: unknown) =>
    NextResponse.json({ message: String(error) }, { status: 502 }),
  ),
}));

const authenticate = jest.mocked(getAuthenticatedUser);
const callBackend = jest.mocked(backendFetch);

describe('preparation draft replacement BFF', () => {
  beforeEach(() => jest.clearAllMocks());

  it('forwards the explicit compare-and-swap body through authenticated non-cacheable BFF', async () => {
    const authResponse = NextResponse.next();
    authenticate.mockResolvedValue({
      user: { userId: 'user-a', tenantId: 'tenant-a', rol: 'ADMIN', email: 'a@example.test' },
      response: authResponse,
      token: 'synthetic-token',
    } as never);
    const body = {
      expectedCurrentDraftId: 'draft-old',
      reason: 'Actualizar contexto comercial capturado',
      idempotencyKey: '02b0ba45-ea99-42ad-a4df-8b3e25ea3702',
    };
    const receipt = { contractVersion: 'electronic-invoice-preparation-draft-replacement/v1' };
    callBackend.mockResolvedValue(receipt);

    const response = await POST(
      new NextRequest(
        'http://localhost/api/electronic-invoicing/invoices/invoice-a/preparation-draft/replace?environment=HABILITACION',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      ),
      { params: Promise.resolve({ id: 'invoice-a' }) },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    expect(await response.json()).toEqual(receipt);
    expect(callBackend).toHaveBeenCalledWith(
      '/electronic-invoicing/invoices/invoice-a/preparation-draft/replace?environment=HABILITACION',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      'synthetic-token',
    );
  });
});
