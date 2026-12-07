import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma as PrismaNamespace } from '@prisma/client';
import { InvoiceStatus, Prisma, UserRole } from '@prisma/client';
import { FISCAL_PAYMENT_MEANS_DECLARATION_VALUES } from '@saas/types';
import type { FiscalPaymentMeansDeclaration } from '@saas/types';
import { AuditService } from '../audit/audit.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { RecordFiscalPaymentTermsDto } from './dto/record-fiscal-payment-terms.dto';

const LEGAL_REFERENCE = 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1';
const TECHNICAL_REFERENCE_VERSION = 'FEV_1.9';
const POST_ISSUE_DECLARATION_SOURCE = 'ADMIN_ATTESTATION_OF_SALE_TERMS';
const PRE_ISSUE_DECLARATION_SOURCE = 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS';
type DeclarationSource =
  | typeof POST_ISSUE_DECLARATION_SOURCE
  | typeof PRE_ISSUE_DECLARATION_SOURCE;

function isFiscalPaymentMeansDeclaration(
  value: string | null,
): value is FiscalPaymentMeansDeclaration | null {
  return (
    value === null ||
    FISCAL_PAYMENT_MEANS_DECLARATION_VALUES.some(
      (candidate) => candidate === value,
    )
  );
}

type StoredDeclaration = {
  id: string;
  tenantId: string;
  billingInvoiceId: string;
  revision: number;
  paymentForm: string;
  paymentDueDate: Date | null;
  paymentMeans: string | null;
  otherPaymentMeansDescription: string | null;
  source: string;
  legalReference: string;
  technicalReferenceVersion: string;
  attestedTerms: boolean;
  actorId: string;
  actorType: string;
  idempotencyKey: string;
  createdAt: Date;
};

export interface RecordedFiscalPaymentTerms {
  readonly id: string;
  readonly billingInvoiceId: string;
  readonly revision: number;
  readonly paymentForm: 'CONTADO' | 'CREDITO';
  readonly paymentDueDate: string | null;
  readonly paymentMeans: FiscalPaymentMeansDeclaration | null;
  readonly otherPaymentMeansDescription: string | null;
  readonly technicalPaymentMeansCode: null;
  readonly source: DeclarationSource;
  readonly captureStage: 'BEFORE_BILLING_ISSUE' | 'AFTER_BILLING_ISSUE';
  readonly legalReference: typeof LEGAL_REFERENCE;
  readonly technicalReferenceVersion: typeof TECHNICAL_REFERENCE_VERSION;
  readonly attestedTermsAtSale: true;
  readonly actorType: 'HUMAN';
  readonly declaredAt: string;
  readonly capturedAt: string;
  readonly idempotentReplay: boolean;
}

@Injectable()
export class ElectronicInvoicePaymentDeclarationService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
  ) {}

  async record(
    userId: string,
    invoiceId: string,
    dto: RecordFiscalPaymentTermsDto,
  ): Promise<RecordedFiscalPaymentTerms> {
    return this.recordForStatus(
      userId,
      invoiceId,
      dto,
      InvoiceStatus.ISSUED,
      POST_ISSUE_DECLARATION_SOURCE,
      'AFTER_BILLING_ISSUE',
    );
  }

  async recordBeforeIssue(
    userId: string,
    invoiceId: string,
    dto: RecordFiscalPaymentTermsDto,
  ): Promise<RecordedFiscalPaymentTerms> {
    return this.recordForStatus(
      userId,
      invoiceId,
      dto,
      InvoiceStatus.DRAFT,
      PRE_ISSUE_DECLARATION_SOURCE,
      'BEFORE_BILLING_ISSUE',
    );
  }

  async findBeforeIssue(
    invoiceId: string,
  ): Promise<RecordedFiscalPaymentTerms | null> {
    return this.tenantPrisma.execute(async (prisma, context) => {
      if (context.rol !== UserRole.ADMIN) {
        throw new ForbiddenException(
          'Se requiere rol ADMIN para consultar estas condiciones fiscales.',
        );
      }

      const invoice = await prisma.invoice.findFirst({
        where: { id: invoiceId, tenantId: context.tenantId },
        select: { id: true },
      });
      if (!invoice)
        throw new NotFoundException('Factura origen no encontrada.');

      const declaration =
        await prisma.electronicInvoicePaymentDeclaration.findFirst({
          where: {
            tenantId: context.tenantId,
            billingInvoiceId: invoiceId,
            source: PRE_ISSUE_DECLARATION_SOURCE,
          },
          orderBy: { revision: 'desc' },
        });
      return declaration ? this.toResponse(declaration, false) : null;
    });
  }

  private async recordForStatus(
    userId: string,
    invoiceId: string,
    dto: RecordFiscalPaymentTermsDto,
    requiredStatus: InvoiceStatus,
    source: DeclarationSource,
    captureStage: RecordedFiscalPaymentTerms['captureStage'],
  ): Promise<RecordedFiscalPaymentTerms> {
    const paymentDueDate = this.parseDueDate(dto);
    const meansDeclaration = this.parsePaymentMeans(dto);

    try {
      return await this.tenantPrisma.execute(
        async (prisma, context) => {
          if (context.rol !== UserRole.ADMIN) {
            throw new ForbiddenException(
              'Se requiere rol ADMIN para declarar las condiciones fiscales de pago.',
            );
          }

          const lockedInvoice = await prisma.$queryRaw<{ id: string }[]>`
          SELECT "id"
          FROM "invoices"
          WHERE "id" = ${invoiceId} AND "tenantId" = ${context.tenantId}
          FOR UPDATE
        `;
          if (!lockedInvoice[0]) {
            throw new NotFoundException('Factura origen no encontrada.');
          }

          const priorRequest =
            await prisma.electronicInvoicePaymentDeclaration.findUnique({
              where: {
                tenantId_idempotencyKey: {
                  tenantId: context.tenantId,
                  idempotencyKey: dto.idempotencyKey,
                },
              },
            });
          if (priorRequest) {
            if (
              !this.isSameRequest(
                priorRequest,
                userId,
                invoiceId,
                dto,
                paymentDueDate,
                source,
              )
            ) {
              throw new ConflictException(
                'La clave de idempotencia ya fue utilizada con otra declaración.',
              );
            }
            return this.toResponse(priorRequest, true);
          }

          const invoice = await prisma.invoice.findFirst({
            where: { id: invoiceId, tenantId: context.tenantId },
            select: { id: true, status: true },
          });
          if (!invoice) {
            throw new NotFoundException('Factura origen no encontrada.');
          }
          if (invoice.status !== requiredStatus) {
            throw new ConflictException(
              requiredStatus === InvoiceStatus.DRAFT
                ? 'La captura oportuna solo puede registrarse antes de emitir la factura interna.'
                : 'La atestación administrativa solo puede registrarse sobre una factura interna emitida.',
            );
          }

          const latest =
            await prisma.electronicInvoicePaymentDeclaration.findFirst({
              where: {
                tenantId: context.tenantId,
                billingInvoiceId: invoiceId,
              },
              orderBy: { revision: 'desc' },
            });
          const currentRevision = latest?.revision ?? 0;
          if (dto.expectedRevision !== currentRevision) {
            throw new ConflictException(
              'La declaración cambió. Recarga la preparación y vuelve a revisar el dato.',
            );
          }

          let declaration: StoredDeclaration;
          try {
            declaration =
              await prisma.electronicInvoicePaymentDeclaration.create({
                data: {
                  tenantId: context.tenantId,
                  billingInvoiceId: invoiceId,
                  revision: currentRevision + 1,
                  paymentForm: dto.paymentForm,
                  paymentDueDate,
                  paymentMeans: meansDeclaration.paymentMeans,
                  otherPaymentMeansDescription:
                    meansDeclaration.otherPaymentMeansDescription,
                  source,
                  legalReference: LEGAL_REFERENCE,
                  technicalReferenceVersion: TECHNICAL_REFERENCE_VERSION,
                  attestedTerms: true,
                  actorId: userId,
                  actorType: 'HUMAN',
                  idempotencyKey: dto.idempotencyKey,
                },
              });
          } catch (error) {
            if (
              error instanceof Prisma.PrismaClientKnownRequestError &&
              error.code === 'P2002'
            ) {
              throw new ConflictException(
                'La declaración se registró en paralelo. Recarga antes de intentarlo de nuevo.',
              );
            }
            throw error;
          }

          await this.audit.log(
            {
              tenantId: context.tenantId,
              userId,
              action:
                captureStage === 'BEFORE_BILLING_ISSUE'
                  ? 'ELECTRONIC_INVOICE_PAYMENT_TERMS_CAPTURED_PRE_ISSUE'
                  : 'ELECTRONIC_INVOICE_PAYMENT_TERMS_DECLARED',
              entityType: 'ElectronicInvoicePaymentDeclaration',
              entityId: declaration.id,
              metadata: {
                billingInvoiceId: invoiceId,
                revision: declaration.revision,
                paymentForm: declaration.paymentForm,
                paymentDueDate: dto.paymentDueDate ?? null,
                paymentMeans: declaration.paymentMeans,
                source,
                captureStage,
                legalReference: LEGAL_REFERENCE,
                attestedTermsAtSale: declaration.attestedTerms,
              },
            },
            prisma,
          );

          return this.toResponse(declaration, false);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (
        error instanceof PrismaNamespace.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          'La declaración cambió en paralelo. Recarga la preparación y vuelve a confirmar las condiciones.',
        );
      }
      throw error;
    }
  }

  private parseDueDate(dto: RecordFiscalPaymentTermsDto): Date | null {
    const dateValue = dto.paymentDueDate ?? undefined;
    if (dto.paymentForm === 'CREDITO' && !dateValue) {
      throw new BadRequestException(
        'Para una operación a crédito debes declarar el plazo mediante su fecha de vencimiento acordada.',
      );
    }
    if (dto.paymentForm === 'CONTADO' && dateValue) {
      throw new BadRequestException(
        'Una declaración de contado no debe incluir fecha de vencimiento.',
      );
    }
    if (!dateValue) return null;

    const parsed = new Date(`${dateValue}T00:00:00.000Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(dateValue) ||
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== dateValue
    ) {
      throw new BadRequestException('La fecha debe tener formato AAAA-MM-DD.');
    }
    return parsed;
  }

  private parsePaymentMeans(dto: RecordFiscalPaymentTermsDto): {
    paymentMeans: FiscalPaymentMeansDeclaration | null;
    otherPaymentMeansDescription: string | null;
  } {
    const paymentMeans = dto.paymentMeans ?? null;
    const otherPaymentMeansDescription =
      typeof dto.otherPaymentMeansDescription === 'string'
        ? dto.otherPaymentMeansDescription.trim() || null
        : null;

    if (
      paymentMeans !== null &&
      !FISCAL_PAYMENT_MEANS_DECLARATION_VALUES.includes(paymentMeans)
    ) {
      throw new BadRequestException('Seleccione un medio de pago válido.');
    }
    if (
      otherPaymentMeansDescription &&
      otherPaymentMeansDescription.length > 250
    ) {
      throw new BadRequestException(
        'La descripción del otro medio de pago supera el máximo permitido.',
      );
    }

    if (dto.paymentForm === 'CONTADO') {
      if (!paymentMeans) {
        throw new BadRequestException(
          'Para una operación de contado debe declararse el medio acordado por las partes.',
        );
      }
      if (paymentMeans === 'OTHER' && !otherPaymentMeansDescription) {
        throw new BadRequestException(
          'Describa el otro medio de pago declarado.',
        );
      }
      if (paymentMeans !== 'OTHER' && otherPaymentMeansDescription) {
        throw new BadRequestException(
          'La descripción adicional solo aplica cuando se selecciona otro medio de pago.',
        );
      }
      return { paymentMeans, otherPaymentMeansDescription };
    }

    if (paymentMeans || otherPaymentMeansDescription) {
      throw new BadRequestException(
        'El medio de pago solo se captura cuando la forma declarada es de contado.',
      );
    }
    return { paymentMeans: null, otherPaymentMeansDescription: null };
  }

  private isSameRequest(
    stored: StoredDeclaration,
    userId: string,
    invoiceId: string,
    dto: RecordFiscalPaymentTermsDto,
    paymentDueDate: Date | null,
    source: DeclarationSource,
  ) {
    const meansDeclaration = this.parsePaymentMeans(dto);
    return (
      stored.actorId === userId &&
      stored.billingInvoiceId === invoiceId &&
      stored.paymentForm === dto.paymentForm &&
      stored.paymentDueDate?.toISOString().slice(0, 10) ===
        paymentDueDate?.toISOString().slice(0, 10) &&
      stored.paymentMeans === meansDeclaration.paymentMeans &&
      stored.otherPaymentMeansDescription ===
        meansDeclaration.otherPaymentMeansDescription &&
      stored.revision === dto.expectedRevision + 1 &&
      stored.attestedTerms === true &&
      stored.source === source &&
      stored.legalReference === LEGAL_REFERENCE &&
      stored.technicalReferenceVersion === TECHNICAL_REFERENCE_VERSION
    );
  }

  private toResponse(
    declaration: StoredDeclaration,
    replayed: boolean,
  ): RecordedFiscalPaymentTerms {
    const paymentMeans = declaration.paymentMeans;
    if (!isFiscalPaymentMeansDeclaration(paymentMeans)) {
      throw new Error(
        'Stored fiscal payment means violates its database constraint.',
      );
    }
    if (
      (declaration.paymentForm !== 'CONTADO' &&
        declaration.paymentForm !== 'CREDITO') ||
      (declaration.source !== POST_ISSUE_DECLARATION_SOURCE &&
        declaration.source !== PRE_ISSUE_DECLARATION_SOURCE) ||
      declaration.legalReference !== LEGAL_REFERENCE ||
      declaration.technicalReferenceVersion !== TECHNICAL_REFERENCE_VERSION ||
      declaration.attestedTerms !== true ||
      declaration.actorType !== 'HUMAN'
    ) {
      throw new Error(
        'Stored fiscal payment declaration violates its database constraints.',
      );
    }

    return {
      id: declaration.id,
      billingInvoiceId: declaration.billingInvoiceId,
      revision: declaration.revision,
      paymentForm: declaration.paymentForm,
      paymentDueDate:
        declaration.paymentDueDate?.toISOString().slice(0, 10) ?? null,
      paymentMeans,
      otherPaymentMeansDescription: declaration.otherPaymentMeansDescription,
      technicalPaymentMeansCode: null,
      source: declaration.source,
      captureStage:
        declaration.source === PRE_ISSUE_DECLARATION_SOURCE
          ? 'BEFORE_BILLING_ISSUE'
          : 'AFTER_BILLING_ISSUE',
      legalReference: LEGAL_REFERENCE,
      technicalReferenceVersion: TECHNICAL_REFERENCE_VERSION,
      attestedTermsAtSale: true,
      actorType: 'HUMAN',
      declaredAt: declaration.createdAt.toISOString(),
      capturedAt: declaration.createdAt.toISOString(),
      idempotentReplay: replayed,
    };
  }
}
