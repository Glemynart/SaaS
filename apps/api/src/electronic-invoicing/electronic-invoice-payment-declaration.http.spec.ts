import {
  type ExecutionContext,
  INestApplication,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import type { Server } from 'http';
import request from 'supertest';
import type { CurrentUserPayload } from '../auth/decorators/current-user.decorator';
import { ActiveTenantGuard } from '../auth/guards/active-tenant.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantsService } from '../tenants/tenants.service';
import { ElectronicInvoicePaymentDeclarationController } from './electronic-invoice-payment-declaration.controller';
import { ElectronicInvoicePaymentDeclarationService } from './electronic-invoice-payment-declaration.service';

describe('ElectronicInvoicePaymentDeclarationController HTTP', () => {
  let app: INestApplication;
  let server: Server;
  let authenticatedUser: CurrentUserPayload = {
    userId: 'admin-a',
    tenantId: 'tenant-a',
    rol: UserRole.ADMIN,
    email: 'admin@example.test',
  };

  const ensureActive = jest.fn();
  const findBeforeIssue = jest.fn();
  const recordBeforeIssue = jest.fn();
  const record = jest.fn();
  const service = { findBeforeIssue, recordBeforeIssue, record };
  const authenticate = {
    canActivate(context: ExecutionContext) {
      context.switchToHttp().getRequest<{ user?: CurrentUserPayload }>().user =
        authenticatedUser;
      return true;
    },
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ElectronicInvoicePaymentDeclarationController],
      providers: [
        ActiveTenantGuard,
        RolesGuard,
        { provide: TenantsService, useValue: { ensureActive } },
        {
          provide: ElectronicInvoicePaymentDeclarationService,
          useValue: service,
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(authenticate)
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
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
    findBeforeIssue.mockReset().mockResolvedValue(null);
    recordBeforeIssue.mockReset();
    record.mockReset();
  });

  it('returns an empty pre-issue capture for an authorized tenant administrator', async () => {
    const response = await request(server)
      .get(
        '/electronic-invoicing/invoices/invoice-a/payment-declaration/pre-issue',
      )
      .expect(200);

    expect(response.body).toEqual({ declaration: null });
    expect(ensureActive).toHaveBeenCalledWith('tenant-a');
    expect(findBeforeIssue).toHaveBeenCalledWith('invoice-a');
  });

  it('rejects non-admin users before querying the declaration', async () => {
    authenticatedUser = { ...authenticatedUser, rol: UserRole.OPERADOR };

    await request(server)
      .get(
        '/electronic-invoicing/invoices/invoice-a/payment-declaration/pre-issue',
      )
      .expect(403);

    expect(ensureActive).toHaveBeenCalledWith('tenant-a');
    expect(findBeforeIssue).not.toHaveBeenCalled();
  });

  it('preserves the tenant-scoped not-found response', async () => {
    findBeforeIssue.mockRejectedValue(
      new NotFoundException('Factura origen no encontrada.'),
    );

    await request(server)
      .get(
        '/electronic-invoicing/invoices/invoice-other/payment-declaration/pre-issue',
      )
      .expect(404);

    expect(findBeforeIssue).toHaveBeenCalledWith('invoice-other');
  });

  it('records a pre-issue attestation for an authenticated administrator', async () => {
    const declaration = {
      id: 'declaration-a',
      revision: 1,
      actorType: 'HUMAN',
    };
    recordBeforeIssue.mockResolvedValue(declaration);
    const payload = {
      paymentForm: 'CONTADO',
      paymentMeans: 'CASH',
      expectedRevision: 0,
      idempotencyKey: '70f0a77f-2237-4a11-8a9c-0c8eac539903',
      attestsTermsAtSale: true,
    };

    const response = await request(server)
      .post(
        '/electronic-invoicing/invoices/invoice-a/payment-declaration/pre-issue',
      )
      .send(payload)
      .expect(201);

    expect(response.body).toEqual(declaration);
    expect(ensureActive).toHaveBeenCalledWith('tenant-a');
    expect(recordBeforeIssue).toHaveBeenCalledWith(
      'admin-a',
      'invoice-a',
      payload,
    );
  });

  it('rejects a non-admin pre-issue attestation before recording it', async () => {
    authenticatedUser = { ...authenticatedUser, rol: UserRole.OPERADOR };

    await request(server)
      .post(
        '/electronic-invoicing/invoices/invoice-a/payment-declaration/pre-issue',
      )
      .send({ paymentForm: 'CONTADO' })
      .expect(403);

    expect(recordBeforeIssue).not.toHaveBeenCalled();
  });

  it('rejects invalid declarations before reaching the service', async () => {
    await request(server)
      .post(
        '/electronic-invoicing/invoices/invoice-a/payment-declaration/pre-issue',
      )
      .send({
        paymentForm: 'INVENTED',
        paymentMeans: 'CASH',
        expectedRevision: 0,
        idempotencyKey: '70f0a77f-2237-4a11-8a9c-0c8eac539903',
        attestsTermsAtSale: true,
      })
      .expect(400);

    expect(recordBeforeIssue).not.toHaveBeenCalled();
  });

  it('records the post-issue administrative declaration only through its route', async () => {
    const declaration = {
      id: 'declaration-b',
      revision: 1,
      actorType: 'HUMAN',
    };
    record.mockResolvedValue(declaration);
    const payload = {
      paymentForm: 'CREDITO',
      paymentDueDate: '2026-12-20',
      expectedRevision: 0,
      idempotencyKey: 'c42951de-1975-4265-9f57-b264bd1b149e',
      attestsTermsAtSale: true,
    };

    const response = await request(server)
      .post('/electronic-invoicing/invoices/invoice-a/payment-declaration')
      .send(payload)
      .expect(201);

    expect(response.body).toEqual(declaration);
    expect(record).toHaveBeenCalledWith('admin-a', 'invoice-a', payload);
  });

  afterAll(async () => {
    await app?.close();
  });
});
