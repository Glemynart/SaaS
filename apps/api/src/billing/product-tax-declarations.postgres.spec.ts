import { createHash, randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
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
import {
  computeBillingInvoiceSnapshotHash,
  type PreparationInvoiceSource,
} from '../electronic-invoicing/domain/electronic-invoice-preparation-draft';
import { FiscalTaxTreatmentService } from '../electronic-invoicing/fiscal-tax-treatment.service';
import { ApplyFiscalTaxTreatmentDto } from '../electronic-invoicing/dto/apply-fiscal-tax-treatment.dto';
import { ElectronicInvoicePreflightService } from '../electronic-invoicing/electronic-invoice-preflight.service';
import { ElectronicInvoicePreparationService } from '../electronic-invoicing/electronic-invoice-preparation.service';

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
const preparationService = new ElectronicInvoicePreparationService(
  tenantPrisma,
  new ElectronicInvoicePreflightService(tenantPrisma),
  audit,
);
let rootGrantA: string;
let reviewerGrantA: string;
let applicabilityEvidenceId: string;
let designationA: string;
let electronicInvoiceLineA: string;
const raceReviewerGrants: string[] = [];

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

async function createPersistedPreparationLine(description: string) {
  const fixtureId = randomUUID().replaceAll('-', '');
  const billingInvoiceId = `tax-treatment-source-${fixtureId}`;
  const billingInvoiceNumber = `TT-${fixtureId.slice(0, 20)}`;
  const issuedAt = new Date('2026-12-05T12:00:00.000Z');
  const invoice = await admin.invoice.create({
    data: {
      id: billingInvoiceId,
      tenantId: tenantA,
      customerId: customerA,
      numero: billingInvoiceNumber,
      subtotal: new Prisma.Decimal('100.00'),
      impuestos: new Prisma.Decimal('19.00'),
      total: new Prisma.Decimal('119.00'),
      status: InvoiceStatus.ISSUED,
      fechaEmision: issuedAt,
    },
    select: { id: true, tenantId: true, numero: true, fechaEmision: true },
  });
  const billingLine = await admin.invoiceItem.create({
    data: {
      invoiceId: billingInvoiceId,
      productServiceId: productA,
      descripcion: description,
      cantidad: new Prisma.Decimal('1.000'),
      valorUnitario: new Prisma.Decimal('100.00'),
      subtotal: new Prisma.Decimal('100.00'),
      porcentajeImpuesto: new Prisma.Decimal('19.00'),
      valorImpuesto: new Prisma.Decimal('19.00'),
    },
    select: { id: true },
  });
  const billingSource = {
    id: invoice.id,
    tenantId: invoice.tenantId,
    number: invoice.numero,
    status: InvoiceStatus.ISSUED,
    commercialIssuedAt: invoice.fechaEmision.toISOString(),
    commercialDueDate: null,
    subtotal: '100.00',
    taxes: '19.00',
    total: '119.00',
    customerId: customerA,
    thirdPartyId: null,
    customerLegalNameSnapshot: null,
    customerTaxIdSnapshot: null,
    thirdPartyLegalNameSnapshot: null,
    thirdPartyDocumentTypeSnapshot: null,
    thirdPartyPersonTypeSnapshot: null,
    thirdPartyDocumentNumberSnapshot: null,
    thirdPartyVerificationDigitSnapshot: null,
    thirdPartyFiscalAddressSnapshot: null,
    thirdPartyFiscalMunicipalityIdSnapshot: null,
    thirdPartyFiscalMunicipalityDaneCodeSnapshot: null,
    thirdPartyFiscalMunicipalityNameSnapshot: null,
    thirdPartyFiscalDepartmentDaneCodeSnapshot: null,
    thirdPartyFiscalDepartmentNameSnapshot: null,
    thirdPartyFiscalMunicipalityCatalogIdSnapshot: null,
    thirdPartyFiscalMunicipalityCatalogVersionSnapshot: null,
    thirdPartyFiscalLocationSourceSnapshot: null,
    thirdPartyFiscalLocationCapturedAtSnapshot: null,
    lines: [
      {
        id: billingLine.id,
        productServiceId: productA,
        description,
        commercialUnitSnapshot: null,
        commercialUnitSource: null,
        commercialUnitCapturedAt: null,
        fiscalUnitCandidateSnapshot: null,
        fiscalUnitSelectionSource: null,
        fiscalUnitCapturedAt: null,
        quantity: '1.000',
        unitPrice: '100.00',
        subtotal: '100.00',
        taxRate: '19.00',
        taxes: '19.00',
      },
    ],
  } satisfies PreparationInvoiceSource;
  const sourceHash = computeBillingInvoiceSnapshotHash(tenantA, billingSource);
  const electronicInvoice = await admin.$transaction(async (tx) => {
    const created = await tx.facturaElectronica.create({
      data: {
        tenantId: tenantA,
        billingInvoiceId,
        ambientePreparacion: 'HABILITACION',
        versionBorradorPreparacion: 'electronic-invoice-preparation-draft/v3',
        hashOrigenPreparacion: sourceHash,
        hashContextoPreparacion: 'c'.repeat(64),
        lineasBorradorEsperadas: 1,
        estado: 'BORRADOR',
        moneda: 'COP',
        subtotal: new Prisma.Decimal('100.00'),
        impuestos: new Prisma.Decimal('19.00'),
        total: new Prisma.Decimal('119.00'),
        lineas: {
          create: {
            productServiceId: productA,
            productoSnapshot: {
              source: 'BILLING_FROZEN_LINE',
              sourceBillingLineId: billingLine.id,
              sourceHash,
              commercialUnit: {
                value: null,
                source: 'NOT_CAPTURED_HISTORICALLY',
                capturedAt: null,
              },
              fiscalUnitResolution: {
                status: 'RESOLVED',
                reference: { code: '94' },
              },
            },
            descripcion: description,
            unidad: '94',
            cantidad: new Prisma.Decimal('1.000'),
            valorUnitario: new Prisma.Decimal('100.00'),
            descuento: new Prisma.Decimal('0.00'),
            porcentajeImpuesto: new Prisma.Decimal('19.00'),
            subtotal: new Prisma.Decimal('100.00'),
            impuestos: new Prisma.Decimal('19.00'),
            total: new Prisma.Decimal('119.00'),
          },
        },
      },
      select: { id: true, lineas: { select: { id: true } } },
    });
    await tx.electronicInvoicePreparationRevision.create({
      data: {
        id: `tax-treatment-baseline-${created.id}`,
        tenantId: tenantA,
        billingInvoiceId,
        environment: 'HABILITACION',
        revision: 1,
        draftId: created.id,
        action: 'BASELINE_IMPORTED',
      },
    });
    await tx.electronicInvoicePreparationCurrent.create({
      data: {
        tenantId: tenantA,
        billingInvoiceId,
        environment: 'HABILITACION',
        currentDraftId: created.id,
        revision: 1,
        version: 1,
      },
    });
    return created;
  });
  const line = electronicInvoice.lineas[0];
  if (!line) throw new Error('Expected the synthetic V3 draft line.');
  return {
    electronicInvoiceId: electronicInvoice.id,
    lineId: line.id,
    billingInvoiceId,
  };
}

async function createReplacementConcurrencyInvoice() {
  const fixtureId = randomUUID().replaceAll('-', '');
  const billingInvoiceId = `draft-replace-race-${fixtureId}`;
  const existingProfile = await admin.perfilEmisorElectronico.findUnique({
    where: {
      tenantId_ambiente: { tenantId: tenantA, ambiente: 'HABILITACION' },
    },
    select: { id: true },
  });
  if (existingProfile) {
    throw new Error(
      'The replacement race fixture requires an isolated issuer profile.',
    );
  }
  await admin.invoice.create({
    data: {
      id: billingInvoiceId,
      tenantId: tenantA,
      customerId: customerA,
      numero: `DR-${fixtureId.slice(0, 20)}`,
      subtotal: new Prisma.Decimal('100.00'),
      impuestos: new Prisma.Decimal('19.00'),
      total: new Prisma.Decimal('119.00'),
      status: InvoiceStatus.ISSUED,
      fechaEmision: new Date('2026-12-05T12:00:00.000Z'),
      customerRazonSocialSnapshot: 'Cliente sintético de concurrencia',
      customerNitSnapshot: `7${suffix.slice(0, 9)}`,
      terceroRazonSocialSnapshot: 'Adquirente sintético de concurrencia',
      terceroTipoDocumentoSnapshot: 'NIT',
      terceroTipoPersonaSnapshot: 'JURIDICA',
      terceroNumeroDocumentoSnapshot: `8${suffix.slice(0, 9)}`,
    },
  });
  await admin.invoiceItem.create({
    data: {
      invoiceId: billingInvoiceId,
      productServiceId: productA,
      descripcion: 'Línea sintética para reemplazos concurrentes',
      cantidad: new Prisma.Decimal('1.000'),
      valorUnitario: new Prisma.Decimal('100.00'),
      subtotal: new Prisma.Decimal('100.00'),
      porcentajeImpuesto: new Prisma.Decimal('19.00'),
      valorImpuesto: new Prisma.Decimal('19.00'),
    },
  });
  const issuerProfile = await admin.perfilEmisorElectronico.create({
    data: {
      tenantId: tenantA,
      ambiente: 'HABILITACION',
      zonaHorariaFiscal: 'America/Bogota',
    },
    select: { id: true },
  });
  return { billingInvoiceId, issuerProfileId: issuerProfile.id };
}

function deferred() {
  let resolveReached!: () => void;
  let resolveRelease!: () => void;
  const reached = new Promise<void>((resolve) => {
    resolveReached = resolve;
  });
  const released = new Promise<void>((resolve) => {
    resolveRelease = resolve;
  });
  return { reached, release: resolveRelease, wait: resolveReached, released };
}

async function replacePreparationDraftForRace(input: {
  billingInvoiceId: string;
  expectedCurrentDraftId: string;
}) {
  return inTenant(tenantA, adminA, UserRole.ADMIN, () =>
    admin.$transaction(async (tx) => {
      const [lockedInvoice] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "invoices"
         WHERE "id" = ${input.billingInvoiceId} AND "tenantId" = ${tenantA}
         FOR UPDATE
      `;
      if (!lockedInvoice) throw new Error('Synthetic Billing invoice missing.');
      const [current] = await tx.$queryRaw<
        { currentDraftId: string; revision: number; version: number }[]
      >`
        SELECT "currentDraftId", "revision", "version"
          FROM "electronic_invoice_preparation_currents"
         WHERE "tenantId" = ${tenantA}
           AND "billingInvoiceId" = ${input.billingInvoiceId}
           AND "environment" = 'HABILITACION'::"AmbienteEmisorElectronico"
         FOR UPDATE
      `;
      if (!current || current.currentDraftId !== input.expectedCurrentDraftId) {
        throw new Error('Synthetic current draft changed unexpectedly.');
      }
      const previous = await tx.facturaElectronica.findUniqueOrThrow({
        where: { id: current.currentDraftId },
        select: {
          hashOrigenPreparacion: true,
          moneda: true,
          subtotal: true,
          impuestos: true,
          total: true,
          lineas: {
            select: {
              productServiceId: true,
              productoSnapshot: true,
              descripcion: true,
              unidad: true,
              cantidad: true,
              valorUnitario: true,
              descuento: true,
              porcentajeImpuesto: true,
              subtotal: true,
              impuestos: true,
              total: true,
            },
          },
        },
      });
      const replacementId = randomUUID();
      const idempotencyKey = randomUUID();
      const requestHash = createHash('sha256')
        .update(`test-only replacement:${replacementId}`)
        .digest('hex');
      const reason = 'Synthetic concurrency test replacement';
      const created = await tx.facturaElectronica.create({
        data: {
          id: replacementId,
          tenantId: tenantA,
          billingInvoiceId: input.billingInvoiceId,
          ambientePreparacion: 'HABILITACION',
          versionBorradorPreparacion: 'electronic-invoice-preparation-draft/v3',
          hashOrigenPreparacion: previous.hashOrigenPreparacion,
          hashContextoPreparacion: createHash('sha256')
            .update(`test-only context:${replacementId}`)
            .digest('hex'),
          lineasBorradorEsperadas: previous.lineas.length,
          estado: 'BORRADOR',
          moneda: previous.moneda,
          subtotal: previous.subtotal,
          impuestos: previous.impuestos,
          total: previous.total,
          lineas: {
            create: previous.lineas.map((line) => ({
              productServiceId: line.productServiceId,
              productoSnapshot: line.productoSnapshot ?? Prisma.JsonNull,
              descripcion: line.descripcion,
              unidad: line.unidad,
              cantidad: line.cantidad,
              valorUnitario: line.valorUnitario,
              descuento: line.descuento,
              porcentajeImpuesto: line.porcentajeImpuesto,
              subtotal: line.subtotal,
              impuestos: line.impuestos,
              total: line.total,
            })),
          },
        },
        select: { id: true },
      });
      const auditEvent = await audit.log(
        {
          tenantId: tenantA,
          userId: adminA,
          action: 'ELECTRONIC_INVOICE_PREPARATION_DRAFT_REPLACED',
          entityType: 'FacturaElectronica',
          entityId: created.id,
          idempotencyKey: `test-only-preparation-replacement:${idempotencyKey}`,
          metadata: {
            billingInvoiceId: input.billingInvoiceId,
            environment: 'HABILITACION',
            replacedDraftId: current.currentDraftId,
            replacementDraftId: created.id,
            revision: current.revision + 1,
            reason,
            numberingConsumed: false,
            providerCall: false,
          },
        },
        tx,
      );
      await tx.electronicInvoicePreparationRevision.create({
        data: {
          tenantId: tenantA,
          billingInvoiceId: input.billingInvoiceId,
          environment: 'HABILITACION',
          revision: current.revision + 1,
          draftId: created.id,
          previousDraftId: current.currentDraftId,
          action: 'REPLACED',
          actorId: adminA,
          reason,
          idempotencyKey,
          requestHash,
          auditEventId: auditEvent.id,
        },
      });
      const changed = await tx.electronicInvoicePreparationCurrent.updateMany({
        where: {
          tenantId: tenantA,
          billingInvoiceId: input.billingInvoiceId,
          environment: 'HABILITACION',
          currentDraftId: current.currentDraftId,
          revision: current.revision,
          version: current.version,
        },
        data: {
          currentDraftId: created.id,
          revision: current.revision + 1,
          version: current.version + 1,
        },
      });
      if (changed.count !== 1) {
        throw new Error('Synthetic lifecycle pointer compare-and-set failed.');
      }
      return created.id;
    }),
  );
}

function fiscalTreatmentServicePausedAt(
  stage: 'candidate' | 'current-pointer',
) {
  const barrier = deferred();
  let paused = false;
  const gatedTenantPrisma = {
    execute: (
      work: (tx: Prisma.TransactionClient, context: never) => Promise<unknown>,
      options?: { isolationLevel?: Prisma.TransactionIsolationLevel },
    ) =>
      tenantPrisma.execute((tx, context) => {
        const raw = tx.$queryRaw.bind(tx) as (
          ...args: unknown[]
        ) => Promise<unknown>;
        const wrapped = new Proxy(tx, {
          get(target, property) {
            if (property === '$queryRaw') {
              return async (
                strings: TemplateStringsArray,
                ...values: unknown[]
              ) => {
                const result = await raw(strings, ...values);
                const query = strings.join('');
                const isCandidateRead =
                  query.includes(
                    'FROM "lineas_facturas_electronicas" AS line',
                  ) && !query.includes('FOR UPDATE');
                const isPointerLock =
                  query.includes(
                    'FROM "electronic_invoice_preparation_currents"',
                  ) && query.includes('FOR UPDATE');
                if (
                  !paused &&
                  ((stage === 'candidate' && isCandidateRead) ||
                    (stage === 'current-pointer' && isPointerLock))
                ) {
                  paused = true;
                  barrier.wait();
                  await barrier.released;
                }
                return result;
              };
            }
            const value = Reflect.get(target, property, target) as unknown;
            return typeof value === 'function'
              ? (value as (...args: never[]) => unknown).bind(target)
              : value;
          },
        });
        return work(wrapped, context as never);
      }, options),
  } as unknown as TenantPrismaService;
  return {
    service: new FiscalTaxTreatmentService(
      gatedTenantPrisma,
      capabilities,
      audit,
    ),
    reached: barrier.reached,
    release: barrier.release,
  };
}

async function waitUntilInvoiceLockIsBlocked(): Promise<void> {
  const timeoutAt = Date.now() + 5000;
  while (Date.now() < timeoutAt) {
    const [activity] = await admin.$queryRaw<{ waiting: number }[]>`
      SELECT COUNT(*)::int AS waiting
        FROM pg_catalog.pg_stat_activity
       WHERE pid <> pg_backend_pid()
         AND wait_event_type = 'Lock'
         AND query ILIKE '%FROM "invoices"%'
         AND query ILIKE '%FOR UPDATE%'
    `;
    if ((activity?.waiting ?? 0) > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Replacement did not wait on the locked Billing invoice.');
}

async function createRaceReviewerGrant(reason: string): Promise<string> {
  const grant = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
    delegations.delegate(adminA, {
      idempotencyKey: randomUUID(),
      granteeUserId: reviewerA,
      sourceGrantId: rootGrantA,
      capabilities: [
        TaxAuthorityCapability.CONSULT_PROPOSALS,
        TaxAuthorityCapability.REVIEW_PROPOSALS,
        TaxAuthorityCapability.APPROVE_PROPOSALS,
        TaxAuthorityCapability.APPLY_TREATMENT,
      ],
      reason,
      validFrom: '2026-12-01',
      validUntil: '2027-12-31',
    }),
  );
  return grant.id;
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
          productData(
            legacyHashProduct,
            tenantA,
            'Proposal legacy hash fixture',
          ),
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

    afterEach(async () => {
      const grants = raceReviewerGrants.splice(0);
      await Promise.all(
        grants.map((grantId) =>
          inTenant(tenantA, adminA, UserRole.ADMIN, () =>
            delegations.revokeDelegation(adminA, grantId, {
              idempotencyKey: randomUUID(),
              reason: 'Synthetic race test authority cleanup',
            }),
          ),
        ),
      );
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
          can_select_snapshots: boolean;
          can_select_any_snapshot_column: boolean;
          can_select_snapshot_id: boolean;
          can_select_snapshot_hash: boolean;
          can_select_snapshot_projection: boolean;
          can_insert_snapshots: boolean;
          can_update_snapshots: boolean;
          can_delete_snapshots: boolean;
          can_truncate_snapshots: boolean;
          can_maintain_snapshots: boolean;
          can_lookup_snapshot: boolean;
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
             has_table_privilege(current_user, 'public.fiscal_tax_treatment_snapshots', 'SELECT') AS can_select_snapshots,
             has_any_column_privilege(current_user, 'public.fiscal_tax_treatment_snapshots', 'SELECT') AS can_select_any_snapshot_column,
             has_column_privilege(current_user, 'public.fiscal_tax_treatment_snapshots', 'id', 'SELECT') AS can_select_snapshot_id,
             has_column_privilege(current_user, 'public.fiscal_tax_treatment_snapshots', 'snapshotHash', 'SELECT') AS can_select_snapshot_hash,
             (has_column_privilege(current_user, 'public.fiscal_tax_treatment_snapshots', 'decisionId', 'SELECT')
              OR has_column_privilege(current_user, 'public.fiscal_tax_treatment_snapshots', 'declarationId', 'SELECT')
              OR has_column_privilege(current_user, 'public.fiscal_tax_treatment_snapshots', 'declarationVersion', 'SELECT')
              OR has_column_privilege(current_user, 'public.fiscal_tax_treatment_snapshots', 'declarationHash', 'SELECT')
              OR has_column_privilege(current_user, 'public.fiscal_tax_treatment_snapshots', 'applicableOn', 'SELECT')) AS can_select_snapshot_projection,
             has_table_privilege(current_user, 'public.fiscal_tax_treatment_snapshots', 'INSERT') AS can_insert_snapshots,
             has_table_privilege(current_user, 'public.fiscal_tax_treatment_snapshots', 'UPDATE') AS can_update_snapshots,
             has_table_privilege(current_user, 'public.fiscal_tax_treatment_snapshots', 'DELETE') AS can_delete_snapshots,
             has_table_privilege(current_user, 'public.fiscal_tax_treatment_snapshots', 'TRUNCATE') AS can_truncate_snapshots,
             has_table_privilege(current_user, 'public.fiscal_tax_treatment_snapshots', 'MAINTAIN') AS can_maintain_snapshots,
             has_function_privilege(current_user, 'audit_private.find_fiscal_treatment_snapshot(text,text,text)', 'EXECUTE') AS can_lookup_snapshot,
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
          can_select_snapshots: false,
          can_select_any_snapshot_column: false,
          can_select_snapshot_id: false,
          can_select_snapshot_hash: false,
          can_select_snapshot_projection: false,
          can_insert_snapshots: true,
          can_update_snapshots: false,
          can_delete_snapshots: false,
          can_truncate_snapshots: false,
          can_maintain_snapshots: false,
          can_lookup_snapshot: true,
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
        has_function_privilege(${runtimeRole}, fn.oid, 'EXECUTE') AS "runtimeCanExecute"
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
                  AND membership.member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = ${runtimeRole})
             ) AS "runtimeCanSetRole"
        FROM pg_catalog.pg_roles role
       WHERE role.rolname = 'saas_audit_log_function_owner'
    `;
      expect(helperRole).toEqual([
        { canLogin: false, bypassRls: false, runtimeCanSetRole: false },
      ]);
      const snapshotFunctionRole = await admin.$queryRaw<
        {
          canLogin: boolean;
          superuser: boolean;
          createDatabase: boolean;
          createRole: boolean;
          inherit: boolean;
          replication: boolean;
          bypassRls: boolean;
          runtimeCanSetRole: boolean;
          canReadSnapshots: boolean;
          canReadSnapshotId: boolean;
          canReadSnapshotHash: boolean;
          canReadSnapshotProjection: boolean;
          canReadSnapshotTenantLine: boolean;
          cannotReadSnapshotPayload: boolean;
          canInsertSnapshots: boolean;
          canUpdateSnapshots: boolean;
          canDeleteSnapshots: boolean;
          canTruncateSnapshots: boolean;
          canMaintainSnapshots: boolean;
          canReadProposals: boolean;
          canCreateAuditPrivateObjects: boolean;
          canCheckCapabilities: boolean;
        }[]
      >`
      SELECT role.rolcanlogin AS "canLogin",
             role.rolsuper AS "superuser",
             role.rolcreatedb AS "createDatabase",
             role.rolcreaterole AS "createRole",
             role.rolinherit AS "inherit",
             role.rolreplication AS "replication",
             role.rolbypassrls AS "bypassRls",
             pg_catalog.pg_has_role(${runtimeRole}, role.oid, 'SET') AS "runtimeCanSetRole",
             has_table_privilege(role.rolname, 'public.fiscal_tax_treatment_snapshots', 'SELECT') AS "canReadSnapshots",
             has_column_privilege(role.rolname, 'public.fiscal_tax_treatment_snapshots', 'id', 'SELECT') AS "canReadSnapshotId",
             has_column_privilege(role.rolname, 'public.fiscal_tax_treatment_snapshots', 'snapshotHash', 'SELECT') AS "canReadSnapshotHash",
             (has_column_privilege(role.rolname, 'public.fiscal_tax_treatment_snapshots', 'decisionId', 'SELECT')
              AND has_column_privilege(role.rolname, 'public.fiscal_tax_treatment_snapshots', 'declarationId', 'SELECT')
              AND has_column_privilege(role.rolname, 'public.fiscal_tax_treatment_snapshots', 'declarationVersion', 'SELECT')
              AND has_column_privilege(role.rolname, 'public.fiscal_tax_treatment_snapshots', 'declarationHash', 'SELECT')
              AND has_column_privilege(role.rolname, 'public.fiscal_tax_treatment_snapshots', 'applicableOn', 'SELECT')) AS "canReadSnapshotProjection",
             (has_column_privilege(role.rolname, 'public.fiscal_tax_treatment_snapshots', 'tenantId', 'SELECT')
              AND has_column_privilege(role.rolname, 'public.fiscal_tax_treatment_snapshots', 'electronicInvoiceLineId', 'SELECT')) AS "canReadSnapshotTenantLine",
             NOT EXISTS (
               SELECT 1 FROM pg_catalog.pg_attribute AS attribute
                WHERE attribute.attrelid = 'public.fiscal_tax_treatment_snapshots'::regclass
                  AND attribute.attnum > 0
                  AND NOT attribute.attisdropped
                  AND attribute.attname NOT IN (
                    'id', 'snapshotHash', 'tenantId', 'electronicInvoiceLineId',
                    'decisionId', 'declarationId', 'declarationVersion',
                    'declarationHash', 'applicableOn'
                  )
                  AND has_column_privilege(role.rolname, attribute.attrelid, attribute.attnum, 'SELECT')
             ) AS "cannotReadSnapshotPayload",
             has_table_privilege(role.rolname, 'public.fiscal_tax_treatment_snapshots', 'INSERT') AS "canInsertSnapshots",
             has_table_privilege(role.rolname, 'public.fiscal_tax_treatment_snapshots', 'UPDATE') AS "canUpdateSnapshots",
             has_table_privilege(role.rolname, 'public.fiscal_tax_treatment_snapshots', 'DELETE') AS "canDeleteSnapshots",
             has_table_privilege(role.rolname, 'public.fiscal_tax_treatment_snapshots', 'TRUNCATE') AS "canTruncateSnapshots",
             has_table_privilege(role.rolname, 'public.fiscal_tax_treatment_snapshots', 'MAINTAIN') AS "canMaintainSnapshots",
             has_table_privilege(role.rolname, 'public.product_tax_declarations', 'SELECT') AS "canReadProposals",
             has_schema_privilege(role.rolname, 'audit_private', 'CREATE') AS "canCreateAuditPrivateObjects",
             has_function_privilege(role.rolname, 'audit_private.tax_actor_has_capability(text,text,text,public."TaxAuthorityCapability")', 'EXECUTE') AS "canCheckCapabilities"
        FROM pg_catalog.pg_roles role
       WHERE role.rolname = 'saas_fiscal_snapshot_function_owner'
    `;
      expect(snapshotFunctionRole).toEqual([
        {
          canLogin: false,
          superuser: false,
          createDatabase: false,
          createRole: false,
          inherit: false,
          replication: false,
          bypassRls: false,
          runtimeCanSetRole: false,
          canReadSnapshots: false,
          canReadSnapshotId: true,
          canReadSnapshotHash: true,
          canReadSnapshotProjection: true,
          canReadSnapshotTenantLine: true,
          cannotReadSnapshotPayload: true,
          canInsertSnapshots: false,
          canUpdateSnapshots: false,
          canDeleteSnapshots: false,
          canTruncateSnapshots: false,
          canMaintainSnapshots: false,
          canReadProposals: false,
          canCreateAuditPrivateObjects: false,
          canCheckCapabilities: true,
        },
      ]);
      const snapshotFunctionAcl = await admin.$queryRaw<
        {
          name: string;
          owner: string;
          securityDefiner: boolean;
          config: string[];
          publicCanExecute: boolean;
          runtimeCanExecute: boolean;
          migratorCanExecute: boolean;
        }[]
      >`
      SELECT fn.proname AS name,
             fn.proowner::regrole::text AS owner,
             fn.prosecdef AS "securityDefiner",
             fn.proconfig AS config,
             EXISTS (
               SELECT 1 FROM pg_catalog.aclexplode(
                 COALESCE(fn.proacl, pg_catalog.acldefault('f', fn.proowner))
               ) acl
               WHERE acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
             ) AS "publicCanExecute",
             has_function_privilege(${runtimeRole}, fn.oid, 'EXECUTE') AS "runtimeCanExecute",
             has_function_privilege('saas_ci_migrator', fn.oid, 'EXECUTE') AS "migratorCanExecute"
        FROM pg_catalog.pg_proc fn
        JOIN pg_catalog.pg_namespace ns ON ns.oid = fn.pronamespace
       WHERE ns.nspname = 'audit_private'
         AND fn.proname IN (
           'protect_fiscal_snapshotted_invoice_line',
           'find_fiscal_treatment_snapshot'
         )
       ORDER BY fn.proname
    `;
      expect(snapshotFunctionAcl).toEqual([
        {
          name: 'find_fiscal_treatment_snapshot',
          owner: 'saas_fiscal_snapshot_function_owner',
          securityDefiner: true,
          config: ['search_path=pg_catalog, pg_temp'],
          publicCanExecute: false,
          runtimeCanExecute: true,
          migratorCanExecute: false,
        },
        {
          name: 'protect_fiscal_snapshotted_invoice_line',
          owner: 'saas_fiscal_snapshot_function_owner',
          securityDefiner: true,
          config: ['search_path=pg_catalog, pg_temp'],
          publicCanExecute: false,
          runtimeCanExecute: false,
          migratorCanExecute: false,
        },
      ]);

      const identityGuard = await inTenant(
        tenantA,
        adminA,
        UserRole.ADMIN,
        () =>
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
      expect(typeof authorizedDecision.selfReviewExceptionGrantId).toBe(
        'string',
      );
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

    it('serializes concurrent delegation and revocation retries with one audit event each', async () => {
      const delegationKey = randomUUID();
      const delegationRequest = {
        idempotencyKey: delegationKey,
        granteeUserId: reviewerA,
        sourceGrantId: rootGrantA,
        capabilities: [TaxAuthorityCapability.CONSULT_PROPOSALS],
        reason: 'Synthetic concurrent delegation retry',
        validFrom: '2026-12-01',
        validUntil: '2026-12-31',
      };
      const [delegation, delegationRetry] = await Promise.all([
        inTenant(tenantA, adminA, UserRole.ADMIN, () =>
          delegations.delegate(adminA, delegationRequest),
        ),
        inTenant(tenantA, adminA, UserRole.ADMIN, () =>
          delegations.delegate(adminA, delegationRequest),
        ),
      ]);
      expect(delegation.id).toBe(delegationRetry.id);
      expect(
        [delegation.idempotentReplay, delegationRetry.idempotentReplay].filter(
          Boolean,
        ),
      ).toHaveLength(1);
      await expect(
        admin.taxCapabilityGrant.count({
          where: { tenantId: tenantA, idempotencyKey: delegationKey },
        }),
      ).resolves.toBe(1);
      await expect(
        admin.auditLog.count({
          where: {
            tenantId: tenantA,
            action: 'TAX_AUTHORITY_CAPABILITIES_DELEGATED',
            entityId: delegation.id,
          },
        }),
      ).resolves.toBe(1);

      const revocationKey = randomUUID();
      const revocationRequest = {
        idempotencyKey: revocationKey,
        reason: 'Synthetic concurrent revocation retry',
      };
      const [revocation, revocationRetry] = await Promise.all([
        inTenant(tenantA, adminA, UserRole.ADMIN, () =>
          delegations.revokeDelegation(
            adminA,
            delegation.id,
            revocationRequest,
          ),
        ),
        inTenant(tenantA, adminA, UserRole.ADMIN, () =>
          delegations.revokeDelegation(
            adminA,
            delegation.id,
            revocationRequest,
          ),
        ),
      ]);
      expect(revocation.grantId).toBe(delegation.id);
      expect(revocationRetry.grantId).toBe(delegation.id);
      expect(
        [revocation.idempotentReplay, revocationRetry.idempotentReplay].filter(
          Boolean,
        ),
      ).toHaveLength(1);
      await expect(
        admin.taxCapabilityGrantRevocation.count({
          where: { tenantId: tenantA, idempotencyKey: revocationKey },
        }),
      ).resolves.toBe(1);
      await expect(
        admin.auditLog.count({
          where: {
            tenantId: tenantA,
            action: 'TAX_AUTHORITY_DELEGATION_REVOKED',
            entityId: delegation.id,
          },
        }),
      ).resolves.toBe(1);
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
      const altered = await admin.$transaction(async (tx) => {
        const declaration = await tx.productTaxDeclaration.create({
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
        await tx.productTaxDeclarationComponent.create({
          data: {
            tenantId: tenantA,
            declarationId: declaration.id,
            position: 0,
            componentKind: ProductTaxDeclarationComponentKind.TAX_REFERENCE,
            referenceSystem: ProductTaxReferenceSystem.DIAN,
            referenceCode: '01',
            referenceLabelSnapshot: 'Synthetic altered declaration',
            sourceLabel: 'Synthetic hash integrity fixture',
            declaredRate: new Prisma.Decimal('19.0000'),
          },
        });
        return declaration;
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
      const decision = await inTenant(
        tenantA,
        reviewerA,
        UserRole.OPERADOR,
        () =>
          review.decide(reviewerA, productA, created.id, {
            idempotencyKey: randomUUID(),
            action: 'APPROVE',
            reason: 'Synthetic concurrent approval fixture',
            applicabilityEvidenceId,
            validFrom: '2026-12-01',
            validUntil: '2027-12-31',
          }),
      );
      const line = await createPersistedPreparationLine(
        'Synthetic concurrent revocation line',
      );
      const [snapshotResult, revocationResult] = await Promise.allSettled([
        inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
          fiscalTreatments.apply(reviewerA, line.lineId, {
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
        where: { tenantId: tenantA, electronicInvoiceLineId: line.lineId },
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

      const decision = await inTenant(
        tenantA,
        reviewerA,
        UserRole.OPERADOR,
        () => review.decide(reviewerA, productA, created.id, approveInput),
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
      const preparationLine = await createPersistedPreparationLine(
        'Synthetic line for explicit tax treatment application',
      );
      await expect(
        inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
          fiscalTreatments.apply(
            reviewerA,
            electronicInvoiceLineA,
            snapshotInput,
          ),
        ),
      ).rejects.toThrow('borrador de preparación persistido y etiquetado');
      const before = {
        billingInvoice: await admin.invoice.findUniqueOrThrow({
          where: { id: preparationLine.billingInvoiceId },
          select: {
            status: true,
            subtotal: true,
            impuestos: true,
            total: true,
          },
        }),
        line: await admin.lineaFacturaElectronica.findUniqueOrThrow({
          where: { id: preparationLine.lineId },
          select: {
            subtotal: true,
            impuestos: true,
            total: true,
            porcentajeImpuesto: true,
          },
        }),
        feInvoice: await admin.facturaElectronica.findUniqueOrThrow({
          where: { id: preparationLine.electronicInvoiceId },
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

      const snapshot = await inTenant(
        tenantA,
        reviewerA,
        UserRole.OPERADOR,
        () =>
          fiscalTreatments.apply(
            reviewerA,
            preparationLine.lineId,
            snapshotInput,
          ),
      );
      expect(snapshot.idempotentReplay).toBe(false);
      const treatmentStatus = await inTenant(
        tenantA,
        reviewerA,
        UserRole.OPERADOR,
        () =>
          fiscalTreatments.readDraftLineStatus(
            reviewerA,
            preparationLine.billingInvoiceId,
            'HABILITACION',
          ),
      );
      expect(treatmentStatus).toMatchObject({
        draftStatus: 'PERSISTED',
        access: { canConsult: true, canApply: true },
        preparationStatus: 'INCOMPLETE',
        finalIssuanceAuthorization: 'NOT_AUTHORIZED',
        lines: [
          {
            electronicInvoiceLineId: preparationLine.lineId,
            treatment: {
              status: 'CAPTURED',
              decisionId: snapshotInput.decisionId,
              applicableOn: snapshotInput.applicableOn,
              snapshotHash: snapshot.snapshotHash,
            },
          },
        ],
      });
      expect(JSON.stringify(treatmentStatus)).not.toContain('objectKey');
      expect(JSON.stringify(treatmentStatus)).not.toContain('sourceReference');
      const crossTenantStatus = await inTenant(
        tenantB,
        adminB,
        UserRole.ADMIN,
        () =>
          fiscalTreatments.readDraftLineStatus(
            adminB,
            preparationLine.billingInvoiceId,
            'HABILITACION',
          ),
      );
      expect(crossTenantStatus).toMatchObject({
        draftStatus: 'NOT_AVAILABLE',
        access: { canConsult: false, canApply: false },
        lines: [],
      });
      await expect(
        inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
          fiscalTreatments.apply(
            reviewerA,
            preparationLine.lineId,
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
      const replayLookup = await inTenant(
        tenantA,
        reviewerA,
        UserRole.OPERADOR,
        () =>
          tenantPrisma.execute(
            (tx) =>
              tx.$queryRaw<{ id: string; snapshotHash: string }[]>`
            SELECT snapshot.id, snapshot."snapshotHash"
              FROM audit_private.find_fiscal_treatment_snapshot(
                ${tenantA}, ${preparationLine.lineId}, ${reviewerGrantA}
              ) AS snapshot
          `,
          ),
      );
      expect(replayLookup).toEqual([
        { id: snapshot.id, snapshotHash: snapshot.snapshotHash },
      ]);
      await expect(
        runtime.$queryRaw<{ id: string }[]>`
        SELECT id FROM public.fiscal_tax_treatment_snapshots
         WHERE id = ${snapshot.id}
      `,
      ).rejects.toThrow(/permission denied/);
      await expect(
        inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
          tenantPrisma.execute(
            (tx) =>
              tx.$queryRaw<{ id: string }[]>`
            SELECT id FROM public.fiscal_tax_treatment_snapshots
             WHERE id = ${snapshot.id}
          `,
          ),
        ),
      ).rejects.toThrow(/permission denied/);
      await expect(
        inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
          tenantPrisma.execute(
            (tx) =>
              tx.$executeRaw`
            UPDATE public.fiscal_tax_treatment_snapshots
               SET "snapshotHash" = ${'0'.repeat(64)}
             WHERE id = ${snapshot.id}
          `,
          ),
        ),
      ).rejects.toThrow(/permission denied/);
      await expect(
        inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
          tenantPrisma.execute(
            (tx) =>
              tx.$executeRaw`
            DELETE FROM public.fiscal_tax_treatment_snapshots
             WHERE id = ${snapshot.id}
          `,
          ),
        ),
      ).rejects.toThrow(/permission denied/);
      await expect(
        runtime.$queryRaw<{ id: string }[]>`
        SELECT id, "snapshotHash"
          FROM audit_private.find_fiscal_treatment_snapshot(
            ${tenantA}, ${preparationLine.lineId}, ${reviewerGrantA}
          )
      `,
      ).resolves.toEqual([]);
      await expect(
        inTenant(tenantB, adminB, UserRole.ADMIN, () =>
          tenantPrisma.execute(
            (tx) =>
              tx.$queryRaw<{ id: string }[]>`
            SELECT id, "snapshotHash"
              FROM audit_private.find_fiscal_treatment_snapshot(
                ${tenantA}, ${preparationLine.lineId}, ${reviewerGrantA}
              )
          `,
          ),
        ),
      ).resolves.toEqual([]);
      await expect(
        inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
          tenantPrisma.execute(async (tx) => {
            await tx.$queryRaw`
            SELECT pg_catalog.set_config('app.current_tenant_id', ${tenantB}, true)
          `;
            return tx.$queryRaw<{ id: string }[]>`
            SELECT id, "snapshotHash"
              FROM audit_private.find_fiscal_treatment_snapshot(
                ${tenantA}, ${preparationLine.lineId}, ${reviewerGrantA}
              )
          `;
          }),
        ),
      ).resolves.toEqual([]);
      await expect(
        admin.lineaFacturaElectronica.update({
          where: { id: preparationLine.lineId },
          data: { descripcion: 'Attempt to alter snapshotted line' },
        }),
      ).rejects.toThrow('Persisted preparation draft lines are immutable');

      const revoked = await inTenant(
        tenantA,
        reviewerA,
        UserRole.OPERADOR,
        () =>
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
            preparationLine.lineId,
            snapshotInput,
          ),
        ),
      ).rejects.toThrow('La aprobación fue revocada o sustituida');

      const history = await inTenant(
        tenantA,
        reviewerA,
        UserRole.OPERADOR,
        () => service.list(productA),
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
          where: { id: preparationLine.billingInvoiceId },
          select: {
            status: true,
            subtotal: true,
            impuestos: true,
            total: true,
          },
        }),
        line: await admin.lineaFacturaElectronica.findUniqueOrThrow({
          where: { id: preparationLine.lineId },
          select: {
            subtotal: true,
            impuestos: true,
            total: true,
            porcentajeImpuesto: true,
          },
        }),
        feInvoice: await admin.facturaElectronica.findUniqueOrThrow({
          where: { id: preparationLine.electronicInvoiceId },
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
            electronicInvoiceLineId: preparationLine.lineId,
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
              where: { id: preparationLine.lineId },
              data: {
                descripcion: 'Runtime update after authority revocation',
              },
            }),
          ),
        ),
      ).rejects.toThrow('Persisted preparation draft lines are immutable');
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

    it('serializes concurrent snapshot retries and preserves immutable draft lines', async () => {
      const concurrencyGrant = await inTenant(
        tenantA,
        adminA,
        UserRole.ADMIN,
        () =>
          delegations.delegate(adminA, {
            idempotencyKey: randomUUID(),
            granteeUserId: reviewerA,
            sourceGrantId: rootGrantA,
            capabilities: [
              TaxAuthorityCapability.REVIEW_PROPOSALS,
              TaxAuthorityCapability.APPROVE_PROPOSALS,
              TaxAuthorityCapability.APPLY_TREATMENT,
            ],
            reason: 'Synthetic concurrent snapshot coverage',
            validFrom: '2026-12-01',
            validUntil: '2027-12-31',
          }),
      );
      const declaration = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
        service.create(adminA, productA, proposal(randomUUID(), 'RACE-02')),
      );
      const decision = await inTenant(
        tenantA,
        reviewerA,
        UserRole.OPERADOR,
        () =>
          review.decide(reviewerA, productA, declaration.id, {
            idempotencyKey: randomUUID(),
            action: 'APPROVE',
            reason: 'Synthetic concurrent snapshot approval',
            applicabilityEvidenceId,
            validFrom: '2026-12-01',
            validUntil: '2027-12-31',
          }),
      );
      const createLine = (descripcion: string) =>
        createPersistedPreparationLine(descripcion);
      const replayLine = await createLine('Concurrent snapshot retry line');
      const replayInput: ApplyFiscalTaxTreatmentDto = {
        decisionId: decision.id,
        applicabilityEvidenceId,
        applicableOn: '2026-12-05',
      };
      const replayResults = await Promise.all([
        inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
          fiscalTreatments.apply(reviewerA, replayLine.lineId, replayInput),
        ),
        inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
          fiscalTreatments.apply(reviewerA, replayLine.lineId, replayInput),
        ),
      ]);
      expect(replayResults[0].id).toBe(replayResults[1].id);
      expect(replayResults[0].snapshotHash).toBe(replayResults[1].snapshotHash);
      expect(
        replayResults.map((result) => result.idempotentReplay).sort(),
      ).toEqual([false, true]);
      expect(
        await admin.fiscalTaxTreatmentSnapshot.count({
          where: {
            tenantId: tenantA,
            electronicInvoiceLineId: replayLine.lineId,
          },
        }),
      ).toBe(1);
      expect(
        await admin.auditLog.count({
          where: {
            tenantId: tenantA,
            action: 'FISCAL_TAX_TREATMENT_SNAPSHOT_CREATED',
            entityId: replayResults[0].id,
          },
        }),
      ).toBe(1);

      const updateRaceLine = await createLine('Immutable snapshot line');
      const [lineUpdateResult, snapshotResult] = await Promise.allSettled([
        admin.lineaFacturaElectronica.update({
          where: { id: updateRaceLine.lineId },
          data: { subtotal: new Prisma.Decimal('200.00') },
        }),
        inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
          fiscalTreatments.apply(reviewerA, updateRaceLine.lineId, replayInput),
        ),
      ]);
      expect(lineUpdateResult.status).toBe('rejected');
      if (lineUpdateResult.status === 'rejected') {
        expect(String(lineUpdateResult.reason)).toContain(
          'Persisted preparation draft lines are immutable',
        );
      }
      expect(snapshotResult.status).toBe('fulfilled');
      if (snapshotResult.status !== 'fulfilled') {
        throw new Error('The immutable draft line should accept the snapshot.');
      }
      const storedLine = await admin.lineaFacturaElectronica.findUniqueOrThrow({
        where: { id: updateRaceLine.lineId },
        select: { cantidad: true, subtotal: true, impuestos: true },
      });
      const storedSnapshot =
        await admin.fiscalTaxTreatmentSnapshot.findUniqueOrThrow({
          where: { id: snapshotResult.value.id },
          select: { subtotalSnapshot: true, taxAmountSnapshot: true },
        });
      expect(storedLine.cantidad.toFixed(3)).toBe('1.000');
      expect(storedSnapshot.subtotalSnapshot.toFixed(2)).toBe(
        storedLine.subtotal.toFixed(2),
      );
      expect(storedSnapshot.taxAmountSnapshot.toFixed(2)).toBe(
        storedLine.impuestos.toFixed(2),
      );
      await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
        delegations.revokeDelegation(adminA, concurrencyGrant.id, {
          idempotencyKey: randomUUID(),
          reason: 'Synthetic concurrent snapshot fixture cleanup',
        }),
      );
    });

    it('serializes two PostgreSQL/RLS replacements against the same current revision', async () => {
      const fixture = await createReplacementConcurrencyInvoice();
      const { billingInvoiceId } = fixture;
      try {
        const original = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
          preparationService.persistDraft(billingInvoiceId, 'HABILITACION'),
        );
        expect(original.persistence).toBe('CREATED');

        const replacements = await Promise.allSettled([
          inTenant(tenantA, adminA, UserRole.ADMIN, () =>
            preparationService.replaceDraft(billingInvoiceId, 'HABILITACION', {
              expectedCurrentDraftId: original.id,
              idempotencyKey: randomUUID(),
              reason: 'Synthetic concurrent replacement A',
            }),
          ),
          inTenant(tenantA, adminA, UserRole.ADMIN, () =>
            preparationService.replaceDraft(billingInvoiceId, 'HABILITACION', {
              expectedCurrentDraftId: original.id,
              idempotencyKey: randomUUID(),
              reason: 'Synthetic concurrent replacement B',
            }),
          ),
        ]);
        const winners = replacements.filter(
          (
            result,
          ): result is PromiseFulfilledResult<
            Awaited<ReturnType<typeof preparationService.replaceDraft>>
          > => result.status === 'fulfilled',
        );
        const rejected = replacements.filter(
          (result): result is PromiseRejectedResult =>
            result.status === 'rejected',
        );
        expect(winners).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        const winner = winners[0];
        const loser = rejected[0];
        if (!winner || !loser) {
          throw new Error(
            `Concurrent replacement expected one winner and one rejection; observed ${winners.length} winners and ${rejected.length} rejections.`,
          );
        }
        if (!(loser.reason instanceof ConflictException)) {
          const errorCode =
            loser.reason instanceof Error &&
            'code' in loser.reason &&
            typeof loser.reason.code === 'string'
              ? loser.reason.code
              : 'none';
          const rawMeta =
            loser.reason instanceof Prisma.PrismaClientKnownRequestError
              ? loser.reason.meta
              : undefined;
          const sqlState =
            typeof rawMeta?.code === 'string' ? rawMeta.code : 'none';
          const rawMessage =
            typeof rawMeta?.message === 'string'
              ? rawMeta.message.toLowerCase()
              : '';
          const rawTable = [
            'invoices',
            'electronic_invoice_preparation_currents',
            'electronic_invoice_preparation_revisions',
            'facturas_electronicas',
            'lineas_facturas_electronicas',
          ].find((table) => rawMessage.includes(table));
          const safeRawError =
            loser.reason instanceof Prisma.PrismaClientKnownRequestError &&
            loser.reason.code === 'P2010'
              ? `${sqlState}/${rawTable ?? 'table-unclassified'}`
              : 'none';
          const errorName =
            loser.reason instanceof Error
              ? loser.reason.name
              : typeof loser.reason;
          throw new Error(
            `Concurrent replacement rejection was not HTTP 409 (${errorName}; code=${errorCode}; raw=${safeRawError}).`,
          );
        }
        expect(loser.reason.getStatus()).toBe(409);

        const current =
          await admin.electronicInvoicePreparationCurrent.findUniqueOrThrow({
            where: {
              tenantId_billingInvoiceId_environment: {
                tenantId: tenantA,
                billingInvoiceId,
                environment: 'HABILITACION',
              },
            },
            select: { currentDraftId: true, revision: true, version: true },
          });
        const history =
          await admin.electronicInvoicePreparationRevision.findMany({
            where: {
              tenantId: tenantA,
              billingInvoiceId,
              environment: 'HABILITACION',
            },
            orderBy: { revision: 'asc' },
            select: {
              revision: true,
              draftId: true,
              previousDraftId: true,
              action: true,
              actorId: true,
              reason: true,
              auditEventId: true,
            },
          });
        expect(current).toMatchObject({
          currentDraftId: winner.value.id,
          revision: 2,
          version: 2,
        });
        expect(history).toHaveLength(2);
        const createdRevision = history[0];
        const replacedRevision = history[1];
        if (!createdRevision || !replacedRevision) {
          throw new Error(
            'The replacement lifecycle must retain two revisions.',
          );
        }
        expect(createdRevision).toMatchObject({
          revision: 1,
          draftId: original.id,
          previousDraftId: null,
          action: 'CREATED',
        });
        expect(replacedRevision).toMatchObject({
          revision: 2,
          draftId: winner.value.id,
          previousDraftId: original.id,
          action: 'REPLACED',
          actorId: adminA,
        });
        expect(replacedRevision.reason).toMatch(
          /^Synthetic concurrent replacement [AB]$/,
        );
        expect(typeof replacedRevision.auditEventId).toBe('string');
        expect(
          await admin.auditLog.count({
            where: {
              tenantId: tenantA,
              entityId: winner.value.id,
              action: 'ELECTRONIC_INVOICE_PREPARATION_DRAFT_REPLACED',
            },
          }),
        ).toBe(1);

        const drafts = await admin.facturaElectronica.findMany({
          where: {
            tenantId: tenantA,
            billingInvoiceId,
            ambientePreparacion: 'HABILITACION',
            versionBorradorPreparacion:
              'electronic-invoice-preparation-draft/v3',
          },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            estado: true,
            prefijo: true,
            numero: true,
            rangoNumeracionId: true,
            cufe: true,
            transmisiones: { select: { id: true } },
          },
        });
        expect(drafts).toHaveLength(2);
        expect(drafts.map(({ id }) => id).sort()).toEqual(
          [original.id, winner.value.id].sort(),
        );
        expect(
          drafts.every(
            (draft) =>
              draft.estado === 'BORRADOR' &&
              draft.prefijo === null &&
              draft.numero === null &&
              draft.rangoNumeracionId === null &&
              draft.cufe === null &&
              draft.transmisiones.length === 0,
          ),
        ).toBe(true);
      } finally {
        await admin.perfilEmisorElectronico.deleteMany({
          where: { id: fixture.issuerProfileId, tenantId: tenantA },
        });
      }
    }, 15000);

    it('rejects treatment when draft replacement wins between identity read and locks', async () => {
      raceReviewerGrants.push(
        await createRaceReviewerGrant(
          'Synthetic replacement race reviewer authority',
        ),
      );
      const declaration = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
        service.create(adminA, productA, proposal(randomUUID(), 'RACE-03')),
      );
      const decision = await inTenant(
        tenantA,
        reviewerA,
        UserRole.OPERADOR,
        () =>
          review.decide(reviewerA, productA, declaration.id, {
            idempotencyKey: randomUUID(),
            action: 'APPROVE',
            reason: 'Synthetic approval for replacement race',
            applicabilityEvidenceId,
            validFrom: '2026-12-01',
            validUntil: '2027-12-31',
          }),
      );
      const line = await createPersistedPreparationLine(
        'Synthetic treatment line where replacement wins',
      );
      const gated = fiscalTreatmentServicePausedAt('candidate');
      const applying = inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
        gated.service.apply(reviewerA, line.lineId, {
          decisionId: decision.id,
          applicabilityEvidenceId,
          applicableOn: '2026-12-05',
        }),
      );
      let replacementDraftId: string;
      try {
        await gated.reached;
        replacementDraftId = await replacePreparationDraftForRace({
          billingInvoiceId: line.billingInvoiceId,
          expectedCurrentDraftId: line.electronicInvoiceId,
        });
      } finally {
        gated.release();
      }

      await expect(applying).rejects.toThrow('revisión fiscal actual');
      expect(
        await admin.fiscalTaxTreatmentSnapshot.count({
          where: { tenantId: tenantA, electronicInvoiceLineId: line.lineId },
        }),
      ).toBe(0);
      await expect(
        admin.electronicInvoicePreparationCurrent.findUniqueOrThrow({
          where: {
            tenantId_billingInvoiceId_environment: {
              tenantId: tenantA,
              billingInvoiceId: line.billingInvoiceId,
              environment: 'HABILITACION',
            },
          },
          select: { currentDraftId: true },
        }),
      ).resolves.toMatchObject({ currentDraftId: replacementDraftId });
    }, 15000);

    it('holds Billing and current-pointer locks until treatment commits before replacement', async () => {
      raceReviewerGrants.push(
        await createRaceReviewerGrant(
          'Synthetic apply-first race reviewer authority',
        ),
      );
      const declaration = await inTenant(tenantA, adminA, UserRole.ADMIN, () =>
        service.create(adminA, productA, proposal(randomUUID(), 'RACE-04')),
      );
      const decision = await inTenant(
        tenantA,
        reviewerA,
        UserRole.OPERADOR,
        () =>
          review.decide(reviewerA, productA, declaration.id, {
            idempotencyKey: randomUUID(),
            action: 'APPROVE',
            reason: 'Synthetic approval for apply-first race',
            applicabilityEvidenceId,
            validFrom: '2026-12-01',
            validUntil: '2027-12-31',
          }),
      );
      const line = await createPersistedPreparationLine(
        'Synthetic treatment line where apply wins',
      );
      const gated = fiscalTreatmentServicePausedAt('current-pointer');
      const applying = inTenant(tenantA, reviewerA, UserRole.OPERADOR, () =>
        gated.service.apply(reviewerA, line.lineId, {
          decisionId: decision.id,
          applicabilityEvidenceId,
          applicableOn: '2026-12-05',
        }),
      );
      let replacementFinished = false;
      let replacing!: Promise<string>;
      try {
        await gated.reached;
        replacing = replacePreparationDraftForRace({
          billingInvoiceId: line.billingInvoiceId,
          expectedCurrentDraftId: line.electronicInvoiceId,
        }).finally(() => {
          replacementFinished = true;
        });
        await waitUntilInvoiceLockIsBlocked();
        expect(replacementFinished).toBe(false);
      } finally {
        gated.release();
      }

      const [snapshot, replacementDraftId] = await Promise.all([
        applying,
        replacing,
      ]);
      expect(snapshot.idempotentReplay).toBe(false);
      expect(
        await admin.fiscalTaxTreatmentSnapshot.count({
          where: { tenantId: tenantA, electronicInvoiceLineId: line.lineId },
        }),
      ).toBe(1);
      const current =
        await admin.electronicInvoicePreparationCurrent.findUniqueOrThrow({
          where: {
            tenantId_billingInvoiceId_environment: {
              tenantId: tenantA,
              billingInvoiceId: line.billingInvoiceId,
              environment: 'HABILITACION',
            },
          },
          select: { currentDraftId: true },
        });
      expect(current.currentDraftId).toBe(replacementDraftId);
      const replacement = await admin.facturaElectronica.findUniqueOrThrow({
        where: { id: replacementDraftId },
        select: { lineas: { select: { id: true } } },
      });
      expect(
        await admin.fiscalTaxTreatmentSnapshot.count({
          where: {
            tenantId: tenantA,
            electronicInvoiceLineId: replacement.lineas[0]?.id ?? '',
          },
        }),
      ).toBe(0);
    }, 15000);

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
