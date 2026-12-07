import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  ProductTaxDeclarationComponentKind,
  ProductTaxReferenceSystem,
  UserRole,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { CreateProductTaxDeclarationDto } from './dto/create-product-tax-declaration.dto';
import { computeProductTaxDeclarationContentHash } from './product-tax-declaration-content-hash';
import { ProductTaxDeclarationService } from './product-tax-declaration.service';

describe('ProductTaxDeclarationService', () => {
  function firstMockCall<T extends readonly unknown[]>(calls: unknown): T {
    if (!Array.isArray(calls) || !Array.isArray(calls[0])) {
      throw new Error('Expected the mock to have a recorded call.');
    }
    return calls[0] as unknown as T;
  }

  const tenantContext: {
    tenantId: string;
    userId: string;
    rol: UserRole;
    email: string;
  } = {
    tenantId: 'tenant-a',
    userId: 'admin-a',
    rol: UserRole.ADMIN,
    email: 'admin@example.test',
  };
  const tx = {
    $queryRaw: jest.fn(),
    productService: { findFirst: jest.fn() },
    productTaxDeclaration: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
    },
  };
  const tenantPrisma = {
    execute: jest.fn(
      (work: (client: typeof tx, context: typeof tenantContext) => unknown) =>
        work(tx, tenantContext),
    ),
  };
  const audit = { log: jest.fn() };
  const capabilities = {
    require: jest.fn().mockResolvedValue('authority-grant-a'),
    has: jest.fn().mockResolvedValue(false),
  };
  const service = new ProductTaxDeclarationService(
    tenantPrisma as unknown as TenantPrismaService,
    audit as unknown as AuditService,
    capabilities as never,
  );

  const dto: CreateProductTaxDeclarationDto = {
    idempotencyKey: 'b8c1a299-52bf-4460-a836-c208bc134aa1',
    declaredEffectiveFrom: '2026-01-01',
    declaredEffectiveTo: '2026-12-31',
    components: [
      {
        componentKind: ProductTaxDeclarationComponentKind.TAX_REFERENCE,
        referenceSystem: ProductTaxReferenceSystem.DIAN,
        referenceCode: ' 01 ',
        referenceLabelSnapshot: ' IVA ',
        sourceLabel: ' Caja DIAN ',
        sourceVersion: ' v1.9 ',
        sourceReference: ' https://example.test/ref ',
        declaredRate: 19,
      },
    ],
  };

  function storedDeclaration(version = 1, declaredRate = '19.0000') {
    return {
      id: `declaration-${version}`,
      version,
      contentHash: 'a'.repeat(64),
      status: 'PENDING_REVIEW' as const,
      declaredEffectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
      declaredEffectiveTo: new Date('2026-12-31T00:00:00.000Z'),
      createdAt: new Date('2026-12-04T10:00:00.000Z'),
      productServiceId: 'product-a',
      actorId: 'admin-a',
      components: [
        {
          position: 0,
          componentKind: 'TAX_REFERENCE',
          referenceSystem: 'DIAN',
          referenceCode: '01',
          referenceLabelSnapshot: 'IVA',
          sourceLabel: 'Caja DIAN',
          sourceVersion: 'v1.9',
          sourceReference: 'https://example.test/ref',
          declaredRate: new Prisma.Decimal(declaredRate),
        },
      ],
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    tx.$queryRaw.mockResolvedValue([{ id: 'product-a' }]);
    tx.productService.findFirst.mockResolvedValue({ id: 'product-a' });
    tx.productTaxDeclaration.findMany.mockResolvedValue([]);
    tx.productTaxDeclaration.findUnique.mockResolvedValue(null);
    tx.productTaxDeclaration.findFirst.mockResolvedValue(null);
    tx.productTaxDeclaration.create.mockResolvedValue(storedDeclaration());
    audit.log.mockResolvedValue({ id: 'event-a' });
    capabilities.require.mockResolvedValue('authority-grant-a');
    capabilities.has.mockResolvedValue(false);
    tenantPrisma.execute.mockImplementation((work) => work(tx, tenantContext));
  });

  it('creates a versioned pending proposal and passes the same transaction to audit', async () => {
    const expectedContentHash = computeProductTaxDeclarationContentHash({
      tenantId: 'tenant-a',
      productServiceId: 'product-a',
      version: 1,
      actorId: 'admin-a',
      declaredEffectiveFrom: dto.declaredEffectiveFrom?.trim() || null,
      declaredEffectiveTo: dto.declaredEffectiveTo?.trim() || null,
      components: dto.components.map((component, position) => ({
        position,
        componentKind: component.componentKind,
        referenceSystem: component.referenceSystem,
        referenceCode: component.referenceCode.trim(),
        referenceLabelSnapshot: component.referenceLabelSnapshot.trim(),
        sourceLabel: component.sourceLabel.trim(),
        sourceVersion: component.sourceVersion?.trim() || null,
        sourceReference: component.sourceReference?.trim() || null,
        declaredRate:
          component.declaredRate === undefined ||
          component.declaredRate === null
            ? null
            : new Prisma.Decimal(component.declaredRate).toFixed(4),
      })),
    });
    tx.productTaxDeclaration.create.mockResolvedValueOnce({
      ...storedDeclaration(),
      contentHash: expectedContentHash,
    });
    const result = await service.create('admin-a', 'product-a', dto);

    expect(result).toMatchObject({
      id: 'declaration-1',
      version: 1,
      status: 'PENDING_REVIEW',
      components: [
        {
          referenceSystem: 'DIAN',
          referenceCode: '01',
          referenceLabelSnapshot: 'IVA',
          sourceLabel: 'Caja DIAN',
          sourceVersion: 'v1.9',
          declaredRate: '19.0000',
        },
      ],
    });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    const [lockSql, lockedProductId, lockedTenantId] = firstMockCall<
      [TemplateStringsArray, string, string]
    >(tx.$queryRaw.mock.calls);
    expect(lockSql.join('')).toContain('"tenantId" =');
    expect(lockSql.join('')).toContain('FOR UPDATE');
    expect(lockedProductId).toBe('product-a');
    expect(lockedTenantId).toBe('tenant-a');
    expect(tx.productTaxDeclaration.create).toHaveBeenCalledTimes(1);
    const [createArgs] = firstMockCall<
      [
        {
          data: {
            tenantId: string;
            productServiceId: string;
            version: number;
            contentHash: string;
            actorId: string;
            idempotencyKey: string;
            status?: string;
            components: {
              create: Array<{
                position: number;
                referenceCode: string;
                declaredRate: Prisma.Decimal;
              }>;
            };
          };
        },
      ]
    >(tx.productTaxDeclaration.create.mock.calls);
    const createInput = createArgs;
    expect(createInput.data).toMatchObject({
      tenantId: 'tenant-a',
      productServiceId: 'product-a',
      version: 1,
      actorId: 'admin-a',
      idempotencyKey: dto.idempotencyKey,
      components: { create: [{ position: 0, referenceCode: '01' }] },
    });
    expect(createInput.data).not.toHaveProperty('status');
    expect(createInput.data.components.create[0]?.declaredRate.toFixed(4)).toBe(
      '19.0000',
    );
    expect(createInput.data.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(createInput.data.contentHash).toBe(expectedContentHash);
    expect(result.contentHash).toBe(expectedContentHash);
    const [auditEvent, auditTransaction] = firstMockCall<
      [Record<string, unknown>, unknown]
    >(audit.log.mock.calls);
    expect(auditEvent).toMatchObject({
      tenantId: 'tenant-a',
      userId: 'admin-a',
      action: 'PRODUCT_TAX_DECLARATION_PROPOSED',
      entityId: 'declaration-1',
      metadata: {
        productServiceId: 'product-a',
        version: 1,
        status: 'PENDING_REVIEW',
        componentCount: 1,
        contentHash: createInput.data.contentHash,
      },
    });
    expect(auditTransaction).toBe(tx);
  });

  it('serializes new versions on the product row without selecting a declaration', async () => {
    tx.productTaxDeclaration.findFirst.mockResolvedValue({ version: 4 });
    tx.productTaxDeclaration.create.mockResolvedValue(storedDeclaration(5));

    const result = await service.create('admin-a', 'product-a', dto);

    expect(result.version).toBe(5);
    expect(result.status).toBe('PENDING_REVIEW');
    const [createArgs] = firstMockCall<[{ data: Record<string, unknown> }]>(
      tx.productTaxDeclaration.create.mock.calls,
    );
    expect(createArgs.data).not.toHaveProperty('productService');
    expect('update' in tx.productService).toBe(false);
  });

  it('preserves an explicitly declared zero rate as zero instead of null', async () => {
    const zeroRateDeclaration = {
      ...dto,
      idempotencyKey: '2e05d7bb-4233-4c4f-88f8-0310fdb98c84',
      components: [{ ...dto.components[0], declaredRate: 0 }],
    };
    tx.productTaxDeclaration.create.mockResolvedValue(
      storedDeclaration(1, '0.0000'),
    );

    const result = await service.create(
      'admin-a',
      'product-a',
      zeroRateDeclaration,
    );

    expect(result.components[0]?.declaredRate).toBe('0.0000');
    const [createArgs] = firstMockCall<
      [
        {
          data: {
            components: {
              create: Array<{ declaredRate: Prisma.Decimal | null }>;
            };
          };
        },
      ]
    >(tx.productTaxDeclaration.create.mock.calls);
    expect(createArgs.data.components.create[0]?.declaredRate?.toFixed(4)).toBe(
      '0.0000',
    );
  });

  it('returns an identical idempotent replay without a second audit event', async () => {
    tx.productTaxDeclaration.findUnique.mockResolvedValue(storedDeclaration());

    const result = await service.create('admin-a', 'product-a', dto);

    expect(result.idempotentReplay).toBe(true);
    expect(tx.productTaxDeclaration.create).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('rejects reusing an idempotency key with a different declaration', async () => {
    tx.productTaxDeclaration.findUnique.mockResolvedValue(storedDeclaration());
    const changed = {
      ...dto,
      components: [{ ...dto.components[0], referenceCode: '02' }],
    };

    await expect(
      service.create('admin-a', 'product-a', changed),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.productTaxDeclaration.create).not.toHaveBeenCalled();
  });

  it('does not treat ADMIN as tenant-scoped tax authority', async () => {
    capabilities.require.mockRejectedValueOnce(new ForbiddenException());

    await expect(
      service.create('admin-a', 'product-a', dto),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(tx.productTaxDeclaration.create).not.toHaveBeenCalled();
  });

  it('does not resolve a product from another tenant', async () => {
    tx.$queryRaw.mockResolvedValue([]);

    await expect(
      service.create('admin-a', 'other-product', dto),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.productTaxDeclaration.create).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('rejects a reversed declared validity period before opening persistence', async () => {
    await expect(
      service.create('admin-a', 'product-a', {
        ...dto,
        declaredEffectiveFrom: '2026-12-31',
        declaredEffectiveTo: '2026-01-01',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tenantPrisma.execute).not.toHaveBeenCalled();
  });

  it('does not audit a proposal when persistence fails', async () => {
    tx.productTaxDeclaration.create.mockRejectedValue(
      new Error('database failure'),
    );

    await expect(service.create('admin-a', 'product-a', dto)).rejects.toThrow(
      'database failure',
    );
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('lists only declarations for the authenticated tenant and product', async () => {
    tx.productTaxDeclaration.findMany.mockResolvedValue([storedDeclaration()]);

    const result = await service.list('product-a');

    expect(tx.productService.findFirst).toHaveBeenCalledWith({
      where: { id: 'product-a', tenantId: 'tenant-a' },
      select: { id: true },
    });
    expect(tx.productTaxDeclaration.findMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-a', productServiceId: 'product-a' },
      orderBy: [{ version: 'desc' }],
      include: {
        components: { orderBy: { position: 'asc' } },
        decisions: { orderBy: { sequence: 'asc' } },
      },
    });
    expect(result).toHaveLength(1);
    expect(result[0]).not.toHaveProperty('tenantId');
    expect(result[0]).not.toHaveProperty('actorId');
  });
});
