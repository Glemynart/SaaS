import { BadRequestException } from '@nestjs/common';
import { findFiscalCatalogCandidates } from './domain/fiscal-catalog-registry-v2';
import { ElectronicInvoiceConfigurationService } from './electronic-invoice-configuration.service';

const tenantContext = { tenantId: 'tenant-a' };
type IssuerEnvironment = 'HABILITACION' | 'PRODUCCION';

type ProfileUpsertArgs = {
  where: {
    tenantId_ambiente: { tenantId: string; ambiente: IssuerEnvironment };
  };
  create: {
    tenantId: string;
    ambiente: IssuerEnvironment;
    responsabilidadesTributarias: string[];
    responsabilidadesTributariasReferencias: unknown;
    zonaHorariaFiscal: string | null;
  };
  update: {
    responsabilidadesTributarias: string[];
    responsabilidadesTributariasReferencias: unknown;
    zonaHorariaFiscal: string | null;
  };
};

type ProfileAuditEvent = {
  tenantId: string;
  userId: string;
  action:
    | 'ELECTRONIC_INVOICE_ISSUER_PROFILE_CREATED'
    | 'ELECTRONIC_INVOICE_ISSUER_PROFILE_UPDATED';
  entityType: 'PerfilEmisorElectronico';
  entityId: string;
  metadata: {
    ambiente: IssuerEnvironment;
    fields: string[];
    reason: string;
  };
};

function profile(
  timeZone: string | null,
  ambiente: IssuerEnvironment = 'PRODUCCION',
  responsibilities = ['O-13'],
  responsibilityReferences: unknown = [],
) {
  return {
    id: 'profile-a',
    tenantId: 'tenant-a',
    ambiente,
    responsabilidadesTributarias: responsibilities,
    responsabilidadesTributariasReferencias: responsibilityReferences,
    zonaHorariaFiscal: timeZone,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };
}

function makeService(existing: ReturnType<typeof profile> | null) {
  const upsert = jest.fn<
    Promise<ReturnType<typeof profile>>,
    [ProfileUpsertArgs]
  >(({ where, update }) =>
    Promise.resolve(
      profile(
        update.zonaHorariaFiscal,
        where.tenantId_ambiente.ambiente,
        update.responsabilidadesTributarias,
        update.responsabilidadesTributariasReferencias,
      ),
    ),
  );
  const prisma = {
    perfilEmisorElectronico: {
      findUnique: jest.fn().mockResolvedValue(existing),
      upsert,
    },
  };
  const execute = jest.fn(
    (
      callback: (
        client: never,
        context: typeof tenantContext,
      ) => Promise<unknown>,
    ) => callback(prisma as never, tenantContext),
  );
  const log = jest
    .fn<Promise<void>, [ProfileAuditEvent, unknown]>()
    .mockResolvedValue(undefined);
  const service = new ElectronicInvoiceConfigurationService(
    { execute } as never,
    { log } as never,
  );
  return { service, prisma, audit: { log } };
}

function selectedO13Candidate() {
  const [candidate] = findFiscalCatalogCandidates(
    'DIAN_FE_TAX_RESPONSIBILITY',
    ({ code }) => code === 'O-13',
  );
  if (!candidate)
    throw new Error('The pinned Toolbox candidate O-13 is missing.');
  return candidate;
}

function savedO13Reference() {
  return {
    declarationValue: 'O-13',
    selectionSource: 'ADMIN_EXPLICIT_CANDIDATE_SELECTION' as const,
    selectedAt: '2026-12-11T12:00:00.000Z',
    candidate: selectedO13Candidate(),
  };
}

describe('ElectronicInvoiceConfigurationService fiscal time zone', () => {
  it('stores a valid explicit zone on the tenant and environment issuer profile and audits its field', async () => {
    const f = makeService(profile(null));

    const result = await f.service.upsertIssuerProfile('admin-a', {
      ambiente: 'PRODUCCION',
      responsabilidadesTributarias: ['O-13'],
      zonaHorariaFiscal: ' America/Bogota ',
      motivo: 'Configurar hora fiscal por ambiente',
    });

    expect(f.prisma.perfilEmisorElectronico.findUnique).toHaveBeenCalledWith({
      where: {
        tenantId_ambiente: { tenantId: 'tenant-a', ambiente: 'PRODUCCION' },
      },
    });
    const [write] = f.prisma.perfilEmisorElectronico.upsert.mock.calls[0];
    expect(write.create).toEqual({
      tenantId: 'tenant-a',
      ambiente: 'PRODUCCION',
      responsabilidadesTributarias: ['O-13'],
      responsabilidadesTributariasReferencias: [],
      zonaHorariaFiscal: 'America/Bogota',
    });
    expect(write.update).toEqual({
      responsabilidadesTributarias: ['O-13'],
      responsabilidadesTributariasReferencias: [],
      zonaHorariaFiscal: 'America/Bogota',
    });
    expect(result.zonaHorariaFiscal).toBe('America/Bogota');

    const [event, transaction] = f.audit.log.mock.calls[0];
    expect(event).toEqual({
      tenantId: 'tenant-a',
      userId: 'admin-a',
      action: 'ELECTRONIC_INVOICE_ISSUER_PROFILE_UPDATED',
      entityType: 'PerfilEmisorElectronico',
      entityId: 'profile-a',
      metadata: {
        ambiente: 'PRODUCCION',
        fields: ['zonaHorariaFiscal'],
        reason: 'Configurar hora fiscal por ambiente',
      },
    });
    expect(transaction).toBe(f.prisma);
  });

  it('rejects an invalid IANA identifier before persisting or auditing it', async () => {
    const f = makeService(profile(null));

    await expect(
      f.service.upsertIssuerProfile('admin-a', {
        ambiente: 'PRODUCCION',
        responsabilidadesTributarias: ['O-13'],
        zonaHorariaFiscal: 'America/Unknown',
        motivo: 'Intento de configurar zona inválida',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(f.prisma.perfilEmisorElectronico.upsert).not.toHaveBeenCalled();
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('preserves the stored zone when an older client omits the optional field', async () => {
    const existingReference = savedO13Reference();
    const f = makeService(
      profile('America/Bogota', 'PRODUCCION', ['O-13'], [existingReference]),
    );

    await f.service.upsertIssuerProfile('admin-a', {
      ambiente: 'PRODUCCION',
      responsabilidadesTributarias: ['O-13'],
      motivo: 'Actualizar responsabilidades del perfil',
    });

    const [write] = f.prisma.perfilEmisorElectronico.upsert.mock.calls[0];
    expect(write.update.zonaHorariaFiscal).toBe('America/Bogota');
    expect(write.update.responsabilidadesTributariasReferencias).toEqual([
      existingReference,
    ]);
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('preserves ambiguous stored JSON as-is for an older client while readers fail closed', async () => {
    const existingReferences = [savedO13Reference(), savedO13Reference()];
    const f = makeService(
      profile('America/Bogota', 'PRODUCCION', ['O-13'], existingReferences),
    );

    await f.service.upsertIssuerProfile('admin-a', {
      ambiente: 'PRODUCCION',
      responsabilidadesTributarias: ['O-13'],
      motivo: 'Actualizar el perfil desde un cliente anterior',
    });

    const [write] = f.prisma.perfilEmisorElectronico.upsert.mock.calls[0];
    expect(write.update.responsabilidadesTributariasReferencias).toEqual(
      existingReferences,
    );
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('stores only a server-sourced explicit candidate and audits field names without fiscal payload', async () => {
    const f = makeService(profile(null));

    const result = await f.service.upsertIssuerProfile('admin-a', {
      ambiente: 'PRODUCCION',
      responsabilidadesTributarias: ['O-13'],
      responsabilidadesTributariasReferencias: [
        { declarationValue: 'O-13', dianCode: 'O-13' },
      ],
      motivo: 'Asociar una referencia candidata revisada',
    });

    const [write] = f.prisma.perfilEmisorElectronico.upsert.mock.calls[0];
    const [saved] = write.update.responsabilidadesTributariasReferencias as {
      declarationValue: string;
      selectionSource: string;
      selectedAt: string;
      candidate: ReturnType<typeof selectedO13Candidate>;
    }[];
    expect(saved).toMatchObject({
      declarationValue: 'O-13',
      selectionSource: 'ADMIN_EXPLICIT_CANDIDATE_SELECTION',
      candidate: {
        code: 'O-13',
        source: 'DIAN_FE_TOOLBOX',
        sourceWorkbookPath:
          'Anexo técnico/Tablas referenciadas/13.2.6.1 Responsabilidades fiscales.xlsx',
        sourceCell: 'B3',
        catalogVersion: null,
        validFrom: null,
      },
    });
    expect(Date.parse(saved.selectedAt)).not.toBeNaN();
    expect(result.responsabilidadesTributarias).toEqual(['O-13']);
    const [auditEvent, auditTransaction] = f.audit.log.mock.calls[0];
    expect(auditEvent.metadata.fields).toEqual([
      'responsabilidadesTributariasReferencias',
    ]);
    expect(auditTransaction).toBe(f.prisma);
    expect(JSON.stringify(f.audit.log.mock.calls[0][0].metadata)).not.toContain(
      'O-13',
    );
  });

  it.each([
    [
      'a code outside the candidate catalog',
      [{ declarationValue: 'O-13', dianCode: 'UNKNOWN' }],
    ],
    [
      'a declaration not present in the literal profile',
      [{ declarationValue: 'O-15', dianCode: 'O-13' }],
    ],
    [
      'duplicate selections for one declaration',
      [
        { declarationValue: 'O-13', dianCode: 'O-13' },
        { declarationValue: 'O-13', dianCode: 'O-15' },
      ],
    ],
  ])('rejects %s before persistence or audit', async (_name, references) => {
    const f = makeService(profile(null));

    await expect(
      f.service.upsertIssuerProfile('admin-a', {
        ambiente: 'PRODUCCION',
        responsabilidadesTributarias: ['O-13'],
        responsabilidadesTributariasReferencias: references,
        motivo: 'Validar una selección candidata',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(f.prisma.perfilEmisorElectronico.upsert).not.toHaveBeenCalled();
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('clears selected references only when an updated client explicitly sends an empty list', async () => {
    const f = makeService(
      profile('America/Bogota', 'PRODUCCION', ['O-13'], [savedO13Reference()]),
    );

    await f.service.upsertIssuerProfile('admin-a', {
      ambiente: 'PRODUCCION',
      responsabilidadesTributarias: ['O-13'],
      responsabilidadesTributariasReferencias: [],
      motivo: 'Retirar una referencia candidata',
    });

    const [write] = f.prisma.perfilEmisorElectronico.upsert.mock.calls[0];
    expect(write.update.responsabilidadesTributariasReferencias).toEqual([]);
    expect(f.audit.log.mock.calls[0][0].metadata.fields).toEqual([
      'responsabilidadesTributariasReferencias',
    ]);
  });

  it('audits explicit removal of ambiguous stored references even when readers fail closed', async () => {
    const existingReferences = [savedO13Reference(), savedO13Reference()];
    const f = makeService(
      profile('America/Bogota', 'PRODUCCION', ['O-13'], existingReferences),
    );

    await f.service.upsertIssuerProfile('admin-a', {
      ambiente: 'PRODUCCION',
      responsabilidadesTributarias: ['O-13'],
      responsabilidadesTributariasReferencias: [],
      motivo: 'Limpiar una selección candidata duplicada',
    });

    const [write] = f.prisma.perfilEmisorElectronico.upsert.mock.calls[0];
    expect(write.update.responsabilidadesTributariasReferencias).toEqual([]);
    expect(f.audit.log.mock.calls[0][0].metadata.fields).toEqual([
      'responsabilidadesTributariasReferencias',
    ]);
  });

  it('clears only the selected environment and audits the change', async () => {
    const f = makeService(profile('America/Bogota', 'HABILITACION'));

    await f.service.upsertIssuerProfile('admin-a', {
      ambiente: 'HABILITACION',
      responsabilidadesTributarias: ['O-13'],
      zonaHorariaFiscal: null,
      motivo: 'Retirar configuración fiscal anterior',
    });

    expect(f.prisma.perfilEmisorElectronico.findUnique).toHaveBeenCalledWith({
      where: {
        tenantId_ambiente: { tenantId: 'tenant-a', ambiente: 'HABILITACION' },
      },
    });
    const [write] = f.prisma.perfilEmisorElectronico.upsert.mock.calls[0];
    expect(write.where.tenantId_ambiente).toEqual({
      tenantId: 'tenant-a',
      ambiente: 'HABILITACION',
    });
    expect(write.update.zonaHorariaFiscal).toBeNull();

    const [event] = f.audit.log.mock.calls[0];
    expect(event.metadata).toEqual({
      ambiente: 'HABILITACION',
      fields: ['zonaHorariaFiscal'],
      reason: 'Retirar configuración fiscal anterior',
    });
  });
});
