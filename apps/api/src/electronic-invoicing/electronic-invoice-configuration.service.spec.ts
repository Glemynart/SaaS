import { BadRequestException } from '@nestjs/common';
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
    zonaHorariaFiscal: string | null;
  };
  update: {
    responsabilidadesTributarias: string[];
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
) {
  return {
    id: 'profile-a',
    tenantId: 'tenant-a',
    ambiente,
    responsabilidadesTributarias: ['O-13'],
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
      profile(update.zonaHorariaFiscal, where.tenantId_ambiente.ambiente),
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
      zonaHorariaFiscal: 'America/Bogota',
    });
    expect(write.update).toEqual({
      responsabilidadesTributarias: ['O-13'],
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
    const f = makeService(profile('America/Bogota'));

    await f.service.upsertIssuerProfile('admin-a', {
      ambiente: 'PRODUCCION',
      responsabilidadesTributarias: ['O-13'],
      motivo: 'Actualizar responsabilidades del perfil',
    });

    const [write] = f.prisma.perfilEmisorElectronico.upsert.mock.calls[0];
    expect(write.update.zonaHorariaFiscal).toBe('America/Bogota');
    expect(f.audit.log).not.toHaveBeenCalled();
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
