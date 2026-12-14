import { randomInt, randomUUID } from 'node:crypto';
import { expect, test, type Dialog, type Page } from '@playwright/test';
import { seedBillingLedgerFixture } from './helpers/billing-ledger-fixture';

function dateInDays(days: number) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bogota',
    calendar: 'gregory',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: 'year' | 'month' | 'day') =>
    Number(parts.find((value) => value.type === type)?.value);
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day') + days))
    .toISOString()
    .slice(0, 10);
}

async function registerAndSignIn(page: Page, suffix: string) {
  const nit = `8${suffix}`;
  const email = `billing-invoice-${suffix}@example.test`;
  const password = 'E2e-password-123!';

  await page.goto('/registro');
  await page.getByLabel('NIT', { exact: true }).fill(nit);
  await page.getByLabel('Dígito').fill('1');
  await page.getByLabel('Nombre comercial').fill('Facturación E2E');
  await page.getByLabel('Razón social').fill('Facturación E2E S.A.S.');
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

test('crea y emite una factura desde la interfaz y conserva sus valores', async ({ page }) => {
  const suffix = randomInt(10_000_000, 100_000_000).toString();
  const customerName = `Cliente Demo ${suffix}`;
  const customerNit = `9${suffix}`;
  const productName = `Servicio Educativo ${suffix}`;
  const invoiceNumber = `DEMO-${suffix}`;
  const secondInvoiceNumber = `DEMO-2-${suffix}`;
  const fechaVencimiento = dateInDays(30);
  const registration = await registerAndSignIn(page, suffix);
  const accountingFixture = await seedBillingLedgerFixture(
    registration.tenant.id,
    registration.user.id,
    customerNit,
    customerName,
  );

  try {
    await page.goto('/facturacion/clientes');
    await page.getByRole('button', { name: 'Nuevo' }).click();
    const customerInputs = page.locator('input');
    await customerInputs.nth(0).fill(customerName);
    await customerInputs.nth(1).fill(customerNit);
    await customerInputs.nth(2).fill(`cliente-${suffix}@example.test`);
    await page.locator('select').selectOption({
      label: `${customerName} — NIT ${customerNit}`,
    });
    const createCustomerResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/billing/customers' &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Crear', exact: true }).click();
    const createCustomerResponse = await createCustomerResponsePromise;
    expect(createCustomerResponse.status()).toBe(200);
    await expect(page.getByText(customerName, { exact: true })).toBeVisible();

    await page.goto('/facturacion/productos');
    await page.getByRole('button', { name: 'Nuevo' }).click();
    const productInputs = page.locator('input');
    await productInputs.nth(0).fill(productName);
    await productInputs.nth(1).fill('120000');
    await page.locator('select').selectOption('19');
    const createProductResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/billing/products' &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Crear', exact: true }).click();
    const createProductResponse = await createProductResponsePromise;
    expect(createProductResponse.status()).toBe(200);
    await expect(page.getByText(productName, { exact: true })).toBeVisible();

    await page.goto('/facturacion/facturas');
    await page.getByRole('button', { name: 'Nueva' }).click();
    await page.locator('select').nth(0).selectOption({ label: customerName });
    await page.getByPlaceholder('FAC-001').fill(invoiceNumber);
    await page.getByLabel('Fecha de vencimiento').fill(fechaVencimiento);
    await page.locator('select').nth(1).selectOption({ label: productName });
    await expect(page.getByPlaceholder('V. Unit')).toHaveValue('120000');
    await page.getByPlaceholder('Cant').fill('1');

    const createInvoiceResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/billing/invoices' &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Crear factura' }).click();
    const createInvoiceResponse = await createInvoiceResponsePromise;
    expect(createInvoiceResponse.status()).toBe(200);
    const invoice = (await createInvoiceResponse.json()) as {
      id: string;
      customerId: string;
      numero: string;
      subtotal: number | string;
      impuestos: number | string;
      total: number | string;
      status: string;
      items: Array<{ descripcion: string; subtotal: number | string }>;
    };
    expect(invoice).toMatchObject({ numero: invoiceNumber, status: 'DRAFT' });
    expect(Number(invoice.subtotal)).toBe(120_000);
    expect(Number(invoice.impuestos)).toBe(22_800);
    expect(Number(invoice.total)).toBe(142_800);
    expect(invoice.items).toHaveLength(1);
    expect(invoice.items[0].descripcion).toBe(productName);
    expect(Number(invoice.items[0].subtotal)).toBe(120_000);

    await page.goto(`/facturacion/facturas/${invoice.id}`);
    await expect(page.getByRole('heading', { name: `Factura ${invoiceNumber}` })).toBeVisible();
    const paymentTermsSection = page.locator('section').filter({
      has: page.getByRole('heading', {
        name: 'Condiciones de pago para preparación fiscal',
      }),
    });
    await expect(paymentTermsSection).toHaveCount(1);
    await paymentTermsSection.getByLabel('Forma declarada').selectOption('CONTADO');
    await paymentTermsSection.getByLabel('Medio declarado').selectOption('CASH');
    await paymentTermsSection
      .getByRole('checkbox', {
        name: /Confirmo que esta declaración corresponde a los términos de pago/,
      })
      .check();

    const paymentTermsResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/electronic-invoicing/invoices/${invoice.id}/payment-declaration/pre-issue` &&
        response.request().method() === 'POST',
    );
    await paymentTermsSection
      .getByRole('button', { name: 'Registrar condiciones declaradas' })
      .click();
    const paymentTermsResponse = await paymentTermsResponsePromise;
    expect(paymentTermsResponse.status()).toBe(200);
    const paymentTerms = (await paymentTermsResponse.json()) as {
      revision: number;
      source: string;
      captureStage: string;
      technicalPaymentMeansCode: null;
      actorType: string;
    };
    expect(paymentTerms).toMatchObject({
      revision: 1,
      source: 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS',
      captureStage: 'BEFORE_BILLING_ISSUE',
      technicalPaymentMeansCode: null,
      actorType: 'HUMAN',
    });

    await page.reload();
    await expect(paymentTermsSection.getByText(/Última declaración: Contado/)).toBeVisible();
    await expect(paymentTermsSection.getByLabel('Forma declarada')).toHaveValue('CONTADO');
    await page.goto('/facturacion/facturas');

    const issueResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/api/billing/invoices/${invoice.id}/status` &&
        response.request().method() === 'PATCH',
    );
    await page.getByRole('button', { name: 'Emitir' }).click();
    const issueResponse = await issueResponsePromise;
    expect(issueResponse.status()).toBe(200);
    const invoiceRow = page.getByRole('link', { name: invoiceNumber }).locator('xpath=..');
    await expect(invoiceRow.getByText('Emitida', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Nueva' }).click();
    await page.locator('select').nth(0).selectOption({ label: customerName });
    await page.getByPlaceholder('FAC-001').fill(secondInvoiceNumber);
    await page.getByLabel('Fecha de vencimiento').fill(fechaVencimiento);
    await page.locator('select').nth(1).selectOption({ label: productName });
    await expect(page.getByPlaceholder('V. Unit')).toHaveValue('120000');
    await page.getByPlaceholder('Cant').fill('1');

    const createSecondInvoiceResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/billing/invoices' &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Crear factura' }).click();
    const createSecondInvoiceResponse = await createSecondInvoiceResponsePromise;
    expect(createSecondInvoiceResponse.status()).toBe(200);
    const secondInvoice = (await createSecondInvoiceResponse.json()) as {
      id: string;
      numero: string;
      total: number | string;
    };
    expect(secondInvoice.numero).toBe(secondInvoiceNumber);
    expect(Number(secondInvoice.total)).toBe(142_800);

    const issueSecondInvoiceResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/api/billing/invoices/${secondInvoice.id}/status` &&
        response.request().method() === 'PATCH',
    );
    await page.getByRole('button', { name: 'Emitir' }).click();
    const issueSecondInvoiceResponse = await issueSecondInvoiceResponsePromise;
    expect(issueSecondInvoiceResponse.status()).toBe(200);
    await expect(
      page
        .getByRole('link', { name: secondInvoiceNumber })
        .locator('xpath=..')
        .getByText('Emitida', { exact: true }),
    ).toBeVisible();

    await page.getByRole('link', { name: invoiceNumber }).click();
    const invoiceHeading = page.getByRole('heading', { name: `Factura ${invoiceNumber}` });
    await expect(invoiceHeading).toBeVisible();
    await expect(
      invoiceHeading.locator('xpath=..').getByText('Emitida', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(customerName, { exact: true })).toBeVisible();
    await expect(page.getByText(productName, { exact: true })).toBeVisible();
    await expect(page.getByText('Contabilización interna')).toBeVisible();
    await expect(page.getByText(/Débitos.*Créditos/)).toBeVisible();
    await expect(page.getByText('Impuestos según tasas congeladas en las líneas')).toBeVisible();
    const expectedPreflightPath = '/api/electronic-invoicing/invoices/' + invoice.id + '/preflight';
    const preflightResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === expectedPreflightPath &&
        response.request().method() === 'GET',
    );
    await page.getByRole('button', { name: 'Consultar revisión', exact: true }).click();
    const preflightResponse = await preflightResponsePromise;
    expect(preflightResponse.status()).toBe(200);
    const preflightResult = (await preflightResponse.json()) as {
      source: { invoiceId: string; tenantScoped: boolean };
      finalIssuanceAuthorization: string;
      businessSideEffects: string;
    };
    expect(preflightResult).toMatchObject({
      source: { invoiceId: invoice.id, tenantScoped: true },
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      businessSideEffects: 'NONE',
    });
    await expect(page.getByText(/no autoriza la emisión/i)).toBeVisible();

    await page.getByLabel(`Aplicar a ${invoiceNumber} (COP)`).fill('20000');
    await page.getByLabel(`Aplicar a ${secondInvoiceNumber} (COP)`).fill('30000');
    await expect(page.getByText(/Total recibido:.*50\.000.*2 factura/)).toBeVisible();
    const createReceiptResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/billing/receipts' &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Registrar recaudo' }).click();
    const createReceiptResponse = await createReceiptResponsePromise;
    expect(createReceiptResponse.status()).toBe(200);
    const receipt = (await createReceiptResponse.json()) as {
      id: string;
      monto: number | string;
      aplicaciones: Array<{ invoiceId: string; amount: number | string }>;
    };
    expect(Number(receipt.monto)).toBe(50_000);
    expect(receipt.aplicaciones).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ invoiceId: invoice.id }),
        expect.objectContaining({ invoiceId: secondInvoice.id }),
      ]),
    );
    expect(
      Object.fromEntries(
        receipt.aplicaciones.map(({ invoiceId, amount }) => [invoiceId, Number(amount)]),
      ),
    ).toEqual({ [invoice.id]: 20_000, [secondInvoice.id]: 30_000 });
    await expect(
      page.getByText('Pendiente', { exact: true }).locator('xpath=following-sibling::strong[1]'),
    ).toContainText('122.800');
    await expect(
      page.getByText(new RegExp(`Recaudo total.*2 facturas.*${secondInvoiceNumber}`)),
    ).toBeVisible();

    const receiptDialogTypes: string[] = [];
    const acceptReceiptReversalDialogs = async (dialog: Dialog) => {
      receiptDialogTypes.push(dialog.type());
      if (dialog.type() === 'confirm') await dialog.accept();
      else await dialog.accept('Reversión E2E de recaudo distribuido');
    };
    page.on('dialog', acceptReceiptReversalDialogs);
    const reverseReceiptResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/api/billing/receipts/${receipt.id}/reversal` &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Reversar recaudo completo' }).click();
    const reverseReceiptResponse = await reverseReceiptResponsePromise;
    expect(reverseReceiptResponse.status()).toBe(200);
    page.off('dialog', acceptReceiptReversalDialogs);
    expect(receiptDialogTypes).toEqual(['confirm', 'prompt']);
    await expect(page.getByText(/Recaudo total.*2 facturas.*Reversado/)).toBeVisible();

    await page.goto(`/facturacion/facturas/${secondInvoice.id}`);
    await expect(
      page.getByRole('heading', { name: `Factura ${secondInvoiceNumber}` }),
    ).toBeVisible();
    await expect(
      page.getByText('Pendiente', { exact: true }).locator('xpath=following-sibling::strong[1]'),
    ).toContainText('142.800');

    const concurrentIdempotencyKeys: string[] = [randomUUID(), randomUUID()];
    const concurrentReceiptRequests = concurrentIdempotencyKeys.map((idempotencyKey) => ({
      customerId: invoice.customerId,
      fechaRecibo: dateInDays(0),
      medio: 'TRANSFERENCIA',
      referencia: `CONCURRENCY-${idempotencyKey}`,
      monto: 100_000,
      idempotencyKey,
      aplicaciones: [{ invoiceId: secondInvoice.id, amount: 100_000 }],
    }));
    const concurrentReceiptResults = await page.evaluate(async (requests) => {
      const responses = await Promise.all(
        requests.map((body) =>
          fetch('/api/billing/receipts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }),
        ),
      );
      return Promise.all(
        responses.map(async (response) => ({
          status: response.status,
          body: await response.json(),
        })),
      );
    }, concurrentReceiptRequests);

    expect(concurrentReceiptResults.map(({ status }) => status).sort()).toEqual([200, 409]);
    const acceptedReceipt = concurrentReceiptResults.find(({ status }) => status === 200)!;
    const rejectedReceipt = concurrentReceiptResults.find(({ status }) => status === 409)!;
    expect(Number(acceptedReceipt.body.monto)).toBe(100_000);
    expect(acceptedReceipt.body.aplicaciones).toEqual(
      expect.arrayContaining([expect.objectContaining({ invoiceId: secondInvoice.id })]),
    );
    expect(
      acceptedReceipt.body.aplicaciones.reduce(
        (sum: number, application: { amount: number | string }) => sum + Number(application.amount),
        0,
      ),
    ).toBe(100_000);
    expect(String(rejectedReceipt.body.message)).toMatch(/saldo pendiente/i);
    expect(acceptedReceipt.body.comprobanteContable.estado).toBe('CONTABILIZADO');
    expect(Number(acceptedReceipt.body.comprobanteContable.totalDebito)).toBe(100_000);
    expect(Number(acceptedReceipt.body.comprobanteContable.totalCredito)).toBe(100_000);

    const persistedApplications = await page.evaluate(async (invoiceId) => {
      const response = await fetch(`/api/billing/invoices/${invoiceId}/receipts`);
      return { status: response.status, body: await response.json() };
    }, secondInvoice.id);
    expect(persistedApplications.status).toBe(200);
    const raceApplications = (
      persistedApplications.body as Array<{
        receipt: {
          id: string;
          idempotencyKey: string;
          monto: number | string;
          reversal: unknown;
        };
        amount: number | string;
        comprobanteContable: {
          id: string;
          estado: string;
          totalDebito: number | string;
          totalCredito: number | string;
          movimientos: Array<{ debito: number | string; credito: number | string }>;
        } | null;
      }>
    ).filter(({ receipt: persistedReceipt }) =>
      concurrentIdempotencyKeys.includes(persistedReceipt.idempotencyKey),
    );
    expect(raceApplications).toHaveLength(1);
    expect(raceApplications[0].receipt.id).toBe(acceptedReceipt.body.id);
    expect(Number(raceApplications[0].receipt.monto)).toBe(100_000);
    expect(Number(raceApplications[0].amount)).toBe(100_000);
    expect(raceApplications[0].receipt.reversal).toBeNull();
    expect(raceApplications[0].comprobanteContable).toMatchObject({
      id: acceptedReceipt.body.comprobanteContable.id,
      estado: 'CONTABILIZADO',
    });
    expect(Number(raceApplications[0].comprobanteContable?.totalDebito)).toBe(100_000);
    expect(Number(raceApplications[0].comprobanteContable?.totalCredito)).toBe(100_000);
    expect(
      raceApplications[0].comprobanteContable?.movimientos.reduce(
        (sum, line) => sum + Number(line.debito),
        0,
      ),
    ).toBe(100_000);
    expect(
      raceApplications[0].comprobanteContable?.movimientos.reduce(
        (sum, line) => sum + Number(line.credito),
        0,
      ),
    ).toBe(100_000);

    await page.reload();
    await expect(
      page.getByText('Pendiente', { exact: true }).locator('xpath=following-sibling::strong[1]'),
    ).toContainText('42.800');

    await page.goto(`/facturacion/facturas/${invoice.id}`);
    await expect(invoiceHeading).toBeVisible();
    await page.reload();
    await expect(invoiceHeading).toBeVisible();
    await expect(
      invoiceHeading.locator('xpath=..').getByText('Emitida', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(productName, { exact: true })).toBeVisible();

    await page.goto('/facturacion/facturas');
    const cancelResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/api/billing/invoices/${invoice.id}/status` &&
        response.request().method() === 'PATCH',
    );
    page.once('dialog', (dialog) => dialog.accept('Cancelación de prueba E2E'));
    await page
      .getByRole('link', { name: invoiceNumber })
      .locator('xpath=../../..')
      .getByRole('button', { name: 'Cancelar' })
      .click();
    const cancelResponse = await cancelResponsePromise;
    expect(cancelResponse.status()).toBe(200);
    const cancelledInvoice = (await cancelResponse.json()) as {
      status: string;
      comprobanteContable: { id: string; estado: string };
      reversoContable: { id: string; estado: string } | null;
    };
    expect(cancelledInvoice.status).toBe('CANCELLED');
    expect(cancelledInvoice.comprobanteContable.estado).toBe('ANULADO');
    expect(cancelledInvoice.reversoContable).not.toBeNull();
    expect(cancelledInvoice.reversoContable?.id).toBe(cancelledInvoice.comprobanteContable.id);
    expect(cancelledInvoice.reversoContable?.estado).toBe('ANULADO');

    const persistedCancellation = await accountingFixture.inspectInvoiceCancellation(invoice.id);
    expect(persistedCancellation.invoiceStatus).toBe('CANCELLED');
    expect(persistedCancellation.voucher).toMatchObject({
      id: cancelledInvoice.comprobanteContable.id,
      status: 'ANULADO',
    });
    expect(Number(persistedCancellation.voucher?.totalDebito)).toBe(142_800);
    expect(Number(persistedCancellation.voucher?.totalCredito)).toBe(142_800);
    // Runtime intentionally has no SELECT grant on audit_logs. The event write
    // is covered by billing.service.spec.ts and the PostgreSQL audit/RLS suite.

    const cancelledRow = page.getByRole('link', { name: invoiceNumber }).locator('xpath=..');
    await expect(cancelledRow.getByText('Anulada', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: invoiceNumber }).click();
    const accountingSection = page
      .locator('section')
      .filter({ hasText: 'Contabilización interna' });
    await expect(accountingSection.getByText(/· ANULADO/)).toBeVisible();
    await page.reload();
    await expect(accountingSection.getByText(/· ANULADO/)).toBeVisible();
  } finally {
    await accountingFixture.disconnect();
  }
});
