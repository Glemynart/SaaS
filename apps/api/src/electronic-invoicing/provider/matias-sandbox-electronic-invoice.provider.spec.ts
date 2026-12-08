import {
  ElectronicInvoiceProviderNotSentError,
  type ElectronicInvoiceReconciliation,
  type ElectronicInvoiceSubmission,
} from './electronic-invoice-provider.port';
import {
  deriveMatiasSandboxUuid,
  MATIAS_SANDBOX_API_BASE_URL,
  MatiasSandboxElectronicInvoiceProvider,
  type MatiasSandboxCredentialResolver,
  type MatiasSandboxInvoicePayloadMapper,
} from './matias-sandbox-electronic-invoice.provider';

const submission: ElectronicInvoiceSubmission = {
  tenantId: 'tenant-a',
  invoiceId: 'invoice-a',
  eventId: 'issue-event-a',
  idempotencyKey: 'stable-idempotency-key',
  payloadVersion: 'draft-v2',
  payloadHash: 'a'.repeat(64),
  canonicalPayload: '{"synthetic":true}',
};

const reconciliation: ElectronicInvoiceReconciliation = {
  tenantId: submission.tenantId,
  invoiceId: submission.invoiceId,
  eventId: submission.eventId,
  idempotencyKey: submission.idempotencyKey,
};

describe('MatiasSandboxElectronicInvoiceProvider', () => {
  const credentials: MatiasSandboxCredentialResolver = {
    resolveForTenant: jest.fn().mockResolvedValue({
      tenantId: 'tenant-a',
      bearerToken: 'synthetic-token-never-logged',
      clientUuid: '11111111-1111-4111-8111-111111111111',
    }),
  };
  const mapper: MatiasSandboxInvoicePayloadMapper = {
    map: jest.fn().mockReturnValue({
      type_document_id: 1,
      document_number: 'SYNTH-1',
      customer: { company_name: 'Comprador sintético' },
      lines: [{ description: 'Producto sintético', price_amount: '10.00' }],
    }),
  };
  let fetcher: jest.MockedFunction<typeof fetch>;
  let provider: MatiasSandboxElectronicInvoiceProvider;

  beforeEach(() => {
    jest.clearAllMocks();
    fetcher = jest.fn() as jest.MockedFunction<typeof fetch>;
    provider = new MatiasSandboxElectronicInvoiceProvider(
      credentials,
      mapper,
      fetcher,
      100,
    );
  });

  it('derives a deterministic tenant/event-scoped UUID', () => {
    expect(deriveMatiasSandboxUuid(submission)).toBe(
      deriveMatiasSandboxUuid(submission),
    );
    expect(deriveMatiasSandboxUuid(submission)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(
      deriveMatiasSandboxUuid({ ...submission, tenantId: 'tenant-b' }),
    ).not.toBe(deriveMatiasSandboxUuid(submission));
    expect(
      deriveMatiasSandboxUuid({ ...submission, eventId: 'correction-event' }),
    ).not.toBe(deriveMatiasSandboxUuid(submission));
  });

  it('sends only to the fixed sandbox host with a stable UUID and tenant credentials', async () => {
    fetcher.mockResolvedValue(
      jsonResponse(
        {
          success: true,
          uuid: '22222222-2222-4222-8222-222222222222',
          XmlDocumentKey: 'synthetic-cufe',
          response: { IsValid: 'true', StatusCode: '00' },
        },
        200,
        true,
      ),
    );

    const result = await provider.submit(submission);
    const [url, init] = fetcher.mock.calls[0];
    const body = init?.body;
    if (typeof body !== 'string')
      throw new Error('Expected a JSON request body.');
    const payload = JSON.parse(body) as Record<string, unknown>;

    expect(new URL(requestUrl(url)).origin).toBe(
      new URL(MATIAS_SANDBOX_API_BASE_URL).origin,
    );
    expect(requestUrl(url)).toContain('/api/ubl2.1/invoice?client_uuid=');
    expect(init).toMatchObject({ method: 'POST', redirect: 'manual' });
    expect(new Headers(init?.headers).get('authorization')).toBe(
      'Bearer synthetic-token-never-logged',
    );
    expect(payload.uuid).toBe(deriveMatiasSandboxUuid(submission));
    expect(body).toBe(
      '{"customer":{"company_name":"Comprador sintético"},"document_number":"SYNTH-1","lines":[{"description":"Producto sintético","price_amount":"10.00"}],"type_document_id":1,"uuid":"' +
        deriveMatiasSandboxUuid(submission) +
        '"}',
    );
    expect(result.status).toBe('ACCEPTED');
    expect(JSON.stringify(result)).not.toContain(
      'synthetic-token-never-logged',
    );
  });

  it('does not allow a mapper to replace the stable UUID or serialize credentials', async () => {
    (mapper.map as jest.Mock).mockReturnValueOnce({
      uuid: '33333333-3333-4333-8333-333333333333',
    });
    await expect(provider.submit(submission)).rejects.toMatchObject({
      code: 'PROVIDER_MAPPING_UNAVAILABLE',
    });
    (mapper.map as jest.Mock).mockReturnValueOnce({
      token: 'should-never-be-sent',
    });
    await expect(provider.submit(submission)).rejects.toBeInstanceOf(
      ElectronicInvoiceProviderNotSentError,
    );
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('requires a credential resolver result for the same tenant before HTTP', async () => {
    (credentials.resolveForTenant as jest.Mock).mockResolvedValueOnce({
      tenantId: 'tenant-b',
      bearerToken: 'wrong-tenant-token',
    });
    await expect(provider.submit(submission)).rejects.toMatchObject({
      code: 'PROVIDER_CREDENTIALS_UNAVAILABLE',
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    ['missing sandbox marker', jsonResponse({ success: true }, 200, false)],
    [
      'redirect',
      new Response(null, { status: 302, headers: sandboxHeaders() }),
    ],
    [
      'malformed JSON',
      new Response('{', { status: 200, headers: sandboxHeaders() }),
    ],
    [
      'HTTP 409 in transmission',
      jsonResponse({ code: 'DOCUMENT_IN_TRANSMISSION' }, 409, true),
    ],
  ])('keeps %s non-terminal', async (name, response) => {
    fetcher.mockResolvedValue(response);
    await expect(provider.submit(submission)).resolves.toMatchObject({
      status: name === 'HTTP 409 in transmission' ? 'PENDING' : 'UNKNOWN',
    });
  });

  it.each([
    [409, 'DOCUMENT_IN_VALIDATION', 'PENDING'],
    [409, 'ALREADY_AUTHORIZED_OTHER_CONTENT', 'UNKNOWN'],
    [500, 'DOCUMENT_POSSIBLY_SENT', 'UNKNOWN'],
    [503, 'DIAN_STATUS_UNAVAILABLE', 'UNKNOWN'],
  ] as const)(
    'classifies HTTP %s %s as %s without retrying',
    async (status, code, expected) => {
      fetcher.mockResolvedValue(
        jsonResponse({ success: false, code }, status, true),
      );
      await expect(provider.submit(submission)).resolves.toMatchObject({
        status: expected,
      });
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );

  it('classifies an explicit DIAN acceptance and retains its private response evidence', async () => {
    const body = {
      success: true,
      uuid: '22222222-2222-4222-8222-222222222222',
      XmlDocumentKey: 'synthetic-cufe',
      response: { IsValid: 'true', StatusCode: '00' },
      XmlBase64Bytes: Buffer.from('<Invoice/>').toString('base64'),
    };
    fetcher.mockResolvedValue(jsonResponse(body, 200, true));

    const result = await provider.submit(submission);
    expect(result).toMatchObject({
      status: 'ACCEPTED',
      providerReference: '22222222-2222-4222-8222-222222222222',
      evidence: { contentType: 'application/json' },
    });
    expect(result).not.toHaveProperty('acceptedAt');
    expect(result.evidence?.bytes).toEqual(Buffer.from(JSON.stringify(body)));
  });

  it('distinguishes fiscal rejection and pending status 98 from HTTP success', async () => {
    fetcher.mockResolvedValueOnce(
      jsonResponse(
        {
          success: true,
          response: { IsValid: 'false', StatusCode: '99' },
        },
        200,
        true,
      ),
    );
    await expect(provider.submit(submission)).resolves.toMatchObject({
      status: 'REJECTED',
      issues: [{ code: 'MATIAS_FISCAL_REJECTED' }],
    });

    fetcher.mockResolvedValueOnce(
      jsonResponse(
        {
          success: true,
          response: { IsValid: 'false', StatusCode: '98' },
        },
        200,
        true,
      ),
    );
    await expect(provider.submit(submission)).resolves.toMatchObject({
      status: 'PENDING',
    });
  });

  it('keeps DOCUMENT_POSSIBLY_SENT and transport failures uncertain without retrying', async () => {
    fetcher.mockResolvedValueOnce(
      jsonResponse(
        { success: false, message: 'DOCUMENT_POSSIBLY_SENT' },
        200,
        true,
      ),
    );
    await expect(provider.submit(submission)).resolves.toMatchObject({
      status: 'UNKNOWN',
    });
    fetcher.mockRejectedValueOnce(new Error('token=synthetic-secret'));
    const result = await provider.submit(submission);
    expect(result).toEqual({ status: 'UNKNOWN' });
    expect(JSON.stringify(result)).not.toContain('synthetic-secret');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('marks the documented provider validation response as not sent', async () => {
    fetcher.mockResolvedValue(
      jsonResponse({ success: false, message: 'invalid request' }, 422, true),
    );
    await expect(provider.submit(submission)).rejects.toMatchObject({
      code: 'PROVIDER_REQUEST_REJECTED',
    });
  });

  it('reconciles a missing document as unknown and a confirmed record as accepted', async () => {
    fetcher.mockResolvedValueOnce(
      jsonResponse({ success: true, dataRecord: null }, 200, true),
    );
    await expect(provider.reconcile(reconciliation)).resolves.toEqual({
      status: 'UNKNOWN',
    });
    expect(requestUrl(fetcher.mock.calls[0][0])).toContain(
      `/documents/${deriveMatiasSandboxUuid(reconciliation)}`,
    );

    fetcher.mockResolvedValueOnce(
      jsonResponse(
        {
          success: true,
          dataRecord: {
            uuid: '44444444-4444-4444-8444-444444444444',
            is_valid: 1,
            XmlDocumentKey: 'synthetic-cufe',
          },
        },
        200,
        true,
      ),
    );
    const reconciled = await provider.reconcile(reconciliation);
    expect(reconciled).toMatchObject({
      status: 'ACCEPTED',
      providerReference: '44444444-4444-4444-8444-444444444444',
      evidence: { contentType: 'application/json' },
    });
    expect(reconciled).not.toHaveProperty('acceptedAt');
  });

  it('reads a bounded evidence manifest without following provider URLs or paths', async () => {
    fetcher
      .mockResolvedValueOnce(
        jsonResponse(
          {
            success: true,
            dataRecord: {
              uuid: '44444444-4444-4444-8444-444444444444',
            },
          },
          200,
          true,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            success: true,
            dataRecords: {
              data: [
                {
                  document_uuid: '44444444-4444-4444-8444-444444444444',
                  uuid: 'manifest-xml-1',
                  file_path: 'https://attacker.example/redirect',
                  file_name: 'invoice.xml',
                  type: 'XML',
                },
                {
                  document_uuid: '44444444-4444-4444-8444-444444444444',
                  uuid: 'manifest-pdf-1',
                  file_path: '/private/provider/path/invoice.pdf',
                  file_name: 'invoice.pdf',
                  type: 'PDF',
                },
              ],
            },
          },
          200,
          true,
        ),
      );

    const result = await provider.listEvidenceManifest(reconciliation);
    expect(result).toEqual({
      status: 'AVAILABLE',
      files: [
        {
          documentUuid: '44444444-4444-4444-8444-444444444444',
          artifactId: 'manifest-xml-1',
          type: 'XML',
          fileName: 'invoice.xml',
        },
        {
          documentUuid: '44444444-4444-4444-8444-444444444444',
          artifactId: 'manifest-pdf-1',
          type: 'PDF',
          fileName: 'invoice.pdf',
        },
      ],
    });
    expect(JSON.stringify(result)).not.toContain('attacker.example');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('rejects an evidence manifest above the configured entry bound', async () => {
    const documentUuid = '44444444-4444-4444-8444-444444444444';
    fetcher
      .mockResolvedValueOnce(
        jsonResponse(
          { success: true, dataRecord: { uuid: documentUuid } },
          200,
          true,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            success: true,
            dataRecords: {
              data: Array.from({ length: 11 }, (_, index) => ({
                document_uuid: documentUuid,
                uuid: `manifest-${index + 1}`,
                file_name: `invoice-${index + 1}.xml`,
                type: 'XML',
              })),
            },
          },
          200,
          true,
        ),
      );

    await expect(
      provider.listEvidenceManifest(reconciliation),
    ).resolves.toEqual({ status: 'UNAVAILABLE', files: [] });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

function sandboxHeaders() {
  return {
    'content-type': 'application/json',
    'x-matias-environment': 'sandbox',
  };
}

function requestUrl(input: RequestInfo | URL): string {
  if (input instanceof URL) return input.href;
  if (typeof input === 'string') return input;
  return input.url;
}

function jsonResponse(
  value: unknown,
  status: number,
  sandbox: boolean,
): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: sandbox
      ? sandboxHeaders()
      : { 'content-type': 'application/json' },
  });
}
