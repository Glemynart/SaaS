# ADR-029 — Preparación fiscal explícita por línea de factura

- **Estado:** Implementación parcial. La persistencia del borrador enlazado por
  ambiente está integrada en `main` mediante PR #442. La sustitución/reapertura
  y la semántica de tratamiento fiscal siguen pendientes de decisión de
  Producto y Contabilidad.
- **Fecha:** 2026-12-12.
- **Goal:** GOAL-02, H2 — Facturación Electrónica.
- **Depende de:** ADR-005 y ADR-028.

## Contexto

El borrador V3 de preparación fiscal se construye desde una factura interna.
Para cada línea conserva cantidades, importes, tasa e impuesto comercial,
pero mantiene pendiente `TAX_CLASSIFICATION`. El dominio advierte que una tasa
almacenada o un importe cero no constituyen una clasificación fiscal. Las
líneas de Billing no congelan una decisión fiscal versionada.

PR #442 integra en `main` la persistencia del borrador enlazado a la factura
interna, separado por ambiente, con identidad única por tenant/factura/ambiente,
snapshots comerciales inmutables y protección frente a numeración y transmisión.
La creación/reutilización solo devuelve `INCOMPLETE` y `NOT_AUTHORIZED`; no
resuelve `TAX_CLASSIFICATION`. `FiscalTaxTreatmentSnapshot` y el endpoint de
aplicación existentes vinculan una decisión aprobada a una línea electrónica,
pero esa captura no determina por sí sola qué fecha rige para la factura, no
valida la semántica fiscal pendiente ni habilita buildability o emisión.

ADR-028 ya define la autoridad tributaria tenant-scoped. El rol global `ADMIN`
no concede `APPLY_TREATMENT`; una aplicación requiere la capacidad tributaria
vigente, decisión aprobada, evidencia y fecha explícitas. La visualización para
la UI debe seguir utilizando una proyección estrecha y autorizada: el runtime no
debe recibir `SELECT` general sobre `fiscal_tax_treatment_snapshots`.

La fuente oficial DIAN FEV 1.9 §13.2.7.2 indica que
`cac:TaxScheme/ID` y `cac:TaxScheme/Name` se toman de la tabla 13.2.2,
“Tributos”. Eso identifica el código del tributo; por sí solo no define la
decisión de tratamiento fiscal de una línea ni acredita vigencia de cada
entrada. En el Anexo, la tabla FAX01 describe el `TaxTotal` aplicable a una
línea y limita su uso a tributos que deben reportarse a nivel de ítem; también
excluye ciertos casos, como ítems excluidos. Por tanto, no todas las líneas
deben recibir automáticamente el mismo tipo de referencia.

Fuentes primarias:

- [Anexo Técnico FEV 1.9, §13.2.7.2 — Tributos](https://www.dian.gov.co/impuestos/factura-electronica/Documents/Anexo-Tecnico-Factura-Electronica-de-Venta-vr-1-9.pdf#page=686).
- [Anexo Técnico FEV 1.9, FAX01 — `InvoiceLine/TaxTotal`](https://www.dian.gov.co/impuestos/factura-electronica/Documents/Anexo-Tecnico-Factura-Electronica-de-Venta-vr-1-9.pdf#page=95).
- [Documentación técnica DIAN](https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/documentacion-tecnica/).

## Problema de decisión

Antes de conectar la declaración tributaria aprobada con cada línea del
borrador deben definirse el significado del campo hoy denominado
`TAX_CLASSIFICATION`, el origen y fecha de la decisión aplicable, y el ciclo
de vida del borrador fiscal vinculado a una factura interna.

## Opciones

### A. Mantener solo el preview de lectura

Conservar el contrato actual: mostrar los requisitos pendientes y no guardar
documentos ni tratamiento por línea.

- **Ventaja:** no agrega persistencia ni riesgo de duplicar documentos.
- **Desventaja:** el usuario no puede resolver una línea dentro del flujo; el
  snapshot aprobado existente no tiene una línea fiscal enlazada que lo
  conserve.

### B. Persistir un borrador fiscal enlazado por ambiente — implementado

Una acción autenticada, autorizada por tenant e idempotente crea o recupera un
borrador electrónico no numerado desde una factura interna. Copia sus datos
comerciales congelados y conserva cada tratamiento fiscal únicamente al
aplicar una decisión aprobada con su evidencia, vigencia y actor. El preflight
distingue un borrador editable sin intentos de transmisión de un documento con
historial que requiere conciliación.

- **Implementación integrada:** PR #442 persiste un borrador no numerado desde
  snapshots de Billing y establece identidad única por
  `(tenant, factura interna, ambiente)`. Los reintentos con la misma fuente/contexto recuperan el
  mismo agregado; cambios de fuente o contexto generan conflicto y requieren
  conciliación. Los borradores etiquetados permanecen inmutables y en
  `BORRADOR`.
- **Pendiente:** política de sustitución/reapertura, semántica de fecha
  aplicable, significado de `TAX_CLASSIFICATION` y criterios fiscales para que
  el tratamiento por línea contribuya a una preparación completa.

### C. Crear un agregado separado de preparación

Persistir propuestas y resoluciones por línea en un agregado distinto, y crear
`FacturaElectronica` solo después de completar la preparación.

- **Ventaja:** separa con claridad preparación y documento fiscal.
- **Desventaja:** duplica ciclo de vida, permisos, auditoría y snapshots que ya
  existen en el agregado electrónico.

## Estado de decisión

La arquitectura persistente de la opción B se encuentra implementada por PR
#442. Esta constatación de código no resuelve las decisiones de Producto y
Contabilidad listadas abajo ni aprueba equivalencias o tratamientos fiscales.
El ciclo de sustitución/reapertura continúa sin contrato. La aplicación de un
tratamiento aprobado puede registrar únicamente la decisión, evidencia y fecha
que un actor autorizado proporcione de forma explícita; esa captura no equivale
a una regla general de fecha fiscal, no hace la línea aplicable de forma
definitiva, no cambia el preflight `INCOMPLETE`/`NOT_BUILDABLE` y no autoriza
numeración, serialización o transmisión.

## Invariantes propuestos

1. Una factura interna y sus líneas históricas no se alteran, no reciben
   backfill fiscal y no se contabilizan de nuevo.
2. El borrador usa exclusivamente snapshots congelados de la factura interna
   para comprador, cantidades, descripción y valores comerciales; el maestro
   actual no reemplaza datos históricos.
3. La tasa, el impuesto, un importe cero, la descripción, el producto actual o
   el saldo no se usan para inferir el tratamiento ni el tipo de tributo.
4. El tratamiento por línea requiere una decisión aprobada tenant-scoped,
   evidencia de aplicabilidad, fecha aplicable y snapshot inmutable conforme a
   ADR-028. Las referencias `MATIAS` siguen separadas de las DIAN.
5. El catálogo de tributos y su vigencia se resuelven independientemente de la
   decisión de tratamiento. Una referencia sin evidencia de versión o vigencia
   suficiente permanece pendiente.
6. Solo se serializan impuestos por línea cuando las reglas fiscales
   verificadas determinan que aplican a nivel de ítem. Clasificación pendiente
   conserva el borrador como `INCOMPLETE` y `NOT_BUILDABLE`.
7. La creación/recuperación del borrador es segura ante concurrencia y no
   asigna numeración, no genera XML, no modifica Ledger, no llama a proveedores
   ni transmite a DIAN.
8. El estado de preparación y su autorización son distintos: una preparación
   completa no habilita emisión. MATIAS permanece NO-GO hasta una autorización
   y controles separados.

## Decisiones requeridas

Producto y Contabilidad deben confirmar:

1. Si `TAX_CLASSIFICATION` representa el código DIAN de `TaxScheme/ID`, el
   tratamiento fiscal completo de la línea, o ambos como conceptos separados.
2. La identidad por `(tenant, factura interna, ambiente)` y la recuperación
   idempotente del borrador están implementadas por PR #442. Sigue pendiente
   decidir qué estados permiten sustituir o reabrirlo sin borrar historia.
3. Qué fecha determina la aplicabilidad del tratamiento aprobado cuando la
   factura interna y la preparación fiscal ocurren en fechas distintas. No se
   introduce `fiscalIssueInstant` ni se reserva numeración hasta que esa fecha
   se defina.
4. Quién puede seleccionar/aplicar una decisión ya aprobada desde la UI y qué
   evidencia es suficiente para casos gravados, exentos, excluidos, no sujetos
   o con varios tributos.
5. Qué política se aplica a un borrador persistido cuya fuente o contexto haya
   cambiado. Actualmente el sistema rechaza su reutilización; sustitución,
   reapertura y conciliación automatizada siguen pendientes. Cualquier intento,
   resultado ambiguo, transmisión o estado final debe conservar revisión y
   conciliación explícitas.

## Criterios de aceptación propuestos

- Dos empresas no pueden leer, aplicar ni sobrescribir snapshots entre sí.
- Un actor sin la capacidad aprobada no puede aplicar un tratamiento.
- Tasas iguales no hacen equivalentes dos tratamientos; tasa cero o importe
  cero no eliminan una decisión pendiente.
- Snapshot o evidencia ausente, referencia desconocida o vigencia incompatible
  mantienen la línea pendiente.
- El create-or-get por tenant/factura/ambiente conserva exactamente líneas y
  snapshots comerciales; solicitudes concurrentes no crean duplicados. El
  tratamiento fiscal capturado se conserva append-only y no puede reemplazarse.
- El preflight distingue el borrador editable propio de un intento de emisión,
  resultado ambiguo o historial final.
- Los importes de Billing y Ledger permanecen idénticos antes y después.
- No se generan numeración, XML o llamadas MATIAS/DIAN.

La validación deberá combinar pruebas unitarias, PostgreSQL/RLS descartable y
Browser E2E. Las pruebas locales aisladas no certifican el flujo integrado.
