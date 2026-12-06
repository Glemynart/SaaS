import { resolveSecretEnvironment } from '../../apps/api/src/config/secret-files';
import { installSignedTenantDatabaseContext } from '../../apps/api/src/tenant-context/signed-database-context';

type PrismaClientConstructor = new (options: { datasourceUrl: string }) => any;

/** Creates E2E Prisma clients from the isolated runtime secret file when present. */
export function createE2ePrismaClient(): any {
  const databaseUrl = resolveSecretEnvironment('DATABASE_URL', {
    required: true,
  });
  if (!databaseUrl) throw new Error('E2E database URL is required.');

  const { PrismaClient } = require('../../apps/api/node_modules/@prisma/client') as {
    PrismaClient: PrismaClientConstructor;
  };
  return new PrismaClient({ datasourceUrl: databaseUrl });
}

/** Global accounting types are provisioned by the one-shot bootstrap seed. */
export async function requireActiveGlobalVoucherTypes(
  transaction: any,
  codes: readonly string[],
): Promise<void> {
  const rows = await transaction.tipoComprobante.findMany({
    where: { codigo: { in: [...codes] } },
    select: { codigo: true, activo: true },
  });
  const activeCodes = new Set(
    rows
      .filter((row: { activo: boolean }) => row.activo)
      .map((row: { codigo: string }) => row.codigo),
  );
  const missing = codes.filter((code) => !activeCodes.has(code));
  if (missing.length > 0) {
    throw new Error(
      `The isolated staging seed is missing active global voucher types: ${missing.join(', ')}.`,
    );
  }
}

/** Installs the same signed tenant scope that API transactions use. */
export async function installE2eTenantContext(
  transaction: any,
  tenantId: string,
  actorId: string,
): Promise<void> {
  await installSignedTenantDatabaseContext(transaction, tenantId, actorId);
}
