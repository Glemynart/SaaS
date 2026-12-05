import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { CreateProductTaxDeclarationDto } from './dto/create-product-tax-declaration.dto';
import { computeProductTaxDeclarationContentHash } from './product-tax-declaration-content-hash';

type NormalizedComponent = {
  componentKind: CreateProductTaxDeclarationDto['components'][number]['componentKind'];
  referenceSystem: CreateProductTaxDeclarationDto['components'][number]['referenceSystem'];
  referenceCode: string;
  referenceLabelSnapshot: string;
  sourceLabel: string;
  sourceVersion: string | null;
  sourceReference: string | null;
  declaredRate: string | null;
};

type NormalizedDeclaration = {
  declaredEffectiveFrom: string | null;
  declaredEffectiveTo: string | null;
  components: NormalizedComponent[];
};

type StoredComponent = {
  componentKind: string;
  referenceSystem: string;
  referenceCode: string;
  referenceLabelSnapshot: string;
  sourceLabel: string;
  sourceVersion: string | null;
  sourceReference: string | null;
  declaredRate: Prisma.Decimal | null;
  position: number;
};

type StoredDeclaration = {
  id: string;
  productServiceId: string;
  actorId: string;
  version: number;
  contentHash: string | null;
  status: 'PENDING_REVIEW';
  declaredEffectiveFrom: Date | null;
  declaredEffectiveTo: Date | null;
  createdAt: Date;
  components: StoredComponent[];
};

export interface ProductTaxDeclarationResponse {
  readonly id: string;
  readonly version: number;
  readonly contentHash: string | null;
  readonly status: 'PENDING_REVIEW';
  readonly declaredEffectiveFrom: string | null;
  readonly declaredEffectiveTo: string | null;
  readonly createdAt: string;
  readonly components: readonly {
    readonly position: number;
    readonly componentKind: string;
    readonly referenceSystem: string;
    readonly referenceCode: string;
    readonly referenceLabelSnapshot: string;
    readonly sourceLabel: string;
    readonly sourceVersion: string | null;
    readonly sourceReference: string | null;
    readonly declaredRate: string | null;
  }[];
  readonly idempotentReplay?: boolean;
}

@Injectable()
export class ProductTaxDeclarationService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(
    productServiceId: string,
  ): Promise<ProductTaxDeclarationResponse[]> {
    return this.tenantPrisma.execute(async (tx, context) => {
      this.assertAdmin(context.rol);
      const product = await tx.productService.findFirst({
        where: { id: productServiceId, tenantId: context.tenantId },
        select: { id: true },
      });
      if (!product) throw new NotFoundException('Producto no encontrado.');

      const declarations = await tx.productTaxDeclaration.findMany({
        where: { tenantId: context.tenantId, productServiceId },
        orderBy: [{ version: 'desc' }],
        include: { components: { orderBy: { position: 'asc' } } },
      });
      return declarations.map((declaration) =>
        this.toResponse(declaration as StoredDeclaration),
      );
    });
  }

  async create(
    userId: string,
    productServiceId: string,
    dto: CreateProductTaxDeclarationDto,
  ): Promise<ProductTaxDeclarationResponse> {
    const normalized = this.normalize(dto);
    const expectedContextUserId = userId;

    try {
      return await this.tenantPrisma.execute(async (tx, context) => {
        this.assertAdmin(context.rol);
        if (context.userId !== expectedContextUserId) {
          throw new ForbiddenException(
            'El actor no coincide con la identidad autenticada.',
          );
        }

        const lockedProduct = await tx.$queryRaw<{ id: string }[]>`
          SELECT "id"
          FROM "product_services"
          WHERE "id" = ${productServiceId} AND "tenantId" = ${context.tenantId}
          FOR UPDATE
        `;
        if (!lockedProduct[0]) {
          throw new NotFoundException('Producto no encontrado.');
        }

        const prior = await tx.productTaxDeclaration.findUnique({
          where: {
            tenantId_idempotencyKey: {
              tenantId: context.tenantId,
              idempotencyKey: dto.idempotencyKey,
            },
          },
          include: { components: { orderBy: { position: 'asc' } } },
        });
        if (prior) {
          if (
            prior.productServiceId !== productServiceId ||
            prior.actorId !== userId ||
            !this.sameRequest(prior, normalized)
          ) {
            throw new ConflictException(
              'La clave de idempotencia ya se utilizó para otra declaración.',
            );
          }
          return {
            ...this.toResponse(prior),
            idempotentReplay: true,
          };
        }

        const latest = await tx.productTaxDeclaration.findFirst({
          where: { tenantId: context.tenantId, productServiceId },
          orderBy: { version: 'desc' },
          select: { version: true },
        });
        const version = (latest?.version ?? 0) + 1;
        const contentHash = computeProductTaxDeclarationContentHash({
          tenantId: context.tenantId,
          productServiceId,
          version,
          actorId: userId,
          declaredEffectiveFrom: normalized.declaredEffectiveFrom,
          declaredEffectiveTo: normalized.declaredEffectiveTo,
          components: normalized.components.map((component, position) => ({
            ...component,
            position,
          })),
        });
        const created = await tx.productTaxDeclaration.create({
          data: {
            tenantId: context.tenantId,
            productServiceId,
            version,
            contentHash,
            actorId: userId,
            idempotencyKey: dto.idempotencyKey,
            declaredEffectiveFrom: normalized.declaredEffectiveFrom
              ? new Date(`${normalized.declaredEffectiveFrom}T00:00:00.000Z`)
              : null,
            declaredEffectiveTo: normalized.declaredEffectiveTo
              ? new Date(`${normalized.declaredEffectiveTo}T00:00:00.000Z`)
              : null,
            components: {
              create: normalized.components.map((component, position) => ({
                ...component,
                position,
                declaredRate:
                  component.declaredRate === null
                    ? null
                    : new Prisma.Decimal(component.declaredRate),
              })),
            },
          },
          include: { components: { orderBy: { position: 'asc' } } },
        });

        await this.audit.log(
          {
            tenantId: context.tenantId,
            userId,
            action: 'PRODUCT_TAX_DECLARATION_PROPOSED',
            entityType: 'ProductTaxDeclaration',
            entityId: created.id,
            metadata: {
              productServiceId,
              version,
              contentHash,
              status: 'PENDING_REVIEW',
              componentCount: normalized.components.length,
            },
          },
          tx,
        );

        return this.toResponse(created);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const replay = await this.findIdempotentReplay(
          productServiceId,
          userId,
          dto,
          normalized,
        );
        if (replay) return replay;
        throw new ConflictException(
          'La declaración entra en conflicto con otra versión o clave existente.',
        );
      }
      throw error;
    }
  }

  private async findIdempotentReplay(
    productServiceId: string,
    userId: string,
    dto: CreateProductTaxDeclarationDto,
    normalized: NormalizedDeclaration,
  ): Promise<ProductTaxDeclarationResponse | null> {
    return this.tenantPrisma.execute(async (tx, context) => {
      this.assertAdmin(context.rol);
      if (context.userId !== userId) {
        throw new ForbiddenException(
          'El actor no coincide con la identidad autenticada.',
        );
      }
      const prior = await tx.productTaxDeclaration.findUnique({
        where: {
          tenantId_idempotencyKey: {
            tenantId: context.tenantId,
            idempotencyKey: dto.idempotencyKey,
          },
        },
        include: { components: { orderBy: { position: 'asc' } } },
      });
      if (!prior) return null;
      if (
        prior.productServiceId !== productServiceId ||
        prior.actorId !== userId ||
        !this.sameRequest(prior, normalized)
      ) {
        throw new ConflictException(
          'La clave de idempotencia ya se utilizó para otra declaración.',
        );
      }
      return {
        ...this.toResponse(prior),
        idempotentReplay: true,
      };
    });
  }

  private assertAdmin(role: string): void {
    if (role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Solo un administrador puede declarar información tributaria propuesta.',
      );
    }
  }

  private normalize(
    dto: CreateProductTaxDeclarationDto,
  ): NormalizedDeclaration {
    const declaredEffectiveFrom = dto.declaredEffectiveFrom?.trim() || null;
    const declaredEffectiveTo = dto.declaredEffectiveTo?.trim() || null;
    if (
      declaredEffectiveFrom &&
      declaredEffectiveTo &&
      declaredEffectiveFrom > declaredEffectiveTo
    ) {
      throw new ConflictException(
        'La vigencia declarada hasta no puede ser anterior a la vigencia declarada desde.',
      );
    }

    return {
      declaredEffectiveFrom,
      declaredEffectiveTo,
      components: dto.components.map((component) => ({
        componentKind: component.componentKind,
        referenceSystem: component.referenceSystem,
        referenceCode: component.referenceCode.trim(),
        referenceLabelSnapshot: component.referenceLabelSnapshot.trim(),
        sourceLabel: component.sourceLabel.trim(),
        sourceVersion: component.sourceVersion?.trim() || null,
        sourceReference: component.sourceReference?.trim() || null,
        declaredRate:
          component.declaredRate === undefined ||
          component.declaredRate === null
            ? null
            : new Prisma.Decimal(component.declaredRate).toFixed(4),
      })),
    };
  }

  private sameRequest(
    prior: StoredDeclaration,
    normalized: NormalizedDeclaration,
  ): boolean {
    const priorNormalized: NormalizedDeclaration = {
      declaredEffectiveFrom: prior.declaredEffectiveFrom
        ? prior.declaredEffectiveFrom.toISOString().slice(0, 10)
        : null,
      declaredEffectiveTo: prior.declaredEffectiveTo
        ? prior.declaredEffectiveTo.toISOString().slice(0, 10)
        : null,
      components: [...prior.components]
        .sort((left, right) => left.position - right.position)
        .map((component) => ({
          componentKind:
            component.componentKind as NormalizedComponent['componentKind'],
          referenceSystem:
            component.referenceSystem as NormalizedComponent['referenceSystem'],
          referenceCode: component.referenceCode,
          referenceLabelSnapshot: component.referenceLabelSnapshot,
          sourceLabel: component.sourceLabel,
          sourceVersion: component.sourceVersion,
          sourceReference: component.sourceReference,
          declaredRate: component.declaredRate?.toFixed(4) ?? null,
        })),
    };
    return JSON.stringify(priorNormalized) === JSON.stringify(normalized);
  }

  private toResponse(
    declaration: StoredDeclaration,
  ): ProductTaxDeclarationResponse {
    return {
      id: declaration.id,
      version: declaration.version,
      contentHash: declaration.contentHash,
      status: declaration.status,
      declaredEffectiveFrom:
        declaration.declaredEffectiveFrom?.toISOString().slice(0, 10) ?? null,
      declaredEffectiveTo:
        declaration.declaredEffectiveTo?.toISOString().slice(0, 10) ?? null,
      createdAt: declaration.createdAt.toISOString(),
      components: [...declaration.components]
        .sort((left, right) => left.position - right.position)
        .map((component) => ({
          position: component.position,
          componentKind: component.componentKind,
          referenceSystem: component.referenceSystem,
          referenceCode: component.referenceCode,
          referenceLabelSnapshot: component.referenceLabelSnapshot,
          sourceLabel: component.sourceLabel,
          sourceVersion: component.sourceVersion,
          sourceReference: component.sourceReference,
          declaredRate: component.declaredRate?.toFixed(4) ?? null,
        })),
    };
  }
}
