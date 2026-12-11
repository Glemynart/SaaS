import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import type { CurrentUserPayload } from '../auth/decorators/current-user.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ElectronicInvoiceConfigurationController } from './electronic-invoice-configuration.controller';

describe('electronic invoice issuer profile authorization', () => {
  const guard = new RolesGuard(new Reflector());
  const controller = ElectronicInvoiceConfigurationController;
  const handler = Object.getOwnPropertyDescriptor(
    controller.prototype,
    'upsertIssuerProfile',
  )?.value as (...args: never[]) => unknown;

  it('rejects a non-ADMIN role from changing fiscal profile configuration', () => {
    expect(() =>
      guard.canActivate(
        contextFor({
          userId: 'operator-1',
          tenantId: 'tenant-a',
          rol: UserRole.OPERADOR,
          email: 'operator@example.test',
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('allows the ADMIN role declared by the profile endpoint', () => {
    expect(
      guard.canActivate(
        contextFor({
          userId: 'admin-1',
          tenantId: 'tenant-a',
          rol: UserRole.ADMIN,
          email: 'admin@example.test',
        }),
      ),
    ).toBe(true);
  });

  function contextFor(user: CurrentUserPayload): ExecutionContext {
    return {
      getClass: () => controller,
      getHandler: () => handler,
      switchToHttp: () => ({
        getRequest: () => ({ user }),
        getResponse: () => undefined,
        getNext: () => undefined,
      }),
    } as unknown as ExecutionContext;
  }
});
