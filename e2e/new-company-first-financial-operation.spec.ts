import { randomInt } from 'node:crypto';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const emptyTenantCollections = [
  '/api/accounting/cuentas-contables',
  '/api/accounting/cuenta-sistema-map',
  '/api/accounting/terceros',
  '/api/accounting/periodos-contables',
  '/api/billing/customers',
  '/api/billing/products',
  '/api/billing/invoices',
  '/api/accounting/reportes/libro-diario?page=1&limit=20',
] as const;

function colombianDate(daysFromToday = 0) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bogota',
    calendar: 'gregory',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: 'year' | 'month' | 'day') =>
    Number(parts.find((value) => value.type === type)?.value);
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day') + daysFromToday))
    .toISOString()
    .slice(0, 10);
}

function colombianYearAndMonth() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bogota',
    calendar: 'gregory',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  return {
    year: Number(parts.find((value) => value.type === 'year')?.value),
    month: Number(parts.find((value) => value.type === 'month')?.value),
  };
}

async function registerAndSignIn(page: Page, suffix: string, company: 'Alfa' | 'Beta') {
  const nit = `${company === 'Alfa' ? '6' : '7'}${suffix}`;
  const email = `${company.toLowerCase()}-${suffix}@example.test`;
  const password = 'E2e-password-123!';

  await page.goto('/registro');
  await page.getByLabel('NIT', { exact: true }).fill(nit);
  await page.getByLabel('Dígito').fill('1');
  await page.getByLabel('Nombre comercial').fill(`Empresa ${company} E2E ${suffix}`);
  await page.getByLabel('Razón social').fill(`Empresa ${company} E2E ${suffix} S.A.S.`);
  await page.getByLabel('Nombre administrador').fill(company === 'Alfa' ? 'Ana' : 'Beatriz');
  await page.getByLabel('Apellido').fill('Pruebas');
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

  await expect(page).toHaveURL(/\/login\?registered=1$/);
  await page.getByLabel('NIT de la empresa').fill(nit);
  await page.getByLabel('Correo').fill(email);
  await page.getByRole('textbox', { name: 'Contraseña' }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function expectTenantCollectionsEmpty(page: Page) {
  const results = await page.evaluate(
    async (paths) => {
      return Promise.all(
        paths.map(async (path) => {
          const response = await fetch(path);
          return {
            path,
            status: response.status,
            body: await response.json().catch(() => null),
          };
        }),
      );
    },
    [...emptyTenantCollections],
  );

  for (const result of results) {
    expect(result.status, `${result.path} should load for a new tenant`).toBe(200);
    const rows = Array.isArray(result.body)
      ? result.body
      : result.body && typeof result.body === 'object' && 'items' in result.body
        ? (result.body as { items: unknown[] }).items
        : null;
    expect(rows, `${result.path} should return a collection`).toEqual([]);
  }
}

test('onboards an empty company through its first internal invoice and receipt with tenant isolation', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const suffix = randomInt(10_000_000, 100_000_000).toString();
  const customerName = `Cliente de Empresa Alfa ${suffix}`;
  const customerNit = `9${suffix}`;
  const productName = `Servicio sintético ${suffix}`;
  const invoiceNumber = `ONBOARD-${suffix}`;
  const receiptReference = `ONBOARD-RECEIPT-${suffix}`;
  const { year, month } = colombianYearAndMonth();
  let betaContext: BrowserContext | undefined;

  try {
    await registerAndSignIn(page, suffix, 'Alfa');
    await expectTenantCollectionsEmpty(page);

    await page.goto('/contabilidad/mapeos');
    await expect(page.getByText('Aún no hay cuentas para mapear.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ir al plan de cuentas' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nuevo mapeo' })).toHaveCount(0);

    await page.goto('/contabilidad/plan-cuentas');
    await expect(page.getByText('Aún no hay cuentas configuradas.')).toBeVisible();
    await expect(
      page.getByText(/Son valores de partida: revísalos con tu responsable contable/),
    ).toBeVisible();
    const provisionResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/accounting/provisioning' &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Preparar contabilidad' }).click();
    const provisionResponse = await provisionResponsePromise;
    expect(provisionResponse.status()).toBe(200);
    const provisioning = (await provisionResponse.json()) as {
      status: string;
      cuentas: number;
      mapeos: number;
    };
    expect(provisioning.status).toBe('provisioned');
    expect(provisioning.cuentas).toBeGreaterThan(0);
    expect(provisioning.mapeos).toBeGreaterThan(0);
    await expect(page.getByText('Aún no hay cuentas configuradas.')).toHaveCount(0);

    await page.goto('/contabilidad/mapeos');
    await expect(page.getByText('CLIENTES_NACIONALES', { exact: true })).toBeVisible();
    await expect(page.getByText('CAJA_GENERAL', { exact: true })).toBeVisible();

    // The company administrator explicitly creates the open accounting period;
    // the E2E does not pre-seed tenant accounting data.
    await page.goto('/contabilidad/periodos');
    await page.getByRole('button', { name: 'Nuevo período' }).click();
    // These FormField labels include a visual required marker. Query their
    // accessible control names instead of matching the label's rendered text.
    const periodDialog = page.getByRole('dialog', { name: 'Nuevo período' });
    await periodDialog.getByRole('spinbutton', { name: 'Año', exact: true }).fill(String(year));
    await periodDialog
      .getByRole('combobox', { name: 'Mes', exact: true })
      .selectOption(String(month));
    const periodResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/accounting/periodos-contables' &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Crear período' }).click();
    expect((await periodResponsePromise).status()).toBe(200);
    await expect(page.getByText(`${year}-${String(month).padStart(2, '0')}`)).toBeVisible();

    await page.goto('/contabilidad/terceros');
    await page.getByRole('button', { name: 'Nuevo tercero' }).click();
    await page.getByLabel('Tipo de documento').selectOption('NIT');
    await page.getByLabel('Número de documento').fill(customerNit);
    await page.getByLabel('Dígito de verificación').fill('1');
    await page.getByLabel('Tipo de persona').selectOption('JURIDICA');
    await page.getByRole('textbox', { name: 'Razón social' }).fill(customerName);
    await page.getByLabel('Es cliente').check();
    const thirdPartyResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/accounting/terceros' &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Crear tercero' }).click();
    expect((await thirdPartyResponsePromise).status()).toBe(200);
    await expect(page.getByText(customerName, { exact: true })).toBeVisible();

    await page.goto('/facturacion/clientes');
    await page.getByRole('button', { name: 'Nuevo', exact: true }).click();
    const customerInputs = page.locator('input');
    await customerInputs.nth(0).fill(customerName);
    await customerInputs.nth(1).fill(customerNit);
    await customerInputs.nth(2).fill(`cliente-${suffix}@example.test`);
    await page.locator('select').selectOption({ label: `${customerName} — NIT ${customerNit}-1` });
    const customerResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/billing/customers' &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Crear', exact: true }).click();
    expect((await customerResponsePromise).status()).toBe(200);
    await expect(page.getByText(customerName, { exact: true })).toBeVisible();

    await page.goto('/facturacion/productos');
    await page.getByRole('button', { name: 'Nuevo', exact: true }).click();
    await page.getByLabel('Nombre', { exact: true }).fill(productName);
    await page.getByLabel('Precio', { exact: true }).fill('120000');
    // 19% is a synthetic input matching existing billing E2E coverage only;
    // it is not a fiscal recommendation or a company tax decision.
    await page.getByLabel('IVA configurado').selectOption('19');
    const productResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/billing/products' &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Crear', exact: true }).click();
    expect((await productResponsePromise).status()).toBe(200);
    await expect(page.getByText(productName, { exact: true })).toBeVisible();

    await page.goto('/facturacion/facturas');
    await page.getByRole('button', { name: 'Nueva', exact: true }).click();
    await page.locator('select').nth(0).selectOption({ label: customerName });
    await page.getByPlaceholder('FAC-001').fill(invoiceNumber);
    await page.getByLabel('Fecha de vencimiento').fill(colombianDate(30));
    await page.locator('select').nth(1).selectOption({ label: productName });
    await page.getByPlaceholder('Cant').fill('1');
    await page.getByPlaceholder('V. Unit').fill('120000');
    const invoiceResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/billing/invoices' &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Crear factura' }).click();
    const invoiceResponse = await invoiceResponsePromise;
    const invoiceBody = await invoiceResponse.text();
    expect(invoiceResponse.status(), invoiceBody).toBe(200);
    const invoice = JSON.parse(invoiceBody) as {
      id: string;
      numero: string;
      subtotal: number | string;
      impuestos: number | string;
      total: number | string;
    };
    expect(invoice.numero).toBe(invoiceNumber);
    expect(Number(invoice.subtotal)).toBe(120_000);
    expect(Number(invoice.impuestos)).toBe(22_800);
    expect(Number(invoice.total)).toBe(142_800);

    const issueResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/api/billing/invoices/${invoice.id}/status` &&
        response.request().method() === 'PATCH',
    );
    await page.getByRole('button', { name: 'Emitir' }).click();
    expect((await issueResponsePromise).status()).toBe(200);

    await page.goto(`/facturacion/facturas/${invoice.id}`);
    const receiptsPanel = page.getByRole('region', { name: 'Cartera y recaudos' });
    await receiptsPanel.getByLabel(`Aplicar a ${invoiceNumber} (COP)`).fill('40000');
    await receiptsPanel.getByLabel('Medio').selectOption('EFECTIVO');
    await receiptsPanel.getByLabel('Referencia (opcional)').fill(receiptReference);
    const receiptResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/billing/receipts' &&
        response.request().method() === 'POST',
    );
    await receiptsPanel.getByRole('button', { name: 'Registrar recaudo' }).click();
    const receiptResponse = await receiptResponsePromise;
    const receiptBody = await receiptResponse.text();
    expect(receiptResponse.status(), receiptBody).toBe(200);
    const receipt = JSON.parse(receiptBody) as {
      monto: number | string;
      comprobanteContable: {
        tipoComprobante: { codigo: string };
        totalDebito: number | string;
        totalCredito: number | string;
      };
    };
    expect(Number(receipt.monto)).toBe(40_000);
    expect(receipt.comprobanteContable.tipoComprobante.codigo).toBe('CI');
    expect(Number(receipt.comprobanteContable.totalDebito)).toBe(40_000);
    expect(Number(receipt.comprobanteContable.totalCredito)).toBe(40_000);

    await page.goto('/contabilidad/comprobantes');
    await expect(page.getByRole('heading', { name: 'Comprobantes contabilizados' })).toBeVisible();
    const invoiceVoucher = page
      .getByRole('row')
      .filter({ hasText: `Factura interna ${invoiceNumber}` });
    const receiptVoucher = page
      .getByRole('row')
      .filter({ hasText: `Recaudo de cliente · ${receiptReference}` });
    await expect(invoiceVoucher).toBeVisible();
    await expect(receiptVoucher).toBeVisible();
    await invoiceVoucher.getByRole('button', { name: /Ver movimientos del comprobante/ }).click();
    const invoiceVoucherDetails = page.getByRole('dialog');
    await expect(invoiceVoucherDetails.getByText(/Total débito:/).locator('..')).toContainText(
      '142.800',
    );
    await expect(invoiceVoucherDetails.getByText(/Total crédito:/).locator('..')).toContainText(
      '142.800',
    );

    betaContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
    const betaPage = await betaContext.newPage();
    await registerAndSignIn(betaPage, suffix, 'Beta');
    await expectTenantCollectionsEmpty(betaPage);

    const crossTenantInvoice = await betaPage.evaluate(async (invoiceId) => {
      const response = await fetch(`/api/billing/invoices/${encodeURIComponent(invoiceId)}`);
      return { status: response.status, body: await response.json().catch(() => null) };
    }, invoice.id);
    expect(crossTenantInvoice.status).toBe(404);
    expect(JSON.stringify(crossTenantInvoice.body)).not.toContain(invoiceNumber);

    await betaPage.goto('/contabilidad/comprobantes');
    await expect(betaPage.getByText('Todavía no hay comprobantes contabilizados.')).toBeVisible();
    await expect(betaPage.getByText(invoiceNumber, { exact: false })).toHaveCount(0);
  } finally {
    await betaContext?.close();
  }
});
