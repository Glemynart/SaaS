import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EstadoFacturaElectronica,
  EstadoResultadoIntentoFacturaElectronica,
  Prisma,
  TipoIntentoFacturaElectronica,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../storage/storage.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import type {
  ElectronicInvoiceProviderPort,
  ElectronicInvoiceProviderOutcome,
  ElectronicInvoiceReconciliation,
  ElectronicInvoiceSubmission,
} from './provider/electronic-invoice-provider.port';
import { ElectronicInvoiceProviderNotSentError } from './provider/electronic-invoice-provider.port';
import { transitionElectronicInvoice } from './domain/electronic-invoice';

const MAX_EVIDENCE_BYTES = 20 * 1024 * 1024;
const MAX_MANIFEST_EVIDENCE_ARTIFACTS = 10;
const MAX_CANONICAL_PAYLOAD_BYTES = 5 * 1024 * 1024;
const PROVIDER_DOCUMENT_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_EVIDENCE_TYPES = new Set([
  'application/json',
  'application/pdf',
  'application/xml',
  'application/octet-stream',
  'text/xml',
]);

export type RegisterTransmissionInput = Readonly<{
  invoiceId: string;
  eventId: string;
  payloadVersion: string;
  canonicalPayload: string;
  providerId: string;
  contractVersion: string;
}>;

export type StartTransmissionAttemptInput = Readonly<{
  transmissionId: string;
  type: TipoIntentoFacturaElectronica;
  providerIdentity?: Readonly<{
    providerId: string;
    contractVersion: string;
  }>;
}>;

export type StartedTransmissionAttempt = Readonly<{
  attemptId: string;
  attemptNumber: number;
  type: TipoIntentoFacturaElectronica;
  providerId: string;
  contractVersion: string;
  submission?: ElectronicInvoiceSubmission;
  reconciliation?: ElectronicInvoiceReconciliation;
}>;

export type ExecuteProviderAttemptInput = Readonly<{
  transmissionId: string;
  type: TipoIntentoFacturaElectronica;
  provider: ElectronicInvoiceProviderPort;
}>;

/** Bytes must come from a separately reviewed, fixed-origin downloader. */
export type ProviderManifestEvidenceArtifact = Readonly<{
  artifactId: string;
  type: string;
  fileName: string;
  contentType: string;
  bytes: Buffer;
}>;

export type RecordProviderManifestEvidenceInput = Readonly<{
  transmissionId: string;
  attemptId: string;
  documentUuid: string;
  artifacts: readonly ProviderManifestEvidenceArtifact[];
}>;

const RECENT_TRANSMISSIONS_LIMIT = 50;

@Injectable()
export class ElectronicInvoiceTransmissionService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  /**
   * Returns a minimal, tenant-scoped operational view. Provider payloads,
   * idempotency keys, storage paths, and raw evidence are never exposed.
   */
  async listRecentTransmissions() {
    return this.tenantPrisma.execute(async (prisma, context) => {
      const transmissions = await prisma.facturaElectronicaTransmision.findMany(
        {
          where: { tenantId: context.tenantId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: RECENT_TRANSMISSIONS_LIMIT,
          select: {
            id: true,
            createdAt: true,
            providerId: true,
            contractVersion: true,
            facturaElectronica: {
              select: {
                estado: true,
                prefijo: true,
                numero: true,
                fechaEmision: true,
              },
            },
            intentos: {
              orderBy: [{ numeroIntento: 'desc' }, { iniciadoEn: 'desc' }],
              take: 1,
              select: {
                numeroIntento: true,
                tipo: true,
                iniciadoEn: true,
                resultado: {
                  select: {
                    estado: true,
                    codigoError: true,
                    finalizadoEn: true,
                  },
                },
              },
            },
          },
        },
      );

      return {
        items: transmissions.map((transmission) => {
          const latestAttempt = transmission.intentos[0];
          return {
            id: transmission.id,
            createdAt: transmission.createdAt.toISOString(),
            providerId: transmission.providerId,
            contractVersion: transmission.contractVersion,
            invoice: {
              status: transmission.facturaElectronica.estado,
              prefix: transmission.facturaElectronica.prefijo,
              number: transmission.facturaElectronica.numero,
              issuedAt:
                transmission.facturaElectronica.fechaEmision?.toISOString() ??
                null,
            },
            latestAttempt: latestAttempt
              ? {
                  number: latestAttempt.numeroIntento,
                  type: latestAttempt.tipo,
                  startedAt: latestAttempt.iniciadoEn.toISOString(),
                  result: latestAttempt.resultado
                    ? {
                        status: latestAttempt.resultado.estado,
                        errorCode: latestAttempt.resultado.codigoError,
                        finishedAt:
                          latestAttempt.resultado.finalizadoEn.toISOString(),
                      }
                    : null,
                }
              : null,
          };
        }),
      };
    });
  }

  /**
   * Persists the stable event identity before any provider request. The caller
   * supplies the already-numbered invoice and canonical payload; this method
   * never allocates a number or transmits a document.
   */
  async registerTransmission(input: RegisterTransmissionInput) {
    const canonicalPayload = input.canonicalPayload;
    const eventId = input.eventId.trim();
    const payloadVersion = input.payloadVersion.trim();
    const providerId = input.providerId.trim();
    const contractVersion = input.contractVersion.trim();
    if (
      !input.invoiceId.trim() ||
      !eventId ||
      eventId.length > 120 ||
      !payloadVersion ||
      payloadVersion.length > 40 ||
      !providerId ||
      providerId.length > 80 ||
      !contractVersion ||
      contractVersion.length > 80 ||
      !canonicalPayload.trim() ||
      Buffer.byteLength(canonicalPayload, 'utf8') > MAX_CANONICAL_PAYLOAD_BYTES
    ) {
      throw new BadRequestException(
        'La identidad y el payload de transmisión no son válidos.',
      );
    }
    let parsedPayload: unknown;
    try {
      parsedPayload = JSON.parse(canonicalPayload);
    } catch {
      throw new BadRequestException(
        'El payload canónico de transmisión debe ser JSON válido.',
      );
    }
    if (
      parsedPayload === null ||
      typeof parsedPayload !== 'object' ||
      Array.isArray(parsedPayload)
    ) {
      throw new BadRequestException(
        'El payload canónico de transmisión debe ser un objeto JSON.',
      );
    }
    const payloadHash = sha256(canonicalPayload);

    return this.tenantPrisma
      .execute(async (prisma, context) => {
        const idempotencyKey = sha256(
          [context.tenantId, input.invoiceId, eventId, payloadHash].join(
            '\u0000',
          ),
        );
        const existing = await prisma.facturaElectronicaTransmision.findFirst({
          where: {
            tenantId: context.tenantId,
            facturaElectronicaId: input.invoiceId,
            eventoId: eventId,
          },
        });
        if (existing) {
          assertSameTransmission(existing, {
            idempotencyKey,
            payloadHash,
            payloadVersion,
            canonicalPayload,
            providerId,
            contractVersion,
          });
          return existing;
        }

        const invoice = await prisma.facturaElectronica.findFirst({
          where: { id: input.invoiceId, tenantId: context.tenantId },
          select: { id: true, estado: true, numero: true },
        });
        if (!invoice)
          throw new NotFoundException('Factura electrónica no encontrada.');
        if (
          invoice.estado !== EstadoFacturaElectronica.EN_COLA ||
          invoice.numero === null
        ) {
          throw new ConflictException(
            'Solo se puede registrar una transmisión para una factura numerada en cola.',
          );
        }

        const transmission = await prisma.facturaElectronicaTransmision.create({
          data: {
            id: randomUUID(),
            tenantId: context.tenantId,
            facturaElectronicaId: invoice.id,
            eventoId: eventId,
            claveIdempotencia: idempotencyKey,
            versionPayload: payloadVersion,
            hashPayload: payloadHash,
            payloadCanonico: canonicalPayload,
            providerId,
            contractVersion,
          },
        });
        await prisma.transicionFacturaElectronica.create({
          data: {
            id: randomUUID(),
            tenantId: context.tenantId,
            facturaElectronicaId: invoice.id,
            transmisionId: transmission.id,
            desde: null,
            hasta: EstadoFacturaElectronica.EN_COLA,
            evento: 'TRANSMISSION_REGISTERED',
            actorUserId: context.userId,
          },
        });
        await this.audit.log(
          {
            tenantId: context.tenantId,
            userId: context.userId,
            action: 'ELECTRONIC_INVOICE_TRANSMISSION_REGISTERED',
            entityType: 'FacturaElectronicaTransmision',
            entityId: transmission.id,
            metadata: {
              facturaElectronicaId: invoice.id,
              eventoId: eventId,
              payloadVersion,
              payloadHash,
              providerId,
              contractVersion,
            },
          },
          prisma,
        );
        return transmission;
      })
      .catch(async (error: unknown) => {
        if (
          !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          error.code !== 'P2002'
        ) {
          throw error;
        }
        return this.tenantPrisma.execute(async (prisma, context) => {
          const existing = await prisma.facturaElectronicaTransmision.findFirst(
            {
              where: {
                tenantId: context.tenantId,
                facturaElectronicaId: input.invoiceId,
                eventoId: eventId,
              },
            },
          );
          if (!existing) {
            throw new ConflictException(
              'La transmisión cambió mientras se registraba el evento.',
            );
          }
          assertSameTransmission(existing, {
            idempotencyKey: sha256(
              [context.tenantId, input.invoiceId, eventId, payloadHash].join(
                '\u0000',
              ),
            ),
            payloadHash,
            payloadVersion,
            canonicalPayload,
            providerId,
            contractVersion,
          });
          return existing;
        });
      });
  }

  /** Starts one durable attempt and returns the exact stored request for a worker. */
  async startAttempt(
    input: StartTransmissionAttemptInput,
  ): Promise<StartedTransmissionAttempt> {
    if (
      input.type !== TipoIntentoFacturaElectronica.ENVIO &&
      input.type !== TipoIntentoFacturaElectronica.CONCILIACION
    ) {
      throw new BadRequestException(
        'Tipo de intento de transmisión no válido.',
      );
    }
    return this.tenantPrisma.execute(async (prisma, context) => {
      const transmission = await prisma.facturaElectronicaTransmision.findFirst(
        {
          where: { id: input.transmissionId, tenantId: context.tenantId },
          include: {
            facturaElectronica: { select: { id: true, estado: true } },
            intentos: {
              orderBy: { numeroIntento: 'desc' },
              take: 1,
              include: { resultado: true },
            },
          },
        },
      );
      if (!transmission) {
        throw new NotFoundException(
          'Transmisión de factura electrónica no encontrada.',
        );
      }
      if (
        input.providerIdentity &&
        (transmission.providerId !== input.providerIdentity.providerId ||
          transmission.contractVersion !==
            input.providerIdentity.contractVersion)
      ) {
        throw new ConflictException(
          'El adaptador no coincide con el proveedor y contrato registrados.',
        );
      }

      const latestAttempt = transmission.intentos[0];
      if (
        input.type === TipoIntentoFacturaElectronica.ENVIO &&
        latestAttempt &&
        !latestAttempt.resultado
      ) {
        throw new ConflictException(
          'El intento anterior no tiene resultado; debe conciliarse antes de iniciar otro.',
        );
      }

      let currentStatus = transmission.facturaElectronica.estado;
      if (input.type === TipoIntentoFacturaElectronica.ENVIO) {
        if (
          currentStatus === EstadoFacturaElectronica.ERROR_TECNICO &&
          latestAttempt?.resultado?.estado ===
            EstadoResultadoIntentoFacturaElectronica.ERROR_TECNICO &&
          latestAttempt.resultado.receiptConfirmedAbsent
        ) {
          const queuedStatus = transitionElectronicInvoice(currentStatus, {
            type: 'RETRY_TECHNICAL',
            receiptConfirmedAbsent: true,
          });
          await this.changeInvoiceStatus(prisma, {
            tenantId: context.tenantId,
            invoiceId: transmission.facturaElectronicaId,
            transmissionId: transmission.id,
            attemptId: latestAttempt.id,
            from: currentStatus,
            to: queuedStatus,
            event: 'RETRY_TECHNICAL',
            actorUserId: context.userId,
          });
          currentStatus = queuedStatus;
        }
        if (currentStatus !== EstadoFacturaElectronica.EN_COLA) {
          throw new ConflictException(
            'Solo se puede enviar una factura en cola o reintentar un fallo confirmado como no recibido.',
          );
        }
      } else {
        if (
          currentStatus === EstadoFacturaElectronica.EN_TRANSMISION &&
          latestAttempt?.tipo === TipoIntentoFacturaElectronica.ENVIO &&
          !latestAttempt.resultado
        ) {
          const pendingStatus = transitionElectronicInvoice(currentStatus, {
            type: 'AMBIGUOUS_OUTCOME',
          });
          await this.changeInvoiceStatus(prisma, {
            tenantId: context.tenantId,
            invoiceId: transmission.facturaElectronicaId,
            transmissionId: transmission.id,
            attemptId: latestAttempt.id,
            from: currentStatus,
            to: pendingStatus,
            event: 'RECOVER_UNCONFIRMED_ATTEMPT',
            actorUserId: context.userId,
          });
          currentStatus = pendingStatus;
        }
        if (currentStatus !== EstadoFacturaElectronica.PENDIENTE_CONCILIACION) {
          throw new ConflictException(
            'Solo se puede conciliar una factura pendiente o recuperar un envío sin resultado.',
          );
        }
      }

      const nextAttemptNumber = transmission.ultimoIntento + 1;
      const sequenceUpdate =
        await prisma.facturaElectronicaTransmision.updateMany({
          where: {
            id: transmission.id,
            tenantId: context.tenantId,
            ultimoIntento: transmission.ultimoIntento,
          },
          data: { ultimoIntento: { increment: 1 } },
        });
      if (sequenceUpdate.count !== 1) {
        throw new ConflictException(
          'La transmisión cambió mientras se iniciaba el intento.',
        );
      }

      const attempt = await prisma.intentoFacturaElectronica.create({
        data: {
          id: randomUUID(),
          tenantId: context.tenantId,
          transmisionId: transmission.id,
          numeroIntento: nextAttemptNumber,
          tipo: input.type,
          providerId: transmission.providerId,
          contractVersion: transmission.contractVersion,
        },
      });

      const nextStatus =
        input.type === TipoIntentoFacturaElectronica.ENVIO
          ? transitionElectronicInvoice(currentStatus, {
              type: 'START_TRANSMISSION',
            })
          : currentStatus;
      await this.changeInvoiceStatus(prisma, {
        tenantId: context.tenantId,
        invoiceId: transmission.facturaElectronicaId,
        transmissionId: transmission.id,
        attemptId: attempt.id,
        from: currentStatus,
        to: nextStatus,
        event:
          input.type === TipoIntentoFacturaElectronica.ENVIO
            ? 'START_TRANSMISSION'
            : 'RECONCILIATION_STARTED',
        actorUserId: context.userId,
      });
      await this.audit.log(
        {
          tenantId: context.tenantId,
          userId: context.userId,
          action: 'ELECTRONIC_INVOICE_ATTEMPT_STARTED',
          entityType: 'IntentoFacturaElectronica',
          entityId: attempt.id,
          metadata: {
            transmissionId: transmission.id,
            attemptNumber: nextAttemptNumber,
            type: input.type,
            providerId: transmission.providerId,
            contractVersion: transmission.contractVersion,
          },
        },
        prisma,
      );

      if (input.type === TipoIntentoFacturaElectronica.ENVIO) {
        return {
          attemptId: attempt.id,
          attemptNumber: nextAttemptNumber,
          type: input.type,
          providerId: transmission.providerId,
          contractVersion: transmission.contractVersion,
          submission: {
            tenantId: context.tenantId,
            invoiceId: transmission.facturaElectronicaId,
            eventId: transmission.eventoId,
            idempotencyKey: transmission.claveIdempotencia,
            payloadVersion: transmission.versionPayload,
            payloadHash: transmission.hashPayload,
            canonicalPayload: transmission.payloadCanonico,
          },
        };
      }

      return {
        attemptId: attempt.id,
        attemptNumber: nextAttemptNumber,
        type: input.type,
        providerId: transmission.providerId,
        contractVersion: transmission.contractVersion,
        reconciliation: {
          tenantId: context.tenantId,
          invoiceId: transmission.facturaElectronicaId,
          eventId: transmission.eventoId,
          idempotencyKey: transmission.claveIdempotencia,
          providerReference:
            latestAttempt?.resultado?.providerReference ?? undefined,
        },
      };
    });
  }

  /**
   * Executes one explicitly requested provider attempt after its durable start
   * is committed. It never retries automatically; a thrown provider call is
   * treated as ambiguous and must be reconciled before another send.
   */
  async executeProviderAttempt(input: ExecuteProviderAttemptInput) {
    const providerId = input.provider.providerId.trim();
    const contractVersion = input.provider.contractVersion.trim();
    if (
      !providerId ||
      providerId.length > 80 ||
      !contractVersion ||
      contractVersion.length > 80
    ) {
      throw new BadRequestException(
        'El adaptador no tiene una identidad válida.',
      );
    }

    const attempt = await this.startAttempt({
      transmissionId: input.transmissionId,
      type: input.type,
      providerIdentity: { providerId, contractVersion },
    });

    let outcome: unknown;
    if (
      input.type === TipoIntentoFacturaElectronica.ENVIO &&
      !attempt.submission
    ) {
      return this.recordFailure(input.transmissionId, attempt.attemptId, {
        code: 'CANONICAL_SUBMISSION_MISSING',
        receiptConfirmedAbsent: true,
      });
    }
    if (
      input.type === TipoIntentoFacturaElectronica.CONCILIACION &&
      !attempt.reconciliation
    ) {
      return this.recordFailure(input.transmissionId, attempt.attemptId, {
        code: 'RECONCILIATION_QUERY_MISSING',
        receiptConfirmedAbsent: false,
      });
    }

    try {
      if (input.type === TipoIntentoFacturaElectronica.ENVIO) {
        outcome = await input.provider.submit(attempt.submission!);
      } else {
        outcome = await input.provider.reconcile(attempt.reconciliation!);
      }
    } catch (error) {
      if (error instanceof ElectronicInvoiceProviderNotSentError) {
        return this.recordFailure(input.transmissionId, attempt.attemptId, {
          code: error.code,
          receiptConfirmedAbsent:
            input.type === TipoIntentoFacturaElectronica.ENVIO,
        });
      }
      // Provider/network exceptions may occur after the provider received the
      // request. Never copy the raw exception because it can contain secrets.
      return this.recordFailure(input.transmissionId, attempt.attemptId, {
        code: 'PROVIDER_RESPONSE_UNCERTAIN',
        receiptConfirmedAbsent: false,
      });
    }

    if (!isElectronicInvoiceProviderOutcome(outcome)) {
      return this.recordFailure(input.transmissionId, attempt.attemptId, {
        code: 'PROVIDER_RESPONSE_INVALID',
        receiptConfirmedAbsent: false,
      });
    }

    return this.recordOutcome(input.transmissionId, attempt.attemptId, outcome);
  }

  /** Persists normalized provider output before advancing the fiscal state. */
  async recordOutcome(
    transmissionId: string,
    attemptId: string,
    outcome: ElectronicInvoiceProviderOutcome,
  ) {
    const existing = await this.tenantPrisma.execute(
      async (prisma, { tenantId }) => {
        const attempt = await prisma.intentoFacturaElectronica.findFirst({
          where: { id: attemptId, tenantId, transmisionId: transmissionId },
          include: { resultado: true },
        });
        if (!attempt)
          throw new NotFoundException('Intento de transmisión no encontrado.');
        return attempt.resultado;
      },
    );
    const evidenceInfo = outcome.evidence
      ? inspectEvidence(outcome.evidence)
      : undefined;
    const evidenceHash = evidenceInfo?.sha256;
    const desiredState = resultStatus(outcome.status);
    if (existing) {
      assertSameOutcome(existing, outcome, evidenceHash);
      return existing;
    }

    let evidenceKey: string | undefined;
    if (outcome.evidence && evidenceHash) {
      const { tenantId } = await this.tenantPrisma.execute(
        async (prisma, context) => {
          const attempt = await prisma.intentoFacturaElectronica.findFirst({
            where: {
              id: attemptId,
              tenantId: context.tenantId,
              transmisionId: transmissionId,
            },
            select: { id: true },
          });
          if (!attempt)
            throw new NotFoundException(
              'Intento de transmisión no encontrado.',
            );
          return { tenantId: context.tenantId };
        },
      );
      evidenceKey = `${tenantId}/facturacion-electronica/${transmissionId}/${attemptId}/${evidenceHash}`;
      if (await this.storage.objectExists(evidenceKey)) {
        const storedEvidence = await this.storage.getObject(evidenceKey);
        const storedHash = createHash('sha256')
          .update(storedEvidence)
          .digest('hex');
        if (storedHash !== evidenceHash) {
          throw new ConflictException(
            'La evidencia almacenada no coincide con su checksum.',
          );
        }
      } else {
        const storedMetadata = await this.storage.putObject({
          key: evidenceKey,
          body: outcome.evidence.bytes,
          contentType: evidenceInfo?.contentType,
        });
        if (
          storedMetadata.key !== evidenceKey ||
          storedMetadata.size !== outcome.evidence.bytes.length
        ) {
          throw new ConflictException(
            'El almacenamiento no confirmó la evidencia completa.',
          );
        }
      }
    }

    try {
      return await this.tenantPrisma.execute(async (prisma, context) => {
        const attempt = await prisma.intentoFacturaElectronica.findFirst({
          where: {
            id: attemptId,
            tenantId: context.tenantId,
            transmisionId: transmissionId,
          },
          include: {
            resultado: true,
            transmision: { include: { facturaElectronica: true } },
          },
        });
        if (!attempt)
          throw new NotFoundException('Intento de transmisión no encontrado.');
        if (attempt.resultado) {
          assertSameOutcome(attempt.resultado, outcome, evidenceHash);
          return attempt.resultado;
        }

        const invoice = attempt.transmision.facturaElectronica;
        const providerAcceptedAt =
          outcome.status === 'ACCEPTED' && outcome.acceptedAt !== undefined
            ? parseProviderDate(outcome.acceptedAt)
            : null;
        const hasEvidence = Boolean(evidenceKey);
        const acceptanceEvidenceComplete =
          hasEvidence &&
          normalizeProviderReference(
            outcome.status === 'ACCEPTED'
              ? outcome.providerReference
              : undefined,
          ) !== undefined;
        const nextStatus = nextStatusFromOutcome(
          invoice.estado,
          attempt.tipo,
          outcome.status,
          outcome.status === 'ACCEPTED'
            ? acceptanceEvidenceComplete
            : hasEvidence,
        );
        const issues =
          outcome.status === 'REJECTED'
            ? sanitizeIssues(outcome.issues)
            : undefined;
        const providerReference =
          'providerReference' in outcome
            ? normalizeProviderReference(outcome.providerReference)
            : undefined;

        const result = await prisma.resultadoIntentoFacturaElectronica.create({
          data: {
            id: randomUUID(),
            tenantId: context.tenantId,
            intentoId: attempt.id,
            estado: desiredState,
            providerReference,
            providerAcceptedAt,
            contenidoTypeEvidencia: evidenceInfo?.contentType,
            storageKeyEvidencia: evidenceKey,
            sha256Evidencia: evidenceHash,
            ...(issues ? { issues: issues } : {}),
          },
        });
        await this.changeInvoiceStatus(prisma, {
          tenantId: context.tenantId,
          invoiceId: invoice.id,
          transmissionId,
          attemptId: attempt.id,
          from: invoice.estado,
          to: nextStatus,
          event: `OUTCOME_${outcome.status}`,
          actorUserId: context.userId,
        });
        await this.audit.log(
          {
            tenantId: context.tenantId,
            userId: context.userId,
            action: 'ELECTRONIC_INVOICE_ATTEMPT_RECORDED',
            entityType: 'ResultadoIntentoFacturaElectronica',
            entityId: result.id,
            metadata: {
              transmissionId,
              attemptId,
              result: desiredState,
              resultingInvoiceState: nextStatus,
              evidencePersisted: hasEvidence,
              acceptanceEvidenceComplete,
            },
          },
          prisma,
        );
        return result;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const committedResult = await this.tenantPrisma.execute(
          async (prisma, { tenantId }) =>
            prisma.resultadoIntentoFacturaElectronica.findFirst({
              where: { tenantId, intentoId: attemptId },
            }),
        );
        if (committedResult) {
          if (evidenceKey) {
            await this.deleteUnreferencedEvidence(attemptId, evidenceKey);
          }
          assertSameOutcome(committedResult, outcome, evidenceHash);
          return committedResult;
        }
      }
      if (evidenceKey) {
        await this.deleteUnreferencedEvidence(attemptId, evidenceKey);
      }
      throw error;
    }
  }

  /**
   * Appends files already obtained by a separately authorized downloader.
   * This method never follows manifest URLs, performs HTTP, or exposes storage
   * keys. Uploads happen before the database transaction; a failed transaction
   * may leave private orphan objects for a separate, explicit reconciliation.
   */
  async recordProviderManifestEvidence(
    input: RecordProviderManifestEvidenceInput,
  ) {
    const artifacts = normalizeManifestEvidenceArtifacts(input.artifacts);
    const documentUuid = input.documentUuid.trim().toLowerCase();
    if (
      !isSafeIdentifier(input.transmissionId) ||
      !isSafeIdentifier(input.attemptId) ||
      !PROVIDER_DOCUMENT_UUID_PATTERN.test(documentUuid)
    ) {
      throw new BadRequestException(
        'La identidad del manifiesto de evidencia no es válida.',
      );
    }

    const initial = await this.tenantPrisma.execute(async (prisma, context) => {
      const attempt = await prisma.intentoFacturaElectronica.findFirst({
        where: {
          id: input.attemptId,
          tenantId: context.tenantId,
          transmisionId: input.transmissionId,
        },
        include: { resultado: { select: { providerReference: true } } },
      });
      if (!attempt)
        throw new NotFoundException('Intento de transmisión no encontrado.');
      assertManifestCanAttach(attempt, documentUuid);
      const existing = await prisma.evidenciaIntentoFacturaElectronica.findMany(
        {
          where: {
            tenantId: context.tenantId,
            intentoId: input.attemptId,
            artifactId: { in: artifacts.map(({ artifactId }) => artifactId) },
          },
        },
      );
      const existingByArtifactId = new Map(
        existing.map((evidence) => [evidence.artifactId, evidence]),
      );
      for (const artifact of artifacts) {
        const current = existingByArtifactId.get(artifact.artifactId);
        if (current) {
          assertSameManifestEvidence(current, {
            ...artifact,
            tenantId: context.tenantId,
            intentoId: input.attemptId,
            providerDocumentUuid: documentUuid,
            storageKey: manifestEvidenceStorageKey({
              tenantId: context.tenantId,
              transmissionId: input.transmissionId,
              attemptId: input.attemptId,
              artifactId: artifact.artifactId,
              sha256: artifact.sha256,
            }),
          });
        }
      }
      return {
        tenantId: context.tenantId,
        existingByArtifactId,
      };
    });

    for (const artifact of artifacts) {
      const storageKey = manifestEvidenceStorageKey({
        tenantId: initial.tenantId,
        transmissionId: input.transmissionId,
        attemptId: input.attemptId,
        artifactId: artifact.artifactId,
        sha256: artifact.sha256,
      });
      const existing = initial.existingByArtifactId.get(artifact.artifactId);
      if (existing) {
        await this.assertStoredManifestEvidence(storageKey, artifact);
        continue;
      }

      if (await this.storage.objectExists(storageKey)) {
        await this.assertStoredManifestEvidence(storageKey, artifact);
        continue;
      }
      const stored = await this.storage.putObject({
        key: storageKey,
        body: artifact.bytes,
        contentType: artifact.contentType,
      });
      if (
        stored.key !== storageKey ||
        stored.size !== artifact.byteLength ||
        (stored.contentType !== undefined &&
          stored.contentType !== artifact.contentType)
      ) {
        throw new ConflictException(
          'El almacenamiento no confirmó la evidencia completa.',
        );
      }
    }

    try {
      const records = await this.tenantPrisma.execute(
        async (prisma, context) => {
          const attempt = await prisma.intentoFacturaElectronica.findFirst({
            where: {
              id: input.attemptId,
              tenantId: context.tenantId,
              transmisionId: input.transmissionId,
            },
            include: { resultado: { select: { providerReference: true } } },
          });
          if (!attempt)
            throw new NotFoundException(
              'Intento de transmisión no encontrado.',
            );
          assertManifestCanAttach(attempt, documentUuid);
          const existing =
            await prisma.evidenciaIntentoFacturaElectronica.findMany({
              where: {
                tenantId: context.tenantId,
                intentoId: input.attemptId,
                artifactId: {
                  in: artifacts.map(({ artifactId }) => artifactId),
                },
              },
            });
          const existingByArtifactId = new Map(
            existing.map((evidence) => [evidence.artifactId, evidence]),
          );
          const created: typeof existing = [];
          const persisted: typeof existing = [];
          for (const artifact of artifacts) {
            const expected = {
              ...artifact,
              tenantId: context.tenantId,
              intentoId: input.attemptId,
              providerDocumentUuid: documentUuid,
              storageKey: manifestEvidenceStorageKey({
                tenantId: context.tenantId,
                transmissionId: input.transmissionId,
                attemptId: input.attemptId,
                artifactId: artifact.artifactId,
                sha256: artifact.sha256,
              }),
            };
            const current = existingByArtifactId.get(artifact.artifactId);
            if (current) {
              assertSameManifestEvidence(current, expected);
              persisted.push(current);
              continue;
            }
            const record =
              await prisma.evidenciaIntentoFacturaElectronica.create({
                data: {
                  id: randomUUID(),
                  tenantId: expected.tenantId,
                  intentoId: expected.intentoId,
                  providerDocumentUuid: expected.providerDocumentUuid,
                  artifactId: expected.artifactId,
                  tipo: expected.type,
                  nombreArchivo: expected.fileName,
                  contenidoType: expected.contentType,
                  storageKey: expected.storageKey,
                  sha256: expected.sha256,
                  byteLength: expected.byteLength,
                },
              });
            created.push(record);
            persisted.push(record);
          }

          if (created.length > 0) {
            const manifestHash = sha256(
              artifacts
                .map(({ artifactId, type, contentType, sha256, byteLength }) =>
                  JSON.stringify([
                    artifactId,
                    type,
                    contentType,
                    sha256,
                    byteLength,
                  ]),
                )
                .sort()
                .join('\n'),
            );
            await this.audit.log(
              {
                tenantId: context.tenantId,
                userId: context.userId,
                action: 'ELECTRONIC_INVOICE_EVIDENCE_MANIFEST_RECORDED',
                entityType: 'IntentoFacturaElectronica',
                entityId: attempt.id,
                metadata: {
                  transmissionId: input.transmissionId,
                  attemptId: attempt.id,
                  artifactCount: created.length,
                  manifestHash,
                },
              },
              prisma,
            );
          }
          return { records: persisted, addedCount: created.length };
        },
      );
      return toManifestEvidenceResult(records);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const committed = await this.tenantPrisma.execute(
          async (prisma, context) => {
            const attempt = await prisma.intentoFacturaElectronica.findFirst({
              where: {
                id: input.attemptId,
                tenantId: context.tenantId,
                transmisionId: input.transmissionId,
              },
              include: { resultado: { select: { providerReference: true } } },
            });
            if (!attempt)
              throw new NotFoundException(
                'Intento de transmisión no encontrado.',
              );
            assertManifestCanAttach(attempt, documentUuid);
            const rows =
              await prisma.evidenciaIntentoFacturaElectronica.findMany({
                where: {
                  tenantId: context.tenantId,
                  intentoId: input.attemptId,
                  artifactId: {
                    in: artifacts.map(({ artifactId }) => artifactId),
                  },
                },
              });
            const byArtifactId = new Map(
              rows.map((evidence) => [evidence.artifactId, evidence]),
            );
            if (rows.length !== artifacts.length) throw error;
            for (const artifact of artifacts) {
              const row = byArtifactId.get(artifact.artifactId);
              if (!row) throw error;
              assertSameManifestEvidence(row, {
                ...artifact,
                tenantId: context.tenantId,
                intentoId: input.attemptId,
                providerDocumentUuid: documentUuid,
                storageKey: manifestEvidenceStorageKey({
                  tenantId: context.tenantId,
                  transmissionId: input.transmissionId,
                  attemptId: input.attemptId,
                  artifactId: artifact.artifactId,
                  sha256: artifact.sha256,
                }),
              });
            }
            return { records: rows, addedCount: 0 };
          },
        );
        return toManifestEvidenceResult(committed);
      }
      throw error;
    }
  }

  private async assertStoredManifestEvidence(
    storageKey: string,
    artifact: NormalizedManifestEvidenceArtifact,
  ) {
    const bytes = await this.storage.getObject(storageKey);
    const digest = sha256Bytes(bytes);
    if (bytes.length !== artifact.byteLength || digest !== artifact.sha256) {
      throw new ConflictException(
        'La evidencia almacenada no coincide con su checksum.',
      );
    }
  }

  /** A thrown provider/network error is safe to retry only if absence was confirmed. */
  async recordFailure(
    transmissionId: string,
    attemptId: string,
    input: { code: string; receiptConfirmedAbsent: boolean },
  ) {
    try {
      return await this.tenantPrisma.execute(async (prisma, context) => {
        const attempt = await prisma.intentoFacturaElectronica.findFirst({
          where: {
            id: attemptId,
            tenantId: context.tenantId,
            transmisionId: transmissionId,
          },
          include: {
            resultado: true,
            transmision: { include: { facturaElectronica: true } },
          },
        });
        if (!attempt)
          throw new NotFoundException('Intento de transmisión no encontrado.');
        const receiptConfirmedAbsent =
          attempt.tipo === TipoIntentoFacturaElectronica.ENVIO &&
          input.receiptConfirmedAbsent;
        if (attempt.resultado) {
          if (
            attempt.resultado.estado ===
              EstadoResultadoIntentoFacturaElectronica.ERROR_TECNICO &&
            attempt.resultado.codigoError === normalizeErrorCode(input.code) &&
            attempt.resultado.receiptConfirmedAbsent === receiptConfirmedAbsent
          ) {
            return attempt.resultado;
          }
          throw new ConflictException(
            'El intento ya tiene un resultado distinto.',
          );
        }

        const invoice = attempt.transmision.facturaElectronica;
        const nextStatus =
          attempt.tipo === TipoIntentoFacturaElectronica.ENVIO
            ? transitionElectronicInvoice(invoice.estado, {
                type: 'TECHNICAL_FAILURE',
                receiptConfirmedAbsent,
              })
            : invoice.estado;
        const result = await prisma.resultadoIntentoFacturaElectronica.create({
          data: {
            id: randomUUID(),
            tenantId: context.tenantId,
            intentoId: attempt.id,
            estado: EstadoResultadoIntentoFacturaElectronica.ERROR_TECNICO,
            codigoError: normalizeErrorCode(input.code),
            receiptConfirmedAbsent,
          },
        });
        await this.changeInvoiceStatus(prisma, {
          tenantId: context.tenantId,
          invoiceId: invoice.id,
          transmissionId,
          attemptId: attempt.id,
          from: invoice.estado,
          to: nextStatus,
          event:
            attempt.tipo === TipoIntentoFacturaElectronica.ENVIO
              ? 'TECHNICAL_FAILURE'
              : 'RECONCILIATION_FAILURE',
          actorUserId: context.userId,
        });
        await this.audit.log(
          {
            tenantId: context.tenantId,
            userId: context.userId,
            action: 'ELECTRONIC_INVOICE_ATTEMPT_FAILED',
            entityType: 'ResultadoIntentoFacturaElectronica',
            entityId: result.id,
            metadata: {
              transmissionId,
              attemptId,
              errorCode: result.codigoError,
              receiptConfirmedAbsent: result.receiptConfirmedAbsent,
              resultingInvoiceState: nextStatus,
            },
          },
          prisma,
        );
        return result;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const committedAttempt = await this.tenantPrisma.execute(
          async (prisma, { tenantId }) =>
            prisma.intentoFacturaElectronica.findFirst({
              where: { id: attemptId, tenantId, transmisionId: transmissionId },
              include: { resultado: true },
            }),
        );
        const committedResult = committedAttempt?.resultado;
        const receiptConfirmedAbsent =
          committedAttempt?.tipo === TipoIntentoFacturaElectronica.ENVIO &&
          input.receiptConfirmedAbsent;
        if (
          committedResult?.estado ===
            EstadoResultadoIntentoFacturaElectronica.ERROR_TECNICO &&
          committedResult.codigoError === normalizeErrorCode(input.code) &&
          committedResult.receiptConfirmedAbsent === receiptConfirmedAbsent
        ) {
          return committedResult;
        }
        if (committedResult) {
          throw new ConflictException(
            'El intento ya tiene un resultado distinto.',
          );
        }
      }
      throw error;
    }
  }

  private async deleteUnreferencedEvidence(
    attemptId: string,
    evidenceKey: string,
  ) {
    const isReferenced = await this.tenantPrisma
      .execute(async (prisma, { tenantId }) => {
        const result =
          await prisma.resultadoIntentoFacturaElectronica.findFirst({
            where: {
              tenantId,
              intentoId: attemptId,
              storageKeyEvidencia: evidenceKey,
            },
            select: { id: true },
          });
        return Boolean(result);
      })
      .catch(() => true);
    if (!isReferenced)
      await this.storage.deleteObject(evidenceKey).catch(() => undefined);
  }

  private async changeInvoiceStatus(
    prisma: Prisma.TransactionClient,
    input: {
      tenantId: string;
      invoiceId: string;
      transmissionId: string;
      attemptId: string;
      from: EstadoFacturaElectronica;
      to: EstadoFacturaElectronica;
      event: string;
      actorUserId: string;
    },
  ) {
    if (input.from !== input.to) {
      const updated = await prisma.facturaElectronica.updateMany({
        where: {
          id: input.invoiceId,
          tenantId: input.tenantId,
          estado: input.from,
        },
        data: { estado: input.to },
      });
      if (updated.count !== 1) {
        throw new ConflictException(
          'La factura cambió mientras se registraba la transmisión.',
        );
      }
    }
    await prisma.transicionFacturaElectronica.create({
      data: {
        id: randomUUID(),
        tenantId: input.tenantId,
        facturaElectronicaId: input.invoiceId,
        transmisionId: input.transmissionId,
        intentoId: input.attemptId,
        desde: input.from,
        hasta: input.to,
        evento: input.event,
        actorUserId: input.actorUserId,
      },
    });
  }
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function sha256Bytes(value: Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

type NormalizedManifestEvidenceArtifact = Readonly<{
  artifactId: string;
  type: string;
  fileName: string;
  contentType: string;
  bytes: Buffer;
  sha256: string;
  byteLength: number;
}>;

function normalizeManifestEvidenceArtifacts(
  artifacts: readonly ProviderManifestEvidenceArtifact[],
): NormalizedManifestEvidenceArtifact[] {
  const untrustedArtifacts: unknown = artifacts;
  if (
    !Array.isArray(untrustedArtifacts) ||
    untrustedArtifacts.length < 1 ||
    untrustedArtifacts.length > MAX_MANIFEST_EVIDENCE_ARTIFACTS
  ) {
    throw new BadRequestException(
      'La cantidad de archivos de evidencia no está permitida.',
    );
  }
  const artifactValues = untrustedArtifacts as unknown[];
  const allowedKeys = new Set([
    'artifactId',
    'type',
    'fileName',
    'contentType',
    'bytes',
  ]);
  const seenArtifactIds = new Set<string>();
  let totalBytes = 0;
  const normalized = artifactValues.map((value) => {
    if (
      !isRecord(value) ||
      (Object.getPrototypeOf(value) !== Object.prototype &&
        Object.getPrototypeOf(value) !== null) ||
      Reflect.ownKeys(value).some(
        (key) => typeof key !== 'string' || !allowedKeys.has(key),
      )
    ) {
      throw new BadRequestException(
        'El manifiesto contiene campos no permitidos.',
      );
    }

    const artifactIdValue = value.artifactId;
    const typeValue = value.type;
    const fileNameValue = value.fileName;
    const contentTypeValue = value.contentType;
    const bytesValue = value.bytes;
    if (
      typeof artifactIdValue !== 'string' ||
      typeof typeValue !== 'string' ||
      typeof fileNameValue !== 'string' ||
      typeof contentTypeValue !== 'string' ||
      !Buffer.isBuffer(bytesValue)
    ) {
      throw new BadRequestException(
        'Los metadatos de un archivo de evidencia no son válidos.',
      );
    }
    const artifactId = artifactIdValue.trim();
    const type = typeValue.trim().toUpperCase();
    const fileName = fileNameValue.trim();
    if (
      !/^[A-Za-z0-9_-]{1,200}$/.test(artifactId) ||
      seenArtifactIds.has(artifactId) ||
      !/^[A-Z0-9 _-]{1,40}$/.test(type) ||
      !fileName ||
      fileName.length > 180 ||
      fileName.includes('/') ||
      fileName.includes('\\') ||
      [...fileName].some((character) => {
        const code = character.charCodeAt(0);
        return code <= 0x1f || code === 0x7f;
      })
    ) {
      throw new BadRequestException(
        'Los metadatos de un archivo de evidencia no son válidos.',
      );
    }
    seenArtifactIds.add(artifactId);
    const bytes = Buffer.from(bytesValue);
    const content = inspectEvidence({
      contentType: contentTypeValue,
      bytes,
    });
    totalBytes += bytes.length;
    if (totalBytes > MAX_EVIDENCE_BYTES) {
      throw new BadRequestException(
        'El tamaño total del manifiesto de evidencia excede el límite.',
      );
    }
    return {
      artifactId,
      type,
      fileName,
      contentType: content.contentType,
      bytes,
      sha256: content.sha256,
      byteLength: bytes.length,
    };
  });
  return normalized;
}

function isSafeIdentifier(value: string): boolean {
  return /^[A-Za-z0-9_-]{1,200}$/.test(value);
}

function manifestEvidenceStorageKey(input: {
  tenantId: string;
  transmissionId: string;
  attemptId: string;
  artifactId: string;
  sha256: string;
}): string {
  if (
    !isSafeIdentifier(input.tenantId) ||
    !isSafeIdentifier(input.transmissionId) ||
    !isSafeIdentifier(input.attemptId) ||
    !/^[A-Za-z0-9_-]{1,200}$/.test(input.artifactId) ||
    !/^[a-f0-9]{64}$/.test(input.sha256)
  ) {
    throw new BadRequestException('La ruta privada de evidencia no es válida.');
  }
  const transmissionKey = sha256(input.transmissionId).slice(0, 32);
  const attemptKey = sha256(input.attemptId).slice(0, 32);
  const artifactKey = sha256(input.artifactId).slice(0, 32);
  return `${input.tenantId}/facturacion-electronica/${transmissionKey}/${attemptKey}/manifest/${artifactKey}/${input.sha256}`;
}

function assertManifestCanAttach(
  attempt: {
    tipo: TipoIntentoFacturaElectronica;
    resultado: { providerReference: string | null } | null;
  },
  documentUuid: string,
) {
  if (
    attempt.tipo !== TipoIntentoFacturaElectronica.CONCILIACION ||
    !attempt.resultado?.providerReference ||
    attempt.resultado.providerReference.toLowerCase() !== documentUuid
  ) {
    throw new ConflictException(
      'El manifiesto no corresponde al resultado de conciliación del intento.',
    );
  }
}

function assertSameManifestEvidence(
  existing: {
    tenantId: string;
    intentoId: string;
    providerDocumentUuid: string;
    artifactId: string;
    tipo: string;
    nombreArchivo: string;
    contenidoType: string;
    storageKey: string;
    sha256: string;
    byteLength: number;
  },
  expected: NormalizedManifestEvidenceArtifact & {
    tenantId: string;
    intentoId: string;
    providerDocumentUuid: string;
    storageKey: string;
  },
) {
  if (
    existing.tenantId !== expected.tenantId ||
    existing.intentoId !== expected.intentoId ||
    existing.providerDocumentUuid !== expected.providerDocumentUuid ||
    existing.artifactId !== expected.artifactId ||
    existing.tipo !== expected.type ||
    existing.nombreArchivo !== expected.fileName ||
    existing.contenidoType !== expected.contentType ||
    existing.storageKey !== expected.storageKey ||
    existing.sha256 !== expected.sha256 ||
    existing.byteLength !== expected.byteLength
  ) {
    throw new ConflictException(
      'El identificador de evidencia ya existe con otro contenido o metadatos.',
    );
  }
}

function toManifestEvidenceResult(input: {
  records: readonly {
    artifactId: string;
    tipo: string;
    nombreArchivo: string;
    contenidoType: string;
    sha256: string;
    byteLength: number;
  }[];
  addedCount: number;
}) {
  return {
    addedCount: input.addedCount,
    files: input.records.map((record) => ({
      artifactId: record.artifactId,
      type: record.tipo,
      fileName: record.nombreArchivo,
      contentType: record.contenidoType,
      sha256: record.sha256,
      byteLength: record.byteLength,
    })),
  };
}

function assertSameTransmission(
  existing: {
    claveIdempotencia: string;
    hashPayload: string;
    versionPayload: string;
    payloadCanonico: string;
    providerId: string;
    contractVersion: string;
  },
  expected: {
    idempotencyKey: string;
    payloadHash: string;
    payloadVersion: string;
    canonicalPayload: string;
    providerId: string;
    contractVersion: string;
  },
) {
  if (
    existing.claveIdempotencia !== expected.idempotencyKey ||
    existing.hashPayload !== expected.payloadHash ||
    existing.versionPayload !== expected.payloadVersion ||
    existing.payloadCanonico !== expected.canonicalPayload ||
    existing.providerId !== expected.providerId ||
    existing.contractVersion !== expected.contractVersion
  ) {
    throw new ConflictException(
      'El evento fiscal ya existe con otro contenido, proveedor o versión.',
    );
  }
}

function inspectEvidence(evidence: { contentType: string; bytes: Buffer }) {
  const contentType = evidence.contentType
    .split(';', 1)[0]
    .trim()
    .toLowerCase();
  if (!ALLOWED_EVIDENCE_TYPES.has(contentType)) {
    throw new ConflictException(
      'El tipo de evidencia del proveedor no está permitido.',
    );
  }
  if (
    evidence.bytes.length === 0 ||
    evidence.bytes.length > MAX_EVIDENCE_BYTES
  ) {
    throw new ConflictException(
      'El tamaño de evidencia del proveedor no está permitido.',
    );
  }
  return {
    contentType,
    sha256: createHash('sha256').update(evidence.bytes).digest('hex'),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isElectronicInvoiceProviderOutcome(
  value: unknown,
): value is ElectronicInvoiceProviderOutcome {
  if (
    !isRecord(value) ||
    !['ACCEPTED', 'REJECTED', 'PENDING', 'UNKNOWN'].includes(
      value.status as string,
    )
  ) {
    return false;
  }

  if (
    value.providerReference !== undefined &&
    typeof value.providerReference !== 'string'
  ) {
    return false;
  }
  if (value.acceptedAt !== undefined && typeof value.acceptedAt !== 'string') {
    return false;
  }
  if (
    typeof value.acceptedAt === 'string' &&
    parseProviderDate(value.acceptedAt) === null
  ) {
    return false;
  }

  if (value.status === 'ACCEPTED') {
    if (
      typeof value.providerReference !== 'string' ||
      !normalizeProviderReference(value.providerReference)
    ) {
      return false;
    }
  }

  if (value.status === 'REJECTED') {
    if (
      !Array.isArray(value.issues) ||
      !value.issues.every(
        (issue) =>
          isRecord(issue) &&
          typeof issue.code === 'string' &&
          (issue.field === undefined || typeof issue.field === 'string'),
      )
    ) {
      return false;
    }
  }

  if (value.evidence !== undefined) {
    if (
      !isRecord(value.evidence) ||
      typeof value.evidence.contentType !== 'string' ||
      !Buffer.isBuffer(value.evidence.bytes)
    ) {
      return false;
    }
    try {
      inspectEvidence(value.evidence as { contentType: string; bytes: Buffer });
    } catch {
      return false;
    }
  }

  return true;
}

function resultStatus(status: ElectronicInvoiceProviderOutcome['status']) {
  switch (status) {
    case 'ACCEPTED':
      return EstadoResultadoIntentoFacturaElectronica.ACEPTADO;
    case 'REJECTED':
      return EstadoResultadoIntentoFacturaElectronica.RECHAZADO;
    case 'PENDING':
      return EstadoResultadoIntentoFacturaElectronica.PENDIENTE;
    case 'UNKNOWN':
      return EstadoResultadoIntentoFacturaElectronica.DESCONOCIDO;
  }
}

function nextStatusFromOutcome(
  currentStatus: EstadoFacturaElectronica,
  type: TipoIntentoFacturaElectronica,
  outcome: ElectronicInvoiceProviderOutcome['status'],
  evidencePersisted: boolean,
): EstadoFacturaElectronica {
  if (type === TipoIntentoFacturaElectronica.ENVIO) {
    if (outcome === 'ACCEPTED' && evidencePersisted) {
      return transitionElectronicInvoice(currentStatus, {
        type: 'ACCEPT',
        evidencePersisted: true,
      });
    }
    if (outcome === 'REJECTED' && evidencePersisted) {
      return transitionElectronicInvoice(currentStatus, {
        type: 'REJECT',
        evidencePersisted: true,
      });
    }
    return transitionElectronicInvoice(currentStatus, {
      type: 'AMBIGUOUS_OUTCOME',
    });
  }

  if (outcome === 'ACCEPTED') {
    return transitionElectronicInvoice(currentStatus, {
      type: 'RECONCILE',
      outcome: 'ACCEPTED',
      evidencePersisted,
    });
  }
  if (outcome === 'REJECTED') {
    return transitionElectronicInvoice(currentStatus, {
      type: 'RECONCILE',
      outcome: 'REJECTED',
      evidencePersisted,
    });
  }
  return transitionElectronicInvoice(currentStatus, {
    type: 'RECONCILE',
    outcome: 'UNKNOWN',
  });
}

function parseProviderDate(value: string): Date | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeErrorCode(value: string): string {
  const normalized = value
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '_')
    .slice(0, 100);
  return normalized || 'PROVIDER_ERROR';
}

function normalizeProviderReference(value?: string): string | undefined {
  if (!value) return undefined;
  const normalized = value.trim();
  if (
    !normalized ||
    normalized.length > 200 ||
    [...normalized].some((character) => {
      const code = character.charCodeAt(0);
      return code <= 0x1f || code === 0x7f;
    })
  ) {
    return undefined;
  }
  return normalized;
}

function sanitizeIssues(issues: readonly { code: string; field?: string }[]) {
  return issues.slice(0, 100).map(({ code, field }) => ({
    code:
      code
        .toUpperCase()
        .replace(/[^A-Z0-9_]/g, '_')
        .slice(0, 100) || 'PROVIDER_REJECTION',
    ...(field && /^[A-Za-z0-9_.-]{1,120}$/.test(field) ? { field } : {}),
  }));
}

function assertSameOutcome(
  existing: {
    estado: EstadoResultadoIntentoFacturaElectronica;
    providerReference: string | null;
    providerAcceptedAt: Date | null;
    sha256Evidencia: string | null;
    issues: Prisma.JsonValue | null;
  },
  outcome: ElectronicInvoiceProviderOutcome,
  evidenceHash?: string,
) {
  const providerReference =
    'providerReference' in outcome ? (outcome.providerReference ?? null) : null;
  const acceptedAt =
    outcome.status === 'ACCEPTED' && outcome.acceptedAt !== undefined
      ? parseProviderDate(outcome.acceptedAt)
      : null;
  const issues =
    outcome.status === 'REJECTED' ? sanitizeIssues(outcome.issues) : null;
  if (
    existing.estado !== resultStatus(outcome.status) ||
    existing.providerReference !==
      normalizeProviderReference(providerReference ?? undefined) ||
    existing.providerAcceptedAt?.getTime() !== acceptedAt?.getTime() ||
    existing.sha256Evidencia !== (evidenceHash ?? null) ||
    JSON.stringify(existing.issues ?? null) !== JSON.stringify(issues)
  ) {
    throw new ConflictException('El intento ya tiene un resultado distinto.');
  }
}
