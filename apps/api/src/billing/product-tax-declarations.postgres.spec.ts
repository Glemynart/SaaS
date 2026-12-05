import { randomUUID } from 'node:crypto';
import {
  InvoiceStatus,
  Prisma,
  PrismaClient,
  ProductTaxDeclarationComponentKind,
  ProductTaxReferenceSystem,
  UserRole,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertDisposableDatabaseUrl } from '../config/disposable-database-url';
import { PrismaService } from '../prisma/prisma.service';
import { TenantContextBoundary } from '../tenant-context/tenant-context.boundary';
import { TenantContextService } from '../tenant-context/tenant-context.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { CreateProductTaxDeclarationDto } from './dto/create-product-tax-declaration.dto';
import { ProductTaxDeclarationService } from './product-tax-declaration.service';

const suffix = randomUUID().replaceAll('-', '');
const tenantA = `tax-proposal-a-${suffix}`;
const tenantB = `tax-proposal-b-${suffix}`;
const adminA = `tax-proposal-admin-a-${suffix}`;
const operatorA = `tax-proposal-operator-a-${suffix}`;
const adminB = `tax-proposal-admin-b-${suffix}`;
const productA = `tax-proposal-product-a-${suffix}`;
const productB = `tax-proposal-product-b-${suffix}`;
const versionRaceProduct = `tax-proposal-version-race-${suffix}`;
const idempotencyRaceProduct = `tax-proposal-idempotency-race-${suffix}`;
const auditFailureProduct = `tax-proposal-audit-failure-${suffix}`;
const customerA = `tax-proposal-customer-${suffix}`;
const invoiceA = `tax-proposal-invoice-${suffix}`;
const runtimeRole = process.env.H2_RUNTIME_ROLE ?? 'saas_ci_runtime';
const adminUrl = process.env.H2_ADMIN_DATABASE_URL;
const hasIsolatedRuntimeConfig = Boolean(
  adminUrl && process.env.H2_RUNTIME_ROLE,
);

if (hasIsolatedRuntimeConfig) {
  assertDisposableDatabaseUrl(process.env.DATABASE_URL, 'DATABASE_URL');
  assertDisposableDatabaseUrl(adminUrl, 'H2_ADMIN_DATABASE_URL');
}

const admin = adminUrl
  ? new PrismaClient({ datasources: { db: { url: adminUrl } } })
  : new PrismaClient();
const runtime = new PrismaService();
const tenantContext = new TenantContextService();
const tenantPrisma = new TenantPrismaService(
  runtime,
  new TenantContextBoundary(tenantContext),
);
const audit = new AuditService(runtime, tenantPrisma, tenantContext);
const service = new ProductTaxDeclarationService(tenantPrisma, audit);

function tenantData(id: string, nit: string) {
  return {
    id,
    nombre: `Synthetic tax proposal ${id}`,
    nit,
    digitoVerif: '1',
    razonSocial: `Synthetic tax proposal ${id}`,
  };
}

function userData(id: string, tenantId: string, role: UserRole) {
  return {
    id,
    tenantId,
    email: `${id}@example.test`,
    passwordHash: 'synthetic-test-placeholder',
    nombre: 'Synthetic',
    apellido: 'Tax reviewer fixture',
    rol: role,
  };
}

function productData(id: string, tenantId: string, nombre: string) {
  return {
    id,
    tenantId,
    nombre,
    precio: new Prisma.Decimal('100.00'),
    impuesto: new Prisma.Decimal('19.00'),
  };
}

function proposal(
  idempotencyKey = randomUUID(),
  code = '01',
): CreateProductTaxDeclarationDto {
  return {
    idempotencyKey,
    declaredEffectiveFrom: '2026-12-01',
    components: [
      {
        componentKind: ProductTaxDeclarationComponentKind.TAX_REFERENCE,
        referenceSystem: ProductTaxReferenceSystem.DIAN,
        referenceCode: code,
        referenceLabelSnapshot: 'IVA candidato sintético',
        sourceLabel: 'DIAN Toolbox snapshot, candidate only',
        sourceVersion: '1.9-candidate',
        sourceReference: 'workbook:synthetic-fixture',
        declaredRate: 0,
      },
      {
        componentKind:
          ProductTaxDeclarationComponentKind.CLASSIFICATION_REFERENCE,
        referenceSystem: ProductTaxReferenceSystem.INTERNAL,
        referenceCode: 'SYNTHETIC-CLASS',
        referenceLabelSnapshot: 'Clasificación sintética',
        sourceLabel: 'Synthetic fixture',
        declaredRate: 19,
      },
    ],
  };
}

function inTenant<T>(
  tenantId: string,
  userId: string,
  role: UserRole,
  callback: () => Promise<T>,
): Promise<T> {
  return tenantContext.run(
    {
      tenantId,
      userId,
      rol: role,
      email: `${userId}@example.test`,
    },
    callback,
  );
}

const describeWithIsolatedRuntime = hasIsolatedRuntimeConfig
  ? describe
  : describe.skip;

describeWithIsolatedRuntime(
  'Product tax declarations PostgreSQL integration',
  () => {
    beforeAll(async () => {
      await Promise.all([admin.$connect(), runtime.$connect()]);

      const bootstrapIdentity = await admin.$queryRaw<
        { current_user: string; rolcanlogin: boolean; rolsuper: boolean }[]
      >`
      SELECT current_user,
             role.rolcanlogin,
             role.rolsuper
      FROM pg_catalog.pg_roles AS role
      WHERE role.rolname = current_user
    `;
      expect(bootstrapIdentity).toEqual([
        { current_user: 'postgres', rolcanlogin: true, rolsuper: true },
      ]);

      await admin.tenant.createMany({
        data: [
          tenantData(tenantA, `9${suffix.slice(0, 9)}`),
          tenantData(tenantB, `8${suffix.slice(0, 9)}`),
        ],
      });
      await admin.user.createMany({
        data: [
          userData(adminA, tenantA, UserRole.ADMIN),
          userData(operatorA, tenantA, UserRole.OPERADOR),
          userData(adminB, tenantB, UserRole.ADMIN),
        ],
      });
      await admin.productService.createMany({
        data: [
          productData(productA, tenantA, 'Producto candidato A'),
          productData(productB, tenantB, 'Producto candidato B'),
          productData(
            versionRaceProduct,
            tenantA,
            'Producto carrera de versiones',
          ),
          productData(
            idempotencyRaceProduct,
            tenantA,
            'Producto carrera idempotente',
          ),
          productData(auditFailureProduct, tenantA, 'Producto para rollback'),
        ],
      });
      await admin.customer.create({
        data: {
          id: customerA,
          tenantId: tenantA,
          razonSocial: 'Cliente sintético',
          nit: `7${suffix.slice(0, 9)}`,
        },
      });
      await admin.invoice.create({
        data: {
          id: invoiceA,
          tenantId: tenantA,
          customerId: customerA,
          numero: `TAX-${suffix.slice(0, 12)}`,
          subtotal: new Prisma.Decimal('100.00'),
          impuestos: new Prisma.Decimal('19.00'),
          total: new Prisma.Decimal('119.00'),
          status: InvoiceStatus.DRAFT,
        },
      });
      await admin.invoiceItem.create({
        data: {
          invoiceId: invoiceA,
          productServiceId: productA,
          descripcion: 'Línea histórica sintética',
          cantidad: new Prisma.Decimal('1.000'),
          valorUnitario: new Prisma.Decimal('100.00'),
          subtotal: new Prisma.Decimal('100.00'),
          porcentajeImpuesto: new Prisma.Decimal('19.00'),
          valorImpuesto: new Prisma.Decimal('19.00'),
        },
      });
    });

    afterAll(async () => {
      await Promise.all([admin.$disconnect(), runtime.$disconnect()]);
    });

    it('uses a real runtime login with least-privilege table and database grants', async () => {
      const identity = await runtime.$queryRaw<
        {
          current_user: string;
          rolsuper: boolean;
          rolcreatedb: boolean;
          rolcreaterole: boolean;
          rolinherit: boolean;
          rolreplication: boolean;
          rolbypassrls: boolean;
          can_select_proposals: boolean;
          can_insert_proposals: boolean;
          can_update_proposals: boolean;
          can_delete_proposals: boolean;
          can_select_migrations: boolean;
          can_create_schema: boolean;
          can_create_database: boolean;
          can_create_temp_table: boolean;
          memberships: number;
        }[]
      >`
      SELECT current_user,
             role.rolsuper,
             role.rolcreatedb,
             role.rolcreaterole,
             role.rolinherit,
             role.rolreplication,
             role.rolbypassrls,
             has_table_privilege(current_user, 'public.product_tax_declarations', 'SELECT') AS can_select_proposals,
             has_table_privilege(current_user, 'public.product_tax_declarations', 'INSERT') AS can_insert_proposals,
             has_table_privilege(current_user, 'public.product_tax_declarations', 'UPDATE') AS can_update_proposals,
             has_table_privilege(current_user, 'public.product_tax_declarations', 'DELETE') AS can_delete_proposals,
             has_table_privilege(current_user, 'public._prisma_migrations', 'SELECT') AS can_select_migrations,
             has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_schema,
             has_database_privilege(current_user, current_database(), 'CREATE') AS can_create_database,
             has_database_privilege(current_user, current_database(), 'TEMP') AS can_create_temp_table,
             (SELECT count(*)::int FROM pg_catalog.pg_auth_members AS membership
              WHERE membership.member = role.oid) AS memberships
      FROM pg_catalog.pg_roles AS role
      WHERE role.rolname = current_user
    `;

      expect(identity).toEqual([
        {
          current_user: runtimeRole,
          rolsuper: false,
          rolcreatedb: false,
          rolcreaterole: false,
          rolinherit: false,
          rolreplication: false,
          rolbypassrls: false,
          can_select_proposals: true,
          can_insert_proposals: true,
          can_update_proposals: false,
          can_delete_proposals: false,
          can_select_migrations: false,
          can_create_schema: false,
          can_create_database: false,
          can_create_temp_table: false,
          memberships: 0,
        },
      ]);

      const rls = await admin.$queryRaw<
        { relrowsecurity: boolean; relforcerowsecurity: boolean }[]
      >`
      SELECT relrowsecurity, relforcerowsecurity
      FROM pg_catalog.pg_class
      WHERE oid = 'public.product_tax_declarations'::regclass
    `;
      expect(rls).toEqual([
        { relrowsecurity: true, relforcerowsecurity: true },
      ]);

      await expect(
        runtime.$executeRaw`CREATE TABLE public.tax_proposal_runtime_probe (id integer)`,
      ).rejects.toThrow();
      await expect(
        runtime.$executeRaw`CREATE TEMP TABLE tax_proposal_runtime_temp_probe (id integer)`,
      ).rejects.toThrow();
      await expect(
        runtime.$executeRaw`CREATE ROLE tax_proposal_runtime_probe NOLOGIN`,
      ).rejects.toThrow();
    });

    it('persists multi-component proposals as pending, preserving zero and writing one audit event', async () => {
      const input = proposal();
      const beforeAudit = await admin.auditLog.count({
        where: {
          tenantId: tenantA,
          action: 'PRODUCT_TAX_DECLARATION_PROPOSED',
        },
      });

      const result = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
        service.create(adminA, productA, input),
      );

      expect(result).toMatchObject({
        version: 1,
        status: 'PENDING_REVIEW',
        components: [
          { position: 0, referenceCode: '01', declaredRate: '0.0000' },
          {
            position: 1,
            referenceCode: 'SYNTHETIC-CLASS',
            declaredRate: '19.0000',
          },
        ],
      });
      expect(result).not.toHaveProperty('tenantId');
      expect(result).not.toHaveProperty('actorId');

      const [stored, auditAfter] = await Promise.all([
        admin.productTaxDeclaration.findUniqueOrThrow({
          where: { id: result.id },
          include: { components: { orderBy: { position: 'asc' } } },
        }),
        admin.auditLog.count({
          where: {
            tenantId: tenantA,
            action: 'PRODUCT_TAX_DECLARATION_PROPOSED',
          },
        }),
      ]);
      expect(stored.status).toBe('PENDING_REVIEW');
      expect(stored.contentHash).toBe(result.contentHash);
      expect(stored.contentHash).toMatch(/^[a-f0-9]{64}$/);
      expect(stored.components[0]?.declaredRate?.toFixed(4)).toBe('0.0000');
      expect(auditAfter).toBe(beforeAudit + 1);
      await expect(
        admin.auditLog.findFirstOrThrow({
          where: {
            entityId: result.id,
            action: 'PRODUCT_TAX_DECLARATION_PROPOSED',
          },
          select: { tenantId: true, actorId: true, actorKind: true },
        }),
      ).resolves.toEqual({
        tenantId: tenantA,
        actorId: adminA,
        actorKind: 'HUMAN',
      });
    });

    it('enforces tenant visibility and ADMIN-only access through the real RLS transaction', async () => {
      const created = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
        service.create(adminA, productA, proposal()),
      );

      await expect(
        inTenant(tenantB, adminB, UserRole.ADMIN, () => service.list(productA)),
      ).rejects.toThrow('Producto no encontrado');
      await expect(
        inTenant(tenantB, adminB, UserRole.ADMIN, () =>
          tenantPrisma.execute(async (tx) =>
            tx.productTaxDeclaration.findMany({
              where: { id: created.id },
            }),
          ),
        ),
      ).resolves.toEqual([]);
      await expect(
        inTenant(tenantA, operatorA, UserRole.OPERADOR, () =>
          service.list(productA),
        ),
      ).rejects.toThrow('Solo un administrador');
      await expect(
        inTenant(tenantA, operatorA, UserRole.OPERADOR, () =>
          service.create(operatorA, productA, proposal()),
        ),
      ).rejects.toThrow('Solo un administrador');
    });

    it('rejects a runtime insert that forges another tenant despite a signed current-tenant context', async () => {
      await expect(
        inTenant(tenantA, adminA, UserRole.ADMIN, () =>
          tenantPrisma.execute((tx) =>
            tx.productTaxDeclaration.create({
              data: {
                id: randomUUID(),
                tenantId: tenantB,
                productServiceId: productA,
                version: 1,
                actorId: adminA,
                idempotencyKey: randomUUID(),
              },
            }),
          ),
        ),
      ).rejects.toThrow();
      await expect(
        admin.productTaxDeclaration.count({ where: { tenantId: tenantB } }),
      ).resolves.toBe(0);
    });

    it('returns identical retries and rejects idempotency-key reuse for changed content', async () => {
      const key = randomUUID();
      const input = proposal(key);
      const first = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
        service.create(adminA, productA, input),
      );
      const auditCount = await admin.auditLog.count({
        where: {
          entityId: first.id,
          action: 'PRODUCT_TAX_DECLARATION_PROPOSED',
        },
      });

      const retry = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
        service.create(adminA, productA, input),
      );
      expect(retry).toMatchObject({
        id: first.id,
        version: first.version,
        idempotentReplay: true,
      });
      await expect(
        inTenant(tenantA, adminA, UserRole.ADMIN, () =>
          service.create(adminA, productA, proposal(key, '02')),
        ),
      ).rejects.toThrow('La clave de idempotencia ya se utilizó');
      await expect(
        admin.auditLog.count({
          where: {
            entityId: first.id,
            action: 'PRODUCT_TAX_DECLARATION_PROPOSED',
          },
        }),
      ).resolves.toBe(auditCount);
    });

    it('serializes concurrent different requests into distinct versions', async () => {
      const [first, second] = await Promise.all([
        inTenant(tenantA, adminA, UserRole.ADMIN, () =>
          service.create(adminA, versionRaceProduct, proposal()),
        ),
        inTenant(tenantA, adminA, UserRole.ADMIN, () =>
          service.create(adminA, versionRaceProduct, proposal()),
        ),
      ]);
      expect(first.id).not.toBe(second.id);
      expect(new Set([first.version, second.version])).toEqual(new Set([1, 2]));
      await expect(
        admin.productTaxDeclaration.count({
          where: { tenantId: tenantA, productServiceId: versionRaceProduct },
        }),
      ).resolves.toBe(2);
    });

    it('serializes same-key concurrent retries without duplicate declaration or audit', async () => {
      const sameKey = randomUUID();
      const sameInput = proposal(sameKey);
      const before = await admin.auditLog.count({
        where: {
          tenantId: tenantA,
          action: 'PRODUCT_TAX_DECLARATION_PROPOSED',
        },
      });
      const [first, retry] = await Promise.all([
        inTenant(tenantA, adminA, UserRole.ADMIN, () =>
          service.create(adminA, idempotencyRaceProduct, sameInput),
        ),
        inTenant(tenantA, adminA, UserRole.ADMIN, () =>
          service.create(adminA, idempotencyRaceProduct, sameInput),
        ),
      ]);
      expect(first.id).toBe(retry.id);
      expect(first.version).toBe(1);
      expect(
        [first.idempotentReplay, retry.idempotentReplay].filter(Boolean),
      ).toHaveLength(1);
      await expect(
        admin.auditLog.count({
          where: {
            tenantId: tenantA,
            action: 'PRODUCT_TAX_DECLARATION_PROPOSED',
          },
        }),
      ).resolves.toBe(before + 1);
    });

    it('rolls back both proposal and audit when audit fails after its real PostgreSQL append', async () => {
      const input = proposal();
      const declarationsBefore = await admin.productTaxDeclaration.count({
        where: { tenantId: tenantA, productServiceId: auditFailureProduct },
      });
      const auditBefore = await admin.auditLog.count({
        where: {
          tenantId: tenantA,
          action: 'PRODUCT_TAX_DECLARATION_PROPOSED',
        },
      });
      const originalLog = audit.log.bind(audit);
      const auditSpy = jest
        .spyOn(audit, 'log')
        .mockImplementationOnce(async (params, tx) => {
          await originalLog(params, tx);
          throw new Error('synthetic failure after transactional audit append');
        });

      try {
        await expect(
          inTenant(tenantA, adminA, UserRole.ADMIN, () =>
            service.create(adminA, auditFailureProduct, input),
          ),
        ).rejects.toThrow('synthetic failure after transactional audit append');
      } finally {
        auditSpy.mockRestore();
      }

      await expect(
        admin.productTaxDeclaration.count({
          where: { tenantId: tenantA, productServiceId: auditFailureProduct },
        }),
      ).resolves.toBe(declarationsBefore);
      await expect(
        admin.auditLog.count({
          where: {
            tenantId: tenantA,
            action: 'PRODUCT_TAX_DECLARATION_PROPOSED',
          },
        }),
      ).resolves.toBe(auditBefore);
    });

    it('rejects cross-tenant references and database-level mutation of append-only rows', async () => {
      await expect(
        admin.productTaxDeclaration.create({
          data: {
            id: randomUUID(),
            tenantId: tenantA,
            productServiceId: productB,
            version: 1,
            actorId: adminA,
            idempotencyKey: randomUUID(),
          },
        }),
      ).rejects.toMatchObject({ code: 'P2003' });

      const created = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
        service.create(adminA, productA, proposal()),
      );
      const component =
        await admin.productTaxDeclarationComponent.findFirstOrThrow({
          where: { declarationId: created.id, tenantId: tenantA },
        });
      await expect(
        admin.$executeRaw`
        UPDATE public.product_tax_declarations
        SET status = 'PENDING_REVIEW'
        WHERE id = ${created.id}
      `,
      ).rejects.toThrow('Product tax declarations are append-only');
      await expect(
        admin.$executeRaw`
        UPDATE public.product_tax_declarations
        SET "contentHash" = repeat('0', 64)
        WHERE id = ${created.id}
      `,
      ).rejects.toThrow('Product tax declarations are append-only');
      await expect(
        admin.$executeRaw`
        DELETE FROM public.product_tax_declaration_components
        WHERE id = ${component.id}
      `,
      ).rejects.toThrow('Product tax declarations are append-only');
    });

    it('rejects adding components to a committed declaration with the runtime login', async () => {
      const created = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
        service.create(adminA, productA, proposal()),
      );

      await expect(
        inTenant(tenantA, adminA, UserRole.ADMIN, () =>
          tenantPrisma.execute((tx) =>
            tx.productTaxDeclarationComponent.create({
              data: {
                id: randomUUID(),
                tenantId: tenantA,
                declarationId: created.id,
                position: 99,
                componentKind:
                  ProductTaxDeclarationComponentKind.OTHER_REFERENCE,
                referenceSystem: ProductTaxReferenceSystem.OTHER,
                referenceCode: 'LATE-APPEND',
                referenceLabelSnapshot: 'Late append regression',
                sourceLabel: 'Synthetic PostgreSQL regression',
              },
            }),
          ),
        ),
      ).rejects.toThrow(
        'Product tax declaration components must be inserted with their declaration',
      );

      await expect(
        admin.productTaxDeclarationComponent.count({
          where: { tenantId: tenantA, declarationId: created.id },
        }),
      ).resolves.toBe(2);
    });

    it('does not apply pending proposals retroactively or change Billing, Ledger, or numbering', async () => {
      const before = {
        invoice: await admin.invoice.findUniqueOrThrow({
          where: { id: invoiceA },
          select: {
            status: true,
            subtotal: true,
            impuestos: true,
            total: true,
          },
        }),
        line: await admin.invoiceItem.findFirstOrThrow({
          where: { invoiceId: invoiceA },
          select: {
            porcentajeImpuesto: true,
            valorImpuesto: true,
            subtotal: true,
          },
        }),
        vouchers: await admin.comprobanteContable.count({
          where: { tenantId: tenantA },
        }),
        movements: await admin.movimientoContable.count({
          where: { tenantId: tenantA },
        }),
        ranges: await admin.rangoNumeracionElectronica.count({
          where: { tenantId: tenantA },
        }),
        electronicInvoices: await admin.facturaElectronica.count({
          where: { tenantId: tenantA },
        }),
      };

      await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
        service.create(adminA, productA, proposal()),
      );

      const [
        product,
        invoice,
        line,
        vouchers,
        movements,
        ranges,
        electronicInvoices,
      ] = await Promise.all([
        admin.productService.findUniqueOrThrow({ where: { id: productA } }),
        admin.invoice.findUniqueOrThrow({
          where: { id: invoiceA },
          select: {
            status: true,
            subtotal: true,
            impuestos: true,
            total: true,
          },
        }),
        admin.invoiceItem.findFirstOrThrow({
          where: { invoiceId: invoiceA },
          select: {
            porcentajeImpuesto: true,
            valorImpuesto: true,
            subtotal: true,
          },
        }),
        admin.comprobanteContable.count({ where: { tenantId: tenantA } }),
        admin.movimientoContable.count({ where: { tenantId: tenantA } }),
        admin.rangoNumeracionElectronica.count({
          where: { tenantId: tenantA },
        }),
        admin.facturaElectronica.count({ where: { tenantId: tenantA } }),
      ]);

      expect(product.impuesto.toFixed(2)).toBe('19.00');
      expect(invoice).toEqual(before.invoice);
      expect(line).toEqual(before.line);
      expect({ vouchers, movements, ranges, electronicInvoices }).toEqual({
        vouchers: before.vouchers,
        movements: before.movements,
        ranges: before.ranges,
        electronicInvoices: before.electronicInvoices,
      });
    });
  },
);
