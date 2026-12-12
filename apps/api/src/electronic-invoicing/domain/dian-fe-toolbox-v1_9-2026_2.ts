/**
 * Offline, curated candidate snapshot from selected DIAN FEV 1.9 Toolbox tables.
 * The official direct download was byte-identical to the supplied archive.
 * Table version/effective-date metadata is assigned only when the Annex,
 * applicable legal instrument, and pinned table source establish it; other
 * toolbox tables remain candidates. No MATIAS values.
 */
export interface DianToolboxCandidateEntryV1 {
  readonly code: string;
  readonly label: string;
  readonly sourceCell: string;
  readonly sourceCode?: string;
  readonly note?: string;
  readonly sourceFields?: readonly {
    readonly name: string;
    readonly sourceCell: string;
    readonly value: string | null;
  }[];
}

export interface DianToolboxCandidateTableV1 {
  readonly sourceWorkbookPath: string;
  readonly sourceWorkbookSha256: string;
  readonly worksheet: string;
  readonly catalogVersion: string | null;
  readonly validFrom: string | null;
  readonly controlChangeEvidence: string;
  readonly authorityReference?: string;
  readonly controlChangeRow?: number;
  readonly controlChangeLabel?: string;
  readonly entries: readonly DianToolboxCandidateEntryV1[];
}

export const DIAN_FE_TOOLBOX_SOURCE_V1_9_2026_2 = {
  packageLabel: 'Caja de herramientas FE - V1.9 - (v2026-2)',
  archiveFileName: 'Caja-de-herramientas-FE_V19_v2026.zip',
  archiveSha256:
    '868bc7ac184f646b47a61e2b3a978c0c195fc958e8ec7b54e95010717aa477e5',
  archiveSignature: 'NOT_PUBLISHED_OR_VERIFIED',
  annexTechnicalPdfPath:
    'Anexo técnico/Anexo técnico de factura electrónica de venta - Versión 1.9 - Resolución n.° 000165.pdf',
  annexTechnicalPdfSha256:
    '1b4022ac112232cd525a455432b2bdfc977d2edcf14c1c7aa26f8ba93fe47ded',
  controlChangesWorkbookPath:
    'Anexo técnico/Tablas referenciadas/1.1 ControlDeCambios.xlsx',
  controlChangesWorkbookSha256:
    '86fc721e9311516ccf07192c721c48294a9e17ec47b3bbe7e1f599ff066cf60c',
  verifiedAt: '2026-12-04',
  officialReferencePage:
    'https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/documentacion-tecnica/',
  directDownload:
    'https://www.dian.gov.co/impuestos/factura-electronica/Documents/Caja-de-herramientas-FE_V19_v2026.zip',
  effectiveDate: 'NOT_ESTABLISHED_BY_THESE_WORKBOOKS',
  downloadDate: '2026-12-04',
  provenance:
    'OFFICIAL_DIANGOVCO_DIRECT_DOWNLOAD_BYTE_IDENTICAL_TO_USER_COPY; SHA-256 verified on 2026-12-04; no digital signature was published or verified.',
} as const;

// prettier-ignore
export const DIAN_FE_TOOLBOX_TABLES_V1_9_2026_2 = {
  "paymentForm": {
    "sourceWorkbookPath": "Anexo técnico/Tablas referenciadas/13.3.4.1. Formas de Pago cbc PaymentMeans ID.xlsx",
    "sourceWorkbookSha256": "c21d2095f77defade00d98bf730e0e9b695111bc38fa303e5cf749cb45e89da8",
    "worksheet": "Hoja1",
    "catalogVersion": "1.9",
    "validFrom": "2024-05-01",
    "controlChangeEvidence": "El control de cambios no individualiza la tabla 13.3.4.1. Su identidad se establece por la referencia expresa del Anexo Técnico FEV 1.9 §13.2.8.4.1; la vigencia se deriva de la adopción legal del Anexo, no de la hoja de control ni de la edición de descarga.",
    "authorityReference": "Anexo Técnico FEV 1.9 §13.2.8.4.1 (cbc:PaymentMeans/@PaymentMeansID y tabla 13.3.4.1); Resolución DIAN 165 de 2023, arts. 59–60; Resolución DIAN 8 de 2024, art. 2 (adopción desde 2024-05-01); Resolución DIAN 227 de 2025, arts. 1.5.1.10.1, 1.5.1.10.2 y 1.5.1.10.4.",
    "entries": [
      {
        "code": "1",
        "label": "Contado",
        "sourceCell": "B5"
      },
      {
        "code": "2",
        "label": "Crédito",
        "sourceCell": "B6"
      }
    ]
  },
  "paymentMeans": {
    "sourceWorkbookPath": "Anexo técnico/Tablas referenciadas/13.3.4.2 Medios de Pago PaymentMeansCode.xlsx",
    "sourceWorkbookSha256": "c085486ff9b939d97e72276a4323126f8c462f74f6f7b3aca1ea3fc1b9f291e1",
    "worksheet": "Hoja1",
    "catalogVersion": "1.9",
    "validFrom": "2024-05-01",
    "controlChangeEvidence": "La fila 14 del control de la Caja no individualiza versión, fecha ni modificación. La versión 1.9 se sustenta en la referencia expresa del Anexo Técnico FEV 1.9 §13.2.8.4.2 a la tabla 13.3.4.2; la fecha efectiva se sustenta en la adopción legal del Anexo desde 2024-05-01, no en la edición de descarga ni en la hoja de control.",
    "authorityReference": "Anexo Técnico FEV 1.9 §13.2.8.4.2 (cbc:PaymentMeansCode y tabla 13.3.4.2); Resolución DIAN 165 de 2023, arts. 59–60; Resolución DIAN 8 de 2024, art. 2 (adopción desde 2024-05-01); Resolución DIAN 227 de 2025, arts. 1.5.1.10.1, 1.5.1.10.2 y 1.5.1.10.4.",
    "controlChangeRow": 14,
    "controlChangeLabel": "13.3.4.2 Medios de Pago PaymentMeansCode",
    "entries": [
      {
        "code": "10",
        "label": "Efectivo",
        "sourceCell": "B3"
      },
      {
        "code": "48",
        "label": "Tarjeta Crédito",
        "sourceCell": "D3"
      },
      {
        "code": "49",
        "label": "Tarjeta Débito",
        "sourceCell": "B4"
      },
      {
        "code": "47",
        "label": "Transferencia Débito Bancaria",
        "sourceCell": "D4"
      },
      {
        "code": "42",
        "label": "Consiganción bancaria",
        "sourceCell": "B5"
      },
      {
        "code": "44",
        "label": "Nota cambiaria",
        "sourceCell": "D5"
      },
      {
        "code": "3",
        "label": "Débito ACH",
        "sourceCell": "B6"
      },
      {
        "code": "20",
        "label": "Cheque",
        "sourceCell": "D6"
      },
      {
        "code": "25",
        "label": "Cheque certificado",
        "sourceCell": "B7"
      },
      {
        "code": "23",
        "label": "Cheque bancario de gerencia",
        "sourceCell": "D7"
      },
      {
        "code": "26",
        "label": "Cheque Local",
        "sourceCell": "B8"
      },
      {
        "code": "71",
        "label": "Bonos",
        "sourceCell": "D8"
      },
      {
        "code": "24",
        "label": "Nota cambiaria esperando aceptación",
        "sourceCell": "B9"
      },
      {
        "code": "72",
        "label": "Vales",
        "sourceCell": "D9"
      },
      {
        "code": "64",
        "label": "Nota promisoria firmada pro el banco",
        "sourceCell": "B10"
      },
      {
        "code": "61",
        "label": "Nota promisoria firmada por el acreedor",
        "sourceCell": "D10"
      },
      {
        "code": "65",
        "label": "Nota promisoria firmada por un banco avalada por otro banco",
        "sourceCell": "B11"
      },
      {
        "code": "62",
        "label": "Nota promisoria firmada por el acreedor, avalada por el banco",
        "sourceCell": "D11"
      },
      {
        "code": "66",
        "label": "Nota promisoria firmada",
        "sourceCell": "B12"
      },
      {
        "code": "63",
        "label": "Nota promisoria firmada por el acreedor, avalada por un tercero",
        "sourceCell": "D12"
      },
      {
        "code": "67",
        "label": "Nota promisoria firmada por un tercero avalada por un banco",
        "sourceCell": "B13"
      },
      {
        "code": "60",
        "label": "Nota promisoria",
        "sourceCell": "D13"
      },
      {
        "code": "2",
        "label": "Crédito ACH",
        "sourceCell": "B14"
      },
      {
        "code": "96",
        "label": "Método de pago solicitado no usuado",
        "sourceCell": "D14"
      },
      {
        "code": "ZZZ",
        "label": "Otro*",
        "sourceCell": "B15"
      },
      {
        "code": "91",
        "label": "Nota bancaria transferible",
        "sourceCell": "D15"
      },
      {
        "code": "95",
        "label": "Giro formato abierto",
        "sourceCell": "B16"
      },
      {
        "code": "92",
        "label": "Cheque local transferible",
        "sourceCell": "D16"
      },
      {
        "code": "13",
        "label": "Crédito Ahorro",
        "sourceCell": "B17"
      },
      {
        "code": "93",
        "label": "Giro referenciado",
        "sourceCell": "D17"
      },
      {
        "code": "14",
        "label": "Débito Ahorro",
        "sourceCell": "B18"
      },
      {
        "code": "94",
        "label": "Giro urgente",
        "sourceCell": "D18"
      },
      {
        "code": "39",
        "label": "Crédito Intercambio Corporativo (CTX)",
        "sourceCell": "B19"
      },
      {
        "code": "40",
        "label": "Débito Intercambio Corporativo (CTX)",
        "sourceCell": "D19"
      },
      {
        "code": "4",
        "label": "Reversión débito de demanda ACH",
        "sourceCell": "B20"
      },
      {
        "code": "41",
        "label": "Desembolso Crédito plus (CCD+)",
        "sourceCell": "D20"
      },
      {
        "code": "5",
        "label": "Reversión crédito de demanda ACH",
        "sourceCell": "B21"
      },
      {
        "code": "43",
        "label": "Desembolso Débito plus (CCD+)",
        "sourceCell": "D21"
      },
      {
        "code": "6",
        "label": "Crédito de demanda ACH",
        "sourceCell": "B22"
      },
      {
        "code": "45",
        "label": "Transferencia Crédito Bancario",
        "sourceCell": "D22"
      },
      {
        "code": "7",
        "label": "Débito de demanda ACH",
        "sourceCell": "B23"
      },
      {
        "code": "46",
        "label": "Transferencia Débito Interbancario",
        "sourceCell": "D23"
      },
      {
        "code": "9",
        "label": "Clearing Nacional o Regional",
        "sourceCell": "B24"
      },
      {
        "code": "50",
        "label": "Postgiro",
        "sourceCell": "D24"
      },
      {
        "code": "11",
        "label": "Reversión Crédito Ahorro",
        "sourceCell": "B25"
      },
      {
        "code": "51",
        "label": "Telex estándar bancario",
        "sourceCell": "D25"
      },
      {
        "code": "12",
        "label": "Reversión Débito Ahorro",
        "sourceCell": "B26"
      },
      {
        "code": "52",
        "label": "Pago comercial urgente",
        "sourceCell": "D26"
      },
      {
        "code": "18",
        "label": "Desembolso (CCD) débito",
        "sourceCell": "B27"
      },
      {
        "code": "53",
        "label": "Pago Tesorería Urgente",
        "sourceCell": "D27"
      },
      {
        "code": "19",
        "label": "Crédito Pago negocio corporativo (CTP)",
        "sourceCell": "B28"
      },
      {
        "code": "15",
        "label": "Bookentry Crédito",
        "sourceCell": "D28"
      },
      {
        "code": "21",
        "label": "Poyecto bancario",
        "sourceCell": "B29"
      },
      {
        "code": "16",
        "label": "Bookentry Débito",
        "sourceCell": "D29"
      },
      {
        "code": "22",
        "label": "Proyecto bancario certificado",
        "sourceCell": "B30"
      },
      {
        "code": "17",
        "label": "Desembolso Crédito (CCD)",
        "sourceCell": "D30"
      },
      {
        "code": "27",
        "label": "Débito Pago Neogcio Corporativo (CTP)",
        "sourceCell": "B31"
      },
      {
        "code": "70",
        "label": "Retiro de nota por el por el acreedor",
        "sourceCell": "D31"
      },
      {
        "code": "28",
        "label": "Crédito Negocio Intercambio Corporativo (CTX)",
        "sourceCell": "B32"
      },
      {
        "code": "74",
        "label": "Retiro de nota por el por el acreedor sobre un banco",
        "sourceCell": "D32"
      },
      {
        "code": "29",
        "label": "Débito Negocio Intercambio Corporativo (CTX)",
        "sourceCell": "B33"
      },
      {
        "code": "75",
        "label": "Retiro de nota por el acreedor, avalada por otro banco",
        "sourceCell": "D33"
      },
      {
        "code": "30",
        "label": "Transferencia Crédito",
        "sourceCell": "B34"
      },
      {
        "code": "76",
        "label": "Retiro de nota por el acreedor, sobre un banco avalada por un tercero",
        "sourceCell": "D34"
      },
      {
        "code": "31",
        "label": "Transferencia Débito",
        "sourceCell": "B35"
      },
      {
        "code": "77",
        "label": "Retiro de una nota por el acreedor sobre un tercero",
        "sourceCell": "D35"
      },
      {
        "code": "32",
        "label": "Desembolso Crédito plus (CCD+)",
        "sourceCell": "B36"
      },
      {
        "code": "78",
        "label": "Retiro de una nota por el acreedor sobre un tercero avalada por un banco",
        "sourceCell": "D36"
      },
      {
        "code": "33",
        "label": "Desembolso Débito plus (CCD+)",
        "sourceCell": "B37"
      },
      {
        "code": "1",
        "label": "Instrumento no definido",
        "sourceCell": "D37"
      },
      {
        "code": "34",
        "label": "Pago y depósito pre acordado (PPD)",
        "sourceCell": "B38"
      },
      {
        "code": "37",
        "label": "Pago Negocio Corporativo Ahorros Crédito (CTP)",
        "sourceCell": "D38"
      },
      {
        "code": "35",
        "label": "Desembolso Crédito (CCD)",
        "sourceCell": "B39"
      },
      {
        "code": "38",
        "label": "Pago Negocio Corporativo Ahorros Débito (CTP)",
        "sourceCell": "D39"
      },
      {
        "code": "36",
        "label": "Desembolso Débito (CCD)",
        "sourceCell": "B40"
      },
      {
        "code": "97",
        "label": "Clearing entre partners",
        "sourceCell": "D40"
      }
    ]
  },
  "identificationType": {
    "sourceWorkbookPath": "Anexo técnico/Tablas referenciadas/13.2.1 Documento de identificación (Tipo de Identificador Fiscal).xlsx",
    "sourceWorkbookSha256": "cddf3b2f221487925377c70650ed928d39fdfcf16e4ceb0f8122b34ea7e70fa2",
    "worksheet": "Hoja1",
    "catalogVersion": "1.9",
    "validFrom": "2024-05-01",
    "controlChangeEvidence": "El control de cambios (fila 8) etiqueta la tabla 13.2.1, pero no registra versión, fecha ni modificación. Su identidad se establece por la referencia expresa del Anexo Técnico FEV 1.9 §13.2.7.1; la vigencia se deriva de la adopción legal del Anexo, no de la hoja de control ni de la edición de descarga.",
    "controlChangeRow": 8,
    "controlChangeLabel": "13.2.1 Documento de identificación (Tipo de Identificador Fiscal)",
    "authorityReference": "Anexo Técnico FEV 1.9 §13.2.7.1 (cbc:CompanyID/@schemeName y sts:ProviderID/@schemeName; tabla 13.2.1); Resolución DIAN 165 de 2023, arts. 59–60; Resolución DIAN 8 de 2024, art. 2 (adopción desde 2024-05-01); Resolución DIAN 227 de 2025, arts. 1.5.1.10.1, 1.5.1.10.2 y 1.5.1.10.4.",
    "entries": [
      {
        "code": "10",
        "label": "Certificado de nacido vivo",
        "sourceCell": "B3"
      },
      {
        "code": "11",
        "label": "Registro civil",
        "sourceCell": "B4"
      },
      {
        "code": "12",
        "label": "Tarjeta de identidad",
        "sourceCell": "B5"
      },
      {
        "code": "13",
        "label": "Cédula de ciudadanía",
        "sourceCell": "B6"
      },
      {
        "code": "21",
        "label": "Tarjeta de extranjería **",
        "sourceCell": "B7"
      },
      {
        "code": "22",
        "label": "Cédula de extranjería **",
        "sourceCell": "B8"
      },
      {
        "code": "31",
        "label": "NIT",
        "sourceCell": "B9"
      },
      {
        "code": "41",
        "label": "Pasaporte",
        "sourceCell": "B10"
      },
      {
        "code": "42",
        "label": "Documento de identificación extranjero**",
        "sourceCell": "B11"
      },
      {
        "code": "47",
        "label": "PEP (Permiso Especial de Permanencia)",
        "sourceCell": "B12"
      },
      {
        "code": "48",
        "label": "PPT (Permiso Protección Temporal)",
        "sourceCell": "B13"
      },
      {
        "code": "50",
        "label": "NIT de otro país***",
        "sourceCell": "B14"
      },
      {
        "code": "91",
        "label": "NUIP *",
        "sourceCell": "B15",
        "note": "Workbook note row 19 limits NUIP to the buyer."
      }
    ]
  },
  "personType": {
    "sourceWorkbookPath": "Anexo técnico/Tablas referenciadas/13.2.3. Tipo de organización jurídica (Personas Natural y Juridica) cbc AdditionalAccountID.xlsx",
    "sourceWorkbookSha256": "9656a0689aa5516aecac1131f6f841c5305f579a76df379ca916d41bb80b295c",
    "worksheet": "Hoja1",
    "catalogVersion": "1.9",
    "validFrom": "2024-05-01",
    "controlChangeEvidence": "El libro de control fila 9 etiqueta 13.2.3 como Tributos y no permite establecer cambios de esta tabla; no se usa para identificarla ni atribuirle cambios.",
    "authorityReference": "Anexo Técnico FEV 1.9 §13.2.7.3 (cbc:AdditionalAccountID y tabla 13.2.3); Resolución DIAN 165 de 2023, arts. 59–60; Resolución DIAN 8 de 2024, art. 2; compilación vigente en Resolución DIAN 227 de 2025, arts. 1.5.1.10.1, 1.5.1.10.2 y 1.5.1.10.4.",
    "entries": [
      {
        "code": "1",
        "label": "Persona Jurídica y asimiladas",
        "sourceCell": "B4"
      },
      {
        "code": "2",
        "label": "Persona Natural y asimiladas",
        "sourceCell": "B5"
      }
    ]
  },
  "productScheme": {
    "sourceWorkbookPath": "Anexo técnico/Tablas referenciadas/13.3.5 Productos @schemeID, @schemeName, @schemeAgencyID.xlsx",
    "sourceWorkbookSha256": "2a064950e897b89ee4b19c8359ce149f78e3c3e07d6dbc4ea9c8cd68925ecab0",
    "worksheet": "Hoja1",
    "catalogVersion": null,
    "validFrom": null,
    "controlChangeEvidence": "El control de cambios la incluye en la fila 15, pero versión, fecha y modificación están vacías.",
    "controlChangeRow": 15,
    "controlChangeLabel": "13.3.5 Productos @schemeID, @schemeName, @schemeAgencyID",
    "entries": [
      {
        "code": "001",
        "label": "UNSPSC",
        "sourceCell": "B3",
        "note": "Identificador de esquema, no un código de producto. La fuente indica usar la columna Código de Colombia Compra Eficiente.",
        "sourceFields": [
          { "name": "schemeAgencyID", "sourceCell": "D3", "value": "10" },
          { "name": "sourceInstruction", "sourceCell": "E3", "value": "Colombia Compra Eficiente: utilizar contenido de la columna “Código”" }
        ]
      },
      {
        "code": "010",
        "label": "GTIN",
        "sourceCell": "B5",
        "note": "Identificador de esquema GTIN; no constituye una equivalencia de producto del SaaS.",
        "sourceFields": [
          { "name": "schemeAgencyID", "sourceCell": "D5", "value": "9" },
          { "name": "sourceInstruction", "sourceCell": "E5", "value": "Números Globales de Identificación de Productos – GTIN" }
        ]
      },
      {
        "code": "020",
        "label": "Partida Arancelarias",
        "sourceCell": "B8",
        "note": "Identificador de esquema arancelario; la fuente no establece una equivalencia con categorías internas.",
        "sourceFields": [
          { "name": "schemeAgencyID", "sourceCell": "D8", "value": "195" },
          { "name": "sourceInstruction", "sourceCell": "E8", "value": "Partida arancelaria según estatu tributario" }
        ]
      },
      {
        "code": "999",
        "label": "Estándar de adopción del contribuyente",
        "sourceCell": "B9",
        "sourceCode": "999",
        "note": "La fuente indica que @schemeName no será validado y que @schemeAgencyID no debe utilizarse.",
        "sourceFields": [
          { "name": "schemeAgencyID", "sourceCell": "D9", "value": null },
          { "name": "sourceInstruction", "sourceCell": "E9", "value": " El valor en el atributo @schemeName no será validado\n El atributo @schemeAgencyID no debe ser utilizado" }
        ]
      }
    ]
  },
  "taxResponsibility": {
    "sourceWorkbookPath": "Anexo técnico/Tablas referenciadas/13.2.6.1 Responsabilidades fiscales.xlsx",
    "sourceWorkbookSha256": "a74350a98f4400189044ab6fc0781075bb89145e0bacbe9589c801a3f4e3c755",
    "worksheet": "Hoja1",
    "catalogVersion": null,
    "validFrom": null,
    "controlChangeEvidence": "El Anexo Técnico FEV 1.9 §13.2.7.6 identifica el campo cbc:TaxLevelCode y remite explícitamente a la tabla 13.2.6.1 del Toolbox; el workbook coincide con esa identidad. La fila 10 del Control de Cambios rotula la tabla como 13.2.7.1 y no registra versión, fecha ni modificación. La fila del control no establece vigencia de los códigos.",
    "authorityReference": "Anexo Técnico FEV 1.9 §13.2.7.6 (cbc:TaxLevelCode; tabla Toolbox 13.2.6.1); Resolución DIAN 165 de 2023, arts. 59–60; Resolución DIAN 8 de 2024, art. 2 (adopción del Anexo FEV 1.9 desde 2024-05-01). La referencia del Anexo acredita la identidad y el uso del catálogo, pero la tabla actual v2026-2 no contiene versión ni intervalo de vigencia propio.",
    "controlChangeRow": 10,
    "controlChangeLabel": "13.2.7.1 Responsabilidades fiscales",
    "entries": [
      {
        "code": "O-13",
        "label": "Gran contribuyente",
        "sourceCell": "B3"
      },
      {
        "code": "O-15",
        "label": "Autorretenedor",
        "sourceCell": "B4"
      },
      {
        "code": "O-23",
        "label": "Agente de retención IVA",
        "sourceCell": "B5"
      },
      {
        "code": "O-47",
        "label": "Régimen simple de tributación",
        "sourceCell": "B6"
      },
      {
        "code": "O-48",
        "label": "Impuesto sobre las ventas",
        "sourceCell": "B7"
      },
      {
        "code": "O-49",
        "label": "No responsable de IVA",
        "sourceCell": "B8"
      },
      {
        "code": "R-99-PN",
        "label": "No aplica – Otros *",
        "sourceCell": "B9",
        "note": "No se selecciona automáticamente. El Anexo FEV 1.9 §13.2.7.6 describe un uso condicionado a no contar con las primeras tres responsabilidades; la Caja v2026-2 añadió O-48/O-49 sin establecer aquí vigencia ni una actualización de esa condición. Requiere revisión explícita y no es un valor predeterminado."
      }
    ]
  },
  "taxType": {
    "sourceWorkbookPath": "Anexo técnico/Tablas referenciadas/13.2.2 Tributos.xlsx",
    "sourceWorkbookSha256": "85047b3429ed57b6a7937d8c8787e2129883b3bb7649f15b8ad92ed93ef86cea",
    "worksheet": "Hoja1",
    "catalogVersion": null,
    "validFrom": null,
    "controlChangeEvidence": "El control la referencia como 13.2.3 Tributos (fila 9), mientras el workbook es 13.2.2; no registra versión, fecha ni modificación.",
    "controlChangeRow": 9,
    "controlChangeLabel": "13.2.3 Tributos",
    "entries": [
      {
        "code": "01",
        "label": "IVA",
        "sourceCell": "B3"
      },
      {
        "code": "02",
        "label": "IC",
        "sourceCell": "B4"
      },
      {
        "code": "03",
        "label": "ICA",
        "sourceCell": "B5"
      },
      {
        "code": "04",
        "label": "INC",
        "sourceCell": "B6"
      },
      {
        "code": "05",
        "label": "ReteIVA",
        "sourceCell": "B7"
      },
      {
        "code": "06",
        "label": "ReteRenta",
        "sourceCell": "B8"
      },
      {
        "code": "07",
        "label": "ReteICA",
        "sourceCell": "B9"
      },
      {
        "code": "08",
        "label": "IC Porcentual",
        "sourceCell": "B10"
      },
      {
        "code": "20",
        "label": "FtoHorticultura",
        "sourceCell": "B11"
      },
      {
        "code": "21",
        "label": "Timbre",
        "sourceCell": "B12"
      },
      {
        "code": "22",
        "label": "INC Bolsas",
        "sourceCell": "B13"
      },
      {
        "code": "23",
        "label": "INCarbono",
        "sourceCell": "B14"
      },
      {
        "code": "24",
        "label": "INCombustibles",
        "sourceCell": "B15"
      },
      {
        "code": "25",
        "label": "Sobretasa Combustibles",
        "sourceCell": "B16"
      },
      {
        "code": "26",
        "label": "Sordicom",
        "sourceCell": "B17"
      },
      {
        "code": "30",
        "label": "IC Datos",
        "sourceCell": "B18"
      },
      {
        "code": "32",
        "label": "ICL",
        "sourceCell": "B19"
      },
      {
        "code": "33",
        "label": "INPP",
        "sourceCell": "B20"
      },
      {
        "code": "34",
        "label": "IBUA",
        "sourceCell": "B21"
      },
      {
        "code": "35",
        "label": "ICUI",
        "sourceCell": "B22"
      },
      {
        "code": "36",
        "label": "ADV",
        "sourceCell": "B23"
      },
      {
        "code": "ZZ",
        "label": "Nombre de la figura tributaria**",
        "sourceCell": "B24",
        "sourceCode": "ZZ*",
        "note": "La nota al pie de la fila 26 indica que debe utilizarse el código ZZ; no es una clasificación fiscal ni determina tarifa."
      }
    ]
  },
  "country": {
    "sourceWorkbookPath": "Anexo técnico/Tablas referenciadas/13.4.1 Países (ISO 3166-1) IdentificationCode.xlsx",
    "sourceWorkbookSha256": "0447c2863369f9067547606df8bfe62a44096e0f8e7ba0338662d61a0dc79e39",
    "worksheet": "Hoja1",
    "catalogVersion": null,
    "validFrom": null,
    "controlChangeEvidence": "El control de cambios inspeccionado no establece versión individual ni vigencia efectiva para esta tabla; se conservaron únicamente valores alfa-2 bajo su encabezado.",
    "controlChangeRow": 19,
    "controlChangeLabel": "13.4.1 Países (ISO 3166-1) IdentificationCode",
    "entries": [
      {
        "code": "AF",
        "label": "Afganistán",
        "sourceCell": "D3"
      },
      {
        "code": "AX",
        "label": "Åland, Islas",
        "sourceCell": "D4"
      },
      {
        "code": "AL",
        "label": "Albania",
        "sourceCell": "D5"
      },
      {
        "code": "DE",
        "label": "Alemania",
        "sourceCell": "D6"
      },
      {
        "code": "AD",
        "label": "Andorra",
        "sourceCell": "D8"
      },
      {
        "code": "AO",
        "label": "Angola",
        "sourceCell": "D9"
      },
      {
        "code": "AI",
        "label": "Anguila",
        "sourceCell": "D10"
      },
      {
        "code": "AQ",
        "label": "Antártida",
        "sourceCell": "D11"
      },
      {
        "code": "AG",
        "label": "Antigua y Barbuda",
        "sourceCell": "D13"
      },
      {
        "code": "SA",
        "label": "Arabia Saudita",
        "sourceCell": "D14"
      },
      {
        "code": "DZ",
        "label": "Argelia",
        "sourceCell": "D15"
      },
      {
        "code": "AR",
        "label": "Argentina",
        "sourceCell": "D16"
      },
      {
        "code": "AM",
        "label": "Armenia",
        "sourceCell": "D17"
      },
      {
        "code": "AW",
        "label": "Aruba",
        "sourceCell": "D18"
      },
      {
        "code": "AU",
        "label": "Australia",
        "sourceCell": "D19"
      },
      {
        "code": "AT",
        "label": "Austria",
        "sourceCell": "D20"
      },
      {
        "code": "AZ",
        "label": "Azerbaiyán",
        "sourceCell": "D21"
      },
      {
        "code": "BS",
        "label": "Bahamas (las)",
        "sourceCell": "D22"
      },
      {
        "code": "BD",
        "label": "Bangladesh",
        "sourceCell": "D23"
      },
      {
        "code": "BB",
        "label": "Barbados",
        "sourceCell": "D24"
      },
      {
        "code": "BH",
        "label": "Bahrein",
        "sourceCell": "D25"
      },
      {
        "code": "BE",
        "label": "Bélgica",
        "sourceCell": "D26"
      },
      {
        "code": "BZ",
        "label": "Belice",
        "sourceCell": "D27"
      },
      {
        "code": "BJ",
        "label": "Benin",
        "sourceCell": "D28"
      },
      {
        "code": "BM",
        "label": "Bermudas",
        "sourceCell": "D29"
      },
      {
        "code": "BY",
        "label": "Belarús",
        "sourceCell": "D30"
      },
      {
        "code": "BO",
        "label": "Bolivia (Estado Plurinacional de)",
        "sourceCell": "D31"
      },
      {
        "code": "BQ",
        "label": "Bonaire, San Eustaquio y Saba",
        "sourceCell": "D32"
      },
      {
        "code": "BA",
        "label": "Bosnia y Herzegovina",
        "sourceCell": "D33"
      },
      {
        "code": "BW",
        "label": "Botswana",
        "sourceCell": "D34"
      },
      {
        "code": "BR",
        "label": "Brasil",
        "sourceCell": "D35"
      },
      {
        "code": "BN",
        "label": "Brunei Darussalam",
        "sourceCell": "D36"
      },
      {
        "code": "BG",
        "label": "Bulgaria",
        "sourceCell": "D37"
      },
      {
        "code": "BF",
        "label": "Burkina Faso",
        "sourceCell": "D38"
      },
      {
        "code": "BI",
        "label": "Burundi",
        "sourceCell": "D39"
      },
      {
        "code": "BT",
        "label": "Bhután",
        "sourceCell": "D40"
      },
      {
        "code": "CV",
        "label": "Cabo Verde",
        "sourceCell": "D41"
      },
      {
        "code": "KH",
        "label": "Camboya",
        "sourceCell": "D42"
      },
      {
        "code": "CM",
        "label": "Camerún",
        "sourceCell": "D43"
      },
      {
        "code": "CA",
        "label": "Canadá",
        "sourceCell": "D44"
      },
      {
        "code": "QA",
        "label": "Qatar",
        "sourceCell": "D45"
      },
      {
        "code": "TD",
        "label": "Chad",
        "sourceCell": "D46"
      },
      {
        "code": "CL",
        "label": "Chile",
        "sourceCell": "D47"
      },
      {
        "code": "CN",
        "label": "China",
        "sourceCell": "D48"
      },
      {
        "code": "CY",
        "label": "Chipre",
        "sourceCell": "D49"
      },
      {
        "code": "CO",
        "label": "Colombia",
        "sourceCell": "D50"
      },
      {
        "code": "KM",
        "label": "Comoras (las)",
        "sourceCell": "D51"
      },
      {
        "code": "KP",
        "label": "Corea (la República Popular Democrática de)",
        "sourceCell": "D52"
      },
      {
        "code": "KR",
        "label": "Corea (la República de)",
        "sourceCell": "D53"
      },
      {
        "code": "CI",
        "label": "Côte d’Ivoire",
        "sourceCell": "D54"
      },
      {
        "code": "CR",
        "label": "Costa Rica",
        "sourceCell": "D55"
      },
      {
        "code": "HR",
        "label": "Croacia",
        "sourceCell": "D56"
      },
      {
        "code": "CU",
        "label": "Cuba",
        "sourceCell": "D57"
      },
      {
        "code": "CW",
        "label": "Curaçao",
        "sourceCell": "D58"
      },
      {
        "code": "DK",
        "label": "Dinamarca",
        "sourceCell": "D59"
      },
      {
        "code": "DM",
        "label": "Dominica",
        "sourceCell": "D60"
      },
      {
        "code": "EC",
        "label": "Ecuador",
        "sourceCell": "D61"
      },
      {
        "code": "EG",
        "label": "Egipto",
        "sourceCell": "D62"
      },
      {
        "code": "SV",
        "label": "El Salvador",
        "sourceCell": "D63"
      },
      {
        "code": "AE",
        "label": "Emiratos Árabes Unidos (los)",
        "sourceCell": "D64"
      },
      {
        "code": "ER",
        "label": "Eritrea",
        "sourceCell": "D65"
      },
      {
        "code": "SK",
        "label": "Eslovaquia",
        "sourceCell": "D66"
      },
      {
        "code": "SI",
        "label": "Eslovenia",
        "sourceCell": "D67"
      },
      {
        "code": "ES",
        "label": "España",
        "sourceCell": "D68"
      },
      {
        "code": "US",
        "label": "Estados Unidos de América (los)",
        "sourceCell": "D69"
      },
      {
        "code": "EE",
        "label": "Estonia",
        "sourceCell": "D70"
      },
      {
        "code": "ET",
        "label": "Etiopía",
        "sourceCell": "D71"
      },
      {
        "code": "PH",
        "label": "Filipinas (las)",
        "sourceCell": "D72"
      },
      {
        "code": "FI",
        "label": "Finlandia",
        "sourceCell": "D73"
      },
      {
        "code": "FJ",
        "label": "Fiji",
        "sourceCell": "D74"
      },
      {
        "code": "FR",
        "label": "Francia",
        "sourceCell": "D75"
      },
      {
        "code": "GA",
        "label": "Gabón",
        "sourceCell": "D76"
      },
      {
        "code": "GM",
        "label": "Gambia (la)",
        "sourceCell": "D77"
      },
      {
        "code": "GE",
        "label": "Georgia",
        "sourceCell": "D78"
      },
      {
        "code": "GH",
        "label": "Ghana",
        "sourceCell": "D79"
      },
      {
        "code": "GI",
        "label": "Gibraltar",
        "sourceCell": "D80"
      },
      {
        "code": "GD",
        "label": "Granada",
        "sourceCell": "D81"
      },
      {
        "code": "GR",
        "label": "Grecia",
        "sourceCell": "D82"
      },
      {
        "code": "GL",
        "label": "Groenlandia",
        "sourceCell": "D83"
      },
      {
        "code": "GP",
        "label": "Guadeloupe",
        "sourceCell": "D84"
      },
      {
        "code": "GU",
        "label": "Guam",
        "sourceCell": "D85"
      },
      {
        "code": "GT",
        "label": "Guatemala",
        "sourceCell": "D86"
      },
      {
        "code": "GF",
        "label": "Guayana Francesa",
        "sourceCell": "D87"
      },
      {
        "code": "GG",
        "label": "Guernsey",
        "sourceCell": "D89"
      },
      {
        "code": "GN",
        "label": "Guinea",
        "sourceCell": "D90"
      },
      {
        "code": "GW",
        "label": "Guinea Bissau",
        "sourceCell": "D91"
      },
      {
        "code": "GQ",
        "label": "Guinea Ecuatorial",
        "sourceCell": "D92"
      },
      {
        "code": "GY",
        "label": "Guyana",
        "sourceCell": "D93"
      },
      {
        "code": "HT",
        "label": "Haití",
        "sourceCell": "D94"
      },
      {
        "code": "HN",
        "label": "Honduras",
        "sourceCell": "D95"
      },
      {
        "code": "HK",
        "label": "Hong Kong",
        "sourceCell": "D96"
      },
      {
        "code": "HU",
        "label": "Hungría",
        "sourceCell": "D97"
      },
      {
        "code": "IN",
        "label": "India",
        "sourceCell": "D98"
      },
      {
        "code": "ID",
        "label": "Indonesia",
        "sourceCell": "D99"
      },
      {
        "code": "IQ",
        "label": "Iraq",
        "sourceCell": "D100"
      },
      {
        "code": "IR",
        "label": "Irán (República Islámica de)",
        "sourceCell": "D101"
      },
      {
        "code": "IE",
        "label": "Irlanda",
        "sourceCell": "D102"
      },
      {
        "code": "BV",
        "label": "Bouvet, Isla",
        "sourceCell": "D103"
      },
      {
        "code": "IM",
        "label": "Isla de Man",
        "sourceCell": "D104"
      },
      {
        "code": "CX",
        "label": "Navidad, Isla de",
        "sourceCell": "D105"
      },
      {
        "code": "IS",
        "label": "Islandia",
        "sourceCell": "D106"
      },
      {
        "code": "KY",
        "label": "Caimán, (las) Islas",
        "sourceCell": "D107"
      },
      {
        "code": "CC",
        "label": "Cocos / Keeling, (las) Islas",
        "sourceCell": "D108"
      },
      {
        "code": "CK",
        "label": "Cook, (las) Islas",
        "sourceCell": "D109"
      },
      {
        "code": "FO",
        "label": "Feroe, (las) Islas",
        "sourceCell": "D110"
      },
      {
        "code": "GS",
        "label": "Georgia del Sur (la) y las Islas Sandwich del Sur",
        "sourceCell": "D111"
      },
      {
        "code": "HM",
        "label": "Heard (Isla) e Islas McDonald",
        "sourceCell": "D112"
      },
      {
        "code": "FK",
        "label": "Malvinas [Falkland], (las) Islas",
        "sourceCell": "D113"
      },
      {
        "code": "MP",
        "label": "Marianas del Norte, (las) Islas",
        "sourceCell": "D114"
      },
      {
        "code": "MH",
        "label": "Marshall, (las) Islas",
        "sourceCell": "D115"
      },
      {
        "code": "PN",
        "label": "Pitcairn",
        "sourceCell": "D116"
      },
      {
        "code": "SB",
        "label": "Salomón, Islas",
        "sourceCell": "D117"
      },
      {
        "code": "TC",
        "label": "Turcas y Caicos, (las) Islas",
        "sourceCell": "D118"
      },
      {
        "code": "UM",
        "label": "Islas Ultramarinas Menores de los Estados Unidos (las)",
        "sourceCell": "D119"
      },
      {
        "code": "VG",
        "label": "Vírgenes británicas, Islas",
        "sourceCell": "D120"
      },
      {
        "code": "VI",
        "label": "Vírgenes de los Estados Unidos, Islas",
        "sourceCell": "D121"
      },
      {
        "code": "IL",
        "label": "Israel",
        "sourceCell": "D122"
      },
      {
        "code": "IT",
        "label": "Italia",
        "sourceCell": "D123"
      },
      {
        "code": "JM",
        "label": "Jamaica",
        "sourceCell": "D124"
      },
      {
        "code": "JP",
        "label": "Japón",
        "sourceCell": "D125"
      },
      {
        "code": "JE",
        "label": "Jersey",
        "sourceCell": "D126"
      },
      {
        "code": "JO",
        "label": "Jordania",
        "sourceCell": "D127"
      },
      {
        "code": "KZ",
        "label": "Kazajstán",
        "sourceCell": "D128"
      },
      {
        "code": "KE",
        "label": "Kenya",
        "sourceCell": "D129"
      },
      {
        "code": "KG",
        "label": "Kirguistán",
        "sourceCell": "D130"
      },
      {
        "code": "KI",
        "label": "Kiribati",
        "sourceCell": "D131"
      },
      {
        "code": "KW",
        "label": "Kuwait",
        "sourceCell": "D132"
      },
      {
        "code": "LA",
        "label": "Lao, (la) República Democrática Popular",
        "sourceCell": "D133"
      },
      {
        "code": "LS",
        "label": "Lesotho",
        "sourceCell": "D134"
      },
      {
        "code": "LV",
        "label": "Letonia",
        "sourceCell": "D135"
      },
      {
        "code": "LB",
        "label": "Líbano",
        "sourceCell": "D136"
      },
      {
        "code": "LR",
        "label": "Liberia",
        "sourceCell": "D137"
      },
      {
        "code": "LY",
        "label": "Libia",
        "sourceCell": "D138"
      },
      {
        "code": "LI",
        "label": "Liechtenstein",
        "sourceCell": "D139"
      },
      {
        "code": "LT",
        "label": "Lituania",
        "sourceCell": "D140"
      },
      {
        "code": "LU",
        "label": "Luxemburgo",
        "sourceCell": "D141"
      },
      {
        "code": "MO",
        "label": "Macao",
        "sourceCell": "D142"
      },
      {
        "code": "MK",
        "label": "Macedonia (la ex República Yugoslava de)",
        "sourceCell": "D143"
      },
      {
        "code": "MG",
        "label": "Madagascar",
        "sourceCell": "D144"
      },
      {
        "code": "MY",
        "label": "Malasia",
        "sourceCell": "D145"
      },
      {
        "code": "MW",
        "label": "Malawi",
        "sourceCell": "D146"
      },
      {
        "code": "MV",
        "label": "Maldivas",
        "sourceCell": "D147"
      },
      {
        "code": "ML",
        "label": "Malí",
        "sourceCell": "D148"
      },
      {
        "code": "MT",
        "label": "Malta",
        "sourceCell": "D149"
      },
      {
        "code": "MA",
        "label": "Marruecos",
        "sourceCell": "D150"
      },
      {
        "code": "MQ",
        "label": "Martinique",
        "sourceCell": "D151"
      },
      {
        "code": "MU",
        "label": "Mauricio",
        "sourceCell": "D152"
      },
      {
        "code": "MR",
        "label": "Mauritania",
        "sourceCell": "D153"
      },
      {
        "code": "YT",
        "label": "Mayotte",
        "sourceCell": "D154"
      },
      {
        "code": "MX",
        "label": "México",
        "sourceCell": "D155"
      },
      {
        "code": "FM",
        "label": "Micronesia (Estados Federados de)",
        "sourceCell": "D156"
      },
      {
        "code": "MD",
        "label": "Moldova (la República de)",
        "sourceCell": "D157"
      },
      {
        "code": "MC",
        "label": "Mónaco",
        "sourceCell": "D158"
      },
      {
        "code": "MN",
        "label": "Mongolia",
        "sourceCell": "D159"
      },
      {
        "code": "ME",
        "label": "Montenegro",
        "sourceCell": "D160"
      },
      {
        "code": "MS",
        "label": "Montserrat",
        "sourceCell": "D161"
      },
      {
        "code": "MZ",
        "label": "Mozambique",
        "sourceCell": "D162"
      },
      {
        "code": "MM",
        "label": "Myanmar",
        "sourceCell": "D163"
      },
      {
        "code": "NA",
        "label": "Namibia",
        "sourceCell": "D164"
      },
      {
        "code": "NR",
        "label": "Nauru",
        "sourceCell": "D165"
      },
      {
        "code": "NP",
        "label": "Nepal",
        "sourceCell": "D166"
      },
      {
        "code": "NI",
        "label": "Nicaragua",
        "sourceCell": "D167"
      },
      {
        "code": "NE",
        "label": "Níger (el)",
        "sourceCell": "D168"
      },
      {
        "code": "NG",
        "label": "Nigeria",
        "sourceCell": "D169"
      },
      {
        "code": "UN",
        "label": "Niue",
        "sourceCell": "D170"
      },
      {
        "code": "NF",
        "label": "Norfolk, Isla",
        "sourceCell": "D171"
      },
      {
        "code": "NO",
        "label": "Noruega",
        "sourceCell": "D172"
      },
      {
        "code": "NC",
        "label": "Nueva Caledonia",
        "sourceCell": "D173"
      },
      {
        "code": "NZ",
        "label": "Nueva Zelandia",
        "sourceCell": "D174"
      },
      {
        "code": "OM",
        "label": "Omán",
        "sourceCell": "D175"
      },
      {
        "code": "NL",
        "label": "Países Bajos (los)",
        "sourceCell": "D176"
      },
      {
        "code": "PK",
        "label": "Pakistán",
        "sourceCell": "D177"
      },
      {
        "code": "PW",
        "label": "Palau",
        "sourceCell": "D178"
      },
      {
        "code": "PS",
        "label": "Palestina, Estado de",
        "sourceCell": "D179"
      },
      {
        "code": "PA",
        "label": "Panamá",
        "sourceCell": "D180"
      },
      {
        "code": "PG",
        "label": "Papua Nueva Guinea",
        "sourceCell": "D181"
      },
      {
        "code": "PY",
        "label": "Paraguay",
        "sourceCell": "D182"
      },
      {
        "code": "PE",
        "label": "Perú",
        "sourceCell": "D183"
      },
      {
        "code": "PF",
        "label": "Polinesia Francesa",
        "sourceCell": "D184"
      },
      {
        "code": "PL",
        "label": "Polonia",
        "sourceCell": "D185"
      },
      {
        "code": "PT",
        "label": "Portugal",
        "sourceCell": "D186"
      },
      {
        "code": "PR",
        "label": "Puerto Rico",
        "sourceCell": "D187"
      },
      {
        "code": "GB",
        "label": "Reino Unido de Gran Bretaña e Irlanda del Norte (el)",
        "sourceCell": "D188"
      },
      {
        "code": "EH",
        "label": "Sahara Occidental",
        "sourceCell": "D189"
      },
      {
        "code": "CF",
        "label": "República Centroafricana (la)",
        "sourceCell": "D191"
      },
      {
        "code": "CZ",
        "label": "Chequia",
        "sourceCell": "D192"
      },
      {
        "code": "CG",
        "label": "Congo (el)",
        "sourceCell": "D193"
      },
      {
        "code": "CD",
        "label": "Congo (la República Democrática del)",
        "sourceCell": "D194"
      },
      {
        "code": "DO",
        "label": "Dominicana, (la) República",
        "sourceCell": "D195"
      },
      {
        "code": "RE",
        "label": "Reunión",
        "sourceCell": "D196"
      },
      {
        "code": "RW",
        "label": "Rwanda",
        "sourceCell": "D197"
      },
      {
        "code": "RO",
        "label": "Rumania",
        "sourceCell": "D198"
      },
      {
        "code": "RU",
        "label": "Rusia, (la) Federación de",
        "sourceCell": "D199"
      },
      {
        "code": "WS",
        "label": "Samoa",
        "sourceCell": "D200"
      },
      {
        "code": "AS",
        "label": "Samoa Americana",
        "sourceCell": "D201"
      },
      {
        "code": "BL",
        "label": "Saint Barthélemy",
        "sourceCell": "D202"
      },
      {
        "code": "KN",
        "label": "Saint Kitts y Nevis",
        "sourceCell": "D203"
      },
      {
        "code": "SM",
        "label": "San Marino",
        "sourceCell": "D204"
      },
      {
        "code": "MF",
        "label": "Saint Martin (parte francesa)",
        "sourceCell": "D205"
      },
      {
        "code": "PM",
        "label": "San Pedro y Miquelón",
        "sourceCell": "D206"
      },
      {
        "code": "VC",
        "label": "San Vicente y las Granadinas",
        "sourceCell": "D207"
      },
      {
        "code": "SH",
        "label": "Santa Helena, Ascensión y Tristán de Acuña",
        "sourceCell": "D208"
      },
      {
        "code": "LC",
        "label": "Santa Lucía",
        "sourceCell": "D209"
      },
      {
        "code": "ST",
        "label": "Santo Tomé y Príncipe",
        "sourceCell": "D210"
      },
      {
        "code": "SN",
        "label": "Senegal",
        "sourceCell": "D211"
      },
      {
        "code": "RS",
        "label": "Serbia",
        "sourceCell": "D212"
      },
      {
        "code": "SC",
        "label": "Seychelles",
        "sourceCell": "D213"
      },
      {
        "code": "SL",
        "label": "Sierra leona",
        "sourceCell": "D214"
      },
      {
        "code": "SG",
        "label": "Singapur",
        "sourceCell": "D215"
      },
      {
        "code": "SX",
        "label": "Sint Maarten (parte neerlandesa)",
        "sourceCell": "D216"
      },
      {
        "code": "SY",
        "label": "República Árabe Siria",
        "sourceCell": "D218"
      },
      {
        "code": "SO",
        "label": "Somalia",
        "sourceCell": "D219"
      },
      {
        "code": "LK",
        "label": "Sri Lanka",
        "sourceCell": "D220"
      },
      {
        "code": "SZ",
        "label": "Swazilandia",
        "sourceCell": "D221"
      },
      {
        "code": "ZA",
        "label": "Sudáfrica",
        "sourceCell": "D222"
      },
      {
        "code": "SD",
        "label": "Sudán (el)",
        "sourceCell": "D223"
      },
      {
        "code": "SS",
        "label": "Sudán del Sur",
        "sourceCell": "D224"
      },
      {
        "code": "SE",
        "label": "Suecia",
        "sourceCell": "D225"
      },
      {
        "code": "CH",
        "label": "Suiza",
        "sourceCell": "D226"
      },
      {
        "code": "SR",
        "label": "Suriname",
        "sourceCell": "D227"
      },
      {
        "code": "SJ",
        "label": "Svalbard y Jan Mayen",
        "sourceCell": "D228"
      },
      {
        "code": "TH",
        "label": "Tailandia",
        "sourceCell": "D229"
      },
      {
        "code": "TW",
        "label": "Taiwán (Provincia de China)",
        "sourceCell": "D230"
      },
      {
        "code": "TZ",
        "label": "Tanzania, República Unida de",
        "sourceCell": "D232"
      },
      {
        "code": "TJ",
        "label": "Tayikistán",
        "sourceCell": "D233"
      },
      {
        "code": "IO",
        "label": "Territorio Británico del Océano Índico (el)",
        "sourceCell": "D234"
      },
      {
        "code": "TF",
        "label": "Tierras Australes Francesas (las)",
        "sourceCell": "D235"
      },
      {
        "code": "TL",
        "label": "Timor-Leste",
        "sourceCell": "D237"
      },
      {
        "code": "TG",
        "label": "Togo",
        "sourceCell": "D238"
      },
      {
        "code": "TK",
        "label": "Tokelau",
        "sourceCell": "D239"
      },
      {
        "code": "TO",
        "label": "Tonga",
        "sourceCell": "D240"
      },
      {
        "code": "TT",
        "label": "Trinidad y Tobago",
        "sourceCell": "D241"
      },
      {
        "code": "TN",
        "label": "Túnez",
        "sourceCell": "D242"
      },
      {
        "code": "TM",
        "label": "Turkmenistán",
        "sourceCell": "D243"
      },
      {
        "code": "TR",
        "label": "Turquía",
        "sourceCell": "D244"
      },
      {
        "code": "TV",
        "label": "Tuvalu",
        "sourceCell": "D245"
      },
      {
        "code": "UA",
        "label": "Ucrania",
        "sourceCell": "D246"
      },
      {
        "code": "UG",
        "label": "Uganda",
        "sourceCell": "D247"
      },
      {
        "code": "UY",
        "label": "Uruguay",
        "sourceCell": "D248"
      },
      {
        "code": "UZ",
        "label": "Uzbekistán",
        "sourceCell": "D249"
      },
      {
        "code": "VU",
        "label": "Vanuatu",
        "sourceCell": "D250"
      },
      {
        "code": "VA",
        "label": "Santa Sede (la)",
        "sourceCell": "D251"
      },
      {
        "code": "VE",
        "label": "Venezuela (República Bolivariana de)",
        "sourceCell": "D252"
      },
      {
        "code": "VN",
        "label": "Viet Nam",
        "sourceCell": "D253"
      },
      {
        "code": "WF",
        "label": "Wallis y Futuna",
        "sourceCell": "D254"
      },
      {
        "code": "YE",
        "label": "Yemen",
        "sourceCell": "D255"
      },
      {
        "code": "DJ",
        "label": "Djibouti",
        "sourceCell": "D256"
      },
      {
        "code": "ZM",
        "label": "Zambia",
        "sourceCell": "D257"
      },
      {
        "code": "ZW",
        "label": "Zimbabwe",
        "sourceCell": "D258"
      }
    ]
  },
  "department": {
    "sourceWorkbookPath": "Anexo técnico/Tablas referenciadas/13.4.2 Departamentos ISO 3166-2CO CountrySubentity, CountrySubentityCode.xlsx",
    "sourceWorkbookSha256": "87b665bf5c727e6d5ef461ef98a6ced36702d861184c5421f3401ef63159eabf",
    "worksheet": "Hoja1",
    "catalogVersion": null,
    "validFrom": null,
    "controlChangeEvidence": "El control de cambios inspeccionado no establece versión individual ni vigencia efectiva para esta tabla. Se conservó el dato explícitamente rotulado Código ISO, sin inferir uso de los códigos numéricos.",
    "controlChangeRow": 20,
    "controlChangeLabel": "13.4.2 Departamentos ISO 3166-2CO CountrySubentity, CountrySubentityCode",
    "entries": [
      {
        "code": "AMA",
        "label": "Amazonas",
        "sourceCell": "D3",
        "note": "Fila de origen también asocia código departamental 91; no se usa como CountrySubentityCode."
      },
      {
        "code": "HUI",
        "label": "Huila",
        "sourceCell": "G3",
        "note": "Fila de origen también asocia código departamental 41; no se usa como CountrySubentityCode."
      },
      {
        "code": "ANT",
        "label": "Antioquia",
        "sourceCell": "D4",
        "note": "Fila de origen también asocia código departamental 5; no se usa como CountrySubentityCode."
      },
      {
        "code": "LAG",
        "label": "La Guajira",
        "sourceCell": "G4",
        "note": "Fila de origen también asocia código departamental 44; no se usa como CountrySubentityCode."
      },
      {
        "code": "ARA",
        "label": "Arauca",
        "sourceCell": "D5",
        "note": "Fila de origen también asocia código departamental 81; no se usa como CountrySubentityCode."
      },
      {
        "code": "MAG",
        "label": "Magdalena",
        "sourceCell": "G5",
        "note": "Fila de origen también asocia código departamental 47; no se usa como CountrySubentityCode."
      },
      {
        "code": "ATL",
        "label": "Atlántico",
        "sourceCell": "D6",
        "note": "Fila de origen también asocia código departamental 8; no se usa como CountrySubentityCode."
      },
      {
        "code": "MET",
        "label": "Meta",
        "sourceCell": "G6",
        "note": "Fila de origen también asocia código departamental 50; no se usa como CountrySubentityCode."
      },
      {
        "code": "DC",
        "label": "Bogotá",
        "sourceCell": "D7",
        "note": "Fila de origen también asocia código departamental 11; no se usa como CountrySubentityCode."
      },
      {
        "code": "NAR",
        "label": "Nariño",
        "sourceCell": "G7",
        "note": "Fila de origen también asocia código departamental 52; no se usa como CountrySubentityCode."
      },
      {
        "code": "BOL",
        "label": "Bolívar",
        "sourceCell": "D8",
        "note": "Fila de origen también asocia código departamental 13; no se usa como CountrySubentityCode."
      },
      {
        "code": "NSA",
        "label": "Norte de Santander",
        "sourceCell": "G8",
        "note": "Fila de origen también asocia código departamental 54; no se usa como CountrySubentityCode."
      },
      {
        "code": "BOY",
        "label": "Boyacá",
        "sourceCell": "D9",
        "note": "Fila de origen también asocia código departamental 15; no se usa como CountrySubentityCode."
      },
      {
        "code": "PUT",
        "label": "Putumayo",
        "sourceCell": "G9",
        "note": "Fila de origen también asocia código departamental 86; no se usa como CountrySubentityCode."
      },
      {
        "code": "CAL",
        "label": "Caldas",
        "sourceCell": "D10",
        "note": "Fila de origen también asocia código departamental 17; no se usa como CountrySubentityCode."
      },
      {
        "code": "QUI",
        "label": "Quindío",
        "sourceCell": "G10",
        "note": "Fila de origen también asocia código departamental 63; no se usa como CountrySubentityCode."
      },
      {
        "code": "CAQ",
        "label": "Caquetá",
        "sourceCell": "D11",
        "note": "Fila de origen también asocia código departamental 18; no se usa como CountrySubentityCode."
      },
      {
        "code": "RIS",
        "label": "Risaralda",
        "sourceCell": "G11",
        "note": "Fila de origen también asocia código departamental 66; no se usa como CountrySubentityCode."
      },
      {
        "code": "CAS",
        "label": "Casanare",
        "sourceCell": "D12",
        "note": "Fila de origen también asocia código departamental 85; no se usa como CountrySubentityCode."
      },
      {
        "code": "SAP",
        "label": "San Andrés y Providencia",
        "sourceCell": "G12",
        "note": "Fila de origen también asocia código departamental 88; no se usa como CountrySubentityCode."
      },
      {
        "code": "CAU",
        "label": "Cauca",
        "sourceCell": "D13",
        "note": "Fila de origen también asocia código departamental 19; no se usa como CountrySubentityCode."
      },
      {
        "code": "SAN",
        "label": "Santander",
        "sourceCell": "G13",
        "note": "Fila de origen también asocia código departamental 68; no se usa como CountrySubentityCode."
      },
      {
        "code": "CES",
        "label": "Cesar",
        "sourceCell": "D14",
        "note": "Fila de origen también asocia código departamental 20; no se usa como CountrySubentityCode."
      },
      {
        "code": "SUC",
        "label": "Sucre",
        "sourceCell": "G14",
        "note": "Fila de origen también asocia código departamental 70; no se usa como CountrySubentityCode."
      },
      {
        "code": "CHO",
        "label": "Chocó",
        "sourceCell": "D15",
        "note": "Fila de origen también asocia código departamental 27; no se usa como CountrySubentityCode."
      },
      {
        "code": "TOL",
        "label": "Tolima",
        "sourceCell": "G15",
        "note": "Fila de origen también asocia código departamental 73; no se usa como CountrySubentityCode."
      },
      {
        "code": "COR",
        "label": "Córdoba",
        "sourceCell": "D16",
        "note": "Fila de origen también asocia código departamental 23; no se usa como CountrySubentityCode."
      },
      {
        "code": "VAC",
        "label": "Valle del Cauca",
        "sourceCell": "G16",
        "note": "Fila de origen también asocia código departamental 76; no se usa como CountrySubentityCode."
      },
      {
        "code": "CUN",
        "label": "Cundinamarca",
        "sourceCell": "D17",
        "note": "Fila de origen también asocia código departamental 25; no se usa como CountrySubentityCode."
      },
      {
        "code": "VAU",
        "label": "Vaupés",
        "sourceCell": "G17",
        "note": "Fila de origen también asocia código departamental 97; no se usa como CountrySubentityCode."
      },
      {
        "code": "GUA",
        "label": "Guainía",
        "sourceCell": "D18",
        "note": "Fila de origen también asocia código departamental 94; no se usa como CountrySubentityCode."
      },
      {
        "code": "VID",
        "label": "Vichada",
        "sourceCell": "G18",
        "note": "Fila de origen también asocia código departamental 99; no se usa como CountrySubentityCode."
      },
      {
        "code": "GUV",
        "label": "Guaviare",
        "sourceCell": "D19",
        "note": "Fila de origen también asocia código departamental 95; no se usa como CountrySubentityCode."
      }
    ]
  },
  "municipality": {
    "sourceWorkbookPath": "Anexo técnico/Tablas referenciadas/13.4.3 Municipios-CityName.xlsx",
    "sourceWorkbookSha256": "8ec83735c37dd89f45b1797f3e75c721683bac85038aa08569c5b61f98314e3b",
    "worksheet": "Municipios",
    "catalogVersion": null,
    "validFrom": null,
    "controlChangeEvidence": "La tabla se identifica como DANE en el Anexo consultado, pero el control de cambios no demuestra una versión individual o vigencia efectiva. Se retuvieron códigos, nombres y pares departamentales de las celdas fuente.",
    "controlChangeRow": 21,
    "controlChangeLabel": "13.4.3 Municipios-CityName",
    "entries": [
      {
        "code": "05001",
        "label": "MEDELLÍN",
        "sourceCell": "D4",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "25839",
        "label": "UBALÁ",
        "sourceCell": "H4",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "05002",
        "label": "ABEJORRAL",
        "sourceCell": "D5",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "25841",
        "label": "UBAQUE",
        "sourceCell": "H5",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "05004",
        "label": "ABRIAQUÍ",
        "sourceCell": "D6",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "25843",
        "label": "VILLA DE SAN DIEGO DE UBATÉ",
        "sourceCell": "H6",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "05021",
        "label": "ALEJANDRÍA",
        "sourceCell": "D7",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "25845",
        "label": "UNE",
        "sourceCell": "H7",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "05030",
        "label": "AMAGÁ",
        "sourceCell": "D8",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "25851",
        "label": "ÚTICA",
        "sourceCell": "H8",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "05031",
        "label": "AMALFI",
        "sourceCell": "D9",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "25862",
        "label": "VERGARA",
        "sourceCell": "H9",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "05034",
        "label": "ANDES",
        "sourceCell": "D10",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "25867",
        "label": "VIANÍ",
        "sourceCell": "H10",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "05036",
        "label": "ANGELÓPOLIS",
        "sourceCell": "D11",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "25871",
        "label": "VILLAGÓMEZ",
        "sourceCell": "H11",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "05038",
        "label": "ANGOSTURA",
        "sourceCell": "D12",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "25873",
        "label": "VILLAPINZÓN",
        "sourceCell": "H12",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "05040",
        "label": "ANORÍ",
        "sourceCell": "D13",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "25875",
        "label": "VILLETA",
        "sourceCell": "H13",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "05042",
        "label": "SANTA FÉ DE ANTIOQUIA",
        "sourceCell": "D14",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "25878",
        "label": "VIOTÁ",
        "sourceCell": "H14",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "05044",
        "label": "ANZÁ",
        "sourceCell": "D15",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "25885",
        "label": "YACOPÍ",
        "sourceCell": "H15",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "05045",
        "label": "APARTADÓ",
        "sourceCell": "D16",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "25898",
        "label": "ZIPACÓN",
        "sourceCell": "H16",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "05051",
        "label": "ARBOLETES",
        "sourceCell": "D17",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "25899",
        "label": "ZIPAQUIRÁ",
        "sourceCell": "H17",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "05055",
        "label": "ARGELIA",
        "sourceCell": "D18",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27001",
        "label": "QUIBDÓ",
        "sourceCell": "H18",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05059",
        "label": "ARMENIA",
        "sourceCell": "D19",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27006",
        "label": "ACANDÍ",
        "sourceCell": "H19",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05079",
        "label": "BARBOSA",
        "sourceCell": "D20",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27025",
        "label": "ALTO BAUDÓ (PIE DE PATÓ)",
        "sourceCell": "H20",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05086",
        "label": "BELMIRA",
        "sourceCell": "D21",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27050",
        "label": "ATRATO (YUTO)",
        "sourceCell": "H21",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05088",
        "label": "BELLO",
        "sourceCell": "D22",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27073",
        "label": "BAGADÓ",
        "sourceCell": "H22",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05091",
        "label": "BETANIA",
        "sourceCell": "D23",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27075",
        "label": "BAHÍA SOLANO (MUTIS)",
        "sourceCell": "H23",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05093",
        "label": "BETULIA",
        "sourceCell": "D24",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27077",
        "label": "BAJO BAUDÓ (PIZARRO)",
        "sourceCell": "H24",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05101",
        "label": "CIUDAD BOLÍVAR",
        "sourceCell": "D25",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27099",
        "label": "BOJAYÁ (BELLA VISTA)",
        "sourceCell": "H25",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05107",
        "label": "BRICEÑO",
        "sourceCell": "D26",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27135",
        "label": "EL CANTÓN DEL SAN PABLO",
        "sourceCell": "H26",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05113",
        "label": "BURITICÁ",
        "sourceCell": "D27",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27150",
        "label": "CARMEN DEL DARIÉN",
        "sourceCell": "H27",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05120",
        "label": "CÁCERES",
        "sourceCell": "D28",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27160",
        "label": "CÉRTEGUI",
        "sourceCell": "H28",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05125",
        "label": "CAICEDO",
        "sourceCell": "D29",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27205",
        "label": "CONDOTO",
        "sourceCell": "H29",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05129",
        "label": "CALDAS",
        "sourceCell": "D30",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27245",
        "label": "EL CARMEN DE ATRATO",
        "sourceCell": "H30",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05134",
        "label": "CAMPAMENTO",
        "sourceCell": "D31",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27250",
        "label": "EL LITORAL DEL SAN JUAN",
        "sourceCell": "H31",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05138",
        "label": "CAÑASGORDAS",
        "sourceCell": "D32",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27361",
        "label": "ISTMINA",
        "sourceCell": "H32",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05142",
        "label": "CARACOLÍ",
        "sourceCell": "D33",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27372",
        "label": "JURADÓ",
        "sourceCell": "H33",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05145",
        "label": "CARAMANTA",
        "sourceCell": "D34",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27413",
        "label": "LLORÓ",
        "sourceCell": "H34",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05147",
        "label": "CAREPA",
        "sourceCell": "D35",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27425",
        "label": "MEDIO ATRATO (BETÉ)",
        "sourceCell": "H35",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05148",
        "label": "EL CARMEN DE VIBORAL",
        "sourceCell": "D36",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27430",
        "label": "MEDIO BAUDÓ",
        "sourceCell": "H36",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05150",
        "label": "CAROLINA",
        "sourceCell": "D37",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27450",
        "label": "MEDIO SAN JUAN (ANDAGOYA)",
        "sourceCell": "H37",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05154",
        "label": "CAUCASIA",
        "sourceCell": "D38",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27491",
        "label": "NÓVITA",
        "sourceCell": "H38",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05172",
        "label": "CHIGORODÓ",
        "sourceCell": "D39",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27495",
        "label": "NUQUÍ",
        "sourceCell": "H39",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05190",
        "label": "CISNEROS",
        "sourceCell": "D40",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27580",
        "label": "RÍO IRÓ (SANTA RITA)",
        "sourceCell": "H40",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05197",
        "label": "COCORNÁ",
        "sourceCell": "D41",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27600",
        "label": "RÍO QUITO (PAIMADÓ)",
        "sourceCell": "H41",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05206",
        "label": "CONCEPCIÓN",
        "sourceCell": "D42",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27615",
        "label": "RIOSUCIO",
        "sourceCell": "H42",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05209",
        "label": "CONCORDIA",
        "sourceCell": "D43",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27660",
        "label": "SAN JOSÉ DEL PALMAR",
        "sourceCell": "H43",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05212",
        "label": "COPACABANA",
        "sourceCell": "D44",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27745",
        "label": "SIPÍ",
        "sourceCell": "H44",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05234",
        "label": "DABEIBA",
        "sourceCell": "D45",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27787",
        "label": "TADÓ",
        "sourceCell": "H45",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05237",
        "label": "DONMATÍAS",
        "sourceCell": "D46",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27800",
        "label": "UNGUÍA",
        "sourceCell": "H46",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05240",
        "label": "EBÉJICO",
        "sourceCell": "D47",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "27810",
        "label": "UNIÓN PANAMERICANA (LAS ÁNIMAS)",
        "sourceCell": "H47",
        "note": "Source row pairs department 27 (Chocó)."
      },
      {
        "code": "05250",
        "label": "EL BAGRE",
        "sourceCell": "D48",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "41001",
        "label": "NEIVA",
        "sourceCell": "H48",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "05264",
        "label": "ENTRERRÍOS",
        "sourceCell": "D49",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "41006",
        "label": "ACEVEDO",
        "sourceCell": "H49",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "05266",
        "label": "ENVIGADO",
        "sourceCell": "D50",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "41013",
        "label": "AGRADO",
        "sourceCell": "H50",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "05282",
        "label": "FREDONIA",
        "sourceCell": "D51",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "41016",
        "label": "AIPE",
        "sourceCell": "H51",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "05284",
        "label": "FRONTINO",
        "sourceCell": "D52",
        "note": "Source row pairs department 05 (Antioquia)."
      },
      {
        "code": "41020",
        "label": "ALGECIRAS",
        "sourceCell": "H52",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5306",
        "label": "GIRALDO",
        "sourceCell": "D53",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41026",
        "label": "ALTAMIRA",
        "sourceCell": "H53",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5308",
        "label": "GIRARDOTA",
        "sourceCell": "D54",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41078",
        "label": "BARAYA",
        "sourceCell": "H54",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5310",
        "label": "GÓMEZ PLATA",
        "sourceCell": "D55",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41132",
        "label": "CAMPOALEGRE",
        "sourceCell": "H55",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5313",
        "label": "GRANADA",
        "sourceCell": "D56",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41206",
        "label": "COLOMBIA",
        "sourceCell": "H56",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5315",
        "label": "GUADALUPE",
        "sourceCell": "D57",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41244",
        "label": "ELÍAS",
        "sourceCell": "H57",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5318",
        "label": "GUARNE",
        "sourceCell": "D58",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41298",
        "label": "GARZÓN",
        "sourceCell": "H58",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5321",
        "label": "GUATAPÉ",
        "sourceCell": "D59",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41306",
        "label": "GIGANTE",
        "sourceCell": "H59",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5347",
        "label": "HELICONIA",
        "sourceCell": "D60",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41319",
        "label": "GUADALUPE",
        "sourceCell": "H60",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5353",
        "label": "HISPANIA",
        "sourceCell": "D61",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41349",
        "label": "HOBO",
        "sourceCell": "H61",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5360",
        "label": "ITAGÜÍ",
        "sourceCell": "D62",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41357",
        "label": "ÍQUIRA",
        "sourceCell": "H62",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5361",
        "label": "ITUANGO",
        "sourceCell": "D63",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41359",
        "label": "ISNOS",
        "sourceCell": "H63",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5364",
        "label": "JARDÍN",
        "sourceCell": "D64",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41378",
        "label": "LA ARGENTINA (LA PLATA VIEJA)",
        "sourceCell": "H64",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5368",
        "label": "JERICÓ",
        "sourceCell": "D65",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41396",
        "label": "LA PLATA",
        "sourceCell": "H65",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5376",
        "label": "LA CEJA",
        "sourceCell": "D66",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41483",
        "label": "NÁTAGA",
        "sourceCell": "H66",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5380",
        "label": "LA ESTRELLA",
        "sourceCell": "D67",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41503",
        "label": "OPORAPA",
        "sourceCell": "H67",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5390",
        "label": "LA PINTADA",
        "sourceCell": "D68",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41518",
        "label": "PAICOL",
        "sourceCell": "H68",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5400",
        "label": "LA UNIÓN",
        "sourceCell": "D69",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41524",
        "label": "PALERMO",
        "sourceCell": "H69",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5411",
        "label": "LIBORINA",
        "sourceCell": "D70",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41530",
        "label": "PALESTINA",
        "sourceCell": "H70",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5425",
        "label": "MACEO",
        "sourceCell": "D71",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41548",
        "label": "PITAL",
        "sourceCell": "H71",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5440",
        "label": "MARINILLA",
        "sourceCell": "D72",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41551",
        "label": "PITALITO",
        "sourceCell": "H72",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5467",
        "label": "MONTEBELLO",
        "sourceCell": "D73",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41615",
        "label": "RIVERA",
        "sourceCell": "H73",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5475",
        "label": "MURINDÓ",
        "sourceCell": "D74",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41660",
        "label": "SALADOBLANCO",
        "sourceCell": "H74",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5480",
        "label": "MUTATÁ",
        "sourceCell": "D75",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41668",
        "label": "SAN AGUSTÍN",
        "sourceCell": "H75",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5483",
        "label": "NARIÑO",
        "sourceCell": "D76",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41676",
        "label": "SANTA MARÍA",
        "sourceCell": "H76",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5490",
        "label": "NECOCLÍ",
        "sourceCell": "D77",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41770",
        "label": "SUAZA",
        "sourceCell": "H77",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5495",
        "label": "NECHÍ",
        "sourceCell": "D78",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41791",
        "label": "TARQUI",
        "sourceCell": "H78",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5501",
        "label": "OLAYA",
        "sourceCell": "D79",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41797",
        "label": "TESALIA (CARNICERÍAS)",
        "sourceCell": "H79",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5541",
        "label": "PEÑOL",
        "sourceCell": "D80",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41799",
        "label": "TELLO",
        "sourceCell": "H80",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5543",
        "label": "PEQUE",
        "sourceCell": "D81",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41801",
        "label": "TERUEL",
        "sourceCell": "H81",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5576",
        "label": "PUEBLORRICO",
        "sourceCell": "D82",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41807",
        "label": "TIMANÁ",
        "sourceCell": "H82",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5579",
        "label": "PUERTO BERRÍO",
        "sourceCell": "D83",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41872",
        "label": "VILLAVIEJA",
        "sourceCell": "H83",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5585",
        "label": "PUERTO NARE",
        "sourceCell": "D84",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "41885",
        "label": "YAGUARÁ",
        "sourceCell": "H84",
        "note": "Source row pairs department 41 (Huila)."
      },
      {
        "code": "5591",
        "label": "PUERTO TRIUNFO",
        "sourceCell": "D85",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "44001",
        "label": "RIOHACHA",
        "sourceCell": "H85",
        "note": "Source row pairs department 44 (La Guajira)."
      },
      {
        "code": "5604",
        "label": "REMEDIOS",
        "sourceCell": "D86",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "44035",
        "label": "ALBANIA",
        "sourceCell": "H86",
        "note": "Source row pairs department 44 (La Guajira)."
      },
      {
        "code": "5607",
        "label": "RETIRO",
        "sourceCell": "D87",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "44078",
        "label": "BARRANCAS",
        "sourceCell": "H87",
        "note": "Source row pairs department 44 (La Guajira)."
      },
      {
        "code": "5615",
        "label": "RIONEGRO",
        "sourceCell": "D88",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "44090",
        "label": "DIBULLA",
        "sourceCell": "H88",
        "note": "Source row pairs department 44 (La Guajira)."
      },
      {
        "code": "5628",
        "label": "SABANALARGA",
        "sourceCell": "D89",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "44098",
        "label": "DISTRACCIÓN",
        "sourceCell": "H89",
        "note": "Source row pairs department 44 (La Guajira)."
      },
      {
        "code": "5631",
        "label": "SABANETA",
        "sourceCell": "D90",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "44110",
        "label": "EL MOLINO",
        "sourceCell": "H90",
        "note": "Source row pairs department 44 (La Guajira)."
      },
      {
        "code": "5642",
        "label": "SALGAR",
        "sourceCell": "D91",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "44279",
        "label": "FONSECA",
        "sourceCell": "H91",
        "note": "Source row pairs department 44 (La Guajira)."
      },
      {
        "code": "5647",
        "label": "SAN ANDRÉS DE CUERQUÍA",
        "sourceCell": "D92",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "44378",
        "label": "HATONUEVO",
        "sourceCell": "H92",
        "note": "Source row pairs department 44 (La Guajira)."
      },
      {
        "code": "5649",
        "label": "SAN CARLOS",
        "sourceCell": "D93",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "44420",
        "label": "LA JAGUA DEL PILAR",
        "sourceCell": "H93",
        "note": "Source row pairs department 44 (La Guajira)."
      },
      {
        "code": "5652",
        "label": "SAN FRANCISCO",
        "sourceCell": "D94",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "44430",
        "label": "MAICAO",
        "sourceCell": "H94",
        "note": "Source row pairs department 44 (La Guajira)."
      },
      {
        "code": "5656",
        "label": "SAN JERÓNIMO",
        "sourceCell": "D95",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "44560",
        "label": "MANAURE",
        "sourceCell": "H95",
        "note": "Source row pairs department 44 (La Guajira)."
      },
      {
        "code": "5658",
        "label": "SAN JOSÉ DE LA MONTAÑA",
        "sourceCell": "D96",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "44650",
        "label": "SAN JUAN DEL CESAR",
        "sourceCell": "H96",
        "note": "Source row pairs department 44 (La Guajira)."
      },
      {
        "code": "5659",
        "label": "SAN JUAN DE URABÁ",
        "sourceCell": "D97",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "44847",
        "label": "URIBIA",
        "sourceCell": "H97",
        "note": "Source row pairs department 44 (La Guajira)."
      },
      {
        "code": "5660",
        "label": "SAN LUIS",
        "sourceCell": "D98",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "44855",
        "label": "URUMITA",
        "sourceCell": "H98",
        "note": "Source row pairs department 44 (La Guajira)."
      },
      {
        "code": "5664",
        "label": "SAN PEDRO DE LOS MILAGROS",
        "sourceCell": "D99",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "44874",
        "label": "VILLANUEVA",
        "sourceCell": "H99",
        "note": "Source row pairs department 44 (La Guajira)."
      },
      {
        "code": "5665",
        "label": "SAN PEDRO DE URABÁ",
        "sourceCell": "D100",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47001",
        "label": "SANTA MARTA",
        "sourceCell": "H100",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5667",
        "label": "SAN RAFAEL",
        "sourceCell": "D101",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47030",
        "label": "ALGARROBO",
        "sourceCell": "H101",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5670",
        "label": "SAN ROQUE",
        "sourceCell": "D102",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47053",
        "label": "ARACATACA",
        "sourceCell": "H102",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5674",
        "label": "SAN VICENTE FERRER",
        "sourceCell": "D103",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47058",
        "label": "ARIGUANÍ",
        "sourceCell": "H103",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5679",
        "label": "SANTA BÁRBARA",
        "sourceCell": "D104",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47161",
        "label": "CERRO DE SAN ANTONIO",
        "sourceCell": "H104",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5686",
        "label": "SANTA ROSA DE OSOS",
        "sourceCell": "D105",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47170",
        "label": "CHIBOLO",
        "sourceCell": "H105",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5690",
        "label": "SANTO DOMINGO",
        "sourceCell": "D106",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47189",
        "label": "CIÉNAGA",
        "sourceCell": "H106",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5697",
        "label": "EL SANTUARIO",
        "sourceCell": "D107",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47205",
        "label": "CONCORDIA",
        "sourceCell": "H107",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5736",
        "label": "SEGOVIA",
        "sourceCell": "D108",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47245",
        "label": "EL BANCO",
        "sourceCell": "H108",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5756",
        "label": "SONSÓN",
        "sourceCell": "D109",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47258",
        "label": "EL PIÑÓN",
        "sourceCell": "H109",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5761",
        "label": "SOPETRÁN",
        "sourceCell": "D110",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47268",
        "label": "EL RETÉN",
        "sourceCell": "H110",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5789",
        "label": "TÁMESIS",
        "sourceCell": "D111",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47288",
        "label": "FUNDACIÓN",
        "sourceCell": "H111",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5790",
        "label": "TARAZÁ",
        "sourceCell": "D112",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47318",
        "label": "GUAMAL",
        "sourceCell": "H112",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5792",
        "label": "TARSO",
        "sourceCell": "D113",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47460",
        "label": "NUEVA GRANADA",
        "sourceCell": "H113",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5809",
        "label": "TITIRIBÍ",
        "sourceCell": "D114",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47541",
        "label": "PEDRAZA",
        "sourceCell": "H114",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5819",
        "label": "TOLEDO",
        "sourceCell": "D115",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47545",
        "label": "PIJIÑO DEL CARMEN",
        "sourceCell": "H115",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5837",
        "label": "TURBO",
        "sourceCell": "D116",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47551",
        "label": "PIVIJAY",
        "sourceCell": "H116",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5842",
        "label": "URAMITA",
        "sourceCell": "D117",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47555",
        "label": "PLATO",
        "sourceCell": "H117",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5847",
        "label": "URRAO",
        "sourceCell": "D118",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47570",
        "label": "PUEBLOVIEJO",
        "sourceCell": "H118",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5854",
        "label": "VALDIVIA",
        "sourceCell": "D119",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47605",
        "label": "REMOLINO",
        "sourceCell": "H119",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5856",
        "label": "VALPARAÍSO",
        "sourceCell": "D120",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47660",
        "label": "SABANAS DE SAN ÁNGEL",
        "sourceCell": "H120",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5858",
        "label": "VEGACHÍ",
        "sourceCell": "D121",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47675",
        "label": "SALAMINA",
        "sourceCell": "H121",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5861",
        "label": "VENECIA",
        "sourceCell": "D122",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47692",
        "label": "SAN SEBASTIÁN DE BUENAVISTA",
        "sourceCell": "H122",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5861",
        "label": "VENECIA",
        "sourceCell": "D123",
        "note": "Source row pairs department 5 (Antioquía). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47703",
        "label": "SAN ZENÓN",
        "sourceCell": "H123",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5873",
        "label": "VIGÍA DEL FUERTE",
        "sourceCell": "D124",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47707",
        "label": "SANTA ANA",
        "sourceCell": "H124",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5885",
        "label": "YALÍ",
        "sourceCell": "D125",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47720",
        "label": "SANTA BÁRBARA DE PINTO",
        "sourceCell": "H125",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5887",
        "label": "YARUMAL",
        "sourceCell": "D126",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47745",
        "label": "SITIONUEVO",
        "sourceCell": "H126",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5890",
        "label": "YOLOMBÓ",
        "sourceCell": "D127",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47798",
        "label": "TENERIFE",
        "sourceCell": "H127",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5893",
        "label": "YONDÓ",
        "sourceCell": "D128",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47960",
        "label": "ZAPAYÁN",
        "sourceCell": "H128",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "5895",
        "label": "ZARAGOZA",
        "sourceCell": "D129",
        "note": "Source row pairs department 5 (Antioquia). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "47980",
        "label": "ZONA BANANERA",
        "sourceCell": "H129",
        "note": "Source row pairs department 47 (Magdalena)."
      },
      {
        "code": "8001",
        "label": "BARRANQUILLA",
        "sourceCell": "D130",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50001",
        "label": "VILLAVICENCIO",
        "sourceCell": "H130",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8078",
        "label": "BARANOA",
        "sourceCell": "D131",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50006",
        "label": "ACACÍAS",
        "sourceCell": "H131",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8137",
        "label": "CAMPO DE LA CRUZ",
        "sourceCell": "D132",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50110",
        "label": "BARRANCA DE UPÍA",
        "sourceCell": "H132",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8141",
        "label": "CANDELARIA",
        "sourceCell": "D133",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50124",
        "label": "CABUYARO",
        "sourceCell": "H133",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8296",
        "label": "GALAPA",
        "sourceCell": "D134",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50150",
        "label": "CASTILLA LA NUEVA",
        "sourceCell": "H134",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8372",
        "label": "JUAN DE ACOSTA",
        "sourceCell": "D135",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50223",
        "label": "CUBARRAL",
        "sourceCell": "H135",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8421",
        "label": "LURUACO",
        "sourceCell": "D136",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50226",
        "label": "CUMARAL",
        "sourceCell": "H136",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8433",
        "label": "MALAMBO",
        "sourceCell": "D137",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50245",
        "label": "EL CALVARIO",
        "sourceCell": "H137",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8436",
        "label": "MANATÍ",
        "sourceCell": "D138",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50251",
        "label": "EL CASTILLO",
        "sourceCell": "H138",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8520",
        "label": "PALMAR DE VARELA",
        "sourceCell": "D139",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50270",
        "label": "EL DORADO",
        "sourceCell": "H139",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8549",
        "label": "PIOJÓ",
        "sourceCell": "D140",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50287",
        "label": "FUENTEDEORO",
        "sourceCell": "H140",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8558",
        "label": "POLONUEVO",
        "sourceCell": "D141",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50313",
        "label": "GRANADA",
        "sourceCell": "H141",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8560",
        "label": "PONEDERA",
        "sourceCell": "D142",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50318",
        "label": "GUAMAL",
        "sourceCell": "H142",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8573",
        "label": "PUERTO COLOMBIA",
        "sourceCell": "D143",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50325",
        "label": "MAPIRIPÁN",
        "sourceCell": "H143",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8606",
        "label": "REPELÓN",
        "sourceCell": "D144",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50330",
        "label": "MESETAS",
        "sourceCell": "H144",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8634",
        "label": "SABANAGRANDE",
        "sourceCell": "D145",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50350",
        "label": "LA MACARENA",
        "sourceCell": "H145",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8638",
        "label": "SABANALARGA",
        "sourceCell": "D146",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50370",
        "label": "URIBE",
        "sourceCell": "H146",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8675",
        "label": "SANTA LUCÍA",
        "sourceCell": "D147",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50400",
        "label": "LEJANÍAS",
        "sourceCell": "H147",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8685",
        "label": "SANTO TOMÁS",
        "sourceCell": "D148",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50450",
        "label": "PUERTO CONCORDIA",
        "sourceCell": "H148",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8758",
        "label": "SOLEDAD",
        "sourceCell": "D149",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50568",
        "label": "PUERTO GAITÁN",
        "sourceCell": "H149",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8770",
        "label": "SUAN",
        "sourceCell": "D150",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50573",
        "label": "PUERTO LÓPEZ",
        "sourceCell": "H150",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8832",
        "label": "TUBARÁ",
        "sourceCell": "D151",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50577",
        "label": "PUERTO LLERAS",
        "sourceCell": "H151",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "8849",
        "label": "USIACURÍ",
        "sourceCell": "D152",
        "note": "Source row pairs department 8 (Atlántico). Municipality code is not five characters in the source value; no padding or normalization was applied."
      },
      {
        "code": "50590",
        "label": "PUERTO RICO",
        "sourceCell": "H152",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "11001",
        "label": "BOGOTÁ, D.C.",
        "sourceCell": "D153",
        "note": "Source row pairs department 11 (Bogotá, D.C.)."
      },
      {
        "code": "50606",
        "label": "RESTREPO",
        "sourceCell": "H153",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "13001",
        "label": "CARTAGENA DE INDIAS",
        "sourceCell": "D154",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "50680",
        "label": "SAN CARLOS DE GUAROA",
        "sourceCell": "H154",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "13006",
        "label": "ACHÍ",
        "sourceCell": "D155",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "50683",
        "label": "SAN JUAN DE ARAMA",
        "sourceCell": "H155",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "13030",
        "label": "ALTOS DEL ROSARIO",
        "sourceCell": "D156",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "50686",
        "label": "SAN JUANITO",
        "sourceCell": "H156",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "13042",
        "label": "ARENAL",
        "sourceCell": "D157",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "50689",
        "label": "SAN MARTÍN DE LOS LLANOS",
        "sourceCell": "H157",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "13052",
        "label": "ARJONA",
        "sourceCell": "D158",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "50711",
        "label": "VISTAHERMOSA",
        "sourceCell": "H158",
        "note": "Source row pairs department 50 (Meta)."
      },
      {
        "code": "13062",
        "label": "ARROYOHONDO",
        "sourceCell": "D159",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52001",
        "label": "PASTO",
        "sourceCell": "H159",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13074",
        "label": "BARRANCO DE LOBA",
        "sourceCell": "D160",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52019",
        "label": "ALBÁN (SAN JOSÉ)",
        "sourceCell": "H160",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13140",
        "label": "CALAMAR",
        "sourceCell": "D161",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52022",
        "label": "ALDANA",
        "sourceCell": "H161",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13160",
        "label": "CANTAGALLO",
        "sourceCell": "D162",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52036",
        "label": "ANCUYÁ",
        "sourceCell": "H162",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13188",
        "label": "CICUCO",
        "sourceCell": "D163",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52051",
        "label": "ARBOLEDA",
        "sourceCell": "H163",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13212",
        "label": "CÓRDOBA",
        "sourceCell": "D164",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52079",
        "label": "BARBACOAS",
        "sourceCell": "H164",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13222",
        "label": "CLEMENCIA",
        "sourceCell": "D165",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52083",
        "label": "BELÉN",
        "sourceCell": "H165",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13244",
        "label": "EL CARMEN DE BOLÍVAR",
        "sourceCell": "D166",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52110",
        "label": "BUESACO",
        "sourceCell": "H166",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13248",
        "label": "EL GUAMO",
        "sourceCell": "D167",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52203",
        "label": "COLÓN (GÉNOVA)",
        "sourceCell": "H167",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13268",
        "label": "EL PEÑÓN",
        "sourceCell": "D168",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52207",
        "label": "CONSACÁ",
        "sourceCell": "H168",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13300",
        "label": "HATILLO DE LOBA",
        "sourceCell": "D169",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52210",
        "label": "CONTADERO",
        "sourceCell": "H169",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13430",
        "label": "MAGANGUÉ",
        "sourceCell": "D170",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52215",
        "label": "CÓRDOBA",
        "sourceCell": "H170",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13433",
        "label": "MAHATES",
        "sourceCell": "D171",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52224",
        "label": "CUASPÚD",
        "sourceCell": "H171",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13440",
        "label": "MARGARITA",
        "sourceCell": "D172",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52227",
        "label": "CUMBAL",
        "sourceCell": "H172",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13442",
        "label": "MARÍA LA BAJA",
        "sourceCell": "D173",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52233",
        "label": "CUMBITARA",
        "sourceCell": "H173",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13458",
        "label": "MONTECRISTO",
        "sourceCell": "D174",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52240",
        "label": "CHACHAGÜÍ",
        "sourceCell": "H174",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13468",
        "label": "MOMPÓS",
        "sourceCell": "D175",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52250",
        "label": "EL CHARCO",
        "sourceCell": "H175",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13473",
        "label": "MORALES",
        "sourceCell": "D176",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52254",
        "label": "EL PEÑOL",
        "sourceCell": "H176",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13490",
        "label": "NOROSÍ",
        "sourceCell": "D177",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52256",
        "label": "EL ROSARIO",
        "sourceCell": "H177",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13549",
        "label": "PINILLOS",
        "sourceCell": "D178",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52258",
        "label": "EL TABLÓN DE GÓMEZ",
        "sourceCell": "H178",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13580",
        "label": "REGIDOR",
        "sourceCell": "D179",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52260",
        "label": "EL TAMBO",
        "sourceCell": "H179",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13600",
        "label": "RÍO VIEJO",
        "sourceCell": "D180",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52287",
        "label": "FUNES",
        "sourceCell": "H180",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13620",
        "label": "SAN CRISTÓBAL",
        "sourceCell": "D181",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52317",
        "label": "GUACHUCAL",
        "sourceCell": "H181",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13647",
        "label": "SAN ESTANISLAO",
        "sourceCell": "D182",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52320",
        "label": "GUAITARILLA",
        "sourceCell": "H182",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13650",
        "label": "SAN FERNANDO",
        "sourceCell": "D183",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52323",
        "label": "GUALMATÁN",
        "sourceCell": "H183",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13654",
        "label": "SAN JACINTO",
        "sourceCell": "D184",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52352",
        "label": "ILES",
        "sourceCell": "H184",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13655",
        "label": "SAN JACINTO DEL CAUCA",
        "sourceCell": "D185",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52354",
        "label": "IMUÉS",
        "sourceCell": "H185",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13657",
        "label": "SAN JUAN NEPOMUCENO",
        "sourceCell": "D186",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52356",
        "label": "IPIALES",
        "sourceCell": "H186",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13667",
        "label": "SAN MARTÍN DE LOBA",
        "sourceCell": "D187",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52378",
        "label": "LA CRUZ",
        "sourceCell": "H187",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13670",
        "label": "SAN PABLO SUR",
        "sourceCell": "D188",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52381",
        "label": "LA FLORIDA",
        "sourceCell": "H188",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13673",
        "label": "SANTA CATALINA",
        "sourceCell": "D189",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52385",
        "label": "LA LLANADA",
        "sourceCell": "H189",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13683",
        "label": "SANTA ROSA DE LIMA",
        "sourceCell": "D190",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52390",
        "label": "LA TOLA",
        "sourceCell": "H190",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13688",
        "label": "SANTA ROSA DEL SUR",
        "sourceCell": "D191",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52399",
        "label": "LA UNIÓN",
        "sourceCell": "H191",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13744",
        "label": "SIMITÍ",
        "sourceCell": "D192",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52405",
        "label": "LEIVA",
        "sourceCell": "H192",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13760",
        "label": "SOPLAVIENTO",
        "sourceCell": "D193",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52411",
        "label": "LINARES",
        "sourceCell": "H193",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13780",
        "label": "TALAIGUA NUEVO",
        "sourceCell": "D194",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52418",
        "label": "LOS ANDES (SOTOMAYOR)",
        "sourceCell": "H194",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13810",
        "label": "TIQUISIO",
        "sourceCell": "D195",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52427",
        "label": "MAGÜÍ (PAYÁN)",
        "sourceCell": "H195",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13836",
        "label": "TURBACO",
        "sourceCell": "D196",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52435",
        "label": "MALLAMA (PIEDRANCHA)",
        "sourceCell": "H196",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13838",
        "label": "TURBANÁ",
        "sourceCell": "D197",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52473",
        "label": "MOSQUERA",
        "sourceCell": "H197",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13873",
        "label": "VILLANUEVA",
        "sourceCell": "D198",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52480",
        "label": "NARIÑO",
        "sourceCell": "H198",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "13894",
        "label": "ZAMBRANO",
        "sourceCell": "D199",
        "note": "Source row pairs department 13 (Bolívar)."
      },
      {
        "code": "52490",
        "label": "OLAYA HERRERA",
        "sourceCell": "H199",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15001",
        "label": "TUNJA",
        "sourceCell": "D200",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52506",
        "label": "OSPINA",
        "sourceCell": "H200",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15022",
        "label": "ALMEIDA",
        "sourceCell": "D201",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52520",
        "label": "FRANCISCO PIZARRO",
        "sourceCell": "H201",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15047",
        "label": "AQUITANIA",
        "sourceCell": "D202",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52540",
        "label": "POLICARPA",
        "sourceCell": "H202",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15051",
        "label": "ARCABUCO",
        "sourceCell": "D203",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52560",
        "label": "POTOSÍ",
        "sourceCell": "H203",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15087",
        "label": "BELÉN",
        "sourceCell": "D204",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52565",
        "label": "PROVIDENCIA",
        "sourceCell": "H204",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15090",
        "label": "BERBEO",
        "sourceCell": "D205",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52573",
        "label": "PUERRES",
        "sourceCell": "H205",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15092",
        "label": "BETÉITIVA",
        "sourceCell": "D206",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52585",
        "label": "PUPIALES",
        "sourceCell": "H206",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15097",
        "label": "BOAVITA",
        "sourceCell": "D207",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52612",
        "label": "RICAURTE",
        "sourceCell": "H207",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15104",
        "label": "BOYACÁ",
        "sourceCell": "D208",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52621",
        "label": "ROBERTO PAYÁN (SAN JOSÉ)",
        "sourceCell": "H208",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15106",
        "label": "BRICEÑO",
        "sourceCell": "D209",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52678",
        "label": "SAMANIEGO",
        "sourceCell": "H209",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15109",
        "label": "BUENAVISTA",
        "sourceCell": "D210",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52683",
        "label": "SANDONÁ",
        "sourceCell": "H210",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15114",
        "label": "BUSBANZÁ",
        "sourceCell": "D211",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52685",
        "label": "SAN BERNARDO",
        "sourceCell": "H211",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15131",
        "label": "CALDAS",
        "sourceCell": "D212",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52687",
        "label": "SAN LORENZO",
        "sourceCell": "H212",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15135",
        "label": "CAMPOHERMOSO",
        "sourceCell": "D213",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52693",
        "label": "SAN PABLO",
        "sourceCell": "H213",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15162",
        "label": "CERINZA",
        "sourceCell": "D214",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52694",
        "label": "SAN PEDRO DE CARTAGO",
        "sourceCell": "H214",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15172",
        "label": "CHINAVITA",
        "sourceCell": "D215",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52696",
        "label": "SANTA BÁRBARA",
        "sourceCell": "H215",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15176",
        "label": "CHIQUINQUIRÁ",
        "sourceCell": "D216",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52699",
        "label": "SANTACRUZ",
        "sourceCell": "H216",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15180",
        "label": "CHISCAS",
        "sourceCell": "D217",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52720",
        "label": "SAPUYES",
        "sourceCell": "H217",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15183",
        "label": "CHITA",
        "sourceCell": "D218",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52786",
        "label": "TAMINANGO",
        "sourceCell": "H218",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15185",
        "label": "CHITARAQUE",
        "sourceCell": "D219",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52788",
        "label": "TANGUA",
        "sourceCell": "H219",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15187",
        "label": "CHIVATÁ",
        "sourceCell": "D220",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52835",
        "label": "SAN ANDRÉS DE TUMACO",
        "sourceCell": "H220",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15189",
        "label": "CIÉNEGA",
        "sourceCell": "D221",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52838",
        "label": "TÚQUERRES",
        "sourceCell": "H221",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15204",
        "label": "CÓMBITA",
        "sourceCell": "D222",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "52885",
        "label": "YACUANQUER",
        "sourceCell": "H222",
        "note": "Source row pairs department 52 (Nariño)."
      },
      {
        "code": "15212",
        "label": "COPER",
        "sourceCell": "D223",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54001",
        "label": "CÚCUTA",
        "sourceCell": "H223",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15215",
        "label": "CORRALES",
        "sourceCell": "D224",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54003",
        "label": "ÁBREGO",
        "sourceCell": "H224",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15218",
        "label": "COVARACHÍA",
        "sourceCell": "D225",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54051",
        "label": "ARBOLEDAS",
        "sourceCell": "H225",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15223",
        "label": "CUBARÁ",
        "sourceCell": "D226",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54099",
        "label": "BOCHALEMA",
        "sourceCell": "H226",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15224",
        "label": "CUCAITA",
        "sourceCell": "D227",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54109",
        "label": "BUCARASICA",
        "sourceCell": "H227",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15226",
        "label": "CUÍTIVA",
        "sourceCell": "D228",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54125",
        "label": "CÁCOTA DE VELASCO",
        "sourceCell": "H228",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15232",
        "label": "CHÍQUIZA",
        "sourceCell": "D229",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54128",
        "label": "CÁCHIRA",
        "sourceCell": "H229",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15236",
        "label": "CHIVOR",
        "sourceCell": "D230",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54172",
        "label": "CHINÁCOTA",
        "sourceCell": "H230",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15238",
        "label": "DUITAMA",
        "sourceCell": "D231",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54174",
        "label": "CHITAGÁ",
        "sourceCell": "H231",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15244",
        "label": "EL COCUY",
        "sourceCell": "D232",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54206",
        "label": "CONVENCIÓN",
        "sourceCell": "H232",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15248",
        "label": "EL ESPINO",
        "sourceCell": "D233",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54223",
        "label": "CUCUTILLA",
        "sourceCell": "H233",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15272",
        "label": "FIRAVITOBA",
        "sourceCell": "D234",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54239",
        "label": "DURANIA",
        "sourceCell": "H234",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15276",
        "label": "FLORESTA",
        "sourceCell": "D235",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54245",
        "label": "EL CARMEN",
        "sourceCell": "H235",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15293",
        "label": "GACHANTIVÁ",
        "sourceCell": "D236",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54250",
        "label": "EL TARRA",
        "sourceCell": "H236",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15296",
        "label": "GÁMEZA",
        "sourceCell": "D237",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54261",
        "label": "EL ZULIA",
        "sourceCell": "H237",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15299",
        "label": "GARAGOA",
        "sourceCell": "D238",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54313",
        "label": "GRAMALOTE",
        "sourceCell": "H238",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15317",
        "label": "GUACAMAYAS",
        "sourceCell": "D239",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54344",
        "label": "HACARÍ",
        "sourceCell": "H239",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15322",
        "label": "GUATEQUE",
        "sourceCell": "D240",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54347",
        "label": "HERRÁN",
        "sourceCell": "H240",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15325",
        "label": "GUAYATÁ",
        "sourceCell": "D241",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54377",
        "label": "LABATECA",
        "sourceCell": "H241",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15332",
        "label": "GÜICÁN DE LA SIERRA",
        "sourceCell": "D242",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54385",
        "label": "LA ESPERANZA",
        "sourceCell": "H242",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15362",
        "label": "IZA",
        "sourceCell": "D243",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54398",
        "label": "LA PLAYA DE BELÉN",
        "sourceCell": "H243",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15367",
        "label": "JENESANO",
        "sourceCell": "D244",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54405",
        "label": "LOS PATIOS",
        "sourceCell": "H244",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15368",
        "label": "JERICÓ",
        "sourceCell": "D245",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54418",
        "label": "LOURDES",
        "sourceCell": "H245",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15377",
        "label": "LABRANZAGRANDE",
        "sourceCell": "D246",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54480",
        "label": "MUTISCUA",
        "sourceCell": "H246",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15380",
        "label": "LA CAPILLA",
        "sourceCell": "D247",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54498",
        "label": "OCAÑA",
        "sourceCell": "H247",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15401",
        "label": "LA VICTORIA",
        "sourceCell": "D248",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54518",
        "label": "PAMPLONA",
        "sourceCell": "H248",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15403",
        "label": "LA UVITA",
        "sourceCell": "D249",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54520",
        "label": "PAMPLONITA",
        "sourceCell": "H249",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15407",
        "label": "VILLA DE LEYVA",
        "sourceCell": "D250",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54553",
        "label": "PUERTO SANTANDER",
        "sourceCell": "H250",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15425",
        "label": "MACANAL",
        "sourceCell": "D251",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54599",
        "label": "RAGONVALIA",
        "sourceCell": "H251",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15442",
        "label": "MARIPÍ",
        "sourceCell": "D252",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54660",
        "label": "SALAZAR DE LAS PALMAS",
        "sourceCell": "H252",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15455",
        "label": "MIRAFLORES",
        "sourceCell": "D253",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54670",
        "label": "SAN CALIXTO",
        "sourceCell": "H253",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15464",
        "label": "MONGUA",
        "sourceCell": "D254",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54673",
        "label": "SAN CAYETANO",
        "sourceCell": "H254",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15466",
        "label": "MONGUÍ",
        "sourceCell": "D255",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54680",
        "label": "SANTIAGO",
        "sourceCell": "H255",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15469",
        "label": "MONIQUIRÁ",
        "sourceCell": "D256",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54720",
        "label": "SARDINATA",
        "sourceCell": "H256",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15476",
        "label": "MOTAVITA",
        "sourceCell": "D257",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54743",
        "label": "SANTO DOMINGO DE SILOS",
        "sourceCell": "H257",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15480",
        "label": "MUZO",
        "sourceCell": "D258",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54800",
        "label": "TEORAMA",
        "sourceCell": "H258",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15491",
        "label": "NOBSA",
        "sourceCell": "D259",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54810",
        "label": "TIBÚ",
        "sourceCell": "H259",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15494",
        "label": "NUEVO COLÓN",
        "sourceCell": "D260",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54820",
        "label": "TOLEDO",
        "sourceCell": "H260",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15500",
        "label": "OICATÁ",
        "sourceCell": "D261",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54871",
        "label": "VILLA CARO",
        "sourceCell": "H261",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15507",
        "label": "OTANCHE",
        "sourceCell": "D262",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "54874",
        "label": "VILLA DEL ROSARIO",
        "sourceCell": "H262",
        "note": "Source row pairs department 54 (Norte de Santander)."
      },
      {
        "code": "15511",
        "label": "PACHAVITA",
        "sourceCell": "D263",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "63001",
        "label": "ARMENIA",
        "sourceCell": "H263",
        "note": "Source row pairs department 63 (Quindío)."
      },
      {
        "code": "15514",
        "label": "PÁEZ",
        "sourceCell": "D264",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "63111",
        "label": "BUENAVISTA",
        "sourceCell": "H264",
        "note": "Source row pairs department 63 (Quindío)."
      },
      {
        "code": "15516",
        "label": "PAIPA",
        "sourceCell": "D265",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "63130",
        "label": "CALARCÁ",
        "sourceCell": "H265",
        "note": "Source row pairs department 63 (Quindío)."
      },
      {
        "code": "15518",
        "label": "PAJARITO",
        "sourceCell": "D266",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "63190",
        "label": "CIRCASIA",
        "sourceCell": "H266",
        "note": "Source row pairs department 63 (Quindío)."
      },
      {
        "code": "15522",
        "label": "PANQUEBA",
        "sourceCell": "D267",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "63212",
        "label": "CÓRDOBA",
        "sourceCell": "H267",
        "note": "Source row pairs department 63 (Quindío)."
      },
      {
        "code": "15531",
        "label": "PAUNA",
        "sourceCell": "D268",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "63272",
        "label": "FILANDIA",
        "sourceCell": "H268",
        "note": "Source row pairs department 63 (Quindío)."
      },
      {
        "code": "15533",
        "label": "PAYA",
        "sourceCell": "D269",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "63302",
        "label": "GÉNOVA",
        "sourceCell": "H269",
        "note": "Source row pairs department 63 (Quindío)."
      },
      {
        "code": "15537",
        "label": "PAZ DE RÍO",
        "sourceCell": "D270",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "63401",
        "label": "LA TEBAIDA",
        "sourceCell": "H270",
        "note": "Source row pairs department 63 (Quindío)."
      },
      {
        "code": "15542",
        "label": "PESCA",
        "sourceCell": "D271",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "63470",
        "label": "MONTENEGRO",
        "sourceCell": "H271",
        "note": "Source row pairs department 63 (Quindío)."
      },
      {
        "code": "15550",
        "label": "PISBA",
        "sourceCell": "D272",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "63548",
        "label": "PIJAO",
        "sourceCell": "H272",
        "note": "Source row pairs department 63 (Quindío)."
      },
      {
        "code": "15572",
        "label": "PUERTO BOYACÁ",
        "sourceCell": "D273",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "63594",
        "label": "QUIMBAYA",
        "sourceCell": "H273",
        "note": "Source row pairs department 63 (Quindío)."
      },
      {
        "code": "15580",
        "label": "QUÍPAMA",
        "sourceCell": "D274",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "63690",
        "label": "SALENTO",
        "sourceCell": "H274",
        "note": "Source row pairs department 63 (Quindío)."
      },
      {
        "code": "15599",
        "label": "RAMIRIQUÍ",
        "sourceCell": "D275",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "66001",
        "label": "PEREIRA",
        "sourceCell": "H275",
        "note": "Source row pairs department 66 (Risaralda)."
      },
      {
        "code": "15600",
        "label": "RÁQUIRA",
        "sourceCell": "D276",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "66045",
        "label": "APÍA",
        "sourceCell": "H276",
        "note": "Source row pairs department 66 (Risaralda)."
      },
      {
        "code": "15621",
        "label": "RONDÓN",
        "sourceCell": "D277",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "66075",
        "label": "BALBOA",
        "sourceCell": "H277",
        "note": "Source row pairs department 66 (Risaralda)."
      },
      {
        "code": "15632",
        "label": "SABOYÁ",
        "sourceCell": "D278",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "66088",
        "label": "BELÉN DE UMBRÍA",
        "sourceCell": "H278",
        "note": "Source row pairs department 66 (Risaralda)."
      },
      {
        "code": "15638",
        "label": "SÁCHICA",
        "sourceCell": "D279",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "66170",
        "label": "DOSQUEBRADAS",
        "sourceCell": "H279",
        "note": "Source row pairs department 66 (Risaralda)."
      },
      {
        "code": "15646",
        "label": "SAMACÁ",
        "sourceCell": "D280",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "66318",
        "label": "GUÁTICA",
        "sourceCell": "H280",
        "note": "Source row pairs department 66 (Risaralda)."
      },
      {
        "code": "15660",
        "label": "SAN EDUARDO",
        "sourceCell": "D281",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "66383",
        "label": "LA CELIA",
        "sourceCell": "H281",
        "note": "Source row pairs department 66 (Risaralda)."
      },
      {
        "code": "15664",
        "label": "SAN JOSÉ DE PARE",
        "sourceCell": "D282",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "66400",
        "label": "LA VIRGINIA",
        "sourceCell": "H282",
        "note": "Source row pairs department 66 (Risaralda)."
      },
      {
        "code": "15667",
        "label": "SAN LUIS DE GACENO",
        "sourceCell": "D283",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "66440",
        "label": "MARSELLA",
        "sourceCell": "H283",
        "note": "Source row pairs department 66 (Risaralda)."
      },
      {
        "code": "15673",
        "label": "SAN MATEO",
        "sourceCell": "D284",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "66456",
        "label": "MISTRATÓ",
        "sourceCell": "H284",
        "note": "Source row pairs department 66 (Risaralda)."
      },
      {
        "code": "15676",
        "label": "SAN MIGUEL DE SEMA",
        "sourceCell": "D285",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "66572",
        "label": "PUEBLO RICO",
        "sourceCell": "H285",
        "note": "Source row pairs department 66 (Risaralda)."
      },
      {
        "code": "15681",
        "label": "SAN PABLO DE BORBUR",
        "sourceCell": "D286",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "66594",
        "label": "QUINCHÍA",
        "sourceCell": "H286",
        "note": "Source row pairs department 66 (Risaralda)."
      },
      {
        "code": "15686",
        "label": "SANTANA",
        "sourceCell": "D287",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "66682",
        "label": "SANTA ROSA DE CABAL",
        "sourceCell": "H287",
        "note": "Source row pairs department 66 (Risaralda)."
      },
      {
        "code": "15690",
        "label": "SANTA MARÍA",
        "sourceCell": "D288",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "66687",
        "label": "SANTUARIO",
        "sourceCell": "H288",
        "note": "Source row pairs department 66 (Risaralda)."
      },
      {
        "code": "15693",
        "label": "SANTA ROSA DE VITERBO",
        "sourceCell": "D289",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68001",
        "label": "BUCARAMANGA",
        "sourceCell": "H289",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15696",
        "label": "SANTA SOFÍA",
        "sourceCell": "D290",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68013",
        "label": "AGUADA",
        "sourceCell": "H290",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15720",
        "label": "SATIVANORTE",
        "sourceCell": "D291",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68020",
        "label": "ALBANIA",
        "sourceCell": "H291",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15723",
        "label": "SATIVASUR",
        "sourceCell": "D292",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68051",
        "label": "ARATOCA",
        "sourceCell": "H292",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15740",
        "label": "SIACHOQUE",
        "sourceCell": "D293",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68077",
        "label": "BARBOSA",
        "sourceCell": "H293",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15753",
        "label": "SOATÁ",
        "sourceCell": "D294",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68079",
        "label": "BARICHARA",
        "sourceCell": "H294",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15755",
        "label": "SOCOTÁ",
        "sourceCell": "D295",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68081",
        "label": "BARRANCABERMEJA",
        "sourceCell": "H295",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15757",
        "label": "SOCHA",
        "sourceCell": "D296",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68092",
        "label": "BETULIA",
        "sourceCell": "H296",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15759",
        "label": "SOGAMOSO",
        "sourceCell": "D297",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68101",
        "label": "BOLÍVAR",
        "sourceCell": "H297",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15761",
        "label": "SOMONDOCO",
        "sourceCell": "D298",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68121",
        "label": "CABRERA",
        "sourceCell": "H298",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15762",
        "label": "SORA",
        "sourceCell": "D299",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68132",
        "label": "CALIFORNIA",
        "sourceCell": "H299",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15763",
        "label": "SOTAQUIRÁ",
        "sourceCell": "D300",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68147",
        "label": "CAPITANEJO",
        "sourceCell": "H300",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15764",
        "label": "SORACÁ",
        "sourceCell": "D301",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68152",
        "label": "CARCASÍ",
        "sourceCell": "H301",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15774",
        "label": "SUSACÓN",
        "sourceCell": "D302",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68160",
        "label": "CEPITÁ",
        "sourceCell": "H302",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15776",
        "label": "SUTAMARCHÁN",
        "sourceCell": "D303",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68162",
        "label": "CERRITO",
        "sourceCell": "H303",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15778",
        "label": "SUTATENZA",
        "sourceCell": "D304",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68167",
        "label": "CHARALÁ",
        "sourceCell": "H304",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15790",
        "label": "TASCO",
        "sourceCell": "D305",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68169",
        "label": "CHARTA",
        "sourceCell": "H305",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15798",
        "label": "TENZA",
        "sourceCell": "D306",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68176",
        "label": "CHIMA",
        "sourceCell": "H306",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15804",
        "label": "TIBANÁ",
        "sourceCell": "D307",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68179",
        "label": "CHIPATÁ",
        "sourceCell": "H307",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15806",
        "label": "TIBASOSA",
        "sourceCell": "D308",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68190",
        "label": "CIMITARRA",
        "sourceCell": "H308",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15808",
        "label": "TINJACÁ",
        "sourceCell": "D309",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68207",
        "label": "CONCEPCIÓN",
        "sourceCell": "H309",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15810",
        "label": "TIPACOQUE",
        "sourceCell": "D310",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68209",
        "label": "CONFINES",
        "sourceCell": "H310",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15814",
        "label": "TOCA",
        "sourceCell": "D311",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68211",
        "label": "CONTRATACIÓN",
        "sourceCell": "H311",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15816",
        "label": "TOGÜÍ",
        "sourceCell": "D312",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68217",
        "label": "COROMORO",
        "sourceCell": "H312",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15820",
        "label": "TÓPAGA",
        "sourceCell": "D313",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68229",
        "label": "CURITÍ",
        "sourceCell": "H313",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15822",
        "label": "TOTA",
        "sourceCell": "D314",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68235",
        "label": "EL CARMEN DE CHUCURÍ",
        "sourceCell": "H314",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15832",
        "label": "TUNUNGUÁ",
        "sourceCell": "D315",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68245",
        "label": "EL GUACAMAYO",
        "sourceCell": "H315",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15835",
        "label": "TURMEQUÉ",
        "sourceCell": "D316",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68250",
        "label": "EL PEÑÓN",
        "sourceCell": "H316",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15837",
        "label": "TUTA",
        "sourceCell": "D317",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68255",
        "label": "EL PLAYÓN",
        "sourceCell": "H317",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15839",
        "label": "TUTAZÁ",
        "sourceCell": "D318",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68264",
        "label": "ENCINO",
        "sourceCell": "H318",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15842",
        "label": "ÚMBITA",
        "sourceCell": "D319",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68266",
        "label": "ENCISO",
        "sourceCell": "H319",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15861",
        "label": "VENTAQUEMADA",
        "sourceCell": "D320",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68271",
        "label": "FLORIÁN",
        "sourceCell": "H320",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15879",
        "label": "VIRACACHÁ",
        "sourceCell": "D321",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68276",
        "label": "FLORIDABLANCA",
        "sourceCell": "H321",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "15897",
        "label": "ZETAQUIRA",
        "sourceCell": "D322",
        "note": "Source row pairs department 15 (Boyacá)."
      },
      {
        "code": "68296",
        "label": "GALÁN",
        "sourceCell": "H322",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17001",
        "label": "MANIZALES",
        "sourceCell": "D323",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68298",
        "label": "GÁMBITA",
        "sourceCell": "H323",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17013",
        "label": "AGUADAS",
        "sourceCell": "D324",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68307",
        "label": "GIRÓN",
        "sourceCell": "H324",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17042",
        "label": "ANSERMA",
        "sourceCell": "D325",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68318",
        "label": "GUACA",
        "sourceCell": "H325",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17050",
        "label": "ARANZAZU",
        "sourceCell": "D326",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68320",
        "label": "GUADALUPE",
        "sourceCell": "H326",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17088",
        "label": "BELALCÁZAR",
        "sourceCell": "D327",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68322",
        "label": "GUAPOTÁ",
        "sourceCell": "H327",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17174",
        "label": "CHINCHINÁ",
        "sourceCell": "D328",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68324",
        "label": "GUAVATÁ",
        "sourceCell": "H328",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17272",
        "label": "FILADELFIA",
        "sourceCell": "D329",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68327",
        "label": "GÜEPSA",
        "sourceCell": "H329",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17380",
        "label": "LA DORADA",
        "sourceCell": "D330",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68344",
        "label": "HATO",
        "sourceCell": "H330",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17388",
        "label": "LA MERCED",
        "sourceCell": "D331",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68368",
        "label": "JESÚS MARÍA",
        "sourceCell": "H331",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17433",
        "label": "MANZANARES",
        "sourceCell": "D332",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68370",
        "label": "JORDÁN",
        "sourceCell": "H332",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17442",
        "label": "MARMATO",
        "sourceCell": "D333",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68377",
        "label": "LA BELLEZA",
        "sourceCell": "H333",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17444",
        "label": "MARQUETALIA",
        "sourceCell": "D334",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68385",
        "label": "LANDÁZURI",
        "sourceCell": "H334",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17446",
        "label": "MARULANDA",
        "sourceCell": "D335",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68397",
        "label": "LA PAZ",
        "sourceCell": "H335",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17486",
        "label": "NEIRA",
        "sourceCell": "D336",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68406",
        "label": "LEBRIJA",
        "sourceCell": "H336",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17495",
        "label": "NORCASIA",
        "sourceCell": "D337",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68418",
        "label": "LOS SANTOS",
        "sourceCell": "H337",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17513",
        "label": "PÁCORA",
        "sourceCell": "D338",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68425",
        "label": "MACARAVITA",
        "sourceCell": "H338",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17524",
        "label": "PALESTINA",
        "sourceCell": "D339",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68432",
        "label": "MÁLAGA",
        "sourceCell": "H339",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17541",
        "label": "PENSILVANIA",
        "sourceCell": "D340",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68444",
        "label": "MATANZA",
        "sourceCell": "H340",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17614",
        "label": "RIOSUCIO",
        "sourceCell": "D341",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68464",
        "label": "MOGOTES",
        "sourceCell": "H341",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17616",
        "label": "RISARALDA",
        "sourceCell": "D342",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68468",
        "label": "MOLAGAVITA",
        "sourceCell": "H342",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17653",
        "label": "SALAMINA",
        "sourceCell": "D343",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68498",
        "label": "OCAMONTE",
        "sourceCell": "H343",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17662",
        "label": "SAMANÁ",
        "sourceCell": "D344",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68500",
        "label": "OIBA",
        "sourceCell": "H344",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17665",
        "label": "SAN JOSÉ",
        "sourceCell": "D345",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68502",
        "label": "ONZAGA",
        "sourceCell": "H345",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17777",
        "label": "SUPÍA",
        "sourceCell": "D346",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68522",
        "label": "PALMAR",
        "sourceCell": "H346",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17867",
        "label": "VICTORIA",
        "sourceCell": "D347",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68524",
        "label": "PALMAS DEL SOCORRO",
        "sourceCell": "H347",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17873",
        "label": "VILLAMARÍA",
        "sourceCell": "D348",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68533",
        "label": "PÁRAMO",
        "sourceCell": "H348",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "17877",
        "label": "VITERBO",
        "sourceCell": "D349",
        "note": "Source row pairs department 17 (Caldas)."
      },
      {
        "code": "68547",
        "label": "PIEDECUESTA",
        "sourceCell": "H349",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18001",
        "label": "FLORENCIA",
        "sourceCell": "D350",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68549",
        "label": "PINCHOTE",
        "sourceCell": "H350",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18029",
        "label": "ALBANIA",
        "sourceCell": "D351",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68572",
        "label": "PUENTE NACIONAL",
        "sourceCell": "H351",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18094",
        "label": "BELÉN DE LOS ANDAQUÍES",
        "sourceCell": "D352",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68573",
        "label": "PUERTO PARRA",
        "sourceCell": "H352",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18150",
        "label": "CARTAGENA DEL CHAIRÁ",
        "sourceCell": "D353",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68575",
        "label": "PUERTO WILCHES",
        "sourceCell": "H353",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18205",
        "label": "CURILLO",
        "sourceCell": "D354",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68615",
        "label": "RIONEGRO",
        "sourceCell": "H354",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18247",
        "label": "EL DONCELLO",
        "sourceCell": "D355",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68655",
        "label": "SABANA DE TORRES",
        "sourceCell": "H355",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18256",
        "label": "EL PAUJÍL",
        "sourceCell": "D356",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68669",
        "label": "SAN ANDRÉS",
        "sourceCell": "H356",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18410",
        "label": "LA MONTAÑITA",
        "sourceCell": "D357",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68673",
        "label": "SAN BENITO",
        "sourceCell": "H357",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18460",
        "label": "MILÁN",
        "sourceCell": "D358",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68679",
        "label": "SAN GIL",
        "sourceCell": "H358",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18479",
        "label": "MORELIA",
        "sourceCell": "D359",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68682",
        "label": "SAN JOAQUÍN",
        "sourceCell": "H359",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18592",
        "label": "PUERTO RICO",
        "sourceCell": "D360",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68684",
        "label": "SAN JOSÉ DE MIRANDA",
        "sourceCell": "H360",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18610",
        "label": "SAN JOSÉ DEL FRAGUA",
        "sourceCell": "D361",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68686",
        "label": "SAN MIGUEL",
        "sourceCell": "H361",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18753",
        "label": "SAN VICENTE DEL CAGUÁN",
        "sourceCell": "D362",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68689",
        "label": "SAN VICENTE DE CHUCURÍ",
        "sourceCell": "H362",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18756",
        "label": "SOLANO",
        "sourceCell": "D363",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68705",
        "label": "SANTA BÁRBARA",
        "sourceCell": "H363",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18785",
        "label": "SOLITA",
        "sourceCell": "D364",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68720",
        "label": "SANTA HELENA DEL OPÓN",
        "sourceCell": "H364",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "18860",
        "label": "VALPARAÍSO",
        "sourceCell": "D365",
        "note": "Source row pairs department 18 (Caquetá)."
      },
      {
        "code": "68745",
        "label": "SIMACOTA",
        "sourceCell": "H365",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "19001",
        "label": "POPAYÁN",
        "sourceCell": "D366",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "68755",
        "label": "SOCORRO",
        "sourceCell": "H366",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "19022",
        "label": "ALMAGUER",
        "sourceCell": "D367",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "68770",
        "label": "SUAITA",
        "sourceCell": "H367",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "19050",
        "label": "ARGELIA",
        "sourceCell": "D368",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "68773",
        "label": "SUCRE",
        "sourceCell": "H368",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "19075",
        "label": "BALBOA",
        "sourceCell": "D369",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "68780",
        "label": "SURATÁ",
        "sourceCell": "H369",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "19100",
        "label": "BOLÍVAR",
        "sourceCell": "D370",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "68820",
        "label": "TONA",
        "sourceCell": "H370",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "19110",
        "label": "BUENOS AIRES",
        "sourceCell": "D371",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "68855",
        "label": "VALLE DE SAN JOSÉ",
        "sourceCell": "H371",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "19130",
        "label": "CAJIBÍO",
        "sourceCell": "D372",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "68861",
        "label": "VÉLEZ",
        "sourceCell": "H372",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "19137",
        "label": "CALDONO",
        "sourceCell": "D373",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "68867",
        "label": "VETAS",
        "sourceCell": "H373",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "19142",
        "label": "CALOTO",
        "sourceCell": "D374",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "68872",
        "label": "VILLANUEVA",
        "sourceCell": "H374",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "19212",
        "label": "CORINTO",
        "sourceCell": "D375",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "68895",
        "label": "ZAPATOCA",
        "sourceCell": "H375",
        "note": "Source row pairs department 68 (Santander)."
      },
      {
        "code": "19256",
        "label": "EL TAMBO",
        "sourceCell": "D376",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70001",
        "label": "SINCELEJO",
        "sourceCell": "H376",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19290",
        "label": "FLORENCIA",
        "sourceCell": "D377",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70110",
        "label": "BUENAVISTA",
        "sourceCell": "H377",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19300",
        "label": "GUACHENÉ",
        "sourceCell": "D378",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70124",
        "label": "CAIMITO",
        "sourceCell": "H378",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19318",
        "label": "GUAPÍ",
        "sourceCell": "D379",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70204",
        "label": "COLOSÓ",
        "sourceCell": "H379",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19355",
        "label": "INZÁ",
        "sourceCell": "D380",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70215",
        "label": "COROZAL",
        "sourceCell": "H380",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19364",
        "label": "JAMBALÓ",
        "sourceCell": "D381",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70221",
        "label": "COVEÑAS",
        "sourceCell": "H381",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19392",
        "label": "LA SIERRA",
        "sourceCell": "D382",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70230",
        "label": "CHALÁN",
        "sourceCell": "H382",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19397",
        "label": "LA VEGA",
        "sourceCell": "D383",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70233",
        "label": "EL ROBLE",
        "sourceCell": "H383",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19418",
        "label": "LÓPEZ DE MICAY",
        "sourceCell": "D384",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70235",
        "label": "GALERAS",
        "sourceCell": "H384",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19450",
        "label": "MERCADERES",
        "sourceCell": "D385",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70265",
        "label": "GUARANDA",
        "sourceCell": "H385",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19455",
        "label": "MIRANDA",
        "sourceCell": "D386",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70400",
        "label": "LA UNIÓN",
        "sourceCell": "H386",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19473",
        "label": "MORALES",
        "sourceCell": "D387",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70418",
        "label": "LOS PALMITOS",
        "sourceCell": "H387",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19513",
        "label": "PADILLA",
        "sourceCell": "D388",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70429",
        "label": "MAJAGUAL",
        "sourceCell": "H388",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19517",
        "label": "PÁEZ - BELALCAZAR",
        "sourceCell": "D389",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70473",
        "label": "MORROA",
        "sourceCell": "H389",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19532",
        "label": "PATÍA – EL BORDO",
        "sourceCell": "D390",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70508",
        "label": "OVEJAS",
        "sourceCell": "H390",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19533",
        "label": "PIAMONTE",
        "sourceCell": "D391",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70523",
        "label": "PALMITO",
        "sourceCell": "H391",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19548",
        "label": "PIENDAMÓ – TUNÍA",
        "sourceCell": "D392",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70670",
        "label": "SAMPUÉS",
        "sourceCell": "H392",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19573",
        "label": "PUERTO TEJADA",
        "sourceCell": "D393",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70678",
        "label": "SAN BENITO ABAD",
        "sourceCell": "H393",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19585",
        "label": "PURACÉ - COCONUCO",
        "sourceCell": "D394",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70702",
        "label": "SAN JUAN DE BETULIA",
        "sourceCell": "H394",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19622",
        "label": "ROSAS",
        "sourceCell": "D395",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70708",
        "label": "SAN MARCOS",
        "sourceCell": "H395",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19693",
        "label": "SAN SEBASTIÁN",
        "sourceCell": "D396",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70713",
        "label": "SAN ONOFRE",
        "sourceCell": "H396",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19698",
        "label": "SANTANDER DE QUILICHAO",
        "sourceCell": "D397",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70717",
        "label": "SAN PEDRO",
        "sourceCell": "H397",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19701",
        "label": "SANTA ROSA",
        "sourceCell": "D398",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70742",
        "label": "SAN LUIS DE SINCÉ",
        "sourceCell": "H398",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19743",
        "label": "SILVIA",
        "sourceCell": "D399",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70771",
        "label": "SUCRE",
        "sourceCell": "H399",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19760",
        "label": "SOTARA",
        "sourceCell": "D400",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70820",
        "label": "SANTIAGO DE TOLÚ",
        "sourceCell": "H400",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19780",
        "label": "SUÁREZ",
        "sourceCell": "D401",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "70823",
        "label": "TOLÚ VIEJO",
        "sourceCell": "H401",
        "note": "Source row pairs department 70 (Sucre)."
      },
      {
        "code": "19785",
        "label": "SUCRE",
        "sourceCell": "D402",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "73001",
        "label": "IBAGUÉ",
        "sourceCell": "H402",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "19807",
        "label": "TIMBÍO",
        "sourceCell": "D403",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "73024",
        "label": "ALPUJARRA",
        "sourceCell": "H403",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "19809",
        "label": "TIMBIQUÍ",
        "sourceCell": "D404",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "73026",
        "label": "ALVARADO",
        "sourceCell": "H404",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "19821",
        "label": "TORIBÍO",
        "sourceCell": "D405",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "73030",
        "label": "AMBALEMA",
        "sourceCell": "H405",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "19824",
        "label": "TOTORÓ",
        "sourceCell": "D406",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "73043",
        "label": "ANZOÁTEGUI",
        "sourceCell": "H406",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "19845",
        "label": "VILLA RICA",
        "sourceCell": "D407",
        "note": "Source row pairs department 19 (Cauca)."
      },
      {
        "code": "73055",
        "label": "ARMERO (GUAYABAL)",
        "sourceCell": "H407",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20001",
        "label": "VALLEDUPAR",
        "sourceCell": "D408",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73067",
        "label": "ATACO",
        "sourceCell": "H408",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20011",
        "label": "AGUACHICA",
        "sourceCell": "D409",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73124",
        "label": "CAJAMARCA",
        "sourceCell": "H409",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20013",
        "label": "AGUSTÍN CODAZZI",
        "sourceCell": "D410",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73148",
        "label": "CARMEN DE APICALÁ",
        "sourceCell": "H410",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20032",
        "label": "ASTREA",
        "sourceCell": "D411",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73152",
        "label": "CASABIANCA",
        "sourceCell": "H411",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20045",
        "label": "BECERRIL",
        "sourceCell": "D412",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73168",
        "label": "CHAPARRAL",
        "sourceCell": "H412",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20060",
        "label": "BOSCONIA",
        "sourceCell": "D413",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73200",
        "label": "COELLO",
        "sourceCell": "H413",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20175",
        "label": "CHIMICHAGUA",
        "sourceCell": "D414",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73217",
        "label": "COYAIMA",
        "sourceCell": "H414",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20178",
        "label": "CHIRIGUANÁ",
        "sourceCell": "D415",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73226",
        "label": "CUNDAY",
        "sourceCell": "H415",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20228",
        "label": "CURUMANÍ",
        "sourceCell": "D416",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73236",
        "label": "DOLORES",
        "sourceCell": "H416",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20238",
        "label": "EL COPEY",
        "sourceCell": "D417",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73268",
        "label": "ESPINAL",
        "sourceCell": "H417",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20250",
        "label": "EL PASO",
        "sourceCell": "D418",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73270",
        "label": "FALAN",
        "sourceCell": "H418",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20295",
        "label": "GAMARRA",
        "sourceCell": "D419",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73275",
        "label": "FLANDES",
        "sourceCell": "H419",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20310",
        "label": "GONZÁLEZ",
        "sourceCell": "D420",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73283",
        "label": "FRESNO",
        "sourceCell": "H420",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20383",
        "label": "LA GLORIA",
        "sourceCell": "D421",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73319",
        "label": "GUAMO",
        "sourceCell": "H421",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20400",
        "label": "LA JAGUA DE IBIRICO",
        "sourceCell": "D422",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73347",
        "label": "HERVEO",
        "sourceCell": "H422",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20443",
        "label": "MANAURE BALCÓN DEL CESAR",
        "sourceCell": "D423",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73349",
        "label": "HONDA",
        "sourceCell": "H423",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20517",
        "label": "PAILITAS",
        "sourceCell": "D424",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73352",
        "label": "ICONONZO",
        "sourceCell": "H424",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20550",
        "label": "PELAYA",
        "sourceCell": "D425",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73408",
        "label": "LÉRIDA",
        "sourceCell": "H425",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20570",
        "label": "PUEBLO BELLO",
        "sourceCell": "D426",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73411",
        "label": "LÍBANO",
        "sourceCell": "H426",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20614",
        "label": "RÍO DE ORO",
        "sourceCell": "D427",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73443",
        "label": "SAN SEBASTIÁN DE MARIQUITA",
        "sourceCell": "H427",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20621",
        "label": "LA PAZ",
        "sourceCell": "D428",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73449",
        "label": "MELGAR",
        "sourceCell": "H428",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20710",
        "label": "SAN ALBERTO",
        "sourceCell": "D429",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73461",
        "label": "MURILLO",
        "sourceCell": "H429",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20750",
        "label": "SAN DIEGO",
        "sourceCell": "D430",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73483",
        "label": "NATAGAIMA",
        "sourceCell": "H430",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20770",
        "label": "SAN MARTÍN",
        "sourceCell": "D431",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73504",
        "label": "ORTEGA",
        "sourceCell": "H431",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "20787",
        "label": "TAMALAMEQUE",
        "sourceCell": "D432",
        "note": "Source row pairs department 20 (Cesar)."
      },
      {
        "code": "73520",
        "label": "PALOCABILDO",
        "sourceCell": "H432",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23001",
        "label": "MONTERÍA",
        "sourceCell": "D433",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73547",
        "label": "PIEDRAS",
        "sourceCell": "H433",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23068",
        "label": "AYAPEL",
        "sourceCell": "D434",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73555",
        "label": "PLANADAS",
        "sourceCell": "H434",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23079",
        "label": "BUENAVISTA",
        "sourceCell": "D435",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73563",
        "label": "PRADO",
        "sourceCell": "H435",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23090",
        "label": "CANALETE",
        "sourceCell": "D436",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73585",
        "label": "PURIFICACIÓN",
        "sourceCell": "H436",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23162",
        "label": "CERETÉ",
        "sourceCell": "D437",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73616",
        "label": "RIOBLANCO",
        "sourceCell": "H437",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23168",
        "label": "CHIMÁ",
        "sourceCell": "D438",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73622",
        "label": "RONCESVALLES",
        "sourceCell": "H438",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23182",
        "label": "CHINÚ",
        "sourceCell": "D439",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73624",
        "label": "ROVIRA",
        "sourceCell": "H439",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23189",
        "label": "CIÉNAGA DE ORO",
        "sourceCell": "D440",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73671",
        "label": "SALDAÑA",
        "sourceCell": "H440",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23300",
        "label": "COTORRA",
        "sourceCell": "D441",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73675",
        "label": "SAN ANTONIO",
        "sourceCell": "H441",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23350",
        "label": "LA APARTADA",
        "sourceCell": "D442",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73678",
        "label": "SAN LUIS",
        "sourceCell": "H442",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23417",
        "label": "LORICA",
        "sourceCell": "D443",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73686",
        "label": "SANTA ISABEL",
        "sourceCell": "H443",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23419",
        "label": "LOS CÓRDOBAS",
        "sourceCell": "D444",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73770",
        "label": "SUÁREZ",
        "sourceCell": "H444",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23464",
        "label": "MOMIL",
        "sourceCell": "D445",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73854",
        "label": "VALLE DE SAN JUAN",
        "sourceCell": "H445",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23466",
        "label": "MONTELÍBANO",
        "sourceCell": "D446",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73861",
        "label": "VENADILLO",
        "sourceCell": "H446",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23500",
        "label": "MOÑITOS",
        "sourceCell": "D447",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73870",
        "label": "VILLAHERMOSA",
        "sourceCell": "H447",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23555",
        "label": "PLANETA RICA",
        "sourceCell": "D448",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "73873",
        "label": "VILLARRICA",
        "sourceCell": "H448",
        "note": "Source row pairs department 73 (Tolima)."
      },
      {
        "code": "23570",
        "label": "PUEBLO NUEVO",
        "sourceCell": "D449",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "76001",
        "label": "CALI",
        "sourceCell": "H449",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "23574",
        "label": "PUERTO ESCONDIDO",
        "sourceCell": "D450",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "76020",
        "label": "ALCALÁ",
        "sourceCell": "H450",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "23580",
        "label": "PUERTO LIBERTADOR",
        "sourceCell": "D451",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "76036",
        "label": "ANDALUCÍA",
        "sourceCell": "H451",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "23586",
        "label": "PURÍSIMA DE LA CONCEPCIÓN",
        "sourceCell": "D452",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "76041",
        "label": "ANSERMANUEVO",
        "sourceCell": "H452",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "23660",
        "label": "SAHAGÚN",
        "sourceCell": "D453",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "76054",
        "label": "ARGELIA",
        "sourceCell": "H453",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "23670",
        "label": "SAN ANDRÉS DE SOTAVENTO",
        "sourceCell": "D454",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "76100",
        "label": "BOLÍVAR",
        "sourceCell": "H454",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "23672",
        "label": "SAN ANTERO",
        "sourceCell": "D455",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "76109",
        "label": "BUENAVENTURA",
        "sourceCell": "H455",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "23675",
        "label": "SAN BERNARDO DEL VIENTO",
        "sourceCell": "D456",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "76111",
        "label": "GUADALAJARA DE BUGA",
        "sourceCell": "H456",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "23678",
        "label": "SAN CARLOS",
        "sourceCell": "D457",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "76113",
        "label": "BUGALAGRANDE",
        "sourceCell": "H457",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "23682",
        "label": "SAN JOSÉ DE URÉ",
        "sourceCell": "D458",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "76122",
        "label": "CAICEDONIA",
        "sourceCell": "H458",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "23686",
        "label": "SAN PELAYO",
        "sourceCell": "D459",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "76126",
        "label": "CALIMA (DARIEN)",
        "sourceCell": "H459",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "23807",
        "label": "TIERRALTA",
        "sourceCell": "D460",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "76130",
        "label": "CANDELARIA",
        "sourceCell": "H460",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "23815",
        "label": "TUCHÍN",
        "sourceCell": "D461",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "76147",
        "label": "CARTAGO",
        "sourceCell": "H461",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "23855",
        "label": "VALENCIA",
        "sourceCell": "D462",
        "note": "Source row pairs department 23 (Córdoba)."
      },
      {
        "code": "76233",
        "label": "DAGUA",
        "sourceCell": "H462",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25001",
        "label": "AGUA DE DIOS",
        "sourceCell": "D463",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76243",
        "label": "EL ÁGUILA",
        "sourceCell": "H463",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25019",
        "label": "ALBÁN",
        "sourceCell": "D464",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76246",
        "label": "EL CAIRO",
        "sourceCell": "H464",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25035",
        "label": "ANAPOIMA",
        "sourceCell": "D465",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76248",
        "label": "EL CERRITO",
        "sourceCell": "H465",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25040",
        "label": "ANOLAIMA",
        "sourceCell": "D466",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76250",
        "label": "EL DOVIO",
        "sourceCell": "H466",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25053",
        "label": "ARBELÁEZ",
        "sourceCell": "D467",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76275",
        "label": "FLORIDA",
        "sourceCell": "H467",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25086",
        "label": "BELTRÁN",
        "sourceCell": "D468",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76306",
        "label": "GINEBRA",
        "sourceCell": "H468",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25095",
        "label": "BITUIMA",
        "sourceCell": "D469",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76318",
        "label": "GUACARÍ",
        "sourceCell": "H469",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25099",
        "label": "BOJACÁ",
        "sourceCell": "D470",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76364",
        "label": "JAMUNDÍ",
        "sourceCell": "H470",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25120",
        "label": "CABRERA",
        "sourceCell": "D471",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76377",
        "label": "LA CUMBRE",
        "sourceCell": "H471",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25123",
        "label": "CACHIPAY",
        "sourceCell": "D472",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76400",
        "label": "LA UNIÓN",
        "sourceCell": "H472",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25126",
        "label": "CAJICÁ",
        "sourceCell": "D473",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76403",
        "label": "LA VICTORIA",
        "sourceCell": "H473",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25148",
        "label": "CAPARRAPÍ",
        "sourceCell": "D474",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76497",
        "label": "OBANDO",
        "sourceCell": "H474",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25151",
        "label": "CÁQUEZA",
        "sourceCell": "D475",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76520",
        "label": "PALMIRA",
        "sourceCell": "H475",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25154",
        "label": "CARMEN DE CARUPA",
        "sourceCell": "D476",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76563",
        "label": "PRADERA",
        "sourceCell": "H476",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25168",
        "label": "CHAGUANÍ",
        "sourceCell": "D477",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76606",
        "label": "RESTREPO",
        "sourceCell": "H477",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25175",
        "label": "CHÍA",
        "sourceCell": "D478",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76616",
        "label": "RIOFRÍO",
        "sourceCell": "H478",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25178",
        "label": "CHIPAQUE",
        "sourceCell": "D479",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76622",
        "label": "ROLDANILLO",
        "sourceCell": "H479",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25181",
        "label": "CHOACHÍ",
        "sourceCell": "D480",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76670",
        "label": "SAN PEDRO",
        "sourceCell": "H480",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25183",
        "label": "CHOCONTÁ",
        "sourceCell": "D481",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76736",
        "label": "SEVILLA",
        "sourceCell": "H481",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25200",
        "label": "COGUA",
        "sourceCell": "D482",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76823",
        "label": "TORO",
        "sourceCell": "H482",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25214",
        "label": "COTA",
        "sourceCell": "D483",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76828",
        "label": "TRUJILLO",
        "sourceCell": "H483",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25224",
        "label": "CUCUNUBÁ",
        "sourceCell": "D484",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76834",
        "label": "TULUÁ",
        "sourceCell": "H484",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25245",
        "label": "EL COLEGIO",
        "sourceCell": "D485",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76845",
        "label": "ULLOA",
        "sourceCell": "H485",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25258",
        "label": "EL PEÑÓN",
        "sourceCell": "D486",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76863",
        "label": "VERSALLES",
        "sourceCell": "H486",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25260",
        "label": "EL ROSAL",
        "sourceCell": "D487",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76869",
        "label": "VIJES",
        "sourceCell": "H487",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25269",
        "label": "FACATATIVÁ",
        "sourceCell": "D488",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76890",
        "label": "YOTOCO",
        "sourceCell": "H488",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25279",
        "label": "FÓMEQUE",
        "sourceCell": "D489",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76892",
        "label": "YUMBO",
        "sourceCell": "H489",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25281",
        "label": "FOSCA",
        "sourceCell": "D490",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "76895",
        "label": "ZARZAL",
        "sourceCell": "H490",
        "note": "Source row pairs department 76 (Valle del Cauca)."
      },
      {
        "code": "25286",
        "label": "FUNZA",
        "sourceCell": "D491",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "81001",
        "label": "ARAUCA",
        "sourceCell": "H491",
        "note": "Source row pairs department 81 (Arauca)."
      },
      {
        "code": "25288",
        "label": "FÚQUENE",
        "sourceCell": "D492",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "81065",
        "label": "ARAUQUITA",
        "sourceCell": "H492",
        "note": "Source row pairs department 81 (Arauca)."
      },
      {
        "code": "25290",
        "label": "FUSAGASUGÁ",
        "sourceCell": "D493",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "81220",
        "label": "CRAVO NORTE",
        "sourceCell": "H493",
        "note": "Source row pairs department 81 (Arauca)."
      },
      {
        "code": "25293",
        "label": "GACHALÁ",
        "sourceCell": "D494",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "81300",
        "label": "FORTUL",
        "sourceCell": "H494",
        "note": "Source row pairs department 81 (Arauca)."
      },
      {
        "code": "25295",
        "label": "GACHANCIPÁ",
        "sourceCell": "D495",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "81591",
        "label": "PUERTO RONDÓN",
        "sourceCell": "H495",
        "note": "Source row pairs department 81 (Arauca)."
      },
      {
        "code": "25297",
        "label": "GACHETÁ",
        "sourceCell": "D496",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "81736",
        "label": "SARAVENA",
        "sourceCell": "H496",
        "note": "Source row pairs department 81 (Arauca)."
      },
      {
        "code": "25299",
        "label": "GAMA",
        "sourceCell": "D497",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "81794",
        "label": "TAME",
        "sourceCell": "H497",
        "note": "Source row pairs department 81 (Arauca)."
      },
      {
        "code": "25307",
        "label": "GIRARDOT",
        "sourceCell": "D498",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85001",
        "label": "YOPAL",
        "sourceCell": "H498",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25312",
        "label": "GRANADA",
        "sourceCell": "D499",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85010",
        "label": "AGUAZUL",
        "sourceCell": "H499",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25317",
        "label": "GUACHETÁ",
        "sourceCell": "D500",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85015",
        "label": "CHÁMEZA",
        "sourceCell": "H500",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25320",
        "label": "GUADUAS",
        "sourceCell": "D501",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85125",
        "label": "HATO COROZAL",
        "sourceCell": "H501",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25322",
        "label": "GUASCA",
        "sourceCell": "D502",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85136",
        "label": "LA SALINA",
        "sourceCell": "H502",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25324",
        "label": "GUATAQUÍ",
        "sourceCell": "D503",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85139",
        "label": "MANÍ",
        "sourceCell": "H503",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25326",
        "label": "GUATAVITA",
        "sourceCell": "D504",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85162",
        "label": "MONTERREY",
        "sourceCell": "H504",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25328",
        "label": "GUAYABAL DE SÍQUIMA",
        "sourceCell": "D505",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85225",
        "label": "NUNCHÍA",
        "sourceCell": "H505",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25335",
        "label": "GUAYABETAL",
        "sourceCell": "D506",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85230",
        "label": "OROCUÉ",
        "sourceCell": "H506",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25339",
        "label": "GUTIÉRREZ",
        "sourceCell": "D507",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85250",
        "label": "PAZ DE ARIPORO",
        "sourceCell": "H507",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25368",
        "label": "JERUSALÉN",
        "sourceCell": "D508",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85263",
        "label": "PORE",
        "sourceCell": "H508",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25372",
        "label": "JUNÍN",
        "sourceCell": "D509",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85279",
        "label": "RECETOR",
        "sourceCell": "H509",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25377",
        "label": "LA CALERA",
        "sourceCell": "D510",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85300",
        "label": "SABANALARGA",
        "sourceCell": "H510",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25386",
        "label": "LA MESA",
        "sourceCell": "D511",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85315",
        "label": "SÁCAMA",
        "sourceCell": "H511",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25394",
        "label": "LA PALMA",
        "sourceCell": "D512",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85325",
        "label": "SAN LUIS DE PALENQUE",
        "sourceCell": "H512",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25398",
        "label": "LA PEÑA",
        "sourceCell": "D513",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85400",
        "label": "TÁMARA",
        "sourceCell": "H513",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25402",
        "label": "LA VEGA",
        "sourceCell": "D514",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85410",
        "label": "TAURAMENA",
        "sourceCell": "H514",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25407",
        "label": "LENGUAZAQUE",
        "sourceCell": "D515",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85430",
        "label": "TRINIDAD",
        "sourceCell": "H515",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25426",
        "label": "MACHETÁ",
        "sourceCell": "D516",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "85440",
        "label": "VILLANUEVA",
        "sourceCell": "H516",
        "note": "Source row pairs department 85 (Casanare)."
      },
      {
        "code": "25430",
        "label": "MADRID",
        "sourceCell": "D517",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "86001",
        "label": "MOCOA",
        "sourceCell": "H517",
        "note": "Source row pairs department 86 (Putumayo)."
      },
      {
        "code": "25436",
        "label": "MANTA",
        "sourceCell": "D518",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "86219",
        "label": "COLÓN",
        "sourceCell": "H518",
        "note": "Source row pairs department 86 (Putumayo)."
      },
      {
        "code": "25438",
        "label": "MEDINA",
        "sourceCell": "D519",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "86320",
        "label": "ORITO",
        "sourceCell": "H519",
        "note": "Source row pairs department 86 (Putumayo)."
      },
      {
        "code": "25473",
        "label": "MOSQUERA",
        "sourceCell": "D520",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "86568",
        "label": "PUERTO ASÍS",
        "sourceCell": "H520",
        "note": "Source row pairs department 86 (Putumayo)."
      },
      {
        "code": "25483",
        "label": "NARIÑO",
        "sourceCell": "D521",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "86569",
        "label": "PUERTO CAICEDO",
        "sourceCell": "H521",
        "note": "Source row pairs department 86 (Putumayo)."
      },
      {
        "code": "25486",
        "label": "NEMOCÓN",
        "sourceCell": "D522",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "86571",
        "label": "PUERTO GUZMÁN",
        "sourceCell": "H522",
        "note": "Source row pairs department 86 (Putumayo)."
      },
      {
        "code": "25488",
        "label": "NILO",
        "sourceCell": "D523",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "86573",
        "label": "PUERTO LEGUÍZAMO",
        "sourceCell": "H523",
        "note": "Source row pairs department 86 (Putumayo)."
      },
      {
        "code": "25489",
        "label": "NIMAIMA",
        "sourceCell": "D524",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "86749",
        "label": "SIBUNDOY",
        "sourceCell": "H524",
        "note": "Source row pairs department 86 (Putumayo)."
      },
      {
        "code": "25491",
        "label": "NOCAIMA",
        "sourceCell": "D525",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "86755",
        "label": "SAN FRANCISCO",
        "sourceCell": "H525",
        "note": "Source row pairs department 86 (Putumayo)."
      },
      {
        "code": "25506",
        "label": "VENECIA",
        "sourceCell": "D526",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "86757",
        "label": "SAN MIGUEL",
        "sourceCell": "H526",
        "note": "Source row pairs department 86 (Putumayo)."
      },
      {
        "code": "25513",
        "label": "PACHO",
        "sourceCell": "D527",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "86760",
        "label": "SANTIAGO",
        "sourceCell": "H527",
        "note": "Source row pairs department 86 (Putumayo)."
      },
      {
        "code": "25518",
        "label": "PAIME",
        "sourceCell": "D528",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "86865",
        "label": "VALLE DEL GUAMUEZ",
        "sourceCell": "H528",
        "note": "Source row pairs department 86 (Putumayo)."
      },
      {
        "code": "25524",
        "label": "PANDI",
        "sourceCell": "D529",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "86885",
        "label": "VILLAGARZÓN",
        "sourceCell": "H529",
        "note": "Source row pairs department 86 (Putumayo)."
      },
      {
        "code": "25530",
        "label": "PARATEBUENO",
        "sourceCell": "D530",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "88001",
        "label": "SAN ANDRÉS",
        "sourceCell": "H530",
        "note": "Source row pairs department 88 (Archipiélago de San Andrés, Providencia y Santa Catalina)."
      },
      {
        "code": "25535",
        "label": "PASCA",
        "sourceCell": "D531",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "88564",
        "label": "PROVIDENCIA",
        "sourceCell": "H531",
        "note": "Source row pairs department 88 (Archipiélago de San Andrés, Providencia y Santa Catalina)."
      },
      {
        "code": "25572",
        "label": "PUERTO SALGAR",
        "sourceCell": "D532",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "91001",
        "label": "LETICIA",
        "sourceCell": "H532",
        "note": "Source row pairs department 91 (Amazonas)."
      },
      {
        "code": "25580",
        "label": "PULÍ",
        "sourceCell": "D533",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "91263",
        "label": "EL ENCANTO",
        "sourceCell": "H533",
        "note": "Source row pairs department 91 (Amazonas)."
      },
      {
        "code": "25592",
        "label": "QUEBRADANEGRA",
        "sourceCell": "D534",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "91405",
        "label": "LA CHORRERA",
        "sourceCell": "H534",
        "note": "Source row pairs department 91 (Amazonas)."
      },
      {
        "code": "25594",
        "label": "QUETAME",
        "sourceCell": "D535",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "91407",
        "label": "LA PEDRERA",
        "sourceCell": "H535",
        "note": "Source row pairs department 91 (Amazonas)."
      },
      {
        "code": "25596",
        "label": "QUIPILE",
        "sourceCell": "D536",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "91430",
        "label": "LA VICTORIA",
        "sourceCell": "H536",
        "note": "Source row pairs department 91 (Amazonas)."
      },
      {
        "code": "25599",
        "label": "APULO",
        "sourceCell": "D537",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "91460",
        "label": "MIRITÍ – PARANÁ",
        "sourceCell": "H537",
        "note": "Source row pairs department 91 (Amazonas)."
      },
      {
        "code": "25612",
        "label": "RICAURTE",
        "sourceCell": "D538",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "91530",
        "label": "PUERTO ALEGRÍA",
        "sourceCell": "H538",
        "note": "Source row pairs department 91 (Amazonas)."
      },
      {
        "code": "25645",
        "label": "SAN ANTONIO DEL TEQUENDAMA",
        "sourceCell": "D539",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "91536",
        "label": "PUERTO ARICA",
        "sourceCell": "H539",
        "note": "Source row pairs department 91 (Amazonas)."
      },
      {
        "code": "25649",
        "label": "SAN BERNARDO",
        "sourceCell": "D540",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "91540",
        "label": "PUERTO NARIÑO",
        "sourceCell": "H540",
        "note": "Source row pairs department 91 (Amazonas)."
      },
      {
        "code": "25653",
        "label": "SAN CAYETANO",
        "sourceCell": "D541",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "91669",
        "label": "PUERTO SANTANDER",
        "sourceCell": "H541",
        "note": "Source row pairs department 91 (Amazonas)."
      },
      {
        "code": "25658",
        "label": "SAN FRANCISCO",
        "sourceCell": "D542",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "91798",
        "label": "TARAPACÁ",
        "sourceCell": "H542",
        "note": "Source row pairs department 91 (Amazonas)."
      },
      {
        "code": "25662",
        "label": "SAN JUAN DE RIOSECO",
        "sourceCell": "D543",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "94001",
        "label": "INÍRIDA",
        "sourceCell": "H543",
        "note": "Source row pairs department 94 (Guainía)."
      },
      {
        "code": "25718",
        "label": "SASAIMA",
        "sourceCell": "D544",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "94343",
        "label": "BARRANCOMINAS",
        "sourceCell": "H544",
        "note": "Source row pairs department 94 (Guainía)."
      },
      {
        "code": "25736",
        "label": "SESQUILÉ",
        "sourceCell": "D545",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "94663",
        "label": "MAPIRIPANA",
        "sourceCell": "H545",
        "note": "Source row pairs department 94 (Guainía)."
      },
      {
        "code": "25740",
        "label": "SIBATÉ",
        "sourceCell": "D546",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "94883",
        "label": "SAN FELIPE",
        "sourceCell": "H546",
        "note": "Source row pairs department 94 (Guainía)."
      },
      {
        "code": "25743",
        "label": "SILVANIA",
        "sourceCell": "D547",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "94884",
        "label": "PUERTO COLOMBIA",
        "sourceCell": "H547",
        "note": "Source row pairs department 94 (Guainía)."
      },
      {
        "code": "25745",
        "label": "SIMIJACA",
        "sourceCell": "D548",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "94885",
        "label": "LA GUADALUPE",
        "sourceCell": "H548",
        "note": "Source row pairs department 94 (Guainía)."
      },
      {
        "code": "25754",
        "label": "SOACHA",
        "sourceCell": "D549",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "94886",
        "label": "CACAHUAL",
        "sourceCell": "H549",
        "note": "Source row pairs department 94 (Guainía)."
      },
      {
        "code": "25758",
        "label": "SOPÓ",
        "sourceCell": "D550",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "94887",
        "label": "PANA PANA",
        "sourceCell": "H550",
        "note": "Source row pairs department 94 (Guainía)."
      },
      {
        "code": "25769",
        "label": "SUBACHOQUE",
        "sourceCell": "D551",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "94888",
        "label": "MORICHAL NUEVO",
        "sourceCell": "H551",
        "note": "Source row pairs department 94 (Guainía)."
      },
      {
        "code": "25772",
        "label": "SUESCA",
        "sourceCell": "D552",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "95001",
        "label": "SAN JOSÉ DEL GUAVIARE",
        "sourceCell": "H552",
        "note": "Source row pairs department 95 (Guaviare)."
      },
      {
        "code": "25777",
        "label": "SUPATÁ",
        "sourceCell": "D553",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "95015",
        "label": "CALAMAR",
        "sourceCell": "H553",
        "note": "Source row pairs department 95 (Guaviare)."
      },
      {
        "code": "25779",
        "label": "SUSA",
        "sourceCell": "D554",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "95025",
        "label": "EL RETORNO",
        "sourceCell": "H554",
        "note": "Source row pairs department 95 (Guaviare)."
      },
      {
        "code": "25781",
        "label": "SUTATAUSA",
        "sourceCell": "D555",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "95200",
        "label": "MIRAFLORES",
        "sourceCell": "H555",
        "note": "Source row pairs department 95 (Guaviare)."
      },
      {
        "code": "25785",
        "label": "TABIO",
        "sourceCell": "D556",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "97001",
        "label": "MITÚ",
        "sourceCell": "H556",
        "note": "Source row pairs department 97 (Vaupés)."
      },
      {
        "code": "25793",
        "label": "TAUSA",
        "sourceCell": "D557",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "97161",
        "label": "CARURÚ",
        "sourceCell": "H557",
        "note": "Source row pairs department 97 (Vaupés)."
      },
      {
        "code": "25797",
        "label": "TENA",
        "sourceCell": "D558",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "97511",
        "label": "PACOA",
        "sourceCell": "H558",
        "note": "Source row pairs department 97 (Vaupés)."
      },
      {
        "code": "25799",
        "label": "TENJO",
        "sourceCell": "D559",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "97666",
        "label": "TARAIRA",
        "sourceCell": "H559",
        "note": "Source row pairs department 97 (Vaupés)."
      },
      {
        "code": "25805",
        "label": "TIBACUY",
        "sourceCell": "D560",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "97777",
        "label": "PAPUNAHUA",
        "sourceCell": "H560",
        "note": "Source row pairs department 97 (Vaupés)."
      },
      {
        "code": "25807",
        "label": "TIBIRITA",
        "sourceCell": "D561",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "97889",
        "label": "YAVARATÉ",
        "sourceCell": "H561",
        "note": "Source row pairs department 97 (Vaupés)."
      },
      {
        "code": "25815",
        "label": "TOCAIMA",
        "sourceCell": "D562",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "99001",
        "label": "PUERTO CARREÑO",
        "sourceCell": "H562",
        "note": "Source row pairs department 99 (Vichada)."
      },
      {
        "code": "25817",
        "label": "TOCANCIPÁ",
        "sourceCell": "D563",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "99524",
        "label": "LA PRIMAVERA",
        "sourceCell": "H563",
        "note": "Source row pairs department 99 (Vichada)."
      },
      {
        "code": "25823",
        "label": "TOPAIPÍ",
        "sourceCell": "D564",
        "note": "Source row pairs department 25 (Cundinamarca)."
      },
      {
        "code": "99624",
        "label": "SANTA ROSALÍA",
        "sourceCell": "H564",
        "note": "Source row pairs department 99 (Vichada)."
      },
      {
        "code": "99773",
        "label": "CUMARIBO",
        "sourceCell": "H565",
        "note": "Source row pairs department 99 (Vichada)."
      },
      {
        "code": "27086",
        "label": "BÉLEN DE BAJIRA",
        "sourceCell": "H566",
        "note": "Source row pairs department None (Chocó)."
      },
      {
        "code": "27493",
        "label": "NUEVO BÉLEN DE BAJIRA",
        "sourceCell": "H567",
        "note": "Source row pairs department None (Chocó)."
      }
    ]
  },
  "unitOfMeasure": {
    "sourceWorkbookPath": "Anexo técnico/Tablas referenciadas/13.3.6 Unidades de Cantidad @unitCode.xlsx",
    "sourceWorkbookSha256": "64600b5f43e79b80e41f1b23f2f906e316b47e2aa8325a24f0fcbfc962656770",
    "worksheet": "Hoja1",
    "catalogVersion": null,
    "validFrom": null,
    "controlChangeEvidence": "El control de cambios inspeccionado no establece versión individual ni vigencia efectiva para esta tabla. Los códigos duplicados de origen se conservaron por separado.",
    "controlChangeRow": 16,
    "controlChangeLabel": "13.3.6 Unidades de Cantidad @unitCode",
    "authorityReference": "Anexo Técnico FEV 1.9 §13.2.8.6 (cbc:InvoicedQuantity/@unitCode; tabla 13.3.6); §18.3 (las tablas de la Caja pueden modificarse y sus cambios se documentan en 1.1 Control de Cambios). La fila 16 identifica la tabla, pero no acredita una versión individual ni una fecha efectiva.",
    "entries": [
      {
        "code": "4",
        "label": "spray pequeño",
        "sourceCell": "B3",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BIL",
        "label": "trillón de dólares",
        "sourceCell": "D3"
      },
      {
        "code": "HUR",
        "label": "Hora",
        "sourceCell": "F3"
      },
      {
        "code": "5",
        "label": "Levantar",
        "sourceCell": "B4",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BJ",
        "label": "Cangilón",
        "sourceCell": "D4"
      },
      {
        "code": "HY",
        "label": "cien yardas",
        "sourceCell": "F4"
      },
      {
        "code": "8",
        "label": "Lote calor",
        "sourceCell": "B5",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BK",
        "label": "Cesta",
        "sourceCell": "D5"
      },
      {
        "code": "IA",
        "label": "pulgada libra",
        "sourceCell": "F5"
      },
      {
        "code": "10",
        "label": "Grupo",
        "sourceCell": "B6",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BL",
        "label": "Bala",
        "sourceCell": "D6"
      },
      {
        "code": "IC",
        "label": "contar por pulgada",
        "sourceCell": "F6"
      },
      {
        "code": "11",
        "label": "Equipar",
        "sourceCell": "B7",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BLD",
        "label": "barril seco",
        "sourceCell": "D7"
      },
      {
        "code": "IE",
        "label": "persona",
        "sourceCell": "F7"
      },
      {
        "code": "13",
        "label": "Ración",
        "sourceCell": "B8",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BLL",
        "label": "barril (EE. UU.) (petróleo, etc.)",
        "sourceCell": "D8"
      },
      {
        "code": "IF",
        "label": "pulgadas de agua",
        "sourceCell": "F8"
      },
      {
        "code": "14",
        "label": "Disparo",
        "sourceCell": "B9",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BO",
        "label": "botella",
        "sourceCell": "D9"
      },
      {
        "code": "II",
        "label": "columna pulgada",
        "sourceCell": "F9"
      },
      {
        "code": "15",
        "label": "Palo",
        "sourceCell": "B10",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BP",
        "label": "cien pies de tabla",
        "sourceCell": "D10"
      },
      {
        "code": "IL",
        "label": "pulgada por minuto",
        "sourceCell": "F10"
      },
      {
        "code": "16",
        "label": "tambor de ciento quince kg",
        "sourceCell": "B11",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BQL",
        "label": "becquerel",
        "sourceCell": "D11"
      },
      {
        "code": "IM",
        "label": "impresión",
        "sourceCell": "F11"
      },
      {
        "code": "17",
        "label": "tambor de cien libras",
        "sourceCell": "B12",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BR",
        "label": "bar",
        "sourceCell": "D12"
      },
      {
        "code": "INH",
        "label": "pulgada",
        "sourceCell": "F12"
      },
      {
        "code": "18",
        "label": "tambor de cincuenta y cinco galones (US)",
        "sourceCell": "B13",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BT",
        "label": "tornillo",
        "sourceCell": "D13"
      },
      {
        "code": "INK",
        "label": "pulgada cuadrada",
        "sourceCell": "F13"
      },
      {
        "code": "19",
        "label": "camión cisterna",
        "sourceCell": "B14",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BTU",
        "label": "Unidad Térmica Británica",
        "sourceCell": "D14"
      },
      {
        "code": "INQ",
        "label": "pulgada en cubos",
        "sourceCell": "F14"
      },
      {
        "code": "20",
        "label": "contenedor de veinte pies",
        "sourceCell": "B15",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BUA",
        "label": "bushel (EE. UU.)",
        "sourceCell": "D15"
      },
      {
        "code": "IP",
        "label": "póliza de seguros",
        "sourceCell": "F15"
      },
      {
        "code": "21",
        "label": "contenedor de cuarenta pies",
        "sourceCell": "B16",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BUI",
        "label": "bushel (Reino Unido)",
        "sourceCell": "D16"
      },
      {
        "code": "IT",
        "label": "conteo por centímetro",
        "sourceCell": "F16"
      },
      {
        "code": "22",
        "label": "decilitro por gramo",
        "sourceCell": "B17",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BW",
        "label": "peso base",
        "sourceCell": "D17"
      },
      {
        "code": "IU",
        "label": "pulgada por segundo (velocidad lineal)",
        "sourceCell": "F17"
      },
      {
        "code": "23",
        "label": "gramo por centímetro cúbico",
        "sourceCell": "B18",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BX",
        "label": "caja",
        "sourceCell": "D18"
      },
      {
        "code": "IV",
        "label": "pulgada por segundo al cuadrado (aceleración)",
        "sourceCell": "F18"
      },
      {
        "code": "24",
        "label": "libra teórica",
        "sourceCell": "B19",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "BZ",
        "label": "millones de BTUs",
        "sourceCell": "D19"
      },
      {
        "code": "J2",
        "label": "julios por kilogramo",
        "sourceCell": "F19"
      },
      {
        "code": "25",
        "label": "gramo por centímetro cuadrado",
        "sourceCell": "B20",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C0",
        "label": "llamada",
        "sourceCell": "D20"
      },
      {
        "code": "JB",
        "label": "jumbo",
        "sourceCell": "F20"
      },
      {
        "code": "26",
        "label": "tonelada real",
        "sourceCell": "B21",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C1",
        "label": "producto compuesto libra (peso total)",
        "sourceCell": "D21"
      },
      {
        "code": "JE",
        "label": "joule por kelvin",
        "sourceCell": "F21"
      },
      {
        "code": "27",
        "label": "tonelada teórica",
        "sourceCell": "B22",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C10",
        "label": "millifarad",
        "sourceCell": "D22"
      },
      {
        "code": "JG",
        "label": "jarra",
        "sourceCell": "F22"
      },
      {
        "code": "28",
        "label": "kilogramo por metro cuadrado",
        "sourceCell": "B23",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C11",
        "label": "miligal",
        "sourceCell": "D23"
      },
      {
        "code": "JK",
        "label": "megajulio por kilogramo",
        "sourceCell": "F23"
      },
      {
        "code": "29",
        "label": "libra por mil pies cuadrados",
        "sourceCell": "B24",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C12",
        "label": "miligramo por metro",
        "sourceCell": "D24"
      },
      {
        "code": "JM",
        "label": "megajulio por metro cúbico",
        "sourceCell": "F24"
      },
      {
        "code": "30",
        "label": "Día de potencia del caballo por tonelada métrica seca al aire.",
        "sourceCell": "B25",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C13",
        "label": "miligray",
        "sourceCell": "D25"
      },
      {
        "code": "JO",
        "label": "articulación",
        "sourceCell": "F25"
      },
      {
        "code": "31",
        "label": "coger peso",
        "sourceCell": "B26",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C14",
        "label": "milihenry",
        "sourceCell": "D26"
      },
      {
        "code": "JOU",
        "label": "joule",
        "sourceCell": "F26"
      },
      {
        "code": "32",
        "label": "kilogramo por aire seco tonelada métrica",
        "sourceCell": "B27",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C15",
        "label": "milijoule",
        "sourceCell": "D27"
      },
      {
        "code": "JR",
        "label": "tarro",
        "sourceCell": "F27"
      },
      {
        "code": "33",
        "label": "kilopascales metros cuadrados por gramo",
        "sourceCell": "B28",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C16",
        "label": "milímetro por segundo",
        "sourceCell": "D28"
      },
      {
        "code": "K1",
        "label": "demanda de kilovatios",
        "sourceCell": "F28"
      },
      {
        "code": "34",
        "label": "kilopascales por milímetro",
        "sourceCell": "B29",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C17",
        "label": "milímetro cuadrado por segundo",
        "sourceCell": "D29"
      },
      {
        "code": "K2",
        "label": "kilovoltios amperios reactivos de demanda",
        "sourceCell": "F29"
      },
      {
        "code": "35",
        "label": "mililitros por centímetro cuadrado segundo",
        "sourceCell": "B30",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C18",
        "label": "milimol",
        "sourceCell": "D30"
      },
      {
        "code": "K3",
        "label": "kilovoltio amperio hora reactiva",
        "sourceCell": "F30"
      },
      {
        "code": "36",
        "label": "pies cúbicos por minuto por pie cuadrado",
        "sourceCell": "B31",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C19",
        "label": "mol por kilogramo",
        "sourceCell": "D31"
      },
      {
        "code": "K5",
        "label": "amperios kilovoltios (reactivos)",
        "sourceCell": "F31"
      },
      {
        "code": "37",
        "label": "onza por pie cuadrado",
        "sourceCell": "B32",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C2",
        "label": "carset",
        "sourceCell": "D32"
      },
      {
        "code": "K6",
        "label": "kilolitro",
        "sourceCell": "F32"
      },
      {
        "code": "38",
        "label": "onzas por pie cuadrado por 0,01 pulgadas",
        "sourceCell": "B33",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C20",
        "label": "millinewton",
        "sourceCell": "D33"
      },
      {
        "code": "KA",
        "label": "pastel",
        "sourceCell": "F33"
      },
      {
        "code": "40",
        "label": "mililitro por segundo",
        "sourceCell": "B34",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C22",
        "label": "millinewton por metro",
        "sourceCell": "D34"
      },
      {
        "code": "KB",
        "label": "kilocharacter",
        "sourceCell": "F34"
      },
      {
        "code": "41",
        "label": "mililitro por minuto",
        "sourceCell": "B35",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C23",
        "label": "medidor de miliohm",
        "sourceCell": "D35"
      },
      {
        "code": "KBA",
        "label": "kilobar",
        "sourceCell": "F35"
      },
      {
        "code": "43",
        "label": "bolsa súper a granel",
        "sourceCell": "B36",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C24",
        "label": "segundo milipascal",
        "sourceCell": "D36"
      },
      {
        "code": "KD",
        "label": "kilogramo decimal",
        "sourceCell": "F36"
      },
      {
        "code": "44",
        "label": "bolsa a granel de quinientos kg",
        "sourceCell": "B37",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C25",
        "label": "miliradian",
        "sourceCell": "D37"
      },
      {
        "code": "KEL",
        "label": "kelvin",
        "sourceCell": "F37"
      },
      {
        "code": "45",
        "label": "bolsa a granel de trescientos kg",
        "sourceCell": "B38",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C26",
        "label": "milisegundo",
        "sourceCell": "D38"
      },
      {
        "code": "KF",
        "label": "kilopacket",
        "sourceCell": "F38"
      },
      {
        "code": "46",
        "label": "bolsa a granel de cincuenta libras",
        "sourceCell": "B39",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C27",
        "label": "milisiemens",
        "sourceCell": "D39"
      },
      {
        "code": "KG",
        "label": "barrilete",
        "sourceCell": "F39"
      },
      {
        "code": "47",
        "label": "bolsa de cincuenta libras",
        "sourceCell": "B40",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C28",
        "label": "milisievert",
        "sourceCell": "D40"
      },
      {
        "code": "KGM",
        "label": "kilogramo",
        "sourceCell": "F40"
      },
      {
        "code": "48",
        "label": "carga de automóviles a granel",
        "sourceCell": "B41",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C29",
        "label": "millitesla",
        "sourceCell": "D41"
      },
      {
        "code": "KGS",
        "label": "kilogramo por segundo",
        "sourceCell": "F41"
      },
      {
        "code": "53",
        "label": "kilogramos teóricos",
        "sourceCell": "B42",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C3",
        "label": "microvoltios por metro",
        "sourceCell": "D42"
      },
      {
        "code": "KHZ",
        "label": "kilohercio",
        "sourceCell": "F42"
      },
      {
        "code": "54",
        "label": "tonelada teórica",
        "sourceCell": "B43",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C30",
        "label": "milivoltios por metro",
        "sourceCell": "D43"
      },
      {
        "code": "KI",
        "label": "Kilogramo por milímetro de ancho",
        "sourceCell": "F43"
      },
      {
        "code": "56",
        "label": "Sitas",
        "sourceCell": "B44",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C31",
        "label": "milivatios",
        "sourceCell": "D44"
      },
      {
        "code": "KJ",
        "label": "kilosegmento",
        "sourceCell": "F44"
      },
      {
        "code": "57",
        "label": "Malla",
        "sourceCell": "B45",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C32",
        "label": "milivatios por metro cuadrado",
        "sourceCell": "D45"
      },
      {
        "code": "KJO",
        "label": "kilojoule",
        "sourceCell": "F45"
      },
      {
        "code": "58",
        "label": "kilogramo neto",
        "sourceCell": "B46",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C33",
        "label": "milliweber",
        "sourceCell": "D46"
      },
      {
        "code": "KL",
        "label": "kilogramo por metro",
        "sourceCell": "F46"
      },
      {
        "code": "59",
        "label": "parte por millón",
        "sourceCell": "B47",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C34",
        "label": "Topo",
        "sourceCell": "D47"
      },
      {
        "code": "KMH",
        "label": "kilómetro por hora",
        "sourceCell": "F47"
      },
      {
        "code": "60",
        "label": "porcentaje de peso",
        "sourceCell": "B48",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C35",
        "label": "mol por decímetro cúbico",
        "sourceCell": "D48"
      },
      {
        "code": "KMK",
        "label": "kilometro cuadrado",
        "sourceCell": "F48"
      },
      {
        "code": "61",
        "label": "parte por billón (US)",
        "sourceCell": "B49",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C36",
        "label": "mol por metro cúbico",
        "sourceCell": "D49"
      },
      {
        "code": "KMQ",
        "label": "kilogramo por metro cúbico",
        "sourceCell": "F49"
      },
      {
        "code": "62",
        "label": "porcentaje por 1000 horas",
        "sourceCell": "B50",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C38",
        "label": "mol por litro",
        "sourceCell": "D50"
      },
      {
        "code": "KNI",
        "label": "kilogramo de nitrógeno",
        "sourceCell": "F50"
      },
      {
        "code": "63",
        "label": "tasa de fracaso en el tiempo",
        "sourceCell": "B51",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C39",
        "label": "Nanoampere",
        "sourceCell": "D51"
      },
      {
        "code": "KNS",
        "label": "kilogramo de sustancia nombrada",
        "sourceCell": "F51"
      },
      {
        "code": "64",
        "label": "libra por pulgada cuadrada, calibre",
        "sourceCell": "B52",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C4",
        "label": "partido de carga",
        "sourceCell": "D52"
      },
      {
        "code": "KNT",
        "label": "nudo",
        "sourceCell": "F52"
      },
      {
        "code": "66",
        "label": "Oersted",
        "sourceCell": "B53",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C40",
        "label": "nanocoulomb",
        "sourceCell": "D53"
      },
      {
        "code": "KO",
        "label": "Milliequivalencia de potasa cáustica por gramo de producto.",
        "sourceCell": "F53"
      },
      {
        "code": "69",
        "label": "prueba de escala específica",
        "sourceCell": "B54",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C41",
        "label": "nanofarad",
        "sourceCell": "D54"
      },
      {
        "code": "KPA",
        "label": "kilopascal",
        "sourceCell": "F54"
      },
      {
        "code": "71",
        "label": "voltio amperio por libra",
        "sourceCell": "B55",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C42",
        "label": "nanofarad por metro",
        "sourceCell": "D55"
      },
      {
        "code": "KPH",
        "label": "kilogramo de hidróxido de potasio (potasa cáustica)",
        "sourceCell": "F55"
      },
      {
        "code": "72",
        "label": "vatio por libra",
        "sourceCell": "B56",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C43",
        "label": "nanohenry",
        "sourceCell": "D56"
      },
      {
        "code": "KPO",
        "label": "kilogramo de óxido de potasio",
        "sourceCell": "F56"
      },
      {
        "code": "73",
        "label": "amperio tum por centímetro",
        "sourceCell": "B57",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C44",
        "label": "nanohenry por metro",
        "sourceCell": "D57"
      },
      {
        "code": "KPP",
        "label": "kilogramo de pentóxido de fósforo (anhídrido fosfórico)",
        "sourceCell": "F57"
      },
      {
        "code": "74",
        "label": "Milipascal",
        "sourceCell": "B58",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C45",
        "label": "nanometro",
        "sourceCell": "D58"
      },
      {
        "code": "KR",
        "label": "KilorÃ¶ntgen",
        "sourceCell": "F58"
      },
      {
        "code": "76",
        "label": "Gauss",
        "sourceCell": "B59",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C46",
        "label": "medidor de nanoohm",
        "sourceCell": "D59"
      },
      {
        "code": "KS",
        "label": "mil libras por pulgada cuadrada",
        "sourceCell": "F59"
      },
      {
        "code": "77",
        "label": "mili pulgadas",
        "sourceCell": "B60",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C47",
        "label": "nanosegundo",
        "sourceCell": "D60"
      },
      {
        "code": "KSD",
        "label": "kilogramo de sustancia 90% seca",
        "sourceCell": "F60"
      },
      {
        "code": "78",
        "label": "Kilogauss",
        "sourceCell": "B61",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C48",
        "label": "nanotesla",
        "sourceCell": "D61"
      },
      {
        "code": "KSH",
        "label": "kilogramo de hidróxido de sodio (soda cáustica)",
        "sourceCell": "F61"
      },
      {
        "code": "80",
        "label": "libras por pulgada cuadrada absoluta",
        "sourceCell": "B62",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C49",
        "label": "nanovatio",
        "sourceCell": "D62"
      },
      {
        "code": "KT",
        "label": "equipo",
        "sourceCell": "F62"
      },
      {
        "code": "81",
        "label": "Enrique",
        "sourceCell": "B63",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C5",
        "label": "costo",
        "sourceCell": "D63"
      },
      {
        "code": "KTM",
        "label": "kilómetro",
        "sourceCell": "F63"
      },
      {
        "code": "84",
        "label": "kilopound por pulgada cuadrada",
        "sourceCell": "B64",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C50",
        "label": "neper",
        "sourceCell": "D64"
      },
      {
        "code": "KTN",
        "label": "kilotonne",
        "sourceCell": "F64"
      },
      {
        "code": "85",
        "label": "fuerza libra pie",
        "sourceCell": "B65",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C51",
        "label": "neper por segundo",
        "sourceCell": "D65"
      },
      {
        "code": "KUR",
        "label": "kilogramo de uranio",
        "sourceCell": "F65"
      },
      {
        "code": "87",
        "label": "libra por pie cúbico",
        "sourceCell": "B66",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C52",
        "label": "picometro",
        "sourceCell": "D66"
      },
      {
        "code": "KVA",
        "label": "kilovoltio – ampere",
        "sourceCell": "F66"
      },
      {
        "code": "89",
        "label": "Equilibrio",
        "sourceCell": "B67",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C53",
        "label": "metro de newton segundo",
        "sourceCell": "D67"
      },
      {
        "code": "KVR",
        "label": "kilovar",
        "sourceCell": "F67"
      },
      {
        "code": "90",
        "label": "Saybold segundo universal",
        "sourceCell": "B68",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C54",
        "label": "newton metro cuadrado kilogramo cuadrado",
        "sourceCell": "D68"
      },
      {
        "code": "KVT",
        "label": "kilovoltio",
        "sourceCell": "F68"
      },
      {
        "code": "91",
        "label": "Alimenta",
        "sourceCell": "B69",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C55",
        "label": "newton por metro cuadrado",
        "sourceCell": "D69"
      },
      {
        "code": "KW",
        "label": "kilogramos por milímetro",
        "sourceCell": "F69"
      },
      {
        "code": "92",
        "label": "calorías por centímetro cúbico",
        "sourceCell": "B70",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C56",
        "label": "newton por milímetro cuadrado",
        "sourceCell": "D70"
      },
      {
        "code": "KWH",
        "label": "kilovatios hora",
        "sourceCell": "F70"
      },
      {
        "code": "93",
        "label": "calorías por gramo",
        "sourceCell": "B71",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C57",
        "label": "newton segundo",
        "sourceCell": "D71"
      },
      {
        "code": "KWT",
        "label": "kilovatio",
        "sourceCell": "F71"
      },
      {
        "code": "94",
        "label": "Unidad",
        "sourceCell": "B72",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C58",
        "label": "newton segundo por metro",
        "sourceCell": "D72"
      },
      {
        "code": "KX",
        "label": "mililitro por kilogramo",
        "sourceCell": "F72"
      },
      {
        "code": "95",
        "label": "veinte mil galones (US) de carros",
        "sourceCell": "B73",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C59",
        "label": "octava",
        "sourceCell": "D73"
      },
      {
        "code": "L2",
        "label": "litro por minuto",
        "sourceCell": "F73"
      },
      {
        "code": "96",
        "label": "diez mil galones (US) de carros",
        "sourceCell": "B74",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C6",
        "label": "célula",
        "sourceCell": "D74"
      },
      {
        "code": "LA",
        "label": "libra por pulgada cúbica",
        "sourceCell": "F74"
      },
      {
        "code": "97",
        "label": "tambor de diez kg",
        "sourceCell": "B75",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C60",
        "label": "ohm centímetro",
        "sourceCell": "D75"
      },
      {
        "code": "LBR",
        "label": "libra",
        "sourceCell": "F75"
      },
      {
        "code": "98",
        "label": "tambor de quince kg",
        "sourceCell": "B76",
        "note": "Source code cell is numeric with General format; preserved without padding or normalization."
      },
      {
        "code": "C61",
        "label": "ohm metro",
        "sourceCell": "D76"
      },
      {
        "code": "LBT",
        "label": "libra troy",
        "sourceCell": "F76"
      },
      {
        "code": "1ª",
        "label": "milla de coche",
        "sourceCell": "B77"
      },
      {
        "code": "C62",
        "label": "uno",
        "sourceCell": "D77"
      },
      {
        "code": "LC",
        "label": "centímetro lineal",
        "sourceCell": "F77"
      },
      {
        "code": "1B",
        "label": "recuento de coches",
        "sourceCell": "B78"
      },
      {
        "code": "C63",
        "label": "parsec",
        "sourceCell": "D78"
      },
      {
        "code": "LD",
        "label": "litro por día",
        "sourceCell": "F78"
      },
      {
        "code": "1C",
        "label": "recuento de locomotoras",
        "sourceCell": "B79"
      },
      {
        "code": "C64",
        "label": "pascal por kelvin",
        "sourceCell": "D79"
      },
      {
        "code": "LE",
        "label": "lite",
        "sourceCell": "F79"
      },
      {
        "code": "1D",
        "label": "recuento de cabos",
        "sourceCell": "B80"
      },
      {
        "code": "C65",
        "label": "segundo pascal",
        "sourceCell": "D80"
      },
      {
        "code": "LEF",
        "label": "hoja",
        "sourceCell": "F80"
      },
      {
        "code": "1E",
        "label": "carro vacio",
        "sourceCell": "B81"
      },
      {
        "code": "C66",
        "label": "segundo pascal por metro cúbico",
        "sourceCell": "D81"
      },
      {
        "code": "LF",
        "label": "pie lineal",
        "sourceCell": "F81"
      },
      {
        "code": "1F",
        "label": "millas de tren",
        "sourceCell": "B82"
      },
      {
        "code": "C67",
        "label": "segundo pascal por metro",
        "sourceCell": "D82"
      },
      {
        "code": "LH",
        "label": "hora de trabajo",
        "sourceCell": "F82"
      },
      {
        "code": "1G",
        "label": "uso de combustible galón (US)",
        "sourceCell": "B83"
      },
      {
        "code": "C68",
        "label": "petajoule",
        "sourceCell": "D83"
      },
      {
        "code": "LI",
        "label": "pulgada lineal",
        "sourceCell": "F83"
      },
      {
        "code": "1H",
        "label": "milla del caboose",
        "sourceCell": "B84"
      },
      {
        "code": "C69",
        "label": "telefono",
        "sourceCell": "D84"
      },
      {
        "code": "LJ",
        "label": "spray grande",
        "sourceCell": "F84"
      },
      {
        "code": "1I",
        "label": "tipo de interés fijo",
        "sourceCell": "B85"
      },
      {
        "code": "C7",
        "label": "centipoise",
        "sourceCell": "D85"
      },
      {
        "code": "LK",
        "label": "enlazar",
        "sourceCell": "F85"
      },
      {
        "code": "1J",
        "label": "tonelada milla",
        "sourceCell": "B86"
      },
      {
        "code": "C70",
        "label": "picoampere",
        "sourceCell": "D86"
      },
      {
        "code": "LM",
        "label": "metro lineal",
        "sourceCell": "F86"
      },
      {
        "code": "1K",
        "label": "milla locomotora",
        "sourceCell": "B87"
      },
      {
        "code": "C71",
        "label": "picocoulomb",
        "sourceCell": "D87"
      },
      {
        "code": "LN",
        "label": "longitud",
        "sourceCell": "F87"
      },
      {
        "code": "1L",
        "label": "recuento total de coches",
        "sourceCell": "B88"
      },
      {
        "code": "C72",
        "label": "picofarad por metro",
        "sourceCell": "D88"
      },
      {
        "code": "LO",
        "label": "mucho",
        "sourceCell": "F88"
      },
      {
        "code": "1M",
        "label": "milla de coche total",
        "sourceCell": "B89"
      },
      {
        "code": "C73",
        "label": "picohenry",
        "sourceCell": "D89"
      },
      {
        "code": "LP",
        "label": "libra liquida",
        "sourceCell": "F89"
      },
      {
        "code": "1X",
        "label": "cuarto de milla",
        "sourceCell": "B90"
      },
      {
        "code": "C75",
        "label": "picowatt",
        "sourceCell": "D90"
      },
      {
        "code": "LPA",
        "label": "litro de alcohol puro",
        "sourceCell": "F90"
      },
      {
        "code": "2ª",
        "label": "radianes por segundo",
        "sourceCell": "B91"
      },
      {
        "code": "C76",
        "label": "picowatt por metro cuadrado",
        "sourceCell": "D91"
      },
      {
        "code": "LR",
        "label": "capa",
        "sourceCell": "F91"
      },
      {
        "code": "2B",
        "label": "radianes por segundo al cuadrado",
        "sourceCell": "B92"
      },
      {
        "code": "C77",
        "label": "medidor de libras",
        "sourceCell": "D92"
      },
      {
        "code": "LS",
        "label": "Suma global",
        "sourceCell": "F92"
      },
      {
        "code": "2C",
        "label": "Röntgen",
        "sourceCell": "B93"
      },
      {
        "code": "C78",
        "label": "fuerza de libra",
        "sourceCell": "D93"
      },
      {
        "code": "LTN",
        "label": "ton (Reino Unido) o longton (EE. UU.)",
        "sourceCell": "F93"
      },
      {
        "code": "2I",
        "label": "Unidad térmica británica por hora.",
        "sourceCell": "B94"
      },
      {
        "code": "C8",
        "label": "Millicoulomb por kilogramo",
        "sourceCell": "D94"
      },
      {
        "code": "LTR",
        "label": "litro",
        "sourceCell": "F94"
      },
      {
        "code": "2J",
        "label": "centímetro cúbico por segundo",
        "sourceCell": "B95"
      },
      {
        "code": "C80",
        "label": "rad",
        "sourceCell": "D95"
      },
      {
        "code": "LUM",
        "label": "lumen",
        "sourceCell": "F95"
      },
      {
        "code": "2K",
        "label": "pie cúbico por hora",
        "sourceCell": "B96"
      },
      {
        "code": "C81",
        "label": "radián",
        "sourceCell": "D96"
      },
      {
        "code": "LUX",
        "label": "lux",
        "sourceCell": "F96"
      },
      {
        "code": "2L",
        "label": "pie cúbico por minuto",
        "sourceCell": "B97"
      },
      {
        "code": "C82",
        "label": "medidor de radianes al cuadrado por mol",
        "sourceCell": "D97"
      },
      {
        "code": "LX",
        "label": "yarda lineal por libra",
        "sourceCell": "F97"
      },
      {
        "code": "2M",
        "label": "centímetro por segundo",
        "sourceCell": "B98"
      },
      {
        "code": "C83",
        "label": "medidor de radianes al cuadrado por kilogramo",
        "sourceCell": "D98"
      },
      {
        "code": "LY",
        "label": "yarda lineal",
        "sourceCell": "F98"
      },
      {
        "code": "2N",
        "label": "Decibel",
        "sourceCell": "B99"
      },
      {
        "code": "C84",
        "label": "radian por metro",
        "sourceCell": "D99"
      },
      {
        "code": "M0",
        "label": "cinta magnética",
        "sourceCell": "F99"
      },
      {
        "code": "2P",
        "label": "Kilobyte",
        "sourceCell": "B100"
      },
      {
        "code": "C85",
        "label": "â € ngstr recíproco “m",
        "sourceCell": "D100"
      },
      {
        "code": "M1",
        "label": "miligramos por litro",
        "sourceCell": "F100"
      },
      {
        "code": "2Q",
        "label": "Kilobecquerel",
        "sourceCell": "B101"
      },
      {
        "code": "C86",
        "label": "metro cúbico recíproco",
        "sourceCell": "D101"
      },
      {
        "code": "M4",
        "label": "valor monetario",
        "sourceCell": "F101"
      },
      {
        "code": "2R",
        "label": "Kilocurie",
        "sourceCell": "B102"
      },
      {
        "code": "C87",
        "label": "metro cúbico recíproco por segundo",
        "sourceCell": "D102"
      },
      {
        "code": "M5",
        "label": "microcurie",
        "sourceCell": "F102"
      },
      {
        "code": "2U",
        "label": "Megagramo",
        "sourceCell": "B103"
      },
      {
        "code": "C88",
        "label": "voltios de electrones recíprocos por metro cúbico",
        "sourceCell": "D103"
      },
      {
        "code": "M7",
        "label": "micropulgada",
        "sourceCell": "F103"
      },
      {
        "code": "2V",
        "label": "megagramo por hora",
        "sourceCell": "B104"
      },
      {
        "code": "C89",
        "label": "Henry Recíproco",
        "sourceCell": "D104"
      },
      {
        "code": "M9",
        "label": "millones de Btu por 1000 pies cúbicos",
        "sourceCell": "F104"
      },
      {
        "code": "2W",
        "label": "compartimiento",
        "sourceCell": "B105"
      },
      {
        "code": "C9",
        "label": "grupo de bobina",
        "sourceCell": "D105"
      },
      {
        "code": "MA",
        "label": "máquina por unidad",
        "sourceCell": "F105"
      },
      {
        "code": "2X",
        "label": "metro por minuto",
        "sourceCell": "B106"
      },
      {
        "code": "C90",
        "label": "Joule recíproco por metro cúbico",
        "sourceCell": "D106"
      },
      {
        "code": "MAL",
        "label": "mega litro",
        "sourceCell": "F106"
      },
      {
        "code": "2Y",
        "label": "Milliröntgen",
        "sourceCell": "B107"
      },
      {
        "code": "C91",
        "label": "kelvin recíproco o kelvin al poder menos uno",
        "sourceCell": "D107"
      },
      {
        "code": "MAM",
        "label": "megametro",
        "sourceCell": "F107"
      },
      {
        "code": "2Z",
        "label": "Milivoltios",
        "sourceCell": "B108"
      },
      {
        "code": "C92",
        "label": "medidor recíproco",
        "sourceCell": "D108"
      },
      {
        "code": "MAW",
        "label": "megavatio",
        "sourceCell": "F108"
      },
      {
        "code": "3B",
        "label": "Megajulio",
        "sourceCell": "B109"
      },
      {
        "code": "C93",
        "label": "metro cuadrado recíproco",
        "sourceCell": "D109"
      },
      {
        "code": "MBE",
        "label": "mil equivalentes de ladrillo estándar",
        "sourceCell": "F109"
      },
      {
        "code": "3C",
        "label": "Manmonth",
        "sourceCell": "B110"
      },
      {
        "code": "C94",
        "label": "minuto recíproco",
        "sourceCell": "D110"
      },
      {
        "code": "MBF",
        "label": "mil pies de tabla",
        "sourceCell": "F110"
      },
      {
        "code": "3E",
        "label": "libra por libra de producto",
        "sourceCell": "B111"
      },
      {
        "code": "C95",
        "label": "mole recíproco",
        "sourceCell": "D111"
      },
      {
        "code": "MBR",
        "label": "milibar",
        "sourceCell": "F111"
      },
      {
        "code": "3G",
        "label": "libra por pieza de producto",
        "sourceCell": "B112"
      },
      {
        "code": "C96",
        "label": "Pascal recíproco o pascal a la potencia menos uno.",
        "sourceCell": "D112"
      },
      {
        "code": "MC",
        "label": "microgramo",
        "sourceCell": "F112"
      },
      {
        "code": "3H",
        "label": "kilogramo por kilogramo de producto",
        "sourceCell": "B113"
      },
      {
        "code": "C97",
        "label": "segundo recíproco",
        "sourceCell": "D113"
      },
      {
        "code": "MCU",
        "label": "milicurie",
        "sourceCell": "F113"
      },
      {
        "code": "3I",
        "label": "kilogramo por pieza de producto",
        "sourceCell": "B114"
      },
      {
        "code": "C98",
        "label": "segundo recíproco por metro cúbico",
        "sourceCell": "D114"
      },
      {
        "code": "MD",
        "label": "aire seco tonelada métrica",
        "sourceCell": "F114"
      },
      {
        "code": "4ª",
        "label": "Bobina",
        "sourceCell": "B115"
      },
      {
        "code": "C99",
        "label": "segundo recíproco por metro cuadrado",
        "sourceCell": "D115"
      },
      {
        "code": "MF",
        "label": "miligramo por pie cuadrado por lado",
        "sourceCell": "F115"
      },
      {
        "code": "4B",
        "label": "Gorra",
        "sourceCell": "B116"
      },
      {
        "code": "CA",
        "label": "Caja",
        "sourceCell": "D116"
      },
      {
        "code": "MG",
        "label": "miligramo",
        "sourceCell": "F116"
      },
      {
        "code": "4C",
        "label": "Centistokes",
        "sourceCell": "B117"
      },
      {
        "code": "CCT",
        "label": "Capacidad de carga en toneladas métricas.",
        "sourceCell": "D117"
      },
      {
        "code": "MHZ",
        "label": "megahercio",
        "sourceCell": "F117"
      },
      {
        "code": "4E",
        "label": "paquete de veinte",
        "sourceCell": "B118"
      },
      {
        "code": "CDL",
        "label": "candela",
        "sourceCell": "D118"
      },
      {
        "code": "MIK",
        "label": "milla cuadrada",
        "sourceCell": "F118"
      },
      {
        "code": "4G",
        "label": "Microlitro",
        "sourceCell": "B119"
      },
      {
        "code": "CEL",
        "label": "grado Celsius",
        "sourceCell": "D119"
      },
      {
        "code": "MIL",
        "label": "mil",
        "sourceCell": "F119"
      },
      {
        "code": "4H",
        "label": "Micrómetro",
        "sourceCell": "B120"
      },
      {
        "code": "CEN",
        "label": "cien",
        "sourceCell": "D120"
      },
      {
        "code": "MIN",
        "label": "minuto",
        "sourceCell": "F120"
      },
      {
        "code": "4K",
        "label": "Miliamperio",
        "sourceCell": "B121"
      },
      {
        "code": "CG",
        "label": "tarjeta",
        "sourceCell": "D121"
      },
      {
        "code": "MIO",
        "label": "millón",
        "sourceCell": "F121"
      },
      {
        "code": "4L",
        "label": "Megabyte",
        "sourceCell": "B122"
      },
      {
        "code": "CGM",
        "label": "centigramo",
        "sourceCell": "D122"
      },
      {
        "code": "MIU",
        "label": "millones de unidades internacionales",
        "sourceCell": "F122"
      },
      {
        "code": "4M",
        "label": "miligramo por hora",
        "sourceCell": "B123"
      },
      {
        "code": "CH",
        "label": "envase",
        "sourceCell": "D123"
      },
      {
        "code": "MK",
        "label": "miligramo por pulgada cuadrada",
        "sourceCell": "F123"
      },
      {
        "code": "4N",
        "label": "megabecquerel",
        "sourceCell": "B124"
      },
      {
        "code": "CJ",
        "label": "cono",
        "sourceCell": "D124"
      },
      {
        "code": "MLD",
        "label": "mil millones",
        "sourceCell": "F124"
      },
      {
        "code": "4º",
        "label": "Microfarad",
        "sourceCell": "B125"
      },
      {
        "code": "CK",
        "label": "conector",
        "sourceCell": "D125"
      },
      {
        "code": "MLT",
        "label": "mililitro",
        "sourceCell": "F125"
      },
      {
        "code": "4P",
        "label": "newton por metro",
        "sourceCell": "B126"
      },
      {
        "code": "CKG",
        "label": "Coulomb por kilogramo",
        "sourceCell": "D126"
      },
      {
        "code": "MMK",
        "label": "milímetro cuadrado",
        "sourceCell": "F126"
      },
      {
        "code": "4Q",
        "label": "onza pulgada",
        "sourceCell": "B127"
      },
      {
        "code": "CL",
        "label": "bobina",
        "sourceCell": "D127"
      },
      {
        "code": "MMQ",
        "label": "milímetro cúbico",
        "sourceCell": "F127"
      },
      {
        "code": "4R",
        "label": "pie onza",
        "sourceCell": "B128"
      },
      {
        "code": "CLF",
        "label": "cientos de licencia",
        "sourceCell": "D128"
      },
      {
        "code": "MMT",
        "label": "milímetro",
        "sourceCell": "F128"
      },
      {
        "code": "4T",
        "label": "Picofarad",
        "sourceCell": "B129"
      },
      {
        "code": "CLT",
        "label": "centilitro",
        "sourceCell": "D129"
      },
      {
        "code": "LUN",
        "label": "mes",
        "sourceCell": "F129"
      },
      {
        "code": "4U",
        "label": "libra por hora",
        "sourceCell": "B130"
      },
      {
        "code": "CMK",
        "label": "centímetro cuadrado",
        "sourceCell": "D130"
      },
      {
        "code": "MPA",
        "label": "megapascal",
        "sourceCell": "F130"
      },
      {
        "code": "4W",
        "label": "tonelada (US) por hora",
        "sourceCell": "B131"
      },
      {
        "code": "CMQ",
        "label": "centímetro cúbico",
        "sourceCell": "D131"
      },
      {
        "code": "MQ",
        "label": "mil metros",
        "sourceCell": "F131"
      },
      {
        "code": "4X",
        "label": "kilolitro por hora",
        "sourceCell": "B132"
      },
      {
        "code": "CMT",
        "label": "centímetro",
        "sourceCell": "D132"
      },
      {
        "code": "MQH",
        "label": "metro cúbico por hora",
        "sourceCell": "F132"
      },
      {
        "code": "5ª",
        "label": "barril por minuto",
        "sourceCell": "B133"
      },
      {
        "code": "CNP",
        "label": "paquete de cien",
        "sourceCell": "D133"
      },
      {
        "code": "MQS",
        "label": "metro cúbico por segundo",
        "sourceCell": "F133"
      },
      {
        "code": "5B",
        "label": "Lote",
        "sourceCell": "B134"
      },
      {
        "code": "CNT",
        "label": "Cental (Reino Unido)",
        "sourceCell": "D134"
      },
      {
        "code": "MSK",
        "label": "metro por segundo al cuadrado",
        "sourceCell": "F134"
      },
      {
        "code": "5C",
        "label": "galón (US) por mil",
        "sourceCell": "B135"
      },
      {
        "code": "CO",
        "label": "garrafón",
        "sourceCell": "D135"
      },
      {
        "code": "MT",
        "label": "estera",
        "sourceCell": "F135"
      },
      {
        "code": "5E",
        "label": "MMSCF / día",
        "sourceCell": "B136"
      },
      {
        "code": "COU",
        "label": "culombio",
        "sourceCell": "D136"
      },
      {
        "code": "MTK",
        "label": "metro cuadrado",
        "sourceCell": "F136"
      },
      {
        "code": "5F",
        "label": "libras por mil",
        "sourceCell": "B137"
      },
      {
        "code": "CQ",
        "label": "cartucho",
        "sourceCell": "D137"
      },
      {
        "code": "MTQ",
        "label": "Metro cúbico",
        "sourceCell": "F137"
      },
      {
        "code": "5G",
        "label": "Bomba",
        "sourceCell": "B138"
      },
      {
        "code": "CR",
        "label": "caja",
        "sourceCell": "D138"
      },
      {
        "code": "MTR",
        "label": "metro",
        "sourceCell": "F138"
      },
      {
        "code": "5H",
        "label": "Escenario",
        "sourceCell": "B139"
      },
      {
        "code": "CS",
        "label": "caso",
        "sourceCell": "D139"
      },
      {
        "code": "MTS",
        "label": "metro por segundo",
        "sourceCell": "F139"
      },
      {
        "code": "5I",
        "label": "pie cúbico estándar",
        "sourceCell": "B140"
      },
      {
        "code": "CT",
        "label": "caja de cartón",
        "sourceCell": "D140"
      },
      {
        "code": "MV",
        "label": "número de mults",
        "sourceCell": "F140"
      },
      {
        "code": "5J",
        "label": "potencia hidráulica de caballos",
        "sourceCell": "B141"
      },
      {
        "code": "CTM",
        "label": "quilate métrico",
        "sourceCell": "D141"
      },
      {
        "code": "MVA",
        "label": "megavolt – ampere",
        "sourceCell": "F141"
      },
      {
        "code": "5K",
        "label": "contar por minuto",
        "sourceCell": "B142"
      },
      {
        "code": "CU",
        "label": "vaso",
        "sourceCell": "D142"
      },
      {
        "code": "MWH",
        "label": "megavatios hora (1000 kW.h)",
        "sourceCell": "F142"
      },
      {
        "code": "5P",
        "label": "nivel sísmico",
        "sourceCell": "B143"
      },
      {
        "code": "CUR",
        "label": "curie",
        "sourceCell": "D143"
      },
      {
        "code": "N1",
        "label": "calorías de la pluma",
        "sourceCell": "F143"
      },
      {
        "code": "5Q",
        "label": "nfor sismica",
        "sourceCell": "B144"
      },
      {
        "code": "CV",
        "label": "cubrir",
        "sourceCell": "D144"
      },
      {
        "code": "N2",
        "label": "número de líneas",
        "sourceCell": "F144"
      },
      {
        "code": "A1",
        "label": "15 calorías C",
        "sourceCell": "B145"
      },
      {
        "code": "CWA",
        "label": "cien libras (quintales) / cien pesos (US)",
        "sourceCell": "D145"
      },
      {
        "code": "N3",
        "label": "punto de impresión",
        "sourceCell": "F145"
      },
      {
        "code": "A10",
        "label": "amperio metro cuadrado por joule segundo",
        "sourceCell": "B146"
      },
      {
        "code": "CWI",
        "label": "cien pesos (Reino Unido)",
        "sourceCell": "D146"
      },
      {
        "code": "NA",
        "label": "miligramo por kilogramo",
        "sourceCell": "F146"
      },
      {
        "code": "A11",
        "label": "Ã ¥ ngström",
        "sourceCell": "B147"
      },
      {
        "code": "CY",
        "label": "cilindro",
        "sourceCell": "D147"
      },
      {
        "code": "NAR",
        "label": "número de artículos",
        "sourceCell": "F147"
      },
      {
        "code": "A12",
        "label": "unidad astronómica",
        "sourceCell": "B148"
      },
      {
        "code": "CZ",
        "label": "combo",
        "sourceCell": "D148"
      },
      {
        "code": "NB",
        "label": "barcaza",
        "sourceCell": "F148"
      },
      {
        "code": "A13",
        "label": "Attojoule",
        "sourceCell": "B149"
      },
      {
        "code": "D1",
        "label": "segundo recíproco por esteradiano",
        "sourceCell": "D149"
      },
      {
        "code": "NBB",
        "label": "número de bobinas",
        "sourceCell": "F149"
      },
      {
        "code": "A14",
        "label": "Granero",
        "sourceCell": "B150"
      },
      {
        "code": "D10",
        "label": "siemens por metro",
        "sourceCell": "D150"
      },
      {
        "code": "NC",
        "label": "coche",
        "sourceCell": "F150"
      },
      {
        "code": "A15",
        "label": "granero por electrón voltio",
        "sourceCell": "B151"
      },
      {
        "code": "D12",
        "label": "siemens metro cuadrado por mol",
        "sourceCell": "D151"
      },
      {
        "code": "NCL",
        "label": "número de celdas",
        "sourceCell": "F151"
      },
      {
        "code": "A16",
        "label": "granero por voltio de electrones esteradiano,",
        "sourceCell": "B152"
      },
      {
        "code": "D13",
        "label": "sievert",
        "sourceCell": "D152"
      },
      {
        "code": "ND",
        "label": "barril neto",
        "sourceCell": "F152"
      },
      {
        "code": "A17",
        "label": "granero por sterdian",
        "sourceCell": "B153"
      },
      {
        "code": "D14",
        "label": "mil yardas lineales",
        "sourceCell": "D153"
      },
      {
        "code": "NE",
        "label": "litro neto",
        "sourceCell": "F153"
      },
      {
        "code": "A18",
        "label": "becquerel por kilogramo",
        "sourceCell": "B154"
      },
      {
        "code": "D15",
        "label": "sone",
        "sourceCell": "D154"
      },
      {
        "code": "NEW",
        "label": "newton",
        "sourceCell": "F154"
      },
      {
        "code": "A19",
        "label": "becquerel por metro cúbico",
        "sourceCell": "B155"
      },
      {
        "code": "D16",
        "label": "centímetro cuadrado por ergio",
        "sourceCell": "D155"
      },
      {
        "code": "NF",
        "label": "mensaje",
        "sourceCell": "F155"
      },
      {
        "code": "A2",
        "label": "amperio por centímetro",
        "sourceCell": "B156"
      },
      {
        "code": "D17",
        "label": "centímetro cuadrado por erg esterlina",
        "sourceCell": "D156"
      },
      {
        "code": "NG",
        "label": "galón neto (nosotros)",
        "sourceCell": "F156"
      },
      {
        "code": "A20",
        "label": "Unidad térmica británica por segundo pie cuadrado grado Rankin",
        "sourceCell": "B157"
      },
      {
        "code": "D18",
        "label": "metro kelvin",
        "sourceCell": "D157"
      },
      {
        "code": "NH",
        "label": "hora del mensaje",
        "sourceCell": "F157"
      },
      {
        "code": "A21",
        "label": "Unidad térmica británica por libra grado Rankin",
        "sourceCell": "B158"
      },
      {
        "code": "D19",
        "label": "kelvin metro cuadrado por vatio",
        "sourceCell": "D158"
      },
      {
        "code": "NI",
        "label": "galón imperial neto",
        "sourceCell": "F158"
      },
      {
        "code": "A22",
        "label": "Unidad térmica británica por segundo pie grado Rankin",
        "sourceCell": "B159"
      },
      {
        "code": "D2",
        "label": "segundo recíproco por metros cuadrados esteradianos",
        "sourceCell": "D159"
      },
      {
        "code": "NIU",
        "label": "número de unidades internacionales",
        "sourceCell": "F159"
      },
      {
        "code": "A23",
        "label": "Unidad térmica británica por hora pie cuadrado grado Rankin",
        "sourceCell": "B160"
      },
      {
        "code": "D20",
        "label": "metro cuadrado por julio",
        "sourceCell": "D160"
      },
      {
        "code": "NJ",
        "label": "número de pantallas",
        "sourceCell": "F160"
      },
      {
        "code": "A24",
        "label": "candela por metro cuadrado",
        "sourceCell": "B161"
      },
      {
        "code": "D21",
        "label": "metro cuadrado por kilogramo",
        "sourceCell": "D161"
      },
      {
        "code": "NL",
        "label": "carga",
        "sourceCell": "F161"
      },
      {
        "code": "A25",
        "label": "cheval vapeur",
        "sourceCell": "B162"
      },
      {
        "code": "D22",
        "label": "metro cuadrado por mol",
        "sourceCell": "D162"
      },
      {
        "code": "MNI",
        "label": "milla nautica",
        "sourceCell": "F162"
      },
      {
        "code": "A26",
        "label": "medidor de culombio",
        "sourceCell": "B163"
      },
      {
        "code": "D23",
        "label": "pluma gramo (proteína)",
        "sourceCell": "D163"
      },
      {
        "code": "NMP",
        "label": "número de paquetes",
        "sourceCell": "F163"
      },
      {
        "code": "A27",
        "label": "medidor de culombio al cuadrado por voltio",
        "sourceCell": "B164"
      },
      {
        "code": "D24",
        "label": "metro cuadrado por esterilizador",
        "sourceCell": "D164"
      },
      {
        "code": "NN",
        "label": "entrenar",
        "sourceCell": "F164"
      },
      {
        "code": "A28",
        "label": "Coulomb por centímetro cúbico",
        "sourceCell": "B165"
      },
      {
        "code": "D25",
        "label": "metro cuadrado por julios esteradianos",
        "sourceCell": "D165"
      },
      {
        "code": "NPL",
        "label": "número de parcelas",
        "sourceCell": "F165"
      },
      {
        "code": "A29",
        "label": "Coulomb por metro cúbico",
        "sourceCell": "B166"
      },
      {
        "code": "D26",
        "label": "metro cuadrado por voltio segundo",
        "sourceCell": "D166"
      },
      {
        "code": "NPR",
        "label": "número de pares",
        "sourceCell": "F166"
      },
      {
        "code": "A3",
        "label": "amperio por milímetro",
        "sourceCell": "B167"
      },
      {
        "code": "D27",
        "label": "esteradiano",
        "sourceCell": "D167"
      },
      {
        "code": "TNP",
        "label": "número de partes",
        "sourceCell": "F167"
      },
      {
        "code": "A30",
        "label": "Coulomb por milímetro cúbico",
        "sourceCell": "B168"
      },
      {
        "code": "D28",
        "label": "sifón",
        "sourceCell": "D168"
      },
      {
        "code": "NQ",
        "label": "mho",
        "sourceCell": "F168"
      },
      {
        "code": "A31",
        "label": "Coulomb por kilogramo segundo",
        "sourceCell": "B169"
      },
      {
        "code": "D29",
        "label": "terahercios",
        "sourceCell": "D169"
      },
      {
        "code": "NR",
        "label": "micromho",
        "sourceCell": "F169"
      },
      {
        "code": "A32",
        "label": "Coulomb por mol",
        "sourceCell": "B170"
      },
      {
        "code": "D30",
        "label": "terajulio",
        "sourceCell": "D170"
      },
      {
        "code": "NRL",
        "label": "número de rollos",
        "sourceCell": "F170"
      },
      {
        "code": "A33",
        "label": "Coulomb por centímetro cuadrado",
        "sourceCell": "B171"
      },
      {
        "code": "D31",
        "label": "teravatio",
        "sourceCell": "D171"
      },
      {
        "code": "NT",
        "label": "tonelada neta",
        "sourceCell": "F171"
      },
      {
        "code": "A34",
        "label": "Coulomb por metro cuadrado",
        "sourceCell": "B172"
      },
      {
        "code": "D32",
        "label": "hora de teravatio",
        "sourceCell": "D172"
      },
      {
        "code": "NTT",
        "label": "registro neto de toneladas",
        "sourceCell": "F172"
      },
      {
        "code": "A35",
        "label": "Coulomb por milímetro cuadrado",
        "sourceCell": "B173"
      },
      {
        "code": "D33",
        "label": "tesla",
        "sourceCell": "D173"
      },
      {
        "code": "NU",
        "label": "medidor de newton",
        "sourceCell": "F173"
      },
      {
        "code": "A36",
        "label": "centímetro cúbico por mol",
        "sourceCell": "B174"
      },
      {
        "code": "D34",
        "label": "Texas",
        "sourceCell": "D174"
      },
      {
        "code": "NV",
        "label": "vehículo",
        "sourceCell": "F174"
      },
      {
        "code": "A37",
        "label": "nformaci cúbico por mol",
        "sourceCell": "B175"
      },
      {
        "code": "D35",
        "label": "caloría termoquímica",
        "sourceCell": "D175"
      },
      {
        "code": "NX",
        "label": "parte por mil",
        "sourceCell": "F175"
      },
      {
        "code": "A38",
        "label": "metro cúbico por coulomb",
        "sourceCell": "B176"
      },
      {
        "code": "D37",
        "label": "caloría termoquímica por gramo kelvin",
        "sourceCell": "D176"
      },
      {
        "code": "NY",
        "label": "libra por aire seco tonelada métrica",
        "sourceCell": "F176"
      },
      {
        "code": "A39",
        "label": "metro cúbico por kilogramo",
        "sourceCell": "B177"
      },
      {
        "code": "D38",
        "label": "calorías termoquímicas por segundo centímetro kelvin",
        "sourceCell": "D177"
      },
      {
        "code": "OA",
        "label": "panel",
        "sourceCell": "F177"
      },
      {
        "code": "A4",
        "label": "amperio por centímetro cuadrado",
        "sourceCell": "B178"
      },
      {
        "code": "D39",
        "label": "calorías termoquímicas por segundo centímetro cuadrado kelvin",
        "sourceCell": "D178"
      },
      {
        "code": "OHM",
        "label": "ohm",
        "sourceCell": "F178"
      },
      {
        "code": "A40",
        "label": "metro cúbico por mol",
        "sourceCell": "B179"
      },
      {
        "code": "D40",
        "label": "mil litros",
        "sourceCell": "D179"
      },
      {
        "code": "EN",
        "label": "onza por yarda cuadrada",
        "sourceCell": "F179"
      },
      {
        "code": "A41",
        "label": "amperio por metro cuadrado",
        "sourceCell": "B180"
      },
      {
        "code": "D41",
        "label": "tonelada por metro cúbico",
        "sourceCell": "D180"
      },
      {
        "code": "ONZ",
        "label": "onza",
        "sourceCell": "F180"
      },
      {
        "code": "A42",
        "label": "curie por kilogramo",
        "sourceCell": "B181"
      },
      {
        "code": "D42",
        "label": "año tropical",
        "sourceCell": "D181"
      },
      {
        "code": "OP",
        "label": "Dos paquetes",
        "sourceCell": "F181"
      },
      {
        "code": "A43",
        "label": "tonelaje de peso muerto",
        "sourceCell": "B182"
      },
      {
        "code": "D43",
        "label": "unidad de masa atómica unificada",
        "sourceCell": "D182"
      },
      {
        "code": "OT",
        "label": "hora extra",
        "sourceCell": "F182"
      },
      {
        "code": "A44",
        "label": "Decalitro",
        "sourceCell": "B183"
      },
      {
        "code": "D44",
        "label": "var",
        "sourceCell": "D183"
      },
      {
        "code": "ONZ",
        "label": "onza av",
        "sourceCell": "F183"
      },
      {
        "code": "A45",
        "label": "Decámetro",
        "sourceCell": "B184"
      },
      {
        "code": "D45",
        "label": "voltios al cuadrado por kelvin al cuadrado",
        "sourceCell": "D184"
      },
      {
        "code": "OZA",
        "label": "onza líquida (US)",
        "sourceCell": "F184"
      },
      {
        "code": "A47",
        "label": "Decitex",
        "sourceCell": "B185"
      },
      {
        "code": "D46",
        "label": "voltio – amperio",
        "sourceCell": "D185"
      },
      {
        "code": "OZI",
        "label": "onza líquida (Reino Unido)",
        "sourceCell": "F185"
      },
      {
        "code": "A48",
        "label": "grado Rankin",
        "sourceCell": "B186"
      },
      {
        "code": "D47",
        "label": "voltio por centímetro",
        "sourceCell": "D186"
      },
      {
        "code": "P0",
        "label": "pagina – electronica",
        "sourceCell": "F186"
      },
      {
        "code": "A49",
        "label": "Negador",
        "sourceCell": "B187"
      },
      {
        "code": "D48",
        "label": "voltio por kelvin",
        "sourceCell": "D187"
      },
      {
        "code": "P1",
        "label": "por ciento",
        "sourceCell": "F187"
      },
      {
        "code": "A5",
        "label": "amperio metro cuadrado",
        "sourceCell": "B188"
      },
      {
        "code": "D49",
        "label": "milivoltios por kelvin",
        "sourceCell": "D188"
      },
      {
        "code": "P2",
        "label": "libra por pie",
        "sourceCell": "F188"
      },
      {
        "code": "A50",
        "label": "dyn segundo por centímetro cúbico",
        "sourceCell": "B189"
      },
      {
        "code": "D5",
        "label": "kilogramo por centímetro cuadrado",
        "sourceCell": "D189"
      },
      {
        "code": "P3",
        "label": "paquete de tres",
        "sourceCell": "F189"
      },
      {
        "code": "A51",
        "label": "dina segundo por centímetro",
        "sourceCell": "B190"
      },
      {
        "code": "D50",
        "label": "voltios por metro",
        "sourceCell": "D190"
      },
      {
        "code": "P4",
        "label": "paquete de cuatro",
        "sourceCell": "F190"
      },
      {
        "code": "A52",
        "label": "dina segundo por centímetro al quinto",
        "sourceCell": "B191"
      },
      {
        "code": "D51",
        "label": "voltios por milímetro",
        "sourceCell": "D191"
      },
      {
        "code": "P5",
        "label": "paquete de cinco",
        "sourceCell": "F191"
      },
      {
        "code": "A53",
        "label": "Electronvolt",
        "sourceCell": "B192"
      },
      {
        "code": "D52",
        "label": "vatios por kelvin",
        "sourceCell": "D192"
      },
      {
        "code": "P6",
        "label": "paquete de seis",
        "sourceCell": "F192"
      },
      {
        "code": "A54",
        "label": "electronvoltio por metro",
        "sourceCell": "B193"
      },
      {
        "code": "D53",
        "label": "vatios por metro kelvin",
        "sourceCell": "D193"
      },
      {
        "code": "P7",
        "label": "paquete de siete",
        "sourceCell": "F193"
      },
      {
        "code": "A55",
        "label": "metro electronvolt cuadrado",
        "sourceCell": "B194"
      },
      {
        "code": "D54",
        "label": "vatios por metro cuadrado",
        "sourceCell": "D194"
      },
      {
        "code": "P8",
        "label": "paquete de ocho",
        "sourceCell": "F194"
      },
      {
        "code": "A56",
        "label": "electronvoltio de metro cuadrado por kilogramo",
        "sourceCell": "B195"
      },
      {
        "code": "D55",
        "label": "vatios por metro cuadrado kelvin",
        "sourceCell": "D195"
      },
      {
        "code": "P9",
        "label": "paquete de nueve",
        "sourceCell": "F195"
      },
      {
        "code": "A57",
        "label": "Ergio",
        "sourceCell": "B196"
      },
      {
        "code": "D56",
        "label": "vatios por metro cuadrado de kelvin a la cuarta potencia",
        "sourceCell": "D196"
      },
      {
        "code": "PA",
        "label": "paquete",
        "sourceCell": "F196"
      },
      {
        "code": "A58",
        "label": "erg por centímetro",
        "sourceCell": "B197"
      },
      {
        "code": "D57",
        "label": "vatios por steradian",
        "sourceCell": "D197"
      },
      {
        "code": "PAL",
        "label": "pascal",
        "sourceCell": "F197"
      },
      {
        "code": "A6",
        "label": "amperio por metro cuadrado kelvin al cuadrado",
        "sourceCell": "B198"
      },
      {
        "code": "D58",
        "label": "vatios por metro cuadrado esterlino",
        "sourceCell": "D198"
      },
      {
        "code": "PB",
        "label": "par de pulgadas",
        "sourceCell": "F198"
      },
      {
        "code": "A60",
        "label": "erg por centímetro cúbico",
        "sourceCell": "B199"
      },
      {
        "code": "D59",
        "label": "weber por metro",
        "sourceCell": "D199"
      },
      {
        "code": "PD",
        "label": "almohadilla",
        "sourceCell": "F199"
      },
      {
        "code": "A61",
        "label": "erg por gramo",
        "sourceCell": "B200"
      },
      {
        "code": "D6",
        "label": "röntgen por segundo",
        "sourceCell": "D200"
      },
      {
        "code": "PE",
        "label": "equivalente en libras",
        "sourceCell": "F200"
      },
      {
        "code": "A62",
        "label": "erg por gramo de segundo",
        "sourceCell": "B201"
      },
      {
        "code": "D60",
        "label": "weber por milímetro",
        "sourceCell": "D201"
      },
      {
        "code": "PF",
        "label": "palet (ascensor)",
        "sourceCell": "F201"
      },
      {
        "code": "A63",
        "label": "erg por segundo",
        "sourceCell": "B202"
      },
      {
        "code": "D61",
        "label": "minuto",
        "sourceCell": "D202"
      },
      {
        "code": "PG",
        "label": "plato",
        "sourceCell": "F202"
      },
      {
        "code": "A64",
        "label": "erg por segundo centímetro cuadrado",
        "sourceCell": "B203"
      },
      {
        "code": "D62",
        "label": "segundo",
        "sourceCell": "D203"
      },
      {
        "code": "PGL",
        "label": "galón de prueba",
        "sourceCell": "F203"
      },
      {
        "code": "A65",
        "label": "erg por centímetro cuadrado segundo",
        "sourceCell": "B204"
      },
      {
        "code": "D63",
        "label": "libro",
        "sourceCell": "D204"
      },
      {
        "code": "Pi",
        "label": "tono",
        "sourceCell": "F204"
      },
      {
        "code": "A66",
        "label": "erg centímetro cuadrado",
        "sourceCell": "B205"
      },
      {
        "code": "D64",
        "label": "bloquear",
        "sourceCell": "D205"
      },
      {
        "code": "PK",
        "label": "paquete",
        "sourceCell": "F205"
      },
      {
        "code": "A67",
        "label": "ergímetro cuadrado por gramo",
        "sourceCell": "B206"
      },
      {
        "code": "D65",
        "label": "redondo",
        "sourceCell": "D206"
      },
      {
        "code": "PL",
        "label": "cubo",
        "sourceCell": "F206"
      },
      {
        "code": "A68",
        "label": "Exajulio",
        "sourceCell": "B207"
      },
      {
        "code": "D66",
        "label": "casete",
        "sourceCell": "D207"
      },
      {
        "code": "PM",
        "label": "porcentaje de libra",
        "sourceCell": "F207"
      },
      {
        "code": "A69",
        "label": "faradio por metro",
        "sourceCell": "B208"
      },
      {
        "code": "D67",
        "label": "dólar por hora",
        "sourceCell": "D208"
      },
      {
        "code": "PN",
        "label": "libra neta",
        "sourceCell": "F208"
      },
      {
        "code": "A7",
        "label": "amperio por milímetro cuadrado",
        "sourceCell": "B209"
      },
      {
        "code": "D69",
        "label": "pulgada a la cuarta potencia",
        "sourceCell": "D209"
      },
      {
        "code": "PO",
        "label": "libra por pulgada de longitud",
        "sourceCell": "F209"
      },
      {
        "code": "A70",
        "label": "Femtojoule",
        "sourceCell": "B210"
      },
      {
        "code": "D7",
        "label": "Sandwich",
        "sourceCell": "D210"
      },
      {
        "code": "PQ",
        "label": "página por pulgada",
        "sourceCell": "F210"
      },
      {
        "code": "A71",
        "label": "Femtometro",
        "sourceCell": "B211"
      },
      {
        "code": "D70",
        "label": "Tabla Internacional (IT) caloría",
        "sourceCell": "D211"
      },
      {
        "code": "PR",
        "label": "par",
        "sourceCell": "F211"
      },
      {
        "code": "A73",
        "label": "pie por segundo al cuadrado",
        "sourceCell": "B212"
      },
      {
        "code": "D71",
        "label": "Tabla Internacional (IT) calorías por segundo centímetro kelvin",
        "sourceCell": "D212"
      },
      {
        "code": "PD",
        "label": "fuerza de libra por pulgada cuadrada",
        "sourceCell": "F212"
      },
      {
        "code": "A74",
        "label": "pie-fuerza de la libra por segundo",
        "sourceCell": "B213"
      },
      {
        "code": "D72",
        "label": "Tabla Internacional (IT) calorías por segundo centímetro cuadrado kelvin",
        "sourceCell": "D213"
      },
      {
        "code": "PT",
        "label": "pinta",
        "sourceCell": "F213"
      },
      {
        "code": "A75",
        "label": "tonelada de carga",
        "sourceCell": "B214"
      },
      {
        "code": "D73",
        "label": "joule metro cuadrado",
        "sourceCell": "D214"
      },
      {
        "code": "PTD",
        "label": "pinta seca",
        "sourceCell": "F214"
      },
      {
        "code": "A76",
        "label": "Galón",
        "sourceCell": "B215"
      },
      {
        "code": "D74",
        "label": "kilogramo por mol",
        "sourceCell": "D215"
      },
      {
        "code": "PTI",
        "label": "pinta (Reino Unido)",
        "sourceCell": "F215"
      },
      {
        "code": "A77",
        "label": "Unidad de desplazamiento CGS gaussiana",
        "sourceCell": "B216"
      },
      {
        "code": "D75",
        "label": "Tabla Internacional (IT) calorías por gramo",
        "sourceCell": "D216"
      },
      {
        "code": "PTL",
        "label": "pinta liquida (US)",
        "sourceCell": "F216"
      },
      {
        "code": "A78",
        "label": "Unidad gaussiana CGS de corriente eléctrica.",
        "sourceCell": "B217"
      },
      {
        "code": "D76",
        "label": "Tabla Internacional (IT) calorías por gramo kelvin",
        "sourceCell": "D217"
      },
      {
        "code": "PU",
        "label": "bandeja / paquete de bandeja",
        "sourceCell": "F217"
      },
      {
        "code": "A79",
        "label": "Unidad Gaussian CGS de carga eléctrica.",
        "sourceCell": "B218"
      },
      {
        "code": "D77",
        "label": "megacoulomb",
        "sourceCell": "D218"
      },
      {
        "code": "PV",
        "label": "media pinta (US)",
        "sourceCell": "F218"
      },
      {
        "code": "A8",
        "label": "amperio segundo",
        "sourceCell": "B219"
      },
      {
        "code": "D79",
        "label": "haz",
        "sourceCell": "D219"
      },
      {
        "code": "PW",
        "label": "libra por pulgada de ancho",
        "sourceCell": "F219"
      },
      {
        "code": "A80",
        "label": "Unidad Gaussian CGS de intensidad de campo eléctrico.",
        "sourceCell": "B220"
      },
      {
        "code": "D8",
        "label": "puntaje de drenaje",
        "sourceCell": "D220"
      },
      {
        "code": "PY",
        "label": "Peck Dry (US)",
        "sourceCell": "F220"
      },
      {
        "code": "A81",
        "label": "Unidad Gaussian CGS de polarización eléctrica.",
        "sourceCell": "B221"
      },
      {
        "code": "D80",
        "label": "microwatt",
        "sourceCell": "D221"
      },
      {
        "code": "PZ",
        "label": "Peck Dry (Reino Unido)",
        "sourceCell": "F221"
      },
      {
        "code": "A82",
        "label": "Unidad Gaussian CGS de potencial eléctrico.",
        "sourceCell": "B222"
      },
      {
        "code": "D81",
        "label": "microtesla",
        "sourceCell": "D222"
      },
      {
        "code": "Q3",
        "label": "comida",
        "sourceCell": "F222"
      },
      {
        "code": "A83",
        "label": "Unidad Gaussiana CGS de magnetización.",
        "sourceCell": "B223"
      },
      {
        "code": "D82",
        "label": "microvoltio",
        "sourceCell": "D223"
      },
      {
        "code": "QA",
        "label": "página – facsímil",
        "sourceCell": "F223"
      },
      {
        "code": "A84",
        "label": "gigacoulomb por metro cúbico",
        "sourceCell": "B224"
      },
      {
        "code": "D83",
        "label": "medidor de millinewton",
        "sourceCell": "D224"
      },
      {
        "code": "QAN",
        "label": "cuarto (de un año)",
        "sourceCell": "F224"
      },
      {
        "code": "A85",
        "label": "Gigaelectronvolt",
        "sourceCell": "B225"
      },
      {
        "code": "D85",
        "label": "microwatt por metro cuadrado",
        "sourceCell": "D225"
      },
      {
        "code": "QB",
        "label": "página – copia impresa",
        "sourceCell": "F225"
      },
      {
        "code": "A86",
        "label": "Gigahercios",
        "sourceCell": "B226"
      },
      {
        "code": "D86",
        "label": "Millicoulomb",
        "sourceCell": "D226"
      },
      {
        "code": "QD",
        "label": "cuarto de docena",
        "sourceCell": "F226"
      },
      {
        "code": "A87",
        "label": "Gigaohm",
        "sourceCell": "B227"
      },
      {
        "code": "D87",
        "label": "milimol por kilogramo",
        "sourceCell": "D227"
      },
      {
        "code": "QH",
        "label": "un cuarto de hora",
        "sourceCell": "F227"
      },
      {
        "code": "A88",
        "label": "medidor de gigaohm",
        "sourceCell": "B228"
      },
      {
        "code": "D88",
        "label": "millicoulomb por metro cúbico",
        "sourceCell": "D228"
      },
      {
        "code": "QK",
        "label": "cuarto de kilogramo",
        "sourceCell": "F228"
      },
      {
        "code": "A89",
        "label": "Gigapascal",
        "sourceCell": "B229"
      },
      {
        "code": "D89",
        "label": "millicoulomb por metro cuadrado",
        "sourceCell": "D229"
      },
      {
        "code": "QR",
        "label": "mano de papel",
        "sourceCell": "F229"
      },
      {
        "code": "A9",
        "label": "Tarifa",
        "sourceCell": "B230"
      },
      {
        "code": "D9",
        "label": "dina por centímetro cuadrado",
        "sourceCell": "D230"
      },
      {
        "code": "QT",
        "label": "cuarto de galón (US)",
        "sourceCell": "F230"
      },
      {
        "code": "A90",
        "label": "Gigavatios",
        "sourceCell": "B231"
      },
      {
        "code": "D90",
        "label": "metro cúbico (neto)",
        "sourceCell": "D231"
      },
      {
        "code": "QTD",
        "label": "cuarto seco (EE. UU.)",
        "sourceCell": "F231"
      },
      {
        "code": "A91",
        "label": "Gon",
        "sourceCell": "B232"
      },
      {
        "code": "D91",
        "label": "movimiento rápido del ojo",
        "sourceCell": "D232"
      },
      {
        "code": "QTI",
        "label": "cuarto de galón (Reino Unido)",
        "sourceCell": "F232"
      },
      {
        "code": "A93",
        "label": "gramo por metro cúbico",
        "sourceCell": "B233"
      },
      {
        "code": "D92",
        "label": "banda",
        "sourceCell": "D233"
      },
      {
        "code": "QTL",
        "label": "cuarto líquido (US)",
        "sourceCell": "F233"
      },
      {
        "code": "A94",
        "label": "gramo por mol",
        "sourceCell": "B234"
      },
      {
        "code": "D93",
        "label": "segundo por metro cúbico",
        "sourceCell": "D234"
      },
      {
        "code": "QTR",
        "label": "cuarto (UK)",
        "sourceCell": "F234"
      },
      {
        "code": "A95",
        "label": "Gris",
        "sourceCell": "B235"
      },
      {
        "code": "D94",
        "label": "segundo por metro cúbico radianes",
        "sourceCell": "D235"
      },
      {
        "code": "R1",
        "label": "pica",
        "sourceCell": "F235"
      },
      {
        "code": "A96",
        "label": "gris por segundo",
        "sourceCell": "B236"
      },
      {
        "code": "D95",
        "label": "julios por gramo",
        "sourceCell": "D236"
      },
      {
        "code": "R4",
        "label": "caloría",
        "sourceCell": "F236"
      },
      {
        "code": "A97",
        "label": "Hectopascal",
        "sourceCell": "B237"
      },
      {
        "code": "D96",
        "label": "libra bruta",
        "sourceCell": "D237"
      },
      {
        "code": "R9",
        "label": "mil metros cúbicos",
        "sourceCell": "F237"
      },
      {
        "code": "A98",
        "label": "Henry por metro",
        "sourceCell": "B238"
      },
      {
        "code": "D97",
        "label": "carga de palet / unidad",
        "sourceCell": "D238"
      },
      {
        "code": "RA",
        "label": "estante",
        "sourceCell": "F238"
      },
      {
        "code": "AA",
        "label": "Bola",
        "sourceCell": "B239"
      },
      {
        "code": "D98",
        "label": "libra de masa",
        "sourceCell": "D239"
      },
      {
        "code": "RD",
        "label": "barra",
        "sourceCell": "F239"
      },
      {
        "code": "AB",
        "label": "paquete a granel",
        "sourceCell": "B240"
      },
      {
        "code": "D99",
        "label": "manga",
        "sourceCell": "D240"
      },
      {
        "code": "RG",
        "label": "anillo",
        "sourceCell": "F240"
      },
      {
        "code": "ACR",
        "label": "Acre",
        "sourceCell": "B241"
      },
      {
        "code": "DAA",
        "label": "despreciar",
        "sourceCell": "D241"
      },
      {
        "code": "RH",
        "label": "hora de funcionamiento o de funcionamiento",
        "sourceCell": "F241"
      },
      {
        "code": "AD",
        "label": "Byte",
        "sourceCell": "B242"
      },
      {
        "code": "DAD",
        "label": "diez dias",
        "sourceCell": "D242"
      },
      {
        "code": "RK",
        "label": "medida métrica rollo",
        "sourceCell": "F242"
      },
      {
        "code": "AE",
        "label": "amperio por metro",
        "sourceCell": "B243"
      },
      {
        "code": "DAY",
        "label": "día",
        "sourceCell": "D243"
      },
      {
        "code": "RL",
        "label": "carrete",
        "sourceCell": "F243"
      },
      {
        "code": "AH",
        "label": "minuto adicional",
        "sourceCell": "B244"
      },
      {
        "code": "DB",
        "label": "libra seca",
        "sourceCell": "D244"
      },
      {
        "code": "RM",
        "label": "resma",
        "sourceCell": "F244"
      },
      {
        "code": "AI",
        "label": "minuto promedio por llamada",
        "sourceCell": "B245"
      },
      {
        "code": "DC",
        "label": "disco",
        "sourceCell": "D245"
      },
      {
        "code": "RN",
        "label": "medida métrica de resma",
        "sourceCell": "F245"
      },
      {
        "code": "AJ",
        "label": "Policía",
        "sourceCell": "B246"
      },
      {
        "code": "DD",
        "label": "la licenciatura",
        "sourceCell": "D246"
      },
      {
        "code": "RO",
        "label": "rodar",
        "sourceCell": "F246"
      },
      {
        "code": "AK",
        "label": "Braza",
        "sourceCell": "B247"
      },
      {
        "code": "DE",
        "label": "acuerdo",
        "sourceCell": "D247"
      },
      {
        "code": "RP",
        "label": "libra por resma",
        "sourceCell": "F247"
      },
      {
        "code": "AL",
        "label": "nfor de acceso",
        "sourceCell": "B248"
      },
      {
        "code": "DEC",
        "label": "década",
        "sourceCell": "D248"
      },
      {
        "code": "RPM",
        "label": "revoluciones por minuto",
        "sourceCell": "F248"
      },
      {
        "code": "AM",
        "label": "Ampolla",
        "sourceCell": "B249"
      },
      {
        "code": "DG",
        "label": "decigramo",
        "sourceCell": "D249"
      },
      {
        "code": "RPS",
        "label": "revoluciones por segundo",
        "sourceCell": "F249"
      },
      {
        "code": "AMH",
        "label": "hora amperio",
        "sourceCell": "B250"
      },
      {
        "code": "DI",
        "label": "dispensador",
        "sourceCell": "D250"
      },
      {
        "code": "RS",
        "label": "Reiniciar",
        "sourceCell": "F250"
      },
      {
        "code": "AMP",
        "label": "Amperio",
        "sourceCell": "B251"
      },
      {
        "code": "DJ",
        "label": "decagramo",
        "sourceCell": "D251"
      },
      {
        "code": "RT",
        "label": "ingreso tonelada milla",
        "sourceCell": "F251"
      },
      {
        "code": "ANA",
        "label": "Año",
        "sourceCell": "B252"
      },
      {
        "code": "DLT",
        "label": "decilitro",
        "sourceCell": "D252"
      },
      {
        "code": "RU",
        "label": "correr",
        "sourceCell": "F252"
      },
      {
        "code": "AP",
        "label": "solo libra de aluminio",
        "sourceCell": "B253"
      },
      {
        "code": "DMK",
        "label": "nformaci cuadrado",
        "sourceCell": "D253"
      },
      {
        "code": "S3",
        "label": "pie cuadrado por segundo",
        "sourceCell": "F253"
      },
      {
        "code": "APZ",
        "label": "onza troy o onza de boticarios",
        "sourceCell": "B254"
      },
      {
        "code": "DMQ",
        "label": "decímetro cúbico",
        "sourceCell": "D254"
      },
      {
        "code": "S4",
        "label": "metro cuadrado por segundo",
        "sourceCell": "F254"
      },
      {
        "code": "AQ",
        "label": "Unidad de factor antihemofílico (AHF)",
        "sourceCell": "B255"
      },
      {
        "code": "DMT",
        "label": "decímetro",
        "sourceCell": "D255"
      },
      {
        "code": "S5",
        "label": "sesenta cuartos de pulgada",
        "sourceCell": "F255"
      },
      {
        "code": "AR",
        "label": "Supositorio",
        "sourceCell": "B256"
      },
      {
        "code": "DN",
        "label": "medidor de decinewton",
        "sourceCell": "D256"
      },
      {
        "code": "S6",
        "label": "sesión",
        "sourceCell": "F256"
      },
      {
        "code": "SON",
        "label": "Son",
        "sourceCell": "B257"
      },
      {
        "code": "DPC",
        "label": "docena pieza",
        "sourceCell": "D257"
      },
      {
        "code": "S7",
        "label": "unidad de almacenamiento",
        "sourceCell": "F257"
      },
      {
        "code": "COMO",
        "label": "Surtido",
        "sourceCell": "B258"
      },
      {
        "code": "DPR",
        "label": "docena par",
        "sourceCell": "D258"
      },
      {
        "code": "S8",
        "label": "unidad de publicidad estándar",
        "sourceCell": "F258"
      },
      {
        "code": "ASM",
        "label": "fuerza alcohólica en masa",
        "sourceCell": "B259"
      },
      {
        "code": "DPT",
        "label": "tonelaje de desplazamiento",
        "sourceCell": "D259"
      },
      {
        "code": "SA",
        "label": "saco",
        "sourceCell": "F259"
      },
      {
        "code": "ASU",
        "label": "fuerza alcohólica por volumen",
        "sourceCell": "B260"
      },
      {
        "code": "DQ",
        "label": "registro de datos",
        "sourceCell": "D260"
      },
      {
        "code": "SAN",
        "label": "medio año (6 meses)",
        "sourceCell": "F260"
      },
      {
        "code": "ATM",
        "label": "ambiente estándar",
        "sourceCell": "B261"
      },
      {
        "code": "DR",
        "label": "tambor",
        "sourceCell": "D261"
      },
      {
        "code": "OCS",
        "label": "Puntuación",
        "sourceCell": "F261"
      },
      {
        "code": "ATT",
        "label": "ambiente técnico",
        "sourceCell": "B262"
      },
      {
        "code": "DRA",
        "label": "dram (US)",
        "sourceCell": "D262"
      },
      {
        "code": "SCR",
        "label": "escrúpulo",
        "sourceCell": "F262"
      },
      {
        "code": "AV",
        "label": "Cápsula",
        "sourceCell": "B263"
      },
      {
        "code": "DRI",
        "label": "dram (Reino Unido)",
        "sourceCell": "D263"
      },
      {
        "code": "SD",
        "label": "libra solida",
        "sourceCell": "F263"
      },
      {
        "code": "AW",
        "label": "vial lleno de polvo",
        "sourceCell": "B264"
      },
      {
        "code": "DRL",
        "label": "docena rollo",
        "sourceCell": "D264"
      },
      {
        "code": "SE",
        "label": "sección",
        "sourceCell": "F264"
      },
      {
        "code": "SÍ",
        "label": "Montaje",
        "sourceCell": "B265"
      },
      {
        "code": "DRM",
        "label": "dracma (Reino Unido)",
        "sourceCell": "D265"
      },
      {
        "code": "SEC",
        "label": "segundo",
        "sourceCell": "F265"
      },
      {
        "code": "AZ",
        "label": "Unidad térmica británica por libra",
        "sourceCell": "B266"
      },
      {
        "code": "DS",
        "label": "monitor",
        "sourceCell": "D266"
      },
      {
        "code": "SET",
        "label": "conjunto",
        "sourceCell": "F266"
      },
      {
        "code": "B0",
        "label": "Btu por pie cúbico",
        "sourceCell": "B267"
      },
      {
        "code": "DT",
        "label": "tonelada seca",
        "sourceCell": "D267"
      },
      {
        "code": "SG",
        "label": "segmento",
        "sourceCell": "F267"
      },
      {
        "code": "B1",
        "label": "barril (US) por día",
        "sourceCell": "B268"
      },
      {
        "code": "DTN",
        "label": "Decitonne",
        "sourceCell": "D268"
      },
      {
        "code": "SHT",
        "label": "tonelada de envío",
        "sourceCell": "F268"
      },
      {
        "code": "B11",
        "label": "julios por kilogramo kelvin",
        "sourceCell": "B269"
      },
      {
        "code": "DU",
        "label": "dina",
        "sourceCell": "D269"
      },
      {
        "code": "SIE",
        "label": "siemens",
        "sourceCell": "F269"
      },
      {
        "code": "B12",
        "label": "julios por metro",
        "sourceCell": "B270"
      },
      {
        "code": "DWT",
        "label": "pennyweight",
        "sourceCell": "D270"
      },
      {
        "code": "SK",
        "label": "camión cisterna dividido",
        "sourceCell": "F270"
      },
      {
        "code": "B13",
        "label": "julios por metro cuadrado",
        "sourceCell": "B271"
      },
      {
        "code": "DX",
        "label": "dina por centímetro",
        "sourceCell": "D271"
      },
      {
        "code": "SL",
        "label": "hoja de deslizamiento",
        "sourceCell": "F271"
      },
      {
        "code": "B14",
        "label": "julios por metro a la cuarta potencia",
        "sourceCell": "B272"
      },
      {
        "code": "DY",
        "label": "libro de directorio",
        "sourceCell": "D272"
      },
      {
        "code": "SMI",
        "label": "milla (milla estatutaria)",
        "sourceCell": "F272"
      },
      {
        "code": "B15",
        "label": "julios por mol",
        "sourceCell": "B273"
      },
      {
        "code": "DZN",
        "label": "docena",
        "sourceCell": "D273"
      },
      {
        "code": "SN",
        "label": "varilla cuadrada",
        "sourceCell": "F273"
      },
      {
        "code": "B16",
        "label": "julios por mol kelvin",
        "sourceCell": "B274"
      },
      {
        "code": "DZP",
        "label": "paquete de doce",
        "sourceCell": "D274"
      },
      {
        "code": "SO",
        "label": "carrete",
        "sourceCell": "F274"
      },
      {
        "code": "B18",
        "label": "joule segundo",
        "sourceCell": "B275"
      },
      {
        "code": "E2",
        "label": "cinturón",
        "sourceCell": "D275"
      },
      {
        "code": "SP",
        "label": "paquete de estante",
        "sourceCell": "F275"
      },
      {
        "code": "B2",
        "label": "Litera",
        "sourceCell": "B276"
      },
      {
        "code": "E3",
        "label": "remolque",
        "sourceCell": "D276"
      },
      {
        "code": "SQ",
        "label": "cuadrado",
        "sourceCell": "F276"
      },
      {
        "code": "B20",
        "label": "joule metro cuadrado por kilogramo",
        "sourceCell": "B277"
      },
      {
        "code": "E4",
        "label": "kilogramo bruto",
        "sourceCell": "D277"
      },
      {
        "code": "SR",
        "label": "tira",
        "sourceCell": "F277"
      },
      {
        "code": "B21",
        "label": "kelvin por vatio",
        "sourceCell": "B278"
      },
      {
        "code": "E5",
        "label": "tonelada métrica larga",
        "sourceCell": "D278"
      },
      {
        "code": "SS",
        "label": "hoja métrica medida",
        "sourceCell": "F278"
      },
      {
        "code": "B22",
        "label": "Kiloampere",
        "sourceCell": "B279"
      },
      {
        "code": "EA",
        "label": "cada",
        "sourceCell": "D279"
      },
      {
        "code": "SST",
        "label": "corto estándar (7200 partidos)",
        "sourceCell": "F279"
      },
      {
        "code": "B23",
        "label": "kiloampere por metro cuadrado",
        "sourceCell": "B280"
      },
      {
        "code": "EB",
        "label": "casilla de correo electrónico",
        "sourceCell": "D280"
      },
      {
        "code": "ST",
        "label": "hoja",
        "sourceCell": "F280"
      },
      {
        "code": "B24",
        "label": "kiloampere por metro",
        "sourceCell": "B281"
      },
      {
        "code": "CE",
        "label": "cada uno por mes",
        "sourceCell": "D281"
      },
      {
        "code": "ITS",
        "label": "piedra (Reino Unido)",
        "sourceCell": "F281"
      },
      {
        "code": "B25",
        "label": "kilobecquerel por kilogramo",
        "sourceCell": "B282"
      },
      {
        "code": "EP",
        "label": "paquete de once",
        "sourceCell": "D282"
      },
      {
        "code": "STN",
        "label": "tonelada (US) o tonelada corta (UK / US)",
        "sourceCell": "F282"
      },
      {
        "code": "B26",
        "label": "Kilocoulomb",
        "sourceCell": "B283"
      },
      {
        "code": "EQ",
        "label": "galón equivalente",
        "sourceCell": "D283"
      },
      {
        "code": "SV",
        "label": "patinar",
        "sourceCell": "F283"
      },
      {
        "code": "B27",
        "label": "kilocoulomb por metro cúbico",
        "sourceCell": "B284"
      },
      {
        "code": "EV",
        "label": "sobre",
        "sourceCell": "D284"
      },
      {
        "code": "SO",
        "label": "madeja",
        "sourceCell": "F284"
      },
      {
        "code": "B28",
        "label": "kilocoulomb por metro cuadrado",
        "sourceCell": "B285"
      },
      {
        "code": "F1",
        "label": "mil pies cúbicos por día",
        "sourceCell": "D285"
      },
      {
        "code": "SX",
        "label": "envío",
        "sourceCell": "F285"
      },
      {
        "code": "B29",
        "label": "kiloelectronvolt",
        "sourceCell": "B286"
      },
      {
        "code": "F9",
        "label": "Fibra por centímetro cúbico de aire",
        "sourceCell": "D286"
      },
      {
        "code": "T0",
        "label": "Línea de telecomunicaciones en servicio.",
        "sourceCell": "F286"
      },
      {
        "code": "B3",
        "label": "libra de bateo",
        "sourceCell": "B287"
      },
      {
        "code": "FAH",
        "label": "grado Fahrenheit",
        "sourceCell": "D287"
      },
      {
        "code": "T1",
        "label": "mil libras brutas",
        "sourceCell": "F287"
      },
      {
        "code": "B31",
        "label": "kilogramo metro por segundo",
        "sourceCell": "B288"
      },
      {
        "code": "FAR",
        "label": "faradio",
        "sourceCell": "D288"
      },
      {
        "code": "T3",
        "label": "mil piezas",
        "sourceCell": "F288"
      },
      {
        "code": "B32",
        "label": "kilogramo metro cuadrado",
        "sourceCell": "B289"
      },
      {
        "code": "FB",
        "label": "campo",
        "sourceCell": "D289"
      },
      {
        "code": "T4",
        "label": "bolsa de mil",
        "sourceCell": "F289"
      },
      {
        "code": "B33",
        "label": "kilogramo metro cuadrado por segundo",
        "sourceCell": "B290"
      },
      {
        "code": "FC",
        "label": "mil pies cúbicos",
        "sourceCell": "D290"
      },
      {
        "code": "T5",
        "label": "caja de mil",
        "sourceCell": "F290"
      },
      {
        "code": "B34",
        "label": "kilogramo por decímetro cúbico",
        "sourceCell": "B291"
      },
      {
        "code": "FD",
        "label": "millón de partículas por pie cúbico",
        "sourceCell": "D291"
      },
      {
        "code": "T6",
        "label": "mil galones (US)",
        "sourceCell": "F291"
      },
      {
        "code": "B35",
        "label": "kilogramo por litro",
        "sourceCell": "B292"
      },
      {
        "code": "FE",
        "label": "pie de pista",
        "sourceCell": "D292"
      },
      {
        "code": "T7",
        "label": "mil impresiones",
        "sourceCell": "F292"
      },
      {
        "code": "B36",
        "label": "caloría termoquímica por gramo",
        "sourceCell": "B293"
      },
      {
        "code": "FF",
        "label": "cien metros cúbicos",
        "sourceCell": "D293"
      },
      {
        "code": "T8",
        "label": "mil pulgadas lineales",
        "sourceCell": "F293"
      },
      {
        "code": "B37",
        "label": "kilogramo de fuerza",
        "sourceCell": "B294"
      },
      {
        "code": "FG",
        "label": "parche transdérmico",
        "sourceCell": "D294"
      },
      {
        "code": "TA",
        "label": "décimo pie cúbico",
        "sourceCell": "F294"
      },
      {
        "code": "B38",
        "label": "metro de fuerza de kilogramo",
        "sourceCell": "B295"
      },
      {
        "code": "FH",
        "label": "micromol",
        "sourceCell": "D295"
      },
      {
        "code": "TAH",
        "label": "Kiloampere hora (mil amperios hora)",
        "sourceCell": "F295"
      },
      {
        "code": "B39",
        "label": "metro de fuerza de kilogramo por segundo",
        "sourceCell": "B296"
      },
      {
        "code": "FL",
        "label": "tonelada en escamas",
        "sourceCell": "D296"
      },
      {
        "code": "TC",
        "label": "camion",
        "sourceCell": "F296"
      },
      {
        "code": "B4",
        "label": "barril, imperial",
        "sourceCell": "B297"
      },
      {
        "code": "FM",
        "label": "millones de pies cúbicos",
        "sourceCell": "D297"
      },
      {
        "code": "TD",
        "label": "termia",
        "sourceCell": "F297"
      },
      {
        "code": "B40",
        "label": "kilogramo de fuerza por metro cuadrado",
        "sourceCell": "B298"
      },
      {
        "code": "FOT",
        "label": "pie",
        "sourceCell": "D298"
      },
      {
        "code": "TE",
        "label": "totalizador",
        "sourceCell": "F298"
      },
      {
        "code": "B41",
        "label": "kilojoule per kelvin",
        "sourceCell": "B299"
      },
      {
        "code": "FP",
        "label": "libra por pie cuadrado",
        "sourceCell": "D299"
      },
      {
        "code": "TF",
        "label": "diez metros cuadrados",
        "sourceCell": "F299"
      },
      {
        "code": "B42",
        "label": "kilojoule por kilogramo",
        "sourceCell": "B300"
      },
      {
        "code": "FR",
        "label": "pie por minuto",
        "sourceCell": "D300"
      },
      {
        "code": "TI",
        "label": "mil pulgadas cuadradas",
        "sourceCell": "F300"
      },
      {
        "code": "B43",
        "label": "kilojoule por kilogramo kelvin",
        "sourceCell": "B301"
      },
      {
        "code": "FS",
        "label": "pie por segundo",
        "sourceCell": "D301"
      },
      {
        "code": "TJ",
        "label": "mil centímetros cuadrados",
        "sourceCell": "F301"
      },
      {
        "code": "B44",
        "label": "kilojoule por mol",
        "sourceCell": "B302"
      },
      {
        "code": "FTK",
        "label": "pie cuadrado",
        "sourceCell": "D302"
      },
      {
        "code": "TK",
        "label": "tanque, rectangular",
        "sourceCell": "F302"
      },
      {
        "code": "B45",
        "label": "Kilomol",
        "sourceCell": "B303"
      },
      {
        "code": "FTQ",
        "label": "pie cubico",
        "sourceCell": "D303"
      },
      {
        "code": "TL",
        "label": "mil pies (lineales)",
        "sourceCell": "F303"
      },
      {
        "code": "B46",
        "label": "kilomol por metro cúbico",
        "sourceCell": "B304"
      },
      {
        "code": "G2",
        "label": "US galones por minuto",
        "sourceCell": "D304"
      },
      {
        "code": "TN",
        "label": "estaño",
        "sourceCell": "F304"
      },
      {
        "code": "B47",
        "label": "Kilonewton",
        "sourceCell": "B305"
      },
      {
        "code": "G3",
        "label": "Galon imperial por minuto",
        "sourceCell": "D305"
      },
      {
        "code": "TNE",
        "label": "tonelada (tonelada métrica)",
        "sourceCell": "F305"
      },
      {
        "code": "B48",
        "label": "medidor de kilonewton",
        "sourceCell": "B306"
      },
      {
        "code": "G7",
        "label": "hoja de microficha",
        "sourceCell": "D306"
      },
      {
        "code": "TP",
        "label": "paquete de diez",
        "sourceCell": "F306"
      },
      {
        "code": "B49",
        "label": "Kiloohm",
        "sourceCell": "B307"
      },
      {
        "code": "GB",
        "label": "galón (US) por día",
        "sourceCell": "D307"
      },
      {
        "code": "TPR",
        "label": "diez pares",
        "sourceCell": "F307"
      },
      {
        "code": "B5",
        "label": "Palanquilla",
        "sourceCell": "B308"
      },
      {
        "code": "GBQ",
        "label": "gigabecquerel",
        "sourceCell": "D308"
      },
      {
        "code": "TQ",
        "label": "mil pies",
        "sourceCell": "F308"
      },
      {
        "code": "B50",
        "label": "medidor de kiloohm",
        "sourceCell": "B309"
      },
      {
        "code": "GC",
        "label": "gramo por 100 gramo",
        "sourceCell": "D309"
      },
      {
        "code": "TQD",
        "label": "mil metros cúbicos por día",
        "sourceCell": "F309"
      },
      {
        "code": "B51",
        "label": "Kilopond",
        "sourceCell": "B310"
      },
      {
        "code": "GD",
        "label": "barril bruto",
        "sourceCell": "D310"
      },
      {
        "code": "TR",
        "label": "diez pies cuadrados",
        "sourceCell": "F310"
      },
      {
        "code": "B52",
        "label": "Kilosegundo",
        "sourceCell": "B311"
      },
      {
        "code": "GE",
        "label": "libra por galón (US)",
        "sourceCell": "D311"
      },
      {
        "code": "TRL",
        "label": "trillón (EUR)",
        "sourceCell": "F311"
      },
      {
        "code": "B53",
        "label": "Kilosiemens",
        "sourceCell": "B312"
      },
      {
        "code": "GF",
        "label": "gramo por metro (gramo por 100 centímetros)",
        "sourceCell": "D312"
      },
      {
        "code": "TS",
        "label": "mil pies cuadrados",
        "sourceCell": "F312"
      },
      {
        "code": "B54",
        "label": "kilosiemens por metro",
        "sourceCell": "B313"
      },
      {
        "code": "GFI",
        "label": "gramo de isótopo fisionable",
        "sourceCell": "D313"
      },
      {
        "code": "TSD",
        "label": "tonelada de sustancia 90% seca",
        "sourceCell": "F313"
      },
      {
        "code": "B55",
        "label": "kilovoltios por metro",
        "sourceCell": "B314"
      },
      {
        "code": "GGR",
        "label": "gramo",
        "sourceCell": "D314"
      },
      {
        "code": "TSH",
        "label": "tonelada de vapor por hora",
        "sourceCell": "F314"
      },
      {
        "code": "B56",
        "label": "kiloveber por metro",
        "sourceCell": "B315"
      },
      {
        "code": "GH",
        "label": "medio galón (EE. UU.)",
        "sourceCell": "D315"
      },
      {
        "code": "TT",
        "label": "mil metros lineales",
        "sourceCell": "F315"
      },
      {
        "code": "B57",
        "label": "año luz",
        "sourceCell": "B316"
      },
      {
        "code": "GIA",
        "label": "branquias",
        "sourceCell": "D316"
      },
      {
        "code": "TU",
        "label": "tubo",
        "sourceCell": "F316"
      },
      {
        "code": "B58",
        "label": "litro por mol",
        "sourceCell": "B317"
      },
      {
        "code": "GII",
        "label": "Gill (Reino Unido)",
        "sourceCell": "D317"
      },
      {
        "code": "TV",
        "label": "mil kilogramos",
        "sourceCell": "F317"
      },
      {
        "code": "B59",
        "label": "hora lumen",
        "sourceCell": "B318"
      },
      {
        "code": "GJ",
        "label": "gramo por mililitro",
        "sourceCell": "D318"
      },
      {
        "code": "TW",
        "label": "mil hojas",
        "sourceCell": "F318"
      },
      {
        "code": "B6",
        "label": "Bollo",
        "sourceCell": "B319"
      },
      {
        "code": "G K",
        "label": "gramo por kilogramo",
        "sourceCell": "D319"
      },
      {
        "code": "TY",
        "label": "tanque, cilíndrico",
        "sourceCell": "F319"
      },
      {
        "code": "B60",
        "label": "lumen por metro cuadrado",
        "sourceCell": "B320"
      },
      {
        "code": "GL",
        "label": "gramo por litro",
        "sourceCell": "D320"
      },
      {
        "code": "U1",
        "label": "tratamiento",
        "sourceCell": "F320"
      },
      {
        "code": "B61",
        "label": "lumen por vatio",
        "sourceCell": "B321"
      },
      {
        "code": "GLD",
        "label": "galón seco (EE. UU.)",
        "sourceCell": "D321"
      },
      {
        "code": "U2",
        "label": "tableta",
        "sourceCell": "F321"
      },
      {
        "code": "B62",
        "label": "lumen segundo",
        "sourceCell": "B322"
      },
      {
        "code": "GLI",
        "label": "galón (Reino Unido)",
        "sourceCell": "D322"
      },
      {
        "code": "UA",
        "label": "torr",
        "sourceCell": "F322"
      },
      {
        "code": "B63",
        "label": "hora de lux",
        "sourceCell": "B323"
      },
      {
        "code": "GLL",
        "label": "galón",
        "sourceCell": "D323"
      },
      {
        "code": "UB",
        "label": "Línea de telecomunicaciones en servicio promedio.",
        "sourceCell": "F323"
      },
      {
        "code": "B64",
        "label": "lux segundo",
        "sourceCell": "B324"
      },
      {
        "code": "GM",
        "label": "gramo por metro cuadrado",
        "sourceCell": "D324"
      },
      {
        "code": "UC",
        "label": "puerto de telecomunicaciones",
        "sourceCell": "F324"
      },
      {
        "code": "B65",
        "label": "Maxwell",
        "sourceCell": "B325"
      },
      {
        "code": "GN",
        "label": "galón bruto",
        "sourceCell": "D325"
      },
      {
        "code": "UD",
        "label": "décimo minuto",
        "sourceCell": "F325"
      },
      {
        "code": "B66",
        "label": "megaamperios por metro cuadrado",
        "sourceCell": "B326"
      },
      {
        "code": "GO",
        "label": "miligramos por metro cuadrado",
        "sourceCell": "D326"
      },
      {
        "code": "UE",
        "label": "décima hora",
        "sourceCell": "F326"
      },
      {
        "code": "B67",
        "label": "megabecquerel por kilogramo",
        "sourceCell": "B327"
      },
      {
        "code": "GP",
        "label": "miligramo por metro cúbico",
        "sourceCell": "D327"
      },
      {
        "code": "UF",
        "label": "uso por línea de telecomunicación promedio",
        "sourceCell": "F327"
      },
      {
        "code": "B69",
        "label": "megacoulomb por metro cúbico",
        "sourceCell": "B328"
      },
      {
        "code": "GQ",
        "label": "microgramos por metro cúbico",
        "sourceCell": "D328"
      },
      {
        "code": "UH",
        "label": "diez mil yardas",
        "sourceCell": "F328"
      },
      {
        "code": "B7",
        "label": "Ciclo",
        "sourceCell": "B329"
      },
      {
        "code": "GRM",
        "label": "gramo",
        "sourceCell": "D329"
      },
      {
        "code": "UM",
        "label": "millones de unidades",
        "sourceCell": "F329"
      },
      {
        "code": "B70",
        "label": "megacoulomb por metro cuadrado",
        "sourceCell": "B330"
      },
      {
        "code": "GRN",
        "label": "grano",
        "sourceCell": "D330"
      },
      {
        "code": "VA",
        "label": "voltio amperio por kilogramo",
        "sourceCell": "F330"
      },
      {
        "code": "B71",
        "label": "megaelectronvolt",
        "sourceCell": "B331"
      },
      {
        "code": "GRO",
        "label": "bruto",
        "sourceCell": "D331"
      },
      {
        "code": "VI",
        "label": "frasco",
        "sourceCell": "F331"
      },
      {
        "code": "B72",
        "label": "megagramo por metro cúbico",
        "sourceCell": "B332"
      },
      {
        "code": "GRT",
        "label": "tonelada de registro bruto",
        "sourceCell": "D332"
      },
      {
        "code": "VLT",
        "label": "voltio",
        "sourceCell": "F332"
      },
      {
        "code": "B73",
        "label": "Meganewton",
        "sourceCell": "B333"
      },
      {
        "code": "GT",
        "label": "tonelada bruta",
        "sourceCell": "D333"
      },
      {
        "code": "VQ",
        "label": "abultar",
        "sourceCell": "F333"
      },
      {
        "code": "B74",
        "label": "medidor de meganewton",
        "sourceCell": "B334"
      },
      {
        "code": "GV",
        "label": "gigajoule",
        "sourceCell": "D334"
      },
      {
        "code": "VS",
        "label": "visitar",
        "sourceCell": "F334"
      },
      {
        "code": "B75",
        "label": "Megaohm",
        "sourceCell": "B335"
      },
      {
        "code": "GW",
        "label": "galón por mil pies cúbicos",
        "sourceCell": "D335"
      },
      {
        "code": "W2",
        "label": "kilo mojado",
        "sourceCell": "F335"
      },
      {
        "code": "B76",
        "label": "metro megaohm",
        "sourceCell": "B336"
      },
      {
        "code": "GWH",
        "label": "hora de gigavatios",
        "sourceCell": "D336"
      },
      {
        "code": "W4",
        "label": "dos semanas",
        "sourceCell": "F336"
      },
      {
        "code": "B77",
        "label": "megasiemens por metro",
        "sourceCell": "B337"
      },
      {
        "code": "GY",
        "label": "patio bruto",
        "sourceCell": "D337"
      },
      {
        "code": "WA",
        "label": "vatio por kilogramo",
        "sourceCell": "F337"
      },
      {
        "code": "B78",
        "label": "Megavoltio",
        "sourceCell": "B338"
      },
      {
        "code": "GZ",
        "label": "sistema de medición",
        "sourceCell": "D338"
      },
      {
        "code": "WB",
        "label": "libra mojada",
        "sourceCell": "F338"
      },
      {
        "code": "B79",
        "label": "megavolt por metro",
        "sourceCell": "B339"
      },
      {
        "code": "H1",
        "label": "media página – electrónica",
        "sourceCell": "D339"
      },
      {
        "code": "WCD",
        "label": "cable",
        "sourceCell": "F339"
      },
      {
        "code": "B8",
        "label": "julios por metro cúbico",
        "sourceCell": "B340"
      },
      {
        "code": "H2",
        "label": "medio litro",
        "sourceCell": "D340"
      },
      {
        "code": "WE",
        "label": "tonelada mojada",
        "sourceCell": "F340"
      },
      {
        "code": "B81",
        "label": "metro recíproco cuadrado recíproco segundo",
        "sourceCell": "B341"
      },
      {
        "code": "HA",
        "label": "madeja",
        "sourceCell": "D341"
      },
      {
        "code": "WEB",
        "label": "weber",
        "sourceCell": "F341"
      },
      {
        "code": "B83",
        "label": "metro a la cuarta potencia",
        "sourceCell": "B342"
      },
      {
        "code": "HAR",
        "label": "hectárea",
        "sourceCell": "D342"
      },
      {
        "code": "WEE",
        "label": "semana",
        "sourceCell": "F342"
      },
      {
        "code": "B84",
        "label": "Microamperios",
        "sourceCell": "B343"
      },
      {
        "code": "HBA",
        "label": "hectobar",
        "sourceCell": "D343"
      },
      {
        "code": "WG",
        "label": "galon de vino",
        "sourceCell": "F343"
      },
      {
        "code": "B85",
        "label": "Microbar",
        "sourceCell": "B344"
      },
      {
        "code": "HBX",
        "label": "cien cajas",
        "sourceCell": "D344"
      },
      {
        "code": "WH",
        "label": "rueda",
        "sourceCell": "F344"
      },
      {
        "code": "B86",
        "label": "Microcoulomb",
        "sourceCell": "B345"
      },
      {
        "code": "HC",
        "label": "cien cuentas",
        "sourceCell": "D345"
      },
      {
        "code": "WHR",
        "label": "vatios hora",
        "sourceCell": "F345"
      },
      {
        "code": "B87",
        "label": "microcoulomb por metro cúbico",
        "sourceCell": "B346"
      },
      {
        "code": "HD",
        "label": "media docena",
        "sourceCell": "D346"
      },
      {
        "code": "WI",
        "label": "peso por pulgada cuadrada",
        "sourceCell": "F346"
      },
      {
        "code": "B88",
        "label": "microcoulomb por metro cuadrado",
        "sourceCell": "B347"
      },
      {
        "code": "ÉL",
        "label": "centésima de quilate",
        "sourceCell": "D347"
      },
      {
        "code": "WM",
        "label": "mes de trabajo",
        "sourceCell": "F347"
      },
      {
        "code": "B89",
        "label": "microfarada por metro",
        "sourceCell": "B348"
      },
      {
        "code": "HF",
        "label": "cien pies",
        "sourceCell": "D348"
      },
      {
        "code": "WR",
        "label": "envolver",
        "sourceCell": "F348"
      },
      {
        "code": "B9",
        "label": "Batt",
        "sourceCell": "B349"
      },
      {
        "code": "HGM",
        "label": "hectogramo",
        "sourceCell": "D349"
      },
      {
        "code": "WSD",
        "label": "estándar",
        "sourceCell": "F349"
      },
      {
        "code": "B90",
        "label": "Microhenry",
        "sourceCell": "B350"
      },
      {
        "code": "HH",
        "label": "cien pies cúbicos",
        "sourceCell": "D350"
      },
      {
        "code": "WTT",
        "label": "vatio",
        "sourceCell": "F350"
      },
      {
        "code": "B91",
        "label": "microhenry por metro",
        "sourceCell": "B351"
      },
      {
        "code": "HI",
        "label": "cien hojas",
        "sourceCell": "D351"
      },
      {
        "code": "WW",
        "label": "mililitro de agua",
        "sourceCell": "F351"
      },
      {
        "code": "B92",
        "label": "Micronewton",
        "sourceCell": "B352"
      },
      {
        "code": "HIU",
        "label": "cien unidades internacionales",
        "sourceCell": "D352"
      },
      {
        "code": "X1",
        "label": "cadena",
        "sourceCell": "F352"
      },
      {
        "code": "B93",
        "label": "medidor de micronewton",
        "sourceCell": "B353"
      },
      {
        "code": "HJ",
        "label": "caballo métrico",
        "sourceCell": "D353"
      },
      {
        "code": "YDK",
        "label": "yarda cuadrada",
        "sourceCell": "F353"
      },
      {
        "code": "B94",
        "label": "Microohm",
        "sourceCell": "B354"
      },
      {
        "code": "HK",
        "label": "cien kilogramos",
        "sourceCell": "D354"
      },
      {
        "code": "YDQ",
        "label": "Yarda cúbica",
        "sourceCell": "F354"
      },
      {
        "code": "B95",
        "label": "medidor de microohmios",
        "sourceCell": "B355"
      },
      {
        "code": "HL",
        "label": "cien pies (lineales)",
        "sourceCell": "D355"
      },
      {
        "code": "YL",
        "label": "cien yardas lineales",
        "sourceCell": "F355"
      },
      {
        "code": "B96",
        "label": "Micropascal",
        "sourceCell": "B356"
      },
      {
        "code": "HLT",
        "label": "hectolitro",
        "sourceCell": "D356"
      },
      {
        "code": "YRD",
        "label": "yarda",
        "sourceCell": "F356"
      },
      {
        "code": "B97",
        "label": "Microradiano",
        "sourceCell": "B357"
      },
      {
        "code": "HM",
        "label": "milla por hora",
        "sourceCell": "D357"
      },
      {
        "code": "YT",
        "label": "diez yardas",
        "sourceCell": "F357"
      },
      {
        "code": "B98",
        "label": "Microsegundo",
        "sourceCell": "B358"
      },
      {
        "code": "HMQ",
        "label": "millones de metros cúbicos",
        "sourceCell": "D358"
      },
      {
        "code": "Z1",
        "label": "van de elevación",
        "sourceCell": "F358"
      },
      {
        "code": "B99",
        "label": "Microsiemens",
        "sourceCell": "B359"
      },
      {
        "code": "HMT",
        "label": "hectómetro",
        "sourceCell": "D359"
      },
      {
        "code": "Z2",
        "label": "pecho",
        "sourceCell": "F359"
      },
      {
        "code": "BAR",
        "label": "Bar",
        "sourceCell": "B360"
      },
      {
        "code": "HN",
        "label": "milímetro convencional de mercurio",
        "sourceCell": "D360"
      },
      {
        "code": "Z3",
        "label": "barril",
        "sourceCell": "F360"
      },
      {
        "code": "BB",
        "label": "caja base",
        "sourceCell": "B361"
      },
      {
        "code": "HO",
        "label": "cien onzas troy",
        "sourceCell": "D361"
      },
      {
        "code": "Z4",
        "label": "pipa",
        "sourceCell": "F361"
      },
      {
        "code": "BD",
        "label": "Tablero",
        "sourceCell": "B362"
      },
      {
        "code": "HP",
        "label": "milímetro convencional de agua",
        "sourceCell": "D362"
      },
      {
        "code": "Z5",
        "label": "arrastrar",
        "sourceCell": "F362"
      },
      {
        "code": "SER",
        "label": "Haz",
        "sourceCell": "B363"
      },
      {
        "code": "HPA",
        "label": "hectolitro de alcohol puro",
        "sourceCell": "D363"
      },
      {
        "code": "Z6",
        "label": "punto de conferencia",
        "sourceCell": "F363"
      },
      {
        "code": "BFT",
        "label": "pie de tabla",
        "sourceCell": "B364"
      },
      {
        "code": "HS",
        "label": "cien pies cuadrados",
        "sourceCell": "D364"
      },
      {
        "code": "Z8",
        "label": "línea de noticias de ágata",
        "sourceCell": "F364"
      },
      {
        "code": "BG",
        "label": "Bolso",
        "sourceCell": "B365"
      },
      {
        "code": "HT",
        "label": "media hora",
        "sourceCell": "D365"
      },
      {
        "code": "ZP",
        "label": "página",
        "sourceCell": "F365"
      },
      {
        "code": "BH",
        "label": "Cepillo",
        "sourceCell": "B366"
      },
      {
        "code": "HTZ",
        "label": "hertz",
        "sourceCell": "D366"
      },
      {
        "code": "ZZ",
        "label": "mutuamente definido",
        "sourceCell": "F366"
      },
      {
        "code": "BHP",
        "label": "potencia al freno",
        "sourceCell": "B367"
      }
    ]
  }
} as const satisfies Record<string, DianToolboxCandidateTableV1>;
