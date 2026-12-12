import {
  type ExecutionContext,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { UserRole } from '@prisma/client';
import type { Server } from 'http';
import request from 'supertest';
import type { CurrentUserPayload } from '../auth/decorators/current-user.decorator';
import { ActiveTenantGuard } from '../auth/guards/active-tenant.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ElectronicInvoiceConfigurationController } from './electronic-invoice-configuration.controller';
import { ElectronicInvoiceTransmissionService } from './electronic-invoice-transmission.service';
import { ElectronicInvoiceConfigurationService } from './electronic-invoice-configuration.service';

describe('ElectronicInvoiceConfigurationController issuer profile HTTP', () => {
  let app: INestApplication;
  let server: Server;
  let role: UserRole = UserRole.ADMIN;
  const user: CurrentUserPayload = {
    userId: 'admin-a',
    tenantId: 'tenant-a',
    rol: UserRole.ADMIN,
    email: 'admin@example.test',
  };
  const configuration = {
    getConfiguration: jest.fn(),
    upsertIssuerProfile: jest.fn(),
    createNumberingRange: jest.fn(),
    deactivateNumberingRange: jest.fn(),
  };
  const transmissions = { listRecentTransmissions: jest.fn() };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ElectronicInvoiceConfigurationController],
      providers: [
        {
          provide: ElectronicInvoiceConfigurationService,
          useValue: configuration,
        },
        {
          provide: ElectronicInvoiceTransmissionService,
          useValue: transmissions,
        },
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
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    server = app.getHttpServer() as Server;
  });

  beforeEach(() => {
    role = UserRole.ADMIN;
    jest.clearAllMocks();
    configuration.upsertIssuerProfile.mockResolvedValue({ saved: true });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('accepts explicit declaration-to-candidate selections and trims their values', async () => {
    const response = await request(server)
      .put('/electronic-invoicing/profiles')
      .send({
        ambiente: 'PRODUCCION',
        responsabilidadesTributarias: [' O-13 '],
        responsabilidadesTributariasReferencias: [
          { declarationValue: ' O-13 ', dianCode: ' O-13 ' },
        ],
        motivo: ' Revisar candidatos del RUT ',
      });
    if (response.status !== 200) {
      throw new Error(`Unexpected response: ${JSON.stringify(response.body)}`);
    }

    expect(configuration.upsertIssuerProfile).toHaveBeenCalledWith('admin-a', {
      ambiente: 'PRODUCCION',
      responsabilidadesTributarias: ['O-13'],
      responsabilidadesTributariasReferencias: [
        { declarationValue: 'O-13', dianCode: 'O-13' },
      ],
      motivo: 'Revisar candidatos del RUT',
    });
  });

  it('rejects client-supplied catalog provenance rather than trusting it', async () => {
    await request(server)
      .put('/electronic-invoicing/profiles')
      .send({
        ambiente: 'PRODUCCION',
        responsabilidadesTributarias: ['O-13'],
        responsabilidadesTributariasReferencias: [
          {
            declarationValue: 'O-13',
            dianCode: 'O-13',
            candidate: {
              catalogId: 'DIAN_FE_TAX_RESPONSIBILITY',
              code: 'O-13',
              validFrom: '2024-05-01',
            },
          },
        ],
        motivo: 'Intentar suministrar una vigencia no acreditada',
      })
      .expect(400);

    expect(configuration.upsertIssuerProfile).not.toHaveBeenCalled();
  });

  it('rejects a non-admin before changing any profile', async () => {
    role = UserRole.OPERADOR;
    await request(server)
      .put('/electronic-invoicing/profiles')
      .send({
        ambiente: 'PRODUCCION',
        responsabilidadesTributarias: ['O-13'],
        responsabilidadesTributariasReferencias: [],
        motivo: 'Cambio desde un rol operativo',
      })
      .expect(403);

    expect(configuration.upsertIssuerProfile).not.toHaveBeenCalled();
  });
});
