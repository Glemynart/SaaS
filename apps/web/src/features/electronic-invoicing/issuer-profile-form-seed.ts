interface IssuerProfileSeedIdentity {
  tenantId: string;
  userId: string;
}

interface IssuerProfileSeedProfile {
  id: string;
  responsabilidadesTributarias: readonly string[];
  zonaHorariaFiscal: string | null;
}

export interface IssuerProfileFormSeed {
  key: string;
  responsabilidadesTributarias: string;
  zonaHorariaFiscal: string;
}

export function shouldApplyIssuerProfileFormSeed(
  lastAppliedKey: string | null,
  seedKey: string | null,
): seedKey is string {
  return seedKey !== null && seedKey !== lastAppliedKey;
}

export function createIssuerProfileFormSeed(input: {
  configurationReady: boolean;
  identity: IssuerProfileSeedIdentity | undefined;
  environment: string;
  profile: IssuerProfileSeedProfile | undefined;
}): IssuerProfileFormSeed | null {
  if (!input.configurationReady || !input.identity) return null;

  const responsabilidadesTributarias = input.profile?.responsabilidadesTributarias.join(', ') ?? '';
  const zonaHorariaFiscal = input.profile?.zonaHorariaFiscal ?? '';

  return {
    key: JSON.stringify([
      input.identity.tenantId,
      input.identity.userId,
      input.environment,
      input.profile?.id ?? null,
      responsabilidadesTributarias,
      zonaHorariaFiscal,
    ]),
    responsabilidadesTributarias,
    zonaHorariaFiscal,
  };
}
