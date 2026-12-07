import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, TaxAuthorityCapability } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { CreateTaxCapabilityDelegationDto } from './dto/create-tax-capability-delegation.dto';
import { TaxAuthorityReasonDto } from './dto/tax-authority-reason.dto';
import { TaxAuthorityCapabilityService } from './tax-authority-capability.service';

const nonDelegableCapabilities = new Set<TaxAuthorityCapability>([
  TaxAuthorityCapability.MANAGE_DELEGATIONS,
  TaxAuthorityCapability.SELF_REVIEW_EXCEPTION,
]);

function asDay(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

async function lockIdempotencyKey(
  tx: Prisma.TransactionClient,
  tenantId: string,
  operation: 'DELEGATE' | 'REVOKE',
  idempotencyKey: string,
): Promise<void> {
  await tx.$queryRaw<{ acquired: boolean }[]>`
    WITH acquired AS MATERIALIZED (
      SELECT pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtext(${tenantId}),
        pg_catalog.hashtext(${`${operation}:${idempotencyKey}`})
      )
    )
    SELECT TRUE AS acquired FROM acquired
  `;
}

@Injectable()
export class TaxAuthorityDelegationService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly capabilities: TaxAuthorityCapabilityService,
    private readonly audit: AuditService,
  ) {}

  async myCapabilities() {
    return this.tenantPrisma.execute(async (tx, context) => {
      const entries: { capability: TaxAuthorityCapability; active: boolean }[] =
        [];
      for (const capability of Object.values(TaxAuthorityCapability)) {
        entries.push({
          capability,
          active: await this.capabilities.has(
            tx,
            context.tenantId,
            context.userId,
            capability,
          ),
        });
      }
      return entries;
    });
  }

  async listApplicabilityEvidence() {
    return this.tenantPrisma.execute(async (tx, context) => {
      const mayReview = await this.capabilities.has(
        tx,
        context.tenantId,
        context.userId,
        TaxAuthorityCapability.REVIEW_PROPOSALS,
      );
      const mayApply = await this.capabilities.has(
        tx,
        context.tenantId,
        context.userId,
        TaxAuthorityCapability.APPLY_TREATMENT,
      );
      if (!mayReview && !mayApply) {
        throw new ForbiddenException(
          'No tienes permiso para consultar evidencias tributarias.',
        );
      }
      return tx.taxAuthorityEvidence.findMany({
        where: { tenantId: context.tenantId, kind: 'TAX_APPLICABILITY' },
        select: {
          id: true,
          sha256: true,
          sourceLabel: true,
          sourceReference: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      });
    });
  }

  async delegate(userId: string, dto: CreateTaxCapabilityDelegationDto) {
    const capabilities = [...new Set(dto.capabilities)].sort();
    if (
      capabilities.length !== dto.capabilities.length ||
      capabilities.some((capability) =>
        nonDelegableCapabilities.has(capability),
      )
    ) {
      throw new ConflictException(
        'La delegación contiene capacidades duplicadas o que no se pueden delegar.',
      );
    }
    const validFrom = new Date(`${dto.validFrom}T00:00:00.000Z`);
    const validUntil = dto.validUntil
      ? new Date(`${dto.validUntil}T00:00:00.000Z`)
      : null;
    if (validUntil && validFrom > validUntil) {
      throw new ConflictException('La vigencia de la delegación no es válida.');
    }

    return this.tenantPrisma.execute(async (tx, context) => {
      if (context.userId !== userId) {
        throw new ForbiddenException(
          'El actor no coincide con la identidad autenticada.',
        );
      }
      const source = await tx.taxCapabilityGrant.findFirst({
        where: {
          id: dto.sourceGrantId,
          tenantId: context.tenantId,
          granteeUserId: userId,
        },
        select: { id: true, validFrom: true, validUntil: true },
      });
      if (!source)
        throw new NotFoundException('La autoridad de origen no existe.');
      const mayDelegate = await this.capabilities.isGrantUsable(
        tx,
        context.tenantId,
        userId,
        source.id,
        TaxAuthorityCapability.MANAGE_DELEGATIONS,
      );
      if (!mayDelegate) {
        throw new ForbiddenException(
          'No tienes autoridad vigente para delegar capacidades.',
        );
      }
      for (const capability of capabilities) {
        if (
          !(await this.capabilities.isGrantUsable(
            tx,
            context.tenantId,
            userId,
            source.id,
            capability,
          ))
        ) {
          throw new ForbiddenException(
            'No puedes delegar una capacidad que no posees.',
          );
        }
      }
      if (
        asDay(validFrom) < asDay(source.validFrom) ||
        (source.validUntil &&
          (!validUntil || asDay(validUntil) > asDay(source.validUntil)))
      ) {
        throw new ConflictException(
          'La vigencia delegada excede la autoridad de origen.',
        );
      }
      const grantee = await tx.user.findFirst({
        where: {
          id: dto.granteeUserId,
          tenantId: context.tenantId,
          activo: true,
        },
        select: { id: true },
      });
      if (!grantee)
        throw new NotFoundException(
          'La persona delegada no está activa en esta empresa.',
        );
      if (dto.granteeUserId === userId) {
        throw new ConflictException(
          'No puedes delegar autoridad tributaria a tu propia identidad.',
        );
      }

      await lockIdempotencyKey(
        tx,
        context.tenantId,
        'DELEGATE',
        dto.idempotencyKey,
      );
      const prior = await tx.taxCapabilityGrant.findFirst({
        where: {
          tenantId: context.tenantId,
          idempotencyKey: dto.idempotencyKey,
        },
        include: { capabilities: true },
      });
      if (prior) {
        const priorCaps = prior.capabilities
          .map((entry) => entry.capability)
          .sort();
        const same =
          prior.granteeUserId === dto.granteeUserId &&
          prior.parentGrantId === source.id &&
          prior.reason === dto.reason.trim() &&
          asDay(prior.validFrom) === dto.validFrom &&
          asDay(prior.validUntil ?? '') === (dto.validUntil ?? '') &&
          JSON.stringify(priorCaps) === JSON.stringify(capabilities);
        if (!same)
          throw new ConflictException('La clave de idempotencia ya fue usada.');
        return { id: prior.id, idempotentReplay: true };
      }

      const grant = await tx.taxCapabilityGrant.create({
        data: {
          tenantId: context.tenantId,
          granteeUserId: dto.granteeUserId,
          createdByUserId: userId,
          sourceDesignationId: null,
          parentGrantId: source.id,
          authorityEvidenceId: null,
          reason: dto.reason.trim(),
          idempotencyKey: dto.idempotencyKey,
          validFrom,
          validUntil,
        },
        select: { id: true },
      });
      await tx.taxCapabilityGrantCapability.createMany({
        data: capabilities.map((capability) => ({
          tenantId: context.tenantId,
          grantId: grant.id,
          capability,
        })),
      });
      await this.audit.log(
        {
          tenantId: context.tenantId,
          userId,
          action: 'TAX_AUTHORITY_CAPABILITIES_DELEGATED',
          entityType: 'TaxCapabilityGrant',
          entityId: grant.id,
          metadata: {
            granteeUserId: dto.granteeUserId,
            sourceGrantId: source.id,
            capabilities,
            validFrom: dto.validFrom,
            validUntil: dto.validUntil ?? null,
          },
        },
        tx,
      );
      return { id: grant.id, idempotentReplay: false };
    });
  }

  async revokeDelegation(
    userId: string,
    grantId: string,
    dto: TaxAuthorityReasonDto,
  ) {
    return this.tenantPrisma.execute(async (tx, context) => {
      if (context.userId !== userId) {
        throw new ForbiddenException(
          'El actor no coincide con la identidad autenticada.',
        );
      }
      const grant = await tx.taxCapabilityGrant.findFirst({
        where: { id: grantId, tenantId: context.tenantId },
        select: { id: true, parentGrantId: true, createdByUserId: true },
      });
      if (!grant || !grant.parentGrantId) {
        throw new NotFoundException(
          'La delegación no existe o no se puede revocar aquí.',
        );
      }
      if (grant.createdByUserId !== userId) {
        throw new ForbiddenException(
          'Solo quien emitió esta delegación puede revocarla.',
        );
      }
      const canManageSource = await this.capabilities.isGrantUsable(
        tx,
        context.tenantId,
        userId,
        grant.parentGrantId,
        TaxAuthorityCapability.MANAGE_DELEGATIONS,
      );
      if (!canManageSource) {
        throw new ForbiddenException(
          'No tienes autoridad vigente para revocar esta delegación.',
        );
      }
      await lockIdempotencyKey(
        tx,
        context.tenantId,
        'REVOKE',
        dto.idempotencyKey,
      );
      const prior = await tx.taxCapabilityGrantRevocation.findFirst({
        where: {
          tenantId: context.tenantId,
          idempotencyKey: dto.idempotencyKey,
        },
        select: { grantId: true, actorUserId: true, reason: true },
      });
      if (prior) {
        if (
          prior.grantId !== grantId ||
          prior.actorUserId !== userId ||
          prior.reason !== dto.reason.trim()
        ) {
          throw new ConflictException('La clave de idempotencia ya fue usada.');
        }
        return { grantId, revoked: true, idempotentReplay: true };
      }
      const alreadyRevoked = await tx.taxCapabilityGrantRevocation.findFirst({
        where: { tenantId: context.tenantId, grantId },
        select: { id: true },
      });
      if (alreadyRevoked) {
        throw new ConflictException('La delegación ya fue revocada.');
      }
      await tx.taxCapabilityGrantRevocation.create({
        data: {
          tenantId: context.tenantId,
          grantId,
          actorUserId: userId,
          reason: dto.reason.trim(),
          idempotencyKey: dto.idempotencyKey,
        },
      });
      await this.audit.log(
        {
          tenantId: context.tenantId,
          userId,
          action: 'TAX_AUTHORITY_DELEGATION_REVOKED',
          entityType: 'TaxCapabilityGrant',
          entityId: grantId,
          metadata: { parentGrantId: grant.parentGrantId },
        },
        tx,
      );
      return { grantId, revoked: true, idempotentReplay: false };
    });
  }
}
