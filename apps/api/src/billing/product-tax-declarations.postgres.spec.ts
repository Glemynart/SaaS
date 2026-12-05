import { randomUUID } from 'node:crypto';
import {
  InvoiceStatus,
  Prisma,
  PrismaClient,
  ProductTaxDecisionAction,
  ProductTaxDeclarationComponentKind,
  ProductTaxReferenceSystem,
  TaxAuthorityCapability,
  TaxAuthorityEvidenceKind,
  UserRole,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertDisposableDatabaseUrl } from '../config/disposable-database-url';
import { PrismaService } from '../prisma/prisma.service';
import { TenantContextBoundary } from '../tenant-context/tenant-context.boundary';
import { TenantContextService } from '../tenant-context/tenant-context.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { CreateProductTaxDeclarationDto } from './dto/create-product-tax-declaration.dto';
import { ProductTaxReviewService } from './product-tax-review.service';
import { ProductTaxDeclarationService } from './product-tax-declaration.service';
import { TaxAuthorityCapabilityService } from './tax-authority-capability.service';
import { TaxAuthorityDelegationService } from './tax-authority-delegation.service';
import { FiscalTaxTreatmentService } from '../electronic-invoicing/fiscal-tax-treatment.service';
import { ApplyFiscalTaxTreatmentDto } from '../electronic-invoicing/dto/apply-fiscal-tax-treatment.dto';

const suffix = randomUUID().replaceAll('-', '');
const tenantA = `tax-proposal-a-${suffix}`;
const tenantB = `tax-proposal-b-${suffix}`;
const adminA = `tax-proposal-admin-a-${suffix}`;
const operatorA = `tax-proposal-operator-a-${suffix}`;
const reviewerA = `tax-proposal-reviewer-a-${suffix}`;
const adminB = `tax-proposal-admin-b-${suffix}`;
const productA = `tax-proposal-product-a-${suffix}`;
const productB = `tax-proposal-product-b-${suffix}`;
const versionRaceProduct = `tax-proposal-version-race-${suffix}`;
const idempotencyRaceProduct = `tax-proposal-idempotency-race-${suffix}`;
const auditFailureProduct = `tax-proposal-audit-failure-${suffix}`;
const authorSelfReviewProduct = `tax-proposal-self-review-${suffix}`;
const legacyHashProduct = `tax-proposal-legacy-hash-${suffix}`;
const tamperedHashProduct = `tax-proposal-tampered-hash-${suffix}`;
const customerA = `tax-proposal-customer-${suffix}`;
const invoiceA = `tax-proposal-invoice-${suffix}`;
const runtimeRole = process.env.H2_RUNTIME_ROLE ?? 'saas_ci_runtime';
const adminUrl = process.env.H2_ADMIN_DATABASE_URL;
const hasIsolatedRuntimeConfig = Boolean(
  adminUrl && process.env.H2_RUNTIME_ROLE,
);
const hasPartialRuntimeConfig = Boolean(
  adminUrl !== undefined || process.env.H2_RUNTIME_ROLE !== undefined,
);

if (hasPartialRuntimeConfig && !hasIsolatedRuntimeConfig) {
  throw new Error(
    'PostgreSQL authority tests require both H2_ADMIN_DATABASE_URL and H2_RUNTIME_ROLE.',
  );
}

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
const capabilities = new TaxAuthorityCapabilityService();
const service = new ProductTaxDeclarationService(
  tenantPrisma,
  audit,
  capabilities,
);
const review = new ProductTaxReviewService(tenantPrisma, capabilities, audit);
const delegations = new TaxAuthorityDelegationService(
  tenantPrisma,
  capabilities,
  audit,
);
const fiscalTreatments = new FiscalTaxTreatmentService(
  tenantPrisma,
  capabilities,
  audit,
);
let rootGrantA: string;
let reviewerGrantA: string;
let applicabilityEvidenceId: string;
let designationA: string;
let electronicInvoiceA: string;
let electronicInvoiceLineA: string;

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
    await admin.user.createMany({
      data: [
        userData(adminA, tenantA, UserRole.ADMIN),
        userData(operatorA, tenantA, UserRole.OPERADOR),
        userData(reviewerA, tenantA, UserRole.OPERADOR),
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
        productData(
          authorSelfReviewProduct,
          tenantA,
          'Producto para auto-revisión',
        ),
        productData(legacyHashProduct, tenantA, 'Proposal legacy hash fixture'),
        productData(
          tamperedHashProduct,
          tenantA,
          'Proposal altered hash fixture',
        ),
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

    const authorityEvidence = await admin.taxAuthorityEvidence.create({
      data: {
        tenantId: tenantA,
        kind: TaxAuthorityEvidenceKind.AUTHORITY_DESIGNATION,
        objectKey: `tenants/${tenantA}/tax-authority/synthetic/authority-${suffix}.pdf`,
        sha256: 'a'.repeat(64),
        sourceLabel: 'Synthetic company designation fixture',
        sourceReference: 'fixture:authority-designation',
        recordedByUserId: operatorA,
      },
    });
    const designation = await admin.taxAuthorityDesignation.create({
      data: {
        tenantId: tenantA,
        subjectUserId: adminA,
        verifiedByUserId: operatorA,
        evidenceId: authorityEvidence.id,
        scope: { capabilities: Object.values(TaxAuthorityCapability) },
        validFrom: new Date('2026-12-01T00:00:00.000Z'),
        validUntil: new Date('2027-12-31T00:00:00.000Z'),
      },
    });
    designationA = designation.id;
    const rootGrant = await admin.taxCapabilityGrant.create({
      data: {
        tenantId: tenantA,
        granteeUserId: adminA,
        createdByUserId: operatorA,
        sourceDesignationId: designation.id,
        parentGrantId: null,
        authorityEvidenceId: null,
        reason: 'Synthetic test-only root designation grant',
        idempotencyKey: randomUUID(),
        validFrom: new Date('2026-12-01T00:00:00.000Z'),
        validUntil: new Date('2027-12-31T00:00:00.000Z'),
      },
      select: { id: true },
    });
    rootGrantA = rootGrant.id;
    await admin.taxCapabilityGrantCapability.createMany({
      data: Object.values(TaxAuthorityCapability)
        .filter(
          (capability) =>
            capability !== TaxAuthorityCapability.SELF_REVIEW_EXCEPTION,
        )
        .map((capability) => ({
          tenantId: tenantA,
          grantId: rootGrant.id,
          capability,
        })),
    });

    const applicabilityEvidence = await admin.taxAuthorityEvidence.create({
      data: {
        tenantId: tenantA,
        kind: TaxAuthorityEvidenceKind.TAX_APPLICABILITY,
        objectKey: `tenants/${tenantA}/tax-authority/synthetic/applicability-${suffix}.pdf`,
        sha256: 'b'.repeat(64),
        sourceLabel: 'Synthetic tax applicability fixture',
        sourceReference: 'fixture:tax-applicability',
        recordedByUserId: operatorA,
      },
    });
    applicabilityEvidenceId = applicabilityEvidence.id;

    const delegated = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
      delegations.delegate(adminA, {
        idempotencyKey: randomUUID(),
        granteeUserId: reviewerA,
        sourceGrantId: rootGrantA,
        capabilities: [
          TaxAuthorityCapability.CONSULT_PROPOSALS,
          TaxAuthorityCapability.REVIEW_PROPOSALS,
          TaxAuthorityCapability.APPROVE_PROPOSALS,
          TaxAuthorityCapability.REJECT_PROPOSALS,
          TaxAuthorityCapability.REVOKE_DECISIONS,
          TaxAuthorityCapability.SUPERSEDE_DECISIONS,
          TaxAuthorityCapability.APPLY_TREATMENT,
        ],
        reason:
          'Synthetic reviewer grant for isolated PostgreSQL integration tests',
        validFrom: '2026-12-01',
        validUntil: '2027-12-31',
      }),
    );
    reviewerGrantA = delegated.id;

    const electronicInvoice = await admin.facturaElectronica.create({
      data: { tenantId: tenantA, estado: 'BORRADOR' },
      select: { id: true },
    });
    electronicInvoiceA = electronicInvoice.id;
    const electronicInvoiceLine = await admin.lineaFacturaElectronica.create({
      data: {
        tenantId: tenantA,
        facturaElectronicaId: electronicInvoice.id,
        productServiceId: productA,
        productoSnapshot: { name: 'Synthetic product A' },
        descripcion: 'Synthetic fiscal snapshot line',
        unidad: '94',
        cantidad: new Prisma.Decimal('1.000'),
        valorUnitario: new Prisma.Decimal('100.00'),
        descuento: new Prisma.Decimal('0.00'),
        porcentajeImpuesto: new Prisma.Decimal('19.00'),
        subtotal: new Prisma.Decimal('100.00'),
        impuestos: new Prisma.Decimal('19.00'),
        total: new Prisma.Decimal('119.00'),
      },
      select: { id: true },
    });
    electronicInvoiceLineA = electronicInvoiceLine.id;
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

    const helperPrivileges = await admin.$queryRaw<
      { publicCanExecute: boolean; runtimeCanExecute: boolean }[]
    >`
      SELECT
        EXISTS (
          SELECT 1
            FROM pg_catalog.pg_proc fn
            JOIN pg_catalog.pg_namespace ns ON ns.oid = fn.pronamespace
            CROSS JOIN LATERAL pg_catalog.aclexplode(
              COALESCE(fn.proacl, pg_catalog.acldefault('f', fn.proowner))
            ) acl
           WHERE ns.nspname = 'audit_private'
             AND fn.proname = 'tax_actor_has_capability'
             AND acl.grantee = 0
             AND acl.privilege_type = 'EXECUTE'
        ) AS "publicCanExecute",
        has_function_privilege('saas_ci_runtime', fn.oid, 'EXECUTE') AS "runtimeCanExecute"
      FROM pg_catalog.pg_proc fn
      JOIN pg_catalog.pg_namespace ns ON ns.oid = fn.pronamespace
      WHERE ns.nspname = 'audit_private'
        AND fn.proname = 'tax_actor_has_capability'
    `;
    expect(helperPrivileges).toEqual([
      { publicCanExecute: false, runtimeCanExecute: true },
    ]);
    const helperRole = await admin.$queryRaw<
      { canLogin: boolean; bypassRls: boolean; runtimeCanSetRole: boolean }[]
    >`
      SELECT role.rolcanlogin AS "canLogin",
             role.rolbypassrls AS "bypassRls",
             EXISTS (
               SELECT 1 FROM pg_catalog.pg_auth_members membership
                WHERE membership.roleid = role.oid
                  AND membership.member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'saas_ci_runtime')
             ) AS "runtimeCanSetRole"
        FROM pg_catalog.pg_roles role
       WHERE role.rolname = 'saas_audit_log_function_owner'
    `;
    expect(helperRole).toEqual([
      { canLogin: false, bypassRls: false, runtimeCanSetRole: false },
    ]);

    const identityGuard = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
      tenantPrisma.execute(async (tx, context) => {
        const [result] = await tx.$queryRaw<
          {
            currentIdentity: boolean;
            otherTenant: boolean;
            otherActor: boolean;
          }[]
        >`
            SELECT audit_private.tax_actor_has_capability(
                     ${context.tenantId}, ${context.userId}, ${rootGrantA},
                     ${TaxAuthorityCapability.MANAGE_DELEGATIONS}::public."TaxAuthorityCapability"
                   ) AS "currentIdentity",
                   audit_private.tax_actor_has_capability(
                     ${tenantB}, ${context.userId}, ${rootGrantA},
                     ${TaxAuthorityCapability.MANAGE_DELEGATIONS}::public."TaxAuthorityCapability"
                   ) AS "otherTenant",
                   audit_private.tax_actor_has_capability(
                     ${context.tenantId}, ${adminB}, ${rootGrantA},
                     ${TaxAuthorityCapability.MANAGE_DELEGATIONS}::public."TaxAuthorityCapability"
                   ) AS "otherActor"
          `;
        return result;
      }),
    );
    expect(identityGuard).toEqual({
      currentIdentity: true,
      otherTenant: false,
      otherActor: false,
    });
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

  it('requires explicit tenant-scoped authority; a global ADMIN role grants none', async () => {
    const created = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
      service.create(adminA, productA, proposal()),
    );

    await expect(
      inTenant(tenantB, adminB, UserRole.ADMIN, () => service.list(productA)),
    ).rejects.toThrow('No tienes una autoridad tributaria vigente');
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
    ).rejects.toThrow('No tienes una autoridad tributaria vigente');
    await expect(
      inTenant(tenantA, operatorA, UserRole.OPERADOR, () =>
        service.create(operatorA, productA, proposal()),
      ),
    ).rejects.toThrow('No tienes una autoridad tributaria vigente');
    await expect(
      inTenant(tenantA, operatorA, UserRole.OPERADOR, () =>
        tenantPrisma.execute((tx) =>
          tx.productTaxDeclaration.findMany({ where: { id: created.id } }),
        ),
      ),
    ).resolves.toEqual([]);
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

  it('denies self-approval unless a separately created, evidenced exception is explicitly granted', async () => {
    const created = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
      service.create(adminA, authorSelfReviewProduct, proposal()),
    );
    const input = {
      idempotencyKey: randomUUID(),
      action: 'APPROVE' as const,
      reason: 'Synthetic self-review exception test',
      applicabilityEvidenceId,
      validFrom: '2026-12-01',
    };

    await expect(
      inTenant(tenantA, adminA, UserRole.ADMIN, () =>
        review.decide(adminA, authorSelfReviewProduct, created.id, input),
      ),
    ).rejects.toThrow('No tienes una autoridad tributaria vigente');

    const exceptionEvidence = await admin.taxAuthorityEvidence.create({
      data: {
        tenantId: tenantA,
        kind: TaxAuthorityEvidenceKind.SELF_REVIEW_EXCEPTION,
        objectKey: `tenants/${tenantA}/tax-authority/synthetic/self-review-${suffix}.pdf`,
        sha256: 'c'.repeat(64),
        sourceLabel:
          'Synthetic separately authorized sole-proprietor exception',
        sourceReference: 'fixture:self-review-exception',
        recordedByUserId: operatorA,
      },
    });
    const exceptionGrant = await admin.taxCapabilityGrant.create({
      data: {
        tenantId: tenantA,
        granteeUserId: adminA,
        createdByUserId: operatorA,
        sourceDesignationId: designationA,
        parentGrantId: null,
        authorityEvidenceId: exceptionEvidence.id,
        reason: 'Synthetic exception; created by a distinct verifier fixture',
        idempotencyKey: randomUUID(),
        validFrom: new Date('2026-12-01T00:00:00.000Z'),
        validUntil: new Date('2027-12-31T00:00:00.000Z'),
      },
      select: { id: true },
    });
    await admin.taxCapabilityGrantCapability.create({
      data: {
        tenantId: tenantA,
        grantId: exceptionGrant.id,
        capability: TaxAuthorityCapability.SELF_REVIEW_EXCEPTION,
      },
    });

    const authorizedDecision = await inTenant(
      tenantA,
      adminA,
      UserRole.ADMIN,
      () =>
        review.decide(adminA, authorSelfReviewProduct, created.id, {
          ...input,
          idempotencyKey: randomUUID(),
        }),
    );
    expect(authorizedDecision.action).toBe('APPROVE');
    expect(typeof authorizedDecision.selfReviewExceptionGrantId).toBe('string');
  });

  it('prevents subdelegation and self-delegation and rejects expired authority', async () => {
    const request = {
      idempotencyKey: randomUUID(),
      granteeUserId: adminA,
      sourceGrantId: reviewerGrantA,
      capabilities: [TaxAuthorityCapability.REVIEW_PROPOSALS],
      reason: 'Synthetic subdelegation attempt',
      validFrom: '2026-12-01',
      validUntil: '2026-12-31',
    };
    await expect(
      inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
        delegations.delegate(reviewerA, request),
      ),
    ).rejects.toThrow('No tienes autoridad vigente para delegar capacidades');

    await expect(
      inTenant(tenantA, adminA, UserRole.ADMIN, () =>
        delegations.delegate(adminA, {
          ...request,
          idempotencyKey: randomUUID(),
          sourceGrantId: rootGrantA,
          granteeUserId: adminA,
        }),
      ),
    ).rejects.toThrow(
      'No puedes delegar autoridad tributaria a tu propia identidad',
    );

    await expect(
      inTenant(tenantA, adminA, UserRole.ADMIN, () =>
        tenantPrisma.execute((tx, context) =>
          tx.taxCapabilityGrant.create({
            data: {
              tenantId: context.tenantId,
              granteeUserId: adminA,
              createdByUserId: context.userId,
              sourceDesignationId: null,
              parentGrantId: rootGrantA,
              authorityEvidenceId: null,
              reason: 'Synthetic direct self-delegation RLS probe',
              idempotencyKey: randomUUID(),
              validFrom: new Date('2026-12-01T00:00:00.000Z'),
              validUntil: new Date('2027-12-31T00:00:00.000Z'),
            },
            select: { id: true },
          }),
        ),
      ),
    ).rejects.toThrow(/row-level security policy/);
    const expired = await admin.taxCapabilityGrant.create({
      data: {
        tenantId: tenantA,
        granteeUserId: reviewerA,
        createdByUserId: operatorA,
        sourceDesignationId: designationA,
        parentGrantId: null,
        authorityEvidenceId: null,
        reason: 'Expired synthetic capability fixture',
        idempotencyKey: randomUUID(),
        validFrom: new Date('2026-12-01T00:00:00.000Z'),
        validUntil: new Date('2026-12-04T00:00:00.000Z'),
      },
      select: { id: true },
    });
    await admin.taxCapabilityGrantCapability.create({
      data: {
        tenantId: tenantA,
        grantId: expired.id,
        capability: TaxAuthorityCapability.REVIEW_PROPOSALS,
      },
    });
    await expect(
      inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
        tenantPrisma.execute((tx, context) =>
          capabilities.isGrantUsable(
            tx,
            context.tenantId,
            reviewerA,
            expired.id,
            TaxAuthorityCapability.REVIEW_PROPOSALS,
          ),
        ),
      ),
    ).resolves.toBe(false);
  });

  it('rejects legacy and mismatched content hashes before recording an approval', async () => {
    const legacy = await admin.productTaxDeclaration.create({
      data: {
        tenantId: tenantA,
        productServiceId: legacyHashProduct,
        version: 1,
        actorId: adminA,
        idempotencyKey: randomUUID(),
        contentHash: null,
      },
      select: { id: true },
    });
    const altered = await admin.productTaxDeclaration.create({
      data: {
        tenantId: tenantA,
        productServiceId: tamperedHashProduct,
        version: 1,
        actorId: adminA,
        idempotencyKey: randomUUID(),
        declaredEffectiveFrom: new Date('2026-12-01T00:00:00.000Z'),
        contentHash: '0'.repeat(64),
      },
      select: { id: true },
    });
    await admin.productTaxDeclarationComponent.create({
      data: {
        tenantId: tenantA,
        declarationId: altered.id,
        position: 0,
        componentKind: ProductTaxDeclarationComponentKind.TAX_REFERENCE,
        referenceSystem: ProductTaxReferenceSystem.DIAN,
        referenceCode: '01',
        referenceLabelSnapshot: 'Synthetic altered declaration',
        sourceLabel: 'Synthetic hash integrity fixture',
        declaredRate: new Prisma.Decimal('19.0000'),
      },
    });

    const approve = (productServiceId: string, declarationId: string) =>
      inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
        review.decide(reviewerA, productServiceId, declarationId, {
          idempotencyKey: randomUUID(),
          action: 'APPROVE',
          reason: 'Synthetic integrity verification',
          applicabilityEvidenceId,
          validFrom: '2026-12-01',
          validUntil: '2027-12-31',
        }),
      );
    await expect(approve(legacyHashProduct, legacy.id)).rejects.toThrow(
      'La propuesta histórica no tiene un hash verificable; crea una nueva versión.',
    );
    await expect(approve(tamperedHashProduct, altered.id)).rejects.toThrow(
      'El contenido de la propuesta cambió desde su registro.',
    );

    const decisions = await admin.productTaxDecision.count({
      where: {
        tenantId: tenantA,
        declarationId: { in: [legacy.id, altered.id] },
      },
    });
    expect(decisions).toBe(0);
  });

  it('serializes concurrent review of a new version with revocation of its prior approval', async () => {
    const latest = await admin.productTaxDeclaration.findFirst({
      where: { tenantId: tenantA, productServiceId: versionRaceProduct },
      orderBy: { version: 'desc' },
      select: { version: true },
    });
    const first = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
      service.create(
        adminA,
        versionRaceProduct,
        proposal(randomUUID(), 'RACE-REVIEW-V1'),
      ),
    );
    expect(first.version).toBe((latest?.version ?? 0) + 1);
    const firstApproval = await inTenant(
      tenantA,
      reviewerA,
      UserRole.OPERADOR,
      () =>
        review.decide(reviewerA, versionRaceProduct, first.id, {
          idempotencyKey: randomUUID(),
          action: 'APPROVE',
          reason: 'Synthetic first-version approval',
          applicabilityEvidenceId,
          validFrom: '2026-12-01',
          validUntil: '2027-12-31',
        }),
    );
    const second = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
      service.create(
        adminA,
        versionRaceProduct,
        proposal(randomUUID(), 'RACE-REVIEW-V2'),
      ),
    );
    expect(second.version).toBe(first.version + 1);

    const [secondApproval, firstRevocation] = await Promise.allSettled([
      inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
        review.decide(reviewerA, versionRaceProduct, second.id, {
          idempotencyKey: randomUUID(),
          action: 'APPROVE',
          reason: 'Synthetic concurrent second-version approval',
          applicabilityEvidenceId,
          validFrom: '2026-12-01',
          validUntil: '2027-12-31',
        }),
      ),
      inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
        review.transition(
          reviewerA,
          versionRaceProduct,
          first.id,
          firstApproval.id,
          'REVOKE',
          {
            idempotencyKey: randomUUID(),
            reason: 'Synthetic concurrent prior-version revocation',
          },
        ),
      ),
    ]);
    if (
      secondApproval.status !== 'fulfilled' ||
      firstRevocation.status !== 'fulfilled'
    ) {
      throw new Error('Both serialized authority transitions must commit.');
    }

    const histories = await admin.productTaxDecision.findMany({
      where: {
        tenantId: tenantA,
        declarationId: { in: [first.id, second.id] },
      },
      orderBy: [{ declarationId: 'asc' }, { sequence: 'asc' }],
      select: { declarationId: true, sequence: true, action: true },
    });
    expect(histories).toHaveLength(3);
    expect(
      histories
        .filter((entry) => entry.declarationId === first.id)
        .map(({ action, sequence }) => ({ action, sequence })),
    ).toEqual([
      { action: ProductTaxDecisionAction.APPROVE, sequence: 1 },
      { action: ProductTaxDecisionAction.REVOKE, sequence: 2 },
    ]);
    expect(
      histories
        .filter((entry) => entry.declarationId === second.id)
        .map(({ action, sequence }) => ({ action, sequence })),
    ).toEqual([{ action: ProductTaxDecisionAction.APPROVE, sequence: 1 }]);
    const auditCounts = await admin.auditLog.count({
      where: {
        tenantId: tenantA,
        action: {
          in: [
            'PRODUCT_TAX_DECLARATION_APPROVED',
            'PRODUCT_TAX_DECLARATION_REVOKED',
          ],
        },
        entityId: { in: [secondApproval.value.id, firstRevocation.value.id] },
      },
    });
    expect(auditCounts).toBe(2);
  });
  it('serializes a concurrent fiscal snapshot against authority revocation', async () => {
    const created = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
      service.create(adminA, productA, proposal(randomUUID(), 'RACE-01')),
    );
    const decision = await inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
      review.decide(reviewerA, productA, created.id, {
        idempotencyKey: randomUUID(),
        action: 'APPROVE',
        reason: 'Synthetic concurrent approval fixture',
        applicabilityEvidenceId,
        validFrom: '2026-12-01',
        validUntil: '2027-12-31',
      }),
    );
    const line = await admin.lineaFacturaElectronica.create({
      data: {
        tenantId: tenantA,
        facturaElectronicaId: electronicInvoiceA,
        productServiceId: productA,
        productoSnapshot: { name: 'Synthetic concurrent revocation line' },
        descripcion: 'Synthetic concurrent revocation line',
        unidad: '94',
        cantidad: new Prisma.Decimal('1.000'),
        valorUnitario: new Prisma.Decimal('100.00'),
        descuento: new Prisma.Decimal('0.00'),
        porcentajeImpuesto: new Prisma.Decimal('19.00'),
        subtotal: new Prisma.Decimal('100.00'),
        impuestos: new Prisma.Decimal('19.00'),
        total: new Prisma.Decimal('119.00'),
      },
      select: { id: true },
    });
    const [snapshotResult, revocationResult] = await Promise.allSettled([
      inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
        fiscalTreatments.apply(reviewerA, line.id, {
          decisionId: decision.id,
          applicabilityEvidenceId,
          applicableOn: '2026-12-05',
        }),
      ),
      inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
        review.transition(
          reviewerA,
          productA,
          created.id,
          decision.id,
          'REVOKE',
          {
            idempotencyKey: randomUUID(),
            reason: 'Synthetic concurrent authority revocation',
          },
        ),
      ),
    ]);

    expect(revocationResult.status).toBe('fulfilled');
    const history = await admin.productTaxDecision.findMany({
      where: { tenantId: tenantA, declarationId: created.id },
      orderBy: { sequence: 'asc' },
      select: { action: true, sequence: true },
    });
    expect(history).toEqual([
      { action: ProductTaxDecisionAction.APPROVE, sequence: 1 },
      { action: ProductTaxDecisionAction.REVOKE, sequence: 2 },
    ]);
    const snapshots = await admin.fiscalTaxTreatmentSnapshot.findMany({
      where: { tenantId: tenantA, electronicInvoiceLineId: line.id },
    });
    if (snapshotResult.status === 'fulfilled') {
      expect(snapshotResult.value.idempotentReplay).toBe(false);
      expect(snapshots).toHaveLength(1);
    } else {
      expect(snapshotResult.reason).toMatchObject({
        name: 'ConflictException',
        message: 'La aprobación fue revocada o sustituida.',
      });
      expect(snapshots).toHaveLength(0);
    }
    const revokeAudit = await admin.auditLog.count({
      where: {
        tenantId: tenantA,
        action: 'PRODUCT_TAX_DECLARATION_REVOKED',
        entityId:
          revocationResult.status === 'fulfilled'
            ? revocationResult.value.id
            : '',
      },
    });
    expect(revokeAudit).toBe(1);
  });
  it('reviews a hashed proposal, snapshots a draft line, revokes approval, and preserves history without financial effects', async () => {
    const input = proposal();
    input.components.push({
      componentKind: ProductTaxDeclarationComponentKind.TAX_REFERENCE,
      referenceSystem: ProductTaxReferenceSystem.MATIAS,
      referenceCode: 'MATIAS-SYNTHETIC-MAPPING',
      referenceLabelSnapshot: 'Mapping de proveedor candidato',
      sourceLabel: 'Synthetic provider mapping fixture',
    });
    const created = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
      service.create(adminA, productA, input),
    );
    const approveInput = {
      idempotencyKey: randomUUID(),
      action: 'APPROVE' as const,
      reason: 'Synthetic independent product tax review',
      applicabilityEvidenceId,
      validFrom: '2026-12-01',
      validUntil: '2027-12-31',
    };

    const decision = await inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
      review.decide(reviewerA, productA, created.id, approveInput),
    );
    expect(decision).toMatchObject({
      action: 'APPROVE',
      declarationVersion: created.version,
      declarationHash: created.contentHash,
      authorityGrantId: reviewerGrantA,
      applicabilityEvidenceId,
      sequence: 1,
    });

    const snapshotInput: ApplyFiscalTaxTreatmentDto = {
      decisionId: decision.id,
      applicabilityEvidenceId,
      applicableOn: '2026-12-05',
    };
    const before = {
      billingInvoice: await admin.invoice.findUniqueOrThrow({
        where: { id: invoiceA },
        select: { status: true, subtotal: true, impuestos: true, total: true },
      }),
      line: await admin.lineaFacturaElectronica.findUniqueOrThrow({
        where: { id: electronicInvoiceLineA },
        select: {
          subtotal: true,
          impuestos: true,
          total: true,
          porcentajeImpuesto: true,
        },
      }),
      feInvoice: await admin.facturaElectronica.findUniqueOrThrow({
        where: { id: electronicInvoiceA },
        select: {
          estado: true,
          prefijo: true,
          numero: true,
          subtotal: true,
          impuestos: true,
          total: true,
        },
      }),
      accountingEntries: await admin.comprobanteContable.count({
        where: { tenantId: tenantA },
      }),
    };

    const snapshot = await inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
      fiscalTreatments.apply(reviewerA, electronicInvoiceLineA, snapshotInput),
    );
    expect(snapshot.idempotentReplay).toBe(false);
    await expect(
      inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
        fiscalTreatments.apply(
          reviewerA,
          electronicInvoiceLineA,
          snapshotInput,
        ),
      ),
    ).resolves.toMatchObject({
      id: snapshot.id,
      snapshotHash: snapshot.snapshotHash,
      idempotentReplay: true,
    });

    const storedSnapshot =
      await admin.fiscalTaxTreatmentSnapshot.findUniqueOrThrow({
        where: { id: snapshot.id },
      });
    expect(storedSnapshot.componentsSnapshot).toMatchObject([
      { referenceSystem: 'DIAN', referenceCode: '01' },
      { referenceSystem: 'INTERNAL', referenceCode: 'SYNTHETIC-CLASS' },
    ]);
    expect(JSON.stringify(storedSnapshot.componentsSnapshot)).not.toContain(
      'MATIAS-SYNTHETIC-MAPPING',
    );
    await expect(
      admin.lineaFacturaElectronica.update({
        where: { id: electronicInvoiceLineA },
        data: { descripcion: 'Attempt to alter snapshotted line' },
      }),
    ).rejects.toThrow('A line with a fiscal treatment snapshot is immutable');

    const revoked = await inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
      review.transition(
        reviewerA,
        productA,
        created.id,
        decision.id,
        'REVOKE',
        {
          idempotencyKey: randomUUID(),
          reason: 'Synthetic post-review authority withdrawal',
        },
      ),
    );
    expect(revoked).toMatchObject({
      action: 'REVOKE',
      relatedDecisionId: decision.id,
      sequence: 2,
    });
    await expect(
      inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
        fiscalTreatments.apply(
          reviewerA,
          electronicInvoiceLineA,
          snapshotInput,
        ),
      ),
    ).rejects.toThrow('La aprobación fue revocada o sustituida');

    const history = await inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
      service.list(productA),
    );
    expect(history.find((entry) => entry.id === created.id)).toMatchObject({
      reviewStatus: 'REVOKED',
      decisions: [
        {
          id: decision.id,
          action: 'APPROVE',
          declarationHash: created.contentHash,
        },
        { id: revoked.id, action: 'REVOKE', relatedDecisionId: decision.id },
      ],
    });
    const after = {
      billingInvoice: await admin.invoice.findUniqueOrThrow({
        where: { id: invoiceA },
        select: { status: true, subtotal: true, impuestos: true, total: true },
      }),
      line: await admin.lineaFacturaElectronica.findUniqueOrThrow({
        where: { id: electronicInvoiceLineA },
        select: {
          subtotal: true,
          impuestos: true,
          total: true,
          porcentajeImpuesto: true,
        },
      }),
      feInvoice: await admin.facturaElectronica.findUniqueOrThrow({
        where: { id: electronicInvoiceA },
        select: {
          estado: true,
          prefijo: true,
          numero: true,
          subtotal: true,
          impuestos: true,
          total: true,
        },
      }),
      accountingEntries: await admin.comprobanteContable.count({
        where: { tenantId: tenantA },
      }),
      snapshots: await admin.fiscalTaxTreatmentSnapshot.count({
        where: {
          tenantId: tenantA,
          electronicInvoiceLineId: electronicInvoiceLineA,
        },
      }),
    };
    expect(after).toEqual({ ...before, snapshots: 1 });

    await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
      delegations.revokeDelegation(adminA, reviewerGrantA, {
        idempotencyKey: randomUUID(),
        reason: 'Synthetic delegated authority revocation',
      }),
    );
    await expect(
      inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
        tenantPrisma.execute((tx, context) =>
          capabilities.has(
            tx,
            context.tenantId,
            reviewerA,
            TaxAuthorityCapability.APPROVE_PROPOSALS,
          ),
        ),
      ),
    ).resolves.toBe(false);
    await expect(
      inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
        tenantPrisma.execute((tx) =>
          tx.lineaFacturaElectronica.update({
            where: { id: electronicInvoiceLineA },
            data: { descripcion: 'Runtime update after authority revocation' },
          }),
        ),
      ),
    ).rejects.toThrow('A line with a fiscal treatment snapshot is immutable');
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
        select: { status: true, subtotal: true, impuestos: true, total: true },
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
        select: { status: true, subtotal: true, impuestos: true, total: true },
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
      admin.rangoNumeracionElectronica.count({ where: { tenantId: tenantA } }),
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
