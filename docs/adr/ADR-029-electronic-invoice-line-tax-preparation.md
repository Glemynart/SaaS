# ADR-029 — Preparación fiscal explícita por línea de factura

- **Estado:** Implementación parcial. La persistencia inicial del borrador
  enlazado por ambiente se integró en `main` mediante PR #442. El historial
  append-only y la sustitución controlada de borradores seguros se integraron
  mediante PR #446; CI/PostgreSQL-RLS, Browser E2E y Vercel Preview aprobaron
  en la PR, y CI y Browser E2E también aprobaron después del merge.
  La semántica fiscal y la fecha de aplicabilidad siguen pendientes de decisión
  de Producto y Contabilidad.
- **Fecha:** 2026-12-13.
- **Goal:** GOAL-02, H2 — Facturación Electrónica.
- **Depende de:** ADR-005 y ADR-028.

## Contexto

El borrador V3 de preparación fiscal se construye desde una factura interna.
Para cada línea conserva cantidades, importes, tasa e impuesto comercial,
pero mantiene pendiente `TAX_CLASSIFICATION`. El dominio advierte que una tasa
almacenada o un importe cero no constituyen una clasificación fiscal. Las
líneas de Billing no congelan una decisión fiscal versionada.

PR #442 integró en `main` la persistencia del borrador enlazado a la factura
interna, separado por ambiente, con identidad única por tenant/factura/ambiente,
snapshots comerciales inmutables y protección frente a numeración y transmisión.
La creación/reutilización solo devuelve `INCOMPLETE` y `NOT_AUTHORIZED`; no
resuelve `TAX_CLASSIFICATION`. PR #446 integró revisiones históricas
append-only y un puntero activo único por tenant/factura/ambiente. La migración
importa únicamente metadatos para borradores existentes y aborta si encuentra
un borrador inseguro; no cambia los documentos ni sus snapshots. La
sustitución exige actor ADMIN, motivo, identidad esperada, clave de
idempotencia y CAS transaccional; solo permite documentos `BORRADOR` sin
numeración, transiciones ni intentos/transmisiones. El nuevo borrador vuelve a
construirse desde los snapshots inmutables de Billing. No copia tratamientos o
referencias fiscales anteriores cuya evidencia y aplicabilidad no hayan sido
verificadas. La revisión concurrente se valida en PostgreSQL/RLS y la
experiencia de sustitución se valida en Browser E2E.

`FiscalTaxTreatmentSnapshot` y el endpoint de aplicación existentes vinculan
una decisión aprobada a una línea electrónica, pero esa captura no determina
por sí sola qué fecha rige para la factura, no valida la semántica fiscal
pendiente ni habilita buildability o emisión.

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
`TAX_CLASSIFICATION`, el origen y fecha de la decisión aplicable y las reglas
fiscales que hacen suficiente la evidencia. El ciclo técnico de revisión y
sustitución del borrador está implementado; no incluye reapertura automática
después de numeración, intento/transmisión, resultado ambiguo o estado final.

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
- **Implementación integrada en PR #446:** sustitución acotada con historial
  inmutable, puntero único, motivo, actor, idempotencia, control de concurrencia
  y auditoría. Solo aplica a borradores seguros no numerados ni transmitidos.
  No cubre reapertura de documentos que hayan alcanzado numeración,
  intento/transmisión, resultado ambiguo, transición o estado terminal.
- **Pendiente:** semántica de fecha aplicable, significado de
  `TAX_CLASSIFICATION` y criterios fiscales para que el tratamiento por línea
  contribuya a una preparación completa.

### C. Crear un agregado separado de preparación

Persistir propuestas y resoluciones por línea en un agregado distinto, y crear
`FacturaElectronica` solo después de completar la preparación.

- **Ventaja:** separa con claridad preparación y documento fiscal.
- **Desventaja:** duplica ciclo de vida, permisos, auditoría y snapshots que ya
  existen en el agregado electrónico.

## Estado de decisión

La arquitectura persistente inicial y el ciclo de revisiones de la opción B
están implementados por PR #442 y PR #446. CI y PostgreSQL/RLS verificaron la
concurrencia, y Browser E2E verificó la experiencia del ciclo de borrador.
Estas capacidades técnicas no resuelven las decisiones de Producto y
Contabilidad listadas abajo ni aprueban equivalencias o tratamientos fiscales.
La aplicación de un tratamiento
aprobado puede registrar únicamente la decisión, evidencia y fecha que un
actor con capacidad tributaria vigente proporcione explícitamente; esa captura
no equivale a una regla general de fecha fiscal, no hace la línea aplicable de
forma definitiva, no cambia el preflight `INCOMPLETE`/`NOT_BUILDABLE` y no
autoriza numeración, serialización o transmisión.

## Invariantes propuestos

La revisión/sustitución segura definida en los puntos 9 y 10 quedó implementada
en PR #446. Los restantes puntos siguen describiendo límites de preparación y
criterios fiscales; no equivalen a aprobación de semántica o vigencia.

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
9. La sustitución solo crea una revisión nueva cuando el documento activo no
   tiene número, rango, CUFE, transición, intento ni transmisión; la revisión
   previa y sus snapshots no se modifican ni borran. Motivo, actor, auditoría,
   idempotencia y cambio CAS del puntero se confirman en una sola transacción.
10. Reemplazar conserva la fuente comercial histórica de Billing, pero no
    hereda tratamiento, clasificación o referencia fiscal no verificada; cada
    decisión aplicable debe volver a seleccionarse con evidencia autorizada.

## Decisiones requeridas

Producto y Contabilidad deben confirmar:

1. Si `TAX_CLASSIFICATION` representa el código DIAN de `TaxScheme/ID`, el
   tratamiento fiscal completo de la línea, o ambos como conceptos separados.
2. Qué fecha determina la aplicabilidad del tratamiento aprobado cuando la
   factura interna y la preparación fiscal ocurren en fechas distintas. No se
   introduce `fiscalIssueInstant` ni se reserva numeración hasta que esa fecha
   se defina.
3. Quién puede seleccionar/aplicar una decisión ya aprobada desde la UI y qué
   evidencia es suficiente para casos gravados, exentos, excluidos, no sujetos
   o con varios tributos.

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

La revisión/sustitución se validó en PR #446 con pruebas API, PostgreSQL 17/RLS
descartable y Browser E2E (38/38). CI y Browser E2E aprobaron después del
merge; Vercel Preview aprobó en la PR. La semántica fiscal, su fecha de
aplicabilidad y la autorización de emisión siguen abiertas. Las pruebas
locales aisladas no certifican esas capacidades pendientes.
