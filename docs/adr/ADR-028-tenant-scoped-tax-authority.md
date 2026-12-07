# ADR-028 — Autoridad tributaria aislada por tenant

- **Estado:** Aceptado para implementación local y validación en entornos
  desechables. La habilitación operativa con evidencia fiscal real sigue
  pendiente de los controles de Seguridad indicados abajo.
- **Fecha:** 2026-12-07.
- **Goal:** GOAL-02, H2 — Facturación Electrónica.

## Contexto

Una propuesta de clasificación tributaria de un producto no es por sí sola una
decisión fiscal aprobada ni debe modificar una factura, un asiento o una
emisión. La autoridad para proponer, revisar, aprobar, aplicar, delegar y
revocar debe pertenecer a una empresa y a personas identificables dentro de
esa empresa. El rol global `ADMIN` no equivale a autoridad tributaria.

La dirección de Producto autorizada para la implementación local define:

- autoridad con alcance por tenant;
- designación controlada con evidencia y verificación separada;
- delegaciones explícitas, acotadas a las capacidades y vigencia de su origen;
- revocaciones append-only;
- separación entre quien propone y quien revisa;
- excepción unipersonal explícita, concedida por otra identidad y respaldada
  por evidencia propia;
- decisiones inmutables vinculadas a la versión y hash exactos de la propuesta;
- snapshot fiscal inmutable por línea de factura.

Esta aprobación permite implementar y probar el modelo en local con datos
sintéticos. No constituye autorización para altas reales de autoridad,
tratamientos tributarios de clientes, transmisión a MATIAS/DIAN ni liberación a
producción.

## Decisión

1. Cada propuesta declara componentes, fuentes, referencias, tarifas y vigencia;
   se guarda como `PENDING_REVIEW`, con actor, tenant, versión y hash de
   contenido. Una propuesta no altera los valores de productos existentes ni
   aplica retroactivamente a facturas.
2. La decisión de aprobación exige capacidad tenant-scoped, evidencia de
   aplicabilidad y vigencia explícita. Rechazo, revocación y sustitución quedan
   como decisiones append-only con motivo e idempotencia.
3. Las capacidades se originan en una designación verificable y se delegan
   explícitamente. `ADMIN` no crea ni hereda dichas capacidades. La
   auto-revisión queda denegada salvo una capacidad excepcional creada por otra
   identidad, con designación y evidencia específicas.
4. Cada snapshot conserva la propuesta aprobada, la decisión, las evidencias,
   el actor, la fecha aplicable, los valores de la línea y un hash. Su creación
   no recalcula importes, modifica Billing/Ledger, asigna numeración ni emite
   documentos.
5. PostgreSQL fuerza RLS en las tablas nuevas. El runtime solo recibe los
   privilegios de lectura/inserción descritos por la migración; los registros
   son append-only. El acceso de runtime a snapshots se limita a una función
   tenant-scoped que devuelve el identificador y hash necesarios.
6. Las pruebas integradas crean designaciones, evidencias y grants
   exclusivamente en la base efímera de CI mediante una identidad de setup
   separada. Ese mecanismo es fixture de prueba y no es una interfaz de
   provisionamiento para tenants reales.

## Controles de seguridad aún requeridos antes de una habilitación real

- Aprobar un procedimiento auditado para materializar, verificar y custodiar
  evidencia privada por tenant; `objectKey` y SHA-256 son metadatos y no
  prueban que el objeto exista, que su contenido haya sido revisado ni que el
  acceso al almacenamiento esté configurado correctamente.
- Revisar independientemente la cadena de propietarios, membresías
  `SET`-only, privilegios y `search_path` de las funciones `SECURITY DEFINER`,
  las políticas RLS, las ACL de tablas/columnas y el aislamiento de
  `_prisma_migrations` usando identidades reales separadas en un staging
  aprobado.
- Aprobar y verificar el procedimiento de provisionamiento inicial de
  designaciones y grants raíz. La API actual no permite crear evidencia ni
  designaciones; no debe suplirse esta carencia con concesión implícita por rol.
- Validar API, migración, runtime, almacenamiento y recuperación en el entorno
  ARM64/Staging autorizado antes de considerar una liberación operativa.

Los valores de referencia tributaria y su vigencia deben validarse contra la
fuente oficial y el contrato MATIAS antes de usarse para aprobar tratamientos.
Los componentes `MATIAS` son referencias de integración y no se confunden con
el tratamiento tributario. El preflight autenticado de MATIAS solo utiliza
consultas GET; esta ADR no autoriza escrituras, emisión ni envío a DIAN.

## Consecuencias

- Las capacidades no provisionadas producen denegación; el flujo queda
  deliberadamente cerrado hasta que exista un procedimiento autorizado de
  evidencia y designación.
- La evaluación local puede comprobar RLS, privilegios, concurrencia,
  idempotencia e inmutabilidad sin certificar la procedencia de evidencia real
  ni la operación remota.
- Los importes y documentos históricos permanecen sin cambios hasta que exista
  una decisión fiscal aprobada y un incremento independiente que defina la
  aplicación de ese tratamiento.

## Evidencia de implementación

La implementación correspondiente está en la migración
`20261205130000_tenant_tax_authority_decisions` y los servicios de autoridad,
revisión y snapshots fiscales. Sus pruebas PostgreSQL usan una identidad
runtime autenticada distinta de la identidad administrativa de fixture. La
aprobación de esta ADR no reemplaza checks de CI ni la revisión de Seguridad.
