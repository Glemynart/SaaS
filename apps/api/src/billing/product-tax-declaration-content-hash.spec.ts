import { computeProductTaxDeclarationContentHash } from './product-tax-declaration-content-hash';

const component = {
  position: 0,
  componentKind: 'TAX_REFERENCE',
  referenceSystem: 'DIAN',
  referenceCode: '01',
  referenceLabelSnapshot: 'IVA declarado',
  sourceLabel: 'Fuente candidata, no aprobada',
  sourceVersion: '1.9-candidate',
  sourceReference: 'workbook:synthetic-fixture',
  declaredRate: '0.0000',
};

const base = {
  tenantId: 'tenant-synthetic-a',
  productServiceId: 'product-synthetic-a',
  version: 1,
  actorId: 'user-synthetic-a',
  declaredEffectiveFrom: '2026-12-01',
  declaredEffectiveTo: null,
  components: [component],
} as const;

describe('product tax declaration content hash', () => {
  it('returns a stable lowercase SHA-256 for normalized content', () => {
    const first = computeProductTaxDeclarationContentHash(base);
    const second = computeProductTaxDeclarationContentHash({
      ...base,
      components: [{ ...component }],
    });

    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(second).toBe(first);
  });

  it('orders components by their persisted position without mutating input', () => {
    const second = {
      ...component,
      position: 1,
      referenceCode: 'SYNTHETIC-2',
    };
    const input = { ...base, components: [second, component] };
    const originalOrder = input.components.map((entry) => entry.position);

    const actual = computeProductTaxDeclarationContentHash(input);
    const expected = computeProductTaxDeclarationContentHash({
      ...base,
      components: [component, second],
    });

    expect(actual).toBe(expected);
    expect(input.components.map((entry) => entry.position)).toEqual(
      originalOrder,
    );
  });

  it.each([
    ['tenantId', { tenantId: 'tenant-synthetic-b' }],
    ['productServiceId', { productServiceId: 'product-synthetic-b' }],
    ['version', { version: 2 }],
    ['actorId', { actorId: 'user-synthetic-b' }],
    ['validity', { declaredEffectiveFrom: '2027-01-01' }],
    [
      'component source',
      { components: [{ ...component, sourceVersion: '1.10-candidate' }] },
    ],
    ['component position', { components: [{ ...component, position: 1 }] }],
  ])('changes when %s changes', (_label, change) => {
    expect(
      computeProductTaxDeclarationContentHash({ ...base, ...change }),
    ).not.toBe(computeProductTaxDeclarationContentHash(base));
  });
});
