import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AuthController } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { ActiveTenantGuard } from '../auth/guards/active-tenant.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PasswordResetService } from '../auth/password-reset.service';
import { UserInvitationsService } from '../users/user-invitations.service';
import {
  AUTH_RATE_LIMIT_BUCKETS,
  authThrottlerOptions,
} from './auth-rate-limiting';

const PRODUCTION_ROUTES = [
  {
    name: 'login',
    path: '/auth/login',
    limit: 5,
    body: {
      tenantNit: '900000001',
      email: 'admin@example.test',
      passwordPlain: 'synthetic',
    },
    successStatus: 200,
  },
  {
    name: 'register',
    path: '/auth/register',
    limit: 3,
    body: { tenantNit: '900000001' },
    successStatus: 201,
  },
  {
    name: 'refresh',
    path: '/auth/refresh',
    limit: 10,
    body: { refreshToken: 'synthetic-refresh-token' },
    successStatus: 200,
  },
  {
    name: 'forgotPassword',
    path: '/auth/forgot-password',
    limit: 3,
    body: { tenantNit: '900000001', email: 'admin@example.test' },
    successStatus: 200,
  },
  {
    name: 'validateResetToken',
    path: '/auth/validate-reset-token',
    limit: 5,
    body: { token: 'synthetic-reset-token' },
    successStatus: 200,
  },
  {
    name: 'resetPassword',
    path: '/auth/reset-password',
    limit: 5,
    body: { token: 'synthetic-reset-token', newPassword: 'synthetic-password' },
    successStatus: 200,
  },
  {
    name: 'resetPassword',
    path: '/auth/accept-invitation',
    limit: 5,
    body: {
      token: 'synthetic-invitation-token',
      newPassword: 'synthetic-password',
    },
    successStatus: 200,
  },
] as const;

describe('Auth rate limiting over HTTP with production limits', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot(authThrottlerOptions('production'))],
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            register: jest.fn().mockResolvedValue({ registered: true }),
            login: jest
              .fn()
              .mockImplementation((payload: { tenantNit: string }) => ({
                accessToken: 'synthetic-access-token',
                refreshToken: 'synthetic-refresh-token',
                user: { id: 'synthetic-user', tenantId: payload.tenantNit },
              })),
            refresh: jest.fn().mockResolvedValue({
              accessToken: 'synthetic-access-token',
              refreshToken: 'synthetic-refresh-token',
            }),
            logout: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: PasswordResetService,
          useValue: {
            requestReset: jest.fn().mockResolvedValue({ accepted: true }),
            validateResetToken: jest.fn().mockResolvedValue({ valid: true }),
            consumeReset: jest.fn().mockResolvedValue({ accepted: true }),
          },
        },
        {
          provide: UserInvitationsService,
          useValue: { accept: jest.fn().mockResolvedValue({ accepted: true }) },
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(ActiveTenantGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = module.createNestApplication<INestApplication<App>>();
    await app.init();
  });

  afterEach(async () => {
    await app?.close();
  });

  it.each(PRODUCTION_ROUTES)(
    '$name route accepts its configured limit and rejects the next request with its own bucket',
    async ({ name, path, limit, body, successStatus }) => {
      const server = app.getHttpServer();

      for (let attempt = 0; attempt < limit; attempt += 1) {
        await request(server).post(path).send(body).expect(successStatus);
      }

      const blocked = await request(server).post(path).send(body).expect(429);
      expect(
        Number(blocked.headers[`retry-after-${name.toLowerCase()}`]),
      ).toBeGreaterThan(0);
      for (const bucket of Object.keys(AUTH_RATE_LIMIT_BUCKETS)) {
        if (bucket === name) continue;
        expect(
          blocked.headers[`retry-after-${bucket.toLowerCase()}`],
        ).toBeUndefined();
      }
    },
  );

  it('allows two tenants sharing one client IP and rejects spoofed X-Forwarded-For bypasses', async () => {
    const server = app.getHttpServer();
    const tenantNits = [
      '900000001',
      '900000002',
      '900000001',
      '900000002',
      '900000001',
    ];

    for (let index = 0; index < tenantNits.length; index += 1) {
      await request(server)
        .post('/auth/login')
        .set('X-Forwarded-For', `203.0.113.${index + 1}`)
        .send({
          tenantNit: tenantNits[index],
          email: 'admin@example.test',
          passwordPlain: 'synthetic',
        })
        .expect(200);
    }

    const blocked = await request(server)
      .post('/auth/login')
      .set('X-Forwarded-For', '198.51.100.90')
      .send({
        tenantNit: '900000002',
        email: 'admin@example.test',
        passwordPlain: 'synthetic',
      })
      .expect(429);

    expect(blocked.headers['retry-after-login']).toBeDefined();
    expect(blocked.headers['retry-after-register']).toBeUndefined();
  });

  it('does not let forgot-password calls consume login attempts', async () => {
    const server = app.getHttpServer();

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await request(server)
        .post('/auth/forgot-password')
        .send({ tenantNit: '900000001', email: 'admin@example.test' })
        .expect(200);
    }

    await request(server)
      .post('/auth/login')
      .send({
        tenantNit: '900000001',
        email: 'admin@example.test',
        passwordPlain: 'synthetic',
      })
      .expect(200);
  });
});
