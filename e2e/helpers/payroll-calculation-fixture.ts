import { randomUUID } from 'node:crypto';
import {
  createE2ePrismaClient,
  installE2eTenantContext,
  requireActiveGlobalVoucherTypes,
} from './e2e-prisma-client';

type PayrollCalculationFixture = {
  employeeId: string;
  employeeName: string;
  inspect: (periodId: string) => Promise<{
    periodStatus: string | undefined;
    runs: Array<{
      id: string;
      totalDevengos: number;
      totalDeducciones: number;
      netoPagar: number;
      salarioBaseSnapshot: number | null;
      ibc: number | null;
      calculationTrace: { employee?: { diasNomina?: number } } | null;
      concepts: Array<{ codigo: string; valor: number }>;
    }>;
    snapshots: Array<{
      estadoPeriodo: string;
      payload: any;
      pilaPayloadVersion: number | null;
      pilaPayload: any;
    }>;
    vouchers: Array<{
      id: string;
      totalDebito: number;
      totalCredito: number;
      movimientoCount: number;
    }>;
  }>;
  disconnect: () => Promise<void>;
};

type PayrollCalculationFixtureOptions = {
  salarioMensual?: number;
  fechaIngreso?: string;
  fechaInicioContrato?: string;
  fechaRetiro?: string;
};

const ACCOUNT_ROLES = [
  'SALARIOS_POR_PAGAR',
  'APORTES_SALUD_POR_PAGAR',
  'APORTES_RIESGOS_LABORALES_POR_PAGAR',
  'APORTES_PARAFISCALES_POR_PAGAR',
  'APORTES_PENSION_POR_PAGAR',
  'PROVISION_CESANTIAS_POR_PAGAR',
  'PROVISION_INTERESES_CESANTIAS_POR_PAGAR',
  'PROVISION_VACACIONES_POR_PAGAR',
  'PROVISION_PRIMA_POR_PAGAR',
  'GASTO_SUELDOS',
  'GASTO_APORTES_SALUD',
  'GASTO_APORTES_PENSION',
  'GASTO_APORTES_RIESGOS_LABORALES',
  'GASTO_APORTES_CAJA',
  'GASTO_APORTES_ICBF',
  'GASTO_APORTES_SENA',
  'GASTO_PROVISION_CESANTIAS',
  'GASTO_PROVISION_INTERESES_CESANTIAS',
  'GASTO_PROVISION_VACACIONES',
  'GASTO_PROVISION_PRIMA',
] as const;

/** Seeds only disposable account, contract, employee and legal-rule data for the UI flow. */
export async function seedPayrollCalculationFixture(
  tenantId: string,
  actorId: string,
  options: PayrollCalculationFixtureOptions = {},
): Promise<PayrollCalculationFixture> {
  const prisma = createE2ePrismaClient();
  const employeeId = randomUUID();
  const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
  const cedula = `payroll-flow-${suffix}`;
  const employeeName = 'Ana Gómez';
  const contractId = randomUUID();
  const salarioMensual = options.salarioMensual ?? 8_000_000;
  const fechaIngreso = options.fechaIngreso ?? '2025-01-01';
  const fechaInicioContrato = options.fechaInicioContrato ?? fechaIngreso;
  const fechaRetiro = options.fechaRetiro;

  try {
    await prisma.$connect();
    await prisma.$transaction(async (tx: any) => {
      await installE2eTenantContext(tx, tenantId, actorId);
      await requireActiveGlobalVoucherTypes(tx, ['NOM']);
      await tx.empleado.create({
        data: {
          id: employeeId,
          tenantId,
          cedula,
          tipoDocumento: 'CC',
          primerNombre: 'Ana',
          primerApellido: 'Gómez',
          cargo: 'Auxiliar administrativa',
          salario: salarioMensual,
          fechaIngreso: new Date(`${fechaIngreso}T00:00:00.000Z`),
          estado: fechaRetiro ? 'RETIRADO' : 'ACTIVO',
          fechaRetiro: fechaRetiro ? new Date(`${fechaRetiro}T00:00:00.000Z`) : null,
        },
      });
      await tx.tercero.create({
        data: {
          tenantId,
          tipoDocumento: 'CC',
          numeroDocumento: cedula,
          tipoPersona: 'NATURAL',
          primerNombre: 'Ana',
          primerApellido: 'Gómez',
          esEmpleado: true,
          activo: true,
        },
      });
      await tx.contrato.create({
        data: {
          id: contractId,
          tenantId,
          empleadoId: employeeId,
          tipo: 'TERMINO_INDEFINIDO',
          estado: fechaRetiro ? 'TERMINADO' : 'VIGENTE',
          fechaInicio: new Date(`${fechaInicioContrato}T00:00:00.000Z`),
          ...(fechaRetiro ? { fechaFin: new Date(`${fechaRetiro}T00:00:00.000Z`) } : {}),
          cargo: 'Auxiliar administrativa',
          salario: salarioMensual,
          claseRiesgoArl: 1,
        },
      });
      await tx.periodoContable.create({
        data: {
          tenantId,
          anio: 2026,
          mes: 10,
          fechaInicio: new Date('2026-10-01T00:00:00.000Z'),
          fechaFin: new Date('2026-10-31T00:00:00.000Z'),
          estado: 'ABIERTO',
        },
      });

      for (const [index, role] of ACCOUNT_ROLES.entries()) {
        const isExpense = role.startsWith('GASTO_');
        const account = await tx.cuentaContable.create({
          data: {
            tenantId,
            codigo: `FLOW-${suffix}-${index + 1}`,
            nombre: role,
            claseContable: isExpense ? 'GASTOS' : 'PASIVO',
            naturaleza: isExpense ? 'DEBITO' : 'CREDITO',
            nivel: 5,
            imputable: true,
            esCuentaSistema: false,
            requiereTercero: role === 'SALARIOS_POR_PAGAR',
            requiereCentroCosto: false,
            requiereBase: false,
            activa: true,
          },
        });
        await tx.cuentaSistemaMap.create({
          data: { tenantId, rol: role, cuentaId: account.id },
        });
      }
    });

    return {
      employeeId,
      employeeName,
      inspect: async (periodId) =>
        prisma.$transaction(async (tx: any) => {
          await installE2eTenantContext(tx, tenantId, actorId);
          const [period, runs, snapshots, vouchers] = await Promise.all([
            tx.payrollPeriod.findFirst({
              where: { id: periodId, tenantId },
              select: { status: true },
            }),
            tx.payrollRun.findMany({
              where: { tenantId, payrollPeriodId: periodId, employeeId },
              select: {
                id: true,
                totalDevengos: true,
                totalDeducciones: true,
                netoPagar: true,
                salarioBaseSnapshot: true,
                ibc: true,
                calculationTrace: true,
                concepts: { select: { codigo: true, valor: true } },
              },
            }),
            tx.payrollSnapshot.findMany({
              where: { tenantId, payrollPeriodId: periodId, employeeId },
              select: {
                estadoPeriodo: true,
                payload: true,
                pilaPayloadVersion: true,
                pilaPayload: true,
              },
            }),
            tx.comprobanteContable.findMany({
              where: {
                tenantId,
                origenTipo: 'PAYROLL',
                origenId: periodId,
                origenEvento: 'CAUSACION',
                estado: 'CONTABILIZADO',
              },
              include: { movimientos: { select: { id: true } } },
            }),
          ]);
          return {
            periodStatus: period?.status,
            runs: runs.map((run: any) => ({
              id: run.id,
              totalDevengos: Number(run.totalDevengos),
              totalDeducciones: Number(run.totalDeducciones),
              netoPagar: Number(run.netoPagar),
              salarioBaseSnapshot:
                run.salarioBaseSnapshot === null ? null : Number(run.salarioBaseSnapshot),
              ibc: run.ibc === null ? null : Number(run.ibc),
              calculationTrace: run.calculationTrace,
              concepts: run.concepts.map((concept: any) => ({
                codigo: concept.codigo,
                valor: Number(concept.valor),
              })),
            })),
            snapshots: snapshots.map((snapshot: any) => ({
              estadoPeriodo: snapshot.estadoPeriodo,
              payload: snapshot.payload,
              pilaPayloadVersion: snapshot.pilaPayloadVersion,
              pilaPayload: snapshot.pilaPayload,
            })),
            vouchers: vouchers.map((voucher: any) => ({
              id: voucher.id,
              totalDebito: Number(voucher.totalDebito),
              totalCredito: Number(voucher.totalCredito),
              movimientoCount: voucher.movimientos.length,
            })),
          };
        }),
      disconnect: () => prisma.$disconnect(),
    };
  } catch (error) {
    await prisma.$disconnect();
    throw error;
  }
}
