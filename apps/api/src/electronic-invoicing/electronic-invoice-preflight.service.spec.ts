import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  EstadoComprobante,
  EstadoFacturaElectronica,
  EstadoResultadoIntentoFacturaElectronica,
  InvoiceStatus,
  Prisma,
} from '@prisma/client';
import { ElectronicInvoicePreflightService } from './electronic-invoice-preflight.service';

const tenantContext = {
  tenantId: 'tenant-a',
  userId: 'user-a',
  rol: 'ADMIN',
  email: 'admin@example.test',
};

function makeInvoice(overrides: Record<string, unknown> = {}) {
  return {
    id: 'invoice-a',
    tenantId: 'tenant-a',
    status: InvoiceStatus.ISSUED,
    subtotal: new Prisma.Decimal('100.00'),
    impuestos: new Prisma.Decimal('19.00'),
    total: new Prisma.Decimal('119.00'),
    customerRazonSocialSnapshot: 'Cliente de prueba',
    customerNitSnapshot: '900000001',
    terceroRazonSocialSnapshot: 'Cliente de prueba',
    terceroTipoDocumentoSnapshot: 'NIT',
    terceroNumeroDocumentoSnapshot: '900000001',
    items: [
      {
        id: 'line-a',
        subtotal: new Prisma.Decimal('100.00'),
        porcentajeImpuesto: new Prisma.Decimal('19.00'),
        valorImpuesto: new Prisma.Decimal('19.00'),
      },
    ],
    ...overrides,
  };
}

function makePreparationDraftLine(
  sourceBillingLineId = 'line-a',
  sourceHash = 'a'.repeat(64),
) {
  return {
    id: `fiscal-${sourceBillingLineId}`,
    productoSnapshot: {
      source: 'BILLING_FROZEN_LINE',
      sourceBillingLineId,
      sourceHash,
    },
  };
}

function makeVoucher(overrides: Record<string, unknown> = {}) {
  return {
    id: 'voucher-a',
    tenantId: 'tenant-a',
    origenTipo: 'BILLING_INVOICE',
    origenId: 'invoice-a',
    origenEvento: 'ISSUED',
    estado: EstadoComprobante.CONTABILIZADO,
    totalDebito: new Prisma.Decimal('119.00'),
    totalCredito: new Prisma.Decimal('119.00'),
    reversos: [],
    ...overrides,
  };
}

function fixture(context = tenantContext) {
  const invoice = {
    findFirst: jest.fn().mockResolvedValue(makeInvoice()),
    create: jest.fn(),
    createMany: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    delete: jest.fn(),
    deleteMany: jest.fn(),
  };
  const tenant = {
    findFirst: jest.fn().mockResolvedValue({ id: 'tenant-a' }),
  };
  const comprobanteContable = {
    findMany: jest.fn().mockResolvedValue([makeVoucher()]),
    create: jest.fn(),
    createMany: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    delete: jest.fn(),
    deleteMany: jest.fn(),
  };
  const facturaElectronica = {
    findMany: jest.fn().mockResolvedValue([]),
    create: jest.fn(),
    createMany: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    delete: jest.fn(),
    deleteMany: jest.fn(),
  };
  const customerReceipt = { findMany: jest.fn().mockResolvedValue([]) };
  const rangoNumeracionElectronica = {
    findMany: jest.fn().mockResolvedValue([]),
    update: jest.fn(),
  };
  const electronicInvoicePreparationCurrent = {
    findMany: jest.fn().mockResolvedValue([]),
  };
  const prisma = {
    tenant,
    invoice,
    comprobanteContable,
    facturaElectronica,
    customerReceipt,
    rangoNumeracionElectronica,
    electronicInvoicePreparationCurrent,
  };
  const execute = jest.fn(
    (work: (client: never, context: typeof tenantContext) => unknown) =>
      work(prisma as never, context),
  );
  const service = new ElectronicInvoicePreflightService({ execute } as never);

  return {
    service,
    execute,
    prisma,
    tenant,
    invoice,
    comprobanteContable,
    facturaElectronica,
    customerReceipt,
    rangoNumeracionElectronica,
    electronicInvoicePreparationCurrent,
  };
}

function allWriteMethods(f: ReturnType<typeof fixture>) {
  return [
    f.invoice.create,
    f.invoice.createMany,
    f.invoice.update,
    f.invoice.updateMany,
    f.invoice.delete,
    f.invoice.deleteMany,
    f.comprobanteContable.create,
    f.comprobanteContable.createMany,
    f.comprobanteContable.update,
    f.comprobanteContable.updateMany,
    f.comprobanteContable.delete,
    f.comprobanteContable.deleteMany,
    f.facturaElectronica.create,
    f.facturaElectronica.createMany,
    f.facturaElectronica.update,
    f.facturaElectronica.updateMany,
    f.facturaElectronica.delete,
    f.facturaElectronica.deleteMany,
    f.rangoNumeracionElectronica.update,
  ];
}

describe('ElectronicInvoicePreflightService', () => {
  it('passes local source and ledger checks without authorizing issuance', async () => {
    const f = fixture();

    const result = await f.service.evaluateBillingInvoice('invoice-a');

    expect(result.evaluation).toBe('LOCAL_CHECKS_PASSED');
    expect(result.commercial).toEqual({ status: 'ELIGIBLE', blockers: [] });
    expect(result.accounting).toEqual({ status: 'COHERENT', blockers: [] });
    expect(result.fiscal).toEqual({ status: 'NO_CONFLICTS', conflicts: [] });
    expect(f.electronicInvoicePreparationCurrent.findMany).toHaveBeenCalledWith(
      {
        where: { tenantId: 'tenant-a', billingInvoiceId: 'invoice-a' },
        select: { environment: true, currentDraftId: true },
      },
    );
    expect(result.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
    expect(result.pendingFiscalConditions).toContain(
      'DIAN_TAX_RULES_NOT_APPROVED',
    );
    expect(result.pendingOperationalConditions).toContain(
      'MATIAS_CONTRACT_AND_SANDBOX_NOT_VERIFIED',
    );
    expect(
      allWriteMethods(f).every((method) => method.mock.calls.length === 0),
    ).toBe(true);
  });

  it.each([
    [InvoiceStatus.DRAFT, 'SOURCE_STATUS_DRAFT'],
    [InvoiceStatus.CANCELLED, 'SOURCE_STATUS_CANCELLED'],
  ] as const)('blocks an invoice in status %s', async (status, blocker) => {
    const f = fixture();
    f.invoice.findFirst.mockResolvedValue(makeInvoice({ status }));

    const result = await f.service.evaluateBillingInvoice('invoice-a');

    expect(result.commercial.status).toBe('BLOCKED');
    expect(result.commercial.blockers).toContain(blocker);
    expect(result.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
  });

  it.each([
    ['unexpected source line', [makePreparationDraftLine('other-line')]],
    [
      'outdated line source hash',
      [makePreparationDraftLine('line-a', 'b'.repeat(64))],
    ],
    [
      'missing source snapshot',
      [{ id: 'fiscal-line-a', productoSnapshot: null }],
    ],
    [
      'duplicate source line',
      [makePreparationDraftLine(), makePreparationDraftLine()],
    ],
  ])(
    'keeps a marked draft blocked with an invalid %s identity',
    async (_name, lines) => {
      const f = fixture();
      f.facturaElectronica.findMany.mockResolvedValue([
        {
          id: 'draft-a',
          tenantId: 'tenant-a',
          billingInvoiceId: 'invoice-a',
          estado: EstadoFacturaElectronica.BORRADOR,
          ambientePreparacion: 'PRODUCCION',
          versionBorradorPreparacion: 'electronic-invoice-preparation-draft/v3',
          hashOrigenPreparacion: 'a'.repeat(64),
          hashContextoPreparacion: 'b'.repeat(64),
          lineasBorradorEsperadas: 1,
          lineas: lines,
          transmisiones: [],
        } as never,
      ]);
      const result = await f.service.evaluateBillingInvoice('invoice-a', {
        environment: 'PRODUCCION',
        billingSnapshotHash: 'a'.repeat(64),
        preparationHash: 'b'.repeat(64),
      });

      expect(result.fiscal.conflicts).toContain(
        'FISCAL_DOCUMENT_HISTORY_REQUIRES_REVIEW',
      );
    },
  );

  it('does not treat a legacy untagged BORRADOR as the new editable preparation draft', async () => {
    const f = fixture();
    f.facturaElectronica.findMany.mockResolvedValue([
      {
        tenantId: 'tenant-a',
        billingInvoiceId: 'invoice-a',
        estado: EstadoFacturaElectronica.BORRADOR,
        ambientePreparacion: null,
        versionBorradorPreparacion: null,
        hashOrigenPreparacion: null,
        hashContextoPreparacion: null,
        lineas: [makePreparationDraftLine()],
        transmisiones: [],
      } as never,
    ]);

    const result = await f.service.evaluateBillingInvoice('invoice-a');

    expect(result.fiscal).toEqual({
      status: 'REQUIRES_REVIEW',
      conflicts: ['FISCAL_DOCUMENT_HISTORY_REQUIRES_REVIEW'],
    });
  });

  it.each([
    ['HABILITACION', 'PRODUCCION'],
    ['PRODUCCION', 'HABILITACION'],
  ])(
    'ignores a complete draft in %s while evaluating %s',
    async (storedEnvironment, requestedEnvironment) => {
      const f = fixture();
      f.facturaElectronica.findMany.mockResolvedValue([
        {
          id: 'draft-a',
          tenantId: 'tenant-a',
          billingInvoiceId: 'invoice-a',
          estado: EstadoFacturaElectronica.BORRADOR,
          prefijo: null,
          numero: null,
          fechaEmision: null,
          rangoNumeracionId: null,
          cufe: null,
          ambientePreparacion: storedEnvironment,
          versionBorradorPreparacion: 'electronic-invoice-preparation-draft/v3',
          hashOrigenPreparacion: 'a'.repeat(64),
          hashContextoPreparacion: 'b'.repeat(64),
          lineasBorradorEsperadas: 1,
          lineas: [makePreparationDraftLine()],
          preparationRevisionEvents: [],
          transiciones: [],
          transmisiones: [],
        } as never,
      ]);
      f.electronicInvoicePreparationCurrent.findMany.mockResolvedValue([
        { environment: storedEnvironment, currentDraftId: 'draft-a' },
      ]);

      const result = await f.service.evaluateBillingInvoice('invoice-a', {
        environment: requestedEnvironment as 'HABILITACION' | 'PRODUCCION',
        billingSnapshotHash: 'a'.repeat(64),
        preparationHash: 'c'.repeat(64),
      });

      expect(result.fiscal).toEqual({ status: 'NO_CONFLICTS', conflicts: [] });
      expect(result.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
    },
  );

  it.each([
    ['different Billing snapshot hash', 'b'.repeat(64), 'b'.repeat(64)],
    ['invalid Billing snapshot hash', 'not-a-hash', 'b'.repeat(64)],
    [
      'different preparation hash in same environment',
      'a'.repeat(64),
      'c'.repeat(64),
    ],
    [
      'invalid preparation hash in same environment',
      'a'.repeat(64),
      'not-a-hash',
    ],
  ])(
    'does not exempt a same-environment draft with %s',
    async (_name, billingSnapshotHash, preparationHash) => {
      const f = fixture();
      f.facturaElectronica.findMany.mockResolvedValue([
        {
          tenantId: 'tenant-a',
          billingInvoiceId: 'invoice-a',
          estado: EstadoFacturaElectronica.BORRADOR,
          ambientePreparacion: 'PRODUCCION',
          versionBorradorPreparacion: 'electronic-invoice-preparation-draft/v3',
          hashOrigenPreparacion: 'a'.repeat(64),
          hashContextoPreparacion: 'b'.repeat(64),
          lineasBorradorEsperadas: 1,
          lineas: [makePreparationDraftLine()],
          transmisiones: [],
        } as never,
      ]);

      const result = await f.service.evaluateBillingInvoice('invoice-a', {
        environment: 'PRODUCCION',
        billingSnapshotHash,
        preparationHash,
      });

      expect(result.fiscal.conflicts).toContain(
        'FISCAL_DOCUMENT_HISTORY_REQUIRES_REVIEW',
      );
    },
  );

  it('keeps a marked draft blocked if it has any transmission history', async () => {
    const f = fixture();
    f.facturaElectronica.findMany.mockResolvedValue([
      {
        tenantId: 'tenant-a',
        billingInvoiceId: 'invoice-a',
        estado: EstadoFacturaElectronica.BORRADOR,
        ambientePreparacion: 'PRODUCCION',
        versionBorradorPreparacion: 'electronic-invoice-preparation-draft/v3',
        hashOrigenPreparacion: 'a'.repeat(64),
        hashContextoPreparacion: 'b'.repeat(64),
        lineasBorradorEsperadas: 1,
        lineas: [{ id: 'line-a' }],
        transmisiones: [{ intentos: [] }],
      } as never,
    ]);

    const result = await f.service.evaluateBillingInvoice('invoice-a');

    expect(result.fiscal).toMatchObject({
      status: 'REQUIRES_REVIEW',
      conflicts: ['FISCAL_DOCUMENT_HISTORY_REQUIRES_REVIEW'],
    });
  });

  it('does not distinguish a missing invoice from a cross-tenant reference', async () => {
    const f = fixture();
    f.invoice.findFirst.mockResolvedValue(null);

    await expect(
      f.service.evaluateBillingInvoice('foreign-invoice'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(f.invoice.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'foreign-invoice', tenantId: 'tenant-a' },
      }),
    );
    expect(f.comprobanteContable.findMany).not.toHaveBeenCalled();
    expect(f.facturaElectronica.findMany).not.toHaveBeenCalled();
  });

  it('requires the existing admin role for this internal fiscal evaluation', async () => {
    const f = fixture({ ...tenantContext, rol: 'COLABORADOR' });

    await expect(
      f.service.evaluateBillingInvoice('invoice-a'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(f.invoice.findFirst).not.toHaveBeenCalled();
  });

  it('blocks an inactive tenant before reading its invoice or ledger', async () => {
    const f = fixture();
    f.tenant.findFirst.mockResolvedValue(null);

    await expect(f.service.evaluateBillingInvoice('invoice-a')).rejects.toThrow(
      'inactiva o no disponible',
    );
    expect(f.tenant.findFirst).toHaveBeenCalledWith({
      where: { id: 'tenant-a', activo: true },
      select: { id: true },
    });
    expect(f.invoice.findFirst).not.toHaveBeenCalled();
    expect(f.comprobanteContable.findMany).not.toHaveBeenCalled();
  });

  it('rejects an invoice returned outside the active tenant context', async () => {
    const f = fixture();
    f.invoice.findFirst.mockResolvedValue(
      makeInvoice({ tenantId: 'tenant-b' }),
    );

    await expect(
      f.service.evaluateBillingInvoice('invoice-a'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('reports a missing Ledger voucher and scopes the lookup to tenant and origin', async () => {
    const f = fixture();
    f.comprobanteContable.findMany.mockResolvedValue([]);

    const result = await f.service.evaluateBillingInvoice('invoice-a');

    expect(result.accounting.blockers).toContain('LEDGER_VOUCHER_MISSING');
    expect(f.comprobanteContable.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'tenant-a',
          origenTipo: 'BILLING_INVOICE',
          origenId: 'invoice-a',
          origenEvento: 'ISSUED',
        },
      }),
    );
  });

  it('blocks an unexpected cross-tenant or mismatched-origin Ledger result', async () => {
    const f = fixture();
    f.comprobanteContable.findMany.mockResolvedValue([
      makeVoucher({ tenantId: 'tenant-b', origenId: 'other-invoice' }) as never,
    ]);

    const result = await f.service.evaluateBillingInvoice('invoice-a');

    expect(result.accounting.blockers).toContain(
      'LEDGER_VOUCHER_ORIGIN_MISMATCH',
    );
    expect(JSON.stringify(result)).not.toContain('tenant-b');
  });

  it('blocks duplicate origin vouchers', async () => {
    const f = fixture();
    f.comprobanteContable.findMany.mockResolvedValue([
      makeVoucher() as never,
      makeVoucher({ id: 'voucher-b' }) as never,
    ]);

    const result = await f.service.evaluateBillingInvoice('invoice-a');

    expect(result.accounting.blockers).toContain('LEDGER_VOUCHER_DUPLICATE');
  });

  it('blocks unposted and reversed vouchers', async () => {
    const f = fixture();
    f.comprobanteContable.findMany.mockResolvedValue([
      makeVoucher({
        estado: EstadoComprobante.ANULADO,
        reversos: [{ id: 'reversal-a' }],
      }),
    ]);

    const result = await f.service.evaluateBillingInvoice('invoice-a');

    expect(result.accounting.blockers).toContain('LEDGER_VOUCHER_NOT_POSTED');
    expect(result.accounting.blockers).toContain('LEDGER_VOUCHER_REVERSED');
  });

  it('compares Ledger totals with exact decimal arithmetic', async () => {
    const f = fixture();
    f.comprobanteContable.findMany.mockResolvedValue([
      makeVoucher({
        totalDebito: new Prisma.Decimal('119.01'),
        totalCredito: new Prisma.Decimal('119.00'),
      }),
    ]);

    const result = await f.service.evaluateBillingInvoice('invoice-a');

    expect(result.accounting.blockers).toContain('LEDGER_VOUCHER_UNBALANCED');
    expect(result.accounting.blockers).toContain(
      'LEDGER_VOUCHER_AMOUNT_MISMATCH',
    );
  });

  it('blocks incomplete identity and line tax snapshots', async () => {
    const f = fixture();
    f.invoice.findFirst.mockResolvedValue(
      makeInvoice({
        customerNitSnapshot: null,
        items: [
          {
            subtotal: new Prisma.Decimal('100.00'),
            porcentajeImpuesto: null,
            valorImpuesto: null,
          },
        ],
      }),
    );

    const result = await f.service.evaluateBillingInvoice('invoice-a');

    expect(result.commercial.blockers).toContain(
      'SOURCE_IDENTITY_SNAPSHOT_INCOMPLETE',
    );
    expect(result.commercial.blockers).toContain(
      'SOURCE_LINE_TAX_SNAPSHOT_INCOMPLETE',
    );
  });

  it('blocks frozen source totals that do not reconcile', async () => {
    const f = fixture();
    f.invoice.findFirst.mockResolvedValue(
      makeInvoice({ total: new Prisma.Decimal('120.00') }),
    );

    const result = await f.service.evaluateBillingInvoice('invoice-a');

    expect(result.commercial.blockers).toContain('SOURCE_TOTALS_INCONSISTENT');
  });

  it.each([
    [EstadoFacturaElectronica.ACEPTADA, 'FISCAL_DOCUMENT_ALREADY_ACCEPTED'],
    [EstadoFacturaElectronica.EN_TRANSMISION, 'FISCAL_TRANSMISSION_ACTIVE'],
    [
      EstadoFacturaElectronica.PENDIENTE_CONCILIACION,
      'FISCAL_RECONCILIATION_PENDING',
    ],
    [
      EstadoFacturaElectronica.RECHAZADA,
      'FISCAL_REJECTION_HISTORY_REQUIRES_REVIEW',
    ],
  ] as const)('blocks existing fiscal state %s', async (estado, conflict) => {
    const f = fixture();
    f.facturaElectronica.findMany.mockResolvedValue([
      {
        tenantId: 'tenant-a',
        billingInvoiceId: 'invoice-a',
        estado,
        transmisiones: [],
      } as never,
    ]);

    const result = await f.service.evaluateBillingInvoice('invoice-a');

    expect(result.fiscal.status).toBe('REQUIRES_REVIEW');
    expect(result.fiscal.conflicts).toContain(conflict);
    expect(result.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
  });

  it('flags an ambiguous provider result without treating rejection as permission', async () => {
    const f = fixture();
    f.facturaElectronica.findMany.mockResolvedValue([
      {
        tenantId: 'tenant-a',
        billingInvoiceId: 'invoice-a',
        estado: EstadoFacturaElectronica.PENDIENTE_CONCILIACION,
        transmisiones: [
          {
            intentos: [
              {
                resultado: {
                  estado: EstadoResultadoIntentoFacturaElectronica.DESCONOCIDO,
                },
              },
            ],
          },
        ],
      } as never,
    ]);

    const result = await f.service.evaluateBillingInvoice('invoice-a');

    expect(result.fiscal.conflicts).toContain('FISCAL_OUTCOME_AMBIGUOUS');
    expect(result.fiscal.conflicts).toContain('FISCAL_RECONCILIATION_PENDING');
    expect(result.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
  });

  it('blocks a fiscal tenant/source mismatch without exposing the returned values', async () => {
    const f = fixture();
    f.facturaElectronica.findMany.mockResolvedValue([
      {
        tenantId: 'tenant-b',
        billingInvoiceId: 'foreign-invoice',
        estado: EstadoFacturaElectronica.ACEPTADA,
        transmisiones: [],
      } as never,
    ]);

    const result = await f.service.evaluateBillingInvoice('invoice-a');

    expect(result.fiscal.conflicts).toEqual(['FISCAL_TENANT_ORIGIN_MISMATCH']);
    expect(JSON.stringify(result)).not.toContain('tenant-b');
    expect(JSON.stringify(result)).not.toContain('foreign-invoice');
  });

  it('does not use subsequent receipts to change invoice eligibility or fiscal payment terms', async () => {
    const f = fixture();
    f.customerReceipt.findMany.mockResolvedValue([{ total: '0.01' }]);
    const before = await f.service.evaluateBillingInvoice('invoice-a');
    f.customerReceipt.findMany.mockResolvedValue([{ total: '119.00' }]);
    const after = await f.service.evaluateBillingInvoice('invoice-a');

    expect(after.commercial).toEqual(before.commercial);
    expect(after.accounting).toEqual(before.accounting);
    expect(after.pendingFiscalConditions).toEqual(
      before.pendingFiscalConditions,
    );
    expect(f.customerReceipt.findMany).not.toHaveBeenCalled();
  });

  it('does not query or mutate numbering, and does not expose an emission route', async () => {
    const f = fixture();

    await f.service.evaluateBillingInvoice('invoice-a');

    expect(f.rangoNumeracionElectronica.findMany).not.toHaveBeenCalled();
    expect(f.rangoNumeracionElectronica.update).not.toHaveBeenCalled();
    expect(f.facturaElectronica.create).not.toHaveBeenCalled();
    expect(f.comprobanteContable.create).not.toHaveBeenCalled();
    expect(f.invoice.update).not.toHaveBeenCalled();
    expect(f.execute).toHaveBeenCalledTimes(1);
  });
});
