import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../../audit/audit.service';
import { resolveSecretEnvironment } from '../../config/secret-files';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantContextBoundary } from '../../tenant-context/tenant-context.boundary';
import { TenantContextService } from '../../tenant-context/tenant-context.service';
import {
  TenantPrismaClient,
  TenantPrismaService,
} from '../../tenant-prisma/tenant-prisma.service';
import { ElectronicInvoiceConfigurationService } from '../electronic-invoice-configuration.service';

describe('electronic invoice PostgreSQL RLS', () => {
  const suffix = randomUUID();
  const role = `rls_fe_${suffix.replaceAll('-', '')}`;
  const tenantA = `rls-fe-a-${suffix}`;
  const tenantB = `rls-fe-b-${suffix}`;
  const invoiceA = `rls-fe-invoice-a-${suffix}`;
  const invoiceB = `rls-fe-invoice-b-${suffix}`;
  const billingInvoiceA = `rls-fe-billing-a-${suffix}`;
  const billingInvoiceB = `rls-fe-billing-b-${suffix}`;
  const customerA = `rls-fe-customer-a-${suffix}`;
  const customerB = `rls-fe-customer-b-${suffix}`;
  const profileA = `rls-fe-profile-a-${suffix}`;
  const profileB = `rls-fe-profile-b-${suffix}`;
  const rangeA = `rls-fe-range-a-${suffix}`;
  const rangeB = `rls-fe-range-b-${suffix}`;
  const preparationDraftA = `rls-fe-preparation-draft-a-${suffix}`;
  const tenantContext = new TenantContextService();
  const prisma = new PrismaService({
    get: (key: string) =>
      key === 'databaseUrl'
        ? resolveSecretEnvironment('DATABASE_URL')
        : undefined,
  } as ConfigService);
  const tenantPrisma = new TenantPrismaService(
    { $transaction: runAsRlsRole } as unknown as PrismaService,
    new TenantContextBoundary(tenantContext),
  );
  const auditLog = jest.fn().mockResolvedValue(undefined);
  const audit = { log: auditLog } as unknown as AuditService;
  const configuration = new ElectronicInvoiceConfigurationService(
    tenantPrisma,
    audit,
  );

  beforeAll(async () => {
    await prisma.$connect();
    await prisma.$executeRawUnsafe(
      `CREATE ROLE "${role}" NOLOGIN NOSUPERUSER NOBYPASSRLS`,
    );
    await prisma.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${role}"`);
    await prisma.$executeRawUnsafe(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "facturas_electronicas", "lineas_facturas_electronicas", "perfiles_emisor_electronicos", "rangos_numeracion_electronica" TO "${role}"`,
    );
    await prisma.$executeRawUnsafe(
      `GRANT SELECT ON TABLE "invoices" TO "${role}"`,
    );
    await prisma.$executeRawUnsafe(
      `GRANT SELECT, INSERT ON TABLE "electronic_invoice_preparation_revisions" TO "${role}"`,
    );
    await prisma.$executeRawUnsafe(
      `GRANT SELECT, INSERT, UPDATE ON TABLE "electronic_invoice_preparation_currents" TO "${role}"`,
    );

    await prisma.tenant.createMany({
      data: [
        tenantData(tenantA, `91${suffix.slice(0, 9)}`),
        tenantData(tenantB, `92${suffix.slice(0, 9)}`),
      ],
    });
    await prisma.customer.createMany({
      data: [
        {
          id: customerA,
          tenantId: tenantA,
          razonSocial: 'Cliente de prueba A',
          nit: `93${suffix.slice(0, 9)}`,
        },
        {
          id: customerB,
          tenantId: tenantB,
          razonSocial: 'Cliente de prueba B',
          nit: `94${suffix.slice(0, 9)}`,
        },
      ],
    });
    await prisma.invoice.createMany({
      data: [
        {
          id: billingInvoiceA,
          tenantId: tenantA,
          customerId: customerA,
          numero: `RLS-A-${suffix}`,
          subtotal: 100,
          impuestos: 19,
          total: 119,
        },
        {
          id: billingInvoiceB,
          tenantId: tenantB,
          customerId: customerB,
          numero: `RLS-B-${suffix}`,
          subtotal: 100,
          impuestos: 19,
          total: 119,
        },
      ],
    });
    await prisma.perfilEmisorElectronico.createMany({
      data: [
        { id: profileA, tenantId: tenantA, ambiente: 'PRODUCCION' },
        { id: profileB, tenantId: tenantB, ambiente: 'PRODUCCION' },
      ],
    });
    await prisma.rangoNumeracionElectronica.createMany({
      data: [
        rangeData(rangeA, profileA, tenantA),
        rangeData(rangeB, profileB, tenantB),
      ],
    });
    await prisma.facturaElectronica.createMany({
      data: [
        { id: invoiceA, tenantId: tenantA, billingInvoiceId: billingInvoiceA },
        { id: invoiceB, tenantId: tenantB, billingInvoiceId: billingInvoiceB },
      ],
    });
    await prisma.lineaFacturaElectronica.createMany({
      data: [lineData(tenantA, invoiceA), lineData(tenantB, invoiceB)],
    });
  });

  afterAll(async () => {
    try {
      // Numbered invoices are immutable; the disposable database owns these
      // test fixtures and its teardown removes them after the suite finishes.
      await prisma.$executeRawUnsafe(
        `REVOKE ALL PRIVILEGES ON TABLE "facturas_electronicas", "lineas_facturas_electronicas", "perfiles_emisor_electronicos", "rangos_numeracion_electronica", "invoices", "electronic_invoice_preparation_revisions", "electronic_invoice_preparation_currents" FROM "${role}"`,
      );
      await prisma.$executeRawUnsafe(
        `REVOKE ALL PRIVILEGES ON SCHEMA public FROM "${role}"`,
      );
      await prisma.$executeRawUnsafe(`DROP ROLE IF EXISTS "${role}"`);
    } finally {
      await prisma.$disconnect();
    }
  });

  it('isolates root documents and lines by tenant, including nested reads', async () => {
    const result = await runAsTenant(tenantA, () =>
      tenantPrisma.execute((client) =>
        client.facturaElectronica.findMany({
          include: { lineas: true },
        }),
      ),
    );

    expect(result.map(({ id }) => id)).toEqual([invoiceA]);
    expect(result[0].lineas).toHaveLength(1);
    expect(result[0].lineas[0].tenantId).toBe(tenantA);
    await expect(
      runAsTenant(tenantA, () =>
        tenantPrisma.execute((client) =>
          client.facturaElectronica.findUnique({ where: { id: invoiceB } }),
        ),
      ),
    ).resolves.toBeNull();
  });

  it('keeps the Billing source relation tenant-scoped and rejects cross-tenant links', async () => {
    const linked = await runAsTenant(tenantA, () =>
      tenantPrisma.execute((client) =>
        client.facturaElectronica.findMany({
          select: {
            id: true,
            billingInvoice: { select: { id: true, tenantId: true } },
          },
        }),
      ),
    );

    expect(linked).toEqual([
      {
        id: invoiceA,
        billingInvoice: { id: billingInvoiceA, tenantId: tenantA },
      },
    ]);

    await expect(
      runAsTenant(tenantA, () =>
        tenantPrisma.execute((client) =>
          client.facturaElectronica.create({
            data: {
              id: `rls-fe-cross-link-${suffix}`,
              tenantId: tenantA,
              billingInvoiceId: billingInvoiceB,
            },
          }),
        ),
      ),
    ).rejects.toThrow();
  });

  it('isolates lifecycle history by tenant and protects append-only revisions and the current pointer', async () => {
    await createPreparationLifecycleDraft(preparationDraftA);

    const tenantAState = await runAsTenant(tenantA, () =>
      tenantPrisma.execute(async (client) => ({
        currents: await client.electronicInvoicePreparationCurrent.findMany({
          where: { billingInvoiceId: billingInvoiceA },
        }),
        revisions: await client.electronicInvoicePreparationRevision.findMany({
          where: { billingInvoiceId: billingInvoiceA },
        }),
      })),
    );
    expect(tenantAState.currents).toMatchObject([
      {
        tenantId: tenantA,
        billingInvoiceId: billingInvoiceA,
        environment: 'PRODUCCION',
        currentDraftId: preparationDraftA,
        revision: 1,
      },
    ]);
    expect(tenantAState.revisions).toMatchObject([
      {
        tenantId: tenantA,
        billingInvoiceId: billingInvoiceA,
        draftId: preparationDraftA,
        action: 'BASELINE_IMPORTED',
        actorId: null,
      },
    ]);

    const tenantBState = await runAsTenant(tenantB, () =>
      tenantPrisma.execute(async (client) => ({
        currents: await client.electronicInvoicePreparationCurrent.findMany({
          where: { billingInvoiceId: billingInvoiceA },
        }),
        revisions: await client.electronicInvoicePreparationRevision.findMany({
          where: { billingInvoiceId: billingInvoiceA },
        }),
      })),
    );
    expect(tenantBState).toEqual({ currents: [], revisions: [] });
    await expect(
      runAsRlsRole(async (client) => ({
        currents: await client.electronicInvoicePreparationCurrent.findMany(),
        revisions: await client.electronicInvoicePreparationRevision.findMany(),
      })),
    ).resolves.toEqual({ currents: [], revisions: [] });

    await expect(
      runAsTenant(tenantA, () =>
        tenantPrisma.execute((client) =>
          client.electronicInvoicePreparationRevision.updateMany({
            where: { tenantId: tenantA, draftId: preparationDraftA },
            data: { reason: 'mutación de historial' },
          }),
        ),
      ),
    ).rejects.toThrow();
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "electronic_invoice_preparation_revisions" SET "reason" = 'alteración histórica' WHERE "tenantId" = '${tenantA}' AND "draftId" = '${preparationDraftA}'`,
      ),
    ).rejects.toThrow(
      'Electronic invoice preparation revisions are append-only',
    );
    await expect(
      runAsTenant(tenantA, () =>
        tenantPrisma.execute((client) =>
          client.electronicInvoicePreparationCurrent.updateMany({
            where: {
              tenantId: tenantA,
              billingInvoiceId: billingInvoiceA,
              environment: 'PRODUCCION',
              currentDraftId: preparationDraftA,
            },
            data: { version: 2 },
          }),
        ),
      ),
    ).rejects.toThrow();
    await expect(
      prisma.$executeRawUnsafe(
        `DELETE FROM "electronic_invoice_preparation_currents" WHERE "tenantId" = '${tenantA}' AND "billingInvoiceId" = '${billingInvoiceA}' AND "environment" = 'PRODUCCION'`,
      ),
    ).rejects.toThrow('The current preparation pointer cannot be deleted');
  });

  it('restricts nullable fiscal units and immutable issuance state to tagged preparation drafts', async () => {
    const draftId = `rls-fe-draft-${suffix}`;
    const sourceHash = 'a'.repeat(64);
    const preparationHash = 'b'.repeat(64);
    await createPreparationLifecycleDraft(
      draftId,
      sourceHash,
      preparationHash,
      'HABILITACION',
    );

    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "facturas_electronicas" SET "estado" = 'LISTA_PARA_EMITIR' WHERE "id" = '${draftId}' AND "tenantId" = '${tenantA}'`,
      ),
    ).rejects.toThrow('A persisted preparation draft snapshot is immutable');
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "facturas_electronicas" SET "prefijo" = 'RLS' WHERE "id" = '${draftId}' AND "tenantId" = '${tenantA}'`,
      ),
    ).rejects.toThrow('A persisted preparation draft snapshot is immutable');
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "facturas_electronicas" SET "adquirenteSnapshot" = '{}'::jsonb WHERE "id" = '${draftId}' AND "tenantId" = '${tenantA}'`,
      ),
    ).rejects.toThrow('A persisted preparation draft snapshot is immutable');
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "facturas_electronicas" SET "hashContextoPreparacion" = '${'c'.repeat(64)}' WHERE "id" = '${draftId}' AND "tenantId" = '${tenantA}'`,
      ),
    ).rejects.toThrow('A persisted preparation draft snapshot is immutable');
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "lineas_facturas_electronicas" SET "descripcion" = 'Snapshot alterado' WHERE "facturaElectronicaId" = '${draftId}' AND "tenantId" = '${tenantA}'`,
      ),
    ).rejects.toThrow('Persisted preparation draft lines are immutable');
    await expect(
      prisma.$executeRawUnsafe(
        `DELETE FROM "lineas_facturas_electronicas" WHERE "facturaElectronicaId" = '${draftId}' AND "tenantId" = '${tenantA}'`,
      ),
    ).rejects.toThrow('Persisted preparation draft lines are immutable');
    await expect(
      prisma.$executeRawUnsafe(
        `INSERT INTO "lineas_facturas_electronicas" ("id", "createdAt", "tenantId", "facturaElectronicaId", "productoSnapshot", "descripcion", "unidad", "cantidad", "valorUnitario", "descuento", "subtotal", "impuestos", "total") VALUES ('rls-fe-draft-extra-line-${suffix}', CURRENT_TIMESTAMP, '${tenantA}', '${draftId}', '{"source":"BILLING_FROZEN_LINE","sourceBillingLineId":"billing-line-extra","sourceHash":"${sourceHash}"}'::jsonb, 'Línea añadida después del snapshot', 'NIU', 1, 100, 0, 100, 19, 119)`,
      ),
    ).rejects.toThrow(
      'Preparation draft already contains its complete line snapshot',
    );
    await expect(
      prisma.$executeRawUnsafe(
        `INSERT INTO "transmisiones_facturas_electronicas" ("id", "createdAt", "tenantId", "facturaElectronicaId", "eventoId", "claveIdempotencia", "versionPayload", "hashPayload", "payloadCanonico", "providerId", "contractVersion") VALUES ('rls-fe-draft-transmission-${suffix}', CURRENT_TIMESTAMP, '${tenantA}', '${draftId}', 'ISSUE', '${'b'.repeat(64)}', 'payload-v1', '${'c'.repeat(64)}', '{}', 'MATIAS', 'matias-sandbox/v1')`,
      ),
    ).rejects.toThrow('A persisted preparation draft cannot be transmitted');
    await expect(
      prisma.$executeRawUnsafe(
        `INSERT INTO "facturas_electronicas" ("id", "createdAt", "updatedAt", "tenantId", "billingInvoiceId", "ambientePreparacion", "versionBorradorPreparacion", "hashOrigenPreparacion", "hashContextoPreparacion") VALUES ('${draftId}-legacy-version', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, '${tenantA}', '${billingInvoiceA}', 'PRODUCCION', 'electronic-invoice-preparation-draft/v2', '${sourceHash}', '${preparationHash}')`,
      ),
    ).rejects.toThrow();
    await expect(
      prisma.$executeRawUnsafe(
        `INSERT INTO "lineas_facturas_electronicas" ("id", "createdAt", "tenantId", "facturaElectronicaId", "descripcion", "unidad", "cantidad", "valorUnitario", "descuento", "subtotal", "impuestos", "total") VALUES ('rls-fe-legacy-null-line-${suffix}', CURRENT_TIMESTAMP, '${tenantA}', '${invoiceA}', 'Línea heredada', NULL, 1, 100, 0, 100, 19, 119)`,
      ),
    ).rejects.toThrow(
      'An unresolved fiscal unit is allowed only on a tagged preparation draft',
    );
  });

  it('rejects a v3 draft that commits without every expected frozen Billing line', async () => {
    const draftId = `rls-fe-draft-incomplete-${suffix}`;
    const sourceHash = 'd'.repeat(64);
    const preparationHash = 'e'.repeat(64);

    await expect(
      runAsTenant(tenantB, () =>
        tenantPrisma.execute((client) =>
          client.$executeRawUnsafe(
            `INSERT INTO "facturas_electronicas" ("id", "createdAt", "updatedAt", "tenantId", "billingInvoiceId", "ambientePreparacion", "versionBorradorPreparacion", "hashOrigenPreparacion", "hashContextoPreparacion", "lineasBorradorEsperadas") VALUES ('${draftId}', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, '${tenantB}', '${billingInvoiceB}', 'PRODUCCION', 'electronic-invoice-preparation-draft/v3', '${sourceHash}', '${preparationHash}', 1)`,
          ),
        ),
      ),
    ).rejects.toThrow(
      /A persisted preparation draft must contain exactly its expected frozen Billing lines|Every tagged preparation draft requires an immutable lifecycle event/,
    );
  });

  it('prevents a Billing tenant change from moving the linked fiscal record', async () => {
    await expect(
      prisma.invoice.update({
        where: { id: billingInvoiceA },
        data: { tenantId: tenantB },
      }),
    ).rejects.toThrow();

    const fiscalInvoice = await prisma.facturaElectronica.findUniqueOrThrow({
      where: { id: invoiceA },
      select: { tenantId: true, billingInvoiceId: true },
    });
    expect(fiscalInvoice).toEqual({
      tenantId: tenantA,
      billingInvoiceId: billingInvoiceA,
    });
  });

  it('denies cross-tenant inserts and hides rows without tenant context', async () => {
    await expect(
      runAsTenant(tenantA, () =>
        tenantPrisma.execute((client) =>
          client.facturaElectronica.create({
            data: { id: `rls-fe-forged-${suffix}`, tenantId: tenantB },
          }),
        ),
      ),
    ).rejects.toThrow();
    await expect(
      runAsTenant(tenantA, () =>
        tenantPrisma.execute((client) =>
          client.lineaFacturaElectronica.create({
            data: lineData(tenantB, invoiceB),
          }),
        ),
      ),
    ).rejects.toThrow();

    const unscoped = await runAsRlsRole((client) =>
      client.facturaElectronica.findMany(),
    );
    expect(unscoped).toEqual([]);
    const unscopedLines = await runAsRlsRole((client) =>
      client.lineaFacturaElectronica.findMany(),
    );
    expect(unscopedLines).toEqual([]);
    await expect(
      runAsTenant(tenantA, () =>
        tenantPrisma.execute((client) =>
          client.perfilEmisorElectronico.create({
            data: { tenantId: tenantB, ambiente: 'HABILITACION' },
          }),
        ),
      ),
    ).rejects.toThrow();
    const unscopedProfiles = await runAsRlsRole((client) =>
      client.perfilEmisorElectronico.findMany(),
    );
    expect(unscopedProfiles).toEqual([]);
    const unscopedRanges = await runAsRlsRole((client) =>
      client.rangoNumeracionElectronica.findMany(),
    );
    expect(unscopedRanges).toEqual([]);
  });

  it('requires a number before processing and freezes snapshots after numbering', async () => {
    await expect(
      prisma.facturaElectronica.create({
        data: {
          id: `rls-fe-unqueued-${suffix}`,
          tenantId: tenantA,
          estado: 'EN_COLA',
        },
      }),
    ).rejects.toThrow();

    await prisma.$transaction(async (tx) => {
      await tx.rangoNumeracionElectronica.update({
        where: { id: rangeA },
        data: { ultimoNumeroAsignado: 1 },
      });
      await tx.facturaElectronica.update({
        where: { id: invoiceA },
        data: {
          estado: 'EN_COLA',
          prefijo: 'RLS',
          numero: 1,
          rangoNumeracionId: rangeA,
          fechaEmision: new Date('2026-10-15T00:00:00.000Z'),
        },
      });
    });
    await expect(
      prisma.facturaElectronica.update({
        where: { id: invoiceA },
        data: { subtotal: 1 },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.facturaElectronica.delete({ where: { id: invoiceA } }),
    ).rejects.toThrow();
    await expect(
      prisma.lineaFacturaElectronica.updateMany({
        where: { facturaElectronicaId: invoiceA, tenantId: tenantA },
        data: { descripcion: 'Alteración posterior a numeración' },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.lineaFacturaElectronica.create({
        data: lineData(tenantA, invoiceA),
      }),
    ).rejects.toThrow();

    await expect(
      prisma.facturaElectronica.update({
        where: { id: invoiceA },
        data: { estado: 'EN_TRANSMISION' },
      }),
    ).resolves.toMatchObject({ estado: 'EN_TRANSMISION' });
  });

  it('allocates numbers atomically and rolls them back with the invoice transaction', async () => {
    const allocate = () =>
      runAsTenant(tenantB, () =>
        tenantPrisma.execute(() =>
          configuration.allocateNextNumber({
            tenantId: tenantB,
            userId: 'rls-fe-test-user',
            rangeId: rangeB,
            ambiente: 'PRODUCCION',
            fechaEmision: new Date('2026-10-15T00:00:00.000Z'),
          }),
        ),
      );

    await expect(
      runAsTenant(tenantB, () =>
        tenantPrisma.execute(async () => {
          await configuration.allocateNextNumber({
            tenantId: tenantB,
            userId: 'rls-fe-test-user',
            rangeId: rangeB,
            ambiente: 'PRODUCCION',
            fechaEmision: new Date('2026-10-15T00:00:00.000Z'),
          });
          throw new Error('rollback expected');
        }),
      ),
    ).rejects.toThrow('rollback expected');

    // The audit entry participates in the same transaction, so the audit
    // service is invoked before the caller decides to roll the transaction
    // back. Ignore that rolled-back invocation when asserting committed ones.
    auditLog.mockClear();

    await expect(allocate()).resolves.toMatchObject({
      numero: 1,
      prefijo: 'RLS',
    });
    const concurrent = await Promise.all([allocate(), allocate()]);
    expect(concurrent.map(({ numero }) => numero).sort()).toEqual([2, 3]);
    expect(auditLog).toHaveBeenCalledTimes(3);

    await runAsTenant(tenantB, () =>
      configuration.deactivateNumberingRange('rls-fe-test-user', rangeB, {
        motivo: 'Rango de prueba retirado',
      }),
    );
    await expect(
      prisma.rangoNumeracionElectronica.update({
        where: { id: rangeB },
        data: { motivoInactivacion: 'Cambio de motivo historico' },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.rangoNumeracionElectronica.update({
        where: { id: rangeB },
        data: { ultimoNumeroAsignado: 4 },
      }),
    ).rejects.toThrow();
  });

  function runAsRlsRole<T>(
    work: (client: TenantPrismaClient) => Promise<T>,
  ): Promise<T> {
    return prisma.$transaction(async (client) => {
      await client.$executeRawUnsafe(`SET LOCAL ROLE "${role}"`);
      return work(client);
    });
  }

  async function createPreparationLifecycleDraft(
    draftId: string,
    sourceHash = 'a'.repeat(64),
    preparationHash = 'b'.repeat(64),
    environment: 'HABILITACION' | 'PRODUCCION' = 'PRODUCCION',
  ) {
    const lineId = `${draftId}-line`;
    await prisma.$transaction(async (tx) => {
      await tx.facturaElectronica.create({
        data: {
          id: draftId,
          tenantId: tenantA,
          billingInvoiceId: billingInvoiceA,
          ambientePreparacion: environment,
          versionBorradorPreparacion: 'electronic-invoice-preparation-draft/v3',
          hashOrigenPreparacion: sourceHash,
          hashContextoPreparacion: preparationHash,
          lineasBorradorEsperadas: 1,
          estado: 'BORRADOR',
          lineas: {
            create: {
              productoSnapshot: {
                source: 'BILLING_FROZEN_LINE',
                sourceBillingLineId: 'billing-line-a',
                sourceHash,
              },
              descripcion: 'Borrador de preparación sintético',
              unidad: null,
              cantidad: 1,
              valorUnitario: 100,
              descuento: 0,
              subtotal: 100,
              impuestos: 19,
              total: 119,
            },
          },
        },
      });
      await tx.electronicInvoicePreparationRevision.create({
        data: {
          id: `rls-fe-preparation-baseline-${draftId}`,
          tenantId: tenantA,
          billingInvoiceId: billingInvoiceA,
          environment,
          revision: 1,
          draftId,
          action: 'BASELINE_IMPORTED',
        },
      });
      await tx.electronicInvoicePreparationCurrent.create({
        data: {
          tenantId: tenantA,
          billingInvoiceId: billingInvoiceA,
          environment,
          currentDraftId: draftId,
          revision: 1,
          version: 1,
        },
      });
    });
    return lineId;
  }

  function runAsTenant<T>(
    tenantId: string,
    work: () => Promise<T>,
  ): Promise<T> {
    return tenantContext.run(
      {
        tenantId,
        userId: 'rls-fe-test-user',
        rol: 'ADMIN',
        email: 'rls-fe-test@example.com',
      },
      work,
    );
  }

  function tenantData(id: string, nit: string) {
    return {
      id,
      nombre: `Tenant FE ${id}`,
      nit,
      digitoVerif: '1',
      razonSocial: `Tenant FE ${id}`,
    };
  }

  function rangeData(id: string, perfilEmisorId: string, tenantId: string) {
    return {
      id,
      tenantId,
      perfilEmisorId,
      numeroAutorizacion: '187600000001',
      fechaAutorizacion: new Date('2026-10-01T00:00:00.000Z'),
      vigenciaDesde: new Date('2026-10-01T00:00:00.000Z'),
      vigenciaHasta: new Date('2026-12-31T00:00:00.000Z'),
      prefijo: 'RLS',
      numeroDesde: 1,
      numeroHasta: 10,
      ultimoNumeroAsignado: 0,
    };
  }

  function lineData(tenantId: string, facturaElectronicaId: string) {
    return {
      tenantId,
      facturaElectronicaId,
      descripcion: 'Servicio de prueba',
      unidad: 'NIU',
      cantidad: 1,
      valorUnitario: 100,
      subtotal: 100,
      impuestos: 19,
      total: 119,
    };
  }
});
