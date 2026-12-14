import { randomInt, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test, type Dialog, type Page } from '@playwright/test';
import { createE2ePrismaClient, installE2eTenantContext } from './helpers/e2e-prisma-client';
import { seedPayrollAccrualFixture } from './helpers/payroll-accounting-fixture';
import { seedBillingLedgerFixture } from './helpers/billing-ledger-fixture';

function createDeferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string) {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function waitForBlockedInvoiceReceipts(prisma: any, expected: number) {
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    const [activity] = (await prisma.$queryRaw`
      SELECT COUNT(*)::int AS waiting
        FROM pg_catalog.pg_stat_activity
       WHERE pid <> pg_backend_pid()
         AND datname = current_database()
         AND wait_event_type = 'Lock'
         AND query ILIKE '%FROM "invoices"%'
         AND query ILIKE '%FOR UPDATE%'
    `) as Array<{ waiting: number }>;
    if ((activity?.waiting ?? 0) >= expected) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Expected ${expected} receipt transactions to wait on the held invoice row.`);
}

function dateInDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

async function registerAndSignIn(page: Page, suffix: string) {
  const nit = `5${suffix}`;
  const email = `financial-demo-${suffix}@example.test`;
  const password = 'E2e-password-123!';

  await page.goto('/registro');
  await page.getByLabel('NIT', { exact: true }).fill(nit);
  await page.getByLabel('Dígito').fill('1');
  await page.getByLabel('Nombre comercial').fill('Demo Financiera E2E');
  await page.getByLabel('Razón social').fill('Demo Financiera E2E S.A.S.');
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

test('muestra facturación, nómina y el detalle del Ledger en el mismo tenant', async ({ page }) => {
  test.setTimeout(60_000);
  const suffix = randomInt(10_000_000, 100_000_000).toString();
  const customerName = `Cliente Demo Financiero ${suffix}`;
  const customerNit = `9${suffix}`;
  const productName = `Servicio Demo Financiero ${suffix}`;
  const invoiceNumber = `DEMO-FIN-${suffix}`;
  const fechaVencimiento = dateInDays(30);
  const { tenant, user } = await registerAndSignIn(page, suffix);
  const billingFixture = await seedBillingLedgerFixture(
    tenant.id,
    user.id,
    customerNit,
    customerName,
  );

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
  expect((await createCustomerResponsePromise).status()).toBe(200);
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
  expect((await createProductResponsePromise).status()).toBe(200);
  await expect(page.getByText(productName, { exact: true })).toBeVisible();

  await page.goto('/facturacion/facturas');
  await page.getByRole('button', { name: 'Nueva' }).click();
  await page.locator('select').nth(0).selectOption({ label: customerName });
  await page.getByPlaceholder('FAC-001').fill(invoiceNumber);
  await page.getByLabel('Fecha de vencimiento').fill(fechaVencimiento);
  await page.locator('select').nth(1).selectOption({ label: productName });
  await page.getByPlaceholder('Cant').fill('1');
  // Re-enter the selected price to exercise the editable line-value field.
  await page.getByPlaceholder('V. Unit').fill('120000');

  const createInvoiceResponsePromise = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/billing/invoices' &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Crear factura' }).click();
  const createInvoiceResponse = await createInvoiceResponsePromise;
  const invoiceBody = await createInvoiceResponse.text();
  expect(createInvoiceResponse.status(), invoiceBody).toBe(200);
  const invoice = JSON.parse(invoiceBody) as {
    id: string;
    customerId: string;
    subtotal: number | string;
    impuestos: number | string;
    total: number | string;
  };
  expect(Number(invoice.subtotal)).toBe(120_000);
  expect(Number(invoice.impuestos)).toBe(22_800);
  expect(Number(invoice.total)).toBe(142_800);

  const invoiceRow = page.getByRole('link', { name: invoiceNumber }).locator('xpath=..');
  const issueResponsePromise = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/billing/invoices/${invoice.id}/status` &&
      response.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: 'Emitir' }).click();
  expect((await issueResponsePromise).status()).toBe(200);
  await expect(invoiceRow.getByText('Emitida', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: invoiceNumber }).click();
  await expect(page.getByText(productName, { exact: true })).toBeVisible();

  const receiptsPanel = page.getByRole('region', { name: 'Cartera y recaudos' });
  const invoiceReceiptApplication = receiptsPanel.getByLabel(`Aplicar a ${invoiceNumber} (COP)`);
  await expect(invoiceReceiptApplication).toBeVisible();
  await invoiceReceiptApplication.fill('40000');
  await page.getByLabel('Referencia (opcional)').fill(`TRX-${suffix}`);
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
    id: string;
    monto: number | string;
    comprobanteContable: {
      tipoComprobante: { codigo: string };
      totalDebito: number | string;
      totalCredito: number | string;
      movimientos: Array<{ debito: number | string; credito: number | string }>;
    };
  };
  expect(Number(receipt.monto)).toBe(40_000);
  expect(receipt.comprobanteContable.tipoComprobante.codigo).toBe('CI');
  expect(Number(receipt.comprobanteContable.totalDebito)).toBe(40_000);
  expect(Number(receipt.comprobanteContable.totalCredito)).toBe(40_000);
  expect(
    receipt.comprobanteContable.movimientos.reduce((sum, line) => sum + Number(line.debito), 0),
  ).toBe(40_000);

  const receiptRequestBody = receiptResponse.request().postDataJSON();
  const replayResponse = await page.evaluate(async (body) => {
    const response = await fetch('/api/billing/receipts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }, receiptRequestBody);
  expect(replayResponse.status).toBe(200);
  expect((replayResponse.body as { id: string }).id).toBe(receipt.id);
  const applicationsResponse = await page.evaluate(async (invoiceId) => {
    const response = await fetch(`/api/billing/invoices/${invoiceId}/receipts`);
    return { status: response.status, body: await response.json() };
  }, invoice.id);
  expect(applicationsResponse.status).toBe(200);
  expect(applicationsResponse.body).toHaveLength(1);
  await expect(receiptsPanel.locator('strong').nth(0)).toContainText('40.000');
  await expect(receiptsPanel.locator('strong').nth(1)).toContainText('102.800');

  const cancelResponse = await page.evaluate(async (invoiceId) => {
    const response = await fetch(`/api/billing/invoices/${invoiceId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'CANCELLED',
        motivo: 'Prueba de protección de cartera',
      }),
    });
    return { status: response.status, body: await response.json() };
  }, invoice.id);
  expect(cancelResponse.status).toBe(409);

  const receiptReversalDialogTypes: string[] = [];
  const acceptReceiptReversalDialogs = async (dialog: Dialog) => {
    receiptReversalDialogTypes.push(dialog.type());
    if (dialog.type() === 'confirm') await dialog.accept();
    else await dialog.accept('Reversión para verificar el flujo de demo');
  };
  page.on('dialog', acceptReceiptReversalDialogs);
  const reversalResponsePromise = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/billing/receipts/${receipt.id}/reversal` &&
      response.request().method() === 'POST',
  );
  await receiptsPanel.getByRole('button', { name: 'Reversar' }).click();
  const reversalResponse = await reversalResponsePromise;
  const reversalBody = await reversalResponse.text();
  expect(reversalResponse.status(), reversalBody).toBe(200);
  page.off('dialog', acceptReceiptReversalDialogs);
  expect(receiptReversalDialogTypes).toEqual(['confirm', 'prompt']);
  const reversal = JSON.parse(reversalBody) as {
    reason: string;
    comprobanteContable: {
      id: string;
      totalDebito: number | string;
      totalCredito: number | string;
    };
  };
  expect(reversal.reason).toBe('Reversión para verificar el flujo de demo');
  expect(Number(reversal.comprobanteContable.totalDebito)).toBe(40_000);
  expect(Number(reversal.comprobanteContable.totalCredito)).toBe(40_000);
  await expect(receiptsPanel.locator('strong').nth(0)).toContainText('0');
  await expect(receiptsPanel.locator('strong').nth(1)).toContainText('142.800');
  await expect(receiptsPanel.getByText('Reversado')).toBeVisible();

  const receiptLockClient = createE2ePrismaClient();
  const invoiceLocked = createDeferred();
  const releaseInvoiceLock = createDeferred();
  const concurrentKeys = [randomUUID(), randomUUID()];
  const lockHolder = receiptLockClient.$transaction(
    async (tx: any) => {
      await installE2eTenantContext(tx, tenant.id, user.id);
      const locked = (await tx.$queryRaw`
        SELECT "id" FROM "invoices"
         WHERE "id" = ${invoice.id} AND "tenantId" = ${tenant.id}
         FOR UPDATE
      `) as Array<{ id: string }>;
      if (locked.length !== 1) {
        throw new Error('The synthetic invoice row could not be locked.');
      }
      invoiceLocked.resolve();
      await releaseInvoiceLock.promise;
    },
    { maxWait: 5_000, timeout: 20_000 },
  );
  let concurrentReceipts: Array<{ status: number; body: unknown }>;
  let receiptRequests: Promise<Array<{ status: number; body: unknown }>> | undefined;
  let persistedConcurrentState:
    | {
        receipts: Array<{ id: string; amount: string }>;
        vouchers: Array<{
          id: string;
          originId: string | null;
          status: string;
          totalDebit: string;
          totalCredit: string;
          movements: Array<{ debit: string; credit: string }>;
        }>;
      }
    | undefined;
  try {
    await withTimeout(
      invoiceLocked.promise,
      8_000,
      'Could not acquire the synthetic invoice lock for the receipt race.',
    );
    receiptRequests = page.evaluate(
      async ({ customerId, invoiceId, fechaRecibo, keys }) => {
        const submit = (idempotencyKey: string) =>
          fetch('/api/billing/receipts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              customerId,
              fechaRecibo,
              medio: 'TRANSFERENCIA',
              monto: 100_000,
              idempotencyKey,
              aplicaciones: [{ invoiceId, amount: 100_000 }],
            }),
          });
        const responses = await Promise.all(keys.map(submit));
        return Promise.all(
          responses.map(async (response) => ({
            status: response.status,
            body: await response.json(),
          })),
        );
      },
      {
        customerId: invoice.customerId,
        invoiceId: invoice.id,
        fechaRecibo: dateInDays(0),
        keys: concurrentKeys,
      },
    );
    await waitForBlockedInvoiceReceipts(receiptLockClient, 2);
    releaseInvoiceLock.resolve();
    concurrentReceipts = await receiptRequests;
    await lockHolder;

    persistedConcurrentState = await receiptLockClient.$transaction(
      async (tx: any) => {
        await installE2eTenantContext(tx, tenant.id, user.id);
        const receipts = await tx.customerReceipt.findMany({
          where: {
            tenantId: tenant.id,
            idempotencyKey: { in: concurrentKeys },
          },
          select: { id: true, monto: true },
        });
        const vouchers = await tx.comprobanteContable.findMany({
          where: {
            tenantId: tenant.id,
            origenTipo: 'BILLING_RECEIPT',
            origenEvento: 'POSTED',
            origenId: { in: receipts.map((receipt: { id: string }) => receipt.id) },
          },
          select: {
            id: true,
            origenId: true,
            estado: true,
            totalDebito: true,
            totalCredito: true,
            movimientos: { select: { debito: true, credito: true } },
          },
        });
        return {
          receipts: receipts.map(
            (receipt: { id: string; monto: { toFixed: (digits: number) => string } }) => ({
              id: receipt.id,
              amount: receipt.monto.toFixed(2),
            }),
          ),
          vouchers: vouchers.map(
            (voucher: {
              id: string;
              origenId: string | null;
              estado: string;
              totalDebito: { toFixed: (digits: number) => string };
              totalCredito: { toFixed: (digits: number) => string };
              movimientos: Array<{
                debito: { toFixed: (digits: number) => string };
                credito: { toFixed: (digits: number) => string };
              }>;
            }) => ({
              id: voucher.id,
              originId: voucher.origenId,
              status: voucher.estado,
              totalDebit: voucher.totalDebito.toFixed(2),
              totalCredit: voucher.totalCredito.toFixed(2),
              movements: voucher.movimientos.map((movement) => ({
                debit: movement.debito.toFixed(2),
                credit: movement.credito.toFixed(2),
              })),
            }),
          ),
        };
      },
      { maxWait: 5_000, timeout: 10_000 },
    );
  } finally {
    releaseInvoiceLock.resolve();
    let requestCleanupFailed = false;
    if (receiptRequests) {
      try {
        await withTimeout(
          Promise.allSettled([receiptRequests]).then(() => undefined),
          8_000,
          'Concurrent receipt requests did not settle during test cleanup.',
        );
      } catch {
        requestCleanupFailed = true;
      }
    }
    await lockHolder.catch(() => undefined);
    await receiptLockClient.$disconnect();
    if (requestCleanupFailed) {
      throw new Error('Concurrent receipt requests remained active after cleanup.');
    }
  }
  expect(concurrentReceipts.map(({ status }) => status).sort()).toEqual([200, 409]);
  expect(persistedConcurrentState?.receipts).toHaveLength(1);
  expect(persistedConcurrentState?.receipts[0]?.amount).toBe('100000.00');
  expect(persistedConcurrentState?.vouchers).toHaveLength(1);
  const receiptVoucher = persistedConcurrentState?.vouchers[0];
  expect(receiptVoucher).toMatchObject({
    originId: persistedConcurrentState?.receipts[0]?.id,
    status: 'CONTABILIZADO',
    totalDebit: '100000.00',
    totalCredit: '100000.00',
  });
  expect(receiptVoucher?.movements.reduce((sum, movement) => sum + Number(movement.debit), 0)).toBe(
    100_000,
  );
  expect(
    receiptVoucher?.movements.reduce((sum, movement) => sum + Number(movement.credit), 0),
  ).toBe(100_000);
  await page.reload();
  await expect(receiptsPanel.locator('strong').nth(0)).toContainText('100.000');
  await expect(receiptsPanel.locator('strong').nth(1)).toContainText('42.800');

  await page.goto('/contabilidad/comprobantes');
  await expect(page.getByRole('heading', { name: 'Comprobantes contabilizados' })).toBeVisible();
  const invoiceVoucher = page
    .getByRole('row')
    .filter({ hasText: `Factura interna ${invoiceNumber}` });
  await expect(invoiceVoucher).toBeVisible();
  await invoiceVoucher.getByRole('button', { name: /Ver movimientos del comprobante/ }).click();
  const invoiceVoucherDetails = page.getByRole('dialog');
  await expect(invoiceVoucherDetails).toContainText(`Cuenta por cobrar factura ${invoiceNumber}`);
  await expect(invoiceVoucherDetails).toContainText(`Ingreso factura ${invoiceNumber}`);
  await expect(invoiceVoucherDetails).toContainText(`IVA generado factura ${invoiceNumber}`);
  await expect(invoiceVoucherDetails).toContainText('Clientes nacionales E2E');
  await expect(invoiceVoucherDetails).toContainText('Ingresos operacionales E2E');
  await expect(invoiceVoucherDetails).toContainText('IVA generado E2E');
  await expect(invoiceVoucherDetails.getByText(/Total débito:/).locator('..')).toContainText(
    '142.800',
  );
  await expect(invoiceVoucherDetails.getByText(/Total crédito:/).locator('..')).toContainText(
    '142.800',
  );

  await page.goto('/contabilidad/reportes');
  await page.getByLabel('Reporte').selectOption('balance-prueba');
  const trialBalanceResponsePromise = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/accounting/reportes/balance-prueba' &&
      response.request().method() === 'GET',
  );
  await page.getByRole('button', { name: 'Consultar', exact: true }).click();
  const trialBalanceResponse = await trialBalanceResponsePromise;
  expect(trialBalanceResponse.status()).toBe(200);
  await expect(page.getByText('Clientes nacionales E2E')).toBeVisible();

  const reportDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar reporte CSV' }).click();
  const reportDownload = await reportDownloadPromise;
  expect(reportDownload.suggestedFilename()).toMatch(/^balance-prueba_.*\.csv$/);
  const reportDownloadPath = await reportDownload.path();
  expect(reportDownloadPath).toBeTruthy();
  if (reportDownloadPath) {
    const reportCsv = await readFile(reportDownloadPath, 'utf8');
    expect(reportCsv).toContain('"Código";"Cuenta";"Débito";"Crédito";"Saldo"');
    expect(reportCsv).toContain('Clientes nacionales E2E');
  }
  await page.getByLabel('Fecha inicial').fill('2026-01-01');
  await expect(page.getByRole('button', { name: 'Descargar reporte CSV' })).toBeDisabled();
  await expect(
    page.getByText('Cambiaste los filtros; consulta el reporte otra vez antes de descargarlo.'),
  ).toBeVisible();

  const payroll = await seedPayrollAccrualFixture(tenant.id, user.id);
  try {
    await page.goto(`/nomina/periodos/${payroll.periodId}`);
    await expect(page.getByRole('heading', { name: 'Nómina marzo 2026' })).toBeVisible();
    await expect(page.getByText('Ana Pérez', { exact: true }).last()).toBeVisible();

    const postingResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/payroll/periods/${payroll.periodId}/contabilizar` &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Contabilizar en Ledger' }).click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Contabilizar nómina' })
      .click();

    const postingResponse = await postingResponsePromise;
    expect(postingResponse.status()).toBe(200);
    const posting = (await postingResponse.json()) as {
      status: string;
      comprobanteId: string;
    };
    expect(posting.status).toBe('CAUSADA');
    await expect(page.getByText('Nómina contabilizada en el Ledger.')).toBeVisible();
    await expect(page.getByText(`ID de comprobante: ${posting.comprobanteId}`)).toBeVisible();

    await page.reload();
    await expect(page.getByText(`ID de comprobante: ${posting.comprobanteId}`)).toBeVisible();

    const pilaPreparationPanel = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Preparación de datos PILA' }) });
    await expect(pilaPreparationPanel).toBeVisible();

    const preparationResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/payroll/periods/${payroll.periodId}/pila-preparation` &&
        response.request().method() === 'GET',
    );
    await pilaPreparationPanel.getByRole('button', { name: 'Revisar datos' }).click();
    const preparationResponse = await preparationResponsePromise;
    expect(preparationResponse.status()).toBe(200);
    const preparation = (await preparationResponse.json()) as {
      formatVersion: string | null;
      normativeSourceStatus: string;
      exportReadiness: {
        recordLayoutVersion: string;
        fileGenerationStatus: string;
        localValidationStatus: string;
        operatorAcceptanceStatus: string;
        blockers: Array<{ code: string }>;
      };
      snapshotsRevisados: number;
      pensionTransitionSummary: {
        totalSnapshots: number;
        statusS: number;
        statusN: number;
        sinValorUtilizable: number;
        historicosSinCampo5: number;
        alcanceNoVerificado: number;
        versionIncompatible: number;
      };
      empleadosConDatosPendientes: number;
      detailRecordSequence: {
        status: 'CANDIDATE' | 'PENDING';
        candidateRecords: number;
        ruleVersion: string | null;
        pendingReason: string | null;
      };
      detailSourceFieldCandidates: Array<{
        fieldNumber: number;
        sourceLabel?: string;
        candidateEmployees: number;
        pendingEmployees: number;
        candidateValues?: Array<{
          employeeId: string;
          employeeName: string;
          value: string | number | null;
          ruleVersion?: string;
        }>;
      }>;
      archivoGenerable: boolean;
      estadoArchivo: string;
      employerCandidate: {
        values: Partial<
          Record<number, { value: string | number | null; emptyAs?: 'spaces' | 'zeros' }>
        >;
      };
      issues: Array<{
        code: string;
        affectedCount: number;
        affectedEmployees: Array<{ id: string; name: string }>;
      }>;
    };
    expect(preparation.formatVersion).toBeNull();
    expect(preparation.normativeSourceStatus).toBe('RECONCILIATION_PENDING');
    expect(preparation.exportReadiness).toMatchObject({
      recordLayoutVersion: 'AT2_V30',
      fileGenerationStatus: 'IMPLEMENTED',
      localValidationStatus: 'PER_EXPORT',
      operatorAcceptanceStatus: 'NOT_VERIFIED',
    });
    expect(preparation.exportReadiness.blockers.map(({ code }) => code)).toEqual(
      expect.arrayContaining(['PILA_PAYMENT_DATE_REQUIRED', 'OPERATOR_UPLOAD_NOT_VERIFIED']),
    );
    expect(preparation.snapshotsRevisados).toBe(1);
    expect(preparation.pensionTransitionSummary).toMatchObject({
      totalSnapshots: 1,
      historicosSinCampo5: 1,
    });
    expect(preparation.empleadosConDatosPendientes).toBe(1);
    expect(preparation.detailRecordSequence.status).toBe('PENDING');
    expect(preparation.detailRecordSequence.candidateRecords).toBe(0);
    expect(preparation.detailRecordSequence.pendingReason).toBeTruthy();
    const fieldSource = (fieldNumber: number) =>
      preparation.detailSourceFieldCandidates.find((status) => status.fieldNumber === fieldNumber);
    expect(fieldSource(40)).toMatchObject({
      sourceLabel: 'Salario básico congelado en el snapshot aprobado de nómina.',
      candidateEmployees: 1,
      candidateValues: [
        {
          employeeId: payroll.employeeId,
          employeeName: 'Ana Pérez',
          value: 1_000_000,
        },
      ],
    });
    expect(fieldSource(42)?.candidateValues).toContainEqual({
      employeeId: payroll.employeeId,
      employeeName: 'Ana Pérez',
      value: 1_000_000,
    });
    expect(fieldSource(95)?.candidateValues).toContainEqual({
      employeeId: payroll.employeeId,
      employeeName: 'Ana Pérez',
      value: 1_000_000,
      ruleVersion: 'CO_PARAFISCAL_BASE_V1',
    });
    expect(preparation.archivoGenerable).toBe(false);
    expect(preparation.estadoArchivo).toBe('BLOQUEADO');
    expect(preparation.employerCandidate.values[16]).toEqual({
      value: null,
      emptyAs: 'zeros',
    });
    expect(preparation.employerCandidate.values).toMatchObject({
      2: { value: 'NI' },
      3: { value: '900123456' },
      4: { value: '7' },
      18: { value: '123456789' },
      20: { value: 'CC' },
    });
    expect(preparation.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'CAMPO_33_EXONERACION_SIN_CONFIRMAR',
          affectedCount: 1,
        }),
      ]),
    );
    const salarySourceField = pilaPreparationPanel
      .getByRole('listitem')
      .filter({ hasText: 'Campo 40 · Salario básico' })
      .last();
    await expect(salarySourceField).toContainText(
      'Fuente: Salario básico congelado en el snapshot aprobado de nómina.',
    );
    await salarySourceField.getByText('Ver valores de 1 empleado', { exact: true }).click();
    await expect(salarySourceField).toContainText('Ana Pérez');
    await expect(salarySourceField).toContainText(/1\.000\.000/);
    const parafiscalSourceField = pilaPreparationPanel
      .getByRole('listitem')
      .filter({ hasText: 'Campo 95 · IBC de otros parafiscales' })
      .last();
    await expect(parafiscalSourceField).toContainText(/Regla: CO_PARAFISCAL_BASE_V1/);
    expect(
      preparation.issues
        .flatMap(({ affectedEmployees }) => affectedEmployees)
        .some(({ id, name }) => id === payroll.employeeId && name === 'Ana Pérez'),
    ).toBe(true);
    const employeeLinkSummary = pilaPreparationPanel
      .locator('summary')
      .filter({ hasText: 'empleados afectados' })
      .first();
    await employeeLinkSummary.click();
    await expect(
      pilaPreparationPanel.getByRole('link', { name: 'Ana Pérez' }).first(),
    ).toHaveAttribute('href', `/empleados/${payroll.employeeId}`);
    await expect(pilaPreparationPanel.getByText('Snapshots revisados: 1')).toBeVisible();
    await expect(
      pilaPreparationPanel.getByRole('heading', {
        name: 'Afiliación pensional histórica · campo 5',
      }),
    ).toBeVisible();
    await expect(pilaPreparationPanel.getByText('Snapshot histórico sin campo 5')).toBeVisible();
    await expect(
      pilaPreparationPanel.getByText(/el estado de transición queda como evidencia histórica/i),
    ).toBeVisible();
    await expect(
      pilaPreparationPanel.getByText(/regla anterior al 1 de abril de 2027/i),
    ).toBeVisible();
    await expect(
      pilaPreparationPanel.getByText(
        /Falta confirmar si aplica la exoneración de salud, SENA e ICBF/,
      ),
    ).toBeVisible();
    await expect(
      pilaPreparationPanel.getByText(/La generación está bloqueada.*no se generó ningún archivo/i),
    ).toBeVisible();
    await expect(
      pilaPreparationPanel.getByRole('heading', {
        name: 'Estado de exportación PILA',
      }),
    ).toBeVisible();
    await expect(
      pilaPreparationPanel.getByText('Disponibles para casos sin brechas'),
    ).toBeVisible();
    await expect(
      pilaPreparationPanel.getByText('Estructura y codificación al generar'),
    ).toBeVisible();
    await expect(
      pilaPreparationPanel.getByRole('button', { name: 'Generar y guardar archivos' }),
    ).toBeDisabled();
    await expect(
      pilaPreparationPanel.getByText('Aún no se han generado archivos para este período.'),
    ).toBeVisible();
    await expect(
      pilaPreparationPanel.getByRole('heading', { name: 'Secuencia del detalle tipo 2' }),
    ).toBeVisible();
    await expect(
      pilaPreparationPanel.getByText(
        `Pendiente: ${preparation.detailRecordSequence.pendingReason}`,
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      pilaPreparationPanel.getByText(
        /El consecutivo se incluye en el candidato local del archivo/i,
      ),
    ).toBeVisible();
    await expect(pilaPreparationPanel.getByText('No verificada')).toBeVisible();
    await expect(
      pilaPreparationPanel.getByText(/No se ha probado un archivo candidato/),
    ).toBeVisible();

    const persisted = await payroll.inspectPersistedState();
    expect(persisted.periodStatus).toBe('CAUSADA');
    expect(persisted.vouchers).toEqual([{ id: posting.comprobanteId, estado: 'CONTABILIZADO' }]);
    expect(persisted.snapshotPayload).toEqual(payroll.snapshotPayload);
    expect(persisted.snapshotStatus).toBe('APROBADA');
    expect(persisted.pilaSnapshotPayload).toEqual(payroll.pilaSnapshotPayload);

    await pilaPreparationPanel.getByRole('button', { name: 'Actualizar revisión' }).click();
    await expect(
      pilaPreparationPanel.getByText('Campo 50 · Total de aportes a pensión (campos 47–49)', {
        exact: true,
      }),
    ).toBeVisible();
    const partialContributionRegion = pilaPreparationPanel.getByRole('region', {
      name: 'Candidatos parciales de aportes',
    });
    for (const [fieldNumber, label] of [
      [28, 'Aporte voluntario a pensión (AVP)'],
      [48, 'Aporte voluntario del afiliado a pensión'],
      [49, 'Aporte voluntario del aportante a pensión'],
      [50, 'Total de aportes a pensión (campos 47–49)'],
      [53, 'Valor no retenido por aportes voluntarios'],
    ] as const) {
      const fieldStatus = partialContributionRegion
        .getByText('Campo ' + fieldNumber + ' · ' + label, { exact: true })
        .locator('xpath=..');
      await expect(fieldStatus).toContainText('Con candidato: 0; pendientes: 1.');
    }
    const upcFieldStatus = pilaPreparationPanel
      .getByText('Campo 56 · Valor de UPC adicional (solo cotizante 40)', { exact: true })
      .locator('xpath=..');
    await expect(upcFieldStatus).toContainText('Con candidato: 1; pendientes: 0.');
    await expect(
      page.getByRole('heading', {
        name: 'Archivo tipo 1 · aportante · candidatos por campo',
      }),
    ).toBeVisible();
    await page.getByText('Ver estado de los 34 campos del aportante').click();
    const employerCandidateRegion = page.getByRole('region', {
      name: 'Archivo tipo 1 · aportante · candidatos por campo',
    });
    await expect(
      employerCandidateRegion.getByText('Demo Financiera E2E S.A.S.', { exact: true }),
    ).toBeVisible();
    for (const [fieldNumber, label, value] of [
      [2, 'Tipo de documento del aportante', 'NI'],
      [3, 'Número de identificación del aportante', '900123456'],
      [4, 'Dígito de verificación', '7'],
      [18, 'Número de documento del representante', '123456789'],
      [20, 'Tipo de documento del representante', 'CC'],
    ] as const) {
      const field = employerCandidateRegion
        .getByText(`Campo ${fieldNumber} · ${label}`, { exact: true })
        .locator('xpath=..');
      await expect(field).toContainText(value);
    }
    const employerFaxField = employerCandidateRegion
      .getByText('Campo 16 · Fax', { exact: true })
      .locator('xpath=..');
    await expect(employerFaxField).toContainText('Ceros según regla candidata');
    const employerOperatorCodeField = page
      .getByText('Campo 28 · Código del operador', { exact: true })
      .locator('xpath=..');
    await expect(employerOperatorCodeField).toContainText('En blanco según regla candidata');
    await expect(
      page.getByRole('heading', { name: 'Encabezado tipo 2 · candidatos por campo' }),
    ).toBeVisible();
    await page.getByText('Ver estado de los 22 campos del encabezado').click();
    const headerOperatorModeField = page
      .getByText('Campo 2 · Modalidad de planilla', { exact: true })
      .locator('xpath=..');
    await expect(headerOperatorModeField).toContainText('En blanco según regla candidata');
    await expect(page.getByText('Campo 20 · Total IBC de caja de compensación')).toBeVisible();
    await expect(page.getByText('1.000.000', { exact: true })).toBeVisible();
    await expect(
      page.getByText('Disponibles para casos sin brechas', { exact: true }),
    ).toBeVisible();

    await page.goto('/contabilidad/comprobantes');
    await expect(page.getByRole('heading', { name: 'Comprobantes contabilizados' })).toBeVisible();
    const payrollVoucher = page
      .getByRole('row')
      .filter({ hasText: 'Causación nómina Nómina marzo 2026' });
    await expect(payrollVoucher).toBeVisible();
    await payrollVoucher.getByRole('button', { name: /Ver movimientos del comprobante/ }).click();

    const voucherDetails = page.getByRole('dialog');
    await expect(voucherDetails).toContainText('Gasto de sueldos');
    await expect(voucherDetails).toContainText('Salarios netos por pagar');
    await expect(voucherDetails).toContainText('Total débito');
    await expect(voucherDetails).toContainText('Total crédito');
  } finally {
    await payroll.disconnect();
    await billingFixture.disconnect();
  }
});
