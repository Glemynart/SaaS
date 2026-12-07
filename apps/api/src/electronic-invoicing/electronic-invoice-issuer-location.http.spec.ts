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
import { ElectronicInvoiceIssuerLocationController } from './electronic-invoice-issuer-location.controller';
import { ElectronicInvoiceIssuerLocationService } from './electronic-invoice-issuer-location.service';

describe('ElectronicInvoiceIssuerLocationController HTTP', () => {
  let app: INestApplication;
  let server: Server;
  let role: UserRole = UserRole.ADMIN;
  const user: CurrentUserPayload = {
    userId: 'admin-a',
    tenantId: 'tenant-a',
    rol: UserRole.ADMIN,
    email: 'admin@example.test',
  };
  const issuerLocation = { get: jest.fn(), update: jest.fn() };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ElectronicInvoiceIssuerLocationController],
      providers: [
        {
          provide: ElectronicInvoiceIssuerLocationService,
          useValue: issuerLocation,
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
    issuerLocation.get.mockResolvedValue({ ubicacionFiscal: null });
    issuerLocation.update.mockResolvedValue({ changed: true });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('returns the authenticated tenant location to an admin', async () => {
    await request(server)
      .get('/electronic-invoicing/issuer-location')
      .expect(200);

    expect(issuerLocation.get).toHaveBeenCalledTimes(1);
  });

  it('rejects non-admin reads and writes before invoking the service', async () => {
    role = UserRole.OPERADOR;
    await request(server)
      .get('/electronic-invoicing/issuer-location')
      .expect(403);
    await request(server)
      .put('/electronic-invoicing/issuer-location')
      .send({
        direccion: 'Calle de prueba 123',
        municipioId: '00000000-0000-4000-8000-000000000001',
        motivo: 'Actualización desde el RUT sintético',
      })
      .expect(403);
    expect(issuerLocation.get).not.toHaveBeenCalled();
    expect(issuerLocation.update).not.toHaveBeenCalled();
  });

  it('validates and trims input while deriving actor identity from authentication', async () => {
    await request(server)
      .put('/electronic-invoicing/issuer-location')
      .send({
        direccion: '  Calle de prueba 123  ',
        municipioId: '00000000-0000-4000-8000-000000000001',
        motivo: ' Actualización desde el RUT sintético ',
      })
      .expect(200);

    expect(issuerLocation.update).toHaveBeenCalledWith('admin-a', {
      direccion: 'Calle de prueba 123',
      municipioId: '00000000-0000-4000-8000-000000000001',
      motivo: 'Actualización desde el RUT sintético',
    });
  });

  it('rejects malformed municipality IDs and client-supplied tenant identity', async () => {
    await request(server)
      .put('/electronic-invoicing/issuer-location')
      .send({
        direccion: 'Calle de prueba 123',
        municipioId: 'not-a-uuid',
        motivo: 'Actualización desde el RUT sintético',
      })
      .expect(400);

    await request(server)
      .put('/electronic-invoicing/issuer-location')
      .send({
        direccion: 'Calle de prueba 123',
        municipioId: '00000000-0000-4000-8000-000000000001',
        motivo: 'Actualización desde el RUT sintético',
        tenantId: 'tenant-b',
      })
      .expect(400);

    expect(issuerLocation.update).not.toHaveBeenCalled();
  });
});
