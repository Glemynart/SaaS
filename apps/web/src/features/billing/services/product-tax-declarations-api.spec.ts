import {
  ProductTaxDeclarationApiError,
  productTaxDeclarationsApi,
} from './product-tax-declarations-api';

const declaration = {
  id: 'proposal-a',
  version: 1,
  status: 'PENDING_REVIEW',
  reviewStatus: 'PENDING_REVIEW',
  authoredByCurrentUser: false,
  contentHash: 'a'.repeat(64),
  declaredEffectiveFrom: null,
  declaredEffectiveTo: null,
  createdAt: '2026-12-04T10:00:00.000Z',
  components: [
    {
      position: 0,
      componentKind: 'TAX_REFERENCE',
      referenceSystem: 'DIAN',
      referenceCode: '01',
      referenceLabelSnapshot: 'IVA',
      sourceLabel: 'DIAN FEV 1.9',
      sourceVersion: '1.9',
      sourceReference: null,
      declaredRate: '0.0000',
    },
  ],
  decisions: [],
} as const;

describe('product tax declaration API client', () => {
  afterEach(() => jest.restoreAllMocks());

  it('requests a tenant-private, uncached proposal list and validates its response contract', async () => {
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => [declaration],
    } as Response);

    await expect(productTaxDeclarationsApi.list('product/a')).resolves.toEqual([declaration]);

    expect(fetch).toHaveBeenCalledWith(
      '/api/billing/products/product%2Fa/tax-declarations',
      expect.objectContaining({ cache: 'no-store' }),
    );
  });

  it('sends the same idempotency key and immutable source declaration in a POST', async () => {
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => declaration,
    } as Response);
    const input = {
      idempotencyKey: 'b8c1a299-52bf-4460-a836-c208bc134aa1',
      components: [
        {
          componentKind: 'TAX_REFERENCE' as const,
          referenceSystem: 'DIAN' as const,
          referenceCode: '01',
          referenceLabelSnapshot: 'IVA',
          sourceLabel: 'DIAN FEV 1.9',
          declaredRate: 0,
        },
      ],
    };

    await productTaxDeclarationsApi.create('product-a', input);

    expect(fetch).toHaveBeenCalledWith(
      '/api/billing/products/product-a/tax-declarations',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(input),
        cache: 'no-store',
      }),
    );
  });

  it('does not accept a response that implies a review or operational state not in the contract', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ ...declaration, status: 'APPROVED' }),
    } as Response);

    await expect(
      productTaxDeclarationsApi.create('product-a', {
        idempotencyKey: 'b8c1a299-52bf-4460-a836-c208bc134aa1',
        components: [],
      }),
    ).rejects.toThrow('No se pudo confirmar la declaración tributaria propuesta.');
  });

  it('accepts a legacy declaration whose hash was not recorded', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => [{ ...declaration, contentHash: null }],
    } as Response);

    await expect(productTaxDeclarationsApi.list('product-a')).resolves.toEqual([
      { ...declaration, contentHash: null },
    ]);
  });

  it('rejects a malformed declaration hash', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ ...declaration, contentHash: 'not-a-sha256' }),
    } as Response);

    await expect(productTaxDeclarationsApi.list('product-a')).rejects.toThrow(
      'No se pudo confirmar el historial de declaraciones tributarias.',
    );
  });

  it('preserves safe API status and message on errors', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ message: 'La clave ya fue utilizada.' }),
    } as Response);

    const error = await productTaxDeclarationsApi
      .list('product-a')
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ProductTaxDeclarationApiError);
    expect(error).toMatchObject({ status: 409, message: 'La clave ya fue utilizada.' });
  });
});
