import {
  MATIAS_PUBLIC_CATALOG_PATHS,
  MATIAS_SANDBOX_BASE_URL,
  MatiasSandboxCatalogClient,
  MatiasSandboxCatalogError,
} from './matias-sandbox-catalog.client';

const validCatalog = {
  success: true,
  dataRecords: {
    data: [{ id: 1, code: '01', name: 'Synthetic public entry' }],
  },
};

function jsonResponse(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });
}

describe('MatiasSandboxCatalogClient', () => {
  it('allows only the documented public catalog routes on the fixed Sandbox host', async () => {
    const fetcher = jest
      .fn<Promise<Response>, Parameters<typeof fetch>>()
      .mockResolvedValue(jsonResponse(validCatalog));
    const client = new MatiasSandboxCatalogClient(fetcher);

    await client.getPublicCatalog('documentTypes');

    expect(fetcher).toHaveBeenCalledTimes(1);
    const [input, init] = fetcher.mock.calls[0];
    const requestUrl =
      input instanceof URL
        ? input.href
        : typeof input === 'string'
          ? input
          : input.url;
    expect(requestUrl).toBe(`${MATIAS_SANDBOX_BASE_URL}/document-type`);
    expect(new URL(requestUrl).host).toBe('sandbox-api.matias-api.com');
    expect(init).toMatchObject({ method: 'GET', redirect: 'manual' });
    expect(init?.headers).toEqual({ Accept: 'application/json' });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(new Headers(init?.headers).has('authorization')).toBe(false);
  });

  it('keeps the allowlist limited to documented read-only catalogs', () => {
    expect(Object.values(MATIAS_PUBLIC_CATALOG_PATHS)).toEqual([
      'destination-environment',
      'document-type',
      'payment-methods',
      'payment-means',
      'identity-documents',
      'organization-type',
      'fiscal-regime',
      'accounting-regime',
      'delivery-conditions',
      'correction-notes',
      'discount-codes',
      'operation-type',
      'taxes',
      'quantity-units',
      'type-item-identifications',
      'reference-price',
      'cities',
      'departments',
      'countries',
      'currencies',
    ]);
  });

  it('rejects an unknown runtime catalog name without making a request', async () => {
    const fetcher = jest.fn<Promise<Response>, Parameters<typeof fetch>>();
    const client = new MatiasSandboxCatalogClient(fetcher);

    await expect(
      client.getPublicCatalog('profile' as never),
    ).rejects.toMatchObject({ code: 'INVALID_CATALOG' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('blocks redirects and does not follow them', async () => {
    const fetcher = jest
      .fn<Promise<Response>, Parameters<typeof fetch>>()
      .mockResolvedValue(
        new Response(null, {
          status: 302,
          headers: { location: 'https://other.example/' },
        }),
      );
    const client = new MatiasSandboxCatalogClient(fetcher);

    await expect(client.getPublicCatalog('currencies')).rejects.toMatchObject({
      code: 'REDIRECT_BLOCKED',
      statusCode: 302,
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]?.[1]?.redirect).toBe('manual');
  });

  it('rejects HTTP failures without exposing response content', async () => {
    const fetcher = jest
      .fn<Promise<Response>, Parameters<typeof fetch>>()
      .mockResolvedValue(
        new Response('private-provider-detail', {
          status: 503,
          headers: { 'content-type': 'application/json' },
        }),
      );
    const client = new MatiasSandboxCatalogClient(fetcher);

    let failure: unknown;
    try {
      await client.getPublicCatalog('taxes');
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(MatiasSandboxCatalogError);
    expect(failure).toMatchObject({ code: 'HTTP_ERROR', statusCode: 503 });
    expect(String(failure)).not.toContain('private-provider-detail');
  });

  it('classifies timeout and network errors without retaining the original message', async () => {
    const timeoutFetcher = jest
      .fn<Promise<Response>, Parameters<typeof fetch>>()
      .mockRejectedValue(
        new DOMException('provider secret text', 'TimeoutError'),
      );
    const networkFetcher = jest
      .fn<Promise<Response>, Parameters<typeof fetch>>()
      .mockRejectedValue(new Error('token=must-not-leak'));

    await expect(
      new MatiasSandboxCatalogClient(timeoutFetcher).getPublicCatalog('cities'),
    ).rejects.toMatchObject({ code: 'TIMEOUT' });
    await expect(
      new MatiasSandboxCatalogClient(networkFetcher).getPublicCatalog('cities'),
    ).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });

  it('rejects non-JSON and incompatible catalog response shapes', async () => {
    const wrongContentType = jest
      .fn<Promise<Response>, Parameters<typeof fetch>>()
      .mockResolvedValue(
        new Response('<html/>', { headers: { 'content-type': 'text/html' } }),
      );
    const wrongShape = jest
      .fn<Promise<Response>, Parameters<typeof fetch>>()
      .mockResolvedValue(jsonResponse({ success: true, records: [] }));

    await expect(
      new MatiasSandboxCatalogClient(wrongContentType).getPublicCatalog(
        'cities',
      ),
    ).rejects.toMatchObject({ code: 'INVALID_CONTENT_TYPE' });
    await expect(
      new MatiasSandboxCatalogClient(wrongShape).getPublicCatalog('cities'),
    ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('rejects malformed JSON and responses larger than the limit', async () => {
    const malformedJson = jest
      .fn<Promise<Response>, Parameters<typeof fetch>>()
      .mockResolvedValue(
        new Response('{bad', {
          headers: { 'content-type': 'application/json' },
        }),
      );
    const oversized = jest
      .fn<Promise<Response>, Parameters<typeof fetch>>()
      .mockResolvedValue(
        new Response(JSON.stringify(validCatalog), {
          headers: {
            'content-type': 'application/json',
            'content-length': String(5 * 1024 * 1024),
          },
        }),
      );

    await expect(
      new MatiasSandboxCatalogClient(malformedJson).getPublicCatalog('cities'),
    ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    await expect(
      new MatiasSandboxCatalogClient(oversized).getPublicCatalog('cities'),
    ).rejects.toMatchObject({ code: 'RESPONSE_TOO_LARGE' });
  });
});
