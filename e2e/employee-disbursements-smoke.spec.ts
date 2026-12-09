import { randomInt, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { resolveDisposableE2eDatabaseUrl } from '../apps/api/src/config/disposable-e2e-database';
import { seedPayrollAccrualFixture } from './helpers/payroll-accounting-fixture';

resolveDisposableE2eDatabaseUrl();

async function registerAndSignIn(page: Page, suffix: string) {
  const nit = `6${suffix}`;
  const email = `employee-disbursement-${suffix}@example.test`;
  const password = 'E2e-password-123!';

  await page.goto('/registro');
  await page.getByLabel('NIT', { exact: true }).fill(nit);
  await page.getByLabel('Dígito').fill('1');
  await page.getByLabel('Nombre comercial').fill('Desembolsos E2E');
  await page.getByLabel('Razón social').fill('Desembolsos E2E S.A.S.');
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

  return registration;
}

test('recupera un alta persistida sin respuesta y aísla soporte entre tenants', async ({
  page,
  browser,
}) => {
  const suffix = randomInt(10_000_000, 100_000_000).toString();
  const { tenant, user } = await registerAndSignIn(page, suffix);
  const payroll = await seedPayrollAccrualFixture(tenant.id, user.id);

  try {
    const obligationsResponsePromise = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/payroll/disbursements/obligations',
    );
    const pendingResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/payroll/disbursements/pending-verification',
    );
    await page.goto('/nomina/desembolsos');
    const [obligationsResponse, pendingResponse] = await Promise.all([
      obligationsResponsePromise,
      pendingResponsePromise,
    ]);
    expect(obligationsResponse.headers()['cache-control']).toBe('private, no-store');
    expect(pendingResponse.headers()['cache-control']).toBe('private, no-store');
    await expect(page.getByRole('heading', { name: 'Desembolsos a empleados' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Ana Pérez' })).toBeVisible();
    await expect(page.getByText('Saldo pendiente', { exact: true })).toBeVisible();

    await page.getByLabel('Importe del desembolso (COP)').fill('920000');
    let firstCreatePayload: Record<string, unknown> | undefined;
    let retryCreatePayload: Record<string, unknown> | undefined;
    let firstResponseLost = false;
    await page.route('**/api/payroll/disbursements', async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue();
        return;
      }

      if (!firstResponseLost) {
        firstCreatePayload = route.request().postDataJSON() as Record<string, unknown>;
        const persistedResponse = await route.fetch();
        expect(persistedResponse.status()).toBe(201);
        firstResponseLost = true;
        await route.abort('connectionreset');
        return;
      }

      retryCreatePayload = route.request().postDataJSON() as Record<string, unknown>;
      await route.continue();
    });
    await page.getByRole('button', { name: 'Registrar declaración' }).click();
    await expect(
      page.getByRole('alert', { name: 'Intento de desembolso pendiente' }),
    ).toBeVisible();
    expect(firstCreatePayload).toBeDefined();
    await page.reload();
    await expect(
      page.getByRole('alert', { name: 'Intento de desembolso pendiente' }),
    ).toBeVisible();
    const retryResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/payroll/disbursements' &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Reintentar con los mismos datos y clave' }).click();
    const retryResponse = await retryResponsePromise;
    expect([200, 201]).toContain(retryResponse.status());
    expect(retryCreatePayload).toEqual(firstCreatePayload);
    await expect(page.getByRole('article').getByText('Declarado', { exact: true })).toBeVisible();

    let privateSupportPath: string | undefined;
    const supportInput = page.locator('input[type="file"]');
    const supportResponsePromise = page.waitForResponse(
      (response) =>
        /\/api\/payroll\/disbursements\/[^/]+\/support$/.test(new URL(response.url()).pathname) &&
        response.request().method() === 'POST',
    );
    await supportInput.setInputFiles({
      name: 'comprobante-demo.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7\nsynthetic employee disbursement evidence\n'),
    });
    const supportResponse = await supportResponsePromise;
    expect(supportResponse.status()).toBe(201);
    await expect(
      page.getByText('Soportado · pendiente de revisión', { exact: true }),
    ).toBeVisible();

    await page.getByRole('tab', { name: 'Pendientes de verificación' }).click();
    await expect(page.getByText('Ana Pérez', { exact: true })).toBeVisible();
    const supportDownloadRequestPromise = page.waitForRequest(
      (request) =>
        request.method() === 'GET' &&
        /\/api\/payroll\/disbursements\/[^/]+\/support$/.test(new URL(request.url()).pathname),
    );
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Ver soporte' }).click();
    privateSupportPath = new URL((await supportDownloadRequestPromise).url()).pathname;
    expect((await downloadPromise).suggestedFilename()).toMatch(/\.pdf$/);

    const reconciliationResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/payroll/disbursements/reconciliation/supports' &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Diagnosticar soportes' }).click();
    const reconciliationResponse = await reconciliationResponsePromise;
    expect(reconciliationResponse.status()).toBe(200);
    const reconciliationReport = (await reconciliationResponse.json()) as {
      fingerprint: string;
      auditRecorded: boolean;
    };
    await expect(
      page.getByRole('heading', { name: 'Diagnóstico de soportes privados' }),
    ).toBeVisible();
    await expect(page.getByText('No se encontraron diferencias.')).toBeVisible();

    const repeatedReconciliationResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/payroll/disbursements/reconciliation/supports' &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Diagnosticar soportes' }).click();
    const repeatedReconciliationResponse = await repeatedReconciliationResponsePromise;
    expect(repeatedReconciliationResponse.status()).toBe(200);
    const repeatedReconciliationReport = (await repeatedReconciliationResponse.json()) as {
      fingerprint: string;
      auditRecorded: boolean;
    };
    expect(repeatedReconciliationReport.fingerprint).toBe(reconciliationReport.fingerprint);
    expect(repeatedReconciliationReport.auditRecorded).toBe(true);

    await page.getByRole('button', { name: 'Ver obligación' }).click();
    const verifyResponsePromise = page.waitForResponse(
      (response) =>
        /\/api\/payroll\/disbursements\/[^/]+\/verify$/.test(new URL(response.url()).pathname) &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Verificar soporte revisado' }).click();
    expect((await verifyResponsePromise).status()).toBe(200);
    await expect(page.getByText('Verificado administrativamente', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Registrar reverso' }).click();
    await page.getByLabel('Importe (COP)', { exact: true }).fill('200000');
    await page.getByLabel('Motivo', { exact: true }).fill('Reverso de prueba E2E');
    const reversalResponsePromise = page.waitForResponse(
      (response) =>
        /\/api\/payroll\/disbursements\/[^/]+\/reversals$/.test(new URL(response.url()).pathname) &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Confirmar reverso' }).click();
    expect((await reversalResponsePromise).status()).toBe(201);
    const reversalHistory = page.getByText('Ver 1 reverso(s)', { exact: false });
    await expect(reversalHistory).toBeVisible();
    await reversalHistory.click();
    await expect(page.getByText('Reverso de prueba E2E')).toBeVisible();

    const otherTenantContext = await browser.newContext();
    try {
      const otherTenantPage = await otherTenantContext.newPage();
      const otherSuffix = randomInt(10_000_000, 100_000_000).toString();
      await registerAndSignIn(otherTenantPage, otherSuffix);
      const obligationsResponsePromise = otherTenantPage.waitForResponse(
        (response) => new URL(response.url()).pathname === '/api/payroll/disbursements/obligations',
      );
      const pendingResponsePromise = otherTenantPage.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/api/payroll/disbursements/pending-verification',
      );
      await otherTenantPage.goto('/nomina/desembolsos');
      const [otherObligationsResponse, otherPendingResponse] = await Promise.all([
        obligationsResponsePromise,
        pendingResponsePromise,
      ]);
      expect(otherObligationsResponse.status()).toBe(200);
      expect(otherPendingResponse.status()).toBe(200);
      await expect(otherTenantPage.getByRole('heading', { name: 'Ana Pérez' })).toHaveCount(0);

      const summaryStatus = await otherTenantPage.evaluate(async (sourceId) => {
        const response = await fetch(
          `/api/payroll/disbursements?sourceType=PAYROLL_RUN&sourceId=${encodeURIComponent(sourceId)}`,
        );
        return response.status;
      }, firstCreatePayload?.sourceId as string);
      expect(summaryStatus).toBe(404);

      const crossTenantCreateStatus = await otherTenantPage.evaluate(
        async ({ payload, idempotencyKey }) => {
          const response = await fetch('/api/payroll/disbursements', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ ...payload, idempotencyKey }),
          });
          return response.status;
        },
        {
          payload: firstCreatePayload as Record<string, unknown>,
          idempotencyKey: randomUUID(),
        },
      );
      expect(crossTenantCreateStatus).toBe(404);

      const crossTenantSupportStatus = await otherTenantPage.evaluate(async (path) => {
        const response = await fetch(path);
        return response.status;
      }, privateSupportPath as string);
      expect([403, 404]).toContain(crossTenantSupportStatus);
    } finally {
      await otherTenantContext.close();
    }
  } finally {
    await payroll.disconnect();
  }
});
