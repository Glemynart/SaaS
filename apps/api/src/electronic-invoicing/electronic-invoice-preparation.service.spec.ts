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
  const prisma = {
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
  };
  let transactionOptions:
    | { isolationLevel?: Prisma.TransactionIsolationLevel }
    | undefined;
  const execute = jest.fn(
    (
      work: (client: never, tenantContext: typeof context) => Promise<unknown>,
      options?: { isolationLevel?: Prisma.TransactionIsolationLevel },
    ) => {
      transactionOptions = options;
      return work(prisma as never, { ...context, rol });
    },
  );
  const preflight = {
    evaluateBillingInvoice: jest.fn().mockResolvedValue(preflightResult),
  };
  const service = new ElectronicInvoicePreparationService(
    { execute } as never,
    preflight as never,
  );

  return {
    service,
    execute,
    prisma,
    preflight,
    getCapturedTenantSelect: () => capturedTenantSelect,
    getCapturedInvoiceSelect: () => capturedInvoiceSelect,
    getCapturedThirdPartySelect: () => capturedThirdPartySelect,
    getTransactionOptions: () => transactionOptions,
  };
}

describe('ElectronicInvoicePreparationService', () => {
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
