import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  EstadoFacturaElectronica,
  InvoiceStatus,
  Prisma,
  TaxAuthorityCapability,
  UserRole,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { TaxAuthorityCapabilityService } from '../billing/tax-authority-capability.service';
import { ApplyFiscalTaxTreatmentDto } from './dto/apply-fiscal-tax-treatment.dto';
import {
  FiscalTaxTreatmentService,
  isExactPersistedDraftBillingSource,
} from './fiscal-tax-treatment.service';
import {
  computeBillingInvoiceSnapshotHash,
  type PreparationInvoiceSource,
} from './domain/electronic-invoice-preparation-draft';

describe('FiscalTaxTreatmentService', () => {
  const context = {
    tenantId: 'tenant-a',
    userId: 'actor-a',
    rol: UserRole.ADMIN,
    email: 'actor@example.test',
  };
  const draftVersion = 'electronic-invoice-preparation-draft/v3';
  const billingSource = {
    id: 'billing-invoice-a',
    tenantId: 'tenant-a',
    number: 'B-1',
    status: InvoiceStatus.ISSUED,
    commercialIssuedAt: '2026-12-10T12:00:00.000Z',
    commercialDueDate: null,
    subtotal: '100.00',
    taxes: '19.00',
    total: '119.00',
    customerId: 'customer-a',
    thirdPartyId: null,
    customerLegalNameSnapshot: 'Synthetic Customer',
    customerTaxIdSnapshot: '900000000',
    thirdPartyLegalNameSnapshot: null,
    thirdPartyDocumentTypeSnapshot: null,
    thirdPartyPersonTypeSnapshot: null,
    thirdPartyDocumentNumberSnapshot: null,
    thirdPartyVerificationDigitSnapshot: null,
    thirdPartyFiscalAddressSnapshot: null,
    thirdPartyFiscalMunicipalityIdSnapshot: null,
    thirdPartyFiscalMunicipalityDaneCodeSnapshot: null,
    thirdPartyFiscalMunicipalityNameSnapshot: null,
    thirdPartyFiscalDepartmentDaneCodeSnapshot: null,
    thirdPartyFiscalDepartmentNameSnapshot: null,
    thirdPartyFiscalMunicipalityCatalogIdSnapshot: null,
    thirdPartyFiscalMunicipalityCatalogVersionSnapshot: null,
    thirdPartyFiscalLocationSourceSnapshot: null,
    thirdPartyFiscalLocationCapturedAtSnapshot: null,
    lines: [
      {
        id: 'billing-line-a',
        productServiceId: 'product-a',
        description: 'Synthetic item',
        commercialUnitSnapshot: null,
        commercialUnitSource: null,
        commercialUnitCapturedAt: null,
        fiscalUnitCandidateSnapshot: null,
        fiscalUnitSelectionSource: null,
        fiscalUnitCapturedAt: null,
        quantity: '1.000',
        unitPrice: '100.00',
        subtotal: '100.00',
        taxRate: '19.00',
        taxes: '19.00',
      },
    ],
  } as PreparationInvoiceSource;
  const sourceHash = computeBillingInvoiceSnapshotHash(
    'tenant-a',
    billingSource,
  );
  const persistedBillingLine = {
    id: 'line-a',
    productServiceId: 'product-a',
    descripcion: 'Synthetic item',
    unidad: null,
    cantidad: new Prisma.Decimal('1.000'),
    valorUnitario: new Prisma.Decimal('100.00'),
    descuento: new Prisma.Decimal('0.00'),
    porcentajeImpuesto: new Prisma.Decimal('19.00'),
    subtotal: new Prisma.Decimal('100.00'),
    impuestos: new Prisma.Decimal('19.00'),
    total: new Prisma.Decimal('119.00'),
    productoSnapshot: {
      source: 'BILLING_FROZEN_LINE',
      sourceBillingLineId: 'billing-line-a',
      sourceHash,
      commercialUnit: {
        value: null,
        source: 'NOT_CAPTURED_HISTORICALLY',
        capturedAt: null,
      },
      fiscalUnitResolution: { status: 'PENDING' },
    },
  };
  const dto: ApplyFiscalTaxTreatmentDto = {
    decisionId: 'decision-a',
    applicabilityEvidenceId: 'evidence-a',
    applicableOn: '2026-12-10',
  };

  function setup(input: {
    readonly version: string | null;
    readonly environment: 'HABILITACION' | 'PRODUCCION' | null;
    readonly billingInvoiceId: string | null;
    readonly lineSnapshot?: unknown;
  }) {
    let currentDraftId = 'draft-a';
    let productLockExists = true;
    const tx = {
      $queryRaw: jest.fn().mockImplementation((parts: TemplateStringsArray) => {
        const query = parts.join('');
        if (
          query.includes('FROM "lineas_facturas_electronicas" AS line') &&
          query.includes('FOR UPDATE OF line, invoice')
        ) {
          return [{ id: 'line-a' }];
        }
        if (query.includes('FROM "lineas_facturas_electronicas" AS line')) {
          return [
            {
              lineId: 'line-a',
              draftId: 'draft-a',
              billingInvoiceId: input.billingInvoiceId,
              environment: input.environment,
            },
          ];
        }
        if (query.includes('FROM "invoices"')) {
          return input.billingInvoiceId ? [{ id: input.billingInvoiceId }] : [];
        }
        if (query.includes('FROM "electronic_invoice_preparation_currents"')) {
          return currentDraftId ? [{ currentDraftId }] : [];
        }
        if (query.includes('FROM "product_services"')) {
          return productLockExists ? [{ id: 'product-a' }] : [];
        }
        if (query.includes('find_fiscal_treatment_snapshot')) return [];
        return [];
      }),
      lineaFacturaElectronica: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'line-a',
          tenantId: 'tenant-a',
          productServiceId: 'product-a',
          productoSnapshot: input.lineSnapshot ?? {
            source: 'BILLING_FROZEN_LINE',
            sourceBillingLineId: 'billing-line-a',
            sourceHash,
          },
          subtotal: { toFixed: () => '100.00' },
          porcentajeImpuesto: { toFixed: () => '19.00' },
          impuestos: { toFixed: () => '19.00' },
          facturaElectronica: {
            estado: EstadoFacturaElectronica.BORRADOR,
            id: 'draft-a',
            versionBorradorPreparacion: input.version,
            ambientePreparacion: input.environment,
            billingInvoiceId: input.billingInvoiceId,
            hashOrigenPreparacion: sourceHash,
            lineasBorradorEsperadas: 1,
          },
        }),
        findMany: jest.fn().mockResolvedValue([persistedBillingLine]),
      },
      invoice: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'billing-invoice-a',
          tenantId: 'tenant-a',
          numero: 'B-1',
          status: InvoiceStatus.ISSUED,
          fechaEmision: new Date('2026-12-10T12:00:00.000Z'),
          fechaVencimiento: null,
          subtotal: { toFixed: () => '100.00' },
          impuestos: { toFixed: () => '19.00' },
          total: { toFixed: () => '119.00' },
          customerId: 'customer-a',
          terceroId: null,
          customerRazonSocialSnapshot: 'Synthetic Customer',
          customerNitSnapshot: '900000000',
          terceroRazonSocialSnapshot: null,
          terceroTipoDocumentoSnapshot: null,
          terceroTipoPersonaSnapshot: null,
          terceroNumeroDocumentoSnapshot: null,
          terceroDigitoVerificacionSnapshot: null,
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
              id: 'billing-line-a',
              productServiceId: 'product-a',
              descripcion: 'Synthetic item',
              cantidad: { toFixed: () => '1.000' },
              valorUnitario: { toFixed: () => '100.00' },
              subtotal: { toFixed: () => '100.00' },
              porcentajeImpuesto: { toFixed: () => '19.00' },
              valorImpuesto: { toFixed: () => '19.00' },
              unidadComercialSnapshot: null,
              unidadComercialSource: null,
              unidadComercialCapturedAt: null,
              fiscalUnitCandidateSnapshot: null,
              fiscalUnitSelectionSource: null,
              fiscalUnitCapturedAt: null,
            },
          ],
        }),
      },
      facturaElectronica: { findFirst: jest.fn() },
      electronicInvoicePreparationCurrent: {
        findUnique: jest.fn().mockResolvedValue({ currentDraftId: 'draft-a' }),
      },
    };
    const tenantPrisma = {
      execute: jest.fn(
        (work: (client: typeof tx, tenant: typeof context) => unknown) =>
          work(tx, context),
      ),
    };
    const capabilities = {
      has: jest.fn((_tx, _tenantId, _userId, capability) =>
        Promise.resolve(
          capability === TaxAuthorityCapability.CONSULT_PROPOSALS,
        ),
      ),
      require: jest.fn().mockResolvedValue('grant-a'),
    };
    const audit = { log: jest.fn() };
    const service = new FiscalTaxTreatmentService(
      tenantPrisma as unknown as TenantPrismaService,
      capabilities as unknown as TaxAuthorityCapabilityService,
      audit as unknown as AuditService,
    );
    return {
      service,
      tx,
      capabilities,
      setCurrentDraftId: (draftId: string) => {
        currentDraftId = draftId;
      },
      setProductLockExists: (exists: boolean) => {
        productLockExists = exists;
      },
    };
  }

  it('rejects legacy BORRADOR lines without a persisted V3 preparation identity', async () => {
    const { service, tx, capabilities } = setup({
      version: null,
      environment: null,
      billingInvoiceId: null,
    });

    await expect(
      service.apply('actor-a', 'line-a', dto),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(capabilities.require).toHaveBeenCalledWith(
      expect.anything(),
      'tenant-a',
      'actor-a',
      TaxAuthorityCapability.APPLY_TREATMENT,
    );
    expect(tx.lineaFacturaElectronica.findFirst).not.toHaveBeenCalled();
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('requires the line source hash and identity to match the tagged draft', async () => {
    const { service, tx } = setup({
      version: draftVersion,
      environment: 'HABILITACION',
      billingInvoiceId: 'billing-invoice-a',
      lineSnapshot: {
        source: 'BILLING_FROZEN_LINE',
        sourceBillingLineId: 'billing-line-a',
        sourceHash: 'b'.repeat(64),
      },
    });

    await expect(
      service.apply('actor-a', 'line-a', dto),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(4);
  });

  it('allows a tagged draft line through to tenant-scoped product validation', async () => {
    const { service, tx, setProductLockExists } = setup({
      version: draftVersion,
      environment: 'PRODUCCION',
      billingInvoiceId: 'billing-invoice-a',
    });
    setProductLockExists(false);

    await expect(
      service.apply('actor-a', 'line-a', dto),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(5);
  });

  it('rejects treatment application from a superseded draft revision', async () => {
    const { service, tx, setCurrentDraftId } = setup({
      version: draftVersion,
      environment: 'HABILITACION',
      billingInvoiceId: 'billing-invoice-a',
    });
    setCurrentDraftId('draft-newer');

    await expect(service.apply('actor-a', 'line-a', dto)).rejects.toThrow(
      'revisión fiscal actual',
    );
    expect(tx.invoice.findFirst).not.toHaveBeenCalled();
    expect(tx.$queryRaw).toHaveBeenCalledTimes(3);
  });

  it('rejects source-line, invoice, and tenant identities that do not match Billing', () => {
    const persistedLines = [
      {
        ...persistedBillingLine,
        id: 'electronic-line-a',
        productoSnapshot: {
          ...persistedBillingLine.productoSnapshot,
        },
      },
    ];
    const input = {
      tenantId: 'tenant-a',
      billingInvoiceId: 'billing-invoice-a',
      expectedBillingSnapshotHash: sourceHash,
      expectedLineCount: 1,
      source: billingSource,
      persistedLines,
    };
    expect(isExactPersistedDraftBillingSource(input)).toBe(true);
    expect(
      isExactPersistedDraftBillingSource({
        ...input,
        persistedLines: [
          {
            ...persistedLines[0],
            productoSnapshot: {
              ...persistedLines[0].productoSnapshot,
              sourceBillingLineId: 'foreign-billing-line',
            },
          },
        ],
      }),
    ).toBe(false);
    expect(
      isExactPersistedDraftBillingSource({
        ...input,
        persistedLines: [
          { ...persistedLines[0], descripcion: 'Altered description' },
        ],
      }),
    ).toBe(false);
    expect(
      isExactPersistedDraftBillingSource({
        ...input,
        persistedLines: [
          { ...persistedLines[0], valorUnitario: new Prisma.Decimal('101.00') },
        ],
      }),
    ).toBe(false);
    for (const mutatedLine of [
      { ...persistedLines[0], cantidad: new Prisma.Decimal('2.000') },
      { ...persistedLines[0], subtotal: new Prisma.Decimal('101.00') },
      {
        ...persistedLines[0],
        porcentajeImpuesto: new Prisma.Decimal('20.00'),
      },
      { ...persistedLines[0], impuestos: new Prisma.Decimal('20.00') },
      { ...persistedLines[0], descuento: new Prisma.Decimal('1.00') },
      { ...persistedLines[0], total: new Prisma.Decimal('120.00') },
      { ...persistedLines[0], unidad: '99' },
      { ...persistedLines[0], productServiceId: 'product-b' },
    ]) {
      expect(
        isExactPersistedDraftBillingSource({
          ...input,
          persistedLines: [mutatedLine],
        }),
      ).toBe(false);
    }
    expect(
      isExactPersistedDraftBillingSource({
        ...input,
        billingInvoiceId: 'another-invoice',
      }),
    ).toBe(false);
    expect(
      isExactPersistedDraftBillingSource({
        ...input,
        tenantId: 'tenant-b',
      }),
    ).toBe(false);
  });

  it('does not disclose persisted treatment status without CONSULT_PROPOSALS', async () => {
    const tx = {};
    const tenantPrisma = {
      execute: jest.fn(
        (work: (client: typeof tx, tenant: typeof context) => unknown) =>
          work(tx, context),
      ),
    };
    const capabilities = {
      has: jest.fn((_tx, _tenantId, _userId, capability) =>
        Promise.resolve(capability === TaxAuthorityCapability.APPLY_TREATMENT),
      ),
      require: jest.fn(),
    };
    const service = new FiscalTaxTreatmentService(
      tenantPrisma as unknown as TenantPrismaService,
      capabilities as unknown as TaxAuthorityCapabilityService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.readDraftLineStatus('actor-a', 'invoice-a', 'HABILITACION'),
    ).resolves.toMatchObject({
      draftStatus: 'NOT_AVAILABLE',
      access: { canConsult: false, canApply: true },
      lines: [],
      preparationStatus: 'INCOMPLETE',
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
    });
    expect(capabilities.require).not.toHaveBeenCalled();
  });

  it('returns the narrow captured status only with the tenant tax consultation grant', async () => {
    const { service, tx, capabilities } = setup({
      version: draftVersion,
      environment: 'HABILITACION',
      billingInvoiceId: 'billing-invoice-a',
    });
    capabilities.has.mockResolvedValue(true);
    tx.facturaElectronica.findFirst.mockResolvedValue({
      id: 'draft-a',
      hashOrigenPreparacion: sourceHash,
      lineasBorradorEsperadas: 1,
      lineas: [persistedBillingLine],
    });
    tx.electronicInvoicePreparationCurrent.findUnique.mockResolvedValue({
      currentDraftId: 'draft-a',
    });
    tx.$queryRaw.mockResolvedValue([
      {
        decisionId: 'decision-a',
        declarationId: 'declaration-a',
        declarationVersion: 2,
        declarationHash: 'd'.repeat(64),
        applicableOn: new Date('2026-12-10T00:00:00.000Z'),
        snapshotHash: 'e'.repeat(64),
      },
    ]);

    await expect(
      service.readDraftLineStatus(
        'actor-a',
        'billing-invoice-a',
        'HABILITACION',
      ),
    ).resolves.toMatchObject({
      draftStatus: 'PERSISTED',
      access: { canConsult: true, canApply: true },
      preparationStatus: 'INCOMPLETE',
      finalIssuanceAuthorization: 'NOT_AUTHORIZED',
      lines: [
        {
          electronicInvoiceLineId: 'line-a',
          sourceBillingLineId: 'billing-line-a',
          treatment: {
            status: 'CAPTURED',
            decisionId: 'decision-a',
            declarationId: 'declaration-a',
            applicableOn: '2026-12-10',
            snapshotHash: 'e'.repeat(64),
          },
        },
      ],
    });
  });
});
