import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Contract } from '../services/contracts-api';
import { ContractsTable } from './contracts-table';

describe('ContractsTable', () => {
  const originalTimezone = process.env.TZ;

  afterEach(() => {
    if (originalTimezone === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = originalTimezone;
    }
  });

  it('keeps date-only contract fields on their calendar day in Colombia', () => {
    process.env.TZ = 'America/Bogota';
    const contract: Contract = {
      id: 'contract-1',
      tenantId: 'tenant-1',
      employeeId: 'employee-1',
      tipo: 'TERMINO_FIJO',
      estado: 'VIGENTE',
      cargo: 'Analista',
      salario: 3_000_000,
      fechaInicio: '2026-12-15T00:00:00.000Z',
      fechaFin: '2027-12-14T00:00:00.000Z',
      createdAt: '2026-12-14T18:00:00.000Z',
      updatedAt: '2026-12-14T18:00:00.000Z',
      empleado: {
        id: 'employee-1',
        primerNombre: 'Ana',
        segundoNombre: null,
        primerApellido: 'Prueba',
        segundoApellido: null,
        cedula: '123',
        cargo: 'Analista',
      },
      sede: null,
      plantilla: null,
      lote: null,
    };

    const markup = renderToStaticMarkup(
      createElement(ContractsTable, { contracts: [contract], isLoading: false }),
    );
    const dateFormat = new Intl.DateTimeFormat('es-CO', {
      timeZone: 'UTC',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    const localDateFormat = new Intl.DateTimeFormat('es-CO', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });

    const startDate = new Date(contract.fechaInicio);
    expect(localDateFormat.format(startDate)).not.toBe(dateFormat.format(startDate));
    expect(markup).toContain(dateFormat.format(startDate));
    expect(markup).toContain(dateFormat.format(new Date(contract.fechaFin!)));
  });
});
