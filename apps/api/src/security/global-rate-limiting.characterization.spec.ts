import {
  Controller,
  type DynamicModule,
  Get,
  INestApplication,
  Ip,
} from '@nestjs/common';
import {
  HTTP_CODE_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import {
  getOptionsToken,
  ThrottlerModule,
  type ThrottlerModuleOptions,
} from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../app.module';
import { AuthController } from '../auth/auth.controller';
import {
  AUTH_RATE_LIMIT_BUCKETS,
  authThrottlerOptions,
  type AuthRateLimitBucket,
} from './auth-rate-limiting';

const THROTTLER_SKIP = 'THROTTLER:SKIP';

type AuthThrottleMethod =
  | 'register'
  | 'login'
  | 'refresh'
  | 'forgotPassword'
  | 'resetPassword'
  | 'validateResetToken'
  | 'acceptInvitation';

const AUTH_ROUTE_BUCKETS: Record<AuthThrottleMethod, AuthRateLimitBucket> = {
  register: 'register',
  login: 'login',
  refresh: 'refresh',
  forgotPassword: 'forgotPassword',
  resetPassword: 'resetPassword',
  validateResetToken: 'validateResetToken',
  acceptInvitation: 'resetPassword',
};

function getAuthHandler(methodName: AuthThrottleMethod): object {
  const handler = Object.getOwnPropertyDescriptor(
    AuthController.prototype,
    methodName,
  )?.value as unknown;
  if (typeof handler !== 'function') {
    throw new Error(`Auth handler not found: ${methodName}`);
  }
  return handler;
}

@Controller('client-ip-characterization')
class ClientIpCharacterizationController {
  @Get()
  identify(@Ip() ip: string) {
    return { ip };
  }
}

describe('Global Rate Limiting operational characterization', () => {
  let ipApplication: INestApplication<App>;

  beforeAll(async () => {
    const ipModule = await Test.createTestingModule({
      controllers: [ClientIpCharacterizationController],
    }).compile();
    ipApplication = ipModule.createNestApplication<INestApplication<App>>();
    await ipApplication.init();
  });

  afterAll(async () => {
    await ipApplication.close();
  });

  it('keeps production and test Auth policies centralized in AppModule', () => {
    const imports = (Reflect.getMetadata('imports', AppModule) ??
      []) as unknown[];
    const throttlerModule = imports.find(
      (module): module is DynamicModule =>
        typeof module === 'object' &&
        module !== null &&
        'module' in module &&
        module.module === ThrottlerModule,
    );
    const optionsProvider = throttlerModule?.providers?.find(
      (provider) =>
        typeof provider === 'object' &&
        provider !== null &&
        'provide' in provider &&
        provider.provide === getOptionsToken() &&
        'useValue' in provider,
    ) as { useValue?: ThrottlerModuleOptions } | undefined;
    const options = optionsProvider?.useValue;

    expect(options).toEqual(authThrottlerOptions());
    expect(authThrottlerOptions('production')).toEqual([
      { name: 'login', ttl: 60_000, limit: 5 },
      { name: 'register', ttl: 60_000, limit: 3 },
      { name: 'refresh', ttl: 60_000, limit: 10 },
      { name: 'forgotPassword', ttl: 3_600_000, limit: 3 },
      { name: 'resetPassword', ttl: 900_000, limit: 5 },
      { name: 'validateResetToken', ttl: 900_000, limit: 5 },
    ]);
    expect(authThrottlerOptions('test').map(({ limit }) => limit)).toEqual(
      Array(6).fill(50),
    );
    expect(Array.isArray(options)).toBe(true);
    expect(
      (options as Array<{ name?: string }>).some(
        ({ name }) => name === undefined || name === 'default',
      ),
    ).toBe(false);
  });

  it('registers reset-token validation as a POST that returns HTTP 200', () => {
    const handler = getAuthHandler('validateResetToken');

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(
      'validate-reset-token',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(1);
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, handler)).toBe(200);
  });

  it.each(
    Object.entries(AUTH_ROUTE_BUCKETS) as Array<
      [AuthThrottleMethod, AuthRateLimitBucket]
    >,
  )(
    'applies only the %s operation bucket to its route',
    (methodName, activeBucket) => {
      const handler = getAuthHandler(methodName);

      for (const bucket of Object.keys(AUTH_RATE_LIMIT_BUCKETS)) {
        expect(Reflect.getMetadata(`${THROTTLER_SKIP}${bucket}`, handler)).toBe(
          bucket !== activeBucket,
        );
      }
    },
  );

  it('confirms that no global guard is registered in AppModule', () => {
    const providers = (Reflect.getMetadata('providers', AppModule) ??
      []) as Array<unknown>;

    expect(
      providers.some(
        (provider) =>
          typeof provider === 'object' &&
          provider !== null &&
          'provide' in provider &&
          provider.provide === APP_GUARD,
      ),
    ).toBe(false);
  });

  it('confirms that the current Express default ignores forwarded IP headers', async () => {
    const express = ipApplication.getHttpAdapter().getInstance() as {
      get(setting: string): unknown;
    };
    expect(express.get('trust proxy')).toBe(false);

    const direct = await request(ipApplication.getHttpServer())
      .get('/client-ip-characterization')
      .expect(200);
    const forwarded = await request(ipApplication.getHttpServer())
      .get('/client-ip-characterization')
      .set('X-Forwarded-For', '203.0.113.10')
      .expect(200);

    const directIp = (direct.body as { ip: string }).ip;
    const forwardedIp = (forwarded.body as { ip: string }).ip;
    expect(forwardedIp).toBe(directIp);
    expect(forwardedIp).not.toBe('203.0.113.10');
  });
});
