import { Prisma, PrismaClient, UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { assertDisposableDatabaseUrl } from '../config/disposable-database-url';
import { resolveSecretEnvironment } from '../config/secret-files';
import { PrismaService } from '../prisma/prisma.service';
import { TenantContextBoundary } from '../tenant-context/tenant-context.boundary';
import { TenantContextService } from '../tenant-context/tenant-context.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { ElectronicInvoiceConfigurationService } from './electronic-invoice-configuration.service';

describe('electronic invoice issuer profile configuration PostgreSQL RLS', () => {
  const suffix = randomUUID().replaceAll('-', '');
  const role = `rls_fe_profile_${suffix}`;
  const tenantA = `fe-profile-a-${suffix}`;
  const tenantB = `fe-profile-b-${suffix}`;
  const adminA = randomUUID();
  const adminB = randomUUID();
  const profileAProduction = randomUUID();
  const profileAHabilitation = randomUUID();
  const profileBProduction = randomUUID();
  const rangeAProduction = randomUUID();
  const rangeAHabilitation = randomUUID();
  const rangeBProduction = randomUUID();
  const databaseUrl = resolveSecretEnvironment('DATABASE_URL');
  const prisma = (databaseUrl
    ? new PrismaClient({ datasourceUrl: databaseUrl })
    : new PrismaClient()) as unknown as PrismaService;
  const tenantContext = new TenantContextService();
  let connected = false;

  const rolePrisma = {
    $transaction: <T>(
      work: (tx: Prisma.TransactionClient) => Promise<T>,
      options?: {
        maxWait?: number;
        timeout?: number;
        isolationLevel?: Prisma.TransactionIsolationLevel;
      },
    ) =>
      prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL ROLE "${role}"`);
        return work(tx);
      }, options),
  } as unknown as PrismaService;
  const tenantPrisma = new TenantPrismaService(
    rolePrisma,
    new TenantContextBoundary(tenantContext),
  );
  const audit = new AuditService(rolePrisma, tenantPrisma, tenantContext);
  const configuration = new ElectronicInvoiceConfigurationService(
    tenantPrisma,
    audit,
  );

  beforeAll(async () => {
    assertDisposableDatabaseUrl(databaseUrl, 'DATABASE_URL');
    if (
      !resolveSecretEnvironment('AUDIT_LOG_SIGNING_KEY') ||
      !resolveSecretEnvironment('AUDIT_LOG_SIGNING_KEY_ID')
    ) {
      throw new Error(
        'Disposable CI AuditLog signing material must be provisioned for this PostgreSQL test.',
      );
    }

    await prisma.$connect();
    connected = true;
    await prisma.$executeRawUnsafe(
      `CREATE ROLE "${role}" NOLOGIN NOSUPERUSER NOBYPASSRLS`,
    );
    await prisma.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${role}"`);
    await prisma.$executeRawUnsafe(
      `GRANT SELECT, INSERT, UPDATE ON TABLE public.perfiles_emisor_electronicos TO "${role}"`,
    );
    await prisma.$executeRawUnsafe(
      `GRANT SELECT ON TABLE public.tenants, public.users, public.rangos_numeracion_electronica TO "${role}"`,
    );
    await prisma.$executeRawUnsafe(
      `GRANT USAGE ON SCHEMA audit_private TO "${role}"`,
    );
    for (const functionName of [
      'current_tenant_id()',
      'current_actor_id()',
      'current_actor_type()',
    ]) {
      await prisma.$executeRawUnsafe(
        `GRANT EXECUTE ON FUNCTION audit_private.${functionName} TO "${role}"`,
      );
    }
    await prisma.$executeRawUnsafe(
      `GRANT EXECUTE ON FUNCTION audit_private.append_audit_event(text, bytea, text) TO "${role}"`,
    );

    await prisma.tenant.createMany({
      data: [tenantData(tenantA, '91'), tenantData(tenantB, '92')],
    });
    await prisma.user.createMany({
      data: [userData(adminA, tenantA, 'a'), userData(adminB, tenantB, 'b')],
    });
    await prisma.perfilEmisorElectronico.createMany({
      data: [
        {
          id: profileAProduction,
          tenantId: tenantA,
          ambiente: 'PRODUCCION',
          responsabilidadesTributarias: ['O-13', 'O-15'],
          zonaHorariaFiscal: null,
        },
        {
          id: profileAHabilitation,
          tenantId: tenantA,
          ambiente: 'HABILITACION',
          responsabilidadesTributarias: ['O-13'],
          zonaHorariaFiscal: 'UTC',
        },
        {
          id: profileBProduction,
          tenantId: tenantB,
          ambiente: 'PRODUCCION',
          responsabilidadesTributarias: ['O-15'],
          zonaHorariaFiscal: 'America/Bogota',
        },
      ],
    });
    await prisma.rangoNumeracionElectronica.createMany({
      data: [
        rangeData(rangeAProduction, tenantA, profileAProduction, 'RLSA'),
        rangeData(rangeAHabilitation, tenantA, profileAHabilitation, 'RLSH'),
        rangeData(rangeBProduction, tenantB, profileBProduction, 'RLSB'),
      ],
    });
  }, 30000);

  afterAll(async () => {
    if (!connected) return;
    try {
      await prisma.auditLog.deleteMany({
        where: { tenantId: { in: [tenantA, tenantB] } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: [adminA, adminB] } },
      });
      await prisma.tenant.deleteMany({
        where: { id: { in: [tenantA, tenantB] } },
      });
    } finally {
      try {
        await dropTestRole();
      } finally {
        await prisma.$disconnect();
      }
    }
  }, 30000);

  it('keeps profiles tenant and environment scoped, preserves historical responsibilities and ranges, and audits the change', async () => {
    const rangesBefore = await readTestRanges();
    const legacyProfile = await runAsTenant(
      tenantA,
      adminA,
      UserRole.ADMIN,
      () =>
        tenantPrisma.execute((tx) =>
          tx.perfilEmisorElectronico.findUnique({
            where: {
              tenantId_ambiente: {
                tenantId: tenantA,
                ambiente: 'PRODUCCION',
              },
            },
            select: {
              id: true,
              responsabilidadesTributarias: true,
              responsabilidadesTributariasReferencias: true,
              zonaHorariaFiscal: true,
            },
          }),
        ),
    );
    expect(legacyProfile).toEqual({
      id: profileAProduction,
      responsabilidadesTributarias: ['O-13', 'O-15'],
      responsabilidadesTributariasReferencias: [],
      zonaHorariaFiscal: null,
    });

    const updated = await runAsTenant(tenantA, adminA, UserRole.ADMIN, () =>
      configuration.upsertIssuerProfile(adminA, {
        ambiente: 'PRODUCCION',
        responsabilidadesTributarias: ['O-13', 'O-15'],
        responsabilidadesTributariasReferencias: [
          { declarationValue: 'O-13', dianCode: 'O-13' },
        ],
        zonaHorariaFiscal: 'America/Bogota',
        motivo: 'Configurar zona horaria fiscal',
      }),
    );
    expect(updated).toMatchObject({
      id: profileAProduction,
      tenantId: tenantA,
      ambiente: 'PRODUCCION',
      responsabilidadesTributarias: ['O-13', 'O-15'],
      zonaHorariaFiscal: 'America/Bogota',
    });
    const updatedReferences =
      updated.responsabilidadesTributariasReferencias as unknown as {
        declarationValue: string;
        selectionSource: string;
        candidate: {
          code: string;
          catalogVersion: string | null;
          validFrom: string | null;
          sourceWorkbookPath: string;
        };
      }[];
    expect(updatedReferences).toHaveLength(1);
    expect(updatedReferences[0]).toMatchObject({
      declarationValue: 'O-13',
      selectionSource: 'ADMIN_EXPLICIT_CANDIDATE_SELECTION',
      candidate: {
        code: 'O-13',
        catalogVersion: null,
        validFrom: null,
        sourceWorkbookPath:
          'Anexo técnico/Tablas referenciadas/13.2.6.1 Responsabilidades fiscales.xlsx',
      },
    });

    const visibleA = await runAsTenant(tenantA, adminA, UserRole.ADMIN, () =>
      tenantPrisma.execute((tx) =>
        tx.perfilEmisorElectronico.findMany({
          select: {
            id: true,
            tenantId: true,
            ambiente: true,
            responsabilidadesTributariasReferencias: true,
          },
          orderBy: { ambiente: 'asc' },
        }),
      ),
    );
    const visibleB = await runAsTenant(tenantB, adminB, UserRole.ADMIN, () =>
      tenantPrisma.execute((tx) =>
        tx.perfilEmisorElectronico.findMany({
          select: {
            id: true,
            tenantId: true,
            ambiente: true,
            responsabilidadesTributariasReferencias: true,
          },
        }),
      ),
    );
    expect(visibleA.map(({ tenantId }) => tenantId)).toEqual([
      tenantA,
      tenantA,
    ]);
    expect(visibleB).toEqual([
      {
        id: profileBProduction,
        tenantId: tenantB,
        ambiente: 'PRODUCCION',
        responsabilidadesTributariasReferencias: [],
      },
    ]);

    const deniedCrossTenantUpdate = await runAsTenant(
      tenantA,
      adminA,
      UserRole.ADMIN,
      () =>
        tenantPrisma.execute((tx) =>
          tx.perfilEmisorElectronico.updateMany({
            where: {
              tenantId: tenantB,
              ambiente: 'PRODUCCION',
            },
            data: { zonaHorariaFiscal: 'UTC' },
          }),
        ),
    );
    expect(deniedCrossTenantUpdate.count).toBe(0);

    const profiles = await prisma.perfilEmisorElectronico.findMany({
      where: { tenantId: { in: [tenantA, tenantB] } },
      orderBy: [{ tenantId: 'asc' }, { ambiente: 'asc' }],
      select: {
        id: true,
        tenantId: true,
        ambiente: true,
        responsabilidadesTributarias: true,
        responsabilidadesTributariasReferencias: true,
        zonaHorariaFiscal: true,
      },
    });
    expect(
      profiles.map(
        ({
          id,
          tenantId,
          ambiente,
          responsabilidadesTributarias,
          zonaHorariaFiscal,
        }) => ({
          id,
          tenantId,
          ambiente,
          responsabilidadesTributarias,
          zonaHorariaFiscal,
        }),
      ),
    ).toEqual(
      [
        {
          id: profileAProduction,
          tenantId: tenantA,
          ambiente: 'PRODUCCION',
          responsabilidadesTributarias: ['O-13', 'O-15'],
          zonaHorariaFiscal: 'America/Bogota',
        },
        {
          id: profileAHabilitation,
          tenantId: tenantA,
          ambiente: 'HABILITACION',
          responsabilidadesTributarias: ['O-13'],
          zonaHorariaFiscal: 'UTC',
        },
        {
          id: profileBProduction,
          tenantId: tenantB,
          ambiente: 'PRODUCCION',
          responsabilidadesTributarias: ['O-15'],
          zonaHorariaFiscal: 'America/Bogota',
        },
      ].sort((left, right) =>
        `${left.tenantId}:${left.ambiente}`.localeCompare(
          `${right.tenantId}:${right.ambiente}`,
        ),
      ),
    );
    const alphaProduction = profiles.find(
      ({ id }) => id === profileAProduction,
    );
    const alphaHabilitation = profiles.find(
      ({ id }) => id === profileAHabilitation,
    );
    const betaProduction = profiles.find(({ id }) => id === profileBProduction);
    expect(
      alphaProduction?.responsabilidadesTributariasReferencias,
    ).toHaveLength(1);
    expect(alphaHabilitation?.responsabilidadesTributariasReferencias).toEqual(
      [],
    );
    expect(betaProduction?.responsabilidadesTributariasReferencias).toEqual([]);

    const auditEvents = await prisma.auditLog.findMany({
      where: {
        tenantId: tenantA,
        action: 'ELECTRONIC_INVOICE_ISSUER_PROFILE_UPDATED',
        entityId: profileAProduction,
      },
      select: {
        tenantId: true,
        actorId: true,
        action: true,
        entityType: true,
        entityId: true,
        metadata: true,
      },
    });
    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0]).toMatchObject({
      tenantId: tenantA,
      actorId: adminA,
      action: 'ELECTRONIC_INVOICE_ISSUER_PROFILE_UPDATED',
      entityType: 'PerfilEmisorElectronico',
      entityId: profileAProduction,
      metadata: {
        ambiente: 'PRODUCCION',
        fields: [
          'zonaHorariaFiscal',
          'responsabilidadesTributariasReferencias',
        ],
        reason: 'Configurar zona horaria fiscal',
      },
    });

    expect(await readTestRanges()).toEqual(rangesBefore);
  });

  async function readTestRanges() {
    return prisma.rangoNumeracionElectronica.findMany({
      where: { tenantId: { in: [tenantA, tenantB] } },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        tenantId: true,
        perfilEmisorId: true,
        tipoDocumento: true,
        numeroAutorizacion: true,
        fechaAutorizacion: true,
        vigenciaDesde: true,
        vigenciaHasta: true,
        prefijo: true,
        numeroDesde: true,
        numeroHasta: true,
        ultimoNumeroAsignado: true,
        estado: true,
      },
    });
  }

  function runAsTenant<T>(
    tenantId: string,
    userId: string,
    rol: UserRole,
    work: () => Promise<T>,
  ) {
    return tenantContext.run(
      {
        tenantId,
        userId,
        rol,
        email: `admin-${tenantId}@example.test`,
      },
      work,
    );
  }

  function tenantData(id: string, nitPrefix: string) {
    const numericSuffix = String(
      Number.parseInt(suffix.slice(0, 8), 16),
    ).padStart(10, '0');
    return {
      id,
      nombre: `Tenant fiscal profile ${id}`,
      nit: `${nitPrefix}${numericSuffix}`,
      digitoVerif: '1',
      razonSocial: `Tenant fiscal profile ${id}`,
    };
  }

  function userData(id: string, tenantId: string, suffixValue: string) {
    return {
      id,
      tenantId,
      email: `fiscal-profile-${suffixValue}-${id}@example.test`,
      passwordHash: 'not-a-real-password-hash',
      nombre: 'Fiscal profile',
      apellido: 'Test',
      rol: UserRole.ADMIN,
    };
  }

  function rangeData(
    id: string,
    tenantId: string,
    perfilEmisorId: string,
    prefijo: string,
  ) {
    return {
      id,
      tenantId,
      perfilEmisorId,
      numeroAutorizacion: `1876-${suffix.slice(0, 8)}`,
      fechaAutorizacion: new Date('2026-01-01T00:00:00.000Z'),
      vigenciaDesde: new Date('2026-01-02T00:00:00.000Z'),
      vigenciaHasta: new Date('2026-12-31T00:00:00.000Z'),
      prefijo,
      numeroDesde: 1,
      numeroHasta: 10,
      ultimoNumeroAsignado: 3,
    };
  }

  async function dropTestRole() {
    await prisma.$executeRawUnsafe(
      `DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${role}') THEN
          REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM "${role}";
          REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA audit_private FROM "${role}";
          REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA audit_private FROM "${role}";
          REVOKE ALL PRIVILEGES ON SCHEMA audit_private FROM "${role}";
          REVOKE ALL PRIVILEGES ON SCHEMA public FROM "${role}";
          DROP ROLE "${role}";
        END IF;
      END; $$`,
    );
  }
});
