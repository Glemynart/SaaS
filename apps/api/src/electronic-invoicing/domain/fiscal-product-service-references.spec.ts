import {
  createFiscalProductServiceReferenceEntry,
  createFiscalProductServiceReferenceSnapshot,
  isFiscalProductServiceReferenceSnapshot,
} from './fiscal-product-service-references';

describe('fiscal product/service references', () => {
  it('records supported DIAN scheme metadata while leaving version and code membership unknown', () => {
    const result = createFiscalProductServiceReferenceSnapshot([
      { schemeId: '001', code: '12345678' },
      { schemeId: '010', code: '4006381333931' },
      { schemeId: '020', code: '0101210000' },
    ]);

    expect(result.status).toBe('VALID');
    if (result.status !== 'VALID') return;
    expect(result.selection.references).toMatchObject([
      {
        schemeId: '001',
        schemeName: 'UNSPSC',
        schemeAgencyId: '10',
        schemeVersion: null,
        schemeValidFrom: null,
        code: '12345678',
        codeSource: 'TENANT_ASSERTED',
        codeCatalogVersion: null,
        codeValidFrom: null,
        codeValidation: 'UNSPSC_SHAPE_ONLY',
      },
      {
        schemeId: '010',
        schemeName: 'GTIN',
        schemeAgencyId: '9',
        codeValidation: 'GTIN_CHECK_DIGIT_VALIDATED',
      },
      {
        schemeId: '020',
        schemeName: 'Partida Arancelarias',
        schemeAgencyId: '195',
        codeValidation: 'TARIFF_POSITION_SHAPE_ONLY',
      },
    ]);
    expect(result.selection.references[0].schemeCandidate).toMatchObject({
      catalogId: 'DIAN_FE_PRODUCT_SCHEME',
      catalogVersion: null,
      validFrom: null,
      status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN',
    });
    expect(isFiscalProductServiceReferenceSnapshot(result.selection)).toBe(
      true,
    );
  });

  it('requires an explicit company scheme name and no agency for scheme 999', () => {
    expect(
      createFiscalProductServiceReferenceEntry({
        schemeId: '999',
        code: 'INTERNAL-7',
      }).status,
    ).toBe('INVALID');

    const result = createFiscalProductServiceReferenceEntry({
      schemeId: '999',
      code: 'INTERNAL-7',
      schemeName: 'Internal product register',
    });
    expect(result.status).toBe('VALID');
    if (result.status !== 'VALID') return;
    expect(result.selection).toMatchObject({
      schemeId: '999',
      schemeName: 'Internal product register',
      schemeAgencyId: null,
      schemeVersion: null,
      schemeValidFrom: null,
      codeSource: 'TENANT_ASSERTED',
      codeCatalogVersion: null,
      codeValidFrom: null,
      codeValidation: 'TAXPAYER_ASSERTED',
    });
    expect(
      isFiscalProductServiceReferenceSnapshot({
        contractVersion: 'fiscal-product-service-reference-snapshot/v1',
        references: [result.selection],
      }),
    ).toBe(true);
  });

  it.each([
    { schemeId: '001', code: '1234567' },
    { schemeId: '001', code: '1234567A' },
    { schemeId: '010', code: '4006381333932' },
    { schemeId: '010', code: '1234567890' },
    { schemeId: '020', code: '101210000' },
    { schemeId: '020', code: '010121000A' },
  ] as const)(
    'rejects unsupported code shapes for $schemeId',
    ({ schemeId, code }) => {
      expect(
        createFiscalProductServiceReferenceEntry({
          schemeId,
          code,
        }).status,
      ).toBe('INVALID');
    },
  );

  it('rejects unrecognized schemes, altered schema metadata, and more than three references', () => {
    expect(
      createFiscalProductServiceReferenceEntry({
        schemeId: '030' as '001',
        code: '12345678',
      }).status,
    ).toBe('INVALID');
    const snapshot = createFiscalProductServiceReferenceSnapshot([
      { schemeId: '001', code: '12345678' },
    ]);
    if (snapshot.status !== 'VALID')
      throw new Error('Expected valid source selection');
    expect(
      isFiscalProductServiceReferenceSnapshot({
        ...snapshot.selection,
        references: [
          {
            ...snapshot.selection.references[0],
            schemeAgencyId: '999',
          },
        ],
      }),
    ).toBe(false);
    expect(
      createFiscalProductServiceReferenceSnapshot([
        { schemeId: '001', code: '12345678' },
        { schemeId: '001', code: '12345678' },
        { schemeId: '001', code: '12345678' },
        { schemeId: '001', code: '12345678' },
      ]).status,
    ).toBe('INVALID');
  });
});
