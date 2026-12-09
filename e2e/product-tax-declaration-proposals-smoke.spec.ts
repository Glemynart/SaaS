import { randomInt, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  assertDisposableE2eFixtureDatabaseUrl,
  resolveDisposableE2eDatabaseUrl,
} from '../apps/api/src/config/disposable-e2e-database';
import { installE2eTenantContext } from './helpers/e2e-prisma-client';

const apiRequire = createRequire(resolve(process.cwd(), 'apps/api/package.json'));
const { PrismaClient } = apiRequire('@prisma/client') as {
  PrismaClient: new (options: { datasourceUrl: string }) => {
    invoice: { count(args: { where: { tenantId: string } }): Promise<number> };
    comprobanteContable: { count(args: { where: { tenantId: string } }): Promise<number> };
    movimientoContable: { count(args: { where: { tenantId: string } }): Promise<number> };
    rangoNumeracionElectronica: { count(args: { where: { tenantId: string } }): Promise<number> };
    facturaElectronica: { count(args: { where: { tenantId: string } }): Promise<number> };
    $transaction<T>(callback: (transaction: any) => Promise<T>): Promise<T>;
    user: {
      create(args: {
        data: {
          id: string;
          tenantId: string;
          email: string;
          passwordHash: string;
          nombre: string;
          apellido: string;
          rol: 'OPERADOR';
        };
        select: { id: true };
      }): Promise<unknown>;
      update(args: {
        where: { id: string };
        data: { rol: 'OPERADOR' };
        select: { id: true };
      }): Promise<unknown>;
    };
    taxAuthorityEvidence: {
      create(args: {
        data: {
          tenantId: string;
          kind: 'AUTHORITY_DESIGNATION';
          objectKey: string;
          sha256: string;
          sourceLabel: string;
          sourceReference: string;
          recordedByUserId: string;
        };
        select: { id: true };
      }): Promise<{ id: string }>;
    };
    taxAuthorityDesignation: {
      create(args: {
        data: {
          tenantId: string;
          subjectUserId: string;
          verifiedByUserId: string;
          evidenceId: string;
          scope: { capabilities: string[] };
          validFrom: Date;
          validUntil: Date;
        };
        select: { id: true };
      }): Promise<{ id: string }>;
    };
    taxCapabilityGrant: {
      create(args: {
        data: {
          tenantId: string;
          granteeUserId: string;
          createdByUserId: string;
          sourceDesignationId: string;
          parentGrantId: null;
          authorityEvidenceId: null;
          reason: string;
          idempotencyKey: string;
          validFrom: Date;
          validUntil: Date;
        };
        select: { id: true };
      }): Promise<{ id: string }>;
    };
    taxCapabilityGrantCapability: {
      createMany(args: {
        data: Array<{
          tenantId: string;
          grantId: string;
          capability:
            | 'CONSULT_PROPOSALS'
            | 'CREATE_PROPOSALS'
            | 'REVIEW_PROPOSALS'
            | 'APPROVE_PROPOSALS'
            | 'REJECT_PROPOSALS';
        }>;
      }): Promise<{ count: number }>;
    };
    $disconnect(): Promise<void>;
  };
};

const databaseUrl = resolveDisposableE2eDatabaseUrl();
const fixtureDatabaseUrl = (() => {
  const value = process.env.H2_FIXTURE_DATABASE_URL;
  assertDisposableE2eFixtureDatabaseUrl(value, process.env.APP_ENVIRONMENT);
  return value;
})();

async function readTenantFinancialState(tenantId: string, actorId: string): Promise<number[]> {
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  try {
    return await prisma.$transaction(async (transaction) => {
      await installE2eTenantContext(transaction, tenantId, actorId);
      return Promise.all([
        transaction.invoice.count({ where: { tenantId } }),
        transaction.comprobanteContable.count({ where: { tenantId } }),
        transaction.movimientoContable.count({ where: { tenantId } }),
        transaction.rangoNumeracionElectronica.count({ where: { tenantId } }),
        transaction.facturaElectronica.count({ where: { tenantId } }),
      ]);
    });
  } finally {
    await prisma.$disconnect();
  }
}

async function seedSyntheticTaxAuthority(
  tenantId: string,
  subjectUserId: string,
  suffix: string,
): Promise<void> {
  const prisma = new PrismaClient({ datasourceUrl: fixtureDatabaseUrl });
  const verifierUserId = `tax-authority-verifier-${suffix}`;
  const validFrom = new Date('2020-01-01T00:00:00.000Z');
  const validUntil = new Date('2099-12-31T00:00:00.000Z');

  try {
    await prisma.user.create({
      data: {
        id: verifierUserId,
        tenantId,
        email: `tax-authority-verifier-${suffix}@example.test`,
        passwordHash: 'e2e-synthetic-user-cannot-authenticate',
        nombre: 'Synthetic E2E',
        apellido: 'Authority Verifier',
        rol: 'OPERADOR',
      },
      select: { id: true },
    });
    const evidence = await prisma.taxAuthorityEvidence.create({
      data: {
        tenantId,
        kind: 'AUTHORITY_DESIGNATION',
        objectKey: `tenants/${tenantId}/tax-authority/synthetic/e2e-${suffix}.pdf`,
        sha256: 'c'.repeat(64),
        sourceLabel: 'Synthetic E2E fixture; not real fiscal evidence',
        sourceReference: `fixture:tax-authority:${suffix}`,
        recordedByUserId: verifierUserId,
      },
      select: { id: true },
    });
    const designation = await prisma.taxAuthorityDesignation.create({
      data: {
        tenantId,
        subjectUserId,
        verifiedByUserId: verifierUserId,
        evidenceId: evidence.id,
        scope: {
          capabilities: [
            'CONSULT_PROPOSALS',
            'CREATE_PROPOSALS',
            'REVIEW_PROPOSALS',
            'APPROVE_PROPOSALS',
            'REJECT_PROPOSALS',
          ],
        },
        validFrom,
        validUntil,
      },
      select: { id: true },
    });
    const grant = await prisma.taxCapabilityGrant.create({
      data: {
        tenantId,
        granteeUserId: subjectUserId,
        createdByUserId: verifierUserId,
        sourceDesignationId: designation.id,
        parentGrantId: null,
        authorityEvidenceId: null,
        reason: 'Synthetic E2E-only capability fixture',
        idempotencyKey: randomUUID(),
        validFrom,
        validUntil,
      },
      select: { id: true },
    });
    const capabilities = [
      'CONSULT_PROPOSALS',
      'CREATE_PROPOSALS',
      'REVIEW_PROPOSALS',
      'APPROVE_PROPOSALS',
      'REJECT_PROPOSALS',
    ] as const;
    await prisma.taxCapabilityGrantCapability.createMany({
      data: capabilities.map((capability) => ({
        tenantId,
        grantId: grant.id,
        capability,
      })),
    });
  } finally {
    await prisma.$disconnect();
  }
}

async function registerAndSignIn(page: Page, suffix: string) {
  const nit = `8${suffix}`;
  const email = `tax-proposal-${suffix}@example.test`;
  const password = 'E2e-password-123!';

  await page.goto('/registro');
  await page.getByLabel('NIT', { exact: true }).fill(nit);
  await page.getByLabel('Dígito').fill('1');
  await page.getByLabel('Nombre comercial').fill('Propuestas tributarias E2E');
  await page.getByLabel('Razón social').fill('Propuestas tributarias E2E S.A.S.');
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

test('administra propuestas tributarias pendientes sin efectos financieros ni fiscales', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const suffix = randomInt(10_000_000, 100_000_000).toString();
  const productName = `Producto propuesta ${suffix}`;
  const externalRequests: string[] = [];
  const fiscalPostRequests: string[] = [];
  const observeRequest = (request: { url(): string; method(): string }) => {
    const url = new URL(request.url());
    if (/matias-api\.com|dian\.gov\.co$/i.test(url.hostname)) {
      externalRequests.push(url.origin);
    }
    if (request.method() === 'POST' && url.pathname.startsWith('/api/electronic-invoicing/')) {
      fiscalPostRequests.push(url.pathname);
    }
  };
  page.on('request', observeRequest);

  const { tenant, user } = await registerAndSignIn(page, suffix);
  await seedSyntheticTaxAuthority(tenant.id, user.id, suffix);
  const financialStateBefore = await readTenantFinancialState(tenant.id, user.id);

  await page.goto('/facturacion/productos');
  await expect(page.getByRole('heading', { name: 'Productos y servicios' })).toBeVisible();
  await page.getByRole('button', { name: 'Nuevo', exact: true }).click();
  await page.getByText('Nombre', { exact: true }).locator('..').locator('input').fill(productName);
  await page.getByText('Precio', { exact: true }).locator('..').locator('input').fill('100');
  await page
    .getByText('IVA configurado', { exact: true })
    .locator('..')
    .locator('select')
    .selectOption('19');

  const createProductResponsePromise = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/billing/products' &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Crear', exact: true }).click();
  const createProductResponse = await createProductResponsePromise;
  expect(createProductResponse.status()).toBe(200);
  const product = (await createProductResponse.json()) as { id: string };
  await expect(page.getByText(productName, { exact: true })).toBeVisible();

  const panel = page.getByRole('region', {
    name: 'Declaraciones tributarias propuestas',
  });
  await expect(panel).toBeVisible();
  const initialHistoryResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/billing/products/${product.id}/tax-declarations` &&
      response.request().method() === 'GET',
  );
  await panel.getByRole('button', { name: 'Consultar y declarar' }).click();
  const initialHistoryResponseResult = await initialHistoryResponse;
  expect(initialHistoryResponseResult.status()).toBe(200);
  expect(await initialHistoryResponseResult.json()).toEqual([]);
  await expect(panel.getByText('No hay propuestas registradas para este producto.')).toBeVisible();

  const firstComponent = panel.getByRole('group', { name: 'Componente 1' });
  await firstComponent.getByLabel('Tipo de referencia').selectOption('TAX_REFERENCE');
  await firstComponent.getByLabel('Sistema de referencia').selectOption('OTHER');
  await firstComponent.getByLabel('Código de referencia').fill('SYNTHETIC-ZERO-RATE');
  await firstComponent
    .getByLabel('Etiqueta de referencia')
    .fill('Referencia sintética pendiente de revisión');
  await firstComponent.getByLabel('Fuente declarada').fill('Fixture sintético de prueba');
  await firstComponent.getByLabel('Tarifa declarada (opcional)').fill('0');
  await panel.getByRole('button', { name: 'Añadir componente' }).click();

  const secondComponent = panel.getByRole('group', { name: 'Componente 2' });
  await secondComponent.getByLabel('Tipo de referencia').selectOption('CLASSIFICATION_REFERENCE');
  await secondComponent.getByLabel('Sistema de referencia').selectOption('OTHER');
  await secondComponent.getByLabel('Código de referencia').fill('SYNTHETIC-CLASS');
  await secondComponent
    .getByLabel('Etiqueta de referencia')
    .fill('Clasificación sintética pendiente de revisión');
  await secondComponent.getByLabel('Fuente declarada').fill('Fixture sintético de prueba');
  await secondComponent.getByLabel('Tarifa declarada (opcional)').fill('19.1250');

  const firstProposalResponsePromise = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/billing/products/${product.id}/tax-declarations` &&
      response.request().method() === 'POST',
  );
  await panel.getByRole('button', { name: 'Registrar propuesta pendiente' }).click();
  const firstProposalResponse = await firstProposalResponsePromise;
  expect(firstProposalResponse.status()).toBe(200);
  const firstProposal = (await firstProposalResponse.json()) as {
    id: string;
    version: number;
    status: string;
    contentHash: string;
    components: Array<{ referenceCode: string; declaredRate: string | null }>;
  };
  expect(firstProposal).toMatchObject({ version: 1, status: 'PENDING_REVIEW' });
  expect(firstProposal.contentHash).toMatch(/^[a-f0-9]{64}$/);
  expect(firstProposal.components).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ referenceCode: 'SYNTHETIC-ZERO-RATE', declaredRate: '0.0000' }),
      expect.objectContaining({ referenceCode: 'SYNTHETIC-CLASS', declaredRate: '19.1250' }),
    ]),
  );
  await expect(
    panel.getByText('Propuesta versión 1 registrada como pendiente de revisión.'),
  ).toBeVisible();
  await expect(panel.getByText(/Versión 1 · Pendiente de revisión/)).toBeVisible();

  const secondComponentDraft = panel.getByRole('group', { name: 'Componente 1' });
  await secondComponentDraft.getByLabel('Tipo de referencia').selectOption('OTHER_REFERENCE');
  await secondComponentDraft.getByLabel('Sistema de referencia').selectOption('OTHER');
  await secondComponentDraft.getByLabel('Código de referencia').fill('SYNTHETIC-V2');
  await secondComponentDraft.getByLabel('Etiqueta de referencia').fill('Segunda versión sintética');
  await secondComponentDraft.getByLabel('Fuente declarada').fill('Fixture sintético de prueba');

  const secondProposalResponsePromise = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/billing/products/${product.id}/tax-declarations` &&
      response.request().method() === 'POST',
  );
  await panel.getByRole('button', { name: 'Registrar propuesta pendiente' }).click();
  const secondProposalResponse = await secondProposalResponsePromise;
  expect(secondProposalResponse.status()).toBe(200);
  const secondProposal = (await secondProposalResponse.json()) as {
    id: string;
    version: number;
    status: string;
  };
  expect(secondProposal).toMatchObject({ version: 2, status: 'PENDING_REVIEW' });
  expect(secondProposal.id).not.toBe(firstProposal.id);
  await expect(panel.getByText(/Versión 2 · Pendiente de revisión/)).toBeVisible();
  await expect(panel.getByText(/Versión 1 · Pendiente de revisión/)).toBeVisible();
  await expect(panel.getByText(/tarifa declarada 0\.0000%/)).toBeVisible();
  for (const version of [1, 2]) {
    const reviewEntry = panel
      .getByRole('listitem')
      .filter({ hasText: `Versión ${version} · Pendiente de revisión` });
    await expect(reviewEntry.getByLabel('Decisión')).toBeAttached();
    await expect(reviewEntry.getByRole('option', { name: 'Rechazar' })).toBeAttached();
    await expect(reviewEntry.getByRole('option', { name: 'Aprobar internamente' })).toHaveCount(0);
  }

  const invalidProposalResponse = await page.evaluate(async (productId) => {
    const response = await fetch(
      `/api/billing/products/${encodeURIComponent(productId)}/tax-declarations`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idempotencyKey: 'invalid-key', components: [] }),
      },
    );
    return response.status;
  }, product.id);
  expect(invalidProposalResponse).toBe(400);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Productos y servicios' })).toBeVisible();
  const refreshedPanel = page.getByRole('region', {
    name: 'Declaraciones tributarias propuestas',
  });
  await refreshedPanel.getByRole('button', { name: 'Consultar y declarar' }).click();
  await expect(refreshedPanel.getByText(/Versión 2 · Pendiente de revisión/)).toBeVisible();
  await expect(refreshedPanel.getByText(/Versión 1 · Pendiente de revisión/)).toBeVisible();
  await expect(refreshedPanel.getByText(/tarifa declarada 0\.0000%/)).toBeVisible();

  const productResponse = await page.evaluate(async (productId) => {
    const response = await fetch('/api/billing/products?includeInactive=true');
    const rows = (await response.json()) as Array<{
      id: string;
      impuesto: number | string;
    }>;
    return { status: response.status, product: rows.find((row) => row.id === productId) };
  }, product.id);
  expect(productResponse.status).toBe(200);
  expect(Number(productResponse.product?.impuesto)).toBe(19);

  const financialStateAfter = await readTenantFinancialState(tenant.id, user.id);
  expect(financialStateAfter).toEqual(financialStateBefore);

  const foreignContext = await browser.newContext();
  try {
    const foreignPage = await foreignContext.newPage();
    foreignPage.on('request', observeRequest);
    const foreignSuffix = randomInt(10_000_000, 100_000_000).toString();
    const { user: foreignUser } = await registerAndSignIn(foreignPage, foreignSuffix);
    const foreignResponse = await foreignPage.evaluate(async (productId) => {
      const response = await fetch(
        `/api/billing/products/${encodeURIComponent(productId)}/tax-declarations`,
      );
      return { status: response.status };
    }, product.id);
    expect(foreignResponse.status).toBe(403);

    const fixturePrisma = new PrismaClient({ datasourceUrl: fixtureDatabaseUrl });
    try {
      const changedUsers = await fixturePrisma.$executeRaw`
        UPDATE public.users
        SET rol = 'OPERADOR'::public."UserRole"
        WHERE id = ${foreignUser.id}::uuid
      `;
      expect(changedUsers).toBe(1);
    } finally {
      await fixturePrisma.$disconnect();
    }

    await foreignContext.clearCookies();
    await foreignPage.goto('/login');
    await foreignPage.getByLabel('NIT de la empresa').fill(`8${foreignSuffix}`);
    await foreignPage.getByLabel('Correo').fill(`tax-proposal-${foreignSuffix}@example.test`);
    await foreignPage.getByRole('textbox', { name: 'Contraseña' }).fill('E2e-password-123!');
    await foreignPage.getByRole('button', { name: 'Entrar' }).click();
    await expect(foreignPage).toHaveURL(/\/dashboard$/);
    await foreignPage.goto('/facturacion/productos');
    await expect(
      foreignPage.getByRole('region', { name: 'Declaraciones tributarias propuestas' }),
    ).toHaveCount(0);

    const operatorGetStatus = await foreignPage.evaluate(async (productId) => {
      const response = await fetch(
        `/api/billing/products/${encodeURIComponent(productId)}/tax-declarations`,
      );
      return response.status;
    }, product.id);
    expect(operatorGetStatus).toBe(403);

    const operatorPostStatus = await foreignPage.evaluate(async (productId) => {
      const response = await fetch(
        `/api/billing/products/${encodeURIComponent(productId)}/tax-declarations`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idempotencyKey: 'b8c1a299-52bf-4460-a836-c208bc134aa1',
            // Keep the request DTO valid so the assertion exercises the
            // tenant-scoped authority check instead of failing validation.
            components: [
              {
                componentKind: 'TAX_REFERENCE',
                referenceSystem: 'OTHER',
                referenceCode: 'SYNTHETIC-UNAUTHORIZED',
                referenceLabelSnapshot: 'Synthetic unauthorized proposal',
                sourceLabel: 'E2E synthetic fixture',
              },
            ],
          }),
        },
      );
      return response.status;
    }, product.id);
    expect(operatorPostStatus).toBe(403);
  } finally {
    await foreignContext.close();
  }

  expect(externalRequests).toEqual([]);
  expect(fiscalPostRequests).toEqual([]);
});
