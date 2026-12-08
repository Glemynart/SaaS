import {
  FISCAL_CATALOGS_V2,
  resolveFiscalCatalogReference,
} from './fiscal-catalog-registry-v2';

const AS_OF = '2026-12-03';

describe('fiscal catalog registry v2', () => {
  it('resolves only catalog references with an established version and validity interval', () => {
    expect(
      resolveFiscalCatalogReference('DIAN_FE_DOCUMENT_TYPE', '01', AS_OF),
    ).toEqual({
      status: 'RESOLVED',
      applicability: 'PREPARATION_DATE_ONLY',
      reference: {
        source: 'DIAN_FE_ANNEX',
        catalogId: 'DIAN_FE_DOCUMENT_TYPE',
        catalogVersion: '1.9',
        code: '01',
        label: 'Factura electrónica de venta',
        validFrom: '2024-05-01',
      },
    });
    expect(
      resolveFiscalCatalogReference('DIAN_FE_CURRENCY', 'COP', AS_OF),
    ).toMatchObject({
      status: 'RESOLVED',
      reference: {
        catalogId: 'DIAN_FE_CURRENCY',
        catalogVersion: '1.9',
        code: 'COP',
        validFrom: '2024-05-01',
      },
    });
  });

  it('does not treat guessed or internal semantic values as source codes', () => {
    expect(
      resolveFiscalCatalogReference('DIAN_FE_DOCUMENT_TYPE', 'MATIAS-1', AS_OF),
    ).toMatchObject({ status: 'PENDING', reason: 'CODE_NOT_FOUND' });
    // The source table contains code 31 labelled NIT; the application's label
    // must not be silently converted into that code.
    expect(
      resolveFiscalCatalogReference(
        'DIAN_FE_IDENTIFICATION_TYPE',
        'NIT',
        AS_OF,
      ),
    ).toMatchObject({
      status: 'PENDING',
      reason: 'CODE_NOT_FOUND',
      catalogVersion: null,
    });
  });

  it('exposes toolbox source candidates without asserting catalog validity', () => {
    expect(
      resolveFiscalCatalogReference('DIAN_FE_IDENTIFICATION_TYPE', '31', AS_OF),
    ).toMatchObject({
      status: 'PENDING',
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      catalogId: 'DIAN_FE_IDENTIFICATION_TYPE',
      catalogVersion: null,
      candidate: {
        status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN',
        provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED',
        source: 'DIAN_FE_TOOLBOX',
        code: '31',
        label: 'NIT',
        sourceCell: 'B9',
        sourceWorkbookSha256:
          'cddf3b2f221487925377c70650ed928d39fdfcf16e4ceb0f8122b34ea7e70fa2',
      },
    });
    expect(
      resolveFiscalCatalogReference('DIAN_FE_PAYMENT_FORM', '1', AS_OF),
    ).toMatchObject({
      status: 'PENDING',
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      candidate: { code: '1', label: 'Contado', sourceCell: 'B5' },
    });
    expect(
      resolveFiscalCatalogReference(
        'DIAN_FE_TAX_RESPONSIBILITY',
        'O-13',
        AS_OF,
      ),
    ).toMatchObject({
      status: 'PENDING',
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      candidate: { code: 'O-13', label: 'Gran contribuyente' },
    });
    expect(
      resolveFiscalCatalogReference('DIAN_FE_PERSON_TYPE', '1', AS_OF),
    ).toMatchObject({
      status: 'PENDING',
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      candidate: { code: '1', label: 'Persona Jurídica y asimiladas' },
    });
    expect(
      resolveFiscalCatalogReference('DIAN_FE_PRODUCT_SCHEME', '001', AS_OF),
    ).toMatchObject({
      status: 'PENDING',
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      candidate: {
        code: '001',
        label: 'UNSPSC',
        sourceCell: 'B3',
        sourceWorkbookSha256:
          '2a064950e897b89ee4b19c8359ce149f78e3c3e07d6dbc4ea9c8cd68925ecab0',
      },
    });
    const taxpayerScheme = resolveFiscalCatalogReference(
      'DIAN_FE_PRODUCT_SCHEME',
      '999',
      AS_OF,
    );
    expect(taxpayerScheme).toMatchObject({
      status: 'PENDING',
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      candidate: { code: '999' },
    });
    if (taxpayerScheme.status === 'PENDING') {
      expect(taxpayerScheme.candidate?.note).toContain('@schemeAgencyID');
    }
  });

  it('keeps country, department, municipality, unit, and tax-type values traceable candidates', () => {
    expect(
      resolveFiscalCatalogReference('DIAN_FE_COUNTRY', 'CO', AS_OF),
    ).toMatchObject({
      status: 'PENDING',
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      candidate: { code: 'CO', sourceCell: 'D50', source: 'DIAN_FE_TOOLBOX' },
    });
    expect(
      resolveFiscalCatalogReference('DIAN_FE_DEPARTMENT', 'ANT', AS_OF),
    ).toMatchObject({
      status: 'PENDING',
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      candidate: { code: 'ANT', label: 'Antioquia', source: 'DIAN_FE_TOOLBOX' },
    });
    expect(
      resolveFiscalCatalogReference('DIAN_FE_MUNICIPALITY', '05001', AS_OF),
    ).toMatchObject({
      status: 'PENDING',
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      candidate: { code: '05001', label: 'MEDELLÍN' },
    });
    const municipality = resolveFiscalCatalogReference(
      'DIAN_FE_MUNICIPALITY',
      '5306',
      AS_OF,
    );
    expect(municipality).toMatchObject({
      status: 'PENDING',
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      candidate: { code: '5306' },
    });
    if (municipality.status === 'PENDING') {
      expect(municipality.candidate?.note).toContain(
        'no padding or normalization',
      );
    }

    const unit = resolveFiscalCatalogReference(
      'DIAN_FE_UNIT_OF_MEASURE',
      'ONZ',
      AS_OF,
    );
    expect(unit).toMatchObject({
      status: 'PENDING',
      reason: 'SOURCE_CODE_AMBIGUOUS',
    });
    if (unit.status === 'PENDING') {
      expect(
        unit.candidates?.map(({ code, source }) => [code, source]),
      ).toEqual([
        ['ONZ', 'DIAN_FE_TOOLBOX'],
        ['ONZ', 'DIAN_FE_TOOLBOX'],
      ]);
    }
    expect(
      resolveFiscalCatalogReference('DIAN_FE_TAX_TYPE', '01', AS_OF),
    ).toMatchObject({
      status: 'PENDING',
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      candidate: { code: '01', label: 'IVA' },
    });
    const otherTaxType = resolveFiscalCatalogReference(
      'DIAN_FE_TAX_TYPE',
      'ZZ',
      AS_OF,
    );
    expect(otherTaxType).toMatchObject({
      status: 'PENDING',
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      candidate: { code: 'ZZ', sourceCode: 'ZZ*' },
    });
    if (otherTaxType.status === 'PENDING') {
      expect(otherTaxType.candidate?.note).toContain(
        'no es una clasificación fiscal',
      );
    }
  });

  it('preserves ambiguous source rows instead of silently deduplicating them', () => {
    expect(
      resolveFiscalCatalogReference('DIAN_FE_MUNICIPALITY', '5861', AS_OF),
    ).toMatchObject({
      status: 'PENDING',
      reason: 'SOURCE_CODE_AMBIGUOUS',
      candidates: [
        { code: '5861', sourceCell: 'D122' },
        { code: '5861', sourceCell: 'D123' },
      ],
    });
  });

  it('does not turn an uncurated classification into a tax type or resolve guessed codes', () => {
    expect(
      resolveFiscalCatalogReference('DIAN_FE_TAX_CLASSIFICATION', '01', AS_OF),
    ).toMatchObject({ status: 'PENDING', reason: 'ENTRY_NOT_CURATED' });
    expect(
      resolveFiscalCatalogReference(
        'DIAN_FE_PRODUCT_SERVICE',
        'MATIAS-1',
        AS_OF,
      ),
    ).toMatchObject({ status: 'PENDING', reason: 'ENTRY_NOT_CURATED' });
    expect(
      resolveFiscalCatalogReference('DIAN_FE_DOCUMENT_TYPE', 'MATIAS-1', AS_OF),
    ).toMatchObject({ status: 'PENDING', reason: 'CODE_NOT_FOUND' });
  });

  it('does not resolve references before the catalog adoption date or for invalid dates', () => {
    expect(
      resolveFiscalCatalogReference(
        'DIAN_FE_DOCUMENT_TYPE',
        '01',
        '2024-04-30',
      ),
    ).toMatchObject({ status: 'PENDING', reason: 'OUTSIDE_CATALOG_VALIDITY' });
    expect(
      resolveFiscalCatalogReference(
        'DIAN_FE_DOCUMENT_TYPE',
        '01',
        '2024-02-30',
      ),
    ).toMatchObject({ status: 'PENDING', reason: 'INVALID_AS_OF_DATE' });
  });

  it('records candidate coverage without claiming unverified tables are usable', () => {
    expect(
      FISCAL_CATALOGS_V2.map(({ id, entries }) => [id, entries.length]),
    ).toEqual([
      ['DIAN_FE_DOCUMENT_TYPE', 1],
      ['DIAN_FE_CURRENCY', 1],
      ['DIAN_FE_IDENTIFICATION_TYPE', 13],
      ['DIAN_FE_PERSON_TYPE', 2],
      ['DIAN_FE_COUNTRY', 249],
      ['DIAN_FE_DEPARTMENT', 33],
      ['DIAN_FE_MUNICIPALITY', 1125],
      ['DIAN_FE_UNIT_OF_MEASURE', 1093],
      ['DIAN_FE_PRODUCT_SCHEME', 4],
      ['DIAN_FE_PRODUCT_SERVICE', 0],
      ['DIAN_FE_TAX_RESPONSIBILITY', 7],
      ['DIAN_FE_PAYMENT_FORM', 2],
      ['DIAN_FE_PAYMENT_MEANS', 76],
      ['DIAN_FE_TAX_TYPE', 22],
      ['DIAN_FE_TAX_CLASSIFICATION', 0],
    ]);
    for (const catalog of FISCAL_CATALOGS_V2.filter(
      (candidate) => candidate.source === 'DIAN_FE_TOOLBOX',
    )) {
      expect(catalog.version).toBeNull();
      expect(catalog.validFrom).toBeNull();
    }
  });
});
