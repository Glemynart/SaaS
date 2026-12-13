import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EstadoRangoNumeracionElectronica,
  Prisma,
  UserRole,
} from '@prisma/client';
import type {
  ElectronicInvoicePreparationDraftHistoryV1,
  ElectronicInvoicePreparationDraftReplacementReceiptV1,
  ElectronicInvoicePreparationDraftV3,
  PersistedElectronicInvoicePreparationDraftV1,
} from '@saas/types';
import { AuditService } from '../audit/audit.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { ElectronicInvoicePreflightService } from './electronic-invoice-preflight.service';
import type { ReplaceElectronicInvoicePreparationDraftDto } from './electronic-invoice-preparation.dto';
import { readIssuerTaxResponsibilityReferences } from './domain/tax-responsibility-references';
import {
  buildElectronicInvoicePreparationDraftV3,
  ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION,
  inspectFrozenBuyerFiscalLocation,
  type PreparationPaymentDeclarationSource,
  type PreparationSourceIntegrityIssue,
} from './domain/electronic-invoice-preparation-draft';
import type { FiscalDecimalV2 } from './domain/electronic-invoice-snapshot-v2';

export type PreparationEnvironment = 'HABILITACION' | 'PRODUCCION';

const persistedDraftSelect = {
  id: true,
  estado: true,
  createdAt: true,
  ambientePreparacion: true,
  versionBorradorPreparacion: true,
  hashOrigenPreparacion: true,
  hashContextoPreparacion: true,
  lineasBorradorEsperadas: true,
  lineas: { select: { id: true, productoSnapshot: true } },
  transmisiones: { select: { id: true }, take: 1 },
} as const;

const UNIT_CAPTURE_SOURCES = new Set([
  'PRODUCT_DEFAULT',
  'INVOICE_LINE_OVERRIDE',
  'NOT_SELECTED',
]);

function parseUnitCaptureSource(
  value: string | null,
): 'PRODUCT_DEFAULT' | 'INVOICE_LINE_OVERRIDE' | 'NOT_SELECTED' | null {
  return value && UNIT_CAPTURE_SOURCES.has(value)
    ? (value as 'PRODUCT_DEFAULT' | 'INVOICE_LINE_OVERRIDE' | 'NOT_SELECTED')
    : null;
}

@Injectable()
export class ElectronicInvoicePreparationService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly preflight: ElectronicInvoicePreflightService,
    private readonly audit: AuditService,
  ) {}

  async persistDraft(
    invoiceId: string,
    environmentInput: string | undefined,
  ): Promise<PersistedElectronicInvoicePreparationDraftV1> {
    const environment = this.parseEnvironment(environmentInput);

    try {
      return await this.tenantPrisma.execute(
        async (prisma, context) => {
          if (context.rol !== UserRole.ADMIN) {
            throw new ForbiddenException(
              'Se requiere rol ADMIN para guardar el borrador fiscal.',
            );
          }

          const [lockedInvoice] = await prisma.$queryRaw<{ id: string }[]>`
            SELECT "id" FROM "invoices"
             WHERE "id" = ${invoiceId} AND "tenantId" = ${context.tenantId}
             FOR UPDATE
          `;
          if (!lockedInvoice) {
            throw new NotFoundException('Factura origen no encontrada.');
          }

          const [current] = await prisma.$queryRaw<
            { currentDraftId: string; revision: number; version: number }[]
          >`
            SELECT "currentDraftId", "revision", "version"
              FROM "electronic_invoice_preparation_currents"
             WHERE "tenantId" = ${context.tenantId}
               AND "billingInvoiceId" = ${invoiceId}
               AND "environment" = ${environment}::"AmbienteEmisorElectronico"
             FOR UPDATE
          `;
          const draft = await this.buildDraft(invoiceId, environment);

          if (current) {
            const existing = await prisma.facturaElectronica.findFirst({
              where: {
                id: current.currentDraftId,
                tenantId: context.tenantId,
                billingInvoiceId: invoiceId,
              },
              select: persistedDraftSelect,
            });
            if (!existing) {
              throw new ConflictException(
                'El puntero de preparación no coincide con un borrador tenant-scoped; requiere conciliación.',
              );
            }
            return this.reusePersistedDraft(
              existing,
              draft,
              invoiceId,
              environment,
            );
          }

          const unmanaged = await prisma.facturaElectronica.findFirst({
            where: {
              tenantId: context.tenantId,
              billingInvoiceId: invoiceId,
              ambientePreparacion: environment,
              versionBorradorPreparacion:
                ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION,
            },
            select: { id: true },
          });
          if (unmanaged) {
            throw new ConflictException(
              'Existe un borrador persistido sin historial de ciclo de vida; requiere conciliación antes de crear otro.',
            );
          }

          this.assertDraftCanBePersisted(draft);
          const created = await this.createDraftAggregate(
            prisma,
            context.tenantId,
            invoiceId,
            environment,
            draft,
          );
          const auditEvent = await this.audit.log(
            {
              tenantId: context.tenantId,
              userId: context.userId,
              action: 'ELECTRONIC_INVOICE_PREPARATION_DRAFT_CREATED',
              entityType: 'FacturaElectronica',
              entityId: created.id,
              idempotencyKey: `preparation-draft:${invoiceId}:${environment}:${ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION}`,
              metadata: {
                billingInvoiceId: invoiceId,
                environment,
                version: ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION,
                billingSnapshotHash: draft.context.billingSnapshotHash,
                preparationHash: draft.context.sourceHash,
                status: 'BORRADOR',
                preparationStatus: 'INCOMPLETE',
                revision: 1,
                numberingConsumed: false,
                ledgerMutation: false,
                providerCall: false,
                transmissionCreated: false,
              },
            },
            prisma,
          );
          await prisma.electronicInvoicePreparationRevision.create({
            data: {
              tenantId: context.tenantId,
              billingInvoiceId: invoiceId,
              environment,
              revision: 1,
              draftId: created.id,
              action: 'CREATED',
              actorId: context.userId,
              auditEventId: auditEvent.id,
            },
          });
          await prisma.electronicInvoicePreparationCurrent.create({
            data: {
              tenantId: context.tenantId,
              billingInvoiceId: invoiceId,
              environment,
              currentDraftId: created.id,
              revision: 1,
              version: 1,
            },
          });

          return this.persistedDraftReceipt(
            created,
            draft,
            invoiceId,
            environment,
            'CREATED',
          );
        },
        // Keep the nested buildDraft reads on one database snapshot. Billing →
        // pointer locks serialize writers; if a replacement changed the pointer
        // after this transaction's snapshot, PostgreSQL aborts with a
        // serialization failure instead of returning an obsolete draft ID.
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    } catch (error) {
      if (isSerializationFailure(error)) {
        throw new ConflictException(
          'La preparación fiscal cambió durante la solicitud; vuelva a consultar antes de reintentar.',
        );
      }
      if (!isUniqueConstraintError(error)) throw error;
      return this.recoverUniqueDraftRace(invoiceId, environment);
    }
  }
  async readDraftHistory(
    invoiceId: string,
    environmentInput: string | undefined,
  ): Promise<ElectronicInvoicePreparationDraftHistoryV1> {
    const environment = this.parseEnvironment(environmentInput);
    return this.tenantPrisma.execute(async (prisma, context) => {
      if (context.rol !== UserRole.ADMIN) {
        throw new ForbiddenException(
          'Se requiere rol ADMIN para consultar el historial de preparación.',
        );
      }
      const invoice = await prisma.invoice.findFirst({
        where: { id: invoiceId, tenantId: context.tenantId },
        select: { id: true },
      });
      if (!invoice) {
        throw new NotFoundException('Factura origen no encontrada.');
      }
      const current =
        await prisma.electronicInvoicePreparationCurrent.findUnique({
          where: {
            tenantId_billingInvoiceId_environment: {
              tenantId: context.tenantId,
              billingInvoiceId: invoiceId,
              environment,
            },
          },
          select: { currentDraftId: true, revision: true },
        });
      const revisions =
        await prisma.electronicInvoicePreparationRevision.findMany({
          where: {
            tenantId: context.tenantId,
            billingInvoiceId: invoiceId,
            environment,
          },
          orderBy: { revision: 'asc' },
          select: {
            revision: true,
            draftId: true,
            previousDraftId: true,
            action: true,
            actorId: true,
            reason: true,
            createdAt: true,
          },
        });
      const activeDraft = current
        ? await prisma.facturaElectronica.findFirst({
            where: {
              id: current.currentDraftId,
              tenantId: context.tenantId,
              billingInvoiceId: invoiceId,
            },
            select: {
              id: true,
              estado: true,
              ambientePreparacion: true,
              versionBorradorPreparacion: true,
              hashOrigenPreparacion: true,
              hashContextoPreparacion: true,
              lineasBorradorEsperadas: true,
              prefijo: true,
              numero: true,
              fechaEmision: true,
              rangoNumeracionId: true,
              cufe: true,
              lineas: { select: { id: true, productoSnapshot: true } },
              transmisiones: { select: { id: true }, take: 1 },
              transiciones: { select: { id: true }, take: 1 },
            },
          })
        : null;
      const replacementBlockers: ElectronicInvoicePreparationDraftHistoryV1['replacementBlockers'][number][] =
        [];
      if (!current) {
        replacementBlockers.push('NO_CURRENT_DRAFT');
        if (revisions.length > 0) {
          replacementBlockers.push('INCOMPLETE_LIFECYCLE');
        }
      } else if (!activeDraft) {
        replacementBlockers.push('INCOMPLETE_LIFECYCLE');
      } else {
        if (
          activeDraft.ambientePreparacion !== environment ||
          activeDraft.versionBorradorPreparacion !==
            ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION ||
          activeDraft.lineasBorradorEsperadas === null ||
          activeDraft.lineas.length !== activeDraft.lineasBorradorEsperadas ||
          !hasSafeDraftLineSnapshot(
            activeDraft.lineas,
            activeDraft.lineasBorradorEsperadas,
            activeDraft.hashOrigenPreparacion,
          ) ||
          !revisions.some(
            (event) =>
              event.draftId === current.currentDraftId &&
              event.revision === current.revision,
          )
        ) {
          replacementBlockers.push('INCOMPLETE_LIFECYCLE');
        }
        if (
          activeDraft.prefijo !== null ||
          activeDraft.numero !== null ||
          activeDraft.fechaEmision !== null ||
          activeDraft.rangoNumeracionId !== null ||
          activeDraft.cufe !== null
        ) {
          replacementBlockers.push('NUMBERING_PRESENT');
        }
        if (
          activeDraft.transmisiones.length > 0 ||
          activeDraft.transiciones.length > 0
        ) {
          replacementBlockers.push('TRANSMISSION_OR_TRANSITION_HISTORY');
        }
        if (activeDraft.estado !== 'BORRADOR') {
          replacementBlockers.push('NON_DRAFT_STATUS');
        }
      }
      return {
        contractVersion: 'electronic-invoice-preparation-draft-history/v1',
        billingInvoiceId: invoiceId,
        environment,
        currentDraftId: current?.currentDraftId ?? null,
        currentRevision: current?.revision ?? 0,
        canReplaceCurrent: replacementBlockers.length === 0,
        replacementBlockers,
        revisions: revisions.map((event) => ({
          revision: event.revision,
          draftId: event.draftId,
          previousDraftId: event.previousDraftId,
          action: parseRevisionAction(event.action),
          actorId: event.actorId,
          reason: event.reason,
          createdAt: event.createdAt.toISOString(),
          isCurrent: event.draftId === current?.currentDraftId,
        })),
      };
    });
  }

  async replaceDraft(
    invoiceId: string,
    environmentInput: string | undefined,
    dto: ReplaceElectronicInvoicePreparationDraftDto,
  ): Promise<ElectronicInvoicePreparationDraftReplacementReceiptV1> {
    const environment = this.parseEnvironment(environmentInput);
    const reason = typeof dto.reason === 'string' ? dto.reason.trim() : '';
    if (reason.length < 10 || reason.length > 500) {
      throw new BadRequestException(
        'El motivo debe tener entre 10 y 500 caracteres.',
      );
    }
    if (
      typeof dto.expectedCurrentDraftId !== 'string' ||
      dto.expectedCurrentDraftId.length === 0 ||
      dto.expectedCurrentDraftId.length > 120 ||
      !isUuid(dto.idempotencyKey)
    ) {
      throw new BadRequestException(
        'La identidad esperada o la clave de idempotencia no son válidas.',
      );
    }

    try {
      return await this.tenantPrisma.execute(
        async (prisma, context) => {
          if (context.rol !== UserRole.ADMIN) {
            throw new ForbiddenException(
              'Se requiere rol ADMIN para sustituir el borrador fiscal.',
            );
          }
          const [lockedInvoice] = await prisma.$queryRaw<{ id: string }[]>`
            SELECT "id" FROM "invoices"
             WHERE "id" = ${invoiceId} AND "tenantId" = ${context.tenantId}
             FOR UPDATE
          `;
          if (!lockedInvoice) {
            throw new NotFoundException('Factura origen no encontrada.');
          }

          const requestHash = createHash('sha256')
            .update(
              JSON.stringify({
                contractVersion:
                  'electronic-invoice-preparation-replacement/v1',
                tenantId: context.tenantId,
                actorId: context.userId,
                billingInvoiceId: invoiceId,
                environment,
                expectedCurrentDraftId: dto.expectedCurrentDraftId,
                reason,
              }),
            )
            .digest('hex');
          const priorRequest =
            await prisma.electronicInvoicePreparationRevision.findUnique({
              where: {
                tenantId_idempotencyKey: {
                  tenantId: context.tenantId,
                  idempotencyKey: dto.idempotencyKey,
                },
              },
              select: {
                tenantId: true,
                billingInvoiceId: true,
                environment: true,
                revision: true,
                draftId: true,
                previousDraftId: true,
                actorId: true,
                reason: true,
                requestHash: true,
                createdAt: true,
                action: true,
              },
            });
          if (priorRequest) {
            if (
              priorRequest.action !== 'REPLACED' ||
              priorRequest.requestHash?.trim() !== requestHash ||
              priorRequest.billingInvoiceId !== invoiceId ||
              priorRequest.environment !== environment
            ) {
              throw new ConflictException(
                'La clave de idempotencia ya fue utilizada para otra sustitución.',
              );
            }
            return this.replacementReceipt(priorRequest, 'REPLAYED');
          }

          const [lockedCurrent] = await prisma.$queryRaw<
            { currentDraftId: string; revision: number; version: number }[]
          >`
            SELECT "currentDraftId", "revision", "version"
              FROM "electronic_invoice_preparation_currents"
             WHERE "tenantId" = ${context.tenantId}
               AND "billingInvoiceId" = ${invoiceId}
               AND "environment" = ${environment}::"AmbienteEmisorElectronico"
             FOR UPDATE
          `;
          if (!lockedCurrent) {
            throw new ConflictException(
              'No existe un borrador actual que pueda sustituirse.',
            );
          }
          if (lockedCurrent.currentDraftId !== dto.expectedCurrentDraftId) {
            throw new ConflictException(
              'El borrador actual cambió; vuelva a consultar el historial antes de sustituirlo.',
            );
          }
          const activeDraft = await prisma.facturaElectronica.findFirst({
            where: {
              id: lockedCurrent.currentDraftId,
              tenantId: context.tenantId,
              billingInvoiceId: invoiceId,
            },
            select: {
              id: true,
              estado: true,
              ambientePreparacion: true,
              versionBorradorPreparacion: true,
              hashOrigenPreparacion: true,
              hashContextoPreparacion: true,
              lineasBorradorEsperadas: true,
              prefijo: true,
              numero: true,
              fechaEmision: true,
              rangoNumeracionId: true,
              cufe: true,
              lineas: { select: { id: true, productoSnapshot: true } },
              transmisiones: { select: { id: true }, take: 1 },
              transiciones: { select: { id: true }, take: 1 },
            },
          });
          assertSafeCurrentDraft(activeDraft, environment);

          // The new revision is rebuilt from the immutable Billing source and
          // current approved evidence. No old fiscal-treatment snapshot or
          // unresolved old draft reference is copied to the new aggregate.
          const draft = await this.buildDraft(invoiceId, environment, {
            replaceCurrentDraftId: activeDraft.id,
          });
          this.assertDraftCanBePersisted(draft);
          const created = await this.createDraftAggregate(
            prisma,
            context.tenantId,
            invoiceId,
            environment,
            draft,
          );
          const nextRevision = lockedCurrent.revision + 1;
          const auditEvent = await this.audit.log(
            {
              tenantId: context.tenantId,
              userId: context.userId,
              action: 'ELECTRONIC_INVOICE_PREPARATION_DRAFT_REPLACED',
              entityType: 'FacturaElectronica',
              entityId: created.id,
              idempotencyKey: `preparation-draft-replacement:${dto.idempotencyKey}`,
              metadata: {
                billingInvoiceId: invoiceId,
                environment,
                replacedDraftId: activeDraft.id,
                replacementDraftId: created.id,
                revision: nextRevision,
                reason,
                expectedCurrentDraftId: dto.expectedCurrentDraftId,
                numberingConsumed: false,
                ledgerMutation: false,
                providerCall: false,
                transmissionCreated: false,
              },
            },
            prisma,
          );
          await prisma.electronicInvoicePreparationRevision.create({
            data: {
              tenantId: context.tenantId,
              billingInvoiceId: invoiceId,
              environment,
              revision: nextRevision,
              draftId: created.id,
              previousDraftId: activeDraft.id,
              action: 'REPLACED',
              actorId: context.userId,
              reason,
              idempotencyKey: dto.idempotencyKey,
              requestHash,
              auditEventId: auditEvent.id,
            },
          });
          const changed =
            await prisma.electronicInvoicePreparationCurrent.updateMany({
              where: {
                tenantId: context.tenantId,
                billingInvoiceId: invoiceId,
                environment,
                currentDraftId: activeDraft.id,
                revision: lockedCurrent.revision,
                version: lockedCurrent.version,
              },
              data: {
                currentDraftId: created.id,
                revision: nextRevision,
                version: lockedCurrent.version + 1,
              },
            });
          if (changed.count !== 1) {
            throw new ConflictException(
              'La revisión actual cambió durante la sustitución; no se guardaron cambios parciales.',
            );
          }
          return this.replacementReceipt(
            {
              billingInvoiceId: invoiceId,
              environment,
              revision: nextRevision,
              draftId: created.id,
              previousDraftId: activeDraft.id,
              actorId: context.userId,
              reason,
              createdAt: created.createdAt,
              action: 'REPLACED',
            },
            'CREATED',
          );
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return this.recoverReplacementIdempotency(
          invoiceId,
          environment,
          dto.idempotencyKey,
        );
      }
      if (isSerializationFailure(error)) {
        throw new ConflictException(
          'La revisión cambió de forma concurrente; vuelva a consultar antes de intentar otra sustitución.',
        );
      }
      throw error;
    }
  }
  async buildDraft(
    invoiceId: string,
    environmentInput: string | undefined,
    options: { replaceCurrentDraftId?: string } = {},
  ) {
    const environment = this.parseEnvironment(environmentInput);

    return this.tenantPrisma.execute(
      async (prisma, context) => {
        if (context.rol !== UserRole.ADMIN) {
          throw new ForbiddenException(
            'Se requiere rol ADMIN para preparar el borrador fiscal.',
          );
        }

        const tenant = await prisma.tenant.findFirst({
          where: { id: context.tenantId, activo: true },
          select: {
            id: true,
            razonSocial: true,
            nombre: true,
            nit: true,
            digitoVerif: true,
            electronicInvoiceIssuerLocation: {
              select: {
                direccion: true,
                municipioId: true,
                municipioCodigo: true,
                municipioNombre: true,
                departamento: true,
                catalogId: true,
                catalogVersion: true,
              },
            },
          },
        });
        if (!tenant) {
          throw new NotFoundException('Empresa no encontrada.');
        }

        const invoice = await prisma.invoice.findFirst({
          where: { id: invoiceId, tenantId: context.tenantId },
          select: {
            id: true,
            tenantId: true,
            numero: true,
            status: true,
            fechaEmision: true,
            fechaVencimiento: true,
            subtotal: true,
            impuestos: true,
            total: true,
            customerId: true,
            terceroId: true,
            customerRazonSocialSnapshot: true,
            customerNitSnapshot: true,
            terceroRazonSocialSnapshot: true,
            terceroTipoDocumentoSnapshot: true,
            terceroTipoPersonaSnapshot: true,
            terceroNumeroDocumentoSnapshot: true,
            terceroDigitoVerificacionSnapshot: true,
            terceroDireccionFiscalSnapshot: true,
            terceroMunicipioFiscalIdSnapshot: true,
            terceroMunicipioFiscalCodigoDaneSnapshot: true,
            terceroMunicipioFiscalNombreSnapshot: true,
            terceroDepartamentoFiscalCodigoDaneSnapshot: true,
            terceroDepartamentoFiscalSnapshot: true,
            terceroCatalogoMunicipioFiscalIdSnapshot: true,
            terceroCatalogoMunicipioFiscalVersionSnapshot: true,
            terceroUbicacionFiscalOrigenSnapshot: true,
            terceroUbicacionFiscalCapturadaEnSnapshot: true,
            items: {
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              select: {
                id: true,
                productServiceId: true,
                descripcion: true,
                cantidad: true,
                valorUnitario: true,
                subtotal: true,
                porcentajeImpuesto: true,
                valorImpuesto: true,
                unidadComercialSnapshot: true,
                unidadComercialSource: true,
                unidadComercialCapturedAt: true,
                fiscalUnitCandidateSnapshot: true,
                fiscalUnitSelectionSource: true,
                fiscalUnitCapturedAt: true,
                productServiceReferenceSnapshot: true,
                productServiceReferenceSelectionSource: true,
                productServiceReferenceCapturedAt: true,
              },
            },
          },
        });
        if (!invoice || invoice.tenantId !== context.tenantId) {
          throw new NotFoundException('Factura origen no encontrada.');
        }

        // Nested execute reuses this tenant transaction, so preflight and draft
        // read the same repeatable-read snapshot without duplicating its rules.
        const preflight = await this.preflight.evaluateBillingInvoice(
          invoice.id,
        );
        const [profile, customer, thirdParty, paymentDeclaration] =
          await Promise.all([
            prisma.perfilEmisorElectronico.findFirst({
              where: {
                tenantId: context.tenantId,
                ambiente: environment,
              },
              select: {
                id: true,
                ambiente: true,
                responsabilidadesTributarias: true,
                responsabilidadesTributariasReferencias: true,
                zonaHorariaFiscal: true,
                rangos: {
                  where: { estado: EstadoRangoNumeracionElectronica.ACTIVO },
                  select: { id: true },
                },
              },
            }),
            prisma.customer.findFirst({
              where: { id: invoice.customerId, tenantId: context.tenantId },
              select: {
                id: true,
                razonSocial: true,
                nit: true,
                direccion: true,
                status: true,
              },
            }),
            invoice.terceroId
              ? prisma.tercero.findFirst({
                  where: { id: invoice.terceroId, tenantId: context.tenantId },
                  select: {
                    id: true,
                    razonSocial: true,
                    nombreComercial: true,
                    tipoDocumento: true,
                    numeroDocumento: true,
                    digitoVerificacion: true,
                    tipoPersona: true,
                    primerNombre: true,
                    segundoNombre: true,
                    primerApellido: true,
                    segundoApellido: true,
                    direccion: true,
                    direccionFiscal: true,
                    municipioFiscalId: true,
                    municipioFiscalCodigoDane: true,
                    municipioFiscalNombre: true,
                    departamentoFiscalCodigoDane: true,
                    departamentoFiscal: true,
                    catalogoMunicipioFiscalId: true,
                    catalogoMunicipioFiscalVersion: true,
                    ubicacionFiscalCapturadaEn: true,
                    municipio: {
                      select: {
                        id: true,
                        codigo: true,
                        nombre: true,
                        departamento: true,
                      },
                    },
                  },
                })
              : Promise.resolve(null),
            prisma.electronicInvoicePaymentDeclaration.findFirst({
              where: {
                tenantId: context.tenantId,
                billingInvoiceId: invoice.id,
              },
              orderBy: { revision: 'desc' },
              select: {
                id: true,
                revision: true,
                paymentForm: true,
                paymentDueDate: true,
                paymentMeans: true,
                otherPaymentMeansDescription: true,
                source: true,
                legalReference: true,
                technicalReferenceVersion: true,
                attestedTerms: true,
                actorType: true,
                createdAt: true,
              },
            }),
          ]);

        const sourceIntegrityIssues: PreparationSourceIntegrityIssue[] = [];
        if (!customer) {
          sourceIntegrityIssues.push({
            code: 'CUSTOMER_MASTER_NOT_FOUND_IN_TENANT',
            path: 'buyer.currentMasterSuggestions.customer',
          });
        }
        if (invoice.terceroId && !thirdParty) {
          sourceIntegrityIssues.push({
            code: 'THIRD_PARTY_MASTER_NOT_FOUND_IN_TENANT',
            path: 'buyer.currentMasterSuggestions.thirdParty',
          });
        }
        if (customer) {
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.customer.legalName',
            invoice.customerRazonSocialSnapshot,
            customer.razonSocial,
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.customer.taxId',
            invoice.customerNitSnapshot,
            customer.nit,
          );
        }
        if (thirdParty) {
          const currentThirdPartyName =
            thirdParty.razonSocial ??
            [
              thirdParty.primerNombre,
              thirdParty.segundoNombre,
              thirdParty.primerApellido,
              thirdParty.segundoApellido,
            ]
              .filter(Boolean)
              .join(' ');
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.legalName',
            invoice.terceroRazonSocialSnapshot,
            currentThirdPartyName,
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.documentType',
            invoice.terceroTipoDocumentoSnapshot,
            thirdParty.tipoDocumento,
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.personType',
            invoice.terceroTipoPersonaSnapshot,
            thirdParty.tipoPersona,
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.documentNumber',
            invoice.terceroNumeroDocumentoSnapshot,
            thirdParty.numeroDocumento,
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.verificationDigit',
            invoice.terceroDigitoVerificacionSnapshot,
            thirdParty.digitoVerificacion,
          );
        }
        const frozenFiscalLocationState = inspectFrozenBuyerFiscalLocation({
          thirdPartyFiscalAddressSnapshot:
            invoice.terceroDireccionFiscalSnapshot,
          thirdPartyFiscalMunicipalityIdSnapshot:
            invoice.terceroMunicipioFiscalIdSnapshot,
          thirdPartyFiscalMunicipalityDaneCodeSnapshot:
            invoice.terceroMunicipioFiscalCodigoDaneSnapshot,
          thirdPartyFiscalMunicipalityNameSnapshot:
            invoice.terceroMunicipioFiscalNombreSnapshot,
          thirdPartyFiscalDepartmentDaneCodeSnapshot:
            invoice.terceroDepartamentoFiscalCodigoDaneSnapshot,
          thirdPartyFiscalDepartmentNameSnapshot:
            invoice.terceroDepartamentoFiscalSnapshot,
          thirdPartyFiscalMunicipalityCatalogIdSnapshot:
            invoice.terceroCatalogoMunicipioFiscalIdSnapshot,
          thirdPartyFiscalMunicipalityCatalogVersionSnapshot:
            invoice.terceroCatalogoMunicipioFiscalVersionSnapshot,
          thirdPartyFiscalLocationSourceSnapshot:
            invoice.terceroUbicacionFiscalOrigenSnapshot,
          thirdPartyFiscalLocationCapturedAtSnapshot:
            invoice.terceroUbicacionFiscalCapturadaEnSnapshot?.toISOString() ??
            null,
        });
        if (frozenFiscalLocationState === 'INCONSISTENT') {
          sourceIntegrityIssues.push({
            code: 'BUYER_FISCAL_LOCATION_SNAPSHOT_INVALID',
            path: 'buyer.fiscalLocationSnapshot',
          });
        }
        if (frozenFiscalLocationState === 'CAPTURED' && thirdParty) {
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.address',
            invoice.terceroDireccionFiscalSnapshot,
            thirdParty.direccionFiscal,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.municipalityCode',
            invoice.terceroMunicipioFiscalCodigoDaneSnapshot,
            thirdParty.municipioFiscalCodigoDane,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.municipalityId',
            invoice.terceroMunicipioFiscalIdSnapshot,
            thirdParty.municipioFiscalId,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.municipalityName',
            invoice.terceroMunicipioFiscalNombreSnapshot,
            thirdParty.municipioFiscalNombre,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.departmentCode',
            invoice.terceroDepartamentoFiscalCodigoDaneSnapshot,
            thirdParty.departamentoFiscalCodigoDane,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.departmentName',
            invoice.terceroDepartamentoFiscalSnapshot,
            thirdParty.departamentoFiscal,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.catalogId',
            invoice.terceroCatalogoMunicipioFiscalIdSnapshot,
            thirdParty.catalogoMunicipioFiscalId,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.catalogVersion',
            invoice.terceroCatalogoMunicipioFiscalVersionSnapshot,
            thirdParty.catalogoMunicipioFiscalVersion,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
        }
        if (preflight.source.commercialStatus !== invoice.status) {
          sourceIntegrityIssues.push({
            code: 'BILLING_STATUS_CHANGED_DURING_PREPARATION',
            path: 'source.commercialStatus',
          });
        }

        const preparedAt = new Date();
        const draftInput = {
          tenantId: context.tenantId,
          environment,
          preparedAt,
          preflight,
          invoice: {
            id: invoice.id,
            tenantId: invoice.tenantId,
            number: invoice.numero,
            status: invoice.status,
            commercialIssuedAt: invoice.fechaEmision.toISOString(),
            commercialDueDate:
              invoice.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
            subtotal: invoice.subtotal.toFixed(2),
            taxes: invoice.impuestos.toFixed(2),
            total: invoice.total.toFixed(2),
            customerId: invoice.customerId,
            thirdPartyId: invoice.terceroId,
            customerLegalNameSnapshot: invoice.customerRazonSocialSnapshot,
            customerTaxIdSnapshot: invoice.customerNitSnapshot,
            thirdPartyLegalNameSnapshot: invoice.terceroRazonSocialSnapshot,
            thirdPartyDocumentTypeSnapshot:
              invoice.terceroTipoDocumentoSnapshot,
            thirdPartyPersonTypeSnapshot: invoice.terceroTipoPersonaSnapshot,
            thirdPartyDocumentNumberSnapshot:
              invoice.terceroNumeroDocumentoSnapshot,
            thirdPartyVerificationDigitSnapshot:
              invoice.terceroDigitoVerificacionSnapshot,
            thirdPartyFiscalAddressSnapshot:
              invoice.terceroDireccionFiscalSnapshot,
            thirdPartyFiscalMunicipalityIdSnapshot:
              invoice.terceroMunicipioFiscalIdSnapshot,
            thirdPartyFiscalMunicipalityDaneCodeSnapshot:
              invoice.terceroMunicipioFiscalCodigoDaneSnapshot,
            thirdPartyFiscalMunicipalityNameSnapshot:
              invoice.terceroMunicipioFiscalNombreSnapshot,
            thirdPartyFiscalDepartmentDaneCodeSnapshot:
              invoice.terceroDepartamentoFiscalCodigoDaneSnapshot,
            thirdPartyFiscalDepartmentNameSnapshot:
              invoice.terceroDepartamentoFiscalSnapshot,
            thirdPartyFiscalMunicipalityCatalogIdSnapshot:
              invoice.terceroCatalogoMunicipioFiscalIdSnapshot,
            thirdPartyFiscalMunicipalityCatalogVersionSnapshot:
              invoice.terceroCatalogoMunicipioFiscalVersionSnapshot,
            thirdPartyFiscalLocationSourceSnapshot:
              invoice.terceroUbicacionFiscalOrigenSnapshot,
            thirdPartyFiscalLocationCapturedAtSnapshot:
              invoice.terceroUbicacionFiscalCapturadaEnSnapshot?.toISOString() ??
              null,
            lines: invoice.items.map((item) => ({
              id: item.id,
              productServiceId: item.productServiceId,
              description: item.descripcion,
              commercialUnitSnapshot: item.unidadComercialSnapshot,
              commercialUnitSource: parseUnitCaptureSource(
                item.unidadComercialSource,
              ),
              commercialUnitCapturedAt: item.unidadComercialCapturedAt,
              fiscalUnitCandidateSnapshot: item.fiscalUnitCandidateSnapshot,
              fiscalUnitSelectionSource: parseUnitCaptureSource(
                item.fiscalUnitSelectionSource,
              ),
              fiscalUnitCapturedAt: item.fiscalUnitCapturedAt,
              ...(item.productServiceReferenceSnapshot !== null ||
              item.productServiceReferenceSelectionSource !== null ||
              item.productServiceReferenceCapturedAt !== null
                ? {
                    productServiceReferenceSnapshot:
                      item.productServiceReferenceSnapshot,
                    productServiceReferenceSelectionSource:
                      item.productServiceReferenceSelectionSource,
                    productServiceReferenceCapturedAt:
                      item.productServiceReferenceCapturedAt,
                  }
                : {}),
              quantity: item.cantidad.toFixed(3),
              unitPrice: item.valorUnitario.toFixed(2),
              subtotal: item.subtotal.toFixed(2),
              taxRate: item.porcentajeImpuesto?.toFixed(2) ?? null,
              taxes: item.valorImpuesto?.toFixed(2) ?? null,
            })),
          },
          tenant: {
            legalName: tenant.razonSocial,
            displayName: tenant.nombre,
            taxId: tenant.nit,
            verificationDigit: tenant.digitoVerif,
            address: tenant.electronicInvoiceIssuerLocation?.direccion ?? null,
            city:
              tenant.electronicInvoiceIssuerLocation?.municipioNombre ?? null,
            department:
              tenant.electronicInvoiceIssuerLocation?.departamento ?? null,
            municipality: tenant.electronicInvoiceIssuerLocation
              ? {
                  id: tenant.electronicInvoiceIssuerLocation.municipioId,
                  code: tenant.electronicInvoiceIssuerLocation.municipioCodigo,
                  name: tenant.electronicInvoiceIssuerLocation.municipioNombre,
                  department:
                    tenant.electronicInvoiceIssuerLocation.departamento,
                  catalogId: tenant.electronicInvoiceIssuerLocation.catalogId,
                  catalogVersion:
                    tenant.electronicInvoiceIssuerLocation.catalogVersion,
                }
              : null,
          },
          issuerProfile: profile
            ? {
                id: profile.id,
                environment,
                declaredTaxResponsibilities:
                  profile.responsabilidadesTributarias,
                taxResponsibilityReferences:
                  readIssuerTaxResponsibilityReferences(
                    profile.responsabilidadesTributariasReferencias,
                  ),
                activeNumberingRangeCount: profile.rangos.length,
                fiscalTimeZone: profile.zonaHorariaFiscal,
              }
            : null,
          customerMaster: customer
            ? {
                id: customer.id,
                legalName: customer.razonSocial,
                taxId: customer.nit,
                address: customer.direccion,
                status: customer.status,
              }
            : null,
          thirdPartyMaster: thirdParty
            ? {
                id: thirdParty.id,
                legalName: thirdParty.razonSocial,
                commercialName: thirdParty.nombreComercial,
                documentType: thirdParty.tipoDocumento,
                documentNumber: thirdParty.numeroDocumento,
                verificationDigit: thirdParty.digitoVerificacion,
                personType: thirdParty.tipoPersona,
                address: thirdParty.direccion,
                municipality: thirdParty.municipio
                  ? {
                      id: thirdParty.municipio.id,
                      code: thirdParty.municipio.codigo,
                      name: thirdParty.municipio.nombre,
                      department: thirdParty.municipio.departamento,
                    }
                  : null,
                fiscalLocation: {
                  address: thirdParty.direccionFiscal,
                  municipality:
                    thirdParty.municipioFiscalId &&
                    thirdParty.municipioFiscalCodigoDane &&
                    thirdParty.municipioFiscalNombre &&
                    thirdParty.departamentoFiscalCodigoDane &&
                    thirdParty.departamentoFiscal
                      ? {
                          id: thirdParty.municipioFiscalId,
                          daneCode: thirdParty.municipioFiscalCodigoDane,
                          name: thirdParty.municipioFiscalNombre,
                          departmentDaneCode:
                            thirdParty.departamentoFiscalCodigoDane,
                          departmentName: thirdParty.departamentoFiscal,
                        }
                      : null,
                  catalogId: thirdParty.catalogoMunicipioFiscalId,
                  catalogVersion: thirdParty.catalogoMunicipioFiscalVersion,
                  capturedAt:
                    thirdParty.ubicacionFiscalCapturadaEn?.toISOString() ??
                    null,
                },
              }
            : null,
          paymentDeclaration: paymentDeclaration
            ? {
                ...paymentDeclaration,
                paymentForm: paymentDeclaration.paymentForm as
                  | 'CONTADO'
                  | 'CREDITO',
                paymentMeans:
                  paymentDeclaration.paymentMeans as PreparationPaymentDeclarationSource['paymentMeans'],
                source:
                  paymentDeclaration.source as PreparationPaymentDeclarationSource['source'],
                captureStage:
                  paymentDeclaration.source ===
                  'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS'
                    ? ('BEFORE_BILLING_ISSUE' as const)
                    : ('AFTER_BILLING_ISSUE' as const),
                legalReference:
                  paymentDeclaration.legalReference as 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
                technicalReferenceVersion:
                  paymentDeclaration.technicalReferenceVersion as 'FEV_1.9',
                attestedTerms: paymentDeclaration.attestedTerms as true,
                actorType: paymentDeclaration.actorType as 'HUMAN',
              }
            : null,
          sourceIntegrityIssues,
        };
        const initialDraft =
          buildElectronicInvoicePreparationDraftV3(draftInput);
        if (
          !preflight.fiscal.conflicts.includes(
            'FISCAL_DOCUMENT_HISTORY_REQUIRES_REVIEW',
          )
        ) {
          return initialDraft;
        }

        // Re-evaluate only to recognize complete tagged drafts whose stable
        // Billing snapshot matches this projection. Same-environment reuse
        // also requires the contextual hash; another environment is independent.
        const currentPreflight = await this.preflight.evaluateBillingInvoice(
          invoice.id,
          {
            environment,
            billingSnapshotHash: initialDraft.context.billingSnapshotHash,
            preparationHash: initialDraft.context.sourceHash,
            replaceCurrentDraftId: options.replaceCurrentDraftId,
          },
        );
        return buildElectronicInvoicePreparationDraftV3({
          ...draftInput,
          preflight: currentPreflight,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private assertDraftCanBePersisted(
    draft: ElectronicInvoicePreparationDraftV3,
  ): void {
    if (
      draft.source.commercialStatus !== 'ISSUED' ||
      draft.eligibility.commercial.status !== 'ELIGIBLE' ||
      draft.eligibility.fiscal.status !== 'NO_CONFLICTS' ||
      draft.totals.currency.status !== 'RESOLVED' ||
      draft.totals.currency.reference.code !== 'COP'
    ) {
      throw new ConflictException(
        'La factura requiere revisión comercial o fiscal antes de guardar el borrador.',
      );
    }
  }

  private async createDraftAggregate(
    prisma: Prisma.TransactionClient,
    tenantId: string,
    invoiceId: string,
    environment: PreparationEnvironment,
    draft: ElectronicInvoicePreparationDraftV3,
  ) {
    if (draft.totals.currency.status !== 'RESOLVED') {
      throw new ConflictException(
        'La moneda del borrador debe estar resuelta antes de persistirlo.',
      );
    }

    const lineData = draft.lines.map((line) => {
      const quantity = line.quantity;
      const unitPrice = line.unitPrice;
      const subtotal = line.commercialAmounts.subtotal;
      const taxes = line.commercialAmounts.taxes;
      const taxRate = line.commercialAmounts.taxRate;
      if (
        !quantity ||
        !unitPrice ||
        !subtotal ||
        !taxes ||
        !taxRate ||
        !isZeroDiscountLine(quantity, unitPrice, subtotal)
      ) {
        throw new ConflictException(
          'La línea no conserva todos los importes comerciales necesarios para guardarse sin inferencias.',
        );
      }

      const subtotalValue = fiscalDecimalToPrisma(subtotal);
      const taxesValue = fiscalDecimalToPrisma(taxes);
      const unitResolution = line.references.unitOfMeasure;
      const resolvedUnit =
        unitResolution.status === 'RESOLVED'
          ? unitResolution.reference.code
          : null;

      return {
        ...(line.productServiceId
          ? {
              productService: {
                connect: {
                  id_tenantId: {
                    id: line.productServiceId,
                    tenantId,
                  },
                },
              },
            }
          : {}),
        descripcion: line.description,
        unidad: resolvedUnit,
        cantidad: fiscalDecimalToPrisma(quantity),
        valorUnitario: fiscalDecimalToPrisma(unitPrice),
        descuento: new Prisma.Decimal('0.00'),
        porcentajeImpuesto: fiscalDecimalToPrisma(taxRate),
        subtotal: subtotalValue,
        impuestos: taxesValue,
        total: subtotalValue.plus(taxesValue),
        productoSnapshot: toJsonInput({
          source: 'BILLING_FROZEN_LINE',
          sourceBillingLineId: line.sourceBillingLineId,
          sourceHash: draft.context.billingSnapshotHash,
          commercialUnit: line.unitSnapshots.commercial,
          fiscalUnitResolution: unitResolution,
          productServiceResolution: line.references.productService,
          taxClassificationResolution: line.references.taxClassification,
          taxRateIsClassification: false,
        }),
      };
    });
    if (lineData.length === 0) {
      throw new ConflictException(
        'No se puede guardar un borrador fiscal sin líneas comerciales.',
      );
    }

    const subtotal = requireFiscalTotal(draft.totals.subtotal);
    const taxes = requireFiscalTotal(draft.totals.taxes);
    const total = requireFiscalTotal(draft.totals.total);
    if (!subtotal.plus(taxes).eq(total)) {
      throw new ConflictException(
        'Los totales congelados de la factura interna no son consistentes.',
      );
    }

    // Use checked relation inputs for the aggregate. Prisma's unchecked create
    // shape is incompatible with nested line creation here; tenant IDs are
    // therefore enforced through compound relation connections instead of
    // mixing scalar foreign keys with nested writes.
    const data: Prisma.FacturaElectronicaCreateInput = {
      tenant: { connect: { id: tenantId } },
      billingInvoice: {
        connect: { id_tenantId: { id: invoiceId, tenantId } },
      },
      ambientePreparacion: environment,
      versionBorradorPreparacion: ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION,
      hashOrigenPreparacion: draft.context.billingSnapshotHash,
      hashContextoPreparacion: draft.context.sourceHash,
      lineasBorradorEsperadas: lineData.length,
      estado: 'BORRADOR',
      moneda: draft.totals.currency.reference.code,
      emisorSnapshot: toJsonInput(draft.issuer),
      adquirenteSnapshot: toJsonInput({
        authority: 'BILLING_FROZEN_SNAPSHOTS',
        commercialSnapshot: draft.buyer.commercialSnapshot,
        fiscalLocationSnapshot: draft.buyer.fiscalLocationSnapshot,
      }),
      fechaEmision: null,
      prefijo: null,
      numero: null,
      cufe: null,
      subtotal,
      impuestos: taxes,
      total,
      lineas: { create: lineData },
    };

    return prisma.facturaElectronica.create({
      data,
      select: {
        id: true,
        estado: true,
        createdAt: true,
        ambientePreparacion: true,
        versionBorradorPreparacion: true,
        hashOrigenPreparacion: true,
        hashContextoPreparacion: true,
        transmisiones: { select: { id: true }, take: 1 },
      },
    });
  }

  private replacementReceipt(
    event: {
      billingInvoiceId: string;
      environment: PreparationEnvironment;
      revision: number;
      draftId: string;
      previousDraftId: string | null;
      actorId: string | null;
      reason: string | null;
      createdAt: Date;
      action: string;
    },
    persistence: 'CREATED' | 'REPLAYED',
  ): ElectronicInvoicePreparationDraftReplacementReceiptV1 {
    if (
      event.action !== 'REPLACED' ||
      event.previousDraftId === null ||
      event.reason === null
    ) {
      throw new ConflictException(
        'El evento de sustitución no conserva su historial requerido.',
      );
    }
    return {
      contractVersion: 'electronic-invoice-preparation-draft-replacement/v1',
      billingInvoiceId: event.billingInvoiceId,
      environment: event.environment,
      id: event.draftId,
      replacedDraftId: event.previousDraftId,
      revision: event.revision,
      status: 'BORRADOR',
      reason: event.reason,
      createdAt: event.createdAt.toISOString(),
      persistence,
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      sideEffects: {
        ledgerEntriesCreated: false,
        numberingConsumed: false,
        transmissionsCreated: false,
        providerCalls: false,
      },
    };
  }

  private async recoverReplacementIdempotency(
    invoiceId: string,
    environment: PreparationEnvironment,
    idempotencyKey: string,
  ): Promise<ElectronicInvoicePreparationDraftReplacementReceiptV1> {
    return this.tenantPrisma.execute(async (prisma, context) => {
      if (context.rol !== UserRole.ADMIN) {
        throw new ForbiddenException(
          'Se requiere rol ADMIN para sustituir el borrador fiscal.',
        );
      }
      const event =
        await prisma.electronicInvoicePreparationRevision.findUnique({
          where: {
            tenantId_idempotencyKey: {
              tenantId: context.tenantId,
              idempotencyKey,
            },
          },
          select: {
            billingInvoiceId: true,
            environment: true,
            revision: true,
            draftId: true,
            previousDraftId: true,
            actorId: true,
            reason: true,
            requestHash: true,
            createdAt: true,
            action: true,
          },
        });
      if (
        !event ||
        event.action !== 'REPLACED' ||
        event.billingInvoiceId !== invoiceId ||
        event.environment !== environment
      ) {
        throw new ConflictException(
          'La solicitud concurrente no dejó un evento de sustitución recuperable; vuelva a consultar el historial.',
        );
      }
      const reason = event.reason?.trim() ?? '';
      const requestHash = createHash('sha256')
        .update(
          JSON.stringify({
            contractVersion: 'electronic-invoice-preparation-replacement/v1',
            tenantId: context.tenantId,
            actorId: context.userId,
            billingInvoiceId: invoiceId,
            environment,
            expectedCurrentDraftId: event.previousDraftId,
            reason,
          }),
        )
        .digest('hex');
      if (
        event.actorId !== context.userId ||
        event.requestHash?.trim() !== requestHash
      ) {
        throw new ConflictException(
          'La clave de idempotencia ya fue utilizada para otra sustitución.',
        );
      }
      return this.replacementReceipt(event, 'REPLAYED');
    });
  }
  private parseEnvironment(value: string | undefined): PreparationEnvironment {
    if (value === 'HABILITACION' || value === 'PRODUCCION') return value;
    throw new BadRequestException(
      'El ambiente debe ser HABILITACION o PRODUCCION.',
    );
  }

  private async recoverUniqueDraftRace(
    invoiceId: string,
    environment: PreparationEnvironment,
  ): Promise<PersistedElectronicInvoicePreparationDraftV1> {
    try {
      return await this.tenantPrisma.execute(
        async (prisma, context) => {
          if (context.rol !== UserRole.ADMIN) {
            throw new ForbiddenException(
              'Se requiere rol ADMIN para guardar el borrador fiscal.',
            );
          }
          const [lockedInvoice] = await prisma.$queryRaw<{ id: string }[]>`
            SELECT "id" FROM "invoices"
             WHERE "id" = ${invoiceId} AND "tenantId" = ${context.tenantId}
             FOR UPDATE
          `;
          if (!lockedInvoice) {
            throw new NotFoundException('Factura origen no encontrada.');
          }
          const draft = await this.buildDraft(invoiceId, environment);
          const [current] = await prisma.$queryRaw<
            { currentDraftId: string }[]
          >`
            SELECT "currentDraftId"
              FROM "electronic_invoice_preparation_currents"
             WHERE "tenantId" = ${context.tenantId}
               AND "billingInvoiceId" = ${invoiceId}
               AND "environment" = ${environment}::"AmbienteEmisorElectronico"
             FOR UPDATE
          `;
          const existing = current
            ? await prisma.facturaElectronica.findFirst({
                where: {
                  id: current.currentDraftId,
                  tenantId: context.tenantId,
                  billingInvoiceId: invoiceId,
                },
                select: persistedDraftSelect,
              })
            : null;
          if (!existing) {
            throw new ConflictException(
              'La solicitud concurrente no dejó un borrador recuperable; vuelva a consultar antes de repetirla.',
            );
          }
          return this.reusePersistedDraft(
            existing,
            draft,
            invoiceId,
            environment,
          );
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    } catch (error) {
      if (isSerializationFailure(error)) {
        throw new ConflictException(
          'La preparación fiscal cambió durante la recuperación concurrente; vuelva a consultar antes de reintentar.',
        );
      }
      throw error;
    }
  }
  private reusePersistedDraft(
    existing: PersistedDraftRow,
    draft: ElectronicInvoicePreparationDraftV3,
    invoiceId: string,
    environment: PreparationEnvironment,
  ): PersistedElectronicInvoicePreparationDraftV1 {
    if (
      existing.versionBorradorPreparacion !==
        ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION ||
      existing.ambientePreparacion !== environment ||
      existing.estado !== 'BORRADOR' ||
      existing.transmisiones.length > 0
    ) {
      throw new ConflictException(
        'El documento fiscal existente requiere conciliación; no se sustituirá ni reabrirá automáticamente.',
      );
    }
    if (existing.hashOrigenPreparacion !== draft.context.billingSnapshotHash) {
      throw new ConflictException(
        'La fuente comercial difiere del snapshot persistido; el borrador no se sobrescribirá.',
      );
    }
    if (existing.hashContextoPreparacion !== draft.context.sourceHash) {
      throw new ConflictException(
        'El contexto fiscal de preparación cambió; el borrador existente no se actualizará automáticamente.',
      );
    }
    if (
      existing.lineasBorradorEsperadas !== draft.lines.length ||
      !hasExactPersistedDraftLineSet(
        existing.lineas,
        draft.lines.map((line) => line.sourceBillingLineId),
        draft.context.billingSnapshotHash,
      )
    ) {
      throw new ConflictException(
        'Las líneas congeladas del borrador persistido no coinciden con la factura; requiere conciliación.',
      );
    }
    return this.persistedDraftReceipt(
      existing,
      draft,
      invoiceId,
      environment,
      'REUSED',
    );
  }

  private persistedDraftReceipt(
    persisted: Pick<PersistedDraftRow, 'id' | 'createdAt'>,
    draft: ElectronicInvoicePreparationDraftV3,
    invoiceId: string,
    environment: PreparationEnvironment,
    persistence: 'CREATED' | 'REUSED',
  ): PersistedElectronicInvoicePreparationDraftV1 {
    return {
      contractVersion: 'electronic-invoice-persisted-preparation-draft/v1',
      id: persisted.id,
      billingInvoiceId: invoiceId,
      environment,
      status: 'BORRADOR',
      preparationStatus: 'INCOMPLETE',
      billingSnapshotHash: draft.context.billingSnapshotHash,
      preparationHash: draft.context.sourceHash,
      createdAt: persisted.createdAt.toISOString(),
      persistence,
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      sideEffects: {
        ledgerEntriesCreated: false,
        numberingConsumed: false,
        transmissionsCreated: false,
        providerCalls: false,
      },
    };
  }
}

function addFrozenBuyerMismatch(
  issues: PreparationSourceIntegrityIssue[],
  path: string,
  frozenValue: string | null,
  currentValue: string | null,
  code: PreparationSourceIntegrityIssue['code'] = 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT',
): void {
  if (
    frozenValue !== null &&
    frozenValue.trim().length > 0 &&
    frozenValue !== currentValue
  ) {
    issues.push({
      code,
      path,
    });
  }
}

type PersistedDraftRow = Readonly<{
  id: string;
  estado: string;
  createdAt: Date;
  ambientePreparacion: PreparationEnvironment | null;
  versionBorradorPreparacion: string | null;
  hashOrigenPreparacion: string | null;
  hashContextoPreparacion: string | null;
  lineasBorradorEsperadas: number | null;
  lineas: readonly {
    id: string;
    productoSnapshot: Prisma.JsonValue | null;
  }[];
  transmisiones: readonly { id: string }[];
}>;

function hasExactPersistedDraftLineSet(
  lines: readonly {
    id: string;
    productoSnapshot: Prisma.JsonValue | null;
  }[],
  expectedSourceLineIds: readonly (string | null)[],
  billingSnapshotHash: string,
): boolean {
  if (
    lines.length === 0 ||
    lines.length !== expectedSourceLineIds.length ||
    !/^[a-f0-9]{64}$/.test(billingSnapshotHash)
  ) {
    return false;
  }

  const expected = new Set(expectedSourceLineIds);
  if (
    expected.size !== expectedSourceLineIds.length ||
    expected.has(null) ||
    [...expected].some((id) => typeof id !== 'string' || id.length === 0)
  ) {
    return false;
  }

  const represented = new Set<string>();
  for (const line of lines) {
    const snapshot = line.productoSnapshot;
    if (
      snapshot === null ||
      typeof snapshot !== 'object' ||
      Array.isArray(snapshot) ||
      snapshot.source !== 'BILLING_FROZEN_LINE' ||
      snapshot.sourceHash !== billingSnapshotHash ||
      typeof snapshot.sourceBillingLineId !== 'string' ||
      !expected.has(snapshot.sourceBillingLineId) ||
      represented.has(snapshot.sourceBillingLineId)
    ) {
      return false;
    }
    represented.add(snapshot.sourceBillingLineId);
  }

  return represented.size === expected.size;
}

function fiscalDecimalToPrisma(value: FiscalDecimalV2): Prisma.Decimal {
  const coefficient = BigInt(value.coefficient);
  const negative = coefficient < 0n;
  const digits = (negative ? -coefficient : coefficient)
    .toString()
    .padStart(value.scale + 1, '0');
  const whole = value.scale ? digits.slice(0, -value.scale) : digits;
  const fraction = value.scale ? digits.slice(-value.scale) : '';
  return new Prisma.Decimal(
    `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`,
  );
}

function requireFiscalTotal(value: FiscalDecimalV2 | null): Prisma.Decimal {
  if (!value) {
    throw new ConflictException(
      'Los importes congelados no pueden representarse sin completar datos históricos.',
    );
  }
  return fiscalDecimalToPrisma(value);
}

function isZeroDiscountLine(
  quantity: FiscalDecimalV2,
  unitPrice: FiscalDecimalV2,
  subtotal: FiscalDecimalV2,
): boolean {
  if (quantity.scale > 3 || unitPrice.scale > 2 || subtotal.scale > 2) {
    return false;
  }
  const quantityMilli =
    BigInt(quantity.coefficient) * 10n ** BigInt(3 - quantity.scale);
  const unitPriceCents =
    BigInt(unitPrice.coefficient) * 10n ** BigInt(2 - unitPrice.scale);
  const subtotalCents =
    BigInt(subtotal.coefficient) * 10n ** BigInt(2 - subtotal.scale);
  const calculatedCents = (quantityMilli * unitPriceCents + 500n) / 1_000n;
  return calculatedCents === subtotalCents;
}

function toJsonInput(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function parseRevisionAction(
  value: string,
): 'BASELINE_IMPORTED' | 'CREATED' | 'REPLACED' {
  if (
    value === 'BASELINE_IMPORTED' ||
    value === 'CREATED' ||
    value === 'REPLACED'
  ) {
    return value;
  }
  throw new ConflictException(
    'El historial de preparación contiene una acción desconocida.',
  );
}

function assertSafeCurrentDraft(
  draft: {
    id: string;
    estado: string;
    ambientePreparacion: string | null;
    versionBorradorPreparacion: string | null;
    hashOrigenPreparacion: string | null;
    hashContextoPreparacion: string | null;
    lineasBorradorEsperadas: number | null;
    prefijo: string | null;
    numero: number | null;
    fechaEmision: Date | null;
    rangoNumeracionId: string | null;
    cufe: string | null;
    lineas: readonly {
      id: string;
      productoSnapshot: Prisma.JsonValue | null;
    }[];
    transmisiones: readonly { id: string }[];
    transiciones: readonly { id: string }[];
  } | null,
  environment: PreparationEnvironment,
): asserts draft is NonNullable<typeof draft> {
  if (
    !draft ||
    draft.ambientePreparacion !== environment ||
    draft.versionBorradorPreparacion !==
      ELECTRONIC_INVOICE_PREPARATION_DRAFT_VERSION ||
    draft.lineasBorradorEsperadas === null ||
    draft.lineas.length !== draft.lineasBorradorEsperadas ||
    !hasSafeDraftLineSnapshot(
      draft.lineas,
      draft.lineasBorradorEsperadas,
      draft.hashOrigenPreparacion,
    ) ||
    !isSha256(draft.hashContextoPreparacion)
  ) {
    throw new ConflictException(
      'El borrador actual no conserva un ciclo de vida completo para ser sustituido.',
    );
  }
  if (
    draft.prefijo !== null ||
    draft.numero !== null ||
    draft.fechaEmision !== null ||
    draft.rangoNumeracionId !== null ||
    draft.cufe !== null
  ) {
    throw new ConflictException(
      'Un borrador con numeración o referencia fiscal final no puede sustituirse.',
    );
  }
  if (draft.transmisiones.length > 0 || draft.transiciones.length > 0) {
    throw new ConflictException(
      'El historial de transmisión o transición requiere conciliación y bloquea la sustitución.',
    );
  }
  if (draft.estado !== 'BORRADOR') {
    throw new ConflictException(
      'Un documento fiscal que dejó BORRADOR no puede reabrirse ni sustituirse.',
    );
  }
}

function hasSafeDraftLineSnapshot(
  lines: readonly {
    id: string;
    productoSnapshot: Prisma.JsonValue | null;
  }[],
  expectedCount: number,
  sourceHash: string | null,
): boolean {
  if (
    expectedCount <= 0 ||
    lines.length !== expectedCount ||
    !isSha256(sourceHash)
  ) {
    return false;
  }
  const sourceIds = new Set<string>();
  for (const line of lines) {
    const snapshot = line.productoSnapshot;
    if (
      !snapshot ||
      typeof snapshot !== 'object' ||
      Array.isArray(snapshot) ||
      snapshot.source !== 'BILLING_FROZEN_LINE' ||
      snapshot.sourceHash !== sourceHash ||
      typeof snapshot.sourceBillingLineId !== 'string' ||
      snapshot.sourceBillingLineId.trim().length === 0 ||
      sourceIds.has(snapshot.sourceBillingLineId)
    ) {
      return false;
    }
    sourceIds.add(snapshot.sourceBillingLineId);
  }
  return sourceIds.size === expectedCount;
}

function isSha256(value: string | null): boolean {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function isSerializationFailure(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (error.code === 'P2034') return true;
  // Raw SELECT ... FOR UPDATE conflicts surface as P2010 with PostgreSQL's
  // SQLSTATE in meta.code, rather than Prisma's usual P2034 transaction code.
  return error.code === 'P2010' && error.meta?.code === '40001';
}

function isUniqueConstraintError(
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }
  const target = error.meta?.target;
  return (
    target === 'electronic_invoice_preparation_currents_pkey' ||
    target === 'electronic_invoice_preparation_revisions_idempotency_key' ||
    target === 'electronic_invoice_preparation_revisions_revision_key' ||
    target === 'electronic_invoice_preparation_revisions_audit_event_key' ||
    target === 'facturas_electronicas_preparation_draft_identity_key' ||
    (Array.isArray(target) &&
      target.length === 3 &&
      target.includes('tenantId') &&
      target.includes('billingInvoiceId') &&
      target.includes('ambientePreparacion'))
  );
}
