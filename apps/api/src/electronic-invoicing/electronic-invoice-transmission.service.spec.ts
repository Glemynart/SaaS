import { createHash } from 'node:crypto';
import {
  EstadoFacturaElectronica,
  EstadoResultadoIntentoFacturaElectronica,
  Prisma,
  TipoIntentoFacturaElectronica,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../storage/storage.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import {
  ElectronicInvoiceTransmissionService,
  type StartedTransmissionAttempt,
} from './electronic-invoice-transmission.service';
import type { ElectronicInvoiceProviderPort } from './provider/electronic-invoice-provider.port';
import { ElectronicInvoiceProviderNotSentError } from './provider/electronic-invoice-provider.port';

const canonicalPayload = '{"version":1,"total":"119.00"}';

describe('ElectronicInvoiceTransmissionService', () => {
  const context = {
    tenantId: 'tenant-a',
    userId: 'user-a',
    rol: 'ADMIN',
    email: 'admin@example.test',
  };
  let prisma: ReturnType<typeof createPrismaMock>;
  let audit: { log: jest.Mock };
  let storage: {
    objectExists: jest.Mock;
    putObject: jest.Mock;
    getObject: jest.Mock;
    deleteObject: jest.Mock;
  };
  let service: ElectronicInvoiceTransmissionService;

  beforeEach(() => {
    prisma = createPrismaMock();
    audit = { log: jest.fn().mockResolvedValue(undefined) };
    storage = {
      objectExists: jest.fn().mockResolvedValue(false),
      putObject: jest
        .fn()
        .mockImplementation(({ key, body }: { key: string; body: Buffer }) =>
          Promise.resolve({ key, size: body.length }),
        ),
      deleteObject: jest.fn().mockResolvedValue(undefined),
      getObject: jest.fn(),
    };
    const tenantPrisma = {
      execute: jest.fn(
        async (
          work: (client: unknown, tenantContext: typeof context) => unknown,
        ) => Promise.resolve(work(prisma, context)),
      ),
    } as unknown as TenantPrismaService;
    service = new ElectronicInvoiceTransmissionService(
      tenantPrisma,
      audit as unknown as AuditService,
      storage as unknown as StorageService,
    );
  });

  it('registers one immutable event and returns an identical retry idempotently', async () => {
    const transmission = makeTransmission();
    prisma.facturaElectronicaTransmision.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(transmission);
    prisma.facturaElectronicaTransmision.create.mockResolvedValue(transmission);

    const first = await service.registerTransmission(registerInput());
    const retry = await service.registerTransmission(registerInput());

    expect(first).toBe(transmission);
    expect(retry).toBe(transmission);
    expect(prisma.facturaElectronicaTransmision.create).toHaveBeenCalledTimes(
      1,
    );
    expect(prisma.facturaElectronicaTransmision.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: objectContaining({
          eventoId: 'issue-event-1',
          versionPayload: '1',
          hashPayload: createHash('sha256')
            .update(canonicalPayload)
            .digest('hex'),
          payloadCanonico: canonicalPayload,
        }),
      }),
    );
    expect(prisma.transicionFacturaElectronica.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: objectContaining({
          desde: null,
          hasta: EstadoFacturaElectronica.EN_COLA,
          evento: 'TRANSMISSION_REGISTERED',
        }),
      }),
    );
    expect(audit.log).toHaveBeenCalledTimes(1);
  });

  it('lists only a limited, tenant-scoped, redacted transmission summary', async () => {
    const createdAt = new Date('2026-11-05T10:00:00.000Z');
    const startedAt = new Date('2026-11-05T10:01:00.000Z');
    const finishedAt = new Date('2026-11-05T10:02:00.000Z');
    prisma.facturaElectronicaTransmision.findMany.mockResolvedValue([
      {
        id: 'transmission-a',
        createdAt,
        providerId: 'matias',
        contractVersion: '1',
        facturaElectronica: {
          estado: EstadoFacturaElectronica.PENDIENTE_CONCILIACION,
          prefijo: 'FE',
          numero: 42,
          fechaEmision: createdAt,
        },
        intentos: [
          {
            numeroIntento: 1,
            tipo: TipoIntentoFacturaElectronica.ENVIO,
            iniciadoEn: startedAt,
            resultado: {
              estado: EstadoResultadoIntentoFacturaElectronica.DESCONOCIDO,
              codigoError: null,
              finalizadoEn: finishedAt,
            },
          },
        ],
      },
    ]);

    await expect(service.listRecentTransmissions()).resolves.toEqual({
      items: [
        {
          id: 'transmission-a',
          createdAt: createdAt.toISOString(),
          providerId: 'matias',
          contractVersion: '1',
          invoice: {
            status: EstadoFacturaElectronica.PENDIENTE_CONCILIACION,
            prefix: 'FE',
            number: 42,
            issuedAt: createdAt.toISOString(),
          },
          latestAttempt: {
            number: 1,
            type: TipoIntentoFacturaElectronica.ENVIO,
            startedAt: startedAt.toISOString(),
            result: {
              status: EstadoResultadoIntentoFacturaElectronica.DESCONOCIDO,
              errorCode: null,
              finishedAt: finishedAt.toISOString(),
            },
          },
        },
      ],
    });
    expect(prisma.facturaElectronicaTransmision.findMany).toHaveBeenCalledWith(
      objectContaining({
        where: { tenantId: 'tenant-a' },
        take: 50,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: objectContaining({
          id: true,
          providerId: true,
        }),
      }),
    );
  });

  it('rejects reuse of an event identity with a different canonical payload', async () => {
    prisma.facturaElectronicaTransmision.findFirst.mockResolvedValue(
      makeTransmission({ payloadCanonico: '{"version":1,"total":"120.00"}' }),
    );

    await expect(service.registerTransmission(registerInput())).rejects.toThrow(
      'El evento fiscal ya existe con otro contenido',
    );
    expect(prisma.facturaElectronicaTransmision.create).not.toHaveBeenCalled();
  });

  it('returns the existing event idempotently after the invoice advances', async () => {
    const transmission = makeTransmission();
    prisma.facturaElectronicaTransmision.findFirst.mockResolvedValue(
      transmission,
    );
    prisma.facturaElectronica.findFirst.mockResolvedValue({
      id: 'invoice-a',
      estado: EstadoFacturaElectronica.EN_TRANSMISION,
      numero: 1,
    });

    await expect(service.registerTransmission(registerInput())).resolves.toBe(
      transmission,
    );

    expect(prisma.facturaElectronica.findFirst).not.toHaveBeenCalled();
  });

  it('starts one durable send from the stored payload and blocks unresolved attempts', async () => {
    prisma.facturaElectronicaTransmision.findFirst
      .mockResolvedValueOnce(
        makeTransmission({
          facturaElectronica: {
            id: 'invoice-a',
            estado: EstadoFacturaElectronica.EN_COLA,
          },
          intentos: [],
        }),
      )
      .mockResolvedValueOnce(
        makeTransmission({
          facturaElectronica: {
            id: 'invoice-a',
            estado: EstadoFacturaElectronica.EN_TRANSMISION,
          },
          ultimoIntento: 1,
          intentos: [{ id: 'attempt-1', resultado: null }],
        }),
      );
    prisma.intentoFacturaElectronica.create.mockResolvedValue({
      id: 'attempt-1',
    });

    const started = await service.startAttempt({
      transmissionId: 'transmission-a',
      type: TipoIntentoFacturaElectronica.ENVIO,
    });

    expect(started).toMatchObject({
      attemptId: 'attempt-1',
      attemptNumber: 1,
      submission: {
        tenantId: 'tenant-a',
        invoiceId: 'invoice-a',
        eventId: 'issue-event-1',
        canonicalPayload,
      },
    });
    await expect(
      service.startAttempt({
        transmissionId: 'transmission-a',
        type: TipoIntentoFacturaElectronica.ENVIO,
      }),
    ).rejects.toThrow('El intento anterior no tiene resultado');
    expect(prisma.intentoFacturaElectronica.create).toHaveBeenCalledTimes(1);
  });

  it('rejects a provider adapter mismatch before creating a durable attempt', async () => {
    prisma.facturaElectronicaTransmision.findFirst.mockResolvedValue(
      makeTransmission(),
    );

    await expect(
      service.startAttempt({
        transmissionId: 'transmission-a',
        type: TipoIntentoFacturaElectronica.ENVIO,
        providerIdentity: {
          providerId: 'other-provider',
          contractVersion: '1',
        },
      }),
    ).rejects.toThrow('El adaptador no coincide');

    expect(
      prisma.facturaElectronicaTransmision.updateMany,
    ).not.toHaveBeenCalled();
    expect(prisma.intentoFacturaElectronica.create).not.toHaveBeenCalled();
  });

  it('runs exactly one durable send and records the normalized provider outcome', async () => {
    const started: StartedTransmissionAttempt = {
      attemptId: 'attempt-1',
      attemptNumber: 1,
      type: TipoIntentoFacturaElectronica.ENVIO,
      providerId: 'matias',
      contractVersion: 'v1',
      submission: {
        tenantId: 'tenant-a',
        invoiceId: 'invoice-a',
        eventId: 'issue-event-1',
        idempotencyKey: 'stable-key',
        payloadVersion: '1',
        payloadHash: 'payload-hash',
        canonicalPayload,
      },
    };
    const startAttempt = jest
      .spyOn(service, 'startAttempt')
      .mockResolvedValue(started);
    const recordOutcome = jest
      .spyOn(service, 'recordOutcome')
      .mockResolvedValue({ id: 'result-1' } as never);
    const outcome = {
      status: 'REJECTED' as const,
      providerReference: 'provider-ref-1',
      issues: [{ code: 'INVALID_TEST_DOCUMENT' }],
    };
    const submit = jest.fn().mockResolvedValue(outcome);
    const reconcile = jest.fn();
    const provider: ElectronicInvoiceProviderPort = {
      providerId: 'matias',
      contractVersion: 'v1',
      submit,
      reconcile,
    };

    await service.executeProviderAttempt({
      transmissionId: 'transmission-a',
      type: TipoIntentoFacturaElectronica.ENVIO,
      provider,
    });

    expect(startAttempt).toHaveBeenCalledWith({
      transmissionId: 'transmission-a',
      type: TipoIntentoFacturaElectronica.ENVIO,
      providerIdentity: { providerId: 'matias', contractVersion: 'v1' },
    });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(started.submission);
    expect(reconcile).not.toHaveBeenCalled();
    expect(recordOutcome).toHaveBeenCalledWith(
      'transmission-a',
      'attempt-1',
      outcome,
    );
  });

  it('records a thrown provider send as ambiguous without exposing its error text', async () => {
    jest.spyOn(service, 'startAttempt').mockResolvedValue({
      attemptId: 'attempt-1',
      attemptNumber: 1,
      type: TipoIntentoFacturaElectronica.ENVIO,
      providerId: 'matias',
      contractVersion: 'v1',
      submission: {
        tenantId: 'tenant-a',
        invoiceId: 'invoice-a',
        eventId: 'issue-event-1',
        idempotencyKey: 'stable-key',
        payloadVersion: '1',
        payloadHash: 'payload-hash',
        canonicalPayload,
      },
    });
    const attempt = makeAttempt({
      transmision: {
        id: 'transmission-a',
        facturaElectronicaId: 'invoice-a',
        facturaElectronica: {
          id: 'invoice-a',
          estado: EstadoFacturaElectronica.EN_TRANSMISION,
        },
      },
    });
    prisma.intentoFacturaElectronica.findFirst.mockResolvedValue({
      ...attempt,
      resultado: null,
    });
    const persistedFailure = {
      id: 'failure-1',
      estado: EstadoResultadoIntentoFacturaElectronica.ERROR_TECNICO,
      codigoError: 'PROVIDER_RESPONSE_UNCERTAIN',
      receiptConfirmedAbsent: false,
    };
    prisma.resultadoIntentoFacturaElectronica.create.mockResolvedValue(
      persistedFailure,
    );
    const recordOutcome = jest.spyOn(service, 'recordOutcome');
    const submit = jest.fn().mockRejectedValue(new Error('PAT=secret-value'));
    const provider: ElectronicInvoiceProviderPort = {
      providerId: 'matias',
      contractVersion: 'v1',
      submit,
      reconcile: jest.fn(),
    };

    const result = await service.executeProviderAttempt({
      transmissionId: 'transmission-a',
      type: TipoIntentoFacturaElectronica.ENVIO,
      provider,
    });

    expect(result).toBe(persistedFailure);
    expect(
      prisma.resultadoIntentoFacturaElectronica.create,
    ).toHaveBeenCalledWith(
      objectContaining({
        data: objectContaining({
          codigoError: 'PROVIDER_RESPONSE_UNCERTAIN',
          receiptConfirmedAbsent: false,
        }),
      }),
    );
    expect(prisma.facturaElectronica.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          estado: EstadoFacturaElectronica.PENDIENTE_CONCILIACION,
        },
      }),
    );
    expect(JSON.stringify(audit.log.mock.calls)).not.toContain(
      'PAT=secret-value',
    );
    expect(recordOutcome).not.toHaveBeenCalled();
  });

  it.each([
    ['null outcome', null],
    ['unknown status', { status: 'ACCEPTD' }],
    ['incomplete acceptance', { status: 'ACCEPTED' }],
    ['invalid rejection issues', { status: 'REJECTED', issues: 'invalid' }],
    [
      'invalid evidence bytes',
      {
        status: 'PENDING',
        evidence: { contentType: 'application/pdf', bytes: 'not-a-buffer' },
      },
    ],
  ])(
    'records %s as an ambiguous invalid provider response',
    async (_label, rawOutcome) => {
      jest.spyOn(service, 'startAttempt').mockResolvedValue({
        attemptId: 'attempt-1',
        attemptNumber: 1,
        type: TipoIntentoFacturaElectronica.ENVIO,
        providerId: 'matias',
        contractVersion: 'v1',
        submission: {
          tenantId: 'tenant-a',
          invoiceId: 'invoice-a',
          eventId: 'issue-event-1',
          idempotencyKey: 'stable-key',
          payloadVersion: '1',
          payloadHash: 'payload-hash',
          canonicalPayload,
        },
      });
      jest
        .spyOn(service, 'recordFailure')
        .mockResolvedValue({ id: 'failure-1' } as never);
      const recordFailure = jest.spyOn(service, 'recordFailure');
      const recordOutcome = jest
        .spyOn(service, 'recordOutcome')
        .mockResolvedValue({ id: 'outcome-1' } as never);
      const provider = {
        providerId: 'matias',
        contractVersion: 'v1',
        submit: jest.fn().mockResolvedValue(rawOutcome),
        reconcile: jest.fn(),
      } as unknown as ElectronicInvoiceProviderPort;

      await service.executeProviderAttempt({
        transmissionId: 'transmission-a',
        type: TipoIntentoFacturaElectronica.ENVIO,
        provider,
      });

      expect(recordFailure).toHaveBeenCalledWith(
        'transmission-a',
        'attempt-1',
        { code: 'PROVIDER_RESPONSE_INVALID', receiptConfirmedAbsent: false },
      );
      expect(recordOutcome).not.toHaveBeenCalled();
    },
  );

  it.each([
    [TipoIntentoFacturaElectronica.ENVIO, true],
    [TipoIntentoFacturaElectronica.CONCILIACION, false],
  ])(
    'records a typed pre-HTTP failure as confirmed absent for %s only when it is a send',
    async (type, expectedAbsent) => {
      const started: StartedTransmissionAttempt = {
        attemptId: 'attempt-preflight',
        attemptNumber: 1,
        type,
        providerId: 'matias-sandbox',
        contractVersion: 'matias-sandbox-contract-v1',
        ...(type === TipoIntentoFacturaElectronica.ENVIO
          ? {
              submission: {
                tenantId: 'tenant-a',
                invoiceId: 'invoice-a',
                eventId: 'issue-event-1',
                idempotencyKey: 'stable-key',
                payloadVersion: '1',
                payloadHash: 'payload-hash',
                canonicalPayload,
              },
            }
          : {
              reconciliation: {
                tenantId: 'tenant-a',
                invoiceId: 'invoice-a',
                eventId: 'issue-event-1',
                idempotencyKey: 'stable-key',
              },
            }),
      };
      jest.spyOn(service, 'startAttempt').mockResolvedValue(started);
      const recordFailure = jest
        .spyOn(service, 'recordFailure')
        .mockResolvedValue({ id: 'failure-preflight' } as never);
      const provider = {
        providerId: 'matias-sandbox',
        contractVersion: 'matias-sandbox-contract-v1',
        submit: jest
          .fn()
          .mockRejectedValue(
            new ElectronicInvoiceProviderNotSentError(
              'PROVIDER_MAPPING_UNAVAILABLE',
            ),
          ),
        reconcile: jest
          .fn()
          .mockRejectedValue(
            new ElectronicInvoiceProviderNotSentError(
              'PROVIDER_CREDENTIALS_UNAVAILABLE',
            ),
          ),
      } as unknown as ElectronicInvoiceProviderPort;

      await service.executeProviderAttempt({
        transmissionId: 'transmission-a',
        type,
        provider,
      });

      expect(recordFailure).toHaveBeenCalledWith(
        'transmission-a',
        'attempt-preflight',
        {
          code:
            type === TipoIntentoFacturaElectronica.ENVIO
              ? 'PROVIDER_MAPPING_UNAVAILABLE'
              : 'PROVIDER_CREDENTIALS_UNAVAILABLE',
          receiptConfirmedAbsent: expectedAbsent,
        },
      );
    },
  );

  it('runs an explicit reconciliation without issuing another send', async () => {
    const started: StartedTransmissionAttempt = {
      attemptId: 'attempt-2',
      attemptNumber: 2,
      type: TipoIntentoFacturaElectronica.CONCILIACION,
      providerId: 'matias',
      contractVersion: 'v1',
      reconciliation: {
        tenantId: 'tenant-a',
        invoiceId: 'invoice-a',
        eventId: 'issue-event-1',
        idempotencyKey: 'stable-key',
        providerReference: 'provider-ref-1',
      },
    };
    const startAttempt = jest
      .spyOn(service, 'startAttempt')
      .mockResolvedValue(started);
    const outcome = { status: 'UNKNOWN' as const };
    const reconcile = jest.fn().mockResolvedValue(outcome);
    const submit = jest.fn();
    const recordOutcome = jest
      .spyOn(service, 'recordOutcome')
      .mockResolvedValue({ id: 'result-2' } as never);
    const provider: ElectronicInvoiceProviderPort = {
      providerId: 'matias',
      contractVersion: 'v1',
      submit,
      reconcile,
    };

    await service.executeProviderAttempt({
      transmissionId: 'transmission-a',
      type: TipoIntentoFacturaElectronica.CONCILIACION,
      provider,
    });

    expect(startAttempt).toHaveBeenCalledWith({
      transmissionId: 'transmission-a',
      type: TipoIntentoFacturaElectronica.CONCILIACION,
      providerIdentity: { providerId: 'matias', contractVersion: 'v1' },
    });
    expect(reconcile).toHaveBeenCalledTimes(1);
    expect(reconcile).toHaveBeenCalledWith(started.reconciliation);
    expect(submit).not.toHaveBeenCalled();
    expect(recordOutcome).toHaveBeenCalledWith(
      'transmission-a',
      'attempt-2',
      outcome,
    );
  });

  it('recovers a crashed send by starting reconciliation before any retry', async () => {
    prisma.facturaElectronicaTransmision.findFirst.mockResolvedValue(
      makeTransmission({
        ultimoIntento: 1,
        facturaElectronica: {
          id: 'invoice-a',
          estado: EstadoFacturaElectronica.EN_TRANSMISION,
        },
        intentos: [
          {
            id: 'attempt-1',
            tipo: TipoIntentoFacturaElectronica.ENVIO,
            resultado: null,
          },
        ],
      }),
    );
    prisma.intentoFacturaElectronica.create.mockResolvedValue({
      id: 'attempt-2',
    });

    const started = await service.startAttempt({
      transmissionId: 'transmission-a',
      type: TipoIntentoFacturaElectronica.CONCILIACION,
    });

    expect(started).toMatchObject({
      attemptId: 'attempt-2',
      type: TipoIntentoFacturaElectronica.CONCILIACION,
      reconciliation: {
        tenantId: 'tenant-a',
        invoiceId: 'invoice-a',
        eventId: 'issue-event-1',
      },
    });
    expect(prisma.facturaElectronica.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: objectContaining({
          estado: EstadoFacturaElectronica.EN_TRANSMISION,
        }),
        data: { estado: EstadoFacturaElectronica.PENDIENTE_CONCILIACION },
      }),
    );
    expect(prisma.transicionFacturaElectronica.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: objectContaining({
          evento: 'RECOVER_UNCONFIRMED_ATTEMPT',
        }),
      }),
    );
  });

  it('only retries a technical send after the provider confirms it was not received', async () => {
    prisma.facturaElectronicaTransmision.findFirst.mockResolvedValue(
      makeTransmission({
        ultimoIntento: 1,
        facturaElectronica: {
          id: 'invoice-a',
          estado: EstadoFacturaElectronica.ERROR_TECNICO,
        },
        intentos: [
          {
            id: 'attempt-1',
            tipo: TipoIntentoFacturaElectronica.ENVIO,
            resultado: {
              estado: EstadoResultadoIntentoFacturaElectronica.ERROR_TECNICO,
              receiptConfirmedAbsent: true,
              providerReference: null,
            },
          },
        ],
      }),
    );
    prisma.intentoFacturaElectronica.create.mockResolvedValue({
      id: 'attempt-2',
    });

    const started = await service.startAttempt({
      transmissionId: 'transmission-a',
      type: TipoIntentoFacturaElectronica.ENVIO,
    });

    expect(started).toMatchObject({
      attemptId: 'attempt-2',
      attemptNumber: 2,
      submission: { canonicalPayload },
    });
    expect(prisma.facturaElectronica.updateMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: objectContaining({
          estado: EstadoFacturaElectronica.ERROR_TECNICO,
        }),
        data: { estado: EstadoFacturaElectronica.EN_COLA },
      }),
    );
    expect(prisma.facturaElectronica.updateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: objectContaining({ estado: EstadoFacturaElectronica.EN_COLA }),
        data: { estado: EstadoFacturaElectronica.EN_TRANSMISION },
      }),
    );
  });

  it('returns the committed outcome when concurrent outcome writes race', async () => {
    const evidence = Buffer.from('{"accepted":true}');
    const evidenceHash = createHash('sha256').update(evidence).digest('hex');
    const acceptedAt = new Date('2026-11-05T12:00:00.000Z');
    const committedResult = {
      id: 'result-3',
      estado: EstadoResultadoIntentoFacturaElectronica.ACEPTADO,
      providerReference: 'provider-ref-race',
      providerAcceptedAt: acceptedAt,
      sha256Evidencia: evidenceHash,
      issues: null,
    };
    const attempt = makeAttempt({
      transmision: {
        id: 'transmission-a',
        facturaElectronicaId: 'invoice-a',
        facturaElectronica: {
          id: 'invoice-a',
          estado: EstadoFacturaElectronica.EN_TRANSMISION,
        },
      },
    });
    prisma.intentoFacturaElectronica.findFirst
      .mockResolvedValueOnce({ ...attempt, resultado: null })
      .mockResolvedValueOnce({ id: attempt.id })
      .mockResolvedValueOnce({ ...attempt, resultado: null });
    prisma.resultadoIntentoFacturaElectronica.findFirst.mockResolvedValue(
      committedResult,
    );
    prisma.resultadoIntentoFacturaElectronica.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('unique conflict', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    const result = await service.recordOutcome('transmission-a', 'attempt-1', {
      status: 'ACCEPTED',
      providerReference: 'provider-ref-race',
      acceptedAt: acceptedAt.toISOString(),
      evidence: { contentType: 'application/json', bytes: evidence },
    });

    expect(result).toBe(committedResult);
    expect(storage.deleteObject).not.toHaveBeenCalled();
  });

  it('returns the committed technical failure when concurrent failure writes race', async () => {
    const attempt = makeAttempt();
    const committedResult = {
      id: 'failure-result-1',
      estado: EstadoResultadoIntentoFacturaElectronica.ERROR_TECNICO,
      codigoError: 'SOCKET_TIMEOUT',
      receiptConfirmedAbsent: true,
    };
    prisma.intentoFacturaElectronica.findFirst
      .mockResolvedValueOnce({ ...attempt, resultado: null })
      .mockResolvedValueOnce({ ...attempt, resultado: committedResult });
    prisma.resultadoIntentoFacturaElectronica.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('unique conflict', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    const result = await service.recordFailure('transmission-a', 'attempt-1', {
      code: 'socket-timeout',
      receiptConfirmedAbsent: true,
    });

    expect(result).toBe(committedResult);
  });

  it('keeps an accepted provider response in reconciliation until evidence is stored', async () => {
    const attempt = makeAttempt({
      tipo: TipoIntentoFacturaElectronica.ENVIO,
      transmision: {
        id: 'transmission-a',
        facturaElectronicaId: 'invoice-a',
        facturaElectronica: {
          id: 'invoice-a',
          estado: EstadoFacturaElectronica.EN_TRANSMISION,
        },
      },
    });
    prisma.intentoFacturaElectronica.findFirst
      .mockResolvedValueOnce({ ...attempt, resultado: null })
      .mockResolvedValueOnce({ ...attempt, resultado: null })
      .mockResolvedValueOnce({ ...attempt, resultado: null });
    prisma.resultadoIntentoFacturaElectronica.create.mockResolvedValue({
      id: 'result-1',
      estado: EstadoResultadoIntentoFacturaElectronica.ACEPTADO,
      providerReference: 'matias-ref-1',
      providerAcceptedAt: new Date('2026-11-05T12:00:00.000Z'),
      sha256Evidencia: null,
      issues: null,
    });

    const result = await service.recordOutcome('transmission-a', 'attempt-1', {
      status: 'ACCEPTED',
      providerReference: 'matias-ref-1',
      acceptedAt: '2026-11-05T12:00:00.000Z',
    });

    expect(result.estado).toBe(
      EstadoResultadoIntentoFacturaElectronica.ACEPTADO,
    );
    expect(prisma.facturaElectronica.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { estado: EstadoFacturaElectronica.PENDIENTE_CONCILIACION },
      }),
    );
    expect(prisma.transicionFacturaElectronica.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: objectContaining({
          hasta: EstadoFacturaElectronica.PENDIENTE_CONCILIACION,
        }),
      }),
    );
  });

  it('stores provider evidence privately before accepting and retains only a digest in history', async () => {
    const evidence = Buffer.from('%PDF-1.7 fake evidence');
    const evidenceHash = createHash('sha256').update(evidence).digest('hex');
    const attempt = makeAttempt({
      tipo: TipoIntentoFacturaElectronica.ENVIO,
      transmision: {
        id: 'transmission-a',
        facturaElectronicaId: 'invoice-a',
        facturaElectronica: {
          id: 'invoice-a',
          estado: EstadoFacturaElectronica.EN_TRANSMISION,
        },
      },
    });
    prisma.intentoFacturaElectronica.findFirst
      .mockResolvedValueOnce({ ...attempt, resultado: null })
      .mockResolvedValueOnce({ ...attempt, resultado: null })
      .mockResolvedValueOnce({ ...attempt, resultado: null });
    prisma.resultadoIntentoFacturaElectronica.create.mockResolvedValue({
      id: 'result-2',
      estado: EstadoResultadoIntentoFacturaElectronica.ACEPTADO,
      providerReference: 'matias-ref-2',
      providerAcceptedAt: null,
      sha256Evidencia: evidenceHash,
      issues: null,
    });

    await service.recordOutcome('transmission-a', 'attempt-1', {
      status: 'ACCEPTED',
      providerReference: 'matias-ref-2',
      evidence: { contentType: 'application/pdf', bytes: evidence },
    });

    expect(storage.putObject).toHaveBeenCalledWith(
      expect.objectContaining({
        key: `tenant-a/facturacion-electronica/transmission-a/attempt-1/${evidenceHash}`,
        contentType: 'application/pdf',
        body: evidence,
      }),
    );
    expect(
      prisma.resultadoIntentoFacturaElectronica.create,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        data: objectContaining({
          storageKeyEvidencia: safeMatcher(
            expect.stringContaining(evidenceHash),
          ),
          sha256Evidencia: evidenceHash,
          providerAcceptedAt: null,
        }),
      }),
    );
    expect(prisma.facturaElectronica.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { estado: EstadoFacturaElectronica.ACEPTADA },
      }),
    );
  });

  it('stores multiple reconciled manifest artifacts privately and idempotently', async () => {
    const documentUuid = '44444444-4444-4444-8444-444444444444';
    const xml = Buffer.from('<Invoice/>');
    const pdf = Buffer.from('%PDF-1.7 synthetic');
    const blobs = new Map<string, Buffer>();
    const rows = new Map<
      string,
      {
        id: string;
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
      }
    >();
    const attempt = makeAttempt({
      tipo: TipoIntentoFacturaElectronica.CONCILIACION,
      resultado: { providerReference: documentUuid },
    });
    prisma.intentoFacturaElectronica.findFirst.mockResolvedValue(attempt);
    prisma.evidenciaIntentoFacturaElectronica.findMany.mockImplementation(
      ({ where }: { where: { artifactId: { in: string[] } } }) =>
        Promise.resolve(
          [...rows.values()].filter((row) =>
            where.artifactId.in.includes(row.artifactId),
          ),
        ),
    );
    prisma.evidenciaIntentoFacturaElectronica.create.mockImplementation(
      ({
        data,
      }: {
        data: typeof rows extends Map<string, infer T> ? T : never;
      }) => {
        rows.set(data.artifactId, data);
        return Promise.resolve(data);
      },
    );
    storage.objectExists.mockImplementation((key: string) =>
      Promise.resolve(blobs.has(key)),
    );
    storage.getObject.mockImplementation((key: string) => {
      const blob = blobs.get(key);
      if (!blob) throw new Error('missing object');
      return Promise.resolve(blob);
    });
    storage.putObject.mockImplementation(
      ({
        key,
        body,
        contentType,
      }: {
        key: string;
        body: Buffer;
        contentType: string;
      }) => {
        const blob = Buffer.from(body);
        blobs.set(key, blob);
        return Promise.resolve({ key, size: blob.length, contentType });
      },
    );
    const input = {
      transmissionId: 'transmission-a',
      attemptId: 'attempt-1',
      documentUuid,
      artifacts: [
        {
          artifactId: 'manifest-xml-1',
          type: 'XML',
          fileName: 'invoice.xml',
          contentType: 'application/xml',
          bytes: xml,
        },
        {
          artifactId: 'manifest-pdf-1',
          type: 'PDF',
          fileName: 'invoice.pdf',
          contentType: 'application/pdf',
          bytes: pdf,
        },
      ],
    } as const;

    const first = await service.recordProviderManifestEvidence(input);
    const retry = await service.recordProviderManifestEvidence(input);

    expect(first.addedCount).toBe(2);
    expect(first.files).toHaveLength(2);
    expect(first.files.map(({ artifactId }) => artifactId)).toEqual([
      'manifest-xml-1',
      'manifest-pdf-1',
    ]);
    expect(first.files[0]).not.toHaveProperty('storageKey');
    expect(retry).toEqual({ ...first, addedCount: 0 });
    expect(storage.putObject).toHaveBeenCalledTimes(2);
    expect(
      prisma.evidenciaIntentoFacturaElectronica.create,
    ).toHaveBeenCalledTimes(2);
    expect(audit.log).toHaveBeenCalledTimes(1);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ELECTRONIC_INVOICE_EVIDENCE_MANIFEST_RECORDED',
        tenantId: 'tenant-a',
        userId: 'user-a',
      }),
      prisma,
    );
  });

  it('rejects manifest URL fields instead of fetching them', async () => {
    const artifact = {
      artifactId: 'manifest-xml-1',
      type: 'XML',
      fileName: 'invoice.xml',
      contentType: 'application/xml',
      bytes: Buffer.from('<Invoice/>'),
      url: 'https://untrusted.example/invoice.xml',
    };

    await expect(
      service.recordProviderManifestEvidence({
        transmissionId: 'transmission-a',
        attemptId: 'attempt-1',
        documentUuid: '44444444-4444-4444-8444-444444444444',
        artifacts: [artifact] as never,
      }),
    ).rejects.toThrow('campos no permitidos');
    expect(storage.putObject).not.toHaveBeenCalled();
    expect(storage.getObject).not.toHaveBeenCalled();
  });

  it('rejects a manifest UUID that does not match the reconciled provider reference', async () => {
    prisma.intentoFacturaElectronica.findFirst.mockResolvedValue(
      makeAttempt({
        tipo: TipoIntentoFacturaElectronica.CONCILIACION,
        resultado: {
          providerReference: '55555555-5555-4555-8555-555555555555',
        },
      }),
    );

    await expect(
      service.recordProviderManifestEvidence({
        transmissionId: 'transmission-a',
        attemptId: 'attempt-1',
        documentUuid: '44444444-4444-4444-8444-444444444444',
        artifacts: [
          {
            artifactId: 'manifest-xml-1',
            type: 'XML',
            fileName: 'invoice.xml',
            contentType: 'application/xml',
            bytes: Buffer.from('<Invoice/>'),
          },
        ],
      }),
    ).rejects.toThrow('no corresponde al resultado');
    expect(storage.putObject).not.toHaveBeenCalled();
  });
});

function registerInput() {
  return {
    invoiceId: 'invoice-a',
    eventId: 'issue-event-1',
    payloadVersion: '1',
    canonicalPayload,
    providerId: 'matias',
    contractVersion: '1',
  };
}

function makeTransmission(overrides: Record<string, unknown> = {}) {
  return {
    id: 'transmission-a',
    tenantId: 'tenant-a',
    facturaElectronicaId: 'invoice-a',
    eventoId: 'issue-event-1',
    claveIdempotencia: createHash('sha256')
      .update(
        `tenant-a\u0000invoice-a\u0000issue-event-1\u0000${createHash('sha256').update(canonicalPayload).digest('hex')}`,
      )
      .digest('hex'),
    versionPayload: '1',
    hashPayload: createHash('sha256').update(canonicalPayload).digest('hex'),
    payloadCanonico: canonicalPayload,
    providerId: 'matias',
    contractVersion: '1',
    ultimoIntento: 0,
    facturaElectronica: {
      id: 'invoice-a',
      estado: EstadoFacturaElectronica.EN_COLA,
    },
    intentos: [],
    ...overrides,
  };
}

function makeAttempt(overrides: Record<string, unknown> = {}) {
  return {
    id: 'attempt-1',
    tenantId: 'tenant-a',
    transmisionId: 'transmission-a',
    tipo: TipoIntentoFacturaElectronica.ENVIO,
    resultado: null,
    transmision: {
      id: 'transmission-a',
      facturaElectronicaId: 'invoice-a',
      facturaElectronica: {
        id: 'invoice-a',
        estado: EstadoFacturaElectronica.EN_TRANSMISION,
      },
    },
    ...overrides,
  };
}

function createPrismaMock() {
  return {
    facturaElectronica: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'invoice-a',
        estado: EstadoFacturaElectronica.EN_COLA,
        numero: 1,
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    facturaElectronicaTransmision: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    intentoFacturaElectronica: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    resultadoIntentoFacturaElectronica: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
    },
    evidenciaIntentoFacturaElectronica: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
    },
    transicionFacturaElectronica: { create: jest.fn() },
  };
}

function objectContaining(value: Record<string, unknown>): unknown {
  return expect.objectContaining(value) as unknown;
}

function safeMatcher<T>(value: T): unknown {
  return value;
}
