import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { InvoiceStatus, Prisma, UserRole } from '@prisma/client';
import { ElectronicInvoicePaymentDeclarationService } from './electronic-invoice-payment-declaration.service';

const tenantContext = {
  tenantId: 'tenant-a',
  userId: 'admin-a',
  rol: UserRole.ADMIN,
  email: 'admin@example.test',
};

function dto(overrides: Record<string, unknown> = {}) {
  return {
    paymentForm: 'CONTADO' as const,
    paymentMeans: 'CASH' as const,
    expectedRevision: 0,
    idempotencyKey: '3efc66dc-f5e1-42ba-9df4-c9b926c85bfa',
    attestsTermsAtSale: true as const,
    ...overrides,
  };
}

function objectContaining<T extends Record<string, unknown>>(value: T): T {
  return expect.objectContaining(value) as T;
}

function makeFixture(
  options: { role?: UserRole; invoice?: unknown; prior?: unknown } = {},
) {
  const declaration = {
    id: 'payment-declaration-1',
    tenantId: 'tenant-a',
    billingInvoiceId: 'invoice-a',
    revision: 1,
    paymentForm: 'CONTADO',
    paymentDueDate: null,
    paymentMeans: 'CASH',
    otherPaymentMeansDescription: null,
    source: 'ADMIN_ATTESTATION_OF_SALE_TERMS',
    legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
    technicalReferenceVersion: 'FEV_1.9',
    attestedTerms: true,
    actorId: 'admin-a',
    actorType: 'HUMAN',
    idempotencyKey: '3efc66dc-f5e1-42ba-9df4-c9b926c85bfa',
    createdAt: new Date('2026-12-03T15:00:00.000Z'),
  };
  const prisma = {
    $queryRaw: jest.fn().mockResolvedValue([{ id: 'invoice-a' }]),
    invoice: {
      findFirst: jest
        .fn()
        .mockResolvedValue(
          options.invoice ?? { id: 'invoice-a', status: InvoiceStatus.ISSUED },
        ),
    },
    electronicInvoicePaymentDeclaration: {
      findUnique: jest.fn().mockResolvedValue(options.prior ?? null),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ ...declaration, ...data }),
      ),
    },
  };
  const execute = jest.fn(
    async (
      work: (
        client: typeof prisma,
        context: Omit<typeof tenantContext, 'rol'> & { rol: UserRole },
      ) => Promise<unknown>,
    ) =>
      work(prisma, { ...tenantContext, rol: options.role ?? UserRole.ADMIN }),
  );
  const audit = { log: jest.fn().mockResolvedValue(undefined) };
  const service = new ElectronicInvoicePaymentDeclarationService(
    { execute } as never,
    audit as never,
  );

  return { service, prisma, execute, audit, declaration };
}

describe('ElectronicInvoicePaymentDeclarationService', () => {
  it('records only an administrator attestation, without touching receipts, Billing amounts, or Ledger', async () => {
    const f = makeFixture();

    const result = await f.service.record('admin-a', 'invoice-a', dto());

    expect(f.execute).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
    expect(f.prisma.$queryRaw).toHaveBeenCalled();
    expect(f.prisma.invoice.findFirst).toHaveBeenCalledWith({
      where: { id: 'invoice-a', tenantId: 'tenant-a' },
      select: { id: true, status: true },
    });
    expect(
      f.prisma.electronicInvoicePaymentDeclaration.create,
    ).toHaveBeenCalledWith({
      data: objectContaining({
        tenantId: 'tenant-a',
        billingInvoiceId: 'invoice-a',
        revision: 1,
        paymentForm: 'CONTADO',
        paymentDueDate: null,
        paymentMeans: 'CASH',
        otherPaymentMeansDescription: null,
        source: 'ADMIN_ATTESTATION_OF_SALE_TERMS',
        legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
        technicalReferenceVersion: 'FEV_1.9',
        actorId: 'admin-a',
        actorType: 'HUMAN',
        attestedTerms: true,
      }),
    });
    expect(f.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ELECTRONIC_INVOICE_PAYMENT_TERMS_DECLARED',
        tenantId: 'tenant-a',
        userId: 'admin-a',
      }),
      f.prisma,
    );
    expect(f.prisma).not.toHaveProperty('customerReceipt');
    expect(f.prisma).not.toHaveProperty('ledgerEntry');
    expect(result).toMatchObject({
      billingInvoiceId: 'invoice-a',
      revision: 1,
      paymentForm: 'CONTADO',
      paymentDueDate: null,
      paymentMeans: 'CASH',
      attestedTermsAtSale: true,
      idempotentReplay: false,
    });
  });

  it('captures an explicit administrator declaration while Billing remains a draft', async () => {
    const f = makeFixture({
      invoice: { id: 'invoice-a', status: InvoiceStatus.DRAFT },
    });

    const result = await f.service.recordBeforeIssue(
      'admin-a',
      'invoice-a',
      dto(),
    );

    expect(f.execute).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
    expect(
      f.prisma.electronicInvoicePaymentDeclaration.create,
    ).toHaveBeenCalledWith({
      data: objectContaining({
        tenantId: 'tenant-a',
        billingInvoiceId: 'invoice-a',
        source: 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS',
        revision: 1,
        paymentForm: 'CONTADO',
        paymentMeans: 'CASH',
        actorId: 'admin-a',
        actorType: 'HUMAN',
        attestedTerms: true,
      }),
    });
    expect(f.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ELECTRONIC_INVOICE_PAYMENT_TERMS_CAPTURED_PRE_ISSUE',
        metadata: objectContaining({
          captureStage: 'BEFORE_BILLING_ISSUE',
          source: 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS',
        }),
      }),
      f.prisma,
    );
    expect(result).toMatchObject({
      source: 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS',
      captureStage: 'BEFORE_BILLING_ISSUE',
      attestedTermsAtSale: true,
      idempotentReplay: false,
    });
    expect(result.capturedAt).toBe(result.declaredAt);
    expect(f.prisma).not.toHaveProperty('customerReceipt');
    expect(f.prisma).not.toHaveProperty('ledgerEntry');
  });

  it('does not allow pre-issue capture after the internal Billing issue transition', async () => {
    const f = makeFixture({
      invoice: { id: 'invoice-a', status: InvoiceStatus.ISSUED },
    });

    await expect(
      f.service.recordBeforeIssue('admin-a', 'invoice-a', dto()),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(
      f.prisma.electronicInvoicePaymentDeclaration.create,
    ).not.toHaveBeenCalled();
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('reads only the current tenant pre-issue declaration', async () => {
    const f = makeFixture();
    f.prisma.electronicInvoicePaymentDeclaration.findFirst.mockResolvedValue({
      ...f.declaration,
      source: 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS',
    });

    const result = await f.service.findBeforeIssue('invoice-a');

    expect(f.prisma.invoice.findFirst).toHaveBeenCalledWith({
      where: { id: 'invoice-a', tenantId: 'tenant-a' },
      select: { id: true },
    });
    expect(
      f.prisma.electronicInvoicePaymentDeclaration.findFirst,
    ).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant-a',
        billingInvoiceId: 'invoice-a',
        source: 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS',
      },
      orderBy: { revision: 'desc' },
    });
    expect(result).toMatchObject({
      source: 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS',
      captureStage: 'BEFORE_BILLING_ISSUE',
    });
  });

  it('returns null when a tenant-owned invoice has no pre-issue declaration', async () => {
    const f = makeFixture();

    await expect(f.service.findBeforeIssue('invoice-a')).resolves.toBeNull();

    expect(f.prisma.invoice.findFirst).toHaveBeenCalledWith({
      where: { id: 'invoice-a', tenantId: 'tenant-a' },
      select: { id: true },
    });
    expect(
      f.prisma.electronicInvoicePaymentDeclaration.findFirst,
    ).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant-a',
        billingInvoiceId: 'invoice-a',
        source: 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS',
      },
      orderBy: { revision: 'desc' },
    });
  });

  it('returns no pre-issue declaration without revealing a cross-tenant invoice', async () => {
    const f = makeFixture();
    f.prisma.invoice.findFirst.mockResolvedValue(null);

    await expect(
      f.service.findBeforeIssue('invoice-from-b'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(
      f.prisma.electronicInvoicePaymentDeclaration.findFirst,
    ).not.toHaveBeenCalled();
  });

  it.each([
    ['cash', 'CASH'],
    ['credit card', 'CREDIT_CARD'],
    ['debit card', 'DEBIT_CARD'],
    ['electronic transfer', 'ELECTRONIC_TRANSFER'],
  ])(
    'records the statutory payment-means declaration for %s',
    async (_label, paymentMeans) => {
      const f = makeFixture();
      const result = await f.service.record(
        'admin-a',
        'invoice-a',
        dto({ paymentMeans }),
      );

      expect(
        f.prisma.electronicInvoicePaymentDeclaration.create,
      ).toHaveBeenCalledWith({
        data: objectContaining({
          paymentMeans,
          otherPaymentMeansDescription: null,
        }),
      });
      expect(result.paymentMeans).toBe(paymentMeans);
      expect(f.audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: objectContaining({ paymentMeans }),
        }),
        f.prisma,
      );
    },
  );

  it('requires a description for another statutory payment means and does not treat it as a DIAN code', async () => {
    const f = makeFixture();
    const result = await f.service.record(
      'admin-a',
      'invoice-a',
      dto({
        paymentMeans: 'OTHER',
        otherPaymentMeansDescription: 'Compensación acordada',
      }),
    );

    expect(
      f.prisma.electronicInvoicePaymentDeclaration.create,
    ).toHaveBeenCalledWith({
      data: objectContaining({
        paymentMeans: 'OTHER',
        otherPaymentMeansDescription: 'Compensación acordada',
      }),
    });
    expect(result).toMatchObject({
      paymentMeans: 'OTHER',
      otherPaymentMeansDescription: 'Compensación acordada',
      technicalPaymentMeansCode: null,
    });
    expect(result.idempotentReplay).toBe(false);
  });

  it('does not collect a payment means for credit declarations', async () => {
    const f = makeFixture();
    const result = await f.service.record(
      'admin-a',
      'invoice-a',
      dto({
        paymentForm: 'CREDITO',
        paymentDueDate: '2026-12-20',
        paymentMeans: undefined,
      }),
    );

    expect(
      f.prisma.electronicInvoicePaymentDeclaration.create,
    ).toHaveBeenCalledWith({
      data: objectContaining({
        paymentForm: 'CREDITO',
        paymentMeans: null,
        otherPaymentMeansDescription: null,
      }),
    });
    expect(result.paymentMeans).toBeNull();
  });

  it('requires an explicitly declared due date for credit and never fills it from Billing', async () => {
    const f = makeFixture();
    const credit = dto({
      paymentForm: 'CREDITO',
      paymentDueDate: '2026-12-20',
      paymentMeans: undefined,
    });

    const result = await f.service.record('admin-a', 'invoice-a', credit);

    expect(
      f.prisma.electronicInvoicePaymentDeclaration.create,
    ).toHaveBeenCalledWith({
      data: objectContaining({
        paymentForm: 'CREDITO',
        paymentDueDate: new Date('2026-12-20T00:00:00.000Z'),
      }),
    });
    expect(result.paymentDueDate).toBe('2026-12-20');
  });

  it.each([
    ['credit without a due date', { paymentForm: 'CREDITO' }],
    [
      'cash with a credit due date',
      { paymentForm: 'CONTADO', paymentDueDate: '2026-12-20' },
    ],
    [
      'invalid calendar date',
      { paymentForm: 'CREDITO', paymentDueDate: '2026-02-30' },
    ],
    [
      'timestamp instead of calendar date',
      { paymentForm: 'CREDITO', paymentDueDate: '2026-12-20T00:00:00Z' },
    ],
    ['cash without a means declaration', { paymentMeans: undefined }],
    ['unknown means declaration', { paymentMeans: 'CHECK' }],
    [
      'credit with a means declaration',
      {
        paymentForm: 'CREDITO',
        paymentDueDate: '2026-12-20',
        paymentMeans: 'CASH',
      },
    ],
    ['other means without a description', { paymentMeans: 'OTHER' }],
    [
      'a description for a non-other means',
      { paymentMeans: 'CASH', otherPaymentMeansDescription: 'cash' },
    ],
    [
      'blank other means description',
      { paymentMeans: 'OTHER', otherPaymentMeansDescription: '   ' },
    ],
  ])('rejects %s before opening a transaction', async (_label, override) => {
    const f = makeFixture();
    await expect(
      f.service.record('admin-a', 'invoice-a', dto(override)),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(f.execute).not.toHaveBeenCalled();
  });

  it('rejects non-admin actors before accessing tenant records', async () => {
    const f = makeFixture({ role: UserRole.OPERADOR });
    await expect(
      f.service.record('operator-a', 'invoice-a', dto()),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(f.prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('does not reveal whether a source invoice is absent or belongs to another tenant', async () => {
    const f = makeFixture();
    f.prisma.$queryRaw.mockResolvedValue([]);
    await expect(
      f.service.record('admin-a', 'invoice-from-b', dto()),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(f.prisma.invoice.findFirst).not.toHaveBeenCalled();
    expect(
      f.prisma.electronicInvoicePaymentDeclaration.create,
    ).not.toHaveBeenCalled();
  });

  it.each([
    ['draft', InvoiceStatus.DRAFT],
    ['cancelled', InvoiceStatus.CANCELLED],
  ])('rejects a %s Billing invoice', async (_label, status) => {
    const f = makeFixture({ invoice: { id: 'invoice-a', status } });
    await expect(
      f.service.record('admin-a', 'invoice-a', dto()),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(
      f.prisma.electronicInvoicePaymentDeclaration.create,
    ).not.toHaveBeenCalled();
  });

  it('uses expected revision and returns only an exact idempotent replay', async () => {
    const f = makeFixture({ prior: null });
    f.prisma.electronicInvoicePaymentDeclaration.findFirst.mockResolvedValue({
      revision: 1,
    });
    await expect(
      f.service.record('admin-a', 'invoice-a', dto({ expectedRevision: 0 })),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(
      f.prisma.electronicInvoicePaymentDeclaration.create,
    ).not.toHaveBeenCalled();

    const replay = makeFixture({ prior: makeFixture().declaration });
    await expect(
      replay.service.record('admin-a', 'invoice-a', dto()),
    ).resolves.toMatchObject({ idempotentReplay: true, revision: 1 });
    expect(
      replay.prisma.electronicInvoicePaymentDeclaration.create,
    ).not.toHaveBeenCalled();
    expect(replay.audit.log).not.toHaveBeenCalled();
  });

  it('rejects a reused idempotency key when actor or declared terms differ', async () => {
    const f = makeFixture({ prior: makeFixture().declaration });
    await expect(
      f.service.record('other-admin', 'invoice-a', dto()),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      f.service.record(
        'admin-a',
        'invoice-a',
        dto({ paymentMeans: 'DEBIT_CARD' }),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(
      f.prisma.electronicInvoicePaymentDeclaration.create,
    ).not.toHaveBeenCalled();
  });

  it('maps a serializable transaction race to a recoverable conflict', async () => {
    const f = makeFixture();
    f.execute.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('write conflict', {
        code: 'P2034',
        clientVersion: '6.19.3',
      }),
    );
    await expect(
      f.service.record('admin-a', 'invoice-a', dto()),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
