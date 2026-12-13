import { BadRequestException } from '@nestjs/common';
import { InvoiceStatus as PrismaInvoiceStatus, Prisma } from '@prisma/client';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { LedgerService } from '../accounting/ledger/ledger.service';
import type { RegistrarComprobanteInput } from '../accounting/ledger/ledger.types';
import { AuditService } from '../audit/audit.service';
import { createFiscalProductServiceReferenceSnapshot } from '../electronic-invoicing/domain/fiscal-product-service-references';
import { resolveFiscalUnitCandidate } from '../electronic-invoicing/domain/fiscal-unit-candidates';
import { BillingService } from './billing.service';

describe('BillingService', () => {
  const tenantPrismaMock = { execute: jest.fn() };
  const ledgerMock = { registrarComprobante: jest.fn(), anular: jest.fn() };
  const auditMock = { log: jest.fn() };
  const createdInvoiceInputs: unknown[] = [];
  const createdProductInputs: unknown[] = [];
  const createdCustomerInputs: unknown[] = [];
  const registeredVoucherInputs: Array<{
    input: RegistrarComprobanteInput;
    tx: unknown;
  }> = [];
  const invoiceUpdateInputs: unknown[] = [];
  const auditInputs: unknown[] = [];
  const periodQueryInputs: unknown[] = [];
  const txMock = {
    $queryRaw: jest.fn<
      Promise<unknown>,
      [TemplateStringsArray, ...unknown[]]
    >(),
    invoice: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    customer: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    productService: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    tercero: { findFirst: jest.fn() },
    periodoContable: { findFirst: jest.fn() },
    cuentaSistemaMap: { findMany: jest.fn() },
    tipoComprobante: { findFirst: jest.fn() },
    comprobanteContable: { findFirst: jest.fn() },
  };

  let service: BillingService;

  beforeEach(() => {
    jest.clearAllMocks();
    createdInvoiceInputs.length = 0;
    createdProductInputs.length = 0;
    createdCustomerInputs.length = 0;
    registeredVoucherInputs.length = 0;
    invoiceUpdateInputs.length = 0;
    auditInputs.length = 0;
    periodQueryInputs.length = 0;
    tenantPrismaMock.execute.mockImplementation((work: unknown) =>
      (work as (client: typeof txMock) => unknown)(txMock),
    );
    txMock.invoice.create.mockImplementation((input: unknown) => {
      createdInvoiceInputs.push(input);
      return Promise.resolve({ id: 'invoice-1' });
    });
    txMock.invoice.findMany.mockResolvedValue([]);
    txMock.invoice.findFirst.mockResolvedValue(null);
    txMock.$queryRaw.mockResolvedValue([]);
    txMock.invoice.update.mockResolvedValue({ id: 'invoice-1' });
    txMock.customer.findFirst.mockImplementation(
      ({ where }: { where: Record<string, unknown> }) =>
        where.status === 'ACTIVE'
          ? {
              id: 'customer-1',
              tenantId: 'tenant-1',
              razonSocial: 'Cliente Demo SAS',
              nit: '900123456-7',
              status: 'ACTIVE',
            }
          : null,
    );
    txMock.customer.findUnique.mockResolvedValue(null);
    txMock.customer.findMany.mockResolvedValue([]);
    txMock.customer.create.mockImplementation((input: unknown) => {
      createdCustomerInputs.push(input);
      return Promise.resolve({ id: 'customer-1' });
    });
    txMock.customer.update.mockResolvedValue({ id: 'customer-1' });
    txMock.customer.delete.mockResolvedValue({ id: 'customer-1' });
    txMock.productService.findMany.mockResolvedValue([
      {
        id: 'product-1',
        impuesto: new Prisma.Decimal(19),
        unidadComercial: null,
        fiscalUnitCode: null,
        fiscalUnitCandidateSnapshot: null,
        fiscalProductReferenceSnapshot: null,
      },
    ]);
    txMock.productService.findFirst.mockResolvedValue({
      id: 'product-1',
      tenantId: 'tenant-1',
      fiscalProductReferenceSnapshot: null,
    });
    txMock.productService.create.mockImplementation((input: unknown) => {
      createdProductInputs.push(input);
      return Promise.resolve({ id: 'product-1' });
    });
    txMock.productService.update.mockResolvedValue({
      id: 'product-1',
      fiscalProductReferenceSnapshot: null,
    });
    txMock.tercero.findFirst.mockResolvedValue(null);
    txMock.periodoContable.findFirst.mockResolvedValue(null);
    txMock.cuentaSistemaMap.findMany.mockResolvedValue([]);
    txMock.tipoComprobante.findFirst.mockResolvedValue(null);
    txMock.comprobanteContable.findFirst.mockResolvedValue(null);
    ledgerMock.registrarComprobante.mockResolvedValue({
      id: 'voucher-1',
      numero: 1,
    });
    ledgerMock.registrarComprobante.mockImplementation(
      (input: RegistrarComprobanteInput, tx: unknown) => {
        registeredVoucherInputs.push({ input, tx });
        return Promise.resolve({ id: 'voucher-1', numero: 1 });
      },
    );
    ledgerMock.anular.mockResolvedValue({ id: 'reversal-1', numero: 2 });
    auditMock.log.mockImplementation((input: unknown) => {
      auditInputs.push(input);
      return Promise.resolve(undefined);
    });
    service = new BillingService(
      tenantPrismaMock as unknown as TenantPrismaService,
      ledgerMock as unknown as LedgerService,
      auditMock as unknown as AuditService,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const invoiceDto = {
    customerId: 'customer-1',
    numero: 'FV-001',
    fechaVencimiento: '2099-12-31',
    items: [
      {
        productServiceId: 'product-1',
        descripcion: 'Servicio educativo',
        cantidad: 1,
        valorUnitario: 100_000,
        porcentajeImpuesto: 5,
      },
    ],
  };

  it('vincula un cliente al tercero activo del mismo tenant con NIT coincidente', async () => {
    txMock.customer.findUnique.mockResolvedValue(null);
    txMock.tercero.findFirst.mockResolvedValue({
      id: 'third-party-1',
      tenantId: 'tenant-1',
      tipoDocumento: 'NIT',
      numeroDocumento: '900123456',
      digitoVerificacion: '7',
      esCliente: true,
      activo: true,
      deletedAt: null,
    });

    await service.createCustomer('tenant-1', {
      razonSocial: 'Cliente Demo SAS',
      nit: '900123456-7',
      terceroId: 'third-party-1',
    });

    expect(txMock.tercero.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'third-party-1',
        tenantId: 'tenant-1',
        tipoDocumento: 'NIT',
        esCliente: true,
        activo: true,
        deletedAt: null,
      },
    });
    const createInput = createdCustomerInputs[0] as {
      data: { tenantId: string; terceroId: string };
    };
    expect(createInput.data).toMatchObject({
      tenantId: 'tenant-1',
      terceroId: 'third-party-1',
    });
  });

  it('rechaza vincular un tercero cuyo NIT no coincide con el cliente', async () => {
    txMock.customer.findUnique.mockResolvedValue(null);
    txMock.tercero.findFirst.mockResolvedValue({
      id: 'third-party-1',
      tenantId: 'tenant-1',
      tipoDocumento: 'NIT',
      numeroDocumento: '900123456',
      digitoVerificacion: '7',
      esCliente: true,
      activo: true,
      deletedAt: null,
    });

    await expect(
      service.createCustomer('tenant-1', {
        razonSocial: 'Cliente Demo SAS',
        nit: '800000000-1',
        terceroId: 'third-party-1',
      }),
    ).rejects.toThrow('no coincide con el documento del tercero');
    expect(txMock.customer.create).not.toHaveBeenCalled();
  });

  it('loads customer and third-party relations inside the tenant transaction', async () => {
    const customer = { id: 'customer-1', tenantId: 'tenant-1' };
    txMock.customer.findMany.mockResolvedValue([customer]);

    await expect(service.findAllCustomers('tenant-1')).resolves.toEqual([
      customer,
    ]);

    expect(tenantPrismaMock.execute).toHaveBeenCalledTimes(1);
    expect(txMock.customer.findMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-1' },
      orderBy: { razonSocial: 'asc' },
      include: {
        tercero: {
          select: { id: true, razonSocial: true, numeroDocumento: true },
        },
      },
    });
  });

  it('deletes only a customer visible inside the active tenant transaction', async () => {
    txMock.customer.findFirst.mockResolvedValue({ id: 'customer-1' });
    await service.removeCustomer('tenant-1', 'customer-1');

    expect(tenantPrismaMock.execute).toHaveBeenCalledTimes(1);
    expect(txMock.customer.findFirst).toHaveBeenCalledWith({
      where: { id: 'customer-1', tenantId: 'tenant-1' },
      select: { id: true },
    });
    expect(txMock.customer.delete).toHaveBeenCalledWith({
      where: { id: 'customer-1' },
    });
  });

  it('scopes product CRUD to the tenant transaction', async () => {
    await service.createProduct('tenant-1', {
      nombre: 'Servicio',
      precio: 100,
      impuesto: 19,
    });
    await service.findAllProducts('tenant-1', 'serv');
    await service.findOneProduct('tenant-1', 'product-1');
    await service.updateProduct('tenant-1', 'product-1', { activo: false });

    expect(tenantPrismaMock.execute).toHaveBeenCalledTimes(4);
    expect(txMock.productService.create).toHaveBeenCalledWith({
      data: {
        nombre: 'Servicio',
        precio: 100,
        impuesto: 19,
        unidadComercial: null,
        fiscalUnitCode: null,
        fiscalUnitCandidateSnapshot: Prisma.DbNull,
        fiscalUnitSelectedAt: null,
        fiscalProductReferenceSnapshot: Prisma.DbNull,
        fiscalProductReferenceSelectedAt: null,
        tenantId: 'tenant-1',
      },
    });
    expect(txMock.productService.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant-1',
        activo: true,
        nombre: { contains: 'serv', mode: 'insensitive' },
      },
      orderBy: { nombre: 'asc' },
    });
    expect(txMock.productService.findFirst).toHaveBeenNthCalledWith(1, {
      where: { id: 'product-1', tenantId: 'tenant-1' },
    });
    expect(txMock.productService.findFirst).toHaveBeenNthCalledWith(2, {
      where: { id: 'product-1', tenantId: 'tenant-1' },
      select: {
        id: true,
        fiscalUnitCode: true,
        fiscalProductReferenceSnapshot: true,
      },
    });
    expect(txMock.productService.update).toHaveBeenCalledWith({
      where: { id: 'product-1' },
      data: { activo: false },
    });
  });

  it('persists explicit product references only inside the tenant-scoped product write', async () => {
    const references = [
      { schemeId: '001' as const, code: '12345678' },
      { schemeId: '010' as const, code: '4006381333931' },
      { schemeId: '020' as const, code: '0101210000' },
    ];
    const expected = createFiscalProductServiceReferenceSnapshot(references);
    expect(expected.status).toBe('VALID');
    if (expected.status !== 'VALID') return;

    await service.createProduct('tenant-1', {
      nombre: 'Servicio identificado',
      precio: 100,
      impuesto: 19,
      fiscalProductReferences: references,
    });

    expect(tenantPrismaMock.execute).toHaveBeenCalledTimes(1);
    const createInput = createdProductInputs[0] as {
      data: Record<string, unknown>;
    };
    expect(createInput.data.tenantId).toBe('tenant-1');
    expect(createInput.data.fiscalProductReferenceSnapshot).toEqual(
      expected.selection,
    );
    expect(createInput.data.fiscalProductReferenceSelectedAt).toBeInstanceOf(
      Date,
    );
    expect(expected.selection.references).toHaveLength(3);
  });

  it('rejects unsupported or malformed reference selections before product persistence', async () => {
    await expect(
      service.createProduct('tenant-1', {
        nombre: 'Servicio inválido',
        precio: 100,
        impuesto: 19,
        fiscalProductReferences: [{ schemeId: '010', code: '1234567890123' }],
      }),
    ).rejects.toThrow('GTIN debe tener');

    expect(tenantPrismaMock.execute).not.toHaveBeenCalled();
    expect(txMock.productService.create).not.toHaveBeenCalled();
  });

  it('freezes the exact 1–3 references read for a new invoice during a concurrent master edit', async () => {
    const firstSelection = createFiscalProductServiceReferenceSnapshot([
      { schemeId: '001', code: '12345678' },
      { schemeId: '010', code: '4006381333931' },
      { schemeId: '020', code: '0101210000' },
    ]);
    const editedSelection = createFiscalProductServiceReferenceSnapshot([
      {
        schemeId: '999',
        code: 'TENANT-PRODUCT-7',
        schemeName: 'Internal catalog',
      },
    ]);
    expect(firstSelection.status).toBe('VALID');
    expect(editedSelection.status).toBe('VALID');
    if (firstSelection.status !== 'VALID' || editedSelection.status !== 'VALID')
      return;

    let currentMasterSnapshot = firstSelection.selection;
    let signalReadStarted: () => void = () => undefined;
    let releaseRead!: () => void;
    const readStarted = new Promise<void>((resolve) => {
      signalReadStarted = resolve;
    });
    const readBarrier = new Promise<void>((resolve) => {
      releaseRead = resolve;
    });
    txMock.productService.findMany.mockImplementationOnce(async () => {
      const snapshotObservedByInvoice = currentMasterSnapshot;
      signalReadStarted();
      await readBarrier;
      return [
        {
          id: 'product-1',
          impuesto: new Prisma.Decimal(19),
          unidadComercial: null,
          fiscalUnitCode: null,
          fiscalUnitCandidateSnapshot: null,
          fiscalProductReferenceSnapshot: snapshotObservedByInvoice,
        },
      ];
    });
    txMock.productService.update.mockImplementationOnce(
      ({ data }: { data: { fiscalProductReferenceSnapshot: unknown } }) => {
        currentMasterSnapshot =
          data.fiscalProductReferenceSnapshot as typeof currentMasterSnapshot;
        return Promise.resolve({
          id: 'product-1',
          fiscalProductReferenceSnapshot: currentMasterSnapshot,
        });
      },
    );

    const invoiceWrite = service.createInvoice('tenant-1', invoiceDto);
    await readStarted;
    await service.updateProduct('tenant-1', 'product-1', {
      fiscalProductReferences: [
        {
          schemeId: '999',
          code: 'TENANT-PRODUCT-7',
          schemeName: 'Internal catalog',
        },
      ],
    });
    expect(currentMasterSnapshot).toEqual(editedSelection.selection);
    releaseRead();
    await invoiceWrite;

    const invoiceCreate = createdInvoiceInputs[
      createdInvoiceInputs.length - 1
    ] as {
      data: { items: { create: Array<Record<string, unknown>> } };
    };
    expect(invoiceCreate.data.items.create[0]).toMatchObject({
      productServiceReferenceSnapshot: firstSelection.selection,
      productServiceReferenceSelectionSource: 'PRODUCT_DEFAULT',
    });
    expect(
      invoiceCreate.data.items.create[0].productServiceReferenceCapturedAt,
    ).toBeInstanceOf(Date);
    expect(
      invoiceCreate.data.items.create[0].productServiceReferenceSnapshot,
    ).not.toEqual(currentMasterSnapshot);
  });

  it('does not update a product that is not visible to the active tenant', async () => {
    txMock.productService.findFirst.mockResolvedValue(null);

    await expect(
      service.updateProduct('tenant-1', 'product-from-other-tenant', {
        activo: false,
      }),
    ).rejects.toThrow('Producto no encontrado');

    expect(txMock.productService.update).not.toHaveBeenCalled();
  });

  it('valida que los productos estén activos y pertenezcan al tenant', async () => {
    await service.createInvoice('tenant-1', invoiceDto);

    expect(txMock.customer.findFirst).toHaveBeenCalledWith({
      where: { id: 'customer-1', tenantId: 'tenant-1', status: 'ACTIVE' },
    });
    expect(txMock.productService.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant-1',
        id: { in: ['product-1'] },
        activo: true,
      },
      select: {
        id: true,
        impuesto: true,
        unidadComercial: true,
        fiscalUnitCode: true,
        fiscalUnitCandidateSnapshot: true,
        fiscalProductReferenceSnapshot: true,
      },
    });
    expect(txMock.invoice.create).toHaveBeenCalledTimes(1);
  });

  it('rechaza productos ajenos, inexistentes o inactivos antes de crear la factura', async () => {
    txMock.productService.findMany.mockResolvedValue([]);

    await expect(service.createInvoice('tenant-1', invoiceDto)).rejects.toThrow(
      new BadRequestException(
        'Uno o más productos no están disponibles para esta empresa.',
      ),
    );
    expect(txMock.invoice.create).not.toHaveBeenCalled();
  });

  it('rechaza crear una factura sin líneas', async () => {
    await expect(
      service.createInvoice('tenant-1', { ...invoiceDto, items: [] }),
    ).rejects.toThrow('La factura debe tener al menos una línea');

    expect(txMock.customer.findFirst).not.toHaveBeenCalled();
    expect(txMock.invoice.create).not.toHaveBeenCalled();
  });

  it('rechaza una fecha de vencimiento imposible antes de consultar el cliente', async () => {
    await expect(
      service.createInvoice('tenant-1', {
        ...invoiceDto,
        fechaVencimiento: '2026-02-31',
      }),
    ).rejects.toThrow('La fecha de vencimiento no es válida.');
    expect(txMock.customer.findFirst).not.toHaveBeenCalled();
    expect(txMock.invoice.create).not.toHaveBeenCalled();
  });

  it('congela el impuesto configurado del producto y redondea cada línea a dos decimales', async () => {
    txMock.productService.findMany.mockResolvedValue([
      {
        id: 'product-1',
        impuesto: new Prisma.Decimal(5),
        unidadComercial: null,
        fiscalUnitCode: null,
        fiscalUnitCandidateSnapshot: null,
        fiscalProductReferenceSnapshot: null,
      },
    ]);
    await service.createInvoice('tenant-1', {
      ...invoiceDto,
      items: [{ ...invoiceDto.items[0], cantidad: 1, valorUnitario: 100.1 }],
    });

    const create = createdInvoiceInputs[0] as {
      data: {
        items: { create: Array<Record<string, unknown>> };
        subtotal: string;
        impuestos: string;
        total: string;
      };
    };
    expect(create.data.items.create[0]).toMatchObject({
      porcentajeImpuesto: '5.00',
      valorImpuesto: '5.01',
      subtotal: '100.10',
    });
    expect(create.data.subtotal).toBe('100.10');
    expect(create.data.impuestos).toBe('5.01');
    expect(create.data.total).toBe('105.11');
  });

  it('usa la tasa explícita de las líneas manuales', async () => {
    await service.createInvoice('tenant-1', {
      ...invoiceDto,
      items: [
        {
          ...invoiceDto.items[0],
          productServiceId: undefined,
          porcentajeImpuesto: 0,
        },
      ],
    });

    expect(txMock.productService.findMany).not.toHaveBeenCalled();
    const create = createdInvoiceInputs[0] as {
      data: {
        items: { create: Array<Record<string, unknown>> };
        total: string;
      };
    };
    expect(create.data.items.create[0]).toMatchObject({
      porcentajeImpuesto: '0.00',
      valorImpuesto: '0.00',
    });
    expect(create.data.total).toBe('100000.00');
  });

  it('consulta una sola vez cada producto aunque aparezca en varias líneas', async () => {
    await service.createInvoice('tenant-1', {
      ...invoiceDto,
      items: [invoiceDto.items[0], { ...invoiceDto.items[0] }],
    });

    expect(txMock.productService.findMany).toHaveBeenCalledTimes(1);
    expect(txMock.productService.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant-1',
        id: { in: ['product-1'] },
        activo: true,
      },
      select: {
        id: true,
        impuesto: true,
        unidadComercial: true,
        fiscalUnitCode: true,
        fiscalUnitCandidateSnapshot: true,
        fiscalProductReferenceSnapshot: true,
      },
    });
  });

  it('freezes per-line commercial and fiscal unit snapshots without changing amounts', async () => {
    const resolution = resolveFiscalUnitCandidate('HUR');
    expect(resolution.status).toBe('UNIQUE');
    if (resolution.status !== 'UNIQUE') return;
    txMock.productService.findMany.mockResolvedValue([
      {
        id: 'product-1',
        impuesto: new Prisma.Decimal(19),
        unidadComercial: 'Caja de 6',
        fiscalUnitCode: 'HUR',
        fiscalUnitCandidateSnapshot: resolution.candidate,
        fiscalProductReferenceSnapshot: null,
      },
    ]);

    await service.createInvoice('tenant-1', {
      ...invoiceDto,
      items: [
        invoiceDto.items[0],
        {
          ...invoiceDto.items[0],
          unidadComercial: 'Unidad individual',
          fiscalUnitCode: null,
        },
      ],
    });

    const create = createdInvoiceInputs[0] as {
      data: {
        items: { create: Array<Record<string, unknown>> };
        subtotal: string;
        impuestos: string;
        total: string;
      };
    };
    expect(create.data.items.create[0]).toMatchObject({
      unidadComercialSnapshot: 'Caja de 6',
      unidadComercialSource: 'PRODUCT_DEFAULT',
      fiscalUnitCandidateSnapshot: resolution.candidate,
      fiscalUnitSelectionSource: 'PRODUCT_DEFAULT',
    });
    expect(create.data.items.create[1]).toMatchObject({
      unidadComercialSnapshot: 'Unidad individual',
      unidadComercialSource: 'INVOICE_LINE_OVERRIDE',
      fiscalUnitCandidateSnapshot: Prisma.DbNull,
      fiscalUnitSelectionSource: 'NOT_SELECTED',
    });
    expect(create.data.subtotal).toBe('200000.00');
    expect(create.data.impuestos).toBe('38000.00');
    expect(create.data.total).toBe('238000.00');
  });

  it('rejects unknown and ambiguous unit codes before writing product or invoice data', async () => {
    await expect(
      service.createProduct('tenant-1', {
        nombre: 'Servicio',
        precio: 100,
        impuesto: 19,
        fiscalUnitCode: 'NOT-A-DIAN-CODE',
      }),
    ).rejects.toThrow('El código de unidad no existe en la fuente candidata.');
    await expect(
      service.createProduct('tenant-1', {
        nombre: 'Servicio',
        precio: 100,
        impuesto: 19,
        fiscalUnitCode: 'ONZ',
      }),
    ).rejects.toThrow('varias filas fuente');
    await expect(
      service.createInvoice('tenant-1', {
        ...invoiceDto,
        items: [{ ...invoiceDto.items[0], fiscalUnitCode: 'INVALID' }],
      }),
    ).rejects.toThrow('El código de unidad no existe en la fuente candidata.');

    expect(tenantPrismaMock.execute).toHaveBeenCalledTimes(1);
    expect(txMock.productService.create).not.toHaveBeenCalled();
    expect(txMock.invoice.create).not.toHaveBeenCalled();
  });

  const preparedInvoice = (
    status: PrismaInvoiceStatus = PrismaInvoiceStatus.DRAFT,
  ) => ({
    id: 'invoice-1',
    tenantId: 'tenant-1',
    customerId: 'customer-1',
    numero: 'FV-001',
    status,
    customerRazonSocialSnapshot: 'Cliente Demo SAS',
    customerNitSnapshot: '900123456-7',
    terceroTipoPersonaSnapshot: null,
    subtotal: new Prisma.Decimal(100),
    impuestos: new Prisma.Decimal(19),
    total: new Prisma.Decimal(119),
    fechaVencimiento: new Date('2099-12-31T00:00:00.000Z'),
    items: [
      {
        subtotal: new Prisma.Decimal(100),
        porcentajeImpuesto: new Prisma.Decimal(19),
        valorImpuesto: new Prisma.Decimal(19),
      },
    ],
  });

  function prepareIssueMocks(fiscalLocation: Record<string, unknown> = {}) {
    txMock.invoice.findFirst.mockResolvedValue(preparedInvoice());
    txMock.customer.findFirst.mockImplementation(
      ({ where }: { where: Record<string, unknown> }) =>
        where.id === 'customer-1'
          ? {
              id: 'customer-1',
              tenantId: 'tenant-1',
              status: 'ACTIVE',
              razonSocial: 'Cliente Demo SAS',
              nit: '900123456-7',
              terceroId: 'third-party-1',
            }
          : null,
    );
    txMock.tercero.findFirst.mockResolvedValue({
      id: 'third-party-1',
      tenantId: 'tenant-1',
      tipoDocumento: 'NIT',
      numeroDocumento: '900123456',
      digitoVerificacion: '7',
      tipoPersona: 'JURIDICA',
      razonSocial: 'Cliente Demo SAS',
      primerNombre: null,
      segundoNombre: null,
      primerApellido: null,
      segundoApellido: null,
      direccion: 'Dirección comercial, nunca fiscal por fallback',
      municipioId: 'commercial-municipality',
      activo: true,
      esCliente: true,
      deletedAt: null,
      ...fiscalLocation,
    });
    txMock.periodoContable.findFirst.mockImplementation((input: unknown) => {
      periodQueryInputs.push(input);
      return Promise.resolve({ id: 'period-1' });
    });
    txMock.cuentaSistemaMap.findMany.mockResolvedValue([
      { rol: 'CLIENTES_NACIONALES', cuentaId: 'account-ar' },
      { rol: 'INGRESOS_OPERACIONALES', cuentaId: 'account-revenue' },
      { rol: 'IVA_GENERADO', cuentaId: 'account-tax' },
    ]);
    txMock.tipoComprobante.findFirst.mockResolvedValue({
      id: 'voucher-type-fv',
    });
    txMock.invoice.update.mockImplementation((input: unknown) => {
      invoiceUpdateInputs.push(input);
      const { data } = input as { data: Record<string, unknown> };
      return {
        ...preparedInvoice(PrismaInvoiceStatus.ISSUED),
        ...data,
        terceroId: 'third-party-1',
      };
    });
  }

  it('emite y contabiliza en la misma transacción con tercero, período y origen', async () => {
    prepareIssueMocks();

    const result = await service.updateInvoiceStatus(
      'tenant-1',
      'user-1',
      'invoice-1',
      {
        status: PrismaInvoiceStatus.ISSUED,
      },
    );

    expect(tenantPrismaMock.execute).toHaveBeenCalledTimes(1);
    expect(registeredVoucherInputs).toHaveLength(1);
    expect(registeredVoucherInputs[0]?.input).toMatchObject({
      tenantId: 'tenant-1',
      userId: 'user-1',
      periodoId: 'period-1',
      origenTipo: 'BILLING_INVOICE',
      origenId: 'invoice-1',
      origenEvento: 'ISSUED',
    });
    expect(registeredVoucherInputs[0]?.input.lineas).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          terceroId: 'third-party-1',
          debito: new Prisma.Decimal(119),
        }),
      ]),
    );
    expect(registeredVoucherInputs[0]?.tx).toBe(txMock);
    const invoiceUpdate = invoiceUpdateInputs[0] as {
      data: {
        status: PrismaInvoiceStatus;
        customerRazonSocialSnapshot: string;
        customerNitSnapshot: string;
        terceroRazonSocialSnapshot: string;
      };
    };
    expect(invoiceUpdate.data.status).toBe(PrismaInvoiceStatus.ISSUED);
    expect(invoiceUpdate.data).toMatchObject({
      customerRazonSocialSnapshot: 'Cliente Demo SAS',
      customerNitSnapshot: '900123456-7',
      terceroRazonSocialSnapshot: 'Cliente Demo SAS',
      terceroTipoPersonaSnapshot: 'JURIDICA',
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
    });
    expect(result).toEqual(
      expect.objectContaining({
        comprobanteContable: { id: 'voucher-1', numero: 1 },
      }),
    );
  });

  it('freezes only the third party declared fiscal location when issuing', async () => {
    const capturedAt = new Date('2026-12-10T18:30:00.000Z');
    prepareIssueMocks({
      direccionFiscal: 'Calle fiscal 10',
      municipioFiscalId: 'municipio-medellin',
      municipioFiscalCodigoDane: '05001',
      municipioFiscalNombre: 'Medellín',
      departamentoFiscalCodigoDane: '05',
      departamentoFiscal: 'Antioquia',
      catalogoMunicipioFiscalId: 'DANE_DIVIPOLA_MGN_2025',
      catalogoMunicipioFiscalVersion: '2025',
      ubicacionFiscalCapturadaEn: capturedAt,
    });

    await service.updateInvoiceStatus('tenant-1', 'user-1', 'invoice-1', {
      status: PrismaInvoiceStatus.ISSUED,
    });

    const invoiceUpdate = invoiceUpdateInputs[0] as {
      data: Record<string, unknown>;
    };
    expect(invoiceUpdate.data).toMatchObject({
      terceroDireccionFiscalSnapshot: 'Calle fiscal 10',
      terceroMunicipioFiscalIdSnapshot: 'municipio-medellin',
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
    expect(registeredVoucherInputs).toHaveLength(1);
  });

  it('usa la fecha calendario de Bogotá al seleccionar el período contable', async () => {
    const emittedAt = new Date('2026-11-01T02:30:00.000Z');
    jest.useFakeTimers().setSystemTime(emittedAt);
    prepareIssueMocks();

    await service.updateInvoiceStatus('tenant-1', 'user-1', 'invoice-1', {
      status: PrismaInvoiceStatus.ISSUED,
    });

    const periodQuery = periodQueryInputs[0];
    expect(periodQuery).toEqual({
      where: {
        tenantId: 'tenant-1',
        estado: 'ABIERTO',
        fechaInicio: { lte: new Date('2026-10-31T00:00:00.000Z') },
        fechaFin: { gte: new Date('2026-10-31T00:00:00.000Z') },
      },
    });
    expect(registeredVoucherInputs[0]?.input.fecha).toEqual(
      new Date('2026-10-31T00:00:00.000Z'),
    );
    const invoiceUpdate = invoiceUpdateInputs[0] as {
      data: { fechaEmision: Date };
    };
    expect(invoiceUpdate.data.fechaEmision).toEqual(emittedAt);
  });

  it('no modifica la identidad congelada ni vuelve a contabilizar una factura ya emitida', async () => {
    const issuedInvoice = {
      ...preparedInvoice(PrismaInvoiceStatus.ISSUED),
      terceroTipoPersonaSnapshot: 'JURIDICA' as const,
    };
    txMock.invoice.findFirst.mockResolvedValue(issuedInvoice);
    txMock.comprobanteContable.findFirst.mockResolvedValue({
      id: 'voucher-1',
      numero: 1,
    });

    const result = await service.updateInvoiceStatus(
      'tenant-1',
      'user-1',
      'invoice-1',
      { status: PrismaInvoiceStatus.ISSUED },
    );

    expect(result).toMatchObject({ terceroTipoPersonaSnapshot: 'JURIDICA' });
    expect(txMock.invoice.update).not.toHaveBeenCalled();
    expect(ledgerMock.registrarComprobante).not.toHaveBeenCalled();
  });

  it('impide emitir una factura cuyo vencimiento antecede la fecha comercial de emisión', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-03T15:00:00.000Z'));
    const invoice = preparedInvoice();
    invoice.fechaVencimiento = new Date('2026-11-02T00:00:00.000Z');
    txMock.invoice.findFirst.mockResolvedValue(invoice);
    prepareIssueMocks();
    txMock.invoice.findFirst.mockResolvedValue(invoice);

    await expect(
      service.updateInvoiceStatus('tenant-1', 'user-1', 'invoice-1', {
        status: PrismaInvoiceStatus.ISSUED,
      }),
    ).rejects.toThrow(
      'La fecha de vencimiento debe ser igual o posterior a la fecha de emisión.',
    );
    expect(ledgerMock.registrarComprobante).not.toHaveBeenCalled();
    expect(txMock.invoice.update).not.toHaveBeenCalled();
  });

  it('permite emitir borradores históricos sin vencimiento', async () => {
    const invoice = preparedInvoice();
    invoice.fechaVencimiento = null as unknown as Date;
    prepareIssueMocks();
    txMock.invoice.findFirst.mockResolvedValue(invoice);

    await expect(
      service.updateInvoiceStatus('tenant-1', 'user-1', 'invoice-1', {
        status: PrismaInvoiceStatus.ISSUED,
      }),
    ).resolves.toEqual(
      expect.objectContaining({ status: PrismaInvoiceStatus.ISSUED }),
    );
    expect(ledgerMock.registrarComprobante).toHaveBeenCalledTimes(1);
    expect(txMock.invoice.update).toHaveBeenCalledTimes(1);
  });

  it('no contabiliza borradores históricos sin snapshots tributarios', async () => {
    const invoice = preparedInvoice();
    invoice.items[0].porcentajeImpuesto = null as unknown as Prisma.Decimal;
    txMock.invoice.findFirst.mockResolvedValue(invoice);

    await expect(
      service.updateInvoiceStatus('tenant-1', 'user-1', 'invoice-1', {
        status: PrismaInvoiceStatus.ISSUED,
      }),
    ).rejects.toThrow('Cree una factura nueva para emitirla');
    expect(ledgerMock.registrarComprobante).not.toHaveBeenCalled();
    expect(txMock.invoice.update).not.toHaveBeenCalled();
  });

  it('cancela factura emitida mediante reversión Ledger y conserva su registro', async () => {
    txMock.invoice.findFirst.mockResolvedValue(
      preparedInvoice(PrismaInvoiceStatus.ISSUED),
    );
    txMock.comprobanteContable.findFirst.mockResolvedValue({
      id: 'voucher-1',
      numero: 1,
    });
    txMock.invoice.update.mockResolvedValue({
      ...preparedInvoice(PrismaInvoiceStatus.ISSUED),
      status: PrismaInvoiceStatus.CANCELLED,
    });

    await service.updateInvoiceStatus('tenant-1', 'user-1', 'invoice-1', {
      status: PrismaInvoiceStatus.CANCELLED,
      motivo: 'Factura de prueba',
    });

    expect(ledgerMock.anular).toHaveBeenCalledWith(
      'tenant-1',
      'user-1',
      'voucher-1',
      'Factura de prueba',
      txMock,
    );
    expect(txMock.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'CANCELLED' } }),
    );
    expect(auditMock.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'BILLING_INVOICE_CANCELLED' }),
      txMock,
    );
  });

  it('impide cancelar una factura con un recaudo activo', async () => {
    txMock.invoice.findFirst.mockResolvedValue(
      preparedInvoice(PrismaInvoiceStatus.ISSUED),
    );
    txMock.$queryRaw.mockImplementation((strings: TemplateStringsArray) =>
      Promise.resolve(
        strings.join('').includes('invoice_receipt_allocations')
          ? [{ invoiceId: 'invoice-1', applied: new Prisma.Decimal(10_000) }]
          : [],
      ),
    );

    await expect(
      service.updateInvoiceStatus('tenant-1', 'user-1', 'invoice-1', {
        status: PrismaInvoiceStatus.CANCELLED,
        motivo: 'Cancelación de prueba',
      }),
    ).rejects.toThrow('Revierta primero los recaudos activos');

    expect(txMock.invoice.update).not.toHaveBeenCalled();
    expect(ledgerMock.anular).not.toHaveBeenCalled();
  });

  it('calcula los saldos de recaudos dentro del contexto tenant-aware', async () => {
    const invoice = {
      id: 'invoice-1',
      status: PrismaInvoiceStatus.ISSUED,
      total: new Prisma.Decimal(100_000),
    };
    txMock.invoice.findMany.mockResolvedValue([invoice]);
    txMock.invoice.findFirst.mockResolvedValue(invoice);
    txMock.$queryRaw.mockResolvedValue([
      { invoiceId: 'invoice-1', applied: new Prisma.Decimal(25_000) },
    ]);

    const listed = await service.findAllInvoices('tenant-1');
    const detail = await service.findOneInvoice('tenant-1', 'invoice-1');

    expect(tenantPrismaMock.execute).toHaveBeenCalledTimes(2);
    expect(listed[0].totalPagado).toEqual(new Prisma.Decimal(25_000));
    expect(listed[0].saldoPendiente).toEqual(new Prisma.Decimal(75_000));
    expect(detail.totalPagado).toEqual(new Prisma.Decimal(25_000));
    expect(detail.saldoPendiente).toEqual(new Prisma.Decimal(75_000));
  });

  it('calcula recaudo aplicado y cartera pendiente desde aplicaciones activas tenant-scoped', async () => {
    txMock.$queryRaw.mockResolvedValue([
      {
        activeCustomers: 2n,
        issuedInvoiceCount: 3n,
        draftInvoiceCount: 1n,
        totalInvoiced: new Prisma.Decimal(1_023_400),
        totalCollected: new Prisma.Decimal(250_000),
      },
    ]);

    await expect(service.getDashboard('tenant-1')).resolves.toEqual({
      clientesActivos: 2,
      facturasEmitidas: 3,
      facturasBorrador: 1,
      ingresosEstimados: 1_023_400,
      totalFacturado: 1_023_400,
      totalRecaudado: 250_000,
      carteraPendiente: 773_400,
    });

    expect(tenantPrismaMock.execute).toHaveBeenCalledTimes(1);
    expect(txMock.$queryRaw).toHaveBeenCalledTimes(1);
    const [queryTemplate, ...queryValues] = txMock.$queryRaw.mock.calls[0];
    expect(queryTemplate.join('')).toContain('customer_receipt_reversals');
    expect(queryTemplate.join('')).toContain('i."status" = \'ISSUED\'');
    expect(queryValues).toEqual(['tenant-1', 'tenant-1', 'tenant-1']);
  });

  it('permite cancelar con auditoría una factura histórica emitida sin asiento', async () => {
    txMock.invoice.findFirst.mockResolvedValue(
      preparedInvoice(PrismaInvoiceStatus.ISSUED),
    );
    txMock.comprobanteContable.findFirst.mockResolvedValue(null);
    txMock.invoice.update.mockResolvedValue({
      ...preparedInvoice(PrismaInvoiceStatus.ISSUED),
      status: PrismaInvoiceStatus.CANCELLED,
    });

    const result = await service.updateInvoiceStatus(
      'tenant-1',
      'user-1',
      'invoice-1',
      {
        status: PrismaInvoiceStatus.CANCELLED,
        motivo: 'Depuración histórica',
      },
    );

    expect(ledgerMock.anular).not.toHaveBeenCalled();
    expect(result).toEqual(
      expect.objectContaining({
        status: PrismaInvoiceStatus.CANCELLED,
        comprobanteContable: null,
        reversoContable: null,
      }),
    );
    const auditInput = auditInputs[0] as {
      action: string;
      metadata: Record<string, unknown>;
    };
    expect(auditInput.action).toBe('BILLING_INVOICE_CANCELLED');
    expect(auditInput.metadata).toMatchObject({
      motivo: 'Depuración histórica',
      comprobanteOriginalId: null,
      reversoId: null,
      facturaEmitidaSinComprobante: true,
    });
  });
});
