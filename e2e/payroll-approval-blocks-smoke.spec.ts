import { randomInt, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { createE2ePrismaClient, installE2eTenantContext } from './helpers/e2e-prisma-client';

async function registerAndSignIn(page: Page) {
  const suffix = randomInt(10_000_000, 100_000_000).toString();
  const nit = `5${suffix}`;
  const email = `payroll-approval-block-${suffix}@example.test`;
  const password = 'E2e-password-123!';

  await page.goto('/registro');
  await page.getByLabel('NIT', { exact: true }).fill(nit);
  await page.getByLabel('Dígito').fill('1');
  await page.getByLabel('Nombre comercial').fill('Payroll Approval Block E2E');
  await page.getByLabel('Razón social').fill('Payroll Approval Block E2E S.A.S.');
  await page.getByLabel('Nombre administrador').fill('Laura');
  await page.getByLabel('Apellido').fill('Gómez');
  await page.getByLabel('Correo administrador').fill(email);
  await page.getByRole('textbox', { name: 'Contraseña' }).fill(password);

  const registrationResponsePromise = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/auth/register' &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Crear empresa' }).click();
  const registrationResponse = await registrationResponsePromise;
  expect(registrationResponse.status()).toBe(201);
  const registration = (await registrationResponse.json()) as {
    tenant: { id: string };
    user: { id: string };
  };

  await expect(page).toHaveURL(/\/login\?registered=1$/);
  await page.getByLabel('NIT de la empresa').fill(nit);
  await page.getByLabel('Correo').fill(email);
  await page.getByRole('textbox', { name: 'Contraseña' }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  return {
    tenantId: registration.tenant.id,
    actorId: registration.user.id,
  };
}

async function seedApprovalBlockFixture(tenantId: string, actorId: string) {
  const prisma = createE2ePrismaClient();
  const employeeId = randomUUID();
  const periodId = randomUUID();
  const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
  const periodName = `Nómina bloque aprobación ${suffix}`;
  const employeeName = 'Empleado Sin Contrato';

  await prisma.$connect();
  await prisma.$transaction(async (tx: any) => {
    await installE2eTenantContext(tx, tenantId, actorId);
    await tx.empleado.create({
      data: {
        id: employeeId,
        tenantId,
        cedula: `approval-block-${suffix}`,
        primerNombre: 'Empleado',
        primerApellido: 'Sin Contrato',
        cargo: 'Auxiliar',
        salario: 1_000_000,
        fechaIngreso: new Date('2025-01-01T00:00:00.000Z'),
      },
    });
    await tx.payrollPeriod.create({
      data: {
        id: periodId,
        tenantId,
        nombre: periodName,
        fechaInicio: new Date('2026-01-01T00:00:00.000Z'),
        fechaFin: new Date('2026-01-31T00:00:00.000Z'),
        status: 'EN_REVISION',
      },
    });
  });

  return {
    employeeId,
    employeeName,
    periodId,
    periodName,
    inspect: () =>
      prisma.$transaction(async (tx: any) => {
        await installE2eTenantContext(tx, tenantId, actorId);
        const [period, blocks, snapshots] = await Promise.all([
          tx.payrollPeriod.findFirst({
            where: { id: periodId, tenantId },
            select: { status: true },
          }),
          tx.payrollBlock.findMany({
            where: { tenantId, payrollPeriodId: periodId },
            select: { code: true, status: true, employeeId: true },
          }),
          tx.payrollSnapshot.count({ where: { tenantId, payrollPeriodId: periodId } }),
        ]);
        return { period, blocks, snapshots };
      }),
    disconnect: async () => {
      // The scenario creates a historical payroll block. Its RLS migration
      // intentionally has no DELETE policy, so the isolated test DB retains
      // this synthetic tenant and its blocker instead of bypassing the policy.
      await prisma.$disconnect();
    },
  };
}

test('conserva y muestra los bloqueos detectados al rechazar aprobación de nómina', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const { tenantId, actorId } = await registerAndSignIn(page);
  const fixture = await seedApprovalBlockFixture(tenantId, actorId);

  try {
    await page.goto('/nomina/periodos');
    const periodCard = () =>
      page.getByText(fixture.periodName, { exact: true }).locator('xpath=../..');
    await expect(periodCard()).toBeVisible();

    const approvalResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/api/payroll/periods/${fixture.periodId}/aprobar` &&
        response.request().method() === 'POST',
    );
    await periodCard().getByRole('button', { name: 'Aprobar' }).click();
    const approvalResponse = await approvalResponsePromise;
    expect(approvalResponse.status()).toBe(400);

    const approvalError = page.locator('p[role="alert"]');
    await expect(approvalError).toContainText('bloqueos funcionales activos');
    await approvalError.getByRole('link', { name: 'Abrir período' }).click();
    await expect(page).toHaveURL(new RegExp(`/nomina/periodos/${fixture.periodId}$`));
    await expect(page.getByText(fixture.employeeName, { exact: false })).toBeVisible();
    await expect(page.getByText(/no existe contrato para el empleado/i)).toBeVisible();

    const state = await fixture.inspect();
    expect(state.period?.status).toBe('EN_REVISION');
    expect(state.blocks).toEqual([
      expect.objectContaining({
        employeeId: fixture.employeeId,
        code: 'MISSING_ACTIVE_CONTRACT',
        status: 'ACTIVE',
      }),
    ]);
    expect(state.snapshots).toBe(0);
  } finally {
    await fixture.disconnect();
  }
});
