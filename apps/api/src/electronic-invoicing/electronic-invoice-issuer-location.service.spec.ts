import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ElectronicInvoiceIssuerLocationService } from './electronic-invoice-issuer-location.service';

describe('ElectronicInvoiceIssuerLocationService', () => {
  const location = {
    direccion: 'Calle de prueba 123',
    municipioId: 'municipio-medellin',
    municipioCodigo: '05001',
    municipioNombre: 'Medellín',
    departamento: 'Antioquia',
    catalogId: 'DANE_DIVIPOLA_MGN_2025',
    catalogVersion: '2025',
  };
  const tx = {
    electronicInvoiceIssuerLocation: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    municipioDane: { findUnique: jest.fn() },
  };
  const execute = jest.fn();
  const audit = { log: jest.fn() };
  const service = new ElectronicInvoiceIssuerLocationService(
    { execute } as never,
    audit as never,
  );
  const input = {
    direccion: ' Calle de prueba 123 ',
    municipioId: 'municipio-medellin',
    motivo: 'Actualización declarada desde el RUT sintético',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    execute.mockImplementation(
      (
        work: (
          client: typeof tx,
          context: { tenantId: string; userId: string; rol: UserRole },
        ) => unknown,
      ) =>
        work(tx, {
          tenantId: 'tenant-a',
          userId: 'admin-a',
          rol: UserRole.ADMIN,
        }),
    );
    tx.electronicInvoiceIssuerLocation.findUnique.mockResolvedValue(null);
    tx.electronicInvoiceIssuerLocation.upsert.mockImplementation(
      ({ create }: { create: object }) => Promise.resolve(create),
    );
    tx.municipioDane.findUnique.mockResolvedValue({
      id: input.municipioId,
      codigo: '05001',
      nombre: 'Etiqueta alterada que no debe usarse',
      departamento: 'Etiqueta alterada que no debe usarse',
    });
    audit.log.mockResolvedValue(undefined);
  });

  it('returns only the active tenant location and its catalog identity', async () => {
    tx.electronicInvoiceIssuerLocation.findUnique.mockResolvedValue(location);

    await expect(service.get()).resolves.toEqual({
      ubicacionFiscal: location,
      referencia: {
        catalogId: 'DANE_DIVIPOLA_MGN_2025',
        catalogVersion: '2025',
      },
    });
    expect(tx.electronicInvoiceIssuerLocation.findUnique).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-a' },
      select: {
        direccion: true,
        municipioId: true,
        municipioCodigo: true,
        municipioNombre: true,
        departamento: true,
        catalogId: true,
        catalogVersion: true,
      },
    });
  });

  it('requires an administrator even when invoked outside the HTTP guard', async () => {
    execute.mockImplementation(
      (work: (client: typeof tx, context: object) => unknown) =>
        work(tx, { tenantId: 'tenant-a', rol: UserRole.OPERADOR }),
    );

    await expect(service.get()).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.update('operator-a', input)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(tx.electronicInvoiceIssuerLocation.upsert).not.toHaveBeenCalled();
  });

  it('updates the tenant location using the versioned local DANE reference and audits in the same transaction', async () => {
    const result = await service.update('admin-a', input);

    expect(tx.municipioDane.findUnique).toHaveBeenCalledWith({
      where: { id: input.municipioId },
      select: { id: true, codigo: true, nombre: true, departamento: true },
    });
    expect(tx.electronicInvoiceIssuerLocation.upsert).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-a' },
      create: { tenantId: 'tenant-a', ...location },
      update: location,
      select: {
        direccion: true,
        municipioId: true,
        municipioCodigo: true,
        municipioNombre: true,
        departamento: true,
        catalogId: true,
        catalogVersion: true,
      },
    });
    expect(result).toMatchObject({
      ubicacionFiscal: location,
      referencia: {
        catalogId: 'DANE_DIVIPOLA_MGN_2025',
        municipalityCode: '05001',
        municipalityName: 'Medellín',
        department: 'Antioquia',
      },
      changed: true,
    });
    expect(result).not.toHaveProperty('identidadFiscal');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-a',
        userId: 'admin-a',
        action: 'ELECTRONIC_INVOICE_ISSUER_LOCATION_UPDATED',
        metadata: {
          fields: [
            'direccion',
            'municipioId',
            'municipioCodigo',
            'municipioNombre',
            'departamento',
            'catalogId',
            'catalogVersion',
          ],
          municipalityCode: '05001',
          referenceCatalog: 'DANE_DIVIPOLA_MGN_2025',
          referenceVersion: '2025',
          reason: input.motivo,
        },
      }),
      tx,
    );
  });

  it('rejects unknown municipalities before writing or auditing', async () => {
    tx.municipioDane.findUnique.mockResolvedValue(null);

    await expect(service.update('admin-a', input)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(tx.electronicInvoiceIssuerLocation.upsert).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('rejects DB municipality codes absent from the local DANE reference', async () => {
    tx.municipioDane.findUnique.mockResolvedValue({
      id: input.municipioId,
      codigo: '99999',
      nombre: 'Unverified',
      departamento: 'Unverified',
    });

    await expect(service.update('admin-a', input)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.electronicInvoiceIssuerLocation.upsert).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('does not create a duplicate update or audit event when values are unchanged', async () => {
    tx.electronicInvoiceIssuerLocation.findUnique.mockResolvedValue(location);

    await expect(service.update('admin-a', input)).resolves.toMatchObject({
      ubicacionFiscal: location,
      changed: false,
    });
    expect(tx.electronicInvoiceIssuerLocation.upsert).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });
});
