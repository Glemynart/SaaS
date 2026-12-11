import {
  FISCAL_CATALOGS_V2,
  findFiscalCatalogCandidates,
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
      catalogVersion: '1.9',
    });
  });

  it('keeps catalog validity unevaluated when no fiscal calendar date exists', () => {
    expect(
      resolveFiscalCatalogReference('DIAN_FE_DOCUMENT_TYPE', '01', null),
    ).toEqual({
      status: 'PENDING',
      catalogId: 'DIAN_FE_DOCUMENT_TYPE',
      source: 'DIAN_FE_ANNEX',
      catalogVersion: '1.9',
      reason: 'EVALUATION_DATE_UNAVAILABLE',
    });
  });

  it.each([
    [
      'DIAN_FE_IDENTIFICATION_TYPE',
      '31',
      'NIT',
      'B9',
      'cddf3b2f221487925377c70650ed928d39fdfcf16e4ceb0f8122b34ea7e70fa2',
      '13.2.7.1',
    ],
    [
      'DIAN_FE_IDENTIFICATION_TYPE',
      '13',
      'Cédula de ciudadanía',
      'B6',
      'cddf3b2f221487925377c70650ed928d39fdfcf16e4ceb0f8122b34ea7e70fa2',
      '13.2.7.1',
    ],
    [
      'DIAN_FE_PAYMENT_FORM',
      '1',
      'Contado',
      'B5',
      'c21d2095f77defade00d98bf730e0e9b695111bc38fa303e5cf749cb45e89da8',
      '13.2.8.4.1',
    ],
    [
      'DIAN_FE_PAYMENT_FORM',
      '2',
      'Crédito',
      'B6',
      'c21d2095f77defade00d98bf730e0e9b695111bc38fa303e5cf749cb45e89da8',
      '13.2.8.4.1',
    ],
  ] as const)(
    'resolves %s code %s only with table-specific normative and workbook evidence',
    (
      catalogId,
      code,
      label,
      sourceCell,
      sourceWorkbookSha256,
      annexSection,
    ) => {
      const resolution = resolveFiscalCatalogReference(catalogId, code, AS_OF);
      expect(resolution).toMatchObject({
        status: 'RESOLVED',
        applicability: 'PREPARATION_DATE_ONLY',
        reference: {
          source: 'DIAN_FE_TOOLBOX',
          catalogId,
          catalogVersion: '1.9',
          code,
          label,
          validFrom: '2024-05-01',
          sourceEvidence: {
            provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED',
            verifiedAt: '2026-12-04',
            archiveSha256:
              '868bc7ac184f646b47a61e2b3a978c0c195fc958e8ec7b54e95010717aa477e5',
            sourceWorkbookSha256,
            worksheet: 'Hoja1',
            sourceCell,
          },
        },
      });
      if (resolution.status !== 'RESOLVED') {
        throw new Error(`Expected ${catalogId} code ${code} to resolve`);
      }
      expect(resolution.reference.sourceEvidence?.authorityReference).toContain(
        annexSection,
      );
    },
  );

  it('keeps other toolbox catalogs and later-table codes unresolved', () => {
    expect(
      resolveFiscalCatalogReference(
        'DIAN_FE_IDENTIFICATION_TYPE',
        'MATIAS-1',
        AS_OF,
      ),
    ).toMatchObject({
      status: 'PENDING',
      catalogVersion: '1.9',
      reason: 'CODE_NOT_FOUND',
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

  it.each([
    ['1', 'Persona Jurídica y asimiladas', 'B4'],
    ['2', 'Persona Natural y asimiladas', 'B5'],
  ])(
    'resolves DIAN organization type %s with pinned source evidence',
    (code, label, sourceCell) => {
      expect(
        resolveFiscalCatalogReference('DIAN_FE_PERSON_TYPE', code, AS_OF),
      ).toMatchObject({
        status: 'RESOLVED',
        applicability: 'PREPARATION_DATE_ONLY',
        reference: {
          source: 'DIAN_FE_TOOLBOX',
          catalogId: 'DIAN_FE_PERSON_TYPE',
          catalogVersion: '1.9',
          code,
          label,
          validFrom: '2024-05-01',
          sourceEvidence: {
            provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED',
            verifiedAt: '2026-12-04',
            archiveSha256:
              '868bc7ac184f646b47a61e2b3a978c0c195fc958e8ec7b54e95010717aa477e5',
            sourceWorkbookPath:
              'Anexo técnico/Tablas referenciadas/13.2.3. Tipo de organización jurídica (Personas Natural y Juridica) cbc AdditionalAccountID.xlsx',
            sourceWorkbookSha256:
              '9656a0689aa5516aecac1131f6f841c5305f579a76df379ca916d41bb80b295c',
            worksheet: 'Hoja1',
            sourceCell,
            authorityReference:
              'Anexo Técnico FEV 1.9 §13.2.7.3 (cbc:AdditionalAccountID y tabla 13.2.3); Resolución DIAN 165 de 2023, arts. 59–60; Resolución DIAN 8 de 2024, art. 2; compilación vigente en Resolución DIAN 227 de 2025, arts. 1.5.1.10.1, 1.5.1.10.2 y 1.5.1.10.4.',
          },
        },
      });
    },
  );

  it('keeps dates outside v1.9 and unmapped person types pending', () => {
    expect(
      resolveFiscalCatalogReference('DIAN_FE_PERSON_TYPE', '1', '2024-04-30'),
    ).toMatchObject({
      status: 'PENDING',
      catalogVersion: '1.9',
      reason: 'OUTSIDE_CATALOG_VALIDITY',
    });
    expect(
      resolveFiscalCatalogReference('DIAN_FE_PERSON_TYPE', 'MATIAS-1', AS_OF),
    ).toMatchObject({
      status: 'PENDING',
      catalogVersion: '1.9',
      reason: 'CODE_NOT_FOUND',
    });
    expect(
      resolveFiscalCatalogReference('DIAN_FE_PERSON_TYPE', '', AS_OF),
    ).toMatchObject({ status: 'PENDING', reason: 'CODE_NOT_FOUND' });
  });

  it('does not expose a resolved person-type mapping as an unresolved candidate', () => {
    expect(
      findFiscalCatalogCandidates(
        'DIAN_FE_PERSON_TYPE',
        (entry) => entry.code === '1',
      ),
    ).toEqual([]);
  });

  it('can return byte-traced options from a versioned catalog for an ambiguous mapping', () => {
    expect(
      findFiscalCatalogCandidates(
        'DIAN_FE_PAYMENT_MEANS',
        (entry) => entry.code === '47',
      ),
    ).toEqual([]);

    expect(
      findFiscalCatalogCandidates(
        'DIAN_FE_PAYMENT_MEANS',
        (entry) => entry.code === '47',
        { includeCatalogsWithVerifiedValidity: true },
      ),
    ).toEqual([
      expect.objectContaining({
        status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_WITH_CATALOG_VALIDITY',
        catalogId: 'DIAN_FE_PAYMENT_MEANS',
        catalogVersion: '1.9',
        validFrom: '2024-05-01',
        code: '47',
        sourceCell: 'D4',
        sourceWorkbookSha256:
          'c085486ff9b939d97e72276a4323126f8c462f74f6f7b3aca1ea3fc1b9f291e1',
      }),
    ]);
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
    const resolution = resolveFiscalCatalogReference(
      'DIAN_FE_UNIT_OF_MEASURE',
      'HUR',
      '2024-04-30',
    );
    expect(resolution).toMatchObject({
      status: 'PENDING',
      catalogVersion: null,
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      candidate: {
        code: 'HUR',
        validFrom: null,
      },
    });
    if (resolution.status === 'PENDING') {
      expect(resolution.candidate?.authorityReference).toContain('§13.2.8.6');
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
    for (const [catalogId, code] of [
      ['DIAN_FE_IDENTIFICATION_TYPE', '31'],
      ['DIAN_FE_PAYMENT_FORM', '1'],
    ] as const) {
      expect(
        resolveFiscalCatalogReference(catalogId, code, '2024-04-30'),
      ).toMatchObject({
        status: 'PENDING',
        catalogVersion: '1.9',
        reason: 'OUTSIDE_CATALOG_VALIDITY',
      });
      expect(
        resolveFiscalCatalogReference(catalogId, code, '2024-02-30'),
      ).toMatchObject({
        status: 'PENDING',
        catalogVersion: '1.9',
        reason: 'INVALID_AS_OF_DATE',
      });
      expect(
        resolveFiscalCatalogReference(catalogId, code, '2024-05-01'),
      ).toMatchObject({
        status: 'RESOLVED',
        applicability: 'PREPARATION_DATE_ONLY',
      });
    }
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
      (candidate) =>
        candidate.source === 'DIAN_FE_TOOLBOX' &&
        ![
          'DIAN_FE_PERSON_TYPE',
          'DIAN_FE_IDENTIFICATION_TYPE',
          'DIAN_FE_PAYMENT_FORM',
          'DIAN_FE_PAYMENT_MEANS',
        ].includes(candidate.id),
    )) {
      expect(catalog.version).toBeNull();
      expect(catalog.validFrom).toBeNull();
    }
    expect(
      FISCAL_CATALOGS_V2.find(
        (candidate) => candidate.id === 'DIAN_FE_PERSON_TYPE',
      ),
    ).toMatchObject({ version: '1.9', validFrom: '2024-05-01' });
    expect(
      FISCAL_CATALOGS_V2.find(
        (candidate) => candidate.id === 'DIAN_FE_IDENTIFICATION_TYPE',
      ),
    ).toMatchObject({ version: '1.9', validFrom: '2024-05-01' });
    expect(
      FISCAL_CATALOGS_V2.find(
        (candidate) => candidate.id === 'DIAN_FE_PAYMENT_FORM',
      ),
    ).toMatchObject({ version: '1.9', validFrom: '2024-05-01' });
    expect(
      FISCAL_CATALOGS_V2.find(
        (candidate) => candidate.id === 'DIAN_FE_PAYMENT_MEANS',
      ),
    ).toMatchObject({ version: '1.9', validFrom: '2024-05-01' });
    for (const catalogId of [
      'DIAN_FE_IDENTIFICATION_TYPE',
      'DIAN_FE_PAYMENT_FORM',
      'DIAN_FE_PAYMENT_MEANS',
    ] as const) {
      const catalog = FISCAL_CATALOGS_V2.find(
        (candidate) => candidate.id === catalogId,
      );
      expect(catalog).toBeDefined();
      expect(catalog?.entries.map(({ code }) => code).length).toBe(
        new Set(catalog?.entries.map(({ code }) => code)).size,
      );
    }
  });

  it('resolves payment-means codes only within the FEV 1.9 adoption interval', () => {
    const cash = resolveFiscalCatalogReference(
      'DIAN_FE_PAYMENT_MEANS',
      '10',
      '2024-05-01',
    );
    expect(cash).toMatchObject({
      status: 'RESOLVED',
      applicability: 'PREPARATION_DATE_ONLY',
      reference: {
        catalogVersion: '1.9',
        code: '10',
        label: 'Efectivo',
        validFrom: '2024-05-01',
        sourceEvidence: {
          sourceCell: 'B3',
          sourceWorkbookSha256:
            'c085486ff9b939d97e72276a4323126f8c462f74f6f7b3aca1ea3fc1b9f291e1',
        },
      },
    });
    if (cash.status !== 'RESOLVED') {
      throw new Error('Expected DIAN cash payment means to resolve');
    }
    expect(cash.reference.sourceEvidence?.authorityReference).toContain(
      '13.2.8.4.2',
    );
    expect(
      resolveFiscalCatalogReference(
        'DIAN_FE_PAYMENT_MEANS',
        '10',
        '2024-04-30',
      ),
    ).toMatchObject({ status: 'PENDING', reason: 'OUTSIDE_CATALOG_VALIDITY' });
    expect(
      resolveFiscalCatalogReference(
        'DIAN_FE_PAYMENT_MEANS',
        '999',
        '2026-12-11',
      ),
    ).toMatchObject({ status: 'PENDING', reason: 'CODE_NOT_FOUND' });
    expect(
      resolveFiscalCatalogReference(
        'DIAN_FE_PAYMENT_MEANS',
        '10',
        'not-a-date',
      ),
    ).toMatchObject({ status: 'PENDING', reason: 'INVALID_AS_OF_DATE' });
  });
});
