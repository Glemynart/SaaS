import { NextRequest, NextResponse } from 'next/server';
import { BackendError, backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';
import { GET, POST } from './route';

jest.mock('@/lib/server-api', () => ({
  BackendError: class MockBackendError extends Error {
    constructor(
      message: string,
      public readonly status: number,
    ) {
      super(message);
    }
  },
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

function makeRequest(url: string) {
  return new NextRequest(url);
}

function routeContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

function authenticateAsAdmin() {
  const authResponse = NextResponse.json({ refreshed: true });
  authResponse.cookies.set('synthetic-session-refresh', 'synthetic-cookie', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
  const auth = {
    user: { userId: 'admin-1', tenantId: 'tenant-1', rol: 'ADMIN', email: 'admin@example.test' },
    response: authResponse,
    token: 'synthetic-access-token',
  } as never;
  authenticate.mockResolvedValue(auth);
  return auth;
}

describe('electronic invoice preparation draft BFF', () => {
  beforeEach(() => jest.clearAllMocks());

  it('requires an authenticated session and keeps the denial private', async () => {
    authenticate.mockResolvedValue(null);

    const response = await GET(
      makeRequest(
        'http://localhost/api/electronic-invoicing/invoices/invoice-1/preparation-draft?environment=HABILITACION',
      ),
      routeContext('invoice-1'),
    );

    expect(response.status).toBe(401);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(callBackend).not.toHaveBeenCalled();
  });

  it('forwards only the invoice and explicit environment to the API, copies refreshed cookies, and is non-cacheable', async () => {
    authenticateAsAdmin();
    const draft = { context: { tenantId: 'tenant-1' }, status: 'INCOMPLETE' };
    callBackend.mockResolvedValue(draft);

    const response = await GET(
      makeRequest(
        'http://localhost/api/electronic-invoicing/invoices/invoice-1/preparation-draft?environment=PRODUCCION',
      ),
      routeContext('invoice-1'),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual(draft);
    expect(response.cookies.get('synthetic-session-refresh')?.value).toBe('synthetic-cookie');
    expect(callBackend).toHaveBeenCalledWith(
      '/electronic-invoicing/invoices/invoice-1/preparation-draft?environment=PRODUCCION',
      { method: 'GET' },
      'synthetic-access-token',
    );
    expect(JSON.stringify(callBackend.mock.calls[0])).not.toContain('tenantId');
  });

  it.each([
    ['invalid invoice id', 'invoice/other', 'environment=HABILITACION'],
    ['missing environment', 'invoice-1', ''],
    ['unsupported environment', 'invoice-1', 'environment=UNKNOWN'],
    [
      'ambiguous repeated environment',
      'invoice-1',
      'environment=HABILITACION&environment=PRODUCCION',
    ],
  ])('rejects %s without calling the API', async (_name, id, query) => {
    authenticateAsAdmin();
    const suffix = query ? `?${query}` : '';

    const response = await GET(
      makeRequest(
        `http://localhost/api/electronic-invoicing/invoices/${encodeURIComponent(id)}/preparation-draft${suffix}`,
      ),
      routeContext(id),
    );

    expect(response.status).toBe(400);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(callBackend).not.toHaveBeenCalled();
  });

  it('keeps API errors private and delegates their safe mapping to the shared handler', async () => {
    authenticateAsAdmin();
    const backendFailure = new Error('synthetic backend failure');
    callBackend.mockRejectedValue(backendFailure);

    const response = await GET(
      makeRequest(
        'http://localhost/api/electronic-invoicing/invoices/invoice-1/preparation-draft?environment=HABILITACION',
      ),
      routeContext('invoice-1'),
    );

    expect(response.status).toBe(502);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(requestError).toHaveBeenCalledWith(backendFailure);
    expect(response.cookies.get('synthetic-session-refresh')?.value).toBe('synthetic-cookie');
  });

  it('persists an explicitly selected draft through the authenticated, private BFF', async () => {
    authenticateAsAdmin();
    const receipt = { contractVersion: 'electronic-invoice-persisted-preparation-draft/v1' };
    callBackend.mockResolvedValue(receipt);

    const response = await POST(
      makeRequest(
        'http://localhost/api/electronic-invoicing/invoices/invoice-1/preparation-draft?environment=HABILITACION',
      ),
      routeContext('invoice-1'),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual(receipt);
    expect(response.cookies.get('synthetic-session-refresh')?.value).toBe('synthetic-cookie');
    expect(callBackend).toHaveBeenCalledWith(
      '/electronic-invoicing/invoices/invoice-1/preparation-draft?environment=HABILITACION',
      { method: 'POST' },
      'synthetic-access-token',
    );
  });

  it('returns only an allowlisted diagnostic code for gated E2E conflicts', async () => {
    const previousCi = process.env.CI;
    const previousDiagnostics = process.env.E2E_DIAGNOSTICS;
    try {
      process.env.CI = 'true';
      process.env.E2E_DIAGNOSTICS = 'true';
      authenticateAsAdmin();
      const backendFailure = new BackendError(
        'La factura requiere revisión comercial o fiscal antes de guardar el borrador.',
        409,
      );
      callBackend.mockRejectedValue(backendFailure);

      const response = await POST(
        makeRequest(
          'http://localhost/api/electronic-invoicing/invoices/invoice-1/preparation-draft?environment=HABILITACION',
        ),
        routeContext('invoice-1'),
      );
      expect(response.headers.get('X-Dusema-E2E-Conflict-Code')).toBe('DRAFT_ELIGIBILITY_CONFLICT');

      callBackend.mockRejectedValue(
        new BackendError('synthetic unclassified conflict detail', 409),
      );
      const unclassified = await POST(
        makeRequest(
          'http://localhost/api/electronic-invoicing/invoices/invoice-1/preparation-draft?environment=HABILITACION',
        ),
        routeContext('invoice-1'),
      );
      expect(unclassified.headers.get('X-Dusema-E2E-Conflict-Code')).toBe('UNMAPPED_409');
      expect(unclassified.headers.get('X-Dusema-E2E-Conflict-Code')).not.toContain(
        'synthetic unclassified conflict detail',
      );
    } finally {
      if (previousDiagnostics === undefined) delete process.env.E2E_DIAGNOSTICS;
      else process.env.E2E_DIAGNOSTICS = previousDiagnostics;
      if (previousCi === undefined) delete process.env.CI;
      else process.env.CI = previousCi;
    }
  });

  it.each([
    ['the flag is disabled', 'true', undefined],
    ['CI is disabled', undefined, 'true'],
  ])('does not return a diagnostic header when %s', async (_description, ci, flag) => {
    const previousDiagnostics = process.env.E2E_DIAGNOSTICS;
    const previousCi = process.env.CI;
    try {
      if (ci === undefined) delete process.env.CI;
      else process.env.CI = ci;
      if (flag === undefined) delete process.env.E2E_DIAGNOSTICS;
      else process.env.E2E_DIAGNOSTICS = flag;
      authenticateAsAdmin();
      callBackend.mockRejectedValue(new BackendError('safe conflict', 409));

      const response = await POST(
        makeRequest(
          'http://localhost/api/electronic-invoicing/invoices/invoice-1/preparation-draft?environment=HABILITACION',
        ),
        routeContext('invoice-1'),
      );

      expect(response.headers.get('X-Dusema-E2E-Conflict-Code')).toBeNull();
    } finally {
      if (previousDiagnostics === undefined) delete process.env.E2E_DIAGNOSTICS;
      else process.env.E2E_DIAGNOSTICS = previousDiagnostics;
      if (previousCi === undefined) delete process.env.CI;
      else process.env.CI = previousCi;
    }
  });

  it('does not expose diagnostics for conflicts that did not come from backendFetch', async () => {
    const previousCi = process.env.CI;
    const previousDiagnostics = process.env.E2E_DIAGNOSTICS;
    try {
      process.env.CI = 'true';
      process.env.E2E_DIAGNOSTICS = 'true';
      authenticateAsAdmin();
      callBackend.mockRejectedValue(
        Object.assign(new Error('synthetic internal conflict detail'), { status: 409 }),
      );

      const response = await POST(
        makeRequest(
          'http://localhost/api/electronic-invoicing/invoices/invoice-1/preparation-draft?environment=HABILITACION',
        ),
        routeContext('invoice-1'),
      );

      expect(response.headers.get('X-Dusema-E2E-Conflict-Code')).toBeNull();
    } finally {
      if (previousDiagnostics === undefined) delete process.env.E2E_DIAGNOSTICS;
      else process.env.E2E_DIAGNOSTICS = previousDiagnostics;
      if (previousCi === undefined) delete process.env.CI;
      else process.env.CI = previousCi;
    }
  });

  it('does not persist when the session or environment is invalid', async () => {
    authenticate.mockResolvedValue(null);
    const denied = await POST(
      makeRequest(
        'http://localhost/api/electronic-invoicing/invoices/invoice-1/preparation-draft?environment=HABILITACION',
      ),
      routeContext('invoice-1'),
    );
    expect(denied.status).toBe(401);

    authenticateAsAdmin();
    const invalid = await POST(
      makeRequest(
        'http://localhost/api/electronic-invoicing/invoices/invoice-1/preparation-draft?environment=UNKNOWN',
      ),
      routeContext('invoice-1'),
    );
    expect(invalid.status).toBe(400);
    expect(callBackend).not.toHaveBeenCalled();
  });
});
