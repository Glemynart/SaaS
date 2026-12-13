import {
  BadRequestException,
  type ExecutionContext,
  INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import type { Server } from 'http';
import request from 'supertest';
import { ActiveTenantGuard } from '../auth/guards/active-tenant.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { CurrentUserPayload } from '../auth/decorators/current-user.decorator';
import { TenantsService } from '../tenants/tenants.service';
import { ElectronicInvoicePreparationController } from './electronic-invoice-preparation.controller';
import { ElectronicInvoicePreparationService } from './electronic-invoice-preparation.service';

describe('ElectronicInvoicePreparationController HTTP', () => {
  let app: INestApplication;
  let server: Server;
  let authenticatedUser: CurrentUserPayload = {
    userId: 'admin-a',
    tenantId: 'tenant-a',
    rol: UserRole.ADMIN,
    email: 'admin@example.test',
  };
  const ensureActive = jest.fn();
  const tenants = { ensureActive };
  const preparation = {
    buildDraft: jest.fn((invoiceId: string, environment?: string) => {
      if (environment !== 'HABILITACION' && environment !== 'PRODUCCION') {
        return Promise.reject(
          new BadRequestException('Ambiente inválido para prueba.'),
        );
      }
      return Promise.resolve({
        contractVersion: 'electronic-invoice-preparation-draft/v3',
        context: { billingInvoiceId: invoiceId, environment },
        finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      });
    }),
    persistDraft: jest.fn((invoiceId: string, environment?: string) => {
      if (environment !== 'HABILITACION' && environment !== 'PRODUCCION') {
        return Promise.reject(
          new BadRequestException('Ambiente inválido para prueba.'),
        );
      }
      return Promise.resolve({
        contractVersion: 'electronic-invoice-persisted-preparation-draft/v1',
        id: 'draft-id',
        billingInvoiceId: invoiceId,
        environment,
        status: 'BORRADOR',
        preparationStatus: 'INCOMPLETE',
        billingSnapshotHash: 'a'.repeat(64),
        preparationHash: 'b'.repeat(64),
        finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      });
    }),
    readDraftHistory: jest.fn((invoiceId: string, environment?: string) =>
      Promise.resolve({
        contractVersion: 'electronic-invoice-preparation-draft-history/v1',
        billingInvoiceId: invoiceId,
        environment,
        currentDraftId: 'draft-id',
        currentRevision: 1,
        canReplaceCurrent: true,
        replacementBlockers: [],
        revisions: [],
      }),
    ),
    replaceDraft: jest.fn(
      (invoiceId: string, environment?: string, input?: unknown) =>
        Promise.resolve({
          contractVersion:
            'electronic-invoice-preparation-draft-replacement/v1',
          billingInvoiceId: invoiceId,
          environment,
          id: 'draft-next',
          replacedDraftId: 'draft-id',
          revision: 2,
          reason: (input as { reason?: string } | undefined)?.reason,
          persistence: 'CREATED',
          finalIssuanceAuthorization: 'NOT_AUTHORIZED',
        }),
    ),
  };
  const authenticate = {
    canActivate(context: ExecutionContext) {
      context.switchToHttp().getRequest<{ user?: CurrentUserPayload }>().user =
        authenticatedUser;
      return true;
    },
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ElectronicInvoicePreparationController],
      providers: [
        ActiveTenantGuard,
        RolesGuard,
        { provide: TenantsService, useValue: tenants },
        {
          provide: ElectronicInvoicePreparationService,
          useValue: preparation,
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(authenticate)
      .compile();

    app = module.createNestApplication();
    await app.init();
    server = app.getHttpServer() as Server;
  });

  beforeEach(() => {
    authenticatedUser = {
      userId: 'admin-a',
      tenantId: 'tenant-a',
      rol: UserRole.ADMIN,
      email: 'admin@example.test',
    };
    ensureActive
      .mockReset()
      .mockResolvedValue({ id: 'tenant-a', activo: true });
    jest.clearAllMocks();
  });

  it('serves a preparation draft only with an explicit supported environment', async () => {
    const response = await request(server)
      .get(
        '/electronic-invoicing/invoices/invoice-a/preparation-draft?environment=HABILITACION',
      )
      .expect(200);

    expect(preparation.buildDraft).toHaveBeenCalledWith(
      'invoice-a',
      'HABILITACION',
    );
    expect(response.body).toMatchObject({
      contractVersion: 'electronic-invoice-preparation-draft/v3',
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
    });
  });

  it('persists or recovers a draft only through the explicit ADMIN action', async () => {
    const response = await request(server)
      .post(
        '/electronic-invoicing/invoices/invoice-a/preparation-draft?environment=PRODUCCION',
      )
      .expect(201);

    expect(preparation.persistDraft).toHaveBeenCalledWith(
      'invoice-a',
      'PRODUCCION',
    );
    expect(response.body).toMatchObject({
      contractVersion: 'electronic-invoice-persisted-preparation-draft/v1',
      status: 'BORRADOR',
      preparationStatus: 'INCOMPLETE',
      billingSnapshotHash: 'a'.repeat(64),
      preparationHash: 'b'.repeat(64),
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
    });
  });

  it('returns tenant-scoped lifecycle history only to ADMIN', async () => {
    const response = await request(server)
      .get(
        '/electronic-invoicing/invoices/invoice-a/preparation-draft/history?environment=HABILITACION',
      )
      .expect(200);

    expect(preparation.readDraftHistory).toHaveBeenCalledWith(
      'invoice-a',
      'HABILITACION',
    );
    expect(response.body).toMatchObject({
      contractVersion: 'electronic-invoice-preparation-draft-history/v1',
      currentDraftId: 'draft-id',
      currentRevision: 1,
    });

    authenticatedUser = { ...authenticatedUser, rol: UserRole.OPERADOR };
    await request(server)
      .get(
        '/electronic-invoicing/invoices/invoice-a/preparation-draft/history?environment=HABILITACION',
      )
      .expect(403);
    expect(preparation.readDraftHistory).toHaveBeenCalledTimes(1);
  });

  it('forwards reason and compare-and-swap identity for an ADMIN replacement', async () => {
    const body = {
      expectedCurrentDraftId: 'draft-id',
      reason: 'Actualizar contexto capturado',
      idempotencyKey: '02b0ba45-ea99-42ad-a4df-8b3e25ea3702',
    };
    const response = await request(server)
      .post(
        '/electronic-invoicing/invoices/invoice-a/preparation-draft/replace?environment=PRODUCCION',
      )
      .send(body)
      .expect(201);

    expect(preparation.replaceDraft).toHaveBeenCalledWith(
      'invoice-a',
      'PRODUCCION',
      body,
    );
    expect(response.body).toMatchObject({
      replacedDraftId: 'draft-id',
      revision: 2,
      reason: body.reason,
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
    });

    authenticatedUser = { ...authenticatedUser, rol: UserRole.OPERADOR };
    await request(server)
      .post(
        '/electronic-invoicing/invoices/invoice-a/preparation-draft/replace?environment=PRODUCCION',
      )
      .send(body)
      .expect(403);
    expect(preparation.replaceDraft).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, 'UNKNOWN'])(
    'rejects unsupported environment %s',
    async (environment) => {
      const path = environment ? `?environment=${environment}` : '';

      await request(server)
        .get(
          `/electronic-invoicing/invoices/invoice-a/preparation-draft${path}`,
        )
        .expect(400);
    },
  );

  it('rejects a persist action for a non-admin user before calling the service', async () => {
    authenticatedUser = { ...authenticatedUser, rol: UserRole.OPERADOR };

    await request(server)
      .post(
        '/electronic-invoicing/invoices/invoice-a/preparation-draft?environment=PRODUCCION',
      )
      .expect(403);

    expect(preparation.persistDraft).not.toHaveBeenCalled();
  });

  it('rejects non-admin users before calling the preparation service', async () => {
    authenticatedUser = { ...authenticatedUser, rol: UserRole.OPERADOR };

    await request(server)
      .get(
        '/electronic-invoicing/invoices/invoice-a/preparation-draft?environment=HABILITACION',
      )
      .expect(403);

    expect(ensureActive).toHaveBeenCalledWith('tenant-a');
    expect(preparation.buildDraft).not.toHaveBeenCalled();
  });

  it('rejects an authenticated request without a tenant before checking tenant state', async () => {
    authenticatedUser = { ...authenticatedUser, tenantId: '' };

    await request(server)
      .get(
        '/electronic-invoicing/invoices/invoice-a/preparation-draft?environment=HABILITACION',
      )
      .expect(403);

    expect(ensureActive).not.toHaveBeenCalled();
    expect(preparation.buildDraft).not.toHaveBeenCalled();
  });

  afterAll(async () => {
    await app?.close();
  });
});
