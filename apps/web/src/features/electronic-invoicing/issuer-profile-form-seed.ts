interface IssuerProfileSeedIdentity {
  tenantId: string;
  userId: string;
}

interface IssuerProfileSeedProfile {
  id: string;
  responsabilidadesTributarias: readonly string[];
  responsabilidadesTributariasReferencias?: readonly {
    declarationValue: string;
    candidate: { code: string };
  }[];
  zonaHorariaFiscal: string | null;
}

export interface IssuerProfileFormSeed {
  key: string;
  responsabilidadesTributarias: string;
  responsabilidadesTributariasReferencias: readonly {
    declarationValue: string;
    dianCode: string;
  }[];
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
  const responsabilidadesTributariasReferencias =
    input.profile?.responsabilidadesTributariasReferencias?.map((reference) => ({
      declarationValue: reference.declarationValue,
      dianCode: reference.candidate.code,
    })) ?? [];

  return {
    key: JSON.stringify([
      input.identity.tenantId,
      input.identity.userId,
      input.environment,
      input.profile?.id ?? null,
      responsabilidadesTributarias,
      responsabilidadesTributariasReferencias,
      zonaHorariaFiscal,
    ]),
    responsabilidadesTributarias,
    responsabilidadesTributariasReferencias,
    zonaHorariaFiscal,
  };
}
