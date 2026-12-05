import { createHash } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EstadoFacturaElectronica,
  Prisma,
  ProductTaxDecisionAction,
  TaxAuthorityCapability,
  TaxAuthorityEvidenceKind,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { computeProductTaxDeclarationContentHash } from '../billing/product-tax-declaration-content-hash';
import { TaxAuthorityCapabilityService } from '../billing/tax-authority-capability.service';
import { ApplyFiscalTaxTreatmentDto } from './dto/apply-fiscal-tax-treatment.dto';

function day(value: Date | null): string | null {
  return value?.toISOString().slice(0, 10) ?? null;
}

@Injectable()
export class FiscalTaxTreatmentService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly capabilities: TaxAuthorityCapabilityService,
    private readonly audit: AuditService,
  ) {}

  async apply(userId: string, lineId: string, dto: ApplyFiscalTaxTreatmentDto) {
    return this.tenantPrisma.execute(async (tx, context) => {
      if (context.userId !== userId) {
        throw new ForbiddenException(
          'El actor no coincide con la identidad autenticada.',
        );
      }
      const applicationGrantId = await this.capabilities.require(
        tx,
        context.tenantId,
        userId,
        TaxAuthorityCapability.APPLY_TREATMENT,
      );
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT line."id"
        FROM "lineas_facturas_electronicas" AS line
        JOIN "facturas_electronicas" AS invoice
          ON invoice."id" = line."facturaElectronicaId" AND invoice."tenantId" = line."tenantId"
        WHERE line."id" = ${lineId} AND line."tenantId" = ${context.tenantId}
        FOR UPDATE OF line, invoice
      `;
      if (!locked[0])
        throw new NotFoundException(
          'La línea de factura electrónica no existe.',
        );

      const line = await tx.lineaFacturaElectronica.findFirst({
        where: { id: lineId, tenantId: context.tenantId },
        include: { facturaElectronica: { select: { estado: true } } },
      });
      if (!line)
        throw new NotFoundException(
          'La línea de factura electrónica no existe.',
        );
      if (
        line.facturaElectronica.estado !== EstadoFacturaElectronica.BORRADOR
      ) {
        throw new ConflictException(
          'El tratamiento solo se puede fijar en un borrador no numerado.',
        );
      }
      if (!line.productServiceId) {
        throw new ConflictException(
          'La línea no está vinculada a un producto o servicio del tenant.',
        );
      }
      const productLock = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "product_services"
        WHERE "id" = ${line.productServiceId} AND "tenantId" = ${context.tenantId}
        FOR UPDATE
      `;
      if (!productLock[0])
        throw new NotFoundException('El producto de la línea no existe.');

      const decision = await tx.productTaxDecision.findFirst({
        where: {
          id: dto.decisionId,
          tenantId: context.tenantId,
          productServiceId: line.productServiceId,
          action: ProductTaxDecisionAction.APPROVE,
        },
        include: {
          declaration: {
            include: { components: { orderBy: { position: 'asc' } } },
          },
        },
      });
      if (!decision || !decision.applicabilityEvidenceId) {
        throw new ConflictException(
          'No existe una aprobación aplicable al producto de esta línea.',
        );
      }
      if (decision.applicabilityEvidenceId !== dto.applicabilityEvidenceId) {
        throw new ConflictException(
          'La evidencia no coincide con la decisión aprobada.',
        );
      }
      const latest = await tx.productTaxDecision.findFirst({
        where: {
          tenantId: context.tenantId,
          declarationId: decision.declarationId,
        },
        orderBy: { sequence: 'desc' },
        select: { id: true, action: true, validFrom: true, validUntil: true },
      });
      if (
        latest?.id !== decision.id ||
        latest.action !== ProductTaxDecisionAction.APPROVE
      ) {
        throw new ConflictException('La aprobación fue revocada o sustituida.');
      }

      const applicableOn = new Date(`${dto.applicableOn}T00:00:00.000Z`);
      const applicableDay = dto.applicableOn;
      const decisionFrom = day(decision.validFrom);
      const decisionUntil = day(decision.validUntil);
      const declarationFrom = day(decision.declaration.declaredEffectiveFrom);
      const declarationUntil = day(decision.declaration.declaredEffectiveTo);
      if (
        !decisionFrom ||
        applicableDay < decisionFrom ||
        (decisionUntil && applicableDay > decisionUntil) ||
        (declarationFrom && applicableDay < declarationFrom) ||
        (declarationUntil && applicableDay > declarationUntil)
      ) {
        throw new ConflictException(
          'La decisión no está vigente para la fecha de aplicabilidad.',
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
          'La evidencia de aplicabilidad no está disponible.',
        );

      const declaration = decision.declaration;
      if (!declaration.contentHash) {
        throw new ConflictException(
          'No se puede crear un snapshot desde una versión sin hash.',
        );
      }
      const computedHash = computeProductTaxDeclarationContentHash({
        tenantId: declaration.tenantId,
        productServiceId: declaration.productServiceId,
        version: declaration.version,
        actorId: declaration.actorId,
        declaredEffectiveFrom: day(declaration.declaredEffectiveFrom),
        declaredEffectiveTo: day(declaration.declaredEffectiveTo),
        components: declaration.components.map((component) => ({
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
      });
      if (
        computedHash !== declaration.contentHash ||
        computedHash !== decision.declarationHash
      ) {
        throw new ConflictException(
          'El contenido aprobado no coincide con el hash actual de la propuesta.',
        );
      }

      // MATIAS references are provider mappings, not fiscal treatment. They
      // remain separately stored and are deliberately excluded from this snapshot.
      const componentsSnapshot = declaration.components
        .filter((component) => component.referenceSystem !== 'MATIAS')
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
        }));
      if (componentsSnapshot.length === 0) {
        throw new ConflictException(
          'La propuesta no contiene componentes fiscales independientes del proveedor.',
        );
      }

      const snapshotPayload = {
        format: 'dusema.fiscal-tax-treatment-snapshot.v1',
        tenantId: context.tenantId,
        lineId: line.id,
        productServiceId: line.productServiceId,
        declarationId: declaration.id,
        declarationVersion: declaration.version,
        declarationHash: declaration.contentHash,
        decisionId: decision.id,
        applicationGrantId,
        applicabilityEvidenceId: evidence.id,
        capturedByUserId: userId,
        applicableOn: dto.applicableOn,
        subtotal: line.subtotal.toFixed(2),
        taxRate: line.porcentajeImpuesto?.toFixed(2) ?? null,
        taxAmount: line.impuestos.toFixed(2),
        components: componentsSnapshot,
      };
      const snapshotHash = createHash('sha256')
        .update(JSON.stringify(snapshotPayload), 'utf8')
        .digest('hex');
      const prior = await tx.fiscalTaxTreatmentSnapshot.findFirst({
        where: { tenantId: context.tenantId, electronicInvoiceLineId: line.id },
      });
      if (prior) {
        if (prior.snapshotHash !== snapshotHash) {
          throw new ConflictException(
            'La línea ya tiene un snapshot fiscal distinto e inmutable.',
          );
        }
        return {
          id: prior.id,
          snapshotHash: prior.snapshotHash,
          idempotentReplay: true,
        };
      }

      const snapshot = await tx.fiscalTaxTreatmentSnapshot.create({
        data: {
          tenantId: context.tenantId,
          electronicInvoiceLineId: line.id,
          productServiceId: line.productServiceId,
          declarationId: declaration.id,
          declarationVersion: declaration.version,
          declarationHash: declaration.contentHash,
          decisionId: decision.id,
          applicationGrantId,
          applicabilityEvidenceId: evidence.id,
          capturedByUserId: userId,
          applicableOn,
          subtotalSnapshot: new Prisma.Decimal(line.subtotal),
          taxRateSnapshot:
            line.porcentajeImpuesto === null
              ? null
              : new Prisma.Decimal(line.porcentajeImpuesto),
          taxAmountSnapshot: new Prisma.Decimal(line.impuestos),
          componentsSnapshot,
          snapshotHash,
        },
        select: { id: true, snapshotHash: true },
      });
      await this.audit.log(
        {
          tenantId: context.tenantId,
          userId,
          action: 'FISCAL_TAX_TREATMENT_SNAPSHOT_CREATED',
          entityType: 'FiscalTaxTreatmentSnapshot',
          entityId: snapshot.id,
          metadata: {
            electronicInvoiceLineId: line.id,
            productServiceId: line.productServiceId,
            declarationId: declaration.id,
            declarationVersion: declaration.version,
            declarationHash: declaration.contentHash,
            decisionId: decision.id,
            applicationGrantId,
            snapshotHash,
            transmission: false,
            financialMutation: false,
          },
        },
        tx,
      );
      return { ...snapshot, idempotentReplay: false };
    });
  }
}
