# Validación contractual de MATIAS Sandbox

**Estado:** autenticación y consultas GET históricas verificadas; contrato de
emisión y compatibilidad real pendientes.
**Evidencia de cuenta:** preflight autenticado reportado el 2026-12-07, con cinco
GET allowlisted HTTP 200. El repositorio no conserva token ni respuestas
privadas completas.
**Documentación consultada:** 2026-12-08. Las páginas oficiales actuales fueron
consultadas directamente; no se fija aquí una versión de API que no aparezca en
las páginas de endpoint consultadas.
**Alcance:** futura prueba de contrato para factura electrónica sintética. No
acredita una emisión ejecutada, transmisión a DIAN, aceptación normativa ni
compatibilidad productiva.

## Hechos publicados por el proveedor

- El sandbox usa una cuenta independiente y el host
  `https://sandbox-api.matias-api.com/api/ubl2.1`. La cuenta requiere verificar
  su correo. El token persistente se crea después del login; MATIAS advierte que
  el PAT se muestra una sola vez.
- La emisión unitaria se hace con `POST /invoice`. La documentación recomienda
  enviar un `uuid` propio y estable: reintentar el mismo número con el mismo
  `uuid` no crea otro documento; reutilizar ese `uuid` para otro documento
  produce conflicto. El documento se puede consultar por `GET /documents/{uuid}`.
- Un HTTP exitoso no basta para clasificar la factura: se deben interpretar
  `response.IsValid` y `response.StatusCode`. La documentación describe
  `DOCUMENT_POSSIBLY_SENT` para resultados ambiguos y exige consultar el estado
  antes de retransmitir. También describe `StatusCode 98` como procesamiento
  transitorio, no como rechazo.
- `X-Sandbox-Force-Status` puede simular rechazo (`ERROR_REJECTED`) y timeout
  (`ERROR_TIMEOUT`). Las respuestas sandbox incluyen
  `X-MATIAS-Environment: sandbox`. El proveedor declara que las respuestas
  DIAN son simuladas y que el sandbox no transmite documentos fiscales reales.
- La documentación vigente lista `type_document_id=1` para Factura Electrónica
  de Venta estándar y `type_document_id=7` para Factura Sector Salud. La
  discrepancia frente al catálogo observado en la comparación histórica no se
  resuelve por etiqueta: el SaaS no debe activar ninguno como mapping operativo
  hasta cerrar la procedencia/versionado del catálogo y validar el caso Sandbox.
- `GET /documents/{uuid}` acepta el UUID de envío o el anti-duplicados; un
  documento inexistente puede producir HTTP 200 con `dataRecord: null`. Eso no
  confirma ausencia segura ni autoriza retransmitir. `GET
/documents/{uuid}/files` devuelve un manifiesto; sus rutas o URL no deben
  seguirse sin un contrato de descarga verificado.

Fuentes oficiales consultadas:

- [Quickstart oficial de MATIAS Sandbox](https://docs.matias-api.com/docs/sandbox/quickstart/)
- [Campos y UUID de documentos](https://docs.matias-api.com/docs/billing-fields/)
- [Respuestas, conflictos y envíos ambiguos](https://docs.matias-api.com/docs/response-json/)
- [Endpoint de facturación y tipos documentales](https://docs.matias-api.com/docs/endpoints/invoices-pos/)
- [Consulta de estado y manifiesto de archivos](https://docs.matias-api.com/docs/endpoints/queries-status/)

## Matriz de aceptación pendiente

| Caso                      | Preparación                                                            | Resultado que debe verificarse                                                                                                                   |
| ------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Guard de entorno          | Configurar exclusivamente el host sandbox                              | La solicitud no puede dirigirse a producción; exigir la cabecera de respuesta `X-MATIAS-Environment: sandbox` antes de aceptar la prueba.        |
| Autenticación             | Cinco GET autenticados allowlisted respondieron HTTP 200 el 2026-12-07 | Autenticación de lectura confirmada. No se identificó qué PAT protegido corresponde a una fila de tokens ni su vencimiento individual.           |
| Emisión aceptada simulada | Payload sintético válido y `uuid` estable                              | El adaptador exige `IsValid=true`, `StatusCode=00` y referencia; conserva respuesta privada y no inventa una fecha de aceptación del proveedor.  |
| Rechazo simulado          | Repetir con `X-Sandbox-Force-Status: ERROR_REJECTED`                   | Se registra rechazo normalizado y sus códigos permitidos, sin marcar la factura como aceptada ni contabilizar otra vez.                          |
| Timeout ambiguo           | Ejecutar `ERROR_TIMEOUT`                                               | No hay retransmisión automática. Se consulta por el mismo `uuid`/estado y se registra el resultado como pendiente o desconocido hasta conciliar. |
| Reintento idempotente     | Reenviar el mismo número y `uuid`                                      | Se confirma la conducta publicada y no se crea una identidad de evento distinta en la plataforma.                                                |
| Colisión de UUID          | Usar el mismo `uuid` para otro documento sintético                     | El conflicto se traduce sin sobrescribir el intento ni la evidencia originales.                                                                  |
| Evidencia y privacidad    | Recuperar respuesta y archivos de prueba                               | XML/PDF/respuestas se conservan como evidencia privada tenant-scoped; tokens y datos sensibles se excluyen de los logs.                          |

Al guardar evidencia de ejecución, registrar fecha, versión de documentación,
versión del adaptador, host efectivo, status HTTP, resultado normalizado,
referencias y hashes. Eliminar cabeceras de autorización y cualquier secreto.
Usar únicamente una empresa y documentos sintéticos del sandbox.

## Límites y siguiente paso

- **Confirmado históricamente:** cinco GET de perfil, tokens, membresías y
  clientes activos/inactivos respondieron HTTP 200. El resumen sanitizado indica
  perfil desarrollador activo, dos tokens vigentes, paquete de 5.000
  operaciones con 0 consumidas, sin cuota asignada a clientes y cero clientes
  activos/inactivos. No se pudo identificar cuál token listado corresponde al
  PAT protegido ni su vencimiento individual. Estos GET no prueban emisión.
- **Contrato no verificado:** no existe request/response de `POST /invoice`
  obtenido por este repositorio ni confirmación del contrato efectivo de la
  cuenta Sandbox. No se ejecutó emisión.
- **Adaptador local:** el cliente de catálogos públicos y el comparador
  reproducible son solo lectura; el candidato de adaptador usa host fijo
  Sandbox, credenciales resueltas por tenant y mapper explícito. No se registra
  en Nest ni se ejecutó contra MATIAS. No hay mapping fiscal operativo aprobado.
- **Catálogo:** la comparación pública del 2026-12-08 está resumida en
  [MATIAS-DIAN-PUBLIC-CATALOG-COMPARISON-2026-12-08.md](./MATIAS-DIAN-PUBLIC-CATALOG-COMPARISON-2026-12-08.md).
  Los diez pares comparados conservan `validity=UNKNOWN` y
  `mappingSelected=false`; la coincidencia estructural no demuestra vigencia
  legal ni equivalencia. `type_document_id=1` frente al catálogo interno
  observado continúa sin habilitarse en el dominio.
- **Primera cohorte sintética:** se pretende una factura estándar de venta,
  nunca salud ni POS. Faltan confirmación del emisor Sandbox y configuración
  fiscal activa de esa cuenta, numeración/autorización de prueba, certificado
  de prueba aplicable, mapping de tipo documental, códigos y vigencia de unidad,
  pago e impuestos y compatibilidad del payload completo. El preflight actual
  reporta cero empresas cliente Sandbox; no hay `client_uuid` sintético, y no
  está autorizada la creación de subcuentas. Ninguno de estos datos se inferirá
  desde fixtures genéricos.
- El `uuid` documentado mejora la estrategia de reintento del proveedor, pero
  no reemplaza la conciliación interna exigida por ADR-020 ni autoriza repetir
  una emisión ambigua a ciegas.
- No conectar ni habilitar el adaptador hasta aprobar el mapper, la resolución
  segura de credenciales por tenant, la observabilidad del worker y la matriz de
  contrato. Los archivos locales no realizan una llamada externa.
- La validación sandbox solo comprobará el contrato publicado por MATIAS. No
  equivale a aceptación de DIAN ni a validación de producción.

## Primera cohorte preparada — no ejecutable

| Elemento                             | Escenario sintético                                                              | Estado                                                                                               |
| ------------------------------------ | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Documento                            | Una factura electrónica de venta estándar; no salud ni POS                       | El tipo publicado `1` requiere cierre de discrepancia de catálogo antes de mapearlo.                 |
| Emisor y empresa                     | Cuenta Sandbox del desarrollador o una empresa cliente sintética                 | No confirmado que la cuenta principal pueda emitir; actualmente no hay `client_uuid` de cliente.     |
| Adquirente                           | Un comprador sintético sin datos reales                                          | El proveedor debe confirmar si acepta sus datos de prueba y los campos de identificación requeridos. |
| Línea                                | Un producto/servicio sintético y cantidad uno                                    | Código y unidad no seleccionados hasta confirmar catálogo/versionado aplicable.                      |
| Impuestos y pagos                    | Un tratamiento y una forma/medio de pago compatibles con la factura estándar     | No hay mappings fiscales aprobados; la comparación estructural no los autoriza.                      |
| Resolución, numeración y certificado | Valores de prueba de la cuenta MATIAS Sandbox                                    | Configuración y vigencia requieren confirmación del proveedor.                                       |
| Importes y totales                   | Decimales derivados del contrato aprobado para el caso                           | No se fija importe ni fórmula sin el contrato de campos y tratamiento tributario.                    |
| Identidad de operación               | UUID determinista local por tenant, factura, evento e idempotency key            | Implementado y probado localmente; colisión y reintento contra MATIAS no probados.                   |
| Endpoint y límite                    | Host fijo Sandbox, `POST /invoice`, máximo de una emisión si se autoriza después | Ningún POST se ha ejecutado ni queda autorizado por esta preparación.                                |
| Evidencia                            | Respuesta privada y manifiesto con metadatos; recuperación múltiple futura       | Adaptador local lee el manifiesto, pero no descarga ni persiste XML/PDF múltiples.                   |

## Autorización mínima pendiente para la primera emisión sintética

Antes de ejecutar una prueba, MATIAS debe contestar estas preguntas de contrato
para la cuenta Sandbox disponible:

1. ¿La cuenta principal puede actuar como emisor para una factura estándar o
   hace falta una empresa cliente y `client_uuid`? Si se requiere empresa
   cliente, ¿qué operación documentada la crea y qué autorización/cuota exige?
2. ¿Qué valor contractual de `type_document_id` debe usarse para una factura
   electrónica de venta estándar en esta cuenta? La documentación lista `1`,
   mientras que la tabla pública observada y el catálogo local no coinciden de
   forma suficiente para aprobar el mapping.
3. Para la versión de API y configuración de esa cuenta, ¿cuáles son los campos
   obligatorios y los IDs/códigos esperados para resolución, tipo documental,
   identificación del comprador, unidad, impuesto, forma/medio de pago y
   totales? ¿Qué versión de cada catálogo aplica?
4. ¿Cómo se comporta el mismo UUID de anti-duplicación ante repetición,
   colisión con contenido distinto, envío concurrente y consulta inmediata?
   ¿Qué combinación de `HTTP`, `success`, `response.IsValid`, `StatusCode` y
   referencias es contractual en Sandbox para aceptación, rechazo y proceso
   pendiente?
5. ¿Qué endpoint y método permiten obtener cada XML/PDF/AttachedDocument y qué
   tipos de archivo permite la membresía actual? La documentación describe un
   manifiesto GET, XML no disponible en plan FREE y una ruta PDF POST; no se ha
   descargado ningún archivo.
6. ¿Qué cuota consume exactamente una emisión aceptada, un rechazo de
   validación, un resultado ambiguo y una consulta de conciliación?

Antes de solicitar una autorización de ejecución, confirmar por escrito:

1. Que el escenario se ejecutará en la cuenta MATIAS Sandbox ya existente y que
   su emisor tiene configuración de habilitación, resolución, certificado de
   prueba y numeración que el proveedor confirma como válidos.
2. Qué empresa Sandbox se usará como `client_uuid`; actualmente el resumen
   histórico registra cero clientes. Si el emisor será la cuenta principal,
   MATIAS debe confirmar qué endpoint y configuración identifican esa empresa.
3. Mapping de `type_document_id` y de las referencias fiscales del payload,
   sustentado por catálogo versionado y respuesta de contrato del proveedor.
4. Que se autoriza exactamente una emisión sintética al endpoint fijo
   `POST /invoice`, cuota máxima 1, sin subcuentas, sin datos reales y sin
   reintentos automáticos; cualquier resultado ambiguo se detiene para
   conciliación antes de retransmitir.
5. Qué evidencia de respuesta/XML se puede obtener con la membresía actual.
   La documentación indica que la descarga XML no está disponible en el plan
   FREE y que la descarga PDF documentada es POST; estas operaciones no están
   autorizadas por esta fase.
