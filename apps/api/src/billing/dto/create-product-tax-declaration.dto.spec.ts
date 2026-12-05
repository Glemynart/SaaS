import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CreateProductTaxDeclarationComponentDto,
  CreateProductTaxDeclarationDto,
} from './create-product-tax-declaration.dto';

const validComponent = {
  componentKind: 'TAX_REFERENCE',
  referenceSystem: 'DIAN',
  referenceCode: '01',
  referenceLabelSnapshot: 'IVA',
  sourceLabel: 'DIAN FEV 1.9',
  sourceVersion: '1.9',
  sourceReference: 'https://example.test/catalog',
  declaredRate: 0,
};

describe('CreateProductTaxDeclarationDto', () => {
  it('accepts zero rates and multiple distinct raw references without interpreting them', async () => {
    const dto = plainToInstance(CreateProductTaxDeclarationDto, {
      idempotencyKey: 'b8c1a299-52bf-4460-a836-c208bc134aa1',
      declaredEffectiveFrom: '2026-01-01',
      components: [
        validComponent,
        {
          ...validComponent,
          componentKind: 'CLASSIFICATION_REFERENCE',
          referenceSystem: 'MATIAS',
          referenceCode: 'provider-7',
        },
      ],
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.components).toHaveLength(2);
  });

  it.each([
    { componentKind: 'NOT_A_KIND' },
    { referenceSystem: 'UNKNOWN_SOURCE' },
    { declaredRate: -0.0001 },
    { declaredRate: 100.0001 },
    { declaredRate: 19.12345 },
    { referenceCode: '   ' },
  ])('rejects malformed component value %#', async (change) => {
    const dto = plainToInstance(CreateProductTaxDeclarationComponentDto, {
      ...validComponent,
      ...change,
    });

    expect(await validate(dto)).not.toHaveLength(0);
  });

  it('requires at least one declaration component and a UUID idempotency key', async () => {
    const dto = plainToInstance(CreateProductTaxDeclarationDto, {
      idempotencyKey: 'not-a-uuid',
      components: [],
    });
    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['idempotencyKey', 'components']),
    );
  });

  it('rejects date-time values where a date-only validity declaration is expected', async () => {
    const dto = plainToInstance(CreateProductTaxDeclarationDto, {
      idempotencyKey: 'b8c1a299-52bf-4460-a836-c208bc134aa1',
      declaredEffectiveFrom: '2026-01-01T12:00:00Z',
      components: [validComponent],
    });
    const errors = await validate(dto);

    expect(
      errors.some((error) => error.property === 'declaredEffectiveFrom'),
    ).toBe(true);
  });
});
