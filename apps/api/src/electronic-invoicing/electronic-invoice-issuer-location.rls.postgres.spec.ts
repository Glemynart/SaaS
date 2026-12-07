import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { TenantContextBoundary } from '../tenant-context/tenant-context.boundary';
import { TenantContextService } from '../tenant-context/tenant-context.service';
import {
  TenantPrismaClient,
  TenantPrismaService,
} from '../tenant-prisma/tenant-prisma.service';

describe('electronic invoice issuer location PostgreSQL RLS', () => {
  const suffix = randomUUID().replaceAll('-', '');
  const role = `rls_issuer_location_${suffix}`;
  const tenantA = `issuer-location-a-${suffix}`;
  const tenantB = `issuer-location-b-${suffix}`;
  const municipalityId = randomUUID();
  const municipalityCode = String(
    30000 + (Number.parseInt(suffix.slice(0, 4), 16) % 60000),
  ).padStart(5, '0');
  const prisma = new PrismaService();
  const tenantContext = new TenantContextService();
  const tenantPrisma = new TenantPrismaService(
    { $transaction: runAsRlsRole } as unknown as PrismaService,
    new TenantContextBoundary(tenantContext),
  );

  beforeAll(async () => {
    await prisma.$connect();
    await prisma.$executeRawUnsafe(
      `CREATE ROLE "${role}" NOLOGIN NOSUPERUSER NOBYPASSRLS`,
    );
    await prisma.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO "${role}"`);
    await prisma.$executeRawUnsafe(
      `GRANT SELECT, INSERT, UPDATE ON TABLE public.electronic_invoice_issuer_locations TO "${role}"`,
    );
    await prisma.municipioDane.create({
      data: {
        id: municipalityId,
        codigo: municipalityCode,
        nombre: `RLS issuer location ${suffix}`,
        departamento: 'Prueba',
      },
    });
    await prisma.tenant.createMany({
      data: [tenantData(tenantA), tenantData(tenantB)],
    });
    await prisma.electronicInvoiceIssuerLocation.createMany({
      data: [locationData(tenantA), locationData(tenantB)],
    });
  });

  afterAll(async () => {
    await prisma.electronicInvoiceIssuerLocation.deleteMany({
      where: { tenantId: { in: [tenantA, tenantB] } },
    });
    await prisma.tenant.deleteMany({
      where: { id: { in: [tenantA, tenantB] } },
    });
    await prisma.municipioDane.delete({ where: { id: municipalityId } });
    await prisma.$executeRawUnsafe(
      `REVOKE ALL PRIVILEGES ON TABLE public.electronic_invoice_issuer_locations FROM "${role}"`,
    );
    await prisma.$executeRawUnsafe(
      `REVOKE ALL PRIVILEGES ON SCHEMA public FROM "${role}"`,
    );
    await prisma.$executeRawUnsafe(`DROP ROLE IF EXISTS "${role}"`);
    await prisma.$disconnect();
  });

  it('isolates reads and allows each tenant to update only its own location', async () => {
    const rowsA = await runAsTenant(tenantA, () =>
      tenantPrisma.execute((client) =>
        client.electronicInvoiceIssuerLocation.findMany({
          select: { tenantId: true },
        }),
      ),
    );
    const rowsB = await runAsTenant(tenantB, () =>
      tenantPrisma.execute((client) =>
        client.electronicInvoiceIssuerLocation.findMany({
          select: { tenantId: true },
        }),
      ),
    );

    expect(rowsA).toEqual([{ tenantId: tenantA }]);
    expect(rowsB).toEqual([{ tenantId: tenantB }]);

    const update = await runAsTenant(tenantA, () =>
      tenantPrisma.execute((client) =>
        client.electronicInvoiceIssuerLocation.updateMany({
          where: { tenantId: tenantA },
          data: { direccion: 'Dirección actualizada por tenant A' },
        }),
      ),
    );
    expect(update.count).toBe(1);

    const hiddenUpdate = await runAsTenant(tenantA, () =>
      tenantPrisma.execute((client) =>
        client.electronicInvoiceIssuerLocation.updateMany({
          where: { tenantId: tenantB },
          data: { direccion: 'Intento cruzado' },
        }),
      ),
    );
    expect(hiddenUpdate.count).toBe(0);
  });

  it('rejects cross-tenant inserts and tenant reassignment', async () => {
    await expect(
      runAsTenant(tenantA, () =>
        tenantPrisma.execute((client) =>
          client.electronicInvoiceIssuerLocation.create({
            data: locationData(tenantB),
          }),
        ),
      ),
    ).rejects.toThrow();

    await expect(
      runAsTenant(tenantA, () =>
        tenantPrisma.execute(
          (client) =>
            client.$executeRaw`UPDATE public.electronic_invoice_issuer_locations
            SET "tenantId" = ${tenantB}
            WHERE "tenantId" = ${tenantA}`,
        ),
      ),
    ).rejects.toThrow();
  });

  it('fails closed without tenant context and grants no DELETE or TRUNCATE', async () => {
    const rows = await runAsRlsRole((client) =>
      client.electronicInvoiceIssuerLocation.findMany(),
    );
    expect(rows).toEqual([]);

    const [testRole] = await prisma.$queryRaw<
      { canLogin: boolean; isSuperuser: boolean; bypassesRls: boolean }[]
    >`SELECT rolcanlogin AS "canLogin", rolsuper AS "isSuperuser", rolbypassrls AS "bypassesRls"
      FROM pg_roles WHERE rolname = ${role}`;
    expect(testRole).toEqual({
      canLogin: false,
      isSuperuser: false,
      bypassesRls: false,
    });

    const [privileges] = await prisma.$queryRaw<
      { canDelete: boolean; canTruncate: boolean }[]
    >`SELECT
        has_table_privilege(${role}, 'public.electronic_invoice_issuer_locations', 'DELETE') AS "canDelete",
        has_table_privilege(${role}, 'public.electronic_invoice_issuer_locations', 'TRUNCATE') AS "canTruncate"`;
    expect(privileges).toEqual({ canDelete: false, canTruncate: false });

    const [rls] = await prisma.$queryRaw<
      { enabled: boolean; forced: boolean }[]
    >`SELECT relrowsecurity AS enabled, relforcerowsecurity AS forced
      FROM pg_class WHERE oid = 'public.electronic_invoice_issuer_locations'::regclass`;
    expect(rls).toEqual({ enabled: true, forced: true });

    const [ciRuntimeExists] = await prisma.$queryRaw<{ exists: boolean }[]>`
      SELECT to_regrole('saas_ci_runtime') IS NOT NULL AS "exists"`;
    if (ciRuntimeExists.exists) {
      const [runtimePrivileges] = await prisma.$queryRaw<
        {
          canSelect: boolean;
          canInsert: boolean;
          canUpdate: boolean;
          canDelete: boolean;
          canTruncate: boolean;
        }[]
      >`SELECT
          has_table_privilege('saas_ci_runtime', 'public.electronic_invoice_issuer_locations', 'SELECT') AS "canSelect",
          has_table_privilege('saas_ci_runtime', 'public.electronic_invoice_issuer_locations', 'INSERT') AS "canInsert",
          has_table_privilege('saas_ci_runtime', 'public.electronic_invoice_issuer_locations', 'UPDATE') AS "canUpdate",
          has_table_privilege('saas_ci_runtime', 'public.electronic_invoice_issuer_locations', 'DELETE') AS "canDelete",
          has_table_privilege('saas_ci_runtime', 'public.electronic_invoice_issuer_locations', 'TRUNCATE') AS "canTruncate"`;
      expect(runtimePrivileges).toEqual({
        canSelect: true,
        canInsert: true,
        canUpdate: true,
        canDelete: false,
        canTruncate: false,
      });
    }
  });

  function runAsRlsRole<T>(work: (client: TenantPrismaClient) => Promise<T>) {
    return prisma.$transaction(async (client) => {
      await client.$executeRawUnsafe(`SET LOCAL ROLE "${role}"`);
      return work(client);
    });
  }

  function runAsTenant<T>(tenantId: string, work: () => Promise<T>) {
    return tenantContext.run(
      {
        tenantId,
        userId: 'issuer-location-test-user',
        rol: 'ADMIN',
        email: 'issuer-location-test@example.test',
      },
      work,
    );
  }

  function tenantData(id: string) {
    const suffixNumber = Number.parseInt(suffix.slice(0, 8), 16);
    return {
      id,
      nombre: `Issuer location tenant ${id}`,
      nit: `${id === tenantA ? '91' : '92'}${String(suffixNumber).slice(-7).padStart(7, '0')}`,
      digitoVerif: '1',
      razonSocial: `Issuer location tenant ${id}`,
    };
  }

  function locationData(tenantId: string) {
    return {
      tenantId,
      direccion: `Calle RLS ${tenantId}`,
      municipioId: municipalityId,
      municipioCodigo: municipalityCode,
      municipioNombre: `RLS issuer location ${suffix}`,
      departamento: 'Prueba',
      catalogId: 'DANE_DIVIPOLA_MGN_2025',
      catalogVersion: '2025',
    };
  }
});
