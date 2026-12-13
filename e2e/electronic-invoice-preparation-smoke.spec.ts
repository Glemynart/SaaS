import { randomInt, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { seedBillingLedgerFixture } from './helpers/billing-ledger-fixture';

function dateInDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

async function registerAndSignIn(page: Page, suffix: string) {
  const nit = `8${suffix}`;
  const email = `fiscal-preparation-${suffix}@example.test`;
  const password = 'E2e-password-123!';

  await page.goto('/registro');
  await page.getByLabel('NIT', { exact: true }).fill(nit);
  await page.getByLabel('Dígito').fill('1');
  await page.getByLabel('Nombre comercial').fill(`Emisor ${suffix}`);
  await page.getByLabel('Razón social').fill(`Emisor ${suffix} S.A.S.`);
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

async function createAndIssueInvoice(
  page: Page,
  suffix: string,
  options: { capturePaymentTermsBeforeIssue?: boolean } = {},
) {
  const customerName = `Cliente ${suffix}`;
  const customerNit = `9${suffix}`;
  const productName = `Servicio ${suffix}`;
  const invoiceNumber = `FISCAL-${suffix}`;

  await page.goto('/facturacion/clientes');
  await page.getByRole('button', { name: 'Nuevo' }).click();
  const customerInputs = page.locator('input');
  await customerInputs.nth(0).fill(customerName);
  await customerInputs.nth(1).fill(customerNit);
  await customerInputs.nth(2).fill(`cliente-${suffix}@example.test`);
  await page.locator('select').selectOption({ label: `${customerName} — NIT ${customerNit}` });
  const createCustomer = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/billing/customers' &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Crear', exact: true }).click();
  const customerResponse = await createCustomer;
  expect(customerResponse.status()).toBe(200);

  await page.goto('/facturacion/productos');
  await page.getByRole('button', { name: 'Nuevo' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill(productName);
  await page.getByLabel('Precio', { exact: true }).fill('125000');
  await page.getByLabel('IVA configurado').selectOption('19');
  await page.getByLabel('Unidad comercial', { exact: true }).fill('Caja de 6 unidades');
  await page.getByRole('textbox', { name: /Buscar unidad fiscal candidata DIAN/i }).fill('HUR');
  const fiscalUnit = page.getByRole('combobox', { name: 'Unidad fiscal candidata DIAN' });
  await expect(fiscalUnit.getByRole('option', { name: /^HUR — / })).toBeAttached();
  await fiscalUnit.selectOption('HUR');
  const createProduct = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/billing/products' &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Crear', exact: true }).click();
  const productResponse = await createProduct;
  expect(productResponse.status()).toBe(200);

  await page.goto('/facturacion/facturas');
  await page.getByRole('button', { name: 'Nueva' }).click();
  await page.locator('select').nth(0).selectOption({ label: customerName });
  await page.getByPlaceholder('FAC-001').fill(invoiceNumber);
  await page.getByLabel('Fecha de vencimiento').fill(dateInDays(30));
  await page.locator('select').nth(1).selectOption({ label: productName });
  await page.getByPlaceholder('V. Unit').fill('125000');
  await page.getByPlaceholder('Cant').fill('1');
  const createInvoice = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/billing/invoices' &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Crear factura' }).click();
  const invoiceResponse = await createInvoice;
  expect(invoiceResponse.status()).toBe(200);
  const invoice = (await invoiceResponse.json()) as {
    id: string;
    numero: string;
    status: string;
    terceroTipoPersonaSnapshot: string | null;
    items: Array<{
      unidadComercialSnapshot: string | null;
      unidadComercialSource: string | null;
      fiscalUnitCandidateSnapshot: { code?: string } | null;
      fiscalUnitSelectionSource: string | null;
    }>;
  };
  expect(invoice).toMatchObject({
    numero: invoiceNumber,
    status: 'DRAFT',
    terceroTipoPersonaSnapshot: null,
  });
  expect(invoice.items).toHaveLength(1);
  expect(invoice.items[0]).toMatchObject({
    unidadComercialSnapshot: 'Caja de 6 unidades',
    unidadComercialSource: 'PRODUCT_DEFAULT',
    fiscalUnitCandidateSnapshot: { code: 'HUR' },
    fiscalUnitSelectionSource: 'PRODUCT_DEFAULT',
  });

  if (options.capturePaymentTermsBeforeIssue) {
    const beforeCapture = await readBillingAndFiscalState(page, invoice.id);
    expect(beforeCapture.invoice.status).toBe('DRAFT');
    const transmissionsBefore = beforeCapture.transmissions;
    const agreedDueDate = dateInDays(30);

    const preIssueDeclarationRead = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/electronic-invoicing/invoices/${invoice.id}/payment-declaration/pre-issue` &&
        response.request().method() === 'GET',
    );
    await page.goto(`/facturacion/facturas/${encodeURIComponent(invoice.id)}`);
    const preIssueDeclarationResponse = await preIssueDeclarationRead;
    const preIssueDeclarationHeaders = await preIssueDeclarationResponse.allHeaders();
    expect(
      preIssueDeclarationResponse.status(),
      `Pre-issue declaration read returned ${preIssueDeclarationResponse.status()} with content-type ${preIssueDeclarationHeaders['content-type'] ?? 'missing'}, content-length ${preIssueDeclarationHeaders['content-length'] ?? 'missing'}, and cache-control ${preIssueDeclarationHeaders['cache-control'] ?? 'missing'}.`,
    ).toBe(200);
    await expect(
      page.getByRole('heading', { name: 'Condiciones de pago para preparación fiscal' }),
    ).toBeVisible();
    await page.locator('#preissue-payment-form').selectOption('CREDITO');
    await page.getByLabel('Fecha de vencimiento acordada').fill(agreedDueDate);
    await page.getByLabel(/Confirmo que esta declaración corresponde/).check();
    const captureResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/electronic-invoicing/invoices/${invoice.id}/payment-declaration/pre-issue` &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Registrar condiciones declaradas' }).click();
    const captureResponse = await captureResponsePromise;
    expect(captureResponse.status()).toBe(200);
    const capture = (await captureResponse.json()) as {
      billingInvoiceId: string;
      source: string;
      captureStage: string;
      paymentForm: string;
      paymentDueDate: string;
      capturedAt: string;
      revision: number;
    };
    expect(capture).toMatchObject({
      billingInvoiceId: invoice.id,
      source: 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS',
      captureStage: 'BEFORE_BILLING_ISSUE',
      paymentForm: 'CREDITO',
      paymentDueDate: agreedDueDate,
      revision: 1,
    });
    expect(Number.isNaN(Date.parse(capture.capturedAt))).toBe(false);

    const afterCapture = await readBillingAndFiscalState(page, invoice.id);
    expect(afterCapture.invoice.status).toBe('DRAFT');
    expect(afterCapture.invoice.comprobanteContable ?? null).toBe(
      beforeCapture.invoice.comprobanteContable ?? null,
    );
    expect(afterCapture.transmissions).toEqual(transmissionsBefore);
    await page.goto('/facturacion/facturas');
  }

  const issueInvoice = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/billing/invoices/${invoice.id}/status` &&
      response.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: `Emitir factura ${invoiceNumber}`, exact: true }).click();
  expect((await issueInvoice).status()).toBe(200);
  const issuedState = await readBillingAndFiscalState(page, invoice.id);
  expect(issuedState.invoice.terceroTipoPersonaSnapshot).toBe('JURIDICA');
  return invoice;
}

async function readBillingAndFiscalState(page: Page, invoiceId: string) {
  return page.evaluate(async (id) => {
    const [invoiceResponse, configurationResponse, transmissionsResponse] = await Promise.all([
      fetch(`/api/billing/invoices/${id}`),
      fetch('/api/electronic-invoicing/configuration'),
      fetch('/api/electronic-invoicing/transmissions'),
    ]);
    if (!invoiceResponse.ok || !configurationResponse.ok || !transmissionsResponse.ok) {
      throw new Error('No se pudo verificar el estado sintético previo y posterior.');
    }
    return {
      invoice: await invoiceResponse.json(),
      configuration: await configurationResponse.json(),
      transmissions: await transmissionsResponse.json(),
    };
  }, invoiceId);
}

async function readIssuerConfiguration(page: Page) {
  return page.evaluate(async () => {
    const response = await fetch('/api/electronic-invoicing/configuration');
    if (!response.ok) throw new Error('No se pudo leer la configuración fiscal sintética.');
    return response.json();
  }) as Promise<{
    identidadFiscal: {
      razonSocial: string;
      nombre: string;
      nit: string;
      digitoVerif: string;
      telefono: string | null;
      email: string | null;
    };
  }>;
}

async function configureFiscalTimeZone(page: Page) {
  await page.goto('/facturacion/electronica');
  await page.getByRole('tab', { name: 'Habilitación' }).click();
  await page.getByLabel('Zona horaria fiscal (IANA)').fill('America/Bogota');
  await page.getByLabel('Motivo del cambio').fill('Configuración sintética requerida para E2E');
  const saveProfilePromise = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/electronic-invoicing/profiles' &&
      response.request().method() === 'PUT',
  );
  await page.getByRole('button', { name: /Crear perfil|Guardar cambios/ }).click();
  const saveProfileResponse = await saveProfilePromise;
  expect(saveProfileResponse.status()).toBe(200);
  await expect(page.getByText('Perfil guardado y auditado.')).toBeVisible();
}

async function readIssuerLocation(page: Page) {
  return page.evaluate(async () => {
    const response = await fetch('/api/electronic-invoicing/issuer-location');
    if (!response.ok) throw new Error('No se pudo leer la ubicación fiscal sintética.');
    return response.json();
  }) as Promise<{
    ubicacionFiscal: {
      direccion: string;
      municipioId: string;
      municipioCodigo: string;
      municipioNombre: string;
      departamento: string;
      catalogId: string;
      catalogVersion: string;
    } | null;
  }>;
}

test('admin views and replaces a safe fiscal preparation without changing Billing or creating fiscal effects', async ({
  page,
  browser,
}) => {
  const suffixA = randomInt(10_000_000, 100_000_000).toString();
  const suffixB = randomInt(10_000_000, 100_000_000).toString();
  const registrationA = await registerAndSignIn(page, suffixA);
  const accountingFixtureA = await seedBillingLedgerFixture(
    registrationA.tenant.id,
    registrationA.user.id,
    `9${suffixA}`,
    `Cliente ${suffixA}`,
  );
  let accountingFixtureB: Awaited<ReturnType<typeof seedBillingLedgerFixture>> | undefined;
  let pageB: Page | undefined;
  try {
    const originalIssuerConfiguration = await readIssuerConfiguration(page);
    await page.goto('/facturacion/electronica');
    await expect(page.getByRole('heading', { name: 'Ubicación fiscal del emisor' })).toBeVisible();
    await page.getByLabel('Dirección fiscal').fill('Calle fiscal sintética 123');
    const municipality = page.getByRole('option', { name: 'Medellín — Antioquia' });
    await expect(municipality).toBeAttached();
    await page
      .getByRole('combobox', { name: 'Municipio fiscal' })
      .selectOption({ label: 'Medellín — Antioquia' });
    const selectedMunicipalityId = await page
      .getByRole('combobox', { name: 'Municipio fiscal' })
      .inputValue();
    expect(
      selectedMunicipalityId,
      `Selected municipality ID was ${selectedMunicipalityId}`,
    ).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    await page
      .getByLabel('Motivo de actualización de ubicación fiscal')
      .fill('Actualización desde fuente empresarial sintética');
    const locationResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/electronic-invoicing/issuer-location' &&
        response.request().method() === 'PUT',
    );
    await page.getByRole('button', { name: 'Guardar ubicación fiscal' }).click();
    const locationResponse = await locationResponsePromise;
    const locationBody = (await locationResponse.json()) as { message?: string };
    expect(locationResponse.status(), locationBody.message).toBe(200);
    expect(locationResponse.headers()['cache-control']).toBe('private, no-store');
    const locationResult = locationBody as unknown as {
      identidadFiscal: {
        razonSocial: string;
        nombre: string;
        nit: string;
        digitoVerif: string;
        telefono: string | null;
        email: string | null;
      };
      ubicacionFiscal: {
        direccion: string;
        municipioId: string;
        municipioCodigo: string;
        municipioNombre: string;
        departamento: string;
        catalogId: string;
        catalogVersion: string;
      };
      referencia: { catalogId: string; municipalityCode: string };
    };
    expect(locationResult).toMatchObject({
      ubicacionFiscal: {
        direccion: 'Calle fiscal sintética 123',
        municipioId: selectedMunicipalityId,
        municipioCodigo: '05001',
        municipioNombre: 'Medellín',
        departamento: 'Antioquia',
        catalogId: 'DANE_DIVIPOLA_MGN_2025',
        catalogVersion: '2025',
      },
      referencia: {
        catalogId: 'DANE_DIVIPOLA_MGN_2025',
        municipalityCode: '05001',
      },
    });
    const issuerConfigurationAfterLocation = await readIssuerConfiguration(page);
    expect(issuerConfigurationAfterLocation.identidadFiscal).toEqual(
      originalIssuerConfiguration.identidadFiscal,
    );
    const issuerLocationAfterUpdate = await readIssuerLocation(page);
    expect(issuerLocationAfterUpdate.ubicacionFiscal).toMatchObject({
      direccion: 'Calle fiscal sintética 123',
      municipioCodigo: '05001',
      municipioNombre: 'Medellín',
      departamento: 'Antioquia',
    });
    await expect(
      page.getByRole('status').filter({ hasText: 'Ubicación fiscal guardada y auditada.' }),
    ).toBeVisible();

    const invoiceA = await createAndIssueInvoice(page, suffixA, {
      capturePaymentTermsBeforeIssue: true,
    });
    await accountingFixtureA.updateThirdPartyPersonType('NATURAL');

    pageB = await browser.newPage();
    const registrationB = await registerAndSignIn(pageB, suffixB);
    accountingFixtureB = await seedBillingLedgerFixture(
      registrationB.tenant.id,
      registrationB.user.id,
      `9${suffixB}`,
      `Cliente ${suffixB}`,
    );
    const tenantBConfiguration = await readIssuerConfiguration(pageB);
    expect(tenantBConfiguration.identidadFiscal.nit).toBe(`8${suffixB}`);
    const tenantBIssuerLocation = await readIssuerLocation(pageB);
    expect(tenantBIssuerLocation.ubicacionFiscal).toBeNull();
    const invoiceB = await createAndIssueInvoice(pageB, suffixB);

    await page.goto(`/facturacion/facturas/${invoiceA.id}`);
    await expect(page.getByRole('link', { name: 'Preparación fiscal' })).toBeVisible();
    await page.getByRole('link', { name: 'Preparación fiscal' }).click();
    await expect(page.getByRole('heading', { name: 'Preparación fiscal' })).toBeVisible();
    const preparationResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/electronic-invoicing/invoices/${invoiceA.id}/preparation-draft` &&
        response.request().method() === 'GET',
    );
    const environmentSelect = page
      .getByRole('region', { name: 'Ambiente de consulta' })
      .getByRole('combobox');
    await environmentSelect.selectOption('HABILITACION');
    await expect(environmentSelect).toHaveValue('HABILITACION');
    const preparationResponse = await preparationResponsePromise;
    expect(preparationResponse.status()).toBe(200);
    expect(preparationResponse.headers()['cache-control']).toBe('private, no-store');
    const draft = (await preparationResponse.json()) as {
      context: { tenantId: string; billingInvoiceId: string; environment: string };
      issuer: {
        address: string | null;
        city: string | null;
        department: string | null;
        municipality: { code: string; name: string; department: string } | null;
      };
      source: { invoiceNumber: string; commercialStatus: string };
      buyer: {
        commercialSnapshot: { thirdParty: { personType: string | null } };
        currentMasterSuggestions: { thirdParty: { personType: string } | null };
        personType: { sourceValue: string | null };
      };
      sourceIntegrity: { status: string; issues: Array<{ code: string; path: string }> };
      status: string;
      eligibility: {
        commercial: { status: string; blockers: string[] };
        fiscal: { status: string; conflicts: string[] };
        pendingOperationalConditions: string[];
      };
      dates: {
        timeZone: string | null;
        timeZoneStatus: string;
        preparationDate: string | null;
        catalogEvaluationDate: string | null;
      };
      references: { currency: { status: string; reason?: string } };
      payment: {
        declaration: {
          source: string;
          captureStage: string;
          paymentForm: string;
          paymentDueDate: string;
          capturedAt: string;
        };
      };
      finalIssuanceAuthorization: string;
      numbering: { number: null; consecutiveReserved: false };
      sideEffects: Record<string, false>;
    };
    expect(draft).toMatchObject({
      context: {
        tenantId: registrationA.tenant.id,
        billingInvoiceId: invoiceA.id,
        environment: 'HABILITACION',
      },
      source: { invoiceNumber: invoiceA.numero, commercialStatus: 'ISSUED' },
      buyer: {
        commercialSnapshot: { thirdParty: { personType: 'JURIDICA' } },
        currentMasterSuggestions: { thirdParty: { personType: 'NATURAL' } },
        personType: { sourceValue: 'JURIDICA' },
      },
      payment: {
        declaration: {
          source: 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS',
          captureStage: 'BEFORE_BILLING_ISSUE',
          paymentForm: 'CREDITO',
          paymentDueDate: expect.any(String),
          capturedAt: expect.any(String),
        },
      },
      issuer: {
        address: 'Calle fiscal sintética 123',
        city: 'Medellín',
        department: 'Antioquia',
        municipality: { code: '05001', name: 'Medellín', department: 'Antioquia' },
      },
      status: 'INCOMPLETE',
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      numbering: { number: null, consecutiveReserved: false },
    });
    expect(draft.dates).toMatchObject({
      timeZone: null,
      timeZoneStatus: 'MISSING',
      preparationDate: null,
      catalogEvaluationDate: null,
    });
    expect(draft.references.currency).toMatchObject({
      status: 'PENDING',
      reason: 'EVALUATION_DATE_UNAVAILABLE',
    });
    expect(draft.eligibility).toMatchObject({
      commercial: { status: 'ELIGIBLE', blockers: [] },
      fiscal: { status: 'NO_CONFLICTS', conflicts: [] },
    });
    expect(draft.sourceIntegrity).toMatchObject({
      status: 'REQUIRES_REVIEW',
      issues: expect.arrayContaining([
        expect.objectContaining({
          code: 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT',
          path: 'buyer.currentMasterSuggestions.thirdParty.personType',
        }),
      ]),
    });
    expect(draft.sideEffects).toEqual({
      databaseWrites: false,
      ledgerEntriesCreated: false,
      numberingConsumed: false,
      transmissionsCreated: false,
      providerCalls: false,
    });
    await expect(page.getByText(/Estado de preparación: INCOMPLETE/)).toBeVisible();
    await expect(
      page.getByText('Tercero contable vinculado y validado al emitir esta factura.'),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Tipo de persona en el maestro actual (referencia mutable): NATURAL. Esta referencia no reemplaza el tipo congelado en la factura.',
      ),
    ).toBeVisible();
    await expect(page.getByText(/Autorización final: NOT_AUTHORIZED/)).toBeVisible();
    await expect(
      page.getByText('El contrato y el sandbox del proveedor no están verificados.'),
    ).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('button', { name: /emitir|transmitir/i }),
    ).toHaveCount(0);

    const blockedPersistence = page.getByRole('button', {
      name: 'Guardar borrador incompleto',
    });
    await expect(blockedPersistence).toBeDisabled();
    await expect(
      page.getByRole('status').filter({ hasText: 'Configure una zona horaria fiscal válida' }),
    ).toBeVisible();

    await configureFiscalTimeZone(page);
    // Profile configuration is test setup; snapshot the baseline after it so
    // the final comparison isolates preparation from Billing/Ledger changes.
    const before = await readBillingAndFiscalState(page, invoiceA.id);
    expect(before.invoice.terceroTipoPersonaSnapshot).toBe('JURIDICA');
    const ledgerBefore = await accountingFixtureA.inspectInvoiceCancellation(invoiceA.id);
    expect(ledgerBefore.invoiceStatus).toBe('ISSUED');
    expect(ledgerBefore.voucher).not.toBeNull();
    if (!ledgerBefore.voucher) {
      throw new Error('La factura sintética debe tener un comprobante Ledger persistido.');
    }
    expect(ledgerBefore.voucher.status).toBe('CONTABILIZADO');
    expect(Number(ledgerBefore.voucher.totalDebito)).toBeGreaterThan(0);
    expect(Number(ledgerBefore.voucher.totalDebito)).toBe(
      Number(ledgerBefore.voucher.totalCredito),
    );
    // Observe only operations after the setup profile write. The assertion below
    // still requires exactly the expected payment-declaration and draft writes.
    const fiscalMutations: string[] = [];
    page.on('request', (request) => {
      const pathname = new URL(request.url()).pathname;
      if (
        pathname.startsWith('/api/electronic-invoicing/') &&
        ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())
      ) {
        fiscalMutations.push(`${request.method()} ${pathname}`);
      }
    });
    await page.goto(`/facturacion/electronica/preparacion/${encodeURIComponent(invoiceA.id)}`);
    await expect(page.getByRole('heading', { name: 'Preparación fiscal' })).toBeVisible();
    const refreshedPreparationResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/electronic-invoicing/invoices/${invoiceA.id}/preparation-draft` &&
        response.request().method() === 'GET',
    );
    await page
      .getByRole('region', { name: 'Ambiente de consulta' })
      .getByRole('combobox')
      .selectOption('HABILITACION');
    const refreshedPreparationResponse = await refreshedPreparationResponsePromise;
    expect(refreshedPreparationResponse.status()).toBe(200);
    const draftWithFiscalTimeZone = (await refreshedPreparationResponse.json()) as {
      dates: {
        timeZone: string | null;
        timeZoneStatus: string;
        preparationDate: string | null;
      };
      references: { currency: { status: string; reference?: { code: string } } };
      eligibility: {
        commercial: { status: string; blockers: string[] };
        fiscal: { status: string; conflicts: string[] };
      };
    };
    expect(draftWithFiscalTimeZone.dates).toMatchObject({
      timeZone: 'America/Bogota',
      timeZoneStatus: 'VALID',
      preparationDate: expect.any(String),
    });
    expect(draftWithFiscalTimeZone.references.currency).toMatchObject({
      status: 'RESOLVED',
      reference: { code: 'COP' },
    });
    expect(draftWithFiscalTimeZone.eligibility).toMatchObject({
      commercial: { status: 'ELIGIBLE', blockers: [] },
      fiscal: { status: 'NO_CONFLICTS', conflicts: [] },
    });
    await expect(page.getByRole('button', { name: 'Guardar borrador incompleto' })).toBeEnabled();

    await page.getByLabel('Forma acordada al vender').selectOption('CONTADO');
    await page.getByLabel('Medio acordado al vender').selectOption('ELECTRONIC_TRANSFER');
    await page.getByRole('checkbox').check();
    const postDeclarationPromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/electronic-invoicing/invoices/${invoiceA.id}/payment-declaration` &&
        response.request().method() === 'POST',
    );
    const refreshedDraftPromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/electronic-invoicing/invoices/${invoiceA.id}/preparation-draft` &&
        response.request().method() === 'GET',
    );
    await page
      .getByRole('button', { name: /Registrar declaración|Guardar nueva revisión/ })
      .click();
    const paymentDeclarationResponse = await postDeclarationPromise;
    expect(paymentDeclarationResponse.status()).toBe(200);
    const recordedDeclaration = (await paymentDeclarationResponse.json()) as {
      paymentForm: string;
      paymentMeans: string | null;
      technicalPaymentMeansCode: null;
    };
    expect(recordedDeclaration).toMatchObject({
      paymentForm: 'CONTADO',
      paymentMeans: 'ELECTRONIC_TRANSFER',
      technicalPaymentMeansCode: null,
    });
    expect((await refreshedDraftPromise).status()).toBe(200);
    await expect(
      page.getByRole('status').filter({ hasText: 'Declaración guardada.' }),
    ).toBeVisible();
    const updatedDraft = (await page.evaluate(async (invoiceId) => {
      const response = await fetch(
        `/api/electronic-invoicing/invoices/${encodeURIComponent(invoiceId)}/preparation-draft?environment=HABILITACION`,
      );
      if (!response.ok) throw new Error('No se pudo reconsultar el borrador fiscal.');
      return response.json();
    }, invoiceA.id)) as {
      status: string;
      finalIssuanceAuthorization: string;
      payment: {
        means: {
          status: string;
          declaration: { value: string } | null;
        };
      };
      numbering: { number: null; consecutiveReserved: false };
      sideEffects: Record<string, false>;
    };
    expect(updatedDraft).toMatchObject({
      status: 'INCOMPLETE',
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      payment: {
        means: {
          status: 'UNRESOLVED',
          declaration: { value: 'ELECTRONIC_TRANSFER' },
        },
      },
      numbering: { number: null, consecutiveReserved: false },
      sideEffects: {
        databaseWrites: false,
        ledgerEntriesCreated: false,
        numberingConsumed: false,
        transmissionsCreated: false,
        providerCalls: false,
      },
    });
    expect(updatedDraft.payment.means.declaration).not.toHaveProperty('technicalCode');

    const persistDraftResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/electronic-invoicing/invoices/${invoiceA.id}/preparation-draft` &&
        response.request().method() === 'POST',
    );
    const historyBeforePersist = (await page.evaluate(async (invoiceId) => {
      const response = await fetch(
        `/api/electronic-invoicing/invoices/${encodeURIComponent(invoiceId)}/preparation-draft/history?environment=HABILITACION`,
      );
      if (!response.ok) {
        throw new Error(`La lectura inicial del historial respondió HTTP ${response.status}.`);
      }
      return response.json();
    }, invoiceA.id)) as {
      currentDraftId: string | null;
      currentRevision: number;
      revisions: unknown[];
    };
    expect(historyBeforePersist.currentDraftId).toBeNull();
    expect(historyBeforePersist.currentRevision).toBe(0);
    expect(historyBeforePersist.revisions).toHaveLength(0);

    await page.getByRole('button', { name: 'Guardar borrador incompleto' }).click();
    const persistDraftResponse = await persistDraftResponsePromise;
    expect(
      persistDraftResponse.status(),
      `persist draft returned HTTP ${persistDraftResponse.status()}`,
    ).toBe(200);
    const persistDraftReceipt = (await persistDraftResponse.json()) as {
      contractVersion: string;
      billingInvoiceId: string;
      environment: string;
      persistence: string;
      finalIssuanceAuthorization: string;
    };
    expect(persistDraftReceipt).toMatchObject({
      contractVersion: 'electronic-invoice-persisted-preparation-draft/v1',
      billingInvoiceId: invoiceA.id,
      environment: 'HABILITACION',
      persistence: 'CREATED',
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
    });
    await expect(
      page.getByRole('heading', { name: 'Historial de borradores fiscales' }),
    ).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Revisión actual: 1' })).toBeVisible();
    await expect(page.getByText(/Revisión 1 · CREATED · actual/)).toBeVisible();

    await page
      .getByLabel('Motivo para sustituir el borrador actual')
      .fill('Actualizar la preparación con el contexto fiscal vigente');
    const replacementResponsePromise = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/electronic-invoicing/invoices/${invoiceA.id}/preparation-draft/replace` &&
        response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Crear nueva revisión' }).click();
    const replacementResponse = await replacementResponsePromise;
    expect(replacementResponse.status()).toBe(200);
    const replacement = (await replacementResponse.json()) as {
      id: string;
      replacedDraftId: string;
      revision: number;
      status: string;
      finalIssuanceAuthorization: string;
      sideEffects: Record<string, false>;
    };
    expect(replacement).toMatchObject({
      revision: 2,
      status: 'BORRADOR',
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      sideEffects: {
        ledgerEntriesCreated: false,
        numberingConsumed: false,
        transmissionsCreated: false,
        providerCalls: false,
      },
    });
    expect(replacement.id).not.toBe(replacement.replacedDraftId);
    await expect(page.getByRole('status').filter({ hasText: 'Revisión actual: 2' })).toBeVisible();
    await expect(page.getByText(/Revisión 1 · CREATED · histórica/)).toBeVisible();
    await expect(page.getByText(/Revisión 2 · REPLACED · actual/)).toBeVisible();

    const crossTenantResponse = await page.evaluate(async (invoiceId) => {
      const response = await fetch(
        `/api/electronic-invoicing/invoices/${encodeURIComponent(invoiceId)}/preparation-draft?environment=HABILITACION`,
      );
      return { status: response.status, body: await response.text() };
    }, invoiceB.id);
    expect(crossTenantResponse.status).toBe(404);
    expect(crossTenantResponse.body).not.toContain(invoiceB.numero);
    expect(crossTenantResponse.body).not.toContain(`tenant ${registrationB.tenant.id}`);

    const crossTenantPaymentDeclaration = await pageB.evaluate(
      async ({ invoiceId, idempotencyKey }) => {
        const response = await fetch(
          `/api/electronic-invoicing/invoices/${encodeURIComponent(invoiceId)}/payment-declaration`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              paymentForm: 'CONTADO',
              paymentMeans: 'CASH',
              expectedRevision: 0,
              idempotencyKey,
              attestsTermsAtSale: true,
            }),
          },
        );
        return { status: response.status, body: await response.text() };
      },
      { invoiceId: invoiceA.id, idempotencyKey: randomUUID() },
    );
    expect(crossTenantPaymentDeclaration.status).toBe(404);
    expect(crossTenantPaymentDeclaration.body).not.toContain(invoiceA.id);

    const after = await readBillingAndFiscalState(page, invoiceA.id);
    expect(after).toEqual(before);
    const ledgerAfter = await accountingFixtureA.inspectInvoiceCancellation(invoiceA.id);
    expect(ledgerAfter).toEqual(ledgerBefore);
    expect(fiscalMutations).toEqual([
      `POST /api/electronic-invoicing/invoices/${invoiceA.id}/payment-declaration`,
      `POST /api/electronic-invoicing/invoices/${invoiceA.id}/preparation-draft`,
      `POST /api/electronic-invoicing/invoices/${invoiceA.id}/preparation-draft/replace`,
    ]);
  } finally {
    if (pageB) await pageB.close();
    await accountingFixtureA.disconnect();
    await accountingFixtureB?.disconnect();
  }
});
