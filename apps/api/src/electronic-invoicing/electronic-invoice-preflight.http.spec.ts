import { type ExecutionContext, INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import type { Server } from 'http';
import request from 'supertest';
import type { CurrentUserPayload } from '../auth/decorators/current-user.decorator';
import { ActiveTenantGuard } from '../auth/guards/active-tenant.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ElectronicInvoicePreflightController } from './electronic-invoice-preflight.controller';
import { ElectronicInvoicePreflightService } from './electronic-invoice-preflight.service';

describe('ElectronicInvoicePreflightController HTTP', () => {
  let app: INestApplication;
  let server: Server;
  let role: UserRole = UserRole.ADMIN;
  const user: CurrentUserPayload = {
    userId: 'admin-a',
    tenantId: 'tenant-a',
    rol: UserRole.ADMIN,
    email: 'admin@example.test',
  };
  const preflight = { evaluateBillingInvoice: jest.fn() };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ElectronicInvoicePreflightController],
      providers: [
        { provide: ElectronicInvoicePreflightService, useValue: preflight },
        {
          provide: RolesGuard,
          useFactory: () => new RolesGuard(new Reflector()),
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          context
            .switchToHttp()
            .getRequest<{ user?: CurrentUserPayload }>().user = {
            ...user,
            rol: role,
          };
          return true;
        },
      })
      .overrideGuard(ActiveTenantGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = module.createNestApplication();
    await app.init();
    server = app.getHttpServer() as Server;
  });

  beforeEach(() => {
    role = UserRole.ADMIN;
    jest.clearAllMocks();
    preflight.evaluateBillingInvoice.mockResolvedValue({
      evaluation: 'BLOCKED',
      source: {
        invoiceId: 'invoice-a',
        commercialStatus: 'ISSUED',
        tenantScoped: true,
      },
      commercial: { status: 'ELIGIBLE', blockers: [] },
      accounting: { status: 'COHERENT', blockers: [] },
      fiscal: { status: 'NO_CONFLICTS', conflicts: [] },
      pendingFiscalConditions: ['DIAN_TAX_RULES_NOT_APPROVED'],
      pendingOperationalConditions: [
        'MATIAS_CONTRACT_AND_SANDBOX_NOT_VERIFIED',
      ],
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      consistency: 'ADVISORY_READ_ONLY_RECHECK_REQUIRED_BEFORE_ISSUANCE',
      businessSideEffects: 'NONE',
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('returns an advisory result for the requested billing invoice', async () => {
    const response = await request(server)
      .get('/electronic-invoicing/invoices/invoice-a/preflight')
      .expect(200);
    expect(response.body).toMatchObject({
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      businessSideEffects: 'NONE',
    });

    expect(preflight.evaluateBillingInvoice).toHaveBeenCalledTimes(1);
    expect(preflight.evaluateBillingInvoice).toHaveBeenCalledWith('invoice-a');
  });

  it('rejects non-admin access before invoking the service', async () => {
    role = UserRole.OPERADOR;
    await request(server)
      .get('/electronic-invoicing/invoices/invoice-a/preflight')
      .expect(403);
    expect(preflight.evaluateBillingInvoice).not.toHaveBeenCalled();
  });
});
