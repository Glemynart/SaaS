import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { InvoiceStatus, Prisma, UserRole } from '@prisma/client';
import type { ElectronicInvoicePreflightResult } from './electronic-invoice-preflight.service';
import { findFiscalCatalogCandidates } from './domain/fiscal-catalog-registry-v2';
import { ElectronicInvoicePreparationService } from './electronic-invoice-preparation.service';

const context: {
  tenantId: string;
  userId: string;
  rol: UserRole;
  email: string;
} = {
  tenantId: 'tenant-a',
  userId: 'admin-a',
  rol: UserRole.ADMIN,
  email: 'admin@example.test',
};

const preflightResult: ElectronicInvoicePreflightResult = {
  evaluation: 'LOCAL_CHECKS_PASSED',
  source: {
    invoiceId: 'invoice-a',
    commercialStatus: InvoiceStatus.ISSUED,
    tenantScoped: true,
  },
  commercial: { status: 'ELIGIBLE', blockers: [] },
  accounting: { status: 'COHERENT', blockers: [] },
  fiscal: { status: 'NO_CONFLICTS', conflicts: [] },
  pendingFiscalConditions: ['DIAN_TAX_RULES_NOT_APPROVED'],
  pendingOperationalConditions: ['MATIAS_CONTRACT_AND_SANDBOX_NOT_VERIFIED'],
  finalIssuanceAuthorization: 'NOT_AUTHORIZED',
  consistency: 'ADVISORY_READ_ONLY_RECHECK_REQUIRED_BEFORE_ISSUANCE',
  businessSideEffects: 'NONE',
};

function persistedDraftLine(
  sourceHash: string,
  sourceBillingLineId = 'line-a',
) {
  return {
    id: `fiscal-${sourceBillingLineId}`,
    productoSnapshot: {
      source: 'BILLING_FROZEN_LINE',
      sourceBillingLineId,
      sourceHash,
    },
  };
}

function makeFixture(
  rol: UserRole = UserRole.ADMIN,
  invoiceOverrides: Record<string, unknown> = {},
) {
  const tenantRow = {
    id: 'tenant-a',
    razonSocial: 'Emisor sintético',
    nombre: 'Emisor',
    nit: '800000001',
    digitoVerif: '1',
    direccion: 'Calle 1',
    ciudad: 'Bogotá',
    departamento: 'Cundinamarca',
    municipio: {
      id: 'municipality-a',
      codigo: '11001',
      nombre: 'Bogotá, D.C.',
      departamento: 'Bogotá, D.C.',
    },
    electronicInvoiceIssuerLocation: {
      direccion: 'Dirección fiscal declarada',
      municipioId: 'municipality-b',
      municipioCodigo: '05001',
      municipioNombre: 'Medellín',
      departamento: 'Antioquia',
      catalogId: 'DANE_DIVIPOLA_MGN_2025',
      catalogVersion: '2025',
    },
  };
  let capturedTenantSelect: Record<string, unknown> | null = null;
  let capturedInvoiceSelect: Record<string, unknown> | null = null;
  let capturedThirdPartySelect: Record<string, unknown> | null = null;
  let capturedExistingDraftQuery: {
    where: Record<string, unknown>;
    select: Record<string, unknown>;
  } | null = null;
  let capturedCreateData: Record<string, unknown> | null = null;
  let capturedAuditInput: {
    action: string;
    entityType: string;
    entityId: string;
    idempotencyKey: string;
    metadata: Record<string, unknown>;
  } | null = null;
  const prisma = {
    $queryRaw: jest.fn().mockImplementation((parts: TemplateStringsArray) => {
      const query = parts.join('');
      if (query.includes('FROM "invoices"')) {
        return Promise.resolve([{ id: 'invoice-a' }]);
      }
      if (query.includes('FROM "electronic_invoice_preparation_currents"')) {
        return Promise.resolve([]);
      }
      return Promise.resolve([]);
    }),
    electronicInvoicePreparationCurrent: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    electronicInvoicePreparationRevision: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve(data)),
    },
    tenant: {
      findFirst: jest
        .fn()
        .mockImplementation((args: { select: Record<string, unknown> }) => {
          capturedTenantSelect = args.select;
          return Promise.resolve(tenantRow);
        }),
    },
    invoice: {
      findFirst: jest
        .fn()
        .mockImplementation((args: { select: Record<string, unknown> }) => {
          capturedInvoiceSelect = args.select;
          return Promise.resolve({
            id: 'invoice-a',
            tenantId: 'tenant-a',
            numero: 'FAC-100',
            status: InvoiceStatus.ISSUED,
            fechaEmision: new Date('2026-12-02T14:30:00.000Z'),
            fechaVencimiento: new Date('2026-12-16T00:00:00.000Z'),
            subtotal: new Prisma.Decimal('100.00'),
            impuestos: new Prisma.Decimal('19.00'),
            total: new Prisma.Decimal('119.00'),
            customerId: 'customer-a',
            terceroId: 'third-party-a',
            customerRazonSocialSnapshot: 'Cliente congelado',
            customerNitSnapshot: '900000001',
            terceroRazonSocialSnapshot: 'Tercero congelado',
            terceroTipoDocumentoSnapshot: 'NIT',
            terceroTipoPersonaSnapshot: null,
            terceroNumeroDocumentoSnapshot: '900000001',
            terceroDigitoVerificacionSnapshot: '1',
            terceroDireccionFiscalSnapshot: null,
            terceroMunicipioFiscalIdSnapshot: null,
            terceroMunicipioFiscalCodigoDaneSnapshot: null,
            terceroMunicipioFiscalNombreSnapshot: null,
            terceroDepartamentoFiscalCodigoDaneSnapshot: null,
            terceroDepartamentoFiscalSnapshot: null,
            terceroCatalogoMunicipioFiscalIdSnapshot: null,
            terceroCatalogoMunicipioFiscalVersionSnapshot: null,
            terceroUbicacionFiscalOrigenSnapshot: null,
            terceroUbicacionFiscalCapturadaEnSnapshot: null,
            items: [
              {
                id: 'line-a',
                productServiceId: 'product-a',
                descripcion: 'Servicio',
                unidadComercialSnapshot: 'servicio',
                unidadComercialSource: 'PRODUCT_DEFAULT',
                unidadComercialCapturedAt: new Date('2026-12-01T12:00:00.000Z'),
                fiscalUnitCandidateSnapshot: null,
                fiscalUnitSelectionSource: null,
                fiscalUnitCapturedAt: null,
                cantidad: new Prisma.Decimal('1.250'),
                valorUnitario: new Prisma.Decimal('80.00'),
                subtotal: new Prisma.Decimal('100.00'),
                porcentajeImpuesto: new Prisma.Decimal('19.00'),
                valorImpuesto: new Prisma.Decimal('19.00'),
              },
            ],
            ...invoiceOverrides,
          });
        }),
    },
    perfilEmisorElectronico: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'profile-a',
        ambiente: 'PRODUCCION',
        responsabilidadesTributarias: ['O-13'],
        responsabilidadesTributariasReferencias: [],
        zonaHorariaFiscal: 'America/Bogota',
        rangos: [{ id: 'range-a' }],
      }),
    },
    customer: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'customer-a',
        razonSocial: 'Cliente congelado',
        nit: '900000001',
        direccion: 'Carrera 2',
        status: 'ACTIVE',
      }),
    },
    tercero: {
      findFirst: jest
        .fn()
        .mockImplementation((args: { select: Record<string, unknown> }) => {
          capturedThirdPartySelect = args.select;
          return Promise.resolve({
            id: 'third-party-a',
            razonSocial: 'Tercero congelado',
            nombreComercial: null,
            tipoDocumento: 'NIT',
            numeroDocumento: '900000001',
            digitoVerificacion: '1',
            tipoPersona: 'JURIDICA',
            direccion: 'Carrera 2',
            direccionFiscal: 'Dirección fiscal actual',
            municipioFiscalId: 'fiscal-municipality-current',
            municipioFiscalCodigoDane: '05001',
            municipioFiscalNombre: 'Medellín',
            departamentoFiscalCodigoDane: '05',
            departamentoFiscal: 'Antioquia',
            catalogoMunicipioFiscalId: 'DANE_DIVIPOLA_MGN_2025',
            catalogoMunicipioFiscalVersion: '2025',
            ubicacionFiscalCapturadaEn: new Date('2026-12-01T12:00:00.000Z'),
            municipio: null,
          });
        }),
    },
    electronicInvoicePaymentDeclaration: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
    facturaElectronica: {
      findFirst: jest
        .fn()
        .mockImplementation(
          (args: {
            where: Record<string, unknown>;
            select: Record<string, unknown>;
          }) => {
            capturedExistingDraftQuery = args;
            return Promise.resolve(null);
          },
        ),
      create: jest
        .fn()
        .mockImplementation(({ data }: { data: Record<string, unknown> }) => {
          capturedCreateData = data;
          return Promise.resolve({
            id: 'electronic-invoice-draft-a',
            estado: 'BORRADOR',
            createdAt: new Date('2026-12-12T15:00:00.000Z'),
            ambientePreparacion: data.ambientePreparacion,
            versionBorradorPreparacion: data.versionBorradorPreparacion,
            hashOrigenPreparacion: data.hashOrigenPreparacion,
            hashContextoPreparacion: data.hashContextoPreparacion,
            transmisiones: [],
          });
        }),
    },
  };
  let transactionOptions:
    | { isolationLevel?: Prisma.TransactionIsolationLevel }
    | undefined;
  let transactionDepth = 0;
  let transactionStarts = 0;
  const execute = jest.fn(
    async (
      work: (client: never, tenantContext: typeof context) => Promise<unknown>,
      options?: { isolationLevel?: Prisma.TransactionIsolationLevel },
    ) => {
      if (transactionDepth === 0) {
        transactionStarts += 1;
        transactionOptions = options;
      }
      transactionDepth += 1;
      try {
        return await work(prisma as never, { ...context, rol });
      } finally {
        transactionDepth -= 1;
      }
    },
  );
  const preflight = {
    evaluateBillingInvoice: jest.fn().mockResolvedValue(preflightResult),
  };
  const audit = {
    log: jest
      .fn()
      .mockImplementation((input: NonNullable<typeof capturedAuditInput>) => {
        capturedAuditInput = input;
        return Promise.resolve({ id: 'audit-event-a' });
      }),
  };
  const service = new ElectronicInvoicePreparationService(
    { execute } as never,
    preflight as never,
    audit as never,
  );

  return {
    service,
    execute,
    prisma,
    preflight,
    audit,
    getCapturedTenantSelect: () => capturedTenantSelect,
    getCapturedInvoiceSelect: () => capturedInvoiceSelect,
    getCapturedThirdPartySelect: () => capturedThirdPartySelect,
    getCapturedExistingDraftQuery: () => capturedExistingDraftQuery,
    getCapturedCreateData: () => capturedCreateData,
    getCapturedAuditInput: () => capturedAuditInput,
    getTransactionOptions: () => transactionOptions,
    getTransactionStarts: () => transactionStarts,
  };
}

describe('ElectronicInvoicePreparationService', () => {
  it('persists an incomplete tenant-scoped draft without fiscal inference or issuance side effects', async () => {
    const f = makeFixture();

    const receipt = await f.service.persistDraft('invoice-a', 'PRODUCCION');

    expect(f.getTransactionStarts()).toBe(1);
    expect(f.getTransactionOptions()).toEqual({
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
    const existingDraftQuery = f.getCapturedExistingDraftQuery();
    expect(existingDraftQuery).not.toBeNull();
    if (!existingDraftQuery) {
      throw new Error('Existing draft query was not captured.');
    }
    expect(existingDraftQuery.where).toMatchObject({
      tenantId: 'tenant-a',
      billingInvoiceId: 'invoice-a',
      ambientePreparacion: 'PRODUCCION',
      versionBorradorPreparacion: 'electronic-invoice-preparation-draft/v3',
    });
    expect(existingDraftQuery.select).toEqual({ id: true });
    expect(
      f.prisma.electronicInvoicePreparationRevision.create,
    ).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-a',
        billingInvoiceId: 'invoice-a',
        environment: 'PRODUCCION',
        revision: 1,
        draftId: 'electronic-invoice-draft-a',
        action: 'CREATED',
        actorId: 'admin-a',
        auditEventId: 'audit-event-a',
      }),
    });
    expect(
      f.prisma.electronicInvoicePreparationCurrent.create,
    ).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-a',
        billingInvoiceId: 'invoice-a',
        environment: 'PRODUCCION',
        currentDraftId: 'electronic-invoice-draft-a',
        revision: 1,
        version: 1,
      }),
    });

    const createData = f.getCapturedCreateData();
    expect(createData).not.toBeNull();
    if (!createData) throw new Error('Draft create data was not captured.');
    expect(createData).toMatchObject({
      tenant: { connect: { id: 'tenant-a' } },
      billingInvoice: {
        connect: { id_tenantId: { id: 'invoice-a', tenantId: 'tenant-a' } },
      },
      ambientePreparacion: 'PRODUCCION',
      versionBorradorPreparacion: 'electronic-invoice-preparation-draft/v3',
      estado: 'BORRADOR',
      moneda: 'COP',
      fechaEmision: null,
      prefijo: null,
      numero: null,
      cufe: null,
      subtotal: new Prisma.Decimal('100.00'),
      impuestos: new Prisma.Decimal('19.00'),
      total: new Prisma.Decimal('119.00'),
    });
    expect(createData).not.toHaveProperty('tenantId');
    expect(createData).not.toHaveProperty('billingInvoiceId');
    expect(createData).not.toHaveProperty('rangoNumeracionId');
    expect(createData.hashOrigenPreparacion).toMatch(/^[a-f0-9]{64}$/);
    expect(createData.hashContextoPreparacion).toMatch(/^[a-f0-9]{64}$/);
    expect(createData.hashOrigenPreparacion).not.toBe(
      createData.hashContextoPreparacion,
    );
    expect(createData.adquirenteSnapshot).toMatchObject({
      authority: 'BILLING_FROZEN_SNAPSHOTS',
      commercialSnapshot: {
        thirdParty: {
          legalName: 'Tercero congelado',
          documentNumber: '900000001',
        },
      },
    });
    expect(createData.adquirenteSnapshot).not.toHaveProperty(
      'currentMasterSuggestions',
    );
    const lines = createData.lineas as {
      create: Record<string, unknown>[];
    };
    expect(lines.create).toHaveLength(1);
    expect(lines.create[0]).toMatchObject({
      productService: {
        connect: {
          id_tenantId: { id: 'product-a', tenantId: 'tenant-a' },
        },
      },
      unidad: null,
      cantidad: new Prisma.Decimal('1.250'),
      valorUnitario: new Prisma.Decimal('80.00'),
      porcentajeImpuesto: new Prisma.Decimal('19.00'),
      subtotal: new Prisma.Decimal('100.00'),
      impuestos: new Prisma.Decimal('19.00'),
      total: new Prisma.Decimal('119.00'),
    });
    expect(lines.create[0]).not.toHaveProperty('tenantId');
    expect(lines.create[0]).not.toHaveProperty('productServiceId');
    expect(lines.create[0].productoSnapshot).toMatchObject({
      source: 'BILLING_FROZEN_LINE',
      sourceBillingLineId: 'line-a',
      sourceHash: createData.hashOrigenPreparacion,
      taxRateIsClassification: false,
      fiscalUnitResolution: { status: 'PENDING' },
      taxClassificationResolution: { status: 'PENDING' },
    });

    expect(receipt).toMatchObject({
      contractVersion: 'electronic-invoice-persisted-preparation-draft/v1',
      id: 'electronic-invoice-draft-a',
      status: 'BORRADOR',
      preparationStatus: 'INCOMPLETE',
      persistence: 'CREATED',
      billingSnapshotHash: createData.hashOrigenPreparacion,
      preparationHash: createData.hashContextoPreparacion,
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      sideEffects: {
        ledgerEntriesCreated: false,
        numberingConsumed: false,
        transmissionsCreated: false,
        providerCalls: false,
      },
    });
    const auditInput = f.getCapturedAuditInput();
    expect(auditInput).not.toBeNull();
    if (!auditInput) throw new Error('Audit input was not captured.');
    expect(auditInput).toMatchObject({
      action: 'ELECTRONIC_INVOICE_PREPARATION_DRAFT_CREATED',
      entityType: 'FacturaElectronica',
      entityId: 'electronic-invoice-draft-a',
      idempotencyKey:
        'preparation-draft:invoice-a:PRODUCCION:electronic-invoice-preparation-draft/v3',
      metadata: {
        numberingConsumed: false,
        ledgerMutation: false,
        providerCall: false,
        transmissionCreated: false,
      },
    });
    expect(f.audit.log).toHaveBeenCalledWith(auditInput, f.prisma);
  });

  it('replaces only the expected active draft, records reason/audit, and does not copy tax treatment', async () => {
    const f = makeFixture();
    const reason = 'Actualizar contexto fiscal capturado';
    const idempotencyKey = 'a8a60f2a-3d33-4f2d-8e90-41fa991a5e41';
    const previousDraft = {
      id: 'draft-old',
      estado: 'BORRADOR',
      ambientePreparacion: 'HABILITACION',
      versionBorradorPreparacion: 'electronic-invoice-preparation-draft/v3',
      hashOrigenPreparacion: 'a'.repeat(64),
      hashContextoPreparacion: 'b'.repeat(64),
      lineasBorradorEsperadas: 1,
      prefijo: null,
      numero: null,
      fechaEmision: null,
      rangoNumeracionId: null,
      cufe: null,
      lineas: [
        {
          id: 'old-line',
          productoSnapshot: {
            source: 'BILLING_FROZEN_LINE',
            sourceHash: 'a'.repeat(64),
            sourceBillingLineId: 'line-a',
          },
        },
      ],
      transmisiones: [],
      transiciones: [],
    };
    f.prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'invoice-a' }])
      .mockResolvedValueOnce([
        { currentDraftId: 'draft-old', revision: 1, version: 1 },
      ]);
    f.prisma.electronicInvoicePreparationRevision.findUnique.mockResolvedValueOnce(
      null,
    );
    f.prisma.facturaElectronica.findFirst.mockResolvedValueOnce(previousDraft);
    f.preflight.evaluateBillingInvoice
      .mockResolvedValueOnce({
        ...preflightResult,
        evaluation: 'BLOCKED',
        fiscal: {
          status: 'REQUIRES_REVIEW',
          conflicts: ['FISCAL_DOCUMENT_HISTORY_REQUIRES_REVIEW'],
        },
      })
      .mockResolvedValueOnce(preflightResult);

    const receipt = await f.service.replaceDraft('invoice-a', 'HABILITACION', {
      expectedCurrentDraftId: 'draft-old',
      reason,
      idempotencyKey,
    });

    expect(receipt).toMatchObject({
      contractVersion: 'electronic-invoice-preparation-draft-replacement/v1',
      billingInvoiceId: 'invoice-a',
      environment: 'HABILITACION',
      id: 'electronic-invoice-draft-a',
      replacedDraftId: 'draft-old',
      revision: 2,
      reason,
      persistence: 'CREATED',
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      sideEffects: {
        ledgerEntriesCreated: false,
        numberingConsumed: false,
        transmissionsCreated: false,
        providerCalls: false,
      },
    });
    expect(f.preflight.evaluateBillingInvoice).toHaveBeenLastCalledWith(
      'invoice-a',
      expect.objectContaining({ replaceCurrentDraftId: 'draft-old' }),
    );
    expect(
      f.prisma.electronicInvoicePreparationRevision.create,
    ).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-a',
        billingInvoiceId: 'invoice-a',
        environment: 'HABILITACION',
        revision: 2,
        draftId: 'electronic-invoice-draft-a',
        previousDraftId: 'draft-old',
        action: 'REPLACED',
        actorId: 'admin-a',
        reason,
        idempotencyKey,
        requestHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        auditEventId: 'audit-event-a',
      }),
    });
    expect(
      f.prisma.electronicInvoicePreparationCurrent.updateMany,
    ).toHaveBeenCalledWith({
      where: expect.objectContaining({
        tenantId: 'tenant-a',
        billingInvoiceId: 'invoice-a',
        environment: 'HABILITACION',
        currentDraftId: 'draft-old',
        revision: 1,
        version: 1,
      }),
      data: expect.objectContaining({
        currentDraftId: 'electronic-invoice-draft-a',
        revision: 2,
        version: 2,
      }),
    });
    const createdData = f.getCapturedCreateData();
    expect(createdData).not.toBeNull();
    expect(createdData).not.toHaveProperty(
      'lineas.create.0.taxTreatmentSnapshot',
    );
    expect(f.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ELECTRONIC_INVOICE_PREPARATION_DRAFT_REPLACED',
        entityId: 'electronic-invoice-draft-a',
        metadata: expect.objectContaining({
          replacedDraftId: 'draft-old',
          reason,
          numberingConsumed: false,
          transmissionCreated: false,
        }),
      }),
      f.prisma,
    );
  });

  it('replays an identical replacement idempotently without creating another draft', async () => {
    const f = makeFixture();
    const idempotencyKey = 'b5fe6a4d-3c25-4077-8f86-8727f37b7b7d';
    const reason = 'Actualizar contexto fiscal capturado';
    const requestHash = createHash('sha256')
      .update(
        JSON.stringify({
          contractVersion: 'electronic-invoice-preparation-replacement/v1',
          tenantId: 'tenant-a',
          actorId: 'admin-a',
          billingInvoiceId: 'invoice-a',
          environment: 'PRODUCCION',
          expectedCurrentDraftId: 'draft-before',
          reason,
        }),
      )
      .digest('hex');
    f.prisma.$queryRaw.mockResolvedValueOnce([{ id: 'invoice-a' }]);
    f.prisma.electronicInvoicePreparationRevision.findUnique.mockResolvedValueOnce(
      {
        tenantId: 'tenant-a',
        billingInvoiceId: 'invoice-a',
        environment: 'PRODUCCION',
        revision: 2,
        draftId: 'draft-after',
        previousDraftId: 'draft-before',
        actorId: 'admin-a',
        reason,
        requestHash,
        createdAt: new Date('2026-12-13T12:00:00.000Z'),
        action: 'REPLACED',
      },
    );

    const receipt = await f.service.replaceDraft('invoice-a', 'PRODUCCION', {
      expectedCurrentDraftId: 'draft-before',
      reason,
      idempotencyKey,
    });

    expect(receipt).toMatchObject({
      id: 'draft-after',
      replacedDraftId: 'draft-before',
      revision: 2,
      persistence: 'REPLAYED',
    });
    expect(f.prisma.facturaElectronica.create).not.toHaveBeenCalled();
    expect(
      f.prisma.electronicInvoicePreparationRevision.create,
    ).not.toHaveBeenCalled();
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('maps PostgreSQL 40001 from a raw replacement lock to HTTP 409', async () => {
    const f = makeFixture();
    f.prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'invoice-a' }])
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError(
          'Synthetic raw query serialization failure',
          {
            code: 'P2010',
            clientVersion: '6.19.3',
            meta: {
              code: '40001',
              message: 'Synthetic serialization failure',
            },
          },
        ),
      );

    await expect(
      f.service.replaceDraft('invoice-a', 'HABILITACION', {
        expectedCurrentDraftId: 'draft-current',
        reason: 'Concurrent update requires a fresh review',
        idempotencyKey: 'ef48a4f0-47de-4f25-a33a-77b6d8e52a44',
      }),
    ).rejects.toThrow(
      'La revisión cambió de forma concurrente; vuelva a consultar antes de intentar otra sustitución.',
    );

    expect(f.getTransactionOptions()).toEqual({
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
    expect(f.prisma.facturaElectronica.findFirst).not.toHaveBeenCalled();
    expect(f.prisma.facturaElectronica.create).not.toHaveBeenCalled();
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('does not map unrelated P2010 SQLSTATEs to HTTP 409', async () => {
    const f = makeFixture();
    const rawQueryError = new Prisma.PrismaClientKnownRequestError(
      'Synthetic raw query permission failure',
      {
        code: 'P2010',
        clientVersion: '6.19.3',
        meta: { code: '42501', message: 'Synthetic permission failure' },
      },
    );
    f.prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'invoice-a' }])
      .mockRejectedValueOnce(rawQueryError);

    await expect(
      f.service.replaceDraft('invoice-a', 'HABILITACION', {
        expectedCurrentDraftId: 'draft-current',
        reason: 'Concurrent update requires a fresh review',
        idempotencyKey: 'ef48a4f0-47de-4f25-a33a-77b6d8e52a44',
      }),
    ).rejects.toBe(rawQueryError);
    expect(f.prisma.facturaElectronica.create).not.toHaveBeenCalled();
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('rejects a stale expected draft before creating or auditing a replacement', async () => {
    const f = makeFixture();
    f.prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'invoice-a' }])
      .mockResolvedValueOnce([
        { currentDraftId: 'draft-current', revision: 3, version: 3 },
      ]);
    f.prisma.electronicInvoicePreparationRevision.findUnique.mockResolvedValueOnce(
      null,
    );

    await expect(
      f.service.replaceDraft('invoice-a', 'HABILITACION', {
        expectedCurrentDraftId: 'draft-stale',
        reason: 'Actualizar contexto fiscal capturado',
        idempotencyKey: 'c2f1b07c-2de8-4511-a89f-33b0066ad477',
      }),
    ).rejects.toThrow('El borrador actual cambió');
    expect(f.prisma.facturaElectronica.create).not.toHaveBeenCalled();
    expect(
      f.prisma.electronicInvoicePreparationRevision.create,
    ).not.toHaveBeenCalled();
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('requires ADMIN for lifecycle history and replacement without granting tax authority', async () => {
    const f = makeFixture(UserRole.OPERADOR);

    await expect(
      f.service.readDraftHistory('invoice-a', 'HABILITACION'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      f.service.replaceDraft('invoice-a', 'HABILITACION', {
        expectedCurrentDraftId: 'draft-current',
        reason: 'Revisar borrador fiscal actual',
        idempotencyKey: '75d62a5e-2d94-4cd1-9599-a6f0a8f0dc45',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(f.prisma.invoice.findFirst).not.toHaveBeenCalled();
    expect(f.prisma.$queryRaw).not.toHaveBeenCalled();
    expect(f.prisma.facturaElectronica.create).not.toHaveBeenCalled();
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('returns a tenant-scoped lifecycle projection without fiscal snapshots', async () => {
    const f = makeFixture();
    f.prisma.electronicInvoicePreparationCurrent.findUnique.mockResolvedValueOnce(
      {
        currentDraftId: 'draft-current',
        revision: 2,
      },
    );
    f.prisma.electronicInvoicePreparationRevision.findMany.mockResolvedValueOnce(
      [
        {
          revision: 1,
          draftId: 'draft-old',
          previousDraftId: null,
          action: 'CREATED',
          actorId: 'admin-a',
          reason: null,
          createdAt: new Date('2026-12-12T15:00:00.000Z'),
        },
        {
          revision: 2,
          draftId: 'draft-current',
          previousDraftId: 'draft-old',
          action: 'REPLACED',
          actorId: 'admin-a',
          reason: 'Actualizar contexto fiscal capturado',
          createdAt: new Date('2026-12-12T16:00:00.000Z'),
        },
      ],
    );
    f.prisma.facturaElectronica.findFirst.mockResolvedValueOnce({
      id: 'draft-current',
      estado: 'BORRADOR',
      ambientePreparacion: 'HABILITACION',
      versionBorradorPreparacion: 'electronic-invoice-preparation-draft/v3',
      hashOrigenPreparacion: 'a'.repeat(64),
      hashContextoPreparacion: 'b'.repeat(64),
      lineasBorradorEsperadas: 1,
      prefijo: null,
      numero: null,
      fechaEmision: null,
      rangoNumeracionId: null,
      cufe: null,
      lineas: [persistedDraftLine('a'.repeat(64))],
      transmisiones: [],
      transiciones: [],
    });

    const history = await f.service.readDraftHistory(
      'invoice-a',
      'HABILITACION',
    );

    expect(history).toMatchObject({
      billingInvoiceId: 'invoice-a',
      environment: 'HABILITACION',
      currentDraftId: 'draft-current',
      currentRevision: 2,
      canReplaceCurrent: true,
      revisions: [
        { draftId: 'draft-old', action: 'CREATED', isCurrent: false },
        {
          draftId: 'draft-current',
          previousDraftId: 'draft-old',
          action: 'REPLACED',
          isCurrent: true,
        },
      ],
    });
    expect(JSON.stringify(history)).not.toContain('productoSnapshot');
    expect(
      f.prisma.electronicInvoicePreparationRevision.findMany,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'tenant-a',
          billingInvoiceId: 'invoice-a',
          environment: 'HABILITACION',
        },
      }),
    );
  });

  it('does not disclose preparation history for an invoice outside the tenant', async () => {
    const f = makeFixture();
    f.prisma.invoice.findFirst.mockResolvedValueOnce(null);

    await expect(
      f.service.readDraftHistory('foreign-invoice', 'PRODUCCION'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(
      f.prisma.electronicInvoicePreparationRevision.findMany,
    ).not.toHaveBeenCalled();
  });
  it('reuses the same tagged draft idempotently and never creates a replacement', async () => {
    const f = makeFixture();
    f.prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'invoice-a' }])
      .mockResolvedValueOnce([
        {
          currentDraftId: 'persisted-draft-a',
          revision: 1,
          version: 1,
        },
      ]);
    const preview = await f.service.buildDraft('invoice-a', 'HABILITACION');
    f.prisma.facturaElectronica.findFirst.mockResolvedValueOnce({
      id: 'persisted-draft-a',
      estado: 'BORRADOR',
      createdAt: new Date('2026-12-12T14:00:00.000Z'),
      ambientePreparacion: 'HABILITACION',
      versionBorradorPreparacion: 'electronic-invoice-preparation-draft/v3',
      hashOrigenPreparacion: preview.context.billingSnapshotHash,
      hashContextoPreparacion: preview.context.sourceHash,
      lineasBorradorEsperadas: preview.lines.length,
      lineas: [persistedDraftLine(preview.context.billingSnapshotHash)],
      transmisiones: [],
    });

    const receipt = await f.service.persistDraft('invoice-a', 'HABILITACION');

    expect(receipt).toMatchObject({
      id: 'persisted-draft-a',
      persistence: 'REUSED',
      billingSnapshotHash: preview.context.billingSnapshotHash,
      preparationHash: preview.context.sourceHash,
    });
    expect(f.prisma.facturaElectronica.create).not.toHaveBeenCalled();
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('fails closed when replacement invalidates the repeatable-read current pointer', async () => {
    const f = makeFixture();
    jest.useFakeTimers().setSystemTime(new Date('2026-12-13T15:00:00.000Z'));
    try {
      const observedLockQueries: string[] = [];
      f.prisma.$queryRaw.mockImplementation((parts: TemplateStringsArray) => {
        const query = parts.join('');
        observedLockQueries.push(query);
        if (query.includes('FROM "invoices"')) {
          return Promise.resolve([{ id: 'invoice-a' }]);
        }
        if (query.includes('FROM "electronic_invoice_preparation_currents"')) {
          return Promise.reject(
            new Prisma.PrismaClientKnownRequestError(
              'Concurrent pointer update invalidated the repeatable-read snapshot',
              { code: 'P2034', clientVersion: '6.19.3' },
            ),
          );
        }
        return Promise.resolve([]);
      });

      await expect(
        f.service.persistDraft('invoice-a', 'PRODUCCION'),
      ).rejects.toThrow(
        'La preparación fiscal cambió durante la solicitud; vuelva a consultar antes de reintentar.',
      );

      expect(f.getTransactionOptions()).toEqual({
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      });
      expect(observedLockQueries[0]).toContain('FROM "invoices"');
      expect(observedLockQueries[0]).toContain('FOR UPDATE');
      expect(observedLockQueries[1]).toContain(
        'FROM "electronic_invoice_preparation_currents"',
      );
      expect(observedLockQueries[1]).toContain('FOR UPDATE');
      expect(f.prisma.facturaElectronica.findFirst).not.toHaveBeenCalled();
      expect(f.prisma.facturaElectronica.create).not.toHaveBeenCalled();
      expect(f.audit.log).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('fails closed when unique-create recovery races a current-pointer replacement', async () => {
    const f = makeFixture();
    f.prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'invoice-a' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'invoice-a' }])
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError(
          'Concurrent pointer update invalidated the recovery snapshot',
          { code: 'P2034', clientVersion: '6.19.3' },
        ),
      );
    f.prisma.facturaElectronica.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.19.3',
        meta: {
          target: 'facturas_electronicas_preparation_draft_identity_key',
        },
      }),
    );

    await expect(
      f.service.persistDraft('invoice-a', 'HABILITACION'),
    ).rejects.toThrow(
      'La preparación fiscal cambió durante la recuperación concurrente; vuelva a consultar antes de reintentar.',
    );
    expect(f.getTransactionOptions()).toEqual({
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
    expect(f.prisma.facturaElectronica.create).toHaveBeenCalledTimes(1);
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('refuses same-environment reuse when the real preparation context changes', async () => {
    const f = makeFixture();
    jest.useFakeTimers().setSystemTime(new Date('2026-12-12T15:00:00.000Z'));
    try {
      const original = await f.service.buildDraft('invoice-a', 'HABILITACION');
      f.prisma.$queryRaw
        .mockResolvedValueOnce([{ id: 'invoice-a' }])
        .mockResolvedValueOnce([
          {
            currentDraftId: 'persisted-draft-a',
            revision: 1,
            version: 1,
          },
        ]);
      f.prisma.facturaElectronica.findFirst.mockResolvedValueOnce({
        id: 'persisted-draft-a',
        estado: 'BORRADOR',
        createdAt: new Date('2026-12-12T15:00:00.000Z'),
        ambientePreparacion: 'HABILITACION',
        versionBorradorPreparacion: 'electronic-invoice-preparation-draft/v3',
        hashOrigenPreparacion: original.context.billingSnapshotHash,
        hashContextoPreparacion: original.context.sourceHash,
        lineasBorradorEsperadas: original.lines.length,
        lineas: [persistedDraftLine(original.context.billingSnapshotHash)],
        transmisiones: [],
      });

      jest.setSystemTime(new Date('2026-12-13T15:00:00.000Z'));
      const retry = await f.service.buildDraft('invoice-a', 'HABILITACION');

      expect(retry.context.billingSnapshotHash).toBe(
        original.context.billingSnapshotHash,
      );
      expect(retry.context.sourceHash).not.toBe(original.context.sourceHash);
      await expect(
        f.service.persistDraft('invoice-a', 'HABILITACION'),
      ).rejects.toThrow(
        'El contexto fiscal de preparación cambió; el borrador existente no se actualizará automáticamente.',
      );
      expect(f.prisma.facturaElectronica.create).not.toHaveBeenCalled();
      expect(f.audit.log).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    'missing source line',
    'duplicated source line',
    'unexpected source line',
    'line with another stable hash',
    'incorrect expected count',
  ])('does not reuse a persisted draft with an %s', async (invalidity) => {
    const items = ['line-a', 'line-b'].map((id) => ({
      id,
      productServiceId: `product-${id}`,
      descripcion: 'Servicio',
      unidadComercialSnapshot: 'servicio',
      unidadComercialSource: 'PRODUCT_DEFAULT',
      unidadComercialCapturedAt: new Date('2026-12-01T12:00:00.000Z'),
      fiscalUnitCandidateSnapshot: null,
      fiscalUnitSelectionSource: null,
      fiscalUnitCapturedAt: null,
      cantidad: new Prisma.Decimal('0.625'),
      valorUnitario: new Prisma.Decimal('80.00'),
      subtotal: new Prisma.Decimal('50.00'),
      porcentajeImpuesto: new Prisma.Decimal('19.00'),
      valorImpuesto: new Prisma.Decimal('9.50'),
    }));
    const f = makeFixture(UserRole.ADMIN, {
      subtotal: new Prisma.Decimal('100.00'),
      impuestos: new Prisma.Decimal('19.00'),
      total: new Prisma.Decimal('119.00'),
      items,
    });
    const preview = await f.service.buildDraft('invoice-a', 'HABILITACION');
    const expectedLines = [
      persistedDraftLine(preview.context.billingSnapshotHash, 'line-a'),
      persistedDraftLine(preview.context.billingSnapshotHash, 'line-b'),
    ];
    let lines = expectedLines;
    let expectedCount = expectedLines.length;
    switch (invalidity) {
      case 'missing source line':
        lines = expectedLines.slice(0, 1);
        break;
      case 'duplicated source line':
        lines = [expectedLines[0], expectedLines[0]];
        break;
      case 'unexpected source line':
        lines = [
          expectedLines[0],
          persistedDraftLine(preview.context.billingSnapshotHash, 'other-line'),
        ];
        break;
      case 'line with another stable hash':
        lines = [
          expectedLines[0],
          persistedDraftLine('f'.repeat(64), 'line-b'),
        ];
        break;
      case 'incorrect expected count':
        expectedCount -= 1;
        break;
    }
    f.prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'invoice-a' }])
      .mockResolvedValueOnce([
        {
          currentDraftId: 'persisted-draft-a',
          revision: 1,
          version: 1,
        },
      ]);
    f.prisma.facturaElectronica.findFirst.mockResolvedValueOnce({
      id: 'persisted-draft-a',
      estado: 'BORRADOR',
      createdAt: new Date('2026-12-12T14:00:00.000Z'),
      ambientePreparacion: 'HABILITACION',
      versionBorradorPreparacion: 'electronic-invoice-preparation-draft/v3',
      hashOrigenPreparacion: preview.context.billingSnapshotHash,
      hashContextoPreparacion: preview.context.sourceHash,
      lineasBorradorEsperadas: expectedCount,
      lineas: lines,
      transmisiones: [],
    });

    await expect(
      f.service.persistDraft('invoice-a', 'HABILITACION'),
    ).rejects.toThrow(
      'Las líneas congeladas del borrador persistido no coinciden con la factura; requiere conciliación.',
    );
    expect(f.prisma.facturaElectronica.create).not.toHaveBeenCalled();
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('recovers a unique-create race by re-reading the matching draft without duplicate audit or creation', async () => {
    const f = makeFixture();
    const preview = await f.service.buildDraft('invoice-a', 'HABILITACION');
    const persisted = {
      id: 'persisted-draft-after-race',
      estado: 'BORRADOR',
      createdAt: new Date('2026-12-12T15:00:00.000Z'),
      ambientePreparacion: 'HABILITACION',
      versionBorradorPreparacion: 'electronic-invoice-preparation-draft/v3',
      hashOrigenPreparacion: preview.context.billingSnapshotHash,
      hashContextoPreparacion: preview.context.sourceHash,
      lineasBorradorEsperadas: preview.lines.length,
      lineas: [persistedDraftLine(preview.context.billingSnapshotHash)],
      transmisiones: [],
    };
    f.prisma.$queryRaw
      .mockResolvedValueOnce([{ id: 'invoice-a' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'invoice-a' }])
      .mockResolvedValueOnce([
        { currentDraftId: persisted.id, revision: 1, version: 1 },
      ]);
    f.prisma.facturaElectronica.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(persisted);
    f.prisma.facturaElectronica.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.19.3',
        meta: {
          target: 'facturas_electronicas_preparation_draft_identity_key',
        },
      }),
    );

    const receipt = await f.service.persistDraft('invoice-a', 'HABILITACION');

    expect(receipt).toMatchObject({
      id: 'persisted-draft-after-race',
      persistence: 'REUSED',
      billingSnapshotHash: preview.context.billingSnapshotHash,
      preparationHash: preview.context.sourceHash,
    });
    expect(f.prisma.facturaElectronica.create).toHaveBeenCalledTimes(1);
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('does not infer a line discount that Billing did not freeze explicitly', async () => {
    const f = makeFixture(UserRole.ADMIN, {
      subtotal: new Prisma.Decimal('90.00'),
      impuestos: new Prisma.Decimal('19.00'),
      total: new Prisma.Decimal('109.00'),
      items: [
        {
          id: 'line-a',
          productServiceId: 'product-a',
          descripcion: 'Servicio con diferencia de subtotal',
          unidadComercialSnapshot: 'servicio',
          unidadComercialSource: 'PRODUCT_DEFAULT',
          unidadComercialCapturedAt: new Date('2026-12-01T12:00:00.000Z'),
          fiscalUnitCandidateSnapshot: null,
          fiscalUnitSelectionSource: null,
          fiscalUnitCapturedAt: null,
          cantidad: new Prisma.Decimal('1.250'),
          valorUnitario: new Prisma.Decimal('80.00'),
          subtotal: new Prisma.Decimal('90.00'),
          porcentajeImpuesto: new Prisma.Decimal('19.00'),
          valorImpuesto: new Prisma.Decimal('19.00'),
        },
      ],
    });

    await expect(
      f.service.persistDraft('invoice-a', 'PRODUCCION'),
    ).rejects.toThrow(
      'La línea no conserva todos los importes comerciales necesarios para guardarse sin inferencias.',
    );
    expect(f.prisma.facturaElectronica.create).not.toHaveBeenCalled();
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('does not persist historical lines without a frozen tax amount', async () => {
    const f = makeFixture(UserRole.ADMIN, {
      items: [
        {
          id: 'line-a',
          productServiceId: 'product-a',
          descripcion: 'Servicio',
          unidadComercialSnapshot: null,
          unidadComercialSource: null,
          unidadComercialCapturedAt: null,
          fiscalUnitCandidateSnapshot: null,
          fiscalUnitSelectionSource: null,
          fiscalUnitCapturedAt: null,
          cantidad: new Prisma.Decimal('1.250'),
          valorUnitario: new Prisma.Decimal('80.00'),
          subtotal: new Prisma.Decimal('100.00'),
          porcentajeImpuesto: null,
          valorImpuesto: null,
        },
      ],
    });

    await expect(
      f.service.persistDraft('invoice-a', 'PRODUCCION'),
    ).rejects.toThrow(
      'La línea no conserva todos los importes comerciales necesarios para guardarse sin inferencias.',
    );
    expect(f.prisma.facturaElectronica.create).not.toHaveBeenCalled();
  });

  it('requires ADMIN before building or writing a persisted draft', async () => {
    const f = makeFixture(UserRole.OPERADOR);

    await expect(
      f.service.persistDraft('invoice-a', 'PRODUCCION'),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(f.preflight.evaluateBillingInvoice).not.toHaveBeenCalled();
    expect(f.prisma.facturaElectronica.create).not.toHaveBeenCalled();
    expect(f.audit.log).not.toHaveBeenCalled();
  });

  it('builds an advisory draft from tenant-scoped Billing and master data in one read transaction', async () => {
    const f = makeFixture();

    const draft = await f.service.buildDraft('invoice-a', 'PRODUCCION');

    expect(f.getTransactionOptions()).toEqual({
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
    expect(f.prisma.tenant.findFirst).toHaveBeenCalledTimes(1);
    expect(f.getCapturedTenantSelect()).toMatchObject({
      razonSocial: true,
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
    });
    expect(f.getCapturedTenantSelect()).not.toHaveProperty('direccion');
    expect(f.getCapturedTenantSelect()).not.toHaveProperty('municipio');
    expect(f.getCapturedInvoiceSelect()).toMatchObject({
      terceroTipoPersonaSnapshot: true,
      terceroDireccionFiscalSnapshot: true,
      terceroUbicacionFiscalCapturadaEnSnapshot: true,
    });
    expect(f.prisma.perfilEmisorElectronico.findFirst).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-a', ambiente: 'PRODUCCION' },
      select: {
        id: true,
        ambiente: true,
        responsabilidadesTributarias: true,
        responsabilidadesTributariasReferencias: true,
        zonaHorariaFiscal: true,
        rangos: {
          where: { estado: 'ACTIVO' },
          select: { id: true },
        },
      },
    });
    expect(f.prisma.customer.findFirst).toHaveBeenCalledWith({
      where: { id: 'customer-a', tenantId: 'tenant-a' },
      select: {
        id: true,
        razonSocial: true,
        nit: true,
        direccion: true,
        status: true,
      },
    });
    expect(f.getCapturedThirdPartySelect()).toMatchObject({
      tipoPersona: true,
      direccionFiscal: true,
      municipioFiscalCodigoDane: true,
      catalogoMunicipioFiscalVersion: true,
    });
    expect(f.preflight.evaluateBillingInvoice).toHaveBeenCalledWith(
      'invoice-a',
    );
    expect(
      f.prisma.electronicInvoicePaymentDeclaration.findFirst,
    ).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-a', billingInvoiceId: 'invoice-a' },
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
    });
    expect(draft).toMatchObject({
      context: {
        tenantId: 'tenant-a',
        billingInvoiceId: 'invoice-a',
        environment: 'PRODUCCION',
        consistency: 'ADVISORY_READ_ONLY_RECHECK_REQUIRED_BEFORE_ISSUANCE',
      },
      dates: {
        timeZone: 'America/Bogota',
        timeZoneStatus: 'VALID',
      },
      source: { invoiceNumber: 'FAC-100' },
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      sideEffects: {
        databaseWrites: false,
        numberingConsumed: false,
        transmissionsCreated: false,
      },
      issuer: {
        address: 'Dirección fiscal declarada',
        city: 'Medellín',
        department: 'Antioquia',
        municipality: {
          code: '05001',
          name: 'Medellín',
        },
      },
    });
    expect(typeof draft.dates.preparationDate).toBe('string');
    expect(draft.dates.catalogEvaluationDate).toBe(draft.dates.preparationDate);
    expect(draft.sourceIntegrity).toEqual({ status: 'CONSISTENT', issues: [] });
  });

  it('uses a persisted explicit issuer candidate without resolving its unverified validity', async () => {
    const f = makeFixture();
    const [candidate] = findFiscalCatalogCandidates(
      'DIAN_FE_TAX_RESPONSIBILITY',
      ({ code }) => code === 'O-13',
    );
    if (!candidate)
      throw new Error('Pinned official candidate O-13 is required.');
    f.prisma.perfilEmisorElectronico.findFirst.mockResolvedValueOnce({
      id: 'profile-a',
      ambiente: 'PRODUCCION',
      responsabilidadesTributarias: ['O-13'],
      responsabilidadesTributariasReferencias: [
        {
          declarationValue: 'O-13',
          selectionSource: 'ADMIN_EXPLICIT_CANDIDATE_SELECTION',
          selectedAt: '2026-12-11T12:00:00.000Z',
          candidate,
        },
      ],
      zonaHorariaFiscal: 'America/Bogota',
      rangos: [{ id: 'range-a' }],
    });

    const draft = await f.service.buildDraft('invoice-a', 'PRODUCCION');

    expect(draft.issuer.profile.status).toBe('DECLARED_NOT_VERIFIED');
    if (draft.issuer.profile.status !== 'DECLARED_NOT_VERIFIED') {
      throw new Error('Expected the configured issuer profile.');
    }
    expect(draft.issuer.profile.declaredTaxResponsibilities[0]).toMatchObject({
      sourceValue: 'O-13',
      selectedReference: {
        selectionSource: 'ADMIN_EXPLICIT_CANDIDATE_SELECTION',
        candidate: { code: 'O-13', validFrom: null, catalogVersion: null },
      },
      resolution: {
        status: 'PENDING',
        reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      },
    });
    expect(draft.pendingRequirements).toContainEqual(
      expect.objectContaining({ code: 'ISSUER_TAX_RESPONSIBILITY_MAPPING' }),
    );
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
  });

  it('rejects invalid environment before opening a database transaction', async () => {
    const f = makeFixture();

    await expect(
      f.service.buildDraft('invoice-a', 'MATIAS'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(f.execute).not.toHaveBeenCalled();
  });

  it('fails closed for a non-admin execution context before querying tenant data', async () => {
    const f = makeFixture(UserRole.OPERADOR);

    await expect(
      f.service.buildDraft('invoice-a', 'HABILITACION'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(f.prisma.tenant.findFirst).not.toHaveBeenCalled();
  });

  it('does not distinguish a missing source from one outside the tenant', async () => {
    const f = makeFixture();
    f.prisma.invoice.findFirst.mockResolvedValue(null);

    await expect(
      f.service.buildDraft('invoice-from-tenant-b', 'PRODUCCION'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(f.prisma.invoice.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'invoice-from-tenant-b', tenantId: 'tenant-a' },
      }),
    );
    expect(f.preflight.evaluateBillingInvoice).not.toHaveBeenCalled();
  });

  it('does not select provider credentials or inspect receipts', async () => {
    const f = makeFixture();

    const draft = await f.service.buildDraft('invoice-a', 'PRODUCCION');

    const tenantSelect = f.getCapturedTenantSelect();
    expect(tenantSelect).not.toBeNull();
    expect(tenantSelect).not.toHaveProperty('feTecnicoId');
    expect(tenantSelect).not.toHaveProperty('feTecnicoKey');
    expect(f.prisma).not.toHaveProperty('customerReceipt');
    expect(JSON.stringify(draft)).not.toMatch(
      /feTecnico(Key|Id)|secret|credential/i,
    );
    expect(draft.payment.customerReceiptsConsulted).toBe(false);
    expect(draft.payment.status).toBe('UNDECLARED');
    expect(draft.payment.declaration).toBeNull();
  });

  it('does not fall back to the generic Tenant address when fiscal location is not declared', async () => {
    const f = makeFixture();
    f.prisma.tenant.findFirst.mockResolvedValue({
      id: 'tenant-a',
      razonSocial: 'Emisor sintético',
      nombre: 'Emisor',
      nit: '800000001',
      digitoVerif: '1',
      direccion: 'Dirección comercial heredada',
      ciudad: 'Ciudad comercial heredada',
      departamento: 'Departamento comercial heredado',
      municipio: {
        id: 'municipality-a',
        codigo: '11001',
        nombre: 'Bogotá, D.C.',
        departamento: 'Bogotá, D.C.',
      },
      electronicInvoiceIssuerLocation: null,
    });

    const draft = await f.service.buildDraft('invoice-a', 'PRODUCCION');

    expect(draft.issuer).toMatchObject({
      address: null,
      city: null,
      department: null,
      municipality: null,
    });
  });

  it('marks cross-tenant or missing buyer masters as integrity review without replacing snapshots', async () => {
    const f = makeFixture();
    f.prisma.customer.findFirst.mockResolvedValue(null);
    f.prisma.tercero.findFirst.mockResolvedValue(null);

    const draft = await f.service.buildDraft('invoice-a', 'PRODUCCION');

    expect(draft.sourceIntegrity.status).toBe('REQUIRES_REVIEW');
    expect(draft.sourceIntegrity.issues.map(({ code }) => code)).toEqual([
      'CUSTOMER_MASTER_NOT_FOUND_IN_TENANT',
      'THIRD_PARTY_MASTER_NOT_FOUND_IN_TENANT',
    ]);
    expect(draft.buyer.commercialSnapshot.customer.legalName).toBe(
      'Cliente congelado',
    );
    expect(draft.buyer.currentMasterSuggestions.customer).toBeNull();
  });

  it('does not silently treat changed buyer master identity as matching the frozen invoice', async () => {
    const f = makeFixture(UserRole.ADMIN, {
      terceroTipoPersonaSnapshot: 'NATURAL',
    });
    f.prisma.customer.findFirst.mockResolvedValue({
      id: 'customer-a',
      razonSocial: 'Cliente cambiado',
      nit: '900000002',
      direccion: 'Carrera 2',
      status: 'ACTIVE',
    });
    f.prisma.tercero.findFirst.mockResolvedValue({
      id: 'third-party-a',
      razonSocial: 'Tercero cambiado',
      nombreComercial: null,
      tipoDocumento: 'CC',
      numeroDocumento: '900000002',
      digitoVerificacion: '2',
      tipoPersona: 'JURIDICA',
      direccion: 'Carrera 2',
      direccionFiscal: 'Dirección fiscal actual',
      municipioFiscalId: 'fiscal-municipality-current',
      municipioFiscalCodigoDane: '05001',
      municipioFiscalNombre: 'Medellín',
      departamentoFiscalCodigoDane: '05',
      departamentoFiscal: 'Antioquia',
      catalogoMunicipioFiscalId: 'DANE_DIVIPOLA_MGN_2025',
      catalogoMunicipioFiscalVersion: '2025',
      ubicacionFiscalCapturadaEn: new Date('2026-12-01T12:00:00.000Z'),
      municipio: null,
    });

    const draft = await f.service.buildDraft('invoice-a', 'PRODUCCION');

    expect(draft.sourceIntegrity.status).toBe('REQUIRES_REVIEW');
    expect(draft.sourceIntegrity.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT',
          path: 'buyer.currentMasterSuggestions.customer.legalName',
        }),
        expect.objectContaining({
          code: 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT',
          path: 'buyer.currentMasterSuggestions.customer.taxId',
        }),
        expect.objectContaining({
          code: 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT',
          path: 'buyer.currentMasterSuggestions.thirdParty.legalName',
        }),
        expect.objectContaining({
          code: 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT',
          path: 'buyer.currentMasterSuggestions.thirdParty.documentType',
        }),
        expect.objectContaining({
          code: 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT',
          path: 'buyer.currentMasterSuggestions.thirdParty.personType',
        }),
        expect.objectContaining({
          code: 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT',
          path: 'buyer.currentMasterSuggestions.thirdParty.documentNumber',
        }),
        expect.objectContaining({
          code: 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT',
          path: 'buyer.currentMasterSuggestions.thirdParty.verificationDigit',
        }),
      ]),
    );
    expect(draft.buyer.commercialSnapshot.customer).toEqual({
      legalName: 'Cliente congelado',
      taxId: '900000001',
    });
    expect(draft.buyer.commercialSnapshot.thirdParty).toEqual({
      legalName: 'Tercero congelado',
      documentType: 'NIT',
      personType: 'NATURAL',
      documentNumber: '900000001',
      verificationDigit: '1',
    });
    expect(draft.buyer.fiscalLocationSnapshot).toMatchObject({
      source: 'NOT_CAPTURED_HISTORICALLY',
      address: null,
      municipality: null,
    });
    expect(
      draft.buyer.currentMasterSuggestions.thirdParty?.fiscalLocation,
    ).toMatchObject({
      address: 'Dirección fiscal actual',
      municipality: {
        daneCode: '05001',
        departmentDaneCode: '05',
      },
      catalogId: 'DANE_DIVIPOLA_MGN_2025',
      catalogVersion: '2025',
    });
    expect(draft.pendingRequirements).toContainEqual(
      expect.objectContaining({ code: 'BUYER_FISCAL_LOCATION_REQUIRED' }),
    );
    expect(draft.buyer.currentMasterSuggestions.thirdParty?.personType).toBe(
      'JURIDICA',
    );
    expect(draft.buyer.personType.resolution).toMatchObject({
      status: 'RESOLVED',
      reference: {
        code: '2',
        catalogVersion: '1.9',
        validFrom: '2024-05-01',
      },
    });
    expect(draft.pendingRequirements).not.toContainEqual(
      expect.objectContaining({ code: 'BUYER_PERSON_TYPE_MAPPING' }),
    );
    expect(draft.candidateSnapshotV2.status).toBe('NOT_BUILDABLE');
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
    expect(JSON.stringify(draft.sourceIntegrity.issues)).not.toMatch(
      /Cliente cambiado|900000002|Tercero cambiado/,
    );
  });

  it('compares a natural person name using the same components frozen by Billing', async () => {
    const f = makeFixture(UserRole.ADMIN, {
      terceroRazonSocialSnapshot: 'Ana María Pérez',
      terceroTipoDocumentoSnapshot: 'CC',
      terceroNumeroDocumentoSnapshot: '1001',
      terceroDigitoVerificacionSnapshot: null,
    });
    f.prisma.tercero.findFirst.mockResolvedValue({
      id: 'third-party-a',
      razonSocial: null,
      nombreComercial: null,
      tipoDocumento: 'CC',
      numeroDocumento: '1001',
      digitoVerificacion: null,
      tipoPersona: 'NATURAL',
      primerNombre: 'Ana',
      segundoNombre: 'María',
      primerApellido: 'Pérez',
      segundoApellido: null,
      direccion: null,
      municipio: null,
    });

    const draft = await f.service.buildDraft('invoice-a', 'PRODUCCION');

    expect(draft.sourceIntegrity).toEqual({ status: 'CONSISTENT', issues: [] });
    expect(draft.buyer.commercialSnapshot.thirdParty.legalName).toBe(
      'Ana María Pérez',
    );
  });

  it('does not infer the buyer person type from the mutable current master', async () => {
    const f = makeFixture();

    const draft = await f.service.buildDraft('invoice-a', 'PRODUCCION');

    expect(draft.buyer.commercialSnapshot.thirdParty.personType).toBeNull();
    expect(draft.buyer.currentMasterSuggestions.thirdParty?.personType).toBe(
      'JURIDICA',
    );
    expect(draft.buyer.personType.resolution.status).toBe('PENDING');
    expect(draft.pendingRequirements).toContainEqual(
      expect.objectContaining({
        code: 'BUYER_PERSON_TYPE_MAPPING',
        path: 'buyer.commercialSnapshot.thirdParty.personType',
      }),
    );
    expect(draft.candidateSnapshotV2.status).toBe('NOT_BUILDABLE');
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
  });

  it('uses a frozen buyer fiscal location and reports differences from the current master', async () => {
    const capturedAt = new Date('2026-12-02T11:00:00.000Z');
    const f = makeFixture(UserRole.ADMIN, {
      terceroDireccionFiscalSnapshot: 'Dirección congelada 1',
      terceroMunicipioFiscalIdSnapshot: 'frozen-municipality',
      terceroMunicipioFiscalCodigoDaneSnapshot: '05001',
      terceroMunicipioFiscalNombreSnapshot: 'Medellín',
      terceroDepartamentoFiscalCodigoDaneSnapshot: '05',
      terceroDepartamentoFiscalSnapshot: 'Antioquia',
      terceroCatalogoMunicipioFiscalIdSnapshot: 'DANE_DIVIPOLA_MGN_2025',
      terceroCatalogoMunicipioFiscalVersionSnapshot: '2025',
      terceroUbicacionFiscalOrigenSnapshot:
        'THIRD_PARTY_DECLARED_FISCAL_LOCATION',
      terceroUbicacionFiscalCapturadaEnSnapshot: capturedAt,
    });

    const draft = await f.service.buildDraft('invoice-a', 'PRODUCCION');

    expect(draft.buyer.fiscalLocationSnapshot).toEqual({
      source: 'BILLING_FROZEN_SNAPSHOT',
      address: 'Dirección congelada 1',
      municipality: {
        id: 'frozen-municipality',
        daneCode: '05001',
        name: 'Medellín',
        departmentDaneCode: '05',
        departmentName: 'Antioquia',
      },
      catalogId: 'DANE_DIVIPOLA_MGN_2025',
      catalogVersion: '2025',
      capturedAt: capturedAt.toISOString(),
    });
    expect(
      draft.buyer.currentMasterSuggestions.thirdParty?.fiscalLocation.address,
    ).toBe('Dirección fiscal actual');
    expect(draft.buyer.fiscalLocationReference).toMatchObject({
      status: 'PENDING',
      catalogId: 'DIAN_FE_MUNICIPALITY',
      reason: 'CATALOG_VALIDITY_NOT_VERIFIED',
      candidate: {
        status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN',
        label: 'MEDELLÍN',
      },
    });
    expect(draft.sourceIntegrity.issues).toContainEqual({
      code: 'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
      path: 'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.address',
    });
    expect(draft.sourceIntegrity.issues).toContainEqual({
      code: 'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
      path: 'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.municipalityId',
    });
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
    expect(draft.sideEffects).toMatchObject({
      databaseWrites: false,
      ledgerEntriesCreated: false,
      numberingConsumed: false,
      transmissionsCreated: false,
    });
  });

  it('marks a buyer fiscal-location snapshot inconsistent when provenance is missing', async () => {
    const f = makeFixture(UserRole.ADMIN, {
      terceroDireccionFiscalSnapshot: 'Dirección sin origen congelado',
    });

    const draft = await f.service.buildDraft('invoice-a', 'PRODUCCION');

    expect(draft.buyer.fiscalLocationSnapshot).toMatchObject({
      source: 'INCONSISTENT_SNAPSHOT',
      address: 'Dirección sin origen congelado',
      capturedAt: null,
    });
    expect(draft.sourceIntegrity.issues).toContainEqual({
      code: 'BUYER_FISCAL_LOCATION_SNAPSHOT_INVALID',
      path: 'buyer.fiscalLocationSnapshot',
    });
    expect(draft.pendingRequirements).toContainEqual(
      expect.objectContaining({ code: 'BUYER_FISCAL_LOCATION_REQUIRED' }),
    );
    expect(
      draft.buyer.currentMasterSuggestions.thirdParty?.fiscalLocation.address,
    ).toBe('Dirección fiscal actual');
  });

  it('rejects a frozen DANE snapshot whose code and municipality do not match', async () => {
    const f = makeFixture(UserRole.ADMIN, {
      terceroDireccionFiscalSnapshot: 'Dirección fiscal congelada',
      terceroMunicipioFiscalIdSnapshot: 'municipio-fiscal',
      terceroMunicipioFiscalCodigoDaneSnapshot: '05002',
      terceroMunicipioFiscalNombreSnapshot: 'Medellín',
      terceroDepartamentoFiscalCodigoDaneSnapshot: '05',
      terceroDepartamentoFiscalSnapshot: 'Antioquia',
      terceroCatalogoMunicipioFiscalIdSnapshot: 'DANE_DIVIPOLA_MGN_2025',
      terceroCatalogoMunicipioFiscalVersionSnapshot: '2025',
      terceroUbicacionFiscalOrigenSnapshot:
        'THIRD_PARTY_DECLARED_FISCAL_LOCATION',
      terceroUbicacionFiscalCapturadaEnSnapshot: new Date(
        '2026-12-02T11:00:00.000Z',
      ),
    });

    const draft = await f.service.buildDraft('invoice-a', 'PRODUCCION');

    expect(draft.buyer.fiscalLocationSnapshot.source).toBe(
      'INCONSISTENT_SNAPSHOT',
    );
    expect(draft.sourceIntegrity.issues).toContainEqual({
      code: 'BUYER_FISCAL_LOCATION_SNAPSHOT_INVALID',
      path: 'buyer.fiscalLocationSnapshot',
    });
    expect(draft.finalIssuanceAuthorization).toBe('NOT_AUTHORIZED');
  });
});
