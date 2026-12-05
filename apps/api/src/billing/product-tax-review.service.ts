import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  ProductTaxDecisionAction,
  TaxAuthorityCapability,
  TaxAuthorityEvidenceKind,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { RecordProductTaxDecisionDto } from './dto/record-product-tax-decision.dto';
import { TransitionProductTaxDecisionDto } from './dto/transition-product-tax-decision.dto';
import { computeProductTaxDeclarationContentHash } from './product-tax-declaration-content-hash';
import { TaxAuthorityCapabilityService } from './tax-authority-capability.service';

function day(value: Date | null | undefined): string | null {
  return value?.toISOString().slice(0, 10) ?? null;
}

function isCurrentApproval(
  decisions: readonly {
    action: ProductTaxDecisionAction;
    validFrom: Date | null;
    validUntil: Date | null;
  }[],
): boolean {
  const latest = decisions[decisions.length - 1];
  const today = new Date().toISOString().slice(0, 10);
  return Boolean(
    latest?.action === ProductTaxDecisionAction.APPROVE &&
    (!latest.validFrom || day(latest.validFrom)! <= today) &&
    (!latest.validUntil || day(latest.validUntil)! >= today),
  );
}

@Injectable()
export class ProductTaxReviewService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly capabilities: TaxAuthorityCapabilityService,
    private readonly audit: AuditService,
  ) {}

  async decide(
    userId: string,
    productServiceId: string,
    declarationId: string,
    dto: RecordProductTaxDecisionDto,
  ) {
    return this.tenantPrisma.execute(async (tx, context) => {
      if (context.userId !== userId) {
        throw new ForbiddenException(
          'El actor no coincide con la identidad autenticada.',
        );
      }
      await this.lockProduct(tx, context.tenantId, productServiceId);
      const declaration = await tx.productTaxDeclaration.findFirst({
        where: {
          id: declarationId,
          tenantId: context.tenantId,
          productServiceId,
        },
        include: {
          components: { orderBy: { position: 'asc' } },
          decisions: { orderBy: { sequence: 'asc' } },
        },
      });
      if (!declaration)
        throw new NotFoundException('La propuesta tributaria no existe.');

      const requiredCapability =
        dto.action === 'APPROVE'
          ? TaxAuthorityCapability.APPROVE_PROPOSALS
          : TaxAuthorityCapability.REJECT_PROPOSALS;
      await this.capabilities.require(
        tx,
        context.tenantId,
        userId,
        TaxAuthorityCapability.REVIEW_PROPOSALS,
      );
      const authorityGrantId = await this.capabilities.require(
        tx,
        context.tenantId,
        userId,
        requiredCapability,
      );

      const prior = await tx.productTaxDecision.findFirst({
        where: {
          tenantId: context.tenantId,
          declarationId,
          idempotencyKey: dto.idempotencyKey,
        },
      });
      if (prior) {
        const same =
          prior.actorUserId === userId &&
          prior.action === dto.action &&
          prior.reason === dto.reason.trim() &&
          prior.applicabilityEvidenceId ===
            (dto.applicabilityEvidenceId ?? null) &&
          day(prior.validFrom) === (dto.validFrom ?? null) &&
          day(prior.validUntil) === (dto.validUntil ?? null);
        if (!same)
          throw new ConflictException('La clave de idempotencia ya fue usada.');
        return { ...this.toResponse(prior), idempotentReplay: true };
      }
      if (declaration.decisions.length > 0) {
        throw new ConflictException(
          'Esta versión ya tiene una decisión registrada.',
        );
      }
      this.assertHash(declaration);

      let selfReviewExceptionGrantId: string | null = null;
      let applicabilityEvidenceId: string | null = null;
      let validFrom: Date | null = null;
      let validUntil: Date | null = null;
      if (dto.action === 'APPROVE') {
        if (!dto.applicabilityEvidenceId || !dto.validFrom) {
          throw new ConflictException(
            'Aprobar requiere evidencia de aplicabilidad y una fecha de inicio de vigencia.',
          );
        }
        const evidence = await tx.taxAuthorityEvidence.findFirst({
          where: {
            id: dto.applicabilityEvidenceId,
            tenantId: context.tenantId,
            kind: TaxAuthorityEvidenceKind.TAX_APPLICABILITY,
          },
          select: { id: true },
        });
        if (!evidence)
          throw new ConflictException(
            'La evidencia de aplicabilidad no existe.',
          );
        validFrom = new Date(`${dto.validFrom}T00:00:00.000Z`);
        validUntil = dto.validUntil
          ? new Date(`${dto.validUntil}T00:00:00.000Z`)
          : null;
        if (validUntil && validFrom > validUntil) {
          throw new ConflictException('La vigencia aprobada no es válida.');
        }
        const declaredFrom = day(declaration.declaredEffectiveFrom);
        const declaredTo = day(declaration.declaredEffectiveTo);
        if (
          (declaredFrom && dto.validFrom < declaredFrom) ||
          (declaredTo && (!dto.validUntil || dto.validUntil > declaredTo))
        ) {
          throw new ConflictException(
            'La vigencia aprobada no puede ampliar la vigencia declarada en la propuesta.',
          );
        }
        if (declaration.actorId === userId) {
          selfReviewExceptionGrantId = await this.capabilities.require(
            tx,
            context.tenantId,
            userId,
            TaxAuthorityCapability.SELF_REVIEW_EXCEPTION,
          );
          const exceptionGrant = await tx.taxCapabilityGrant.findFirst({
            where: {
              id: selfReviewExceptionGrantId,
              tenantId: context.tenantId,
            },
            select: {
              createdByUserId: true,
              authorityEvidenceId: true,
              sourceDesignationId: true,
            },
          });
          if (
            !exceptionGrant ||
            exceptionGrant.createdByUserId === userId ||
            !exceptionGrant.sourceDesignationId ||
            !exceptionGrant.authorityEvidenceId
          ) {
            throw new ForbiddenException(
              'La excepción de auto-revisión no fue autorizada por otra persona.',
            );
          }
          const exceptionEvidence = await tx.taxAuthorityEvidence.findFirst({
            where: {
              id: exceptionGrant.authorityEvidenceId,
              tenantId: context.tenantId,
              kind: TaxAuthorityEvidenceKind.SELF_REVIEW_EXCEPTION,
            },
            select: { id: true },
          });
          if (!exceptionEvidence) {
            throw new ForbiddenException(
              'La excepción de auto-revisión carece de evidencia válida.',
            );
          }
        }
        applicabilityEvidenceId = evidence.id;
      }

      const action =
        dto.action === 'APPROVE'
          ? ProductTaxDecisionAction.APPROVE
          : ProductTaxDecisionAction.REJECT;
      const decision = await tx.productTaxDecision.create({
        data: {
          tenantId: context.tenantId,
          productServiceId,
          declarationId,
          declarationVersion: declaration.version,
          declarationHash: declaration.contentHash!,
          sequence: 1,
          action,
          actorUserId: userId,
          authorityGrantId,
          selfReviewExceptionGrantId,
          applicabilityEvidenceId,
          reason: dto.reason.trim(),
          idempotencyKey: dto.idempotencyKey,
          validFrom,
          validUntil,
        },
      });
      await this.audit.log(
        {
          tenantId: context.tenantId,
          userId,
          action:
            dto.action === 'APPROVE'
              ? 'PRODUCT_TAX_DECLARATION_APPROVED'
              : 'PRODUCT_TAX_DECLARATION_REJECTED',
          entityType: 'ProductTaxDecision',
          entityId: decision.id,
          metadata: {
            productServiceId,
            declarationId,
            declarationVersion: declaration.version,
            declarationHash: declaration.contentHash,
            authorityGrantId,
            selfReviewExceptionGrantId,
            applicabilityEvidenceId,
          },
        },
        tx,
      );
      return { ...this.toResponse(decision), idempotentReplay: false };
    });
  }

  async transition(
    userId: string,
    productServiceId: string,
    declarationId: string,
    decisionId: string,
    action: 'REVOKE' | 'SUPERSEDE',
    dto: TransitionProductTaxDecisionDto,
  ) {
    return this.tenantPrisma.execute(async (tx, context) => {
      if (context.userId !== userId) {
        throw new ForbiddenException(
          'El actor no coincide con la identidad autenticada.',
        );
      }
      await this.lockProduct(tx, context.tenantId, productServiceId);
      const declaration = await tx.productTaxDeclaration.findFirst({
        where: {
          id: declarationId,
          tenantId: context.tenantId,
          productServiceId,
        },
        include: { decisions: { orderBy: { sequence: 'asc' } } },
      });
      if (!declaration)
        throw new NotFoundException('La propuesta tributaria no existe.');
      await this.capabilities.require(
        tx,
        context.tenantId,
        userId,
        TaxAuthorityCapability.REVIEW_PROPOSALS,
      );
      const required =
        action === 'REVOKE'
          ? TaxAuthorityCapability.REVOKE_DECISIONS
          : TaxAuthorityCapability.SUPERSEDE_DECISIONS;
      const authorityGrantId = await this.capabilities.require(
        tx,
        context.tenantId,
        userId,
        required,
      );
      const priorByKey = await tx.productTaxDecision.findFirst({
        where: {
          tenantId: context.tenantId,
          declarationId,
          idempotencyKey: dto.idempotencyKey,
        },
      });
      if (priorByKey) {
        if (
          priorByKey.actorUserId !== userId ||
          priorByKey.action !== action ||
          priorByKey.reason !== dto.reason.trim() ||
          priorByKey.relatedDecisionId !== decisionId ||
          priorByKey.replacementDecisionId !==
            (dto.replacementDecisionId ?? null)
        ) {
          throw new ConflictException('La clave de idempotencia ya fue usada.');
        }
        return { ...this.toResponse(priorByKey), idempotentReplay: true };
      }
      if (!isCurrentApproval(declaration.decisions)) {
        throw new ConflictException(
          'Solo puede revocarse o sustituirse una aprobación vigente.',
        );
      }
      const approved = declaration.decisions[declaration.decisions.length - 1];
      if (!approved || approved.id !== decisionId) {
        throw new ConflictException(
          'La decisión indicada ya no es la aprobación vigente.',
        );
      }

      let replacementDecisionId: string | null = null;
      if (action === 'SUPERSEDE') {
        if (!dto.replacementDecisionId) {
          throw new ConflictException(
            'Sustituir requiere una nueva versión aprobada.',
          );
        }
        const replacement = await tx.productTaxDecision.findFirst({
          where: {
            id: dto.replacementDecisionId,
            tenantId: context.tenantId,
            productServiceId,
            action: ProductTaxDecisionAction.APPROVE,
          },
          include: { declaration: { select: { version: true, id: true } } },
        });
        if (
          !replacement ||
          replacement.declaration.version <= declaration.version
        ) {
          throw new ConflictException(
            'La sustitución debe apuntar a una versión posterior aprobada.',
          );
        }
        const latestReplacement = await tx.productTaxDecision.findFirst({
          where: {
            tenantId: context.tenantId,
            declarationId: replacement.declarationId,
          },
          orderBy: { sequence: 'desc' },
        });
        if (!latestReplacement || latestReplacement.id !== replacement.id) {
          throw new ConflictException(
            'La aprobación de reemplazo no está vigente.',
          );
        }
        if (
          replacement.validUntil &&
          day(replacement.validUntil)! < new Date().toISOString().slice(0, 10)
        ) {
          throw new ConflictException(
            'La aprobación de reemplazo está vencida.',
          );
        }
        replacementDecisionId = replacement.id;
      } else if (dto.replacementDecisionId) {
        throw new ConflictException(
          'Una revocación no recibe una decisión de reemplazo.',
        );
      }

      const event = await tx.productTaxDecision.create({
        data: {
          tenantId: context.tenantId,
          productServiceId,
          declarationId,
          declarationVersion: declaration.version,
          declarationHash: approved.declarationHash,
          sequence: approved.sequence + 1,
          action:
            action === 'REVOKE'
              ? ProductTaxDecisionAction.REVOKE
              : ProductTaxDecisionAction.SUPERSEDE,
          actorUserId: userId,
          authorityGrantId,
          relatedDecisionId: approved.id,
          replacementDecisionId,
          reason: dto.reason.trim(),
          idempotencyKey: dto.idempotencyKey,
          validFrom: approved.validFrom,
          validUntil: approved.validUntil,
        },
      });
      await this.audit.log(
        {
          tenantId: context.tenantId,
          userId,
          action:
            action === 'REVOKE'
              ? 'PRODUCT_TAX_DECLARATION_REVOKED'
              : 'PRODUCT_TAX_DECLARATION_SUPERSEDED',
          entityType: 'ProductTaxDecision',
          entityId: event.id,
          metadata: {
            declarationId,
            declarationVersion: declaration.version,
            declarationHash: approved.declarationHash,
            relatedDecisionId: approved.id,
            replacementDecisionId,
            authorityGrantId,
          },
        },
        tx,
      );
      return { ...this.toResponse(event), idempotentReplay: false };
    });
  }

  async access(productServiceId: string) {
    return this.tenantPrisma.execute(async (tx, context) => {
      const product = await tx.productService.findFirst({
        where: { id: productServiceId, tenantId: context.tenantId },
        select: { id: true },
      });
      if (!product) throw new NotFoundException('Producto no encontrado.');
      const values = await Promise.all(
        Object.values(TaxAuthorityCapability).map(
          async (capability) =>
            [
              capability,
              await this.capabilities.has(
                tx,
                context.tenantId,
                context.userId,
                capability,
              ),
            ] as const,
        ),
      );
      return Object.fromEntries(values);
    });
  }

  private async lockProduct(
    tx: Prisma.TransactionClient,
    tenantId: string,
    productServiceId: string,
  ) {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "product_services"
      WHERE "id" = ${productServiceId} AND "tenantId" = ${tenantId}
      FOR UPDATE
    `;
    if (!rows[0]) throw new NotFoundException('Producto no encontrado.');
  }

  private assertHash(declaration: {
    tenantId: string;
    productServiceId: string;
    version: number;
    actorId: string;
    contentHash: string | null;
    declaredEffectiveFrom: Date | null;
    declaredEffectiveTo: Date | null;
    components: {
      position: number;
      componentKind: string;
      referenceSystem: string;
      referenceCode: string;
      referenceLabelSnapshot: string;
      sourceLabel: string;
      sourceVersion: string | null;
      sourceReference: string | null;
      declaredRate: Prisma.Decimal | null;
    }[];
  }) {
    if (!declaration.contentHash) {
      throw new ConflictException(
        'La propuesta histórica no tiene un hash verificable; crea una nueva versión.',
      );
    }
    const actual = computeProductTaxDeclarationContentHash({
      tenantId: declaration.tenantId,
      productServiceId: declaration.productServiceId,
      version: declaration.version,
      actorId: declaration.actorId,
      declaredEffectiveFrom: day(declaration.declaredEffectiveFrom),
      declaredEffectiveTo: day(declaration.declaredEffectiveTo),
      components: declaration.components.map((component) => ({
        ...component,
        declaredRate: component.declaredRate?.toFixed(4) ?? null,
      })),
    });
    if (actual !== declaration.contentHash) {
      throw new ConflictException(
        'El contenido de la propuesta cambió desde su registro.',
      );
    }
  }

  private toResponse(decision: {
    id: string;
    declarationId: string;
    declarationVersion: number;
    declarationHash: string;
    sequence: number;
    action: ProductTaxDecisionAction;
    actorUserId: string;
    authorityGrantId: string;
    selfReviewExceptionGrantId: string | null;
    applicabilityEvidenceId: string | null;
    relatedDecisionId: string | null;
    replacementDecisionId: string | null;
    reason: string;
    validFrom: Date | null;
    validUntil: Date | null;
    createdAt: Date;
  }) {
    return {
      id: decision.id,
      declarationId: decision.declarationId,
      declarationVersion: decision.declarationVersion,
      declarationHash: decision.declarationHash,
      sequence: decision.sequence,
      action: decision.action,
      actorUserId: decision.actorUserId,
      authorityGrantId: decision.authorityGrantId,
      selfReviewExceptionGrantId: decision.selfReviewExceptionGrantId,
      applicabilityEvidenceId: decision.applicabilityEvidenceId,
      relatedDecisionId: decision.relatedDecisionId,
      replacementDecisionId: decision.replacementDecisionId,
      reason: decision.reason,
      validFrom: day(decision.validFrom),
      validUntil: day(decision.validUntil),
      createdAt: decision.createdAt.toISOString(),
    };
  }
}
