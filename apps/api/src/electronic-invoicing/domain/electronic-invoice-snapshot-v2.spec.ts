import {
  addFiscalDecimalsV2,
  areFiscalDecimalsEqualV2,
  hashElectronicInvoiceSnapshotV2,
  serializeElectronicInvoiceSnapshotV2,
  validateElectronicInvoiceSnapshotV2,
  type ElectronicInvoiceSnapshotV2,
  type FiscalDecimalV2,
} from './electronic-invoice-snapshot-v2';

describe('electronic invoice canonical snapshot v2', () => {
  it('uses exact scaled integer arithmetic without floating-point rounding', () => {
    expect(
      addFiscalDecimalsV2(
        { coefficient: '125', scale: 2 },
        { coefficient: '5', scale: 1 },
      ),
    ).toEqual({ coefficient: '175', scale: 2 });
    expect(
      areFiscalDecimalsEqualV2(
        { coefficient: '400', scale: 2 },
        { coefficient: '4', scale: 0 },
      ),
    ).toBe(true);
    expect(
      addFiscalDecimalsV2(
        { coefficient: '125', scale: 2 },
        { coefficient: '-5', scale: 1 },
      ),
    ).toEqual({ coefficient: '75', scale: 2 });
  });

  it('serializes and hashes the same fiscal facts deterministically', () => {
    const snapshot = validSnapshot();
    const reordered = Object.fromEntries(
      Object.entries(snapshot).reverse(),
    ) as unknown as ElectronicInvoiceSnapshotV2;

    expect(validateElectronicInvoiceSnapshotV2(snapshot)).toEqual([]);
    expect(serializeElectronicInvoiceSnapshotV2(snapshot)).toBe(
      serializeElectronicInvoiceSnapshotV2(reordered),
    );
    expect(hashElectronicInvoiceSnapshotV2(snapshot)).toBe(
      hashElectronicInvoiceSnapshotV2(reordered),
    );
    expect(snapshot.version).toBe(2);
  });

  it('blocks serialization when tax classification or payment declaration is unresolved', () => {
    const base = validSnapshot();
    const snapshot: ElectronicInvoiceSnapshotV2 = {
      ...base,
      lines: [
        {
          ...base.lines[0],
          taxTreatment: { status: 'UNRESOLVED' },
        },
      ],
      payment: { status: 'UNRESOLVED' },
    };

    const issues = validateElectronicInvoiceSnapshotV2(snapshot);

    expect(issues.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        'UNRESOLVED_TAX_CLASSIFICATION',
        'UNRESOLVED_PAYMENT_TERMS',
      ]),
    );
    expect(() => serializeElectronicInvoiceSnapshotV2(snapshot)).toThrow(
      'El snapshot fiscal v2 no está completo.',
    );
  });

  it('rejects totals that do not reconcile with source Billing and fiscal lines', () => {
    const base = validSnapshot();
    const snapshot: ElectronicInvoiceSnapshotV2 = {
      ...base,
      lines: [{ ...base.lines[0], total: { coefficient: '11899', scale: 2 } }],
    };

    expect(validateElectronicInvoiceSnapshotV2(snapshot)).toContainEqual(
      expect.objectContaining({
        path: 'lines.0.total',
        code: 'INCONSISTENT_TOTAL',
      }),
    );
    expect(() => hashElectronicInvoiceSnapshotV2(snapshot)).toThrow(
      'El snapshot fiscal v2 no está completo.',
    );
  });

  it('rejects unsupported versions and fields outside the canonical shape', () => {
    const unsupported = validSnapshot() as unknown as Record<string, unknown>;
    unsupported.version = 3;
    expect(validateElectronicInvoiceSnapshotV2(unsupported)).toContainEqual(
      expect.objectContaining({ code: 'UNSUPPORTED_VERSION' }),
    );

    const withUnknownField = validSnapshot() as unknown as Record<
      string,
      unknown
    >;
    withUnknownField.providerPayload = { type_document_id: 7 };
    expect(
      validateElectronicInvoiceSnapshotV2(withUnknownField),
    ).toContainEqual(
      expect.objectContaining({
        path: 'providerPayload',
        code: 'UNKNOWN_FIELD',
      }),
    );
  });

  it('rejects invalid calendar instants and sparse line arrays', () => {
    const base = validSnapshot();
    const invalidInstant: ElectronicInvoiceSnapshotV2 = {
      ...base,
      issuedAt: { ...base.issuedAt, instant: '2026-02-30T12:00:00-05:00' },
    };
    expect(validateElectronicInvoiceSnapshotV2(invalidInstant)).toContainEqual(
      expect.objectContaining({
        path: 'issuedAt.instant',
        code: 'INVALID_DATE',
      }),
    );

    const sparseLines = new Array(
      1,
    ) as unknown as ElectronicInvoiceSnapshotV2['lines'];
    const sparseSnapshot = { ...base, lines: sparseLines };
    expect(validateElectronicInvoiceSnapshotV2(sparseSnapshot)).toContainEqual(
      expect.objectContaining({
        path: 'lines.0',
        code: 'INVALID_FORMAT',
      }),
    );
  });

  it('requires an explicit known environment and versioned catalog validity', () => {
    const base = validSnapshot();
    const badEnvironment = {
      ...base,
      environment: 'SANDBOX',
    } as unknown as ElectronicInvoiceSnapshotV2;
    expect(validateElectronicInvoiceSnapshotV2(badEnvironment)).toContainEqual(
      expect.objectContaining({ path: 'environment', code: 'INVALID_FORMAT' }),
    );

    const badCatalogValidity: ElectronicInvoiceSnapshotV2 = {
      ...base,
      lines: [
        {
          ...base.lines[0],
          unit: { ...base.lines[0].unit, validTo: '2025-12-31' },
        },
      ],
    };
    expect(
      validateElectronicInvoiceSnapshotV2(badCatalogValidity),
    ).toContainEqual(
      expect.objectContaining({
        path: 'lines.0.unit.validTo',
        code: 'INVALID_DATE',
      }),
    );
  });

  it('rejects non-canonical decimals while preserving signed exact values', () => {
    const invalid: FiscalDecimalV2[] = [
      { coefficient: '01', scale: 0 },
      { coefficient: '-0', scale: 0 },
      { coefficient: '1', scale: 10 },
    ];

    for (const decimal of invalid) {
      expect(
        areFiscalDecimalsEqualV2(decimal, { coefficient: '1', scale: 0 }),
      ).toBe(false);
    }
    expect(() =>
      addFiscalDecimalsV2(invalid[0], { coefficient: '1', scale: 0 }),
    ).toThrow('Decimal fiscal v2 inválido.');
  });
});

function validSnapshot(): ElectronicInvoiceSnapshotV2 {
  const currencyScale = 2;
  const taxBase = decimal('10000', currencyScale);
  const taxAmount = decimal('1900', currencyScale);
  const lineTotal = decimal('11900', currencyScale);
  const subtotal = decimal('10000', currencyScale);
  const taxTotal = taxAmount;

  return {
    version: 2,
    environment: 'HABILITACION',
    source: {
      tenantId: 'tenant-fixture',
      billingInvoiceId: 'invoice-fixture',
      billingSnapshotHash: 'a'.repeat(64),
      totals: {
        subtotal,
        taxes: taxTotal,
        total: lineTotal,
      },
    },
    fiscalIdentity: {
      documentType: catalogReference('synthetic-document-type'),
      prefix: 'TST',
      number: '1',
      authorization: {
        reference: 'synthetic-authorization',
        resolutionNumber: 'synthetic-resolution',
        rangeStart: '1',
        rangeEnd: '999',
        validFrom: '2026-01-01',
        validTo: '2026-12-31',
      },
    },
    issuedAt: {
      instant: '2026-12-03T12:00:00-05:00',
      timeZone: 'America/Bogota',
    },
    currency: {
      reference: catalogReference('COP'),
      scale: currencyScale,
    },
    issuer: {
      legalName: 'Emisor de prueba',
      documentType: 'NIT',
      documentNumber: '900000001',
    },
    buyer: {
      legalName: 'Adquirente de prueba',
      documentType: 'NIT',
      documentNumber: '900000002',
    },
    lines: [
      {
        sourceBillingLineId: 'line-fixture',
        description: 'Artículo de prueba',
        unit: catalogReference('synthetic-unit'),
        quantity: decimal('1', 0),
        unitPrice: decimal('10000', currencyScale),
        baseAmount: taxBase,
        taxTreatment: {
          status: 'MAPPED',
          reference: catalogReference('synthetic-tax-treatment'),
        },
        taxComponents: [
          {
            classification: catalogReference('synthetic-tax-component'),
            base: taxBase,
            rate: decimal('19', 0),
            amount: taxAmount,
          },
        ],
        taxes: taxTotal,
        total: lineTotal,
      },
    ],
    totals: { subtotal, taxes: taxTotal, total: lineTotal },
    payment: {
      status: 'DECLARED',
      kind: 'CREDIT',
      dueDate: '2026-12-31',
    },
  };
}

function decimal(coefficient: string, scale: number): FiscalDecimalV2 {
  return { coefficient, scale };
}

function catalogReference(code: string) {
  return {
    source: 'synthetic-source',
    catalogId: 'synthetic-internal-catalog',
    catalogVersion: 'fixture-v1',
    code,
    label: `Synthetic ${code}`,
    validFrom: '2026-01-01',
    validTo: '2026-12-31',
  };
}
