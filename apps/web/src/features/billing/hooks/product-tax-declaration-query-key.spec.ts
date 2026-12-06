import { productTaxDeclarationQueryKey } from './use-product-tax-declarations';

describe('product tax declaration cache identity', () => {
  it('scopes proposals by product, tenant, and authenticated user', () => {
    const identity = { tenantId: 'tenant-a', userId: 'admin-a' };
    const base = productTaxDeclarationQueryKey('product-a', identity);

    expect(base).toEqual([
      'billing',
      'product-tax-declarations',
      'tenant-a',
      'admin-a',
      'product-a',
    ]);
    expect(
      productTaxDeclarationQueryKey('product-a', { ...identity, tenantId: 'tenant-b' }),
    ).not.toEqual(base);
    expect(
      productTaxDeclarationQueryKey('product-a', { ...identity, userId: 'admin-b' }),
    ).not.toEqual(base);
    expect(productTaxDeclarationQueryKey('product-b', identity)).not.toEqual(base);
    expect(productTaxDeclarationQueryKey('product-a')).toEqual([
      'billing',
      'product-tax-declarations',
      '__unverified__',
      '__unverified__',
      'product-a',
    ]);
  });
});
