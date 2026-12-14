import {
  BatchDocumentGenerationPlanStatus,
  GeneratedDocumentStatus,
  LoteEstado,
} from '@prisma/client';
import { PdfRenderService } from '../pdf-render/pdf-render.service';
import { StorageService } from '../storage/storage.service';
import { calculateStorageObjectSha256 } from '../storage/storage.types';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { ExpedienteDocsService } from '../expediente-docs/expediente-docs.service';
import { BatchDocumentGenerationService } from './batch-document-generation.service';

const loteFindFirst = jest.fn();
const planFindMany = jest.fn();
const planFindFirst = jest.fn();
const planUpdateMany = jest.fn();
const documentFindFirst = jest.fn();
const documentCreate = jest.fn();
const documentUpdateMany = jest.fn();
const contractFindFirst = jest.fn();
const templateFindFirst = jest.fn();
const employeeFindFirst = jest.fn();
const renderPdf = jest.fn();
const objectExists = jest.fn();
const getObject = jest.fn();
const putObject = jest.fn();
const mockPublishGeneratedDocument = jest.fn();

const TENANT = 'tenant-001';
const LOTE = '11111111-1111-4111-8111-111111111111';
const PLAN = '22222222-2222-4222-8222-222222222222';
const DOCUMENT = '33333333-3333-4333-8333-333333333333';
const EMPLOYEE = '44444444-4444-4444-8444-444444444444';
const TEMPLATE = '55555555-5555-4555-8555-555555555555';

function mockPrismaClient() {
  return {
    loteContrato: { findFirst: loteFindFirst },
    batchDocumentGenerationPlan: {
      findMany: planFindMany,
      findFirst: planFindFirst,
      updateMany: planUpdateMany,
    },
    generatedDocument: {
      findFirst: documentFindFirst,
      create: documentCreate,
      updateMany: documentUpdateMany,
    },
    contrato: { findFirst: contractFindFirst },
    documentTemplate: { findFirst: templateFindFirst },
    empleado: { findFirst: employeeFindFirst },
  };
}

type TenantWork = (
  client: ReturnType<typeof mockPrismaClient>,
  context: { tenantId: string },
) => unknown;

const execute = jest.fn((work: TenantWork): unknown =>
  work(mockPrismaClient(), { tenantId: TENANT }),
);

const plan = {
  id: PLAN,
  tenantId: TENANT,
  empleadoId: EMPLOYEE,
  loteId: LOTE,
  plantillaId: TEMPLATE,
  plantillaSnapshot: {
    id: TEMPLATE,
    nombre: 'Contrato laboral',
    contenido: 'CONTRATO {{NOMBRE_COMPLETO}} - {{EMPRESA}}',
  },
  empleadoSnapshot: {
    id: EMPLOYEE,
    primerNombre: 'Ana',
    segundoNombre: null,
    primerApellido: 'LÃ³pez',
    segundoApellido: null,
    tipoDocumento: 'CC',
    cedula: '123456789',
    cargo: 'Analista',
    salario: '2500000',
    tipoContrato: 'TERMINO_INDEFINIDO',
    fechaIngreso: '2026-01-15T00:00:00.000Z',
    sedeId: null,
    sede: null,
  },
  contratoSnapshot: {
    cargo: 'Analista',
    salario: '2500000',
    tipo: 'TERMINO_INDEFINIDO',
    fechaInicio: '2026-01-15T00:00:00.000Z',
    fechaFin: null,
    sedeId: null,
    sede: null,
  },
  tipoDocumental: 'CONTRACT' as const,
  estado: BatchDocumentGenerationPlanStatus.CONFIRMADO,
};

const employee = {
  id: EMPLOYEE,
  primerNombre: 'Ana',
  segundoNombre: null,
  primerApellido: 'López',
  segundoApellido: null,
  tipoDocumento: 'CC',
  cedula: '123456789',
  cargo: 'Analista',
  salario: 2500000,
  tipoContrato: 'TERMINO_INDEFINIDO',
  fechaIngreso: new Date('2026-01-15'),
  sedeRef: { nombre: 'Principal' },
};

const contractVariablesSnapshot = {
  empleado: {
    nombreCompleto: 'Ana López',
    primerNombre: 'Ana',
    segundoNombre: null,
    primerApellido: 'López',
    segundoApellido: null,
    tipoDocumento: 'CC',
    cedula: '123456789',
  },
  contrato: {
    cargo: 'Analista',
    salario: '2500000',
    tipo: 'TERMINO_INDEFINIDO',
    fechaInicio: '2026-01-15T00:00:00.000Z',
    fechaFin: null,
  },
  empresa: {
    nombre: 'Empresa Uno',
    razonSocial: null,
    nit: '900123456',
    representanteLegal: 'Laura Gómez',
  },
  sede: null,
  metadata: { generatedAt: '2026-01-15T00:00:00.000Z', version: 1 },
};

const historicalSurname = plan.empleadoSnapshot.primerApellido;
plan.empleadoSnapshot.primerApellido = employee.primerApellido;

function objectContaining<T extends object>(expected: T): T {
  return expect.objectContaining(expected) as T;
}

function stringContaining(value: string): unknown {
  return expect.stringContaining(value);
}

describe('BatchDocumentGenerationService', () => {
  let service: BatchDocumentGenerationService;

  beforeEach(() => {
    jest.clearAllMocks();
    loteFindFirst.mockResolvedValue({ estado: LoteEstado.EN_PROCESO });
    planFindMany.mockResolvedValue([{ id: PLAN }]);
    planFindFirst.mockResolvedValue(plan);
    planUpdateMany.mockResolvedValue({ count: 1 });
    documentFindFirst.mockResolvedValue(null);
    documentCreate.mockResolvedValue({
      id: DOCUMENT,
      estado: GeneratedDocumentStatus.PENDIENTE_MATERIALIZACION,
      contratoId: 'contrato-001',
      pdfStorageKey: null,
      pdfSizeBytes: null,
      pdfUrl: null,
      contenidoFinal: 'CONTRATO Ana López - Empresa Uno',
    });
    documentUpdateMany.mockResolvedValue({ count: 1 });
    contractFindFirst.mockResolvedValue({
      id: 'contrato-001',
      estado: 'VIGENTE',
      variablesSnapshot: contractVariablesSnapshot,
    });
    templateFindFirst.mockResolvedValue({
      id: TEMPLATE,
      nombre: 'Contrato laboral',
      tipo: 'CONTRACT',
    });
    employeeFindFirst.mockResolvedValue(employee);
    renderPdf.mockResolvedValue(Buffer.from('PDF-BYTES'));
    objectExists.mockResolvedValue(false);
    getObject.mockResolvedValue(Buffer.from('PDF-BYTES'));
    putObject.mockResolvedValue({
      key: `pdfs/${TENANT}-${DOCUMENT}.pdf`,
      size: 9,
      contentType: 'application/pdf',
    });
    mockPublishGeneratedDocument.mockResolvedValue({ outcome: 'CREATED' });
    service = new BatchDocumentGenerationService(
      { execute } as unknown as TenantPrismaService,
      { renderPdf } as unknown as PdfRenderService,
      { objectExists, getObject, putObject } as unknown as StorageService,
      {
        publishGeneratedDocument: mockPublishGeneratedDocument,
      } as unknown as ExpedienteDocsService,
    );
  });

  it('genera, renderiza, almacena y materializa el documento del plan', async () => {
    await expect(service.start(LOTE)).resolves.toEqual({
      loteId: LOTE,
      total: 1,
      documents: [
        { planId: PLAN, documentId: DOCUMENT, outcome: 'MATERIALIZED' },
      ],
    });

    expect(documentCreate).toHaveBeenCalledWith(
      objectContaining({
        data: objectContaining({
          tenantId: TENANT,
          employeeId: EMPLOYEE,
          templateId: TEMPLATE,
          batchDocumentGenerationPlanId: PLAN,
          contratoId: 'contrato-001',
          contenidoFinal: 'CONTRATO Ana López - Empresa Uno',
          tipo: 'CONTRACT',
        }),
      }),
    );
    expect(renderPdf).toHaveBeenCalledWith(
      expect.stringContaining('CONTRATO Ana López - Empresa Uno'),
    );
    expect(putObject).toHaveBeenCalledWith({
      key: `pdfs/${TENANT}-${DOCUMENT}.pdf`,
      body: Buffer.from('PDF-BYTES'),
      contentType: 'application/pdf',
    });
    expect(mockPublishGeneratedDocument).toHaveBeenCalledWith(
      TENANT,
      'system',
      DOCUMENT,
      expect.objectContaining({
        id: DOCUMENT,
        pdfStorageKey: `pdfs/${TENANT}-${DOCUMENT}.pdf`,
      }),
    );
  });

  it('actualiza GeneratedDocument y consume el plan después de almacenar', async () => {
    await service.start(LOTE);

    expect(documentUpdateMany).toHaveBeenCalledWith({
      where: { id: DOCUMENT, tenantId: TENANT },
      data: {
        pdfStorageKey: `pdfs/${TENANT}-${DOCUMENT}.pdf`,
        pdfUrl: `/uploads/pdfs/${TENANT}-${DOCUMENT}.pdf`,
        pdfSizeBytes: 9,
        pdfSha256: calculateStorageObjectSha256(Buffer.from('PDF-BYTES')),
        contratoId: 'contrato-001',
        estado: GeneratedDocumentStatus.MATERIALIZADO,
      },
    });
    expect(planUpdateMany).toHaveBeenCalledWith({
      where: { id: PLAN, tenantId: TENANT },
      data: { estado: BatchDocumentGenerationPlanStatus.CONSUMIDO },
    });
  });

  it('filtra los planes cuando el reintento es selectivo', async () => {
    await service.start(LOTE, 'user-001', [EMPLOYEE]);

    expect(planFindMany).toHaveBeenCalledWith(
      objectContaining({
        where: objectContaining({
          empleadoId: { in: [EMPLOYEE] },
        }),
      }),
    );
  });

  it('no consume el plan si no se materializa exactamente un documento', async () => {
    documentUpdateMany.mockResolvedValueOnce({ count: 0 });

    await expect(service.start(LOTE)).rejects.toThrow(
      'No se pudo materializar exactamente un documento generado.',
    );

    expect(planUpdateMany).not.toHaveBeenCalled();
    expect(documentUpdateMany).toHaveBeenLastCalledWith({
      where: { id: DOCUMENT, tenantId: TENANT },
      data: { estado: GeneratedDocumentStatus.FALLIDO },
    });
  });

  it('falla si no se consume exactamente un plan tras materializar el documento', async () => {
    planUpdateMany.mockResolvedValueOnce({ count: 0 });

    await expect(service.start(LOTE)).rejects.toThrow(
      'No se pudo consumir exactamente un plan de generación.',
    );

    expect(planUpdateMany).toHaveBeenCalledTimes(1);
    expect(documentUpdateMany).toHaveBeenLastCalledWith({
      where: { id: DOCUMENT, tenantId: TENANT },
      data: { estado: GeneratedDocumentStatus.FALLIDO },
    });
  });

  it('reutiliza un documento materializado sin renderizar ni almacenar de nuevo', async () => {
    contractFindFirst.mockResolvedValue({
      id: 'contrato-001',
      estado: 'VENCIDO',
      variablesSnapshot: {},
    });
    planFindFirst.mockResolvedValue({
      ...plan,
      estado: BatchDocumentGenerationPlanStatus.CONSUMIDO,
    });
    documentFindFirst.mockResolvedValue({
      id: DOCUMENT,
      estado: GeneratedDocumentStatus.MATERIALIZADO,
      contratoId: 'contrato-001',
      pdfStorageKey: `pdfs/${TENANT}-${DOCUMENT}.pdf`,
      pdfSizeBytes: 9,
      pdfUrl: `/uploads/pdfs/${TENANT}-${DOCUMENT}.pdf`,
      contenidoFinal: 'snapshot existente',
    });

    await expect(service.start(LOTE)).resolves.toMatchObject({
      documents: [{ planId: PLAN, documentId: DOCUMENT, outcome: 'EXISTING' }],
    });

    expect(documentCreate).not.toHaveBeenCalled();
    expect(renderPdf).not.toHaveBeenCalled();
    expect(putObject).not.toHaveBeenCalled();
    expect(documentUpdateMany).not.toHaveBeenCalled();
    expect(planUpdateMany).not.toHaveBeenCalled();
    expect(mockPublishGeneratedDocument).toHaveBeenCalledWith(
      TENANT,
      'system',
      DOCUMENT,
      expect.objectContaining({ id: DOCUMENT }),
    );
  });

  it('recupera un documento fallido usando el artefacto ya almacenado', async () => {
    documentFindFirst.mockResolvedValue({
      id: DOCUMENT,
      estado: GeneratedDocumentStatus.FALLIDO,
      contenidoFinal: 'snapshot existente',
    });
    objectExists.mockResolvedValue(true);
    getObject.mockResolvedValue(Buffer.from('PDF existente'));

    await expect(service.start(LOTE)).resolves.toMatchObject({
      documents: [
        { planId: PLAN, documentId: DOCUMENT, outcome: 'MATERIALIZED' },
      ],
    });

    expect(documentCreate).not.toHaveBeenCalled();
    expect(renderPdf).not.toHaveBeenCalled();
    expect(putObject).not.toHaveBeenCalled();
    expect(documentUpdateMany).toHaveBeenCalledWith(
      objectContaining({
        data: objectContaining({
          pdfSizeBytes: Buffer.byteLength('PDF existente'),
          estado: GeneratedDocumentStatus.MATERIALIZADO,
        }),
      }),
    );
  });

  it('reconcilia el contrato en documentos materializados por E4.2', async () => {
    planFindFirst.mockResolvedValue({
      ...plan,
      estado: BatchDocumentGenerationPlanStatus.CONSUMIDO,
    });
    documentFindFirst.mockResolvedValue({
      id: DOCUMENT,
      estado: GeneratedDocumentStatus.MATERIALIZADO,
      contratoId: null,
      pdfStorageKey: `pdfs/${TENANT}-${DOCUMENT}.pdf`,
      pdfSizeBytes: 9,
      pdfUrl: `/uploads/pdfs/${TENANT}-${DOCUMENT}.pdf`,
      contenidoFinal: 'snapshot existente',
    });

    await service.start(LOTE, 'user-001');

    expect(documentUpdateMany).toHaveBeenCalledWith({
      where: { id: DOCUMENT, tenantId: TENANT, contratoId: null },
      data: { contratoId: 'contrato-001' },
    });
    expect(mockPublishGeneratedDocument).toHaveBeenCalledWith(
      TENANT,
      'user-001',
      DOCUMENT,
      expect.objectContaining({ id: DOCUMENT }),
    );
  });

  it('escapa valores de snapshots y conserva literalmente secuencias de reemplazo', async () => {
    const expected =
      '<p>&lt;img src=x onerror=1&gt; $&amp;|&lt;b&gt;Empresa&lt;/b&gt;</p>';
    planFindFirst.mockResolvedValue({
      ...plan,
      plantillaSnapshot: {
        ...plan.plantillaSnapshot,
        contenido: '<p>{{NOMBRE_COMPLETO}}|{{EMPRESA}}</p>',
      },
    });
    contractFindFirst.mockResolvedValue({
      id: 'contrato-001',
      estado: 'VIGENTE',
      variablesSnapshot: {
        ...contractVariablesSnapshot,
        empleado: {
          ...contractVariablesSnapshot.empleado,
          nombreCompleto: '<img src=x onerror=1> $&',
        },
        empresa: {
          ...contractVariablesSnapshot.empresa,
          razonSocial: '<b>Empresa</b>',
        },
      },
    });
    documentCreate.mockResolvedValueOnce({
      id: DOCUMENT,
      estado: GeneratedDocumentStatus.PENDIENTE_MATERIALIZACION,
      contratoId: 'contrato-001',
      pdfStorageKey: null,
      pdfSizeBytes: null,
      pdfUrl: null,
      contenidoFinal: expected,
    });

    await service.start(LOTE);

    expect(documentCreate).toHaveBeenCalledWith(
      objectContaining({
        data: objectContaining({ contenidoFinal: expected }),
      }),
    );
    expect(renderPdf).toHaveBeenCalledWith(expect.stringContaining(expected));
  });

  it('renderiza usando los snapshots confirmados aunque cambie el empleado', async () => {
    const historicalPlan = {
      ...plan,
      plantillaSnapshot: {
        ...plan.plantillaSnapshot,
        contenido:
          '{{NOMBRE_COMPLETO}}|{{DOCUMENTO}}|{{CARGO}}|{{SALARIO}}|{{FECHA_INGRESO}}',
      },
      empleadoSnapshot: {
        ...plan.empleadoSnapshot,
        primerNombre: 'Nombre confirmado',
        primerApellido: historicalSurname,
        cedula: '111222333',
      },
      contratoSnapshot: {
        ...plan.contratoSnapshot,
        cargo: 'Cargo confirmado',
        salario: '3200000',
        fechaInicio: '2026-02-01T00:00:00.000Z',
      },
    };
    planFindFirst.mockResolvedValue(historicalPlan);
    contractFindFirst.mockResolvedValue({
      id: 'contrato-001',
      estado: 'VIGENTE',
      variablesSnapshot: {
        ...contractVariablesSnapshot,
        empleado: {
          ...contractVariablesSnapshot.empleado,
          nombreCompleto: 'Nombre confirmado LÃ³pez',
          cedula: '111222333',
        },
        contrato: {
          ...contractVariablesSnapshot.contrato,
          cargo: 'Cargo confirmado',
          salario: '3200000',
          fechaInicio: '2026-02-01T00:00:00.000Z',
        },
      },
    });

    await service.start(LOTE);

    expect(contractFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        select: { id: true, estado: true, variablesSnapshot: true },
      }),
    );
    expect(documentCreate).toHaveBeenCalledWith(
      objectContaining({
        data: objectContaining({
          contenidoFinal: stringContaining(
            'Nombre confirmado LÃ³pez|CC 111222333|Cargo confirmado',
          ),
        }),
      }),
    );
    const documentCalls = documentCreate.mock.calls as unknown as Array<
      unknown[]
    >;
    const generatedDocumentCall = documentCalls[0]?.[0] as {
      data: { contenidoFinal: string };
    };
    const generatedContent = generatedDocumentCall.data.contenidoFinal;
    expect(generatedContent).not.toContain('Analista');
    expect(generatedContent).not.toContain('123456789');
  });

  it('genera el documento desde el snapshot contractual y no desde datos actuales', async () => {
    contractFindFirst.mockResolvedValue({
      id: 'contrato-001',
      estado: 'VIGENTE',
      variablesSnapshot: {
        ...contractVariablesSnapshot,
        empleado: {
          ...contractVariablesSnapshot.empleado,
          nombreCompleto: 'Nombre contractual',
          cedula: '111222333',
        },
        contrato: {
          ...contractVariablesSnapshot.contrato,
          cargo: 'Cargo contractual',
        },
        empresa: {
          nombre: 'Empresa histórica',
          razonSocial: 'Razón social confirmada S.A.S.',
          nit: '900000001',
          representanteLegal: 'Representante confirmado',
        },
      },
    });
    planFindFirst.mockResolvedValue({
      ...plan,
      plantillaSnapshot: {
        ...plan.plantillaSnapshot,
        contenido:
          '{{NOMBRE_COMPLETO}}|{{DOCUMENTO}}|{{CARGO}}|{{EMPRESA}}|{{NIT}}|{{REPRESENTANTE_LEGAL}}|{{LOGO_EMPRESA}}|{{FIRMA_REPRESENTANTE}}',
      },
    });

    await service.start(LOTE);

    expect(documentCreate).toHaveBeenCalledWith(
      objectContaining({
        data: objectContaining({
          contenidoFinal:
            'Nombre contractual|CC 111222333|Cargo contractual|Razón social confirmada S.A.S.|900000001|Representante confirmado||',
        }),
      }),
    );
  });

  it('rechaza un snapshot empresarial incompatible en vez de usar datos actuales', async () => {
    contractFindFirst.mockResolvedValue({
      id: 'contrato-001',
      estado: 'VIGENTE',
      variablesSnapshot: { empresa: { nombre: 'Empresa sin NIT' } },
    });

    await expect(service.start(LOTE)).rejects.toThrow(
      'variablesSnapshot incompatible con la generación de documentos',
    );

    expect(documentCreate).not.toHaveBeenCalled();
  });

  it('no genera un documento nuevo para un contrato que ya no está vigente', async () => {
    contractFindFirst.mockResolvedValue({
      id: 'contrato-001',
      estado: 'VENCIDO',
      variablesSnapshot: contractVariablesSnapshot,
    });

    await expect(service.start(LOTE)).rejects.toThrow(
      'Solo se puede generar el documento de un contrato VIGENTE.',
    );

    expect(documentCreate).not.toHaveBeenCalled();
    expect(renderPdf).not.toHaveBeenCalled();
  });

  it('marca el documento como FALLIDO si el render falla y conserva el plan', async () => {
    renderPdf.mockRejectedValue(new Error('render falló'));

    await expect(service.start(LOTE)).rejects.toThrow('render falló');

    expect(putObject).not.toHaveBeenCalled();
    expect(documentUpdateMany).toHaveBeenCalledWith({
      where: { id: DOCUMENT, tenantId: TENANT },
      data: { estado: GeneratedDocumentStatus.FALLIDO },
    });
    expect(planUpdateMany).not.toHaveBeenCalled();
  });

  it('marca el documento como FALLIDO si StorageService falla y conserva el plan', async () => {
    putObject.mockRejectedValue(new Error('storage falló'));

    await expect(service.start(LOTE)).rejects.toThrow('storage falló');

    expect(renderPdf).toHaveBeenCalledTimes(1);
    expect(documentUpdateMany).toHaveBeenCalledWith({
      where: { id: DOCUMENT, tenantId: TENANT },
      data: { estado: GeneratedDocumentStatus.FALLIDO },
    });
    expect(planUpdateMany).not.toHaveBeenCalled();
  });

  it('deja el documento recuperable si falla la persistencia después de almacenar', async () => {
    documentUpdateMany.mockRejectedValueOnce(new Error('persistencia falló'));

    await expect(service.start(LOTE)).rejects.toThrow('persistencia falló');

    expect(putObject).toHaveBeenCalledTimes(1);
    expect(documentUpdateMany).toHaveBeenNthCalledWith(2, {
      where: { id: DOCUMENT, tenantId: TENANT },
      data: { estado: GeneratedDocumentStatus.FALLIDO },
    });
    expect(planUpdateMany).not.toHaveBeenCalled();
  });

  it('aísla lote, plan, plantilla, empleado y documento al tenant activo', async () => {
    await service.start(LOTE);

    expect(loteFindFirst).toHaveBeenCalledWith(
      objectContaining({ where: { id: LOTE, tenantId: TENANT } }),
    );
    expect(planFindMany).toHaveBeenCalledWith(
      objectContaining({
        where: objectContaining({ tenantId: TENANT, loteId: LOTE }),
      }),
    );
    expect(planFindFirst).toHaveBeenCalledWith(
      objectContaining({ where: { id: PLAN, tenantId: TENANT } }),
    );
    expect(documentFindFirst).toHaveBeenCalledWith(
      objectContaining({
        where: objectContaining({
          tenantId: TENANT,
          batchDocumentGenerationPlanId: PLAN,
        }),
      }),
    );
    expect(templateFindFirst).toHaveBeenCalledWith(
      objectContaining({ where: { id: TEMPLATE, tenantId: TENANT } }),
    );
    expect(employeeFindFirst).toHaveBeenCalledWith(
      objectContaining({
        where: objectContaining({ id: EMPLOYEE, tenantId: TENANT }),
      }),
    );
  });
});
