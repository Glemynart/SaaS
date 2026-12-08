import { createHash, randomUUID } from 'node:crypto';
import { EstadoFacturaElectronica } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TenantContextBoundary } from '../tenant-context/tenant-context.boundary';
import { TenantContextService } from '../tenant-context/tenant-context.service';
import {
  TenantPrismaClient,
  TenantPrismaService,
} from '../tenant-prisma/tenant-prisma.service';

describe('electronic invoice transmission PostgreSQL RLS and immutability', () => {
  const suffix = randomUUID();
  const role = `rls_fe_tx_${suffix.replaceAll('-', '')}`;
  const tenantA = `rls-fe-tx-a-${suffix}`;
  const tenantB = `rls-fe-tx-b-${suffix}`;
  const profileA = `rls-fe-tx-profile-a-${suffix}`;
  const profileB = `rls-fe-tx-profile-b-${suffix}`;
  const rangeA = `rls-fe-tx-range-a-${suffix}`;
  const rangeB = `rls-fe-tx-range-b-${suffix}`;
  const invoiceA = `rls-fe-tx-invoice-a-${suffix}`;
  const invoiceB = `rls-fe-tx-invoice-b-${suffix}`;
  const transmissionA = `rls-fe-tx-transmission-a-${suffix}`;
  const transmissionB = `rls-fe-tx-transmission-b-${suffix}`;
  const attemptA = `rls-fe-tx-attempt-a-${suffix}`;
  const attemptB = `rls-fe-tx-attempt-b-${suffix}`;
  const resultA = `rls-fe-tx-result-a-${suffix}`;
  const evidenceA = `rls-fe-tx-evidence-a-${suffix}`;
  const transitionA = `rls-fe-tx-transition-a-${suffix}`;
  const tenantContext = new TenantContextService();
  const prisma = new PrismaService();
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
      `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "facturas_electronicas", "transmisiones_facturas_electronicas", "intentos_facturas_electronicas", "resultados_intentos_facturas_electronicas", "transiciones_facturas_electronicas" TO "${role}"`,
    );
    await prisma.$executeRawUnsafe(
      `GRANT SELECT, INSERT ON TABLE "evidencias_intentos_facturas_electronicas" TO "${role}"`,
    );
    await prisma.tenant.createMany({
      data: [tenantData(tenantA), tenantData(tenantB)],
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
        invoiceData(invoiceA, tenantA, rangeA),
        invoiceData(invoiceB, tenantB, rangeB),
      ],
    });
    const payload = '{"version":1,"total":"119.00"}';
    const payloadHash = createHash('sha256').update(payload).digest('hex');
    await prisma.facturaElectronicaTransmision.create({
      data: {
        id: transmissionA,
        tenantId: tenantA,
        facturaElectronicaId: invoiceA,
        eventoId: 'issue-event-1',
        claveIdempotencia: 'a'.repeat(64),
        versionPayload: '1',
        hashPayload: payloadHash,
        payloadCanonico: payload,
        providerId: 'fake-test',
        contractVersion: '1',
      },
    });
    await prisma.facturaElectronicaTransmision.create({
      data: {
        id: transmissionB,
        tenantId: tenantB,
        facturaElectronicaId: invoiceB,
        eventoId: 'issue-event-1',
        claveIdempotencia: 'b'.repeat(64),
        versionPayload: '1',
        hashPayload: payloadHash,
        payloadCanonico: payload,
        providerId: 'fake-test',
        contractVersion: '1',
      },
    });
    await prisma.facturaElectronicaTransmision.update({
      where: { id: transmissionA },
      data: { ultimoIntento: 1 },
    });
    await prisma.facturaElectronicaTransmision.update({
      where: { id: transmissionB },
      data: { ultimoIntento: 1 },
    });
    await prisma.intentoFacturaElectronica.create({
      data: {
        id: attemptA,
        tenantId: tenantA,
        transmisionId: transmissionA,
        numeroIntento: 1,
        tipo: 'ENVIO',
        providerId: 'fake-test',
        contractVersion: '1',
      },
    });
    await prisma.intentoFacturaElectronica.create({
      data: {
        id: attemptB,
        tenantId: tenantB,
        transmisionId: transmissionB,
        numeroIntento: 1,
        tipo: 'ENVIO',
        providerId: 'fake-test',
        contractVersion: '1',
      },
    });
    await prisma.resultadoIntentoFacturaElectronica.create({
      data: {
        id: resultA,
        tenantId: tenantA,
        intentoId: attemptA,
        estado: 'DESCONOCIDO',
      },
    });
    await prisma.evidenciaIntentoFacturaElectronica.create({
      data: {
        id: evidenceA,
        tenantId: tenantA,
        intentoId: attemptA,
        providerDocumentUuid: '44444444-4444-4444-8444-444444444444',
        artifactId: 'manifest-xml-1',
        tipo: 'XML',
        nombreArchivo: 'invoice.xml',
        contenidoType: 'application/xml',
        storageKey: `${tenantA}/facturacion-electronica/${transmissionA}/${attemptA}/manifest/manifest-xml-1/${'e'.repeat(64)}`,
        sha256: 'e'.repeat(64),
        byteLength: 10,
      },
    });
    await prisma.transicionFacturaElectronica.create({
      data: {
        id: transitionA,
        tenantId: tenantA,
        facturaElectronicaId: invoiceA,
        transmisionId: transmissionA,
        intentoId: attemptA,
        desde: EstadoFacturaElectronica.LISTA_PARA_EMITIR,
        hasta: EstadoFacturaElectronica.EN_COLA,
        evento: 'QUEUE',
        actorUserId: 'rls-test-user',
      },
    });
  });

  afterAll(async () => {
    // Evidence intentionally restricts parent-attempt deletion. Remove only
    // fixture rows created by this disposable integration spec first.
    await prisma.evidenciaIntentoFacturaElectronica.deleteMany({
      where: { tenantId: { in: [tenantA, tenantB] } },
    });
    await prisma.tenant.deleteMany({
      where: { id: { in: [tenantA, tenantB] } },
    });
    await prisma.$executeRawUnsafe(
      `REVOKE ALL PRIVILEGES ON TABLE "facturas_electronicas", "transmisiones_facturas_electronicas", "intentos_facturas_electronicas", "resultados_intentos_facturas_electronicas", "transiciones_facturas_electronicas" FROM "${role}"`,
    );
    await prisma.$executeRawUnsafe(
      `REVOKE ALL PRIVILEGES ON TABLE "evidencias_intentos_facturas_electronicas" FROM "${role}"`,
    );
    await prisma.$executeRawUnsafe(
      `REVOKE ALL PRIVILEGES ON SCHEMA public FROM "${role}"`,
    );
    await prisma.$executeRawUnsafe(`DROP ROLE IF EXISTS "${role}"`);
    await prisma.$disconnect();
  });

  it('isolates every attempt-history table by tenant', async () => {
    const tenantRows = await runAsTenant(tenantA, () =>
      tenantPrisma.execute(async (client) => ({
        transmissions: await client.facturaElectronicaTransmision.findMany(),
        attempts: await client.intentoFacturaElectronica.findMany(),
        results: await client.resultadoIntentoFacturaElectronica.findMany(),
        evidence: await client.evidenciaIntentoFacturaElectronica.findMany(),
        transitions: await client.transicionFacturaElectronica.findMany(),
      })),
    );
    expect(tenantRows.transmissions.map(({ id }) => id)).toEqual([
      transmissionA,
    ]);
    expect(tenantRows.attempts.map(({ id }) => id)).toEqual([attemptA]);
    expect(tenantRows.results.map(({ id }) => id)).toEqual([resultA]);
    expect(tenantRows.evidence.map(({ id }) => id)).toEqual([evidenceA]);
    expect(tenantRows.transitions.map(({ id }) => id)).toEqual([transitionA]);

    const otherTenantRows = await runAsTenant(tenantB, () =>
      tenantPrisma.execute(async (client) => ({
        transmissions: await client.facturaElectronicaTransmision.findMany(),
        attempts: await client.intentoFacturaElectronica.findMany(),
        results: await client.resultadoIntentoFacturaElectronica.findMany(),
        evidence: await client.evidenciaIntentoFacturaElectronica.findMany(),
        transitions: await client.transicionFacturaElectronica.findMany(),
      })),
    );
    expect(otherTenantRows.transmissions.map(({ id }) => id)).toEqual([
      transmissionB,
    ]);
    expect(otherTenantRows.attempts.map(({ id }) => id)).toEqual([attemptB]);
    expect(otherTenantRows.results).toEqual([]);
    expect(otherTenantRows.evidence).toEqual([]);
    expect(otherTenantRows.transitions).toEqual([]);
  });

  it('rejects cross-tenant inserts and hides rows when tenant context is absent', async () => {
    await expect(
      runAsTenant(tenantA, () =>
        tenantPrisma.execute((client) =>
          client.facturaElectronicaTransmision.create({
            data: {
              tenantId: tenantB,
              facturaElectronicaId: invoiceB,
              eventoId: 'forged-event',
              claveIdempotencia: 'b'.repeat(64),
              versionPayload: '1',
              hashPayload: 'c'.repeat(64),
              payloadCanonico: '{}',
              providerId: 'fake-test',
              contractVersion: '1',
            },
          }),
        ),
      ),
    ).rejects.toThrow();

    await expect(
      runAsTenant(tenantA, () =>
        tenantPrisma.execute((client) =>
          client.evidenciaIntentoFacturaElectronica.create({
            data: {
              tenantId: tenantB,
              intentoId: attemptB,
              providerDocumentUuid: '44444444-4444-4444-8444-444444444444',
              artifactId: 'cross-tenant-artifact',
              tipo: 'XML',
              nombreArchivo: 'other.xml',
              contenidoType: 'application/xml',
              storageKey: `${tenantB}/facturacion-electronica/${transmissionB}/${attemptB}/manifest/cross-tenant/${'f'.repeat(64)}`,
              sha256: 'f'.repeat(64),
              byteLength: 1,
            },
          }),
        ),
      ),
    ).rejects.toThrow();

    const unscoped = await runAsRlsRole(async (client) => ({
      transmissions: await client.facturaElectronicaTransmision.findMany(),
      attempts: await client.intentoFacturaElectronica.findMany(),
      results: await client.resultadoIntentoFacturaElectronica.findMany(),
      evidence: await client.evidenciaIntentoFacturaElectronica.findMany(),
      transitions: await client.transicionFacturaElectronica.findMany(),
    }));
    expect(unscoped).toEqual({
      transmissions: [],
      attempts: [],
      results: [],
      evidence: [],
      transitions: [],
    });
  });

  it('keeps transmission identity, attempts, outcomes, and transitions append-only', async () => {
    const evidenceOnlyAttemptId = `rls-fe-tx-evidence-only-attempt-${suffix}`;
    const evidenceOnlyId = `rls-fe-tx-evidence-only-${suffix}`;
    await prisma.facturaElectronicaTransmision.update({
      where: { id: transmissionA },
      data: { ultimoIntento: 2 },
    });
    await prisma.intentoFacturaElectronica.create({
      data: {
        id: evidenceOnlyAttemptId,
        tenantId: tenantA,
        transmisionId: transmissionA,
        numeroIntento: 2,
        tipo: 'ENVIO',
        providerId: 'fake-test',
        contractVersion: '1',
      },
    });
    await prisma.evidenciaIntentoFacturaElectronica.create({
      data: {
        id: evidenceOnlyId,
        tenantId: tenantA,
        intentoId: evidenceOnlyAttemptId,
        providerDocumentUuid: '55555555-5555-4555-8555-555555555555',
        artifactId: 'evidence-only',
        tipo: 'XML',
        nombreArchivo: 'evidence-only.xml',
        contenidoType: 'application/xml',
        storageKey: `${tenantA}/facturacion-electronica/evidence-only/${'f'.repeat(64)}`,
        sha256: 'f'.repeat(64),
        byteLength: 1,
      },
    });
    const evidenceForeignKey = await prisma.$queryRawUnsafe<
      Array<{ delete_action: string }>
    >(
      `SELECT CASE "confdeltype" WHEN 'r' THEN 'RESTRICT' ELSE 'OTHER' END AS delete_action
       FROM "pg_constraint"
       WHERE "conname" = 'evidencias_intento_fe_attempt_tenant_fkey'`,
    );
    expect(evidenceForeignKey).toEqual([{ delete_action: 'RESTRICT' }]);
    await expect(
      prisma.intentoFacturaElectronica.delete({
        where: { id: evidenceOnlyAttemptId },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.evidenciaIntentoFacturaElectronica.findUnique({
        where: { id: evidenceOnlyId },
      }),
    ).resolves.toMatchObject({ id: evidenceOnlyId });

    await expect(
      prisma.facturaElectronicaTransmision.update({
        where: { id: transmissionA },
        data: { providerId: 'other-provider' },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.facturaElectronicaTransmision.update({
        where: { id: transmissionA },
        data: { ultimoIntento: 4 },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.intentoFacturaElectronica.update({
        where: { id: attemptA },
        data: { numeroIntento: 2 },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.resultadoIntentoFacturaElectronica.update({
        where: { id: resultA },
        data: { estado: 'ACEPTADO' },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.transicionFacturaElectronica.update({
        where: { id: transitionA },
        data: { hasta: 'ACEPTADA' },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.intentoFacturaElectronica.delete({ where: { id: attemptA } }),
    ).rejects.toThrow();
    await expect(
      prisma.resultadoIntentoFacturaElectronica.delete({
        where: { id: resultA },
      }),
    ).rejects.toThrow();
    await expect(
      runAsTenant(tenantA, () =>
        tenantPrisma.execute((client) =>
          client.evidenciaIntentoFacturaElectronica.update({
            where: { id: evidenceA },
            data: { nombreArchivo: 'changed.xml' },
          }),
        ),
      ),
    ).rejects.toThrow();
    await expect(
      runAsTenant(tenantA, () =>
        tenantPrisma.execute((client) =>
          client.evidenciaIntentoFacturaElectronica.delete({
            where: { id: evidenceA },
          }),
        ),
      ),
    ).rejects.toThrow();
  });

  it('requires a persisted provider result with evidence before terminal state', async () => {
    await expect(
      prisma.facturaElectronica.update({
        where: { id: invoiceA },
        data: { estado: 'ACEPTADA' },
      }),
    ).rejects.toThrow();

    const reconciliationAttemptA = `rls-fe-tx-reconciliation-attempt-a-${suffix}`;
    await prisma.facturaElectronicaTransmision.update({
      where: { id: transmissionA },
      data: { ultimoIntento: 3 },
    });
    await prisma.intentoFacturaElectronica.create({
      data: {
        id: reconciliationAttemptA,
        tenantId: tenantA,
        transmisionId: transmissionA,
        numeroIntento: 3,
        tipo: 'CONCILIACION',
        providerId: 'fake-test',
        contractVersion: '1',
      },
    });
    await prisma.resultadoIntentoFacturaElectronica.create({
      data: {
        id: `rls-fe-tx-result-b-${suffix}`,
        tenantId: tenantA,
        intentoId: reconciliationAttemptA,
        estado: 'ACEPTADO',
        providerReference: 'provider-reference-test',
        providerAcceptedAt: new Date('2026-10-15T12:00:00.000Z'),
        contenidoTypeEvidencia: 'application/json',
        storageKeyEvidencia: `${tenantA}/facturacion-electronica/${transmissionA}/${reconciliationAttemptA}/evidence`,
        sha256Evidencia: 'd'.repeat(64),
      },
    });

    await expect(
      prisma.facturaElectronica.update({
        where: { id: invoiceA },
        data: { estado: 'ACEPTADA' },
      }),
    ).resolves.toMatchObject({ estado: 'ACEPTADA' });
  });

  function runAsRlsRole<T>(
    work: (client: TenantPrismaClient) => Promise<T>,
  ): Promise<T> {
    return prisma.$transaction(async (client) => {
      await client.$executeRawUnsafe(`SET LOCAL ROLE "${role}"`);
      return work(client);
    });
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

  function tenantData(id: string) {
    const number = id === tenantA ? '93' : '94';
    return {
      id,
      nombre: `Tenant FE tx ${id}`,
      nit: `${number}${suffix.replaceAll('-', '').slice(0, 7)}`,
      digitoVerif: '1',
      razonSocial: `Tenant FE tx ${id}`,
    };
  }

  function rangeData(id: string, perfilEmisorId: string, tenantId: string) {
    return {
      id,
      tenantId,
      perfilEmisorId,
      numeroAutorizacion: '187600000002',
      fechaAutorizacion: new Date('2026-10-01T00:00:00.000Z'),
      vigenciaDesde: new Date('2026-10-01T00:00:00.000Z'),
      vigenciaHasta: new Date('2026-12-31T00:00:00.000Z'),
      prefijo: 'RLS',
      numeroDesde: 1,
      numeroHasta: 10,
      ultimoNumeroAsignado: 1,
    };
  }

  function invoiceData(id: string, tenantId: string, rangeId: string) {
    return {
      id,
      tenantId,
      estado: EstadoFacturaElectronica.EN_COLA,
      prefijo: 'RLS',
      numero: 1,
      rangoNumeracionId: rangeId,
      fechaEmision: new Date('2026-10-15T00:00:00.000Z'),
    };
  }
});
