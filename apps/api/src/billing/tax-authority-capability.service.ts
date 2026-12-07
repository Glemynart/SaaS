import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma, TaxAuthorityCapability } from '@prisma/client';

type TenantTransaction = Prisma.TransactionClient;

@Injectable()
export class TaxAuthorityCapabilityService {
  async has(
    tx: TenantTransaction,
    tenantId: string,
    userId: string,
    capability: TaxAuthorityCapability,
  ): Promise<boolean> {
    const grants = await tx.taxCapabilityGrant.findMany({
      where: {
        tenantId,
        granteeUserId: userId,
        capabilities: { some: { capability } },
      },
      select: { id: true },
      orderBy: { createdAt: 'desc' },
    });
    for (const grant of grants) {
      if (await this.isUsable(tx, tenantId, userId, grant.id, capability)) {
        return true;
      }
    }
    return false;
  }

  async require(
    tx: TenantTransaction,
    tenantId: string,
    userId: string,
    capability: TaxAuthorityCapability,
  ): Promise<string> {
    const grants = await tx.taxCapabilityGrant.findMany({
      where: {
        tenantId,
        granteeUserId: userId,
        capabilities: { some: { capability } },
      },
      select: { id: true },
      orderBy: { createdAt: 'desc' },
    });
    for (const grant of grants) {
      if (await this.isUsable(tx, tenantId, userId, grant.id, capability)) {
        return grant.id;
      }
    }
    throw new ForbiddenException(
      'No tienes una autoridad tributaria vigente para esta operación.',
    );
  }

  async isGrantUsable(
    tx: TenantTransaction,
    tenantId: string,
    userId: string,
    grantId: string,
    capability: TaxAuthorityCapability,
  ): Promise<boolean> {
    return this.isUsable(tx, tenantId, userId, grantId, capability);
  }

  private async isUsable(
    tx: TenantTransaction,
    tenantId: string,
    userId: string,
    grantId: string,
    capability: TaxAuthorityCapability,
  ): Promise<boolean> {
    const [result] = await tx.$queryRaw<{ usable: boolean }[]>`
      SELECT audit_private.tax_actor_has_capability(
        ${tenantId},
        ${userId},
        ${grantId},
        ${capability}::public."TaxAuthorityCapability"
      ) AS usable
    `;
    return result?.usable === true;
  }
}
