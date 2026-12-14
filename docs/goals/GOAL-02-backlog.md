# Backlog de GOAL-02 — Evolución Financiera y Cumplimiento Electrónico

Actualizado: 2026-12-14. GOAL-02 es el único Goal activo; GOAL-01 está pausado,
no cerrado. Este backlog conserva el resultado completo de GOAL-02 y prioriza
primero flujos financieros internos que puedan mostrarse a futuros clientes.

## Consolidación financiera laboral — 2026-12-14

- Revisión de N2D.4 no encontró defectos reproducibles en las reglas actuales de
  obligaciones, desembolsos, cobertura salarial, permisos, aislamiento ni
  correspondencia con Ledger. No se añadió una contabilización de desembolsos:
  ADR-027 mantiene pendiente esa decisión.
- El contrato API acepta hasta dos decimales para desembolsos y reversos; la
  interfaz ahora conserva esos centavos al mostrar importes sin forzar ceros en
  valores enteros.
- La carrera E2E previa de dos recaudos dependía del orden natural de solicitudes.
  El escenario candidato mantiene una fila de factura bloqueada en una
  transacción de prueba hasta observar las dos solicitudes esperando el mismo
  lock; al liberarlo, solo una aplicación que excedería conjuntamente el saldo
  debe persistir. La prueba usa el PostgreSQL descartable del workflow, no
  instrumenta la aplicación.
- Queda pendiente que CI ejecute el escenario con PostgreSQL/Browser E2E. Las
  suites existentes de desembolsos ya cubren RLS multiempresa, reserva
  concurrente, verificación, cobertura parcial y reversos; esta entrega no
  declara certificación operativa ni comercial.

## Aislamiento financiero — actualización 2026-11-14

- PR #372 añade RLS forzado a comprobantes y movimientos contables, secuencias,
  terceros, centros de costo, mapeo de cuentas, catálogo PUC y períodos
  contables. PR #379 añade RLS a clientes, productos, facturas y líneas
  internas. Los checks post-merge de CI y Browser E2E pasaron.
- PR #380 añade RLS forzado a PayrollSnapshot, evidencia inmutable consumida
  por prima, PILA y causación contable; permite solo lectura e inserción
  tenant-scoped y bloquea mutaciones históricas. El merge `7d0010e7` pasó CI,
  Browser E2E y Vercel; Browser E2E no subió artefactos.
- PR #381 añade RLS tenant-scoped a `payroll_novelties`, insumo sensible de los
  cálculos de nómina; PR #382 protege el ciclo de vida de `payroll_periods`.
- PR #383 añade RLS tenant-scoped a `payroll_runs` y deriva el
  aislamiento de `payroll_concepts` desde su ejecución propietaria. PR #384
  añade RLS tenant-scoped a `payroll_corrections`, vincula cada acto a un
  período del mismo tenant y conserva sus registros históricos no eliminables.
- PR #385 integró en `main@bd04627` RLS para `payroll_pila_events`, cuyos
  eventos contienen declaraciones regulatorias por empleado. Vincula cada
  evento con un período y un empleado del mismo tenant, permite alta y
  eliminación solo en períodos `BORRADOR`, conserva la lectura histórica y no
  habilita `UPDATE`. La lectura de la lista usa `TenantPrismaService`.
- PR #386 integró RLS a `payroll_blocks`, que determinan si un empleado
  puede aprobarse en nómina. Verifica la pertenencia del período, empleado y
  usuario excluyente al mismo tenant; permite su estado inicial solo durante
  `CALCULADA` o `EN_REVISION`, conserva el ciclo de actualización actual, mantiene
  lectura de historial y no habilita borrado. PR #387 persiste los bloqueos de
  aprobación cuando se rechaza una nómina.
- PR #388 integró RLS a `contratos` en `main@fe51eed`; la tabla contiene
  snapshots de salario y referencias a documentos. La migración valida
  relaciones históricas tenant-consistentes antes de activarla; los
  consumidores de contratos en RR. HH., lotes y cálculo de nómina usan
  `TenantPrismaService`. Esta siguiente cohorte añade RLS a
  `generated_documents`, sus referencias laborales tenant-consistentes y el
  uso de `TenantPrismaService` en generación individual, por lotes, contratos,
  descarga y publicación. La migración y sus pruebas en el repositorio no
  demuestran que ya se hayan aplicado en una base desplegada.
  `expediente_doc_families` y `expediente_docs` siguen dependiendo del filtro
  de la aplicación. Tampoco se cierra el riesgo conocido de que una sesión SQL
  pueda establecer `app.current_tenant_id`.

## Estado vigente — 2026-11-09

- **Ubicación laboral PILA integrada en `main` por PR #338 y #339**
  (`654bebe`): el E2E verifica captura por empleado, aprobación de nómina,
  snapshot y derivación de campos 9/10; el endpoint y panel muestran candidatos,
  fuentes y pendientes. CI, Browser E2E, Vercel Production y publicación de
  imagen API post-merge pasaron. La generación sigue sujeta al preflight
  completo; no se acredita aceptación de operador, transmisión, liquidación ni
  pago.

- **RET PILA integrado en `main` por PR #324** (`b708dcd1`): soporta solo
  dependientes 01/00 con salario fijo no integral, un evento RET, mes calendario
  completo, contrato finalizado en la fecha de retiro, afiliación vigente hasta
  el retiro y días/IBC congelados en PayrollSnapshot. Se bloquea la liquidación
  laboral si existe el evento RET y se bloquea RET si existe liquidación no
  anulada; una ejecución de nómina sin aprobar también impide calcular salario
  pendiente en la liquidación. CI, Browser E2E, Vercel Production y publicación
  de imagen API posteriores al merge terminaron en verde. El E2E adicional de
  esta PR verifica la exportación/descarga local del detalle RET. Esto no acredita
  aceptación laboral ni de operador.
- **ING+RET PILA integrado en `main` por PR #331** (`35f2606f`): el caso
  mensual estricto 01/00 se serializa como una línea tipo 2 desde snapshots
  aprobados; CI, Browser E2E, Vercel y publicación de imagen API posteriores al
  merge pasaron. No acredita aceptación por operador.
- El Browser E2E de facturación verifica la cancelación tras revertir el recaudo
  en un período contable abierto: factura y comprobante quedan anulados, y el
  motivo se conserva en la auditoría tenant-scoped.
- La lista de facturas nombra `Cancelar` a la acción sobre una factura emitida,
  coherente con el estado producido; el guion de demo documenta la reversión
  previa de recaudos y la diferencia contable entre períodos abiertos y cerrados.
- PR #311 amplía el Browser E2E de exportación PILA a 100 snapshots aprobados
  sintéticos en un período. CI, Browser E2E y Vercel Preview pasaron; la prueba
  comprueba secuencia y longitud de los detalles, historial, descargas, hashes,
  reintento idempotente y aislamiento tenant. No cambia lógica de producción ni
  acredita aceptación de un operador.
- Se preparó un [runbook de prueba por operador para SOI](../research/pila/SOI-OPERATOR-ACCEPTANCE-RUNBOOK.md)
  a partir de sus páginas públicas vigentes. Estado SOI: `NOT_TESTED`; no se ha
  iniciado sesión ni cargado archivo. La prueba requiere cuenta autorizada y se
  detiene antes de crear una planilla o pagar sin autorización expresa. La
  aceptación de SOI, si se obtiene, no implica compatibilidad universal.
- **PILA VAC-LR — candidatos parciales en preflight:** PR #355 tipa el evento
  como vacaciones disfrutadas o licencia remunerada y lo conserva en snapshots
  v12. PR #356 (`9eee1aa`) muestra como candidatos AT2 27, 89–90 y cero en el
  campo 30 únicamente para una novedad coincidente, con cobertura dependiente
  01/00 de mes completo. Suprime días/IBC genéricos de los campos 36–39, 42–45
  y 95 cuando hay VAC-LR; no genera ni descarga archivos. La exportación sigue
  bloqueada porque faltan fuentes aprobadas de días/IBC por subsistema y una
  remuneración trazable. La sentencia del Consejo de Estado, Sección Cuarta, Exp. 26941
  (2024-04-04), aclara para vacaciones disfrutadas de trabajadores privados:
  salud y pensión usan el último IBC anterior al descanso, no se cotiza ARL
  durante esos días y el pago de vacaciones integra la base parafiscal. La
  clasificación separada del subtipo permite hacer visibles esos campos
  candidatos sin convertir la clasificación en una regla de aportes. No se
  rellenan los días 36–39 con días genéricos de nómina. Para continuar hacia una
  exportación se necesitan el último IBC realmente reportado, remuneración de
  vacaciones trazable y días/bases aprobados por subsistema. Licencias,
  concurrencias, segmentos sin fuentes aprobadas y los demás casos fuera de
  alcance siguen bloqueados. CI, Browser E2E (34/34), Vercel Preview y los
  checks post-merge de CI, Browser E2E, Vercel Production y publicación de la
  imagen API pasaron.

- **VAC-LR, fuentes declaradas — integrado en `main` por PR #359**
  (`503eceda`): snapshots v14 conservan, además del último IBC previo (PR #358,
  v13), una declaración independiente de remuneración para vacaciones
  disfrutadas. Ambas fuentes quedan `DECLARADO_NO_VERIFICADO`; el preflight y
  el mapper no las usan para calcular ni exportar. Checks post-merge de CI,
  Browser E2E, Vercel Production y publicación de imagen API pasaron. Siguen
  pendientes la verificación con fuentes de pago, las reglas aprobadas de
  días/IBC por subsistema y la aceptación por operador; generación y descarga
  continúan bloqueadas.

- PR #278 se fusionó en main como 0aae82938fe430e258f35861eec944e59a5bde32 y PR #279 como 1b31782257313cc08f150e2f1024df88fe405562. Los checks post-merge de CI, Browser E2E y publicación de la imagen API pasaron en ambos.
- PR #278 compone localmente archivos AT2 v30 tipo 1 y tipo 2 desde snapshots aprobados; PR #279 añade generación autenticada tenant-scoped, historial append-only, almacenamiento privado, SHA-256, versionamiento, auditoría y descarga protegida. La nueva prueba de navegador de esta continuación cubre generación, persistencia, reintento idempotente y descarga de ambos archivos desde la interfaz.
- PR #283 se fusionó en `main` como `541e7306ffa573ff99bf26c953382d3bf60f1d7d`; CI, Browser E2E, Vercel Production y publicación de imagen API terminaron en verde. En el momento de la verificación, Secret Scanning y Dependabot no mostraban alertas abiertas ni alertas altas, respectivamente.
- PR #284 se fusionó en `main` como `65a85dc5d02e0bb7e05b91412ce3ed79cded114e`; CI, Browser E2E, Vercel Production y publicación de imagen API terminaron en verde. Añade el puerto interno de facturación electrónica y su fake de contrato; no transmite ni persiste documentos fiscales.
- PR #285 se fusionó en `main` como `adec87e993e27d56da117a5fb250082ff1e163bf`; CI, Browser E2E y publicación de imagen API posteriores quedaron en verde. Completa el dominio fiscal persistente y sus líneas snapshot con RLS; no agrega endpoints, emisión ni transmisión.
- PR #290 se fusionó en `main` como `7021af8902fb0a10fa2454bb7d1ffb35c6975aae`; CI y Browser E2E posteriores pasaron. Añade descarga CSV de los reportes contables según filtros: página visible en informes paginados y resultado completo en balances/estados financieros.
- PR #291 se fusionó en `main` como `6496dccc86cd2cd10c17d5c3dfcc20866b64606a`; los checks post-merge de CI, Browser E2E y publicación de imagen API pasaron.
- PR #291 añade persistencia tenant-scoped de eventos, intentos, resultados, transiciones y evidencia privada de factura electrónica, con historial append-only, checksum y RLS. PR #303 añade un ejecutor interno para un puerto explícito, pero no registra un adaptador real ni un endpoint de ejecución; ninguno transmite ni declara aceptación DIAN.
- PR #303 se fusionó en `main` como `f6b8b29fae09d5de9cd53ca3929cfb2b4e33e421`; CI, Browser E2E y publicación de imagen API posteriores quedaron en verde. Añade ejecución interna de un intento contra un puerto explícito, sin reintento automático ni adaptador registrado; no transmite a MATIAS/DIAN.
- PR #304 se fusionó en `main` como `e1f7d54e07aabc9d3303ee23114f21824398b998`; CI, Browser E2E y publicación de imagen API post-merge pasaron. Añade una vista autenticada y tenant-scoped para que `ADMIN` consulte las últimas 50 transmisiones y el resultado normalizado del intento reciente. Omite payload canónico, clave idempotente, ruta de evidencia y contenido privado; no habilita envíos ni conciliaciones. H1 sigue bloqueada para transmisión real por sandbox/proveedor, credenciales tenant-scoped y worker conectado.
- PR #307 se fusionó en `main` como `c9eb6fbe816b8347fb5e612097853020c9bcb6d1`; los checks post-merge de CI, Browser E2E y publicación de imagen API terminaron en verde. El cálculo estándar de nómina ahora admite ciertos ingresos a mitad de un mes calendario completo, conserva el salario mensual de referencia y congela los días liquidados para snapshots y correcciones. La exportación PILA parcial y los casos excluidos siguen bloqueados.
- PR #293 se fusionó en `main` como `0193594ee45229652b987bebafbe277ca51dbc63`. `PRIMA_SEMESTRAL_V2` usa los importes de auxilio congelados en snapshots mensuales aprobados, bloquea valores sobre el máximo proporcional o que cruzan meses sin poder atribuirse, y persiste la versión de fórmula; V1 y sus PDFs históricos no se recalculan. Los checks del PR fueron verdes; CI y publicación de imagen post-merge pasaron, y Browser E2E seguía en ejecución al actualizar este registro.
- El resultado LOCAL_VALIDATED acredita layout, longitud y codificación comprobados localmente. No acredita revisión normativa completa, aceptación del operador, liquidación ni pago.
- Los escenarios dependientes estándar 01/00 se habilitan solo si el preflight no detecta brechas. Novedades que requieran segmentación, casos especiales y correcciones aprobadas continúan bloqueando la generación.

## Estado de main al iniciar esta iniciativa — 2026-11-04

- PR #251–#269 se fusionaron secuencialmente en `main`. El HEAD verificado es
  `e6fb110a69fe90dc148d5139cbb59b1a511c62ca`; CI, Browser E2E y publicación de
  imagen API post-merge pasaron.
- `main` conserva en snapshots PILA v7 el estado histórico S/N del campo 5 y el
  preflight muestra un resumen del estado histórico usando solo snapshots
  aprobados. El resumen no cambia los demás bloqueos ni habilita el archivo.
  Los candidatos 51/52 aplican la regla anterior hasta antes de 2027-04-01, bajo
  las guardas de fuente, cotizante, período y conciliación; no se compone ni
  descarga el archivo.
- PR #256 amplió el seed financiero local con un recaudo sintético aplicado a
  dos facturas emitidas del mismo cliente; Browser E2E verifica la distribución,
  los saldos derivados y el comprobante de ingreso. PR #257 añadió al dashboard
  total emitido, recaudo aplicado y cartera pendiente derivados de facturas y
  aplicaciones activas. Los checks pre y post-merge pasaron. El seed solo admite
  bases locales de desarrollo/test y conserva la idempotencia tenant-scoped.

## M0 — Flujos financieros internos demostrables

| Prioridad | Estado                                                                 | Iniciativa                                                                                        | Criterios de aceptación                                                                                                                                                                                                                                                                                                            | Dependencias y riesgo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0        | COMPLETADO                                                             | Validar que cada producto de una factura pertenezca al tenant activo y esté disponible.           | La API acepta productos activos del mismo tenant, rechaza IDs ajenos, inexistentes o inactivos sin crear la factura, conserva líneas manuales y tiene pruebas de regresión.                                                                                                                                                        | Implementado y probado en el PR #151 (`3a8e1c4`); CI y Browser E2E verdes antes del merge. Sin migración; el filtro tenant-aware reduce riesgo de aislamiento multiempresa.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| P1        | IMPLEMENTADO PARA DEMO; VALIDACIÓN CONTABLE-FISCAL OPERATIVA PENDIENTE | Conectar la emisión interna de facturas con el Ledger para demo.                                  | Emitir una factura interna válida crea factura y comprobante balanceado/idempotente en una transacción tenant-scoped, con tercero, período, origen y snapshots tributarios; cancelar conserva motivo y auditoría y revierte por Ledger cuando existe asiento.                                                                      | PR #179 implementa el flujo interno, incluida asociación explícita Customer–Tercero por tenant/NIT, tasas/impuesto congelados y reversión auditable. No crea reverso para facturas históricas sin asiento. Migración no aplicada fuera de pruebas; no incluye DIAN, cartera ni pagos, y requiere revisión contable-fiscal antes de operación real.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| P1        | IMPLEMENTADO PARA DEMO; VALIDACIÓN OPERATIVA PENDIENTE                 | Verificar de extremo a extremo la causación de nómina en el Ledger desde la UI.                   | Un período aprobado conserva su snapshot, crea una causación una sola vez, muestra el comprobante y soporta la corrección definida por el dominio. La UI y el escenario E2E financiero están integrados.                                                                                                                           | #152, #153 y #156 están fusionadas; el E2E ahora crea un período, calcula la nómina del empleado sintético desde su contrato, la envía a revisión, la aprueba, verifica el snapshot y causa el Ledger desde la UI. El caso confirma asiento balanceado, comprobante visible e idempotencia del reintento; la corrección sigue cubierta por el escenario dedicado. Los parámetros y datos son fixtures controlados, no una nómina operativa ni validación laboral.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P1        | EJECUTADO EN TENANT DEMO LOCAL — 2026-11-05                            | Preparar un escenario financiero reproducible con datos sintéticos para demo.                     | Un tenant explícitamente de demostración carga clientes, productos, facturas internas, nómina, centro de costo, tercero y causación balanceada; la carga es idempotente, tenant-scoped y se verifica desde la UI.                                                                                                                  | El seed idempotente y su Browser E2E se fusionaron en #157 con CI, E2E y Preview verdes. #179 integra emisión y contabilización de facturas nuevas mediante BillingService y #208 permite consultar comprobantes. #216 emite dos facturas mediante el mismo BillingService y mantiene una tercera en borrador: las emitidas crean comprobantes balanceados en Ledger dentro de la transacción; la borrador no crea asiento. El Browser E2E verifica ahora desde Contabilidad el comprobante de la factura emitida, sus cuentas de cartera/ingreso/IVA y el balance débito-crédito, además de la causación de nómina. El recorrido valida terceros tenant-scoped, idempotencia y resultado en UI. El seed crea ahora una tercera factura emitida para el primer cliente y un segundo recaudo distribuido entre dos facturas de ese cliente; el Browser E2E verifica ambos saldos y el comprobante CI balanceado. La ejecución local se completó tras aplicar las 26 migraciones pendientes: el tenant demo ya tenía 100 empleados y el seed añadió una persona financiera sintética con identidad DEMO-FIN-EMP-001, 2 clientes, 3 productos, 4 facturas internas (3 emitidas y 1 en borrador), 2 recaudos y un período de nómina causado con comprobante balanceado. La repetición creó cero registros duplicados. No transmite a DIAN ni representa pagos u operación laboral real. |
| P1        | FUNCIONAL PARA DEMO; REVISIÓN LABORAL OPERATIVA PENDIENTE              | Liquidar prima semestral de empleados activos por lote y generar un comprobante PDF por empleado. | Preview muestra fuentes, bases, días y fórmula; aprobación congela snapshots y correcciones; PDFs inmutables quedan vinculados al Expediente e idempotentes ante reintentos.                                                                                                                                                       | PR #159 y las pruebas Browser E2E actuales cubren el lote de 100 empleados, corrección aprobada, 100 PDFs publicados, hashes y descarga pese a perder conexión del navegador. El MVP sigue limitado a enero–junio; el segundo semestre está deshabilitado hasta resolver el corte de diciembre. La revisión laboral independiente sigue pendiente para uso operativo; pagos, Tesorería y Ledger están fuera.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P1        | IMPLEMENTADA PARA ESCENARIOS SOPORTADOS; PRUEBA POR OPERADOR PENDIENTE | Estructurar afiliaciones/novedades y exportar aportes de nómina a PILA.                           | Generar y descargar archivos tipo 1/2 desde snapshots aprobados; conservar tenant, período, actor, snapshots fuente, reglas/versiones y hashes; exigir permisos, auditoría, idempotencia, verificación de integridad y bloqueo ante brechas. Distinguir generación, validación local, aceptación del operador, liquidación y pago. | ADR-013 aprobada con cambios. PR #278 implementa composición local; PR #279 añade historial append-only, archivos privados, hashes, versionamiento, auditoría y descargas protegidas. Los E2E verifican desde la UI persistencia, idempotencia, bytes descargados, el caso ING parcial, el RET mensual y el par ING+RET mensual acotado. PR #324 añade RET a Payroll y PR #331 añade el caso ING+RET desde snapshots aprobados. Solo dependientes estándar 01/00 completos; correcciones aprobadas y brechas bloquean. Ningún operador ha sido probado; sin transmisión, planilla N, cotizante 75 ni pago.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

### Exportación CSV de reportes contables — PR #290 integrado

- Los reportes se consultan desde el Ledger con filtros tenant-scoped y son de
  solo lectura. Esta mejora descarga el resultado presentado en la interfaz:
  para informes paginados, únicamente la página actualmente cargada; para
  balances y estados financieros, el resultado completo de la consulta.
- El archivo usa punto y coma como separador y coma decimal para Excel en
  configuración regional colombiana. Los campos de texto se entrecomillan,
  se escapan comillas y se antepone un apóstrofo a valores que podrían
  interpretarse como fórmulas.
- No consulta movimientos adicionales ni modifica el Ledger. El Browser E2E
  verifica la descarga y sus datos; CI y Browser E2E post-merge pasaron.

### Persistencia de intentos de factura electrónica — PR #291 fusionado

- El servicio en `main` registra identidad de evento y payload antes de
  cualquier llamada externa, crea
  intentos numerados y conserva resultados y transiciones append-only.
- Las tablas tienen RLS y claves foráneas compuestas tenant-scoped. La evidencia
  normalizada se almacena mediante `StorageService` con key tenant-scoped,
  límite de tamaño, MIME permitido y SHA-256; aceptación o rechazo solo cambia
  el estado fiscal terminal cuando existe la evidencia requerida.
- El servicio permite reintentar un fallo técnico únicamente si el proveedor
  confirmó que no recibió el envío; un intento interrumpido o ambiguo exige
  conciliación. No hay endpoint, worker, interfaz ni adaptador MATIAS, y el
  servicio todavía no hace llamadas externas. Esta base no es una capacidad de
  facturación electrónica utilizable por clientes ni demuestra conformidad o
  aceptación de DIAN.
- La siguiente integración sigue pendiente de validar el contrato del proveedor
  en sandbox. Antes de transmisión real faltan resolución segura de credenciales
  por tenant, endpoint/worker conectados, operación observable y pruebas de
  sandbox.

### Antecedente FSP y checks del PR #250 — 2026-11-03

- La auditoría detectó que AT2 v30 diferencia el destino de los campos 51/52
  según estado de afiliación pensional S/N para períodos desde 2025-07-01,
  pero el snapshot v6 de `main` no conserva ese dato. Esta rama lo congela en
  v7 cuando una afiliación única cubre todo el período. El preflight y el
  mapper bloquean esos importes desde 2025-07-01, incluso con S/N capturado o
  cuando un snapshot previo los marca `READY`; no se
  infiere el estado desde el fondo ni desde la declaración de fuente única.
- CI y Browser E2E de #250 pasaron; Vercel Preview terminó en verde después de
  liberarse el límite de cuota.
  #250 ya está integrado en `main`; ese no es el bloqueo vigente.

### Captura histórica del estado pensional para FSP — 2026-11-03

> Esta sección registra la conclusión vigente al 2026-11-03. Su bloqueo general
> desde 2025-07-01 fue supersedido por la revisión normativa del 2026-11-04,
> documentada abajo; se conserva como historial de la decisión y del PR #254.

- La rama `codex/goal02-pila-fsp-affiliation-status`, basada en `main` con
  #250 fusionada, agrega el campo S/N nullable a la historia tenant-scoped de
  afiliaciones. El dato se captura en alta manual, afiliación inicial e
  importación Excel; no se deduce desde el nombre del fondo ni se completa en
  filas históricas. Las importaciones anteriores sin esa columna se aceptan;
  si una afiliación existente coincide en los demás datos, conserva el estado
  ya capturado en vez de borrarlo.
- Los snapshots PILA nuevos pasan a v7 y congelan el estado solo si una única
  afiliación cubre todo el período. La revisión de fuentes oficiales encontró
  que la Circular 028/2025 suspendió ajustes de la Resolución 467 relacionados
  con la Ley 2381 salvo excepciones, y que C-264/2026 fijó el 2027-04-01 para
  las disposiciones exequibles del sistema nuevo, condicionando otras a
  subsanación. La conclusión de esa revisión fue bloquear 51/52 desde
  2025-07-01 incluso con S/N capturado; esa conclusión quedó supersedida por la
  revisión oficial del 2026-11-04. Los snapshots v1–v6 no se reescriben.
- La migración es aditiva: agrega una columna nullable y una restricción S/N,
  sin backfill. Tras almacenar afiliaciones/snapshots financieros no se debe
  revertir borrando la columna; corregir hacia adelante conserva la evidencia.
  Esta captura no habilita serialización ni descarga: el preflight continúa con
  `archivoGenerable=false` y `estadoArchivo=NO_IMPLEMENTADO`.
- Fuentes normativas: [Resolución 0467 de 2025](https://www.minsalud.gov.co/sites/rid/Lists/BibliotecaDigital/RIDE/DE/DIJ/resolucion-0467-de-2025.pdf), [Circular Externa 028 de 2025](https://www.minsalud.gov.co/Normatividad_Nuevo/Circular%20Externa%20No%20028%20de%202025.pdf) y [Sentencia C-264 de 2026](https://www.corteconstitucional.gov.co/relatoria/2026/C-264-26.htm). La interpretación del estado operativo post-suspensión sigue pendiente; no se infiere a partir del estado S/N.

### Continuación PILA: serialización segura y revisión normativa — 2026-11-04

> La decisión de bloqueo descrita en esta captura quedó supersedida por la
> corrección del 2026-11-04 más abajo; se mantiene aquí como registro histórico.

- Los PR #264–#267 están integrados en `main` (`511f4e8`). #264 permite el
  blanco de diez posiciones del campo 9 únicamente para encabezados de planilla
  E; #265 rechaza serializar candidatos con campos no resueltos o incompletos;
  #266 y #267 corrigen la guía de snapshots aceptados y el rango de versiones
  mostrado en errores de ubicación laboral. CI, Browser E2E y publicación de
  imagen API post-merge pasaron. No se compone ni descarga un archivo.
- Revisión normativa hecha el 2026-11-04: la Circular Externa 028/2025 enumera
  los ajustes de la Resolución 467 que continúan implementándose; los campos
  FSP 51/52 no aparecen en esa lista. La Sentencia C-264/2026 fija el
  2027-04-01 para las disposiciones de la Ley 2381 declaradas exequibles y
  condiciona otras al trámite de subsanación, pero no dicta una regla PILA
  específica para esos campos. La Resolución 1529/2026 modifica los anexos
  PILA por otros cambios; su referencia al “cotizante 51” es un código de tipo
  de cotizante y no resuelve los campos 51/52 de subcuentas FSP. A la fecha de
  revisión no se encontró una instrucción oficial posterior que reconcilie el
  tratamiento ni la fecha de aplicación de esos campos.
- Se mantiene el bloqueo conservador desde 2025-07-01, incluso con estado S/N
  capturado: esa captura ya no es la brecha pendiente; sigue faltando una regla
  operativa oficialmente reconciliada y versionada para el período. La
  conclusión es una protección del producto ante evidencia incompleta, no una
  determinación de que los aportes estén prohibidos. Para levantarla se requiere
  evidencia oficial específica para las fechas/campos afectados; cualquier
  declaración de compatibilidad seguirá requiriendo pruebas del operador.
- Fuentes revisadas: [Circular Externa 028/2025](https://www.minsalud.gov.co/Normatividad_Nuevo/Circular%20Externa%20No%20028%20de%202025.pdf), [Sentencia C-264/2026](https://www.corteconstitucional.gov.co/relatoria/2026/C-264-26.htm), [Resolución 1529/2026](https://normativa.colpensiones.gov.co/colpensiones/compilacion/docs/resolucion_minsaludps_1529_2026.htm) y [página oficial PILA de MinSalud](https://www.minsalud.gov.co/Proteccion-Social/Paginas/pila.aspx).

### Corrección normativa de los candidatos FSP 51/52 — 2026-11-04

- **Hechos oficiales actualizados:** la Circular 028/2025 suspendió los
  ajustes de Resolución 467 vinculados a Ley 2381 salvo una lista explícita
  que no incluye 51/52. La compilación vigente de Resolución 2388 marca
  suspendidas las modificaciones 467/2025 a esos campos y remite al texto
  anterior. C-264/2026 dispone vigencia desde 2027-04-01 para los artículos
  exequibles y condiciona otros al trámite de subsanación.
- **Interpretación delimitada:** conservar la regla anterior FSP para
  períodos y pagos anteriores a 2027-04-01. El snapshot S/N queda como
  evidencia histórica; no se usa para enrutar la regla anterior. La fecha de
  corte se deriva de la vigencia diferida del sistema, no de una instrucción
  PILA específica de C-264. Desde el corte se bloquea hasta versionar la regla
  aplicable.
- **Corrección local en la rama aislada:** se retiró el bloqueo general desde
  2025-07-01 de la evaluación FSP y el mapper 51/52. Persisten las guardas de
  alcance de fuente única, dependiente 01/00, mes completo, días aprobados,
  ausencia de novedades/eventos sin segmentar, fecha de pago previa al corte,
  redondeo y conciliación exacta con FSP. Los históricos no se completan ni se
  reescriben.
- **Estado general:** el preflight puede presentar estos dos candidatos para
  los casos soportados; `archivoGenerable=false`, no hay composición/descarga,
  y no se declara aceptación, liquidación o pago por operador. Siguen
  pendientes campos con fuente ausente, segmentación de novedades, fixtures
  integrales y carga de prueba por cada operador.
- Ver [ADR-013](../adr/ADR-013-pila-standard-file-export.md) y la [matriz de
  aceptación](../research/pila/AT2-V30-MVP-ACCEPTANCE-MATRIX.md) para fuentes,
  reglas y casos. La revisión oficial consultó además la [compilación vigente
  de Resolución 2388](https://normativa.colpensiones.gov.co/compilacion/docs/resolucion_minsaludps_2388_2016.htm).

### Prima de servicios: revisión oficial del segundo semestre — 2026-11-04

- El artículo 306 CST vigente fija el pago hasta el 30 de junio y dentro de
  los primeros veinte días de diciembre, y reconoce el semestre trabajado o el
  tiempo proporcional. La jurisprudencia constitucional previa describe los
  semestres de calendario. La LegalApp de MinJusticia, consultada nuevamente
  el 2026-11-04 (artículo fechado en 2018), describe la fórmula proporcional
  `días trabajados en el semestre × medio salario / 180` y aclara que
  incapacidad y licencia de maternidad no reducen días porque el contrato no
  se suspende.
- Esa fórmula general no define cómo fijar antes del día 20 de diciembre la
  base variable y los días 21–31 de un semestre que termina el 31 de diciembre,
  ni cómo ajustar después del pago. No se extrapola el corte de un acuerdo
  colectivo particular.
- **Decisión:** mantener julio–diciembre bloqueado para no emitir una
  liquidación operativa con proyección no validada. No cambia la demo aprobada
  de enero–junio; no crea pagos ni asientos. Fuentes: [CST compilado, art.
  306](https://normativa.colpensiones.gov.co/colpens/compilacion/docs/codigo_sustantivo_trabajo.htm),
  [Sentencia C-871/2014](https://www.corteconstitucional.gov.co/relatoria/2014/C-871-14.htm)
  y [LegalApp de MinJusticia](https://www.minjusticia.gov.co/programas-co/LegalApp/Paginas/Que-es-la-prima-de-servicios-y-que-hacer-si-no-se-reconoce-o-paga.aspx).

#### Revisión adicional — Circular 096 de 2026

- La [Circular 096 del Ministerio del Trabajo, del 13 de agosto de 2026](https://www.alcaldiabogota.gov.co/sisjur/normas/Norma1.jsp?dt=S&i=194018),
  dirigida a empleadores y trabajadores privados, invita a valorar anticipos
  voluntarios de la prima del segundo semestre de 2026. Exige información y
  aceptación del trabajador, documentar el anticipo e imputarlo al pago de
  diciembre o a la liquidación definitiva si el vínculo termina antes. También
  aclara que el anticipo no cambia la causación y que debe reconocerse cualquier
  diferencia a favor del trabajador.
- **Inferencia de producto:** la Circular regula un anticipo voluntario en el
  contexto excepcional que trata; no establece una regla general para proyectar
  y cerrar el cálculo del semestre antes del 20 de diciembre, ni cómo ajustar
  los días y conceptos variables posteriores al corte. No se usa como soporte
  para habilitar una liquidación general de julio–diciembre.
- **Estado:** GOAL ACTIVO: GOAL-02. IMPLEMENTACIÓN BLOQUEADA: el segundo semestre
  de prima sigue pendiente de una regla laboral revisada para fecha de corte,
  base salarial variable y ajuste posterior. ARQUITECTURA DISPONIBLE: la demo
  enero–junio permanece utilizable sin pagos, Tesorería ni Ledger.
- Antes de reabrir el segundo semestre, incluir casos representativos de salario
  fijo y variable, ingreso o retiro durante diciembre, incapacidades y licencias
  que no suspenden el contrato, y anticipo voluntario conciliado con la
  liquidación final. Un responsable laboral debe revisar los resultados
  esperados; la Circular por sí sola no los determina.

### Bloqueo de integración — PR #251

- Verificado el 2026-11-03: CI (`verify`) y Browser E2E están verdes; el check
  Vercel falla con `upgradeToPro=build-rate-limit` y GitHub informa
  `mergeStateStatus=UNSTABLE`. Es un límite externo de builds, no una falla
  atribuible al código. Hasta que se resuelva no se fusiona ni se actualiza otro
  PR fuera de orden; GOAL-02 puede avanzar en trabajo local independiente.

### Rechazo de snapshot PILA v3 en candidatos de aportante y encabezado — 2026-11-03

- El generador actual `buildPilaSourceSnapshot` conserva `schemaVersion: 3` al
  congelar ubicación laboral. El preflight y el mapper de detalle ya aceptaban
  v3, pero los mappers del aportante tipo 1 y encabezado tipo 2 solo aceptaban
  v2; por eso esos candidatos quedaban sin soporte para los snapshots actuales.
- PR #243 se fusionó en `main` como `e5d760b`. Admite v2/v3 únicamente cuando
  `payloadVersion` coincide con `schemaVersion`, y agrega pruebas del candidato
  unitario, agregado y el informe de preparación con ubicación laboral v3.
  También corrige en la matriz el estado real de la cobertura de mes completo
  y las versiones aceptadas por los mappers.
- Verificación local: 187 pruebas focalizadas de API pasaron (3 suites). El
  cambio solo restaura candidatos desde fuentes ya congeladas; no habilita
  serialización, descarga, aceptación de operadores ni compatibilidad. El
  preflight permanece `archivoGenerable=false` y `estadoArchivo=NO_IMPLEMENTADO`.
- CI, Browser E2E y Vercel Preview del PR pasaron antes del merge; los checks
  post-merge de CI, Browser E2E y publicación de la imagen API también pasaron.

### Snapshot PILA v4 con parámetros de cálculo Payroll congelados — 2026-11-03

- La rama `codex/goal02-pila-export-readiness-20261103` incrementa el payload
  independiente PILA a v4. Los snapshots nuevos copian el ID del parámetro
  legal, SMMLV y tramos FSP desde el trace de cálculo de la nómina aprobada;
  no vuelven a calcular ni presentan esos tramos como reglas normativas PILA.
- Preflight y mappers aceptan snapshots v2/v3/v4 solo si `payloadVersion` y
  `schemaVersion` coinciden. Los históricos no se reescriben. El cambio no
  habilita campos 51/52, composición ni descarga.
- Verificación local: typecheck API y 445 pruebas en 6 suites de snapshot,
  servicio, preparación y mappers pasaron. Pendiente: auditoría del diff, PR y
  checks remotos.

La decisión de [ADR-014](../adr/ADR-014-pila-work-center-and-activity-source.md)
fue aceptada. PR #169 (`7d30bdc`) se fusionó con captura de centros ARL y
actividades de riesgo por empleado, asociación opcional con sede, vigencias
auditadas, snapshot PILA v2 y sin backfill. Su Browser E2E cubre el alta,
persistencia y cierre de vigencia; las migraciones se aplicaron en PostgreSQL
16 desechable, sin usar tenants ni entornos reales.

PR #170 presenta en el detalle del período un informe preliminar construido
solo desde snapshots del tenant. Mapea cada evento conocido a sus campos AT2,
bloquea datos no segmentados y detecta listas de eventos ausentes, malformadas
o divergentes entre las copias del snapshot. No calcula Payroll/IBC, mantiene
`archivoGenerable: false` y `estadoArchivo: NO_IMPLEMENTADO`, y expone
`formatVersion: null` con `RECONCILIATION_PENDING` porque la reconciliación
completa de norma y campos sigue pendiente. La página presenta el resultado
como preparación preliminar, no como validación completa para exportar.

El formato de captura de afiliaciones queda versionado por separado de la
versión normativa. La migración de PR #170 actualiza solo los metadatos de
captura, sin renombrar la columna heredada ni reescribir snapshots históricos;
el CI/E2E sincronizado debe aplicar la migración en una base desechable antes
del merge. La captura de eventos
PILA sigue ligada al período indicado; un intervalo que cruce períodos no se
replica automáticamente y queda bloqueado hasta definir y probar cómo se
aprueba en cada planilla afectada. La migración de PR #169 se aplicó con las 73
anteriores en PostgreSQL 16 desechable. No se ejecutó rollback destructivo ni
se accedió a demo, staging o producción.

### Consulta del Ledger en el recorrido financiero de demo — 2026-10-31

- En `main`, la pantalla Contabilidad → Comprobantes informaba que no tenía
  consulta ni detalle, aunque `ReportingService` ya exponía el Libro Diario
  tenant-scoped con movimientos y nombres de cuentas.
- La rama `codex/goal02-accounting-voucher-query` agrega una lista paginada de
  comprobantes contabilizados y el detalle de sus líneas a esa pantalla,
  reutilizando el endpoint de reportes existente; no agrega escrituras,
  migraciones ni modifica el Ledger.
- El escenario Browser E2E financiero extiende la prueba de nómina para abrir
  el comprobante causado, revisar sus cuentas y confirmar que débitos y créditos
  se conservan junto al snapshot aprobado. Desde #179, la factura interna nueva
  también se contabiliza al emitirla, según ADR-011 aceptada para demo; #208
  permite consultar comprobantes de nómina y facturación. La revisión
  contable-fiscal operativa y la integración DIAN continúan fuera de alcance.

## H1 — Fundación de integraciones regulatorias

| Prioridad | Estado      | Iniciativa                                                                 | Criterios de aceptación                                                                                                                        | Dependencias y riesgo                                                                                                                                                                                                                                     |
| --------- | ----------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1        | EN PROGRESO | Aprobar modelo de eventos, evidencia, secretos y adaptadores regulatorios. | ADRs cubren idempotencia, estados, correcciones, retención, permisos, auditoría y cambio de proveedor; proveedor fake con pruebas de contrato. | PR #291 completa la persistencia de intentos/evidencia; esta entrega agrega la orquestación interna de un intento y conciliación. Faltan cliente/proveedor sandbox confirmado, secretos por tenant, endpoint/worker conectado y observabilidad operativa. |

### Contrato inicial de adaptadores regulatorios — 2026-11-05

- ADR-020 acepta un contrato interno específico para facturación electrónica,
  derivado de ADR-005. El puerto usa tenant, factura, evento estable, clave
  idempotente, hash y versión de payload; normaliza resultados a `ACCEPTED`,
  `REJECTED`, `PENDING` o `UNKNOWN`. Una corrección usa evento nuevo y un
  resultado ambiguo requiere conciliación antes de retransmitir.
- El test fake verifica reintento idempotente, conflicto por reutilizar una
  clave con otro contenido/evento, aislamiento entre tenants, identidad distinta
  para correcciones, conciliación y fallo cerrado. La prueba no acredita
  aceptación DIAN ni compatibilidad de proveedor.
- Revisión de ADR-SEC-001 acotada a H1: sus reglas de aislamiento, auditoría,
  secretos y observabilidad son requisitos de diseño, pero el documento sigue
  propuesto y no demuestra que esos controles estén implementados. No se
  acepta la arquitectura general ni se atribuye una garantía de producción.
- En el `main` base `65a85dc`, H1 seguía incompleto: el agregado fiscal y los
  intentos aún no se persistían, y las credenciales no se resolvían por tenant.
  La variable `MATIAS_API_KEY` permanece sin consumidor; no se usa como
  credencial de emisor ni se realiza una llamada externa. PR13 de PR10 requiere
  validar sandbox antes de un adaptador MATIAS real.

### Orquestación interna de intentos — continuación H1

- `ElectronicInvoiceTransmissionService.executeProviderAttempt` inicia el
  intento durable, exige que el identificador/versión del adaptador coincidan
  con el proveedor registrado, llama una vez a `submit` o `reconcile` y persiste
  el resultado normalizado mediante el servicio existente.
- No hay reintento automático. Si la llamada del proveedor lanza una excepción,
  se registra un fallo de resultado incierto sin copiar el texto de la excepción
  ni secretos; el estado queda sujeto a conciliación. La identidad del evento,
  payload y tenant permanece en el contrato aprobado de ADR-020.
- La aplicación aún no registra un adaptador real ni conecta este método a un
  endpoint de ejecución o worker. La consulta de seguimiento tenant-scoped es
  de solo lectura, limitada a las últimas 50 transmisiones y excluye payloads,
  claves idempotentes, rutas de almacenamiento y evidencia. No se transmite a
  MATIAS/DIAN y el seguimiento no constituye un flujo de facturación electrónica
  que los clientes puedan ejecutar. El adaptador real sigue condicionado a la
  matriz sandbox y a resolver credenciales por tenant.

### Dominio fiscal base — PR #285 fusionado en `main`

- El siguiente incremento implementa el primer modelo fiscal persistente,
  separado de `Billing.Invoice`, con líneas snapshot, moneda COP, índices por
  tenant y políticas PostgreSQL RLS. No migra ni reinterpreta facturas internas.
- El snapshot canónico v1 valida identidad básica, fecha, cantidades, importes
  exactos y conciliación aritmética. No calcula ni declara reglas tributarias
  DIAN: esas reglas requieren su propia revisión normativa.
- La migración exige moneda COP, consistencia de totales y numeración antes de
  entrar en procesamiento; triggers congelan cambios y borrado directo del
  documento/líneas después de numerar. La FK compuesta evita adjuntar una línea
  de otro tenant; las pruebas RLS cubren lecturas anidadas, inserciones
  cruzadas y operaciones sin contexto.
- El borrado administrativo de un tenant aún usa la cascada existente; su
  retención y borrado fiscal requieren decisión legal antes de producción, como
  ya establece ADR-005.
- La máquina de estados expresa las transiciones admitidas por ADR-005 y solo
  acepta/rechaza si el caso de uso declara que la evidencia ya se persistió;
  los resultados ambiguos siguen en conciliación. El caso de uso todavía no
  está conectado a endpoints, UI, transmisiones ni proveedor externo.
- Las 89 migraciones se aplicaron en una base PostgreSQL temporal vacía; las
  13 pruebas focalizadas, el typecheck, ESLint y build API pasaron. La base
  temporal se eliminó al terminar.
- PR11 completó el agregado persistente, PR12 quedó integrado en PR #286 y
  PR #291 añadió intentos/evidencia durables. H1 sigue abierto: faltan validar
  el contrato del proveedor en sandbox, credenciales tenant-scoped,
  endpoint/worker conectado y operación observable.

### Emisor y numeración — PR12 completado en PR #286

- El perfil deriva razón social, NIT, dirección, municipio y contacto de
  `Tenant`, evitando duplicar la identidad fiscal. Solo conserva por separado
  las responsabilidades tributarias declaradas por el ADMIN y el ambiente.
- El rango registra la autorización, fecha, vigencia, prefijo de hasta cuatro
  caracteres alfanuméricos y límites numéricos. La validación local no declara
  habilitación DIAN ni aceptación de operador.
- El consecutivo se avanza de forma atómica, tenant-scoped y dentro de una
  transacción ya abierta; la futura emisión debe guardar en esa misma
  transacción la factura snapshot y la transmisión. No hay endpoint para
  consumir números de forma aislada.
- Los rangos conservan historial: sus términos no se editan ni se borran; solo
  pueden inactivarse con motivo auditado. La configuración está disponible
  únicamente para ADMIN y no transmite documentos.
- La migración es aditiva y no reinterpreta facturas internas. Una vez que un
  tenant registre autorizaciones o consuma consecutivos, no se deben borrar las
  tablas ni retroceder numeradores en una reversión; los ajustes posteriores
  deben ser migraciones correctivas hacia adelante.
- La rama candidata validó las 90 migraciones en PostgreSQL temporal; pasan las
  143 suites API (1.833 pruebas), typecheck y build de API/web, ESLint de los
  archivos del cambio, `prisma validate` y el E2E de navegador de configuración
  (1/1). Las bases temporales se eliminaron después de cada ejecución. Esta
  validación local no equivale a los checks de GitHub ni a aceptación DIAN.
- Tras el merge de PR #286, CI, Browser E2E, publicación de imagen API y Vercel
  terminaron en verde sobre `2983eb54a3566645f2d9d83b347c2b3d46b5ff9e`.
- La pantalla y el dominio configuran emisor y rangos; no generan ni transmiten
  documentos. El siguiente hito de la secuencia es validar el contrato real de
  MATIAS en sandbox (PR13), antes del adaptador.

### Preparación de validación MATIAS sandbox — 2026-11-05

- La [guía oficial de Quickstart sandbox](https://docs.matias-api.com/docs/sandbox/quickstart/)
  indica que el entorno es gratuito y no requiere contrato, pero exige una
  cuenta independiente, verificación del correo, inicio de sesión y creación de
  un PAT. La URL publicada es `https://sandbox-api.matias-api.com/api/ubl2.1`;
  las credenciales de producción y sandbox son independientes.
- La guía documenta `POST /invoice`, consultas de estado y simulación de
  rechazos/timeout mediante `X-Sandbox-Force-Status`; todas las respuestas
  sandbox declaran `X-MATIAS-Environment: sandbox`. La [referencia oficial de
  respuestas](https://docs.matias-api.com/docs/response-json/) distingue el
  HTTP del resultado DIAN (`response.IsValid`/`StatusCode`) y advierte consultar
  el estado antes de retransmitir ante timeout o `DOCUMENT_POSSIBLY_SENT`. El
  proveedor describe la respuesta sandbox como simulada; no es aceptación de
  DIAN ni prueba de carga de un operador.
- **Corrección de evidencia al 2026-11-05:** la documentación oficial actual
  recomienda un `uuid` estable para el documento y dice que el mismo número con
  el mismo `uuid` puede reintentarse sin crear otro documento; reutilizarlo para
  otro documento causa conflicto. Por tanto, la afirmación anterior de que las
  páginas revisadas no describían idempotencia quedó desactualizada. Esto es un
  hecho publicado por MATIAS, aún no una conducta verificada mediante llamada
  de sandbox ni una garantía suficiente para omitir la conciliación interna.
- La respuesta de emisión puede ser HTTP 200 con rechazo DIAN; la clasificación
  debe leer `response.IsValid` y `StatusCode`. Para `DOCUMENT_POSSIBLY_SENT`, la
  guía indica consultar estado antes de retransmitir. `StatusCode 98` es
  procesamiento transitorio. No se debe tratar `success: true` como aceptación
  DIAN.
- Se incorporó
  [`MATIAS-SANDBOX-ACCEPTANCE-CHECKLIST.md`](../research/electronic-invoicing/MATIAS-SANDBOX-ACCEPTANCE-CHECKLIST.md)
  con casos de aceptación para host, PAT, respuesta aceptada/rechazada,
  timeout, conciliación, UUID repetido/colisionado y evidencia privada.
- No se registró una cuenta ni se hicieron llamadas al sandbox en esta tarea.
  PR13 necesita una cuenta sandbox con correo verificado y un PAT guardado
  fuera del repositorio para ejecutar la matriz contractual con datos
  sintéticos: autenticación, emisión aceptada, rechazo, timeout ambiguo,
  consulta de estado, descarga de evidencia y comportamiento ante número
  repetido. Se debe registrar request/response sin credenciales y verificar
  que ninguna llamada use el host de producción.
- **GOAL ACTIVO:** GOAL-02. **IMPLEMENTACIÓN BLOQUEADA:** el adaptador MATIAS
  real sigue condicionado a la cuenta verificada, el PAT y la ejecución de la
  matriz sandbox; no hay prueba de aceptación de proveedor. **ARQUITECTURA
  DISPONIBLE:** ADR-020 y la matriz documentada permiten avanzar en el diseño y
  en otros flujos internos; el sandbox no transmite a DIAN y no acredita
  operación productiva.

## H2/H3 — Cumplimiento electrónico

| Prioridad | Estado                                     | Iniciativa                                                | Criterios de aceptación                                                                                                                      | Dependencias y riesgo                                                                 |
| --------- | ------------------------------------------ | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| P2        | PENDIENTE                                  | Facturación electrónica DIAN por proveedor especializado. | Factura fiscal trazable desde Invoice, intentos idempotentes, estados normalizados, rechazo/contingencia y evidencia verificable en sandbox. | H1, ADR fiscal, proveedor, sandbox y custodia de certificados; riesgo normativo alto. |
| P2        | ADR-021 APROBADA; IMPLEMENTACIÓN PENDIENTE | Nómina electrónica derivada de PayrollSnapshot.           | DSNE mensual por beneficiario, derivado de snapshots aprobados, con ajustes y respuestas trazables.                                          | H1, matriz laboral, evidencia de pago/abono, proveedor y sandbox.                     |

### Nómina electrónica: frontera y dependencias del MVP — ADR-021 — 2026-11-08

- ADR-021, aceptada bajo la delegación de Producto al Lead Engineer, define el
  DSNE mensual por beneficiario como documento fiscal independiente de
  `PayrollRun`, desprendible, PILA y Ledger. Puede consolidar snapshots de más
  de un período de pago dentro del mes solo cuando no haya cruces o traslapes y
  el mes del pago/abono se pueda demostrar.
- Hechos verificados en el código de `main`: los snapshots congelan conceptos,
  totales y período, pero no identidad legal completa del emisor/beneficiario ni
  el medio/fecha efectiva del pago. Los rangos de Payroll pueden ser arbitrarios;
  `fechaPrevistaPagoPila` no es evidencia de pago. Payroll sí registra al causar
  el período un comprobante `PAYROLL/CAUSACION` en `PayrollPeriod.fechaFin` y
  acredita salarios por pagar por tercero; no existe estado de pago ni medio de
  desembolso. Si ese asiento representa el primer abono en cuenta tributario y
  si su fecha es la correcta requieren revisión de Contabilidad/Tributario; no
  se debe inferir desde el período. No hay documento ni transmisión de nómina
  electrónica.
- Hechos oficiales revisados: la Resolución 227/2025 compila la Resolución
  013/2021; el DSNE se genera por beneficiario con consolidación mensual, el
  plazo ordinario es dentro de los primeros diez días del mes siguiente, y las
  notas de ajuste conservan referencia al CUNE original. La DIAN publica el
  Anexo Técnico de nómina electrónica como versión 1.0. Concepto 10193/2026
  aclara que transmitir tarde no impide por sí solo la deducción fiscal si se
  cumplen los requisitos sustanciales; no elimina el plazo ordinario.
- Recomendación/decisión de producto: la primera cohorte se limita a empleados
  dependientes estándar ya soportados; no se deben inventar códigos, omitir
  conceptos ni reutilizar datos actuales para reconstruir un documento histórico.
  Correcciones posteriores a validación DIAN se representan como notas de ajuste
  append-only, nunca mutando el DSNE validado.
- **Trabajo pendiente antes de implementar:** matriz revisada por responsable
  laboral de conceptos, deducciones y novedades; origen tenant-scoped y auditable
  de fecha/medio del pago o abono; pruebas representativas con resultados
  esperados revisados; y matriz de proveedor/sandbox. La prueba DIAN debe
  distinguir habilitación, transmisión, validación y operación. La ADR no
  acredita integración ni aceptación de DIAN.
- Fuentes oficiales: [Resolución 227 de 2025](https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0227_2025.htm), [Anexo Técnico en DIAN](https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/documentacion-tecnica-soporte-de-pago-de-nomina-electronica/) y [Concepto 10193 de 2026](https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_10193_2026.htm).
- **GOAL ACTIVO:** GOAL-02. **IMPLEMENTACIÓN BLOQUEADA:** el flujo DSNE
  necesita antes una matriz de conceptos/novedades revisada, un origen auditable
  de pago/abono y la validación de contrato/sandbox del proveedor.
  **ARQUITECTURA DISPONIBLE:** ADR-021 fija la unidad mensual por beneficiario,
  el snapshot regulatorio, las correcciones inmutables y el vínculo contable sin
  doble causación. La [matriz preliminar de conceptos](../payroll/DSNE-MATRIZ-CONCEPTOS-PRELIMINAR.md)
  contrasta el catálogo y snapshots de `main` contra los campos DIAN; identifica
  candidatos y bloqueos, y sigue pendiente de revisión laboral. No constituye
  mapeo normativo aprobado ni habilita transmisión.

## H4 — Operación financiera ampliada

| Prioridad | Estado                                                 | Iniciativa                        | Criterios de aceptación                                                                                                    | Dependencias y riesgo                                                 |
| --------- | ------------------------------------------------------ | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| P2        | IMPLEMENTADA PARA DEMO; VALIDACIÓN OPERATIVA PENDIENTE | Cartera y aplicación de recaudos. | Saldos, vencimientos, pagos parciales y aplicación contra facturas se derivan de hechos trazables y cuadran con el Ledger. | Facturación estable, tercero canónico y caso comercial verificable.   |
| P2        | PENDIENTE                                              | Tesorería y conciliación.         | Obligaciones y pagos se concilian con extractos para un banco/flujo concreto con auditoría e idempotencia.                 | Necesidad real de cliente, Cartera/Payroll/Compras y datos bancarios. |
| P3        | PENDIENTE                                              | Compras y cuentas por pagar.      | Proveedor, obligación, soporte, causación y pago se rastrean hasta el Ledger.                                              | Tercero canónico, aprobaciones y necesidades de proveedor.            |
| P3        | PENDIENTE                                              | Reportes financieros integrados.  | Los reportes se calculan desde fuentes completas; cualquier cobertura parcial se identifica claramente.                    | H4.1–H4.3 o fuentes equivalentes ya verificadas.                      |

### Cartera y aplicación de recaudos — 2026-11-03

- ADR-019 fue aceptada por delegación explícita de Producto. Define recaudos
  recibidos en COP aplicados a facturas internas emitidas, vencimiento explícito
  para facturas nuevas, saldo derivado desde aplicaciones activas y reversión
  append-only con comprobante de Ledger.
- La implementación candidata agrega el formulario de recaudo al detalle de la
  factura y la consulta de vencido/al día al listado. El Browser E2E en
  PostgreSQL 16 desechable verificó emisión y asiento, abono parcial, repetición
  idempotente, bloqueo de cancelación, reversión y dos solicitudes concurrentes
  donde solo una pudo aplicar al saldo disponible. No acredita aceptación
  operativa de un cliente ni revisión contable-fiscal.
- La migración habilita y fuerza RLS para recaudos, aplicaciones y reversos. La
  suite PostgreSQL verifica con un rol `NOSUPERUSER NOBYPASSRLS` que cada tenant
  vea únicamente sus filas y que las consultas sin contexto de tenant no
  devuelvan registros. El cálculo de saldo ejecuta bajo `TenantPrismaService`.
- Quedan fuera: recaudos no aplicados, anticipos, devoluciones, conciliación
  bancaria, transmisión DIAN, manejo de intereses y operación de tesorería. La
  interfaz de captura admite aplicar un recaudo a una o varias facturas del
  mismo cliente y tenant, hasta 100 por solicitud; la API valida los saldos y
  el total antes de contabilizar. PR #251 integró el flujo en `main`, y PR #256
  añadió al seed local una demostración del reparto entre dos facturas.
- La migración es aditiva y conserva las facturas históricas sin vencimiento.
  Una vez existan recaudos reales no debe revertirse eliminando esas tablas; se
  debe corregir hacia adelante para preservar evidencia financiera.
- El `prisma migrate diff` posterior a aplicar las 82 migraciones en PostgreSQL
  16 no reporta diferencias en las tablas nuevas de recaudos. Sí muestra
  diferencias heredadas en nombres de índices/restricciones de Expediente,
  prima y generación de documentos, además de la FK de plantilla del lote de
  contratos. No se modifican en esta entrega; se deben auditar por separado
  antes de diseñar una migración que dependa de esos objetos.
- Validación local actual: 30 pruebas de Billing/autorización, 11 pruebas RLS,
  typechecks API/web, builds API/web y Browser E2E financiero (1/1) pasan.

### Reparto de recaudos y cartera en demo — estado actualizado 2026-11-04

- PR #251 fusionó en `main` la captura multi-factura desde una factura: consulta
  facturas pendientes del mismo cliente y tenant, limita la selección a facturas
  emitidas con comprobante activo de Ledger, y deriva el saldo desde aplicaciones
  de recaudos vigentes.
- El operador distribuye el valor recibido entre una o más facturas; el total
  se deriva de los importes en centavos, se limita a 100 facturas y debe coincidir
  con la suma de aplicaciones que valida el servicio existente. La UI rechaza
  valores que no pueda representar exactamente en centavos.
- El historial identifica todas las facturas afectadas. Como el servicio solo
  soporta reversar el recaudo completo, la UI lo confirma explícitamente y
  presenta el total y las facturas antes de pedir el motivo.
- PR #256 amplió el seed local y su Browser E2E para mostrar un recaudo aplicado
  a dos facturas, saldos resultantes y comprobante CI balanceado. La extensión
  no agregó migraciones y mantiene el seed restringido a bases locales de
  desarrollo/test. Sus checks pre-merge y post-merge pasaron.
- La aceptación operativa de un cliente sigue pendiente. Esta capacidad no añade
  anticipos, pagos sin aplicar, reversos parciales ni conciliación bancaria.

### Resumen de cartera en el dashboard de Facturación — 2026-11-04

- El dashboard presenta total emitido, recaudo aplicado y cartera pendiente,
  calculados en una consulta tenant-scoped desde facturas emitidas y aplicaciones
  activas. Las aplicaciones reversadas quedan excluidas; la cartera se deriva
  como emitido menos aplicado, sin persistir un saldo mutable.
- El Browser E2E del seed financiero verifica los totales desde la UI con la
  demo multi-factura. El recaudo refleja aplicaciones internas y no representa
  conciliación bancaria.

## Evidencia inicial (corte 2026-10-29) y límites vigentes

- El corte inicial de `main` en `be14542b` contenía Billing sin posteo al
  Ledger. Esa evidencia es histórica: los PR #179, #216 y #217 integraron la
  emisión interna, su causación/reversión y el escenario sintético de demo;
  #208 añadió consulta de comprobantes. La tabla superior registra el estado
  actual y la aceptación operativa del tenant demo sigue pendiente.
- La afirmación inicial de una tasa fija del 19% dejó de ser vigente antes del
  corte actual. En `BillingService.createInvoice`, las líneas nuevas congelan
  `porcentajeImpuesto` y `valorImpuesto`; el MVP acepta tasas explícitas de
  0%, 5% y 19%, con redondeo por línea. Las pruebas de `billing.service.spec.ts`
  cubren tasas configuradas por producto y líneas manuales. Esto no acredita
  clasificación tributaria ni factura electrónica DIAN.
- En `apps/api/prisma/schema.prisma`, `Empleado.eps`, `arl`, `fondoPension` y
  `cajaCompensacion` son campos `String?`; no guardan identificadores
  normalizados ni vigencias de afiliación y permanecen como campos heredados.
  Los modelos de historial agregados por #223–#227 capturan fuentes nuevas y
  las copian a snapshots posteriores sin backfill. No se encontró un
  exportador PILA completo: hay serializer de registro, mappers candidatos y
  preflight, pero no composición ni descarga de archivos tipo 1 y tipo 2.
- La [página oficial de PILA de MinSalud](https://www.minsalud.gov.co/Proteccion-Social/Paginas/pila.aspx)
  se revalidó el 2026-11-02: la descarga directa del enlace a
  `anexo-tecnico2-cotizantes.pdf` identifica AT2 v30, fechado 2026-07-24
  (336 páginas; SHA-256
  `BBB3C2D0486FD7D3934BD640D8E68C60D33686B1604E8EFAA980139FB5686D33`), e
  incluye la Resolución 1529 de 2026 entre los actos incorporados. La
  [Resolución 1529 de
  2026](https://www.minsalud.gov.co/sites/rid/Lists/BibliotecaDigital/RIDE/DE/DIJ/resolucion-1529-de-2026.pdf)
  (58 páginas, 24 de julio) modifica partes del AT2 y el AT3 con plazos
  escalonados. La matriz debe cotejar las reglas consolidadas de v30, sus hitos
  de vigencia y normas posteriores, sin duplicar cambios incorporados. Se
  verificó que los cambios de identificación de los campos tipo 1 (3 y 18) y
  tipo 2 (4 y 75) aplican a
  pagos desde 2026-10-01 para pensiones del período 2026-09. Las aclaraciones
  de planilla E tienen otro hito: pago desde 2026-11-01 para salud del período
  2026-11; el AT2 v30 también conserva inicialmente esa fecha técnica para el
  cotizante 75, que queda fuera del MVP. La Resolución 2483 posterior movió el
  inicio de operación del mecanismo al 2027-03-01, pero la propuesta para
  modificar 5.87/5.91 seguía en consulta pública al 2026-11-04 y no se trata
  como norma expedida. La matriz completa aún debe reconciliar cada regla de
  AT2 v30, sus hitos de vigencia y normas posteriores. La selección de reglas
  por período/fecha prevista de pago de aportes PILA se aplicará solo a hitos
  cuya vigencia dependa de ambos datos; esa previsión es distinta de la fecha
  de pago del salario y no confirma que se pagaron los aportes.
- La [Sentencia C-264 de 2026 de la Corte Constitucional](https://www.corteconstitucional.gov.co/relatoria/2026/C-264-26.htm)
  fija el 2027-04-01 para la entrada en vigencia de las disposiciones
  exequibles del nuevo sistema pensional; los apartes devueltos para
  subsanación no tienen fecha cierta. El código mantiene los campos 46–47
  bloqueados cuando el período o la fecha prevista de pago alcanza ese corte,
  y no deduce la nueva regla desde la tarifa anterior.
- **Exactitud de parámetros de nómina demo:** la auditoría detectó que
  `apps/api/prisma/seed.ts` fechaba en 2026 y citaba normas de 2024, pero
  cargaba cifras de 2025. La preparación local corrigió los valores a SMMLV
  $1.750.905, auxilio $249.095 y UVT $52.374, y actualizó las referencias en
  el seed y los documentos de Payroll. A 2026-10-30 el Consejo de Estado había
  revocado la suspensión provisional del Decreto 1469/2025 y este seguía
  vigente, pendiente el fallo de fondo. La prueba aislada aplicó las
  migraciones y ejecutó el seed dos veces en PostgreSQL desechable; los tres
  valores quedaron persistidos y la repetición fue idempotente. No se ejecutó
  contra ninguna base de usuario. Falta validar las demás reglas antes de usar
  Payroll 2026 con clientes.
  Fuentes: [Consejo de Estado, 17-07-2026](https://www.consejodeestado.gov.co/ordenesdeldia/prensa/fina.php),
  [Decreto 1469 de 2025](https://cancilleria.gov.co/normograma/compilacion/docs/decreto_1469_2025.htm),
  [Función Pública, Decreto 1470 de 2025](https://www1.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=274217),
  [DIAN, Resolución 000238 de 2025](https://www.dian.gov.co/normatividad/Normatividad/Resoluci%C3%B3n%20000238%20de%2015-12-2025.Pdf).
- Hay evidencia de carga por archivo plano en varios operadores: [SOI](https://www.soi.com.co/empresa-servicios-de-soi),
  [Enlace Operativo/SuAporte](https://www.enlace.com.co/hubfs/Manuales/C%C3%B3mo%20cargar%20un%20archivo%20plano%20en%20SuAporte.pdf?hsLang=es-co)
  y [Aportes en Línea](https://www.aportesenlinea.com/Documents/Instructivo%20Corrector%20por%20Pantalla%20v.1.3.pdf)
  documentan ese flujo. Esto respalda investigar un archivo estándar común,
  pero no demuestra que cualquier operador acepte un archivo idéntico ni que
  aplique las mismas validaciones.
- Los recorridos Browser E2E incluyen un escenario financiero combinado en un
  tenant descartable: crea cliente, producto y factura interna, y luego prepara
  una nómina sintética aprobada, la contabiliza desde la UI y verifica que el
  comprobante del Ledger y el snapshot sobreviven una recarga. El E2E de
  facturación también verifica el asiento y su anulación; #208 añade la consulta
  paginada del detalle de comprobantes a la pantalla de Contabilidad.
- La primera corrida del recorrido detectó que el precio Decimal de un producto
  llegaba como texto a `CreateInvoiceDto` y la API respondía 400. El formulario
  convierte ahora ese precio a número al seleccionar el producto; el recorrido
  E2E cubre selección, emisión y persistencia de la factura.
- La entrega local de causación añade a la pantalla de período la acción ADMIN,
  el preflight visible y el comprobante persistido con sus movimientos. La rama
  apilada agrega el ciclo de correcciones post aprobación y la lectura del
  comprobante de ajuste. #151, #155, #156, #157 y #158 ya están fusionadas en
  `main`; el flujo de nómina conserva su snapshot y causación. La emisión de
  facturas internas al Ledger se implementó en #179 tras la aceptación de
  ADR-011 para demo; su revisión contable-fiscal operativa sigue pendiente.
- La rama `codex/goal02-financial-demo-data` implementó un seed local idempotente
  para dos clientes, tres productos, tres facturas internas, un empleado y su
  tercero contable, un centro de costo y una nómina sintética con causación en
  Ledger. La prueba Browser E2E valida aislamiento frente a otro tenant,
  persistencia, reejecución sin duplicados y lectura desde Facturación y Nómina.
  La rama también conecta cada obligación de salarios con el tercero canónico
  por tipo y número de documento, exigido por la cuenta PUC 250505, y conserva el
  centro de costo requerido por las cuentas de gasto. La entrega se fusionó en
  el PR #157 (`c04d029`), cuyos checks CI, Browser E2E y Vercel Preview
  terminaron exitosamente. El seed no se ha ejecutado sobre el tenant del
  usuario.
- `Decisiones de Producto.md`, `ENGINEERING_PLAYBOOK.md` y
  `LA_OFICINA_NITIDA_CONTEXT.md` no existen en la raíz ni aparecen en el
  inventario de archivos del checkout consultado. El plan usa `PROJECT_STATE.md`,
  documentación de Goals y código real; la ausencia queda registrada hasta que
  esos documentos se recuperen o se confirme que fueron retirados.
- No se inspeccionaron ni modificaron bases de staging o producción. No se
  generaron datos financieros ni se transmitió información a DIAN/UGPP.

## Estado de Goal y dependencias de entrega — 2026-10-31 (actualizado tras #162)

- **GOAL ACTIVO:** GOAL-02; GOAL-01 continúa pausado y conservado.
- **Integración:** #151, #152, #153, #155, #156, #157, #158 y #159 están
  fusionadas en `main`; #159 se fusionó como `400c562` y #154 como `76956b0`.
  Los checks CI, Browser E2E y Vercel de ambas PR terminaron exitosamente.
- **ADR-011:** aceptada para facturación interna de demo. #179 implementa el
  asiento al emitir facturas nuevas y su reversión auditable al cancelarlas;
  revisión contable-fiscal operativa sigue pendiente. No habilita DIAN ni
  contabilización retroactiva de facturas históricas.
- **Prima:** ADR-012 está aprobada con condiciones. #159 añadió el flujo
  enero–junio y un Browser E2E que generó y descargó el PDF desde Expediente en
  PostgreSQL desechable. El flujo es prototipo para demo; revisión laboral
  independiente sigue pendiente antes del uso operativo. Las migraciones no se
  aplicaron a demo/staging/producción; pagos, Tesorería y Ledger quedan fuera.
  La PR #167 se fusionó en `main` (`8a38006`) y amplió el Browser E2E a 100
  empleados: desconecta el navegador tras aprobar, confirma `PROCESANDO` sin
  conexión, espera los 100 PDFs en Expediente y valida una descarga al volver.
  La PR #168 muestra el avance acumulado, pendientes y errores y verifica la
  barra accesible 100/100 al reconectar. Los checks de #168 deben ejecutarse
  sobre esta rama sincronizada antes del merge.
- **PILA:** ADR-013 está aprobada con cambios y la matriz normativa fue
  presentada. Se comprobó directamente AT2 v30 y las disposiciones de la
  Resolución 1529/2026 sobre campos de identificación y plazos; falta
  reconciliar el layout y todas las reglas. El MVP cubre solo dependientes
  estándar, conserva afiliaciones con vigencia y no mapea automáticamente
  texto libre.
  Aún no se genera ni transmite un archivo, no se declara compatibilidad de
  operadores sin pruebas reales, y no se realizan liquidación o pago.
- **Estado de preparación:** PR #160 incorpora la etapa de afiliaciones manuales;
  CI, Browser E2E y Vercel Preview pasaron. PR #162 captura una fecha prevista
  de pago de aportes PILA en el período y la conserva en snapshots nuevos; no es
  el pago del salario ni evidencia de que se pagaron los aportes. La fecha
  seleccionada para cada exportación y las versiones aplicadas deberán quedar
  registradas sin reescribir el snapshot laboral. El Browser E2E dirigido pasó
  localmente contra PostgreSQL efímero; encontró y permitió corregir la
  expectativa del BFF (200) y el desfase de un día al mostrar fechas calendario.
  El PR #162 se fusionó en `main` el 2026-10-31 como `a459683` después de que
  CI, Browser E2E y Vercel Preview terminaron exitosamente. El bloqueo temporal
  de facturación de Actions quedó resuelto. Aún se requiere
  reconciliar reglas AT2/Resolución 1529, comprobar catálogos, completar datos
  patronales y laborales y calcular días/IBC por subsistema antes de generar
  tipo 1/2.
- **Captura fuente PILA en preparación:** una rama basada en el merge de #162
  agrega una captura por tenant de
  empresa, empleado, contrato, sede y afiliaciones vigentes al generar o
  recalcular nómina, y la copia a un payload PILA separado cuando se aprueba.
  También agrega una ficha de aportante PILA editable solo por ADMIN, con
  auditoría de campos cambiados (sin copiar sus valores a la metadata) y
  captura inmutable en el payload aprobado. La ficha no asigna valores por
  defecto ni convierte datos heredados, y todavía no valida todos los códigos
  contra catálogos oficiales.
  Los snapshots históricos permanecen en `NULL`, no se consulta el maestro al
  exportar para rellenarlos y `pilaSource` se excluye de la lectura del período.
  Las pruebas unitarias dirigidas verifican que se conserve el historial
  de afiliación que cambia dentro del período, que afiliaciones y sedes se
  consulten con tenant/fechas explícitos y que el endpoint ordinario no incluya
  el payload PILA. También cubren salario básico y tipo salarial PILA 40–41;
  registra novedades fuente e IBC independiente por subsistema solo desde un
  concepto único identificado; fuentes ausentes o ambiguas quedan sin valor.
  El tipo de salario PILA X/F/V se declara en Empleado y se copia en el payload
  al calcular/recalcular; X debe coincidir con el indicador integral vigente.
  Los registros históricos sin clasificación siguen en null y no se
  completan automáticamente. La ausencia de conceptos variables no se toma
  como salario fijo. La clasificación todavía no tiene vigencia laboral; un
  cambio dentro del período no es segmentable y debe bloquearse. Con AT2 v30,
  captura 30 días
  independientes para los cuatro subsistemas
  solo en un mes calendario completo, con empleado, contrato y afiliación que
  cubren todo el período, cotizante 01 con subtipo explícito 00 y sin novedades;
  si falta una condición, conserva null y códigos de bloqueo. Esto es
  preparación de
  snapshot y no valida ni genera el archivo PILA.
  El tipo queda sin resolver cuando hay devengos que el modelo no permite
  clasificar con seguridad. El salario original se conserva sin redondeo; la
  proyección del campo 40 solo admite enteros seguros no negativos y bloquea
  valores ausentes o con centavos. Todavía falta validar su aplicabilidad por
  tipo de cotizante. El typecheck y el lint del código de
  producción pasan. Las
  73 migraciones aplicaron correctamente en PostgreSQL desechable, se
  confirmaron las tres columnas nuevas y la integración de `PayrollService.aprobar`
  persistió el payload PILA aprobado en una base PostgreSQL efímera. La prueba
  no accede a bases de usuario. La captura es un prerrequisito del exportador;
  no cubre todos los campos obligatorios, no compone ni valida archivos tipo
  1/2 y aún no constituye una capacidad utilizable por clientes.
- La relectura del AT2 v30 (pp. 91–94 y 103–104) confirmó una brecha que debe
  guiar el siguiente incremento: tipo 2 exige cuatro conteos independientes
  de días (pensión, salud, riesgos, CCF) y cuatro bases (salario básico e IBC
  por subsistema); el Payroll actual conserva un solo IBC y las novedades no
  tienen intervalos PILA. AT2 permite más de un detalle 02 por persona en
  casos definidos de ingreso/retiro o cambio de IBC y asigna al aportante el
  cálculo de IBC ante novedades concurrentes. No iniciar la composición del archivo con
  un IBC/días generales repetidos: primero congelar segmentos, bases y días
  autorizados por Payroll, con fixtures y valores esperados revisados.
- AT2 v30 también exige el campo 95 (IBC de otros parafiscales) para cotizante 01. La [Ley 21 de 1982, artículo 17](https://www.funcionpublica.gov.co/eva/gestornormativo/norma_pdf.php?i=4827)
  define su base con factores salariales y descansos remunerados; el
  [artículo 49 de la Ley 789 de 2002](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=6778)
  aplica el 70% al salario integral. `PayrollCalculator` conserva un IBC común
  para cotizaciones; el campo 95 no puede reutilizarlo porque Payroll todavía
  no modela el importe pagado por vacaciones ni la naturaleza salarial de
  `BONUS`.
- La preparación local agrega la regla versionada candidata
  `CO_PARAFISCAL_BASE_V1` al payload PILA: para dependientes estándar de mes
  completo, deriva el campo 95 de `SALARIO_BASE` y horas extra solo cuando su
  valor coincide con novedades aprobadas; excluye `AUX_TRANSP` y no toma como
  fuente deducciones, aportes patronales ni provisiones. La matriz del ADR
  enumera el catálogo actual. El caso de salario integral usa 70%. Se probaron
  los fixtures de salario fijo, exoneración sin conceptos ICBF/SENA, salario
  integral, horas extra, bonificación ambigua y vacaciones sin concepto de
  descanso pagado. Las últimas dos, los meses parciales, valores fuente
  inválidos y conceptos nuevos quedan bloqueados. La prueba dirigida del
  snapshot pasó localmente (21 casos) y `PayrollService` conservó la regla al
  aprobar (93 pruebas del servicio pasaron); también pasaron typecheck y lint de
  los dos archivos de snapshot. Aún falta revisión laboral de los resultados y el
  fixture de vacaciones con un concepto salarial de descanso que Payroll
  todavía no puede producir.
  La primitiva de formato existe, pero aún no hay un exportador PILA completo ni archivos utilizables por clientes.
- **Primer operador candidato para pruebas PILA:** SOI, planilla E, por su
  documentación de cargue de archivos planos de empresa y autocorrector para
  errores del archivo. Es una decisión de planificación, no compatibilidad
  verificada: no hay carga real ni evidencia de aceptación; eso requiere
  acceso de prueba al aportante y resultado del portal.
- No se ejecutó el seed financiero ni se accedió a staging, producción, VPS u
  OCI; no se transmitió información a DIAN/UGPP.

### Continuación de PILA — 2026-11-01

- PR #163 (`beccd57e`), #164 (`1460262`) y #165 (`907f727`) se auditaron y
  fusionaron en ese orden después de pasar CI, Browser E2E y Vercel.
- En el informe preliminar de PR #164, el perfil del aportante ya conservaba
  la respuesta sobre acciones especiales y su clase. La auditoría detectó que
  no se bloqueaban acciones declaradas o sin confirmar, clases A/B sin
  contrastar el total de cotizantes, ni clases C/D sin evidencia de elegibilidad.
  PR #166 incorpora bloqueos para los campos 26, 7, 33, 34 y 76, conteos A/B y
  consistencia con Ley 1429, sin declarar el archivo generable ni ampliar el MVP.
- PR #167 (`8a38006`) se fusionó después de probar el procesamiento en segundo
  plano con 100 empleados y pérdida de conexión del navegador. PR #168
  (`5b17004`) se fusionó tras añadir y probar el avance de documentos
  publicados, pendientes y con error.
- La implementación de PR #169 agrega centros declarados a la ARL y
  asignaciones fechadas de actividad económica por empleado, con sede
  opcional, historial auditado, aislamiento por tenant y sin inferir datos de
  campos heredados. La migración no hace backfill; `pilaPayload` v2 congela
  centro, actividad, vigencias y versión normativa y mantiene lectura de
  snapshots v1. La captura valida solapamientos, afiliación ARL y clase de
  riesgo.
- El catálogo versionado incluye 1.018 códigos extraídos del anexo del Decreto
  768/2022; se registra el hash del PDF y se omiten descripciones no verificadas.
  El E2E cubre alta de centro, asignación, persistencia y cierre de vigencia.
  Siguen pendientes una revisión funcional de Nómina con constancias
  anonimizadas y confirmar el formato del campo 62 con AT2 y operadores. Esta
  capacidad aún no serializa ni transmite archivos PILA.
- PR #170 distingue códigos de evento conocidos, códigos fuera del MVP y
  payloads v2 sin lista válida o con copias divergentes. Cada bloqueo apunta al
  campo AT2 correspondiente. El informe de eventos no confirma la norma
  completa y conserva el archivo como no implementado; segmentación de días e
  IBC y fixtures normativos revisados siguen pendientes.

- PR #173 agrega una prueba unitaria de recuperación del trabajador de prima
  después de que vence su lease: cuando ya existe el PDF, el worker publica el
  artefacto existente y completa el lote sin volver a renderizarlo. La prueba
  simula la interrupción y recuperación; no equivale a una prueba de reinicio
  real del proceso ni a aceptación end-to-end.
- PR #174 amplía el preflight PILA con límites de campos numéricos de nueve
  posiciones y longitudes/caracteres AT2 para identificaciones, nombres, datos
  del aportante y representante. Los excedentes bloquean sin truncarse y las
  pruebas cubren máximos y desbordamientos. Esto sigue siendo validación
  preparatoria: no serializa registros, no hace `archivoGenerable` verdadero y
  no acredita carga o compatibilidad de operador.
- La continuación del preflight del archivo tipo 1 valida fax numérico,
  caracteres y dominio del correo, y la identificación del representante
  contra CC/CE/PA/CD. La identificación puede omitirse para persona natural
  solo si no se diligencia parcialmente. También limita el documento del
  aportante por tipo (incluida longitud exacta para PE), exige DV cero para
  persona natural y aplica la regla AT2 de usar el código como nombre de
  sucursal cuando no existe nombre. El preflight sigue sin serializar ni
  habilitar la descarga PILA.
- El mapa del encabezado tipo 2 (22 campos) encuentra que AT2 asigna al
  operador modalidad, período de otros sistemas, radicación, fecha efectiva de
  pago y código de operador; el snapshot no autoriza inventarlos. El campo 16
  de salud tiene período cotizado como fuente candidata y el 20 suma IBC CCF,
  no salario bruto. SOI confirma públicamente cargue de archivo plano y un
  autocorrector, pero no publica en esas páginas la convención de entrada de
  esos campos; una prueba de carga sigue pendiente. La fecha prevista PILA no
  se tratará como pago efectivo.

### Contabilización interna y fecha de factura — 2026-10-31

- PR #179 conecta la emisión interna con un comprobante Ledger balanceado dentro de la transacción, vincula Customer con un tercero NIT activo del tenant, congela datos de identidad e impuesto por línea y registra cancelaciones con motivo y auditoría. La reversión se realiza por Ledger cuando existe asiento; facturas históricas sin asiento no reciben reverso inventado. Esto es facturación interna para demo, no facturación electrónica DIAN ni validación fiscal.
- La auditoría corrigió la selección del período contable en el límite del mes: la fecha `DATE` se calcula con el calendario de `America/Bogota`, mientras Invoice conserva su instante de emisión. La prueba cubre 31 de octubre a las 21:30 de Bogotá, que ya corresponde al 1 de noviembre UTC.
- La migración no se aplicó a bases de usuario, demo, staging o producción.

### Primitiva de layout AT2 v30 — 2026-11-01

- PR #180 incorpora layouts de caracteres de ancho fijo para tipo 1 (34
  campos/567 posiciones), encabezado tipo 2 (22/359) y detalle tipo 2 (98/693),
  cotejados con AT2 v30 oficial (24-07-2026). La prueba mantiene las firmas por
  campo, conteos y longitudes.
- El formateador aplica relleno normativo y exige decisión explícita para valores vacíos. La auditoría agregó el rechazo de espacios para campos numéricos; los vacíos numéricos se rellenan con ceros y los alfanuméricos con espacios.
- Es solo una primitiva: no mapea PayrollSnapshot, valida reglas laborales, codifica bytes, compone o descarga archivos ni demuestra aceptación de un operador. `archivoGenerable` continúa en `false` hasta completar preflight, fixtures normativos y pruebas por operador.

### Corrección de prima — 2026-10-31

- La calculadora de prima ignoraba silenciosamente cualquier tipo de novedad de
  snapshot que no estuviera entre `LICENSE`, `OTHER` y `BONUS`; una novedad
  desconocida podía producir una línea `LISTA`. La matriz de ADR-012 exige
  bloquear novedades sin tratamiento aprobado.
- El PR #181 mantiene el cálculo solo para novedades aceptadas explícitamente
  (`VACATION`, `SICKNESS`, `OVERTIME`) y bloquea las ambiguas o desconocidas.
  Regresiones cubren `LICENSE`, `OTHER` y el tipo histórico/desconocido
  `SUSPENSION`; se conserva el caso de bonificación como bloqueo específico.
  El parser también rechaza snapshots cuyo array de conceptos o novedades
  contiene filas que no son objetos; antes las descartaba y podía calcular con
  fuente incompleta. Rechaza además importes fraccionarios, coherente con los
  pesos enteros congelados por nómina; hay regresiones para salario, auxilio y
  trabajo suplementario.
- Las pruebas de calculadora y servicio pasan (32/32), al igual que typecheck de
  API, ESLint, Prettier y `git diff --check`. Tras sincronizar el PR con `main`
  en `553b90b`, CI, Browser E2E (24/24) y Vercel Preview pasaron. Las corridas
  del head anterior fallaron antes de iniciar los jobs por el límite de Actions,
  sin evaluar el código.

### Revalidación del PR #181 — 2026-11-02

- Después del plazo de 24 horas, un despliegue manual Preview del HEAD
  `a4f123f93cfda6e545f46f70159a7f39cb41f93e` terminó `READY`; no se desplegó a
  staging ni producción. El build de Next.js compiló correctamente.
- Ese despliegue manual no actualizó el estado Vercel asociado al commit en
  GitHub. El commit de documentación `1769198` disparó un nuevo despliegue por
  la integración GitHub–Vercel; `Vercel`, `verify` y `browser` pasaron. Tras la
  auditoría, PR #181 se fusionó en `main` como `e0dc459`.

### Disponibilidad e integridad del preflight PILA — 2026-10-31

- PR #182 expone en la pantalla de nómina la diferencia entre layout AT2 v30,
  generación de archivo (`NOT_IMPLEMENTED`), validación local (`PRELIMINARY`)
  y aceptación por operador (`NOT_VERIFIED`), con bloqueos y evidencia por
  campo. El informe no habilita descargas ni compatibilidad.
- El preflight ahora bloquea filas malformadas de afiliación, centro de trabajo
  y actividad económica en lugar de descartarlas antes de validar. Tampoco
  oculta la ausencia o inconsistencia de la fecha prevista de pago: usa solo la
  fecha congelada en snapshots aprobados y bloquea si falta o difiere.
- La sede operativa y su municipio DIVIPOLA no prueban la ubicación laboral
  PILA de los campos 9–10 del AT2. PR #182 los bloquea hasta contar con una
  fuente PILA explícita, confirmada y congelada; el archivo sigue sin generarse.

- ADR-015 fue aprobada el 2026-11-02: ubicación laboral PILA histórica por
  empleado, independiente de la sede y del centro ARL, con vigencias y auditoría,
  congelada en el snapshot de nómina. El MVP bloquea campos 9–10 si no hay una
  sola ubicación que cubra todo el período; no hay backfill ni exportación,
  transmisión o compatibilidad con operadores.

### Formato del centro ARL en el preflight PILA — 2026-10-31

- Al cotejar el informe con AT2 v30 oficial se encontró que el campo 62 ocupa
  nueve posiciones numéricas (página 95), mientras el preflight solo exigía un
  valor no vacío. El perfil del centro conserva el código declarado por la ARL
  como texto de hasta 40 caracteres, por lo que un valor alfanumérico o mayor
  de nueve dígitos podía pasar sin advertencia aunque el archivo no pudiera
  representarlo.
- El preflight ahora bloquea códigos incompatibles con N9 y no los recorta ni
  transforma; valores de 1–9 dígitos conservan sus ceros iniciales para el
  formateador fijo. La regla se cotejó con la página 95 del AT2 v30 descargado
  del enlace oficial de MinSalud (SHA-256
  `BBB3C2D0486FD7D3934BD640D8E68C60D33686B1604E8EFAA980139FB5686D33`). Esto
  solo mejora un insumo del informe preliminar: el archivo continúa sin
  implementarse y la compatibilidad con operadores no está verificada.

- El mismo cotejo encontró que el código ARL del aportante se exigía, pero no
  se bloqueaba por exceder las seis posiciones A6 del campo 14 del encabezado
  PILA (CABECERA_TIPO_2 en el preflight). Ahora valida ese límite sin truncar ni inferir su
  catálogo; las pruebas cubren seis posiciones y el exceso. La compatibilidad
  y convención de carga siguen pendientes de pruebas por operador.
- La revisión del detalle encontró que los códigos de pensión, EPS, CCF y ARL
  se exigían parcialmente, pero no se controlaba A6; el campo 77 tampoco
  bloqueaba la ausencia del código ARL congelado. El preflight ahora exige el
  código ARL afiliado y bloquea códigos de administradoras con más de seis
  posiciones sin truncarlos. La validación de catálogos oficiales y del
  operador sigue pendiente.
- El encabezado de planilla contaba cotizantes únicos pero el preflight no
  detectaba el desbordamiento del campo 19 (5 N). Ahora bloquea más de 99.999
  cotizantes sin truncar ni contar dos veces a quien tenga varias líneas 02;
  el límite superior tiene prueba de borde.
- El campo 20 del encabezado suma el IBC CCF de los campos 45 del detalle y
  ocupa N12. El informe ahora suma los valores congelados solo cuando todos
  están presentes y caben individualmente en N9; bloquea el exceso sobre
  999.999.999.999 y acepta el límite exacto. Esto no aprueba la obligación ni
  la aplicabilidad de CCF, no estima bases ausentes y no habilita generar un
  archivo.

### Fuentes de conceptos y reglas de aportes PILA — 2026-10-31

- AT2 v30 valida aportes con IBC de subsistema × tarifa y remite a las reglas
  normativas de redondeo. El campo 61 usa la tarifa inicial de riesgos según la
  clase ARL; los campos 51–52 separan subcuentas del FSP; salud tiene reglas de
  exoneración cruzadas; SENA/ICBF y ESAP/MEN tienen obligaciones y alcance
  distintos. La matriz `AT2-V30-MVP-ACCEPTANCE-MATRIX.md` registra esas reglas
  y sus páginas, separando lo verificado de las fuentes candidatas.
- El preflight de snapshots v2 requiere conceptos únicos de pensión, salud
  empleado, ARL y caja con tipos y bases consistentes con sus IBC congelados;
  valida además los datos numéricos candidatos. Revisa fuentes patronales,
  parafiscales y FSP si existen, sin asumir que una fuente opcional ausente
  representa un aporte cero. La generación, el mapeo final, el cálculo de
  aportes y la compatibilidad de operadores siguen sin habilitarse.
- La Sentencia C-264/2026 fijó el 1 de abril de 2027 para la entrada en vigor
  de las disposiciones exequibles que conforman el nuevo sistema pensional.
  Aunque AT2 v30 describe la distribución de pensión por componentes y el
  umbral de 2,3 SMLMV, esas reglas no se activan para planillas de 2026 por el
  solo hecho de aparecer en el formato. El mapeo debe versionar el corte,
  revisar las disposiciones exceptuadas y revalidar el marco vigente antes de
  soportar períodos que alcancen abril de 2027.
- El informe PILA marca ese corte con un bloqueo de exportación si el período
  o la fecha prevista de pago alcanza 2027-04-01, y señala los campos 46–47.
  Una planilla de marzo pagada en abril también queda bloqueada. Para períodos
  anteriores se agregaron candidatos estándar 46–47 a partir de PENSION_EMP
  (4 %) y PENSION_PAT (12 %) congelados, con obligación explícita, bases y
  redondeo reconciliados. No implementa la distribución del nuevo sistema,
  no permite generar archivos y requiere prueba de carga por operador.

### Mapeo candidato de aportante AT2 v30 — 2026-10-31

- `pila-at2-v30-employer-mapper.ts` mapea fuentes explícitas del snapshot PILA
  v2 a campos candidatos del archivo tipo 1. No valida ni serializa el registro
  y no consulta maestros actuales; un snapshot sin versión o `tenantId` válido
  no produce valores candidatos.
- Los campos 28–29 asignados al operador permanecen sin valor. Si el fax
  opcional está vacío, el mapper propone el campo 16 como cero numérico según
  la regla general de relleno AT2 v30; esa representación candidata aún
  requiere aceptación por un operador antes de declarar compatibilidad.
- Se incorporó `pilaClaseAportante` al perfil PILA nullable y al snapshot v2,
  para que la declaración viaje congelada con la nómina aprobada. Los snapshots
  históricos anteriores a la migración siguen sin ese dato y permanecen
  bloqueados; no se hace backfill ni se infiere desde la razón social. El
  departamento Ley 1429 se deriva del DIVIPOLA del domicilio del aportante ya
  congelado en `employer.municipio`, según ADR-013. Ningún valor se completa
  desde sede laboral ni desde maestros actuales.
- Las pruebas unitarias cubren presentación única y por sucursal, DIVIPOLA,
  omisión de representante para persona natural, fuentes faltantes y el bloqueo
  de campos asignados al operador. La matriz de aceptación PILA documenta el
  alcance y las limitaciones del mapa candidato.

### Mapeo candidato del encabezado PILA AT2 v30 — 2026-10-31

- `pila-at2-v30-header-mapper.ts` arma valores candidatos desde snapshots PILA
  v2 del mismo tenant, período y ejecución de nómina: planilla E, campos
  compartidos del aportante, período de salud mensual, conteo único y suma de
  IBC CCF congelados. Exige que el consumidor aporte el conteo esperado de
  snapshots aprobadas; si no coincide con el conjunto, los totales quedan
  bloqueados.
- Rechaza conjuntos mezclados de tenant/período/ejecución; no escoge entre
  snapshots repetidos de un empleado. Solo agrega dependientes `01`/`00` con
  afiliación vigente para todo el mes. Los operadores conservan los campos que
  AT2 les asigna (2, 15, 17, 18 y 22). No se serializa ni se compone el archivo.
- Las pruebas cubren set estándar, totales con varios empleados, campos del
  operador, tenant cruzado, snapshot repetido, afiliación fuera de alcance,
  período incompleto, conteo no coincidente y mezcla de ejecuciones. El mapper
  no demuestra por sí mismo que el conteo esperado venga de la ejecución
  aprobada completa; ese origen debe verificarse al integrarlo. La validación
  del detalle 02 y compatibilidad con operadores siguen pendientes.

### Mapeo candidato de detalle PILA AT2 v30 — 2026-10-31

- `pila-at2-v30-detail-mapper.ts` agrega fuentes directas de identidad,
  afiliación, días completos, salario, IBC por subsistema y asignación ARL desde
  un snapshot PILA v2 del mismo empleado/tenant/período. No vuelve a consultar
  maestros ni transforma novedades y no altera importes aprobados.
- El alcance del mapa cubre campos 1–8, 11–21, 23–27, 29–47, 54–55, 57–69,
  74–78, 80–94, 95 y 98. Los importes 63/65/67/69 son solo candidatos
  copiados de un concepto patronal único, con tipo esperado, factor positivo y
  base coincidente. Cada importe requiere además que el valor congelado ya
  coincida con el redondeo PILA versionado al múltiplo de 100 superior; una
  discrepancia lo deja sin resolver. Para ARL, el factor también debe coincidir con la tarifa
  inicial versionada de la clase y actividad congeladas. El campo 61 conserva
  esa misma regla y usa el decimal AT2 aprobado; no se deriva desde datos
  maestros ni se recalculan importes.
  Requieren además días aprobados de mes completo y ausencia de novedades y
  eventos PILA; SENA e ICBF requieren declaración explícita de no exoneración,
  coherente con la bandera de exoneración del mismo snapshot del empleador.
  AT2 v30 pp. 86–87 permite dejar 7 en blanco para CC/TI y 8 para CE/PA, pero
  mantiene sin resolver la exención pensional CE/PA y la residencia exterior
  CC/TI porque todavía no se capturan como declaraciones explícitas.
  Para el caso de mes completo sin eventos ni novedades Payroll, la continuación
  apilada sobre #202 propone los blancos/cero normativos en campos 15–21,
  23–27, 29–30 y 80–94. Los campos 22 (corrección de planilla) y 28 (aporte
  voluntario a pensión) siguen pendientes porque no hay una fuente congelada
  para esos valores. Nunca se calcula un aporte ni se infiere cero cuando falta
  fuente. El registro completo no es serializable ni descargable.
- Las pruebas verifican snapshot v2, dependiente 01/00, cobertura del período,
  códigos afiliados, días/base salarial e IBC congelados, ceros iniciales del
  documento/centro, fuentes de concepto únicas y aislamiento del centro ARL.
- El informe del período muestra por campo cuántos empleados tienen candidato
  para 46/47, 54/55, 61/63/64/65/66/67/68/69 y las razones y nombres asociados a los pendientes. Si un
  empleado tiene snapshots duplicados no escoge uno; los candidatos parciales
  no habilitan archivo ni aceptación de operador.

### Campos IGE/LMA sin eventos candidatos AT2 — 2026-10-31

- `AT2_V30_NO_IGE_LMA_FIXED_FIELDS_V1` representa los campos 57 y 59 en
  blanco y los campos 58 y 60 en cero solo para un snapshot v2 de mes completo,
  con días aprobados, arrays de eventos presentes y vacíos, y sin novedades
  Payroll. AT2 v30 asigna esos valores cuando no hay incapacidad general ni
  licencia de maternidad/paternidad.
- Si existe cualquier evento o novedad, faltan arrays de origen, o no se
  demuestra el mes completo, los cuatro campos quedan pendientes. El código no
  crea números de autorización ni calcula valores de incapacidad/licencia.
- El informe API/web muestra conteos y razones por campo 57–60, incluidos los
  empleados pendientes. El panel mantiene visible que no existe un flujo para
  capturar importes y autorizaciones de eventos IGE/LMA.
- El candidato no hace exportable el registro ni verifica aceptación de un
  operador. El flujo IGE/LMA con datos de prestación permanece pendiente.

### Campos de detalle sin novedades PILA — 2026-10-31

- La continuación de #202 mapea los indicadores sin evento en campos 15–21,
  23–27 y 29–30, y las fechas vacías 80–94. Exige snapshot PILA v2 de mes
  calendario completo, afiliación `01`/`00`, empleado y contrato vigentes,
  días aprobados de los cuatro subsistemas y arrays presentes/vacíos de eventos
  junto con novedades Payroll vacías.
- El campo 30 queda en cero cuando no se capturó IRL. Los campos 22 (corrección)
  y 28 (aporte voluntario) permanecen sin candidato: no existe fuente congelada
  que permita confirmar su valor.
- La regla `AT2_V30_NO_EVENT_NOVELTY_FIELDS_V1` es versionada. El informe API/web
  expone candidatos y pendientes por campo y empleados afectados. Un evento,
  novedad, lista ausente o período incompleto mantiene los campos dependientes
  sin candidato.
- AT2 v30 pp. 88–89 y 98–102 define los valores vacíos; la descarga continúa
  deshabilitada, la validación local sigue siendo parcial y no se afirma
  compatibilidad con operador. El trabajo está en la rama
  `codex/goal02-pila-empty-novelty-fields`, apilada sobre #202.

### Campos vacíos fijos para dependientes estándar — 2026-10-31

- Para una afiliación dependiente `01`/`00`, el mapper deja en blanco los
  destinos de traslado 32 y 34, que AT2 v30 asigna vacíos, y los campos 74/75
  de cotizante principal, que solo se reportan para tipo 40.
- La ausencia de eventos no es requisito para estos candidatos: el valor vacío
  proviene de la regla de aplicabilidad de AT2 y del tipo de cotizante congelado.
  Una afiliación ausente o fuera del MVP deja los cuatro campos pendientes.
- Las reglas `AT2_V30_NO_TRANSFER_DESTINATION_FIELDS_V1` y
  `AT2_V30_NON_COTIZANTE40_PRINCIPAL_FIELDS_V1` quedan versionadas. El informe
  API/web expone estados por campo; las pruebas del serializador verifican sus
  espacios de longitud fija. No se habilita descarga ni se declara aceptación
  de operador.
- Fuente: AT2 v30 pp. 90 y 95–96. El trabajo continúa en la rama
  `codex/goal02-pila-dependent-empty-fields`, apilada sobre la rama de #203.

### Campo 76 de exoneración explícita — 2026-10-31

- Para la afiliación dependiente `01`/`00`, se propone `N` solo si los dos
  valores del empleador congelado (`aportesExonerados` y
  `aportesExoneradosConfirmado`) son explícitamente `false`.
- Si falta la confirmación, existe contradicción o ambos valores son `true`, el
  campo queda pendiente. No se infiere elegibilidad individual para la
  exoneración positiva.
- La regla `AT2_V30_CONFIRMED_NON_EXEMPT_COTIZANTE_V1` queda versionada y el
  panel API/web informa candidatos y pendientes por empleado. El cambio no
  habilita descarga.
- Fuente: AT2 v30 p. 97; ADR-013 mantiene el uso exclusivo de snapshots
  aprobados y limita el MVP a dependientes estándar. Trabajo apilado sobre #204
  en `codex/goal02-pila-non-exempt-cotizante-field`.

### Campos ESAP/MEN 70–73 para empleador privado — 2026-10-31

- AT2 v30 pp. 163–164 establece que el campo 70 aplica a aportantes de
  naturaleza pública reportados por ESAP y permite tarifa cero cuando el
  cotizante no está obligado. El campo 72 aplica solo a aportantes de naturaleza
  pública y permite cero cuando el cotizante no está obligado. Los valores 71 y
  73 se validan contra el IBC 95 multiplicado por su tarifa.
- La regla `AT2_V30_PRIVATE_EMPLOYER_NO_ESAP_MEN_V1` propone 70/72 como
  `0.00000` para empleadores privados tipo 1 con dependiente `01`/`00`. Propone
  71/73 en cero solo cuando el snapshot incluye un IBC 95 válido. Empleadores
  públicos, naturaleza desconocida y otros tipos permanecen pendientes.
- El informe API/web muestra candidatos y pendientes por campo. No se habilita
  descarga ni se declara compatibilidad de operador.
- Fuentes primarias: [AT2 v30, Ministerio de Salud](https://www.minsalud.gov.co/sites/rid/Lists/BibliotecaDigital/RIDE/DE/OT/anexo-tecnico2-cotizantes.pdf), pp. 163–164; [Ley 21 de 1982, Gestor Normativo de Función Pública](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=4827), arts. 8, 11 y 12. Trabajo apilado sobre #205 en `codex/goal02-pila-private-esap-men-fields`.

### Aportes voluntarios de pensión y subcuentas FSP pendientes — 2026-10-31

- El preflight ahora muestra los campos 48, 49, 51, 52 y 53 como pendientes
  por empleado con la causa correspondiente. Los campos voluntarios requieren
  afiliación pensional y una declaración enlazada al campo 28; el campo 53
  también requiere una fuente aprobada para validar la diferencia de retención.
- Payroll conserva el FSP como concepto agregado. El snapshot PILA v4 copia
  SMMLV y tramos usados por el cálculo de Payroll, pero no los trata como reglas
  PILA ni separa subcuentas. Siguen faltando régimen confirmado y suma pensional
  de todas las fuentes del cotizante; no se distribuye ni calcula el importe.
- No se infiere cero ni se habilita la descarga. Las reglas de producto y las
  fuentes de entrada quedan pendientes antes de implementar el mapeo.
- Fuente: AT2 v30 pp. 155–159 y ADR-013. Trabajo apilado sobre #206 en
  `codex/goal02-pila-pension-fields-pending-report`.

### Salud estándar candidata AT2 — 2026-10-31

- La regla versionada `CO_HEALTH_STANDARD_RATE_L1122_ART10_V1` conserva la
  tarifa estándar de 12,5 %: 4 % del trabajador (`SALUD_EMP`) y 8,5 % del
  empleador (`SALUD_PAT`), conforme a la Ley 1122 de 2007, art. 10.
- El mapper solo expone campos 54/55 para empleador privado tipo 1, dependiente
  01/00 de mes completo, ubicación nacional expresamente confirmada,
  no exoneración expresa y coherente y snapshot completo sin novedades ni
  eventos PILA. Ambos conceptos deben ser únicos, tener su factor esperado y
  una base igual al IBC 43 congelado. Los importes se copian del snapshot; cada
  uno y su suma deben cumplir el redondeo PILA para el 12,5 %. No se calcula ni
  se sustituye ningún valor.
- Sin confirmación de no exoneración, con exoneración, trabajador en el
  exterior, empleador público, período parcial o fuentes discrepantes, ambos
  campos permanecen pendientes. El candidato decimal `0.12500` ocupa N7, pero
  el formato vigente y la aceptación siguen pendientes de prueba por operador.
  El archivo continúa deshabilitado.

### Tarifa inicial ARL candidata AT2 — 2026-10-31

- La tabla versionada `CO_ARL_INITIAL_RATE_DEC1772_ART13_V1` aplica desde
  1994-08-05 y conserva las tarifas iniciales oficiales de clases I–V. El
  mapeo exige que la asignación ARL tenant-safe vigente corresponda a la clase
  afiliada y que el factor ARL del snapshot aprobado coincida exactamente con
  esa tabla.
- El campo 61 se representa como fracción decimal de nueve caracteres, con
  ceros a la derecha; por ejemplo, clase I es `0.0052200`. AT2 v30, pp. 94 y
  160; Resolución 2634 de 2014, art. 7.
- Los campos 63/65/67/69 conservan el importe aprobado de Payroll solo como
  candidato si ya coincide con la regla versionada
  `CO_PILA_CONTRIBUTION_ROUND_UP_100_DEC1990_ART3_2_1_5_V1`, vigente desde
  2016-12-06. La comparación usa aritmética entera exacta; no redondea ni
  reemplaza snapshots. Para 65/67/69, el factor decimal debe poder expresarse
  como razón entera sin pérdida. Si no coincide, el campo queda sin resolver.
  La regla sigue sin habilitar el archivo; otros aportes aún requieren validar
  su normativa.

### Tarifa CCF estándar candidata AT2 — 2026-10-31

- El campo 64 usa `CO_CCF_STANDARD_RATE_L21_ART11_12_V1` (4 %, Ley 21 de
  1982, arts. 11–12) solo para dependientes 01/00 de mes completo, aportante
  empleador tipo 1, clase A/B y declaración explícita de que no aplica el
  beneficio CCF de Ley 1429. Exige un concepto único `CAJA` congelado con
  factor 4 % y base igual al IBC CCF del mismo snapshot.
- La cadena candidata `0.04000` ocupa las siete posiciones del campo 64. AT2
  v30 p. 95 confirma longitud N7 y p. 161 exige la tarifa legal vigente. Esa
  página no documenta la convención decimal; `0.04000` sigue la convención de
  Resolución 1747/2008, art. 19, hoy derogada, por lo que el formato actual y
  su aceptación requieren carga de prueba por operador. No se habilita descarga.
- Campo 65 conserva solo el valor aprobado de `CAJA` cuando su factor/base
  coinciden y el importe ya satisface el redondeo PILA versionado. Clases C/D,
  beneficio verdadero o sin declarar, ausencia de concepto y discrepancias
  dejan ambos campos bloqueados; la ausencia no se convierte en tarifa cero.
- Las pruebas cubren clases A/B, declaraciones ausentes o positivas, tarifa y
  base no coincidentes, encoding de siete posiciones y candidatos no
  habilitantes. No se afirma compatibilidad con ningún operador.
- Fuentes: [Ley 21 de 1982](https://www1.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=4827),
  arts. 11–12; [Resolución 1747 de 2008](https://www.minsalud.gov.co/sites/rid/Lists/BibliotecaDigital/RIDE/DE/DIJ/Resolucion-1747-de-2008.pdf),
  art. 19 (ejemplo histórico `0.04000`); y [Resolución 2388 de
  2016](https://www.minsalud.gov.co/sites/rid/Lists/BibliotecaDigital/RIDE/DE/DIJ/resolucion-2388-2016.pdf),
  que derogó la Resolución 1747.

### Tarifas estándar SENA e ICBF candidatas AT2 — 2026-10-31

- Los campos 66/68 usan las reglas versionadas `CO_SENA_STANDARD_RATE_L21_ART12_V1`
  (2 %) y `CO_ICBF_STANDARD_RATE_L89_ART1_V1` (3 %). El alcance candidato se
  limita a empleador privado tipo 1, clase A/B, dependiente 01/00 de mes
  completo, declaración negativa explícita de Ley 1429 y declaración coherente
  de no exoneración entre política y perfil PILA.
- La fuente única `SENA`/`ICBF` del snapshot debe conservar el factor legal y
  una base igual al campo 95. Los campos 67/69 mantienen el importe aprobado
  solo si ya satisface el redondeo PILA versionado; nunca se calcula ni
  reemplaza el valor.
- `0.02000` y `0.03000` son las convenciones decimales históricas de campo de
  la Resolución 1747/2008, art. 19, hoy derogada. El AT2 v30 confirma el ancho
  N7 y las reglas de campo, pero se requiere carga de prueba para validar el
  formato vigente en cada operador.
- Si el empleador declara exoneración, estos candidatos permanecen bloqueados
  incluso para un empleado de salario alto: el mapper todavía no valida el
  umbral individual del artículo 114-1 del Estatuto Tributario. Tampoco admite
  clases C/D, empleadores no privados, beneficios especiales o ceros por
  ausencia. No se habilita la descarga.
- Las pruebas cubren tarifa/factor/base, empleador, naturaleza, clase,
  beneficio, exoneración, ancho decimal y redondeo; no acreditan compatibilidad
  con operador.
- Fuentes: [Ley 21 de 1982, art. 12](https://www1.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=4827),
  [Ley 89 de 1988, art. 1](https://www.icbf.gov.co/sites/default/files/ley_89_de_1988.pdf),
  y el ejemplo histórico de campos decimales en el art. 19 de la
  [Resolución 1747 de 2008](https://www.minsalud.gov.co/sites/rid/Lists/BibliotecaDigital/RIDE/DE/DIJ/Resolucion-1747-de-2008.pdf),
  derogada por la [Resolución 2388 de 2016](https://www.minsalud.gov.co/sites/rid/Lists/BibliotecaDigital/RIDE/DE/DIJ/resolucion-2388-2016.pdf).

### Declaraciones PILA por tipo de documento — 2026-10-31

- La continuación sobre la cadena #191 agrega a la afiliación con vigencia las
  declaraciones booleanas de AT2 v30: exención pensional extranjera para CE/PA
  y residencia exterior para CC/TI. La captura web y la API exigen el dato
  aplicable en nuevas afiliaciones y rechazan declaraciones incompatibles con
  el tipo de documento.
- La migración es aditiva: no convierte datos heredados ni modifica
  afiliaciones existentes; las declaraciones históricas permanecen nulas y
  bloquean el campo hasta que exista evidencia nueva versionada. Payroll las
  copia al snapshot aprobado y el mapeo candidato traduce `true` a `X` y
  `false` a campo en blanco. Un valor contradictorio también bloquea.
- Este paso no habilita el archivo PILA ni declara compatibilidad con
  operadores. Se mantienen las reglas y exclusiones vigentes del MVP.

### Prima de diciembre — decisión de alcance del MVP — 2026-10-31

- Artículo 306 CST confirma pago de la segunda mitad dentro de los primeros
  veinte días de diciembre y reconocimiento por semestre trabajado o tiempo
  proporcional. La Corte Suprema describe las primas de junio y diciembre como
  semestres de calendario. Las fuentes oficiales consultadas no resuelven una
  regla general para fijar, antes del pago, el corte de servicio y la base
  variable hasta el 31 de diciembre. La sentencia SL4089-2022 cita un acuerdo
  particular que usa el 30 de noviembre; no se extrapola como regla general.
- **Decisión actual:** el MVP de prima solo habilita enero–junio. El segundo
  semestre permanece excluido hasta revisión laboral que apruebe corte, base
  y eventual ajuste. El código ya bloquea ese semestre y no genera proyección
  ni PDF definitivo.
- La revisión laboral independiente continúa pendiente antes de liquidaciones
  operativas o pagos reales; excluir el semestre no elimina el derecho ni la
  obligación legal. Ver ADR-012 y sus fuentes oficiales para el alcance y los
  límites de esta decisión.

### Candidatos del encabezado tipo 2 en el preflight PILA — 2026-10-31

- La rama `codex/goal02-pila-header-preflight-report` continúa la cadena sobre
  #207. El informe API ahora incluye los candidatos AT2 v30 para los 22 campos
  de cabecera; la pantalla de Nómina muestra el valor o el motivo pendiente de
  cada campo. La ruta solo acepta períodos aprobados/causados, consulta los
  snapshots del tenant y período solicitados, y conserva `archivoGenerable =
false`.
- La suma del campo 20 usa el mismo mapper que presenta la cabecera. Solo
  acepta snapshots PILA v2 únicos con afiliación dependiente 01/00 vigente para
  el mes; un duplicado o un campo N12 desbordado no produce un total candidato.
- El Browser E2E del recorrido financiero pasó con PostgreSQL desechable y
  verificó el snapshot persistido, el total de campo 20, los campos pendientes
  del operador y que la descarga sigue sin implementar. API/Web typecheck,
  ESLint y 117 pruebas API también pasaron localmente.
- **GOAL ACTIVO:** GOAL-02; GOAL-01 permanece pausado. **IMPLEMENTACIÓN
  BLOQUEADA:** solo la sincronización y merge ordenado de PR remotos que esperan
  checks de GitHub/Vercel; #207 y #208 siguen abiertos. Sus jobs `verify` y
  `browser` terminaron en 2 segundos sin ejecutar pasos; Vercel limitó #207
  por 24 horas y el preview de #208 terminó correctamente. Por instrucción del
  usuario, estos estados no detienen el trabajo local ni se mergean todavía;
  las ramas se sincronizarán con `main` y se revisarán en orden cuando vuelva
  la cuota.
- **ARQUITECTURA DISPONIBLE:** ADR-013 aprobada con cambios, matriz de campos
  AT2 v30 y el mapper versionado permiten continuar cubriendo fuentes y
  validaciones sin afirmar compatibilidad universal. Sigue pendiente la prueba
  de carga por operador antes de declarar compatibilidad.

### Candidatos del aportante tipo 1 en el preflight PILA — 2026-10-31

- La PR #210, apilada sobre la PR #209, agrega un informe agregado de los
  34 campos del archivo tipo 1 desde snapshots aprobados. Solo muestra valores
  comunes cuando cada snapshot PILA v2 identifica el tenant autenticado y
  coincide exactamente con el período aprobado; cada empleado debe aparecer una sola
  vez. No completa datos desde el perfil actual del tenant.
- Valores del aportante diferentes entre snapshots, períodos o tenants
  inconsistentes y snapshots duplicados bloquean los candidatos afectados; un
  problema de alcance bloquea el registro completo. Los campos 28/29 y demás
  fuentes ausentes conservan el motivo de pendiente, sin inferir información
  asignada por el operador.
- La pantalla muestra los 34 candidatos y causas pendientes. Esto no valida ni
  serializa el registro tipo 1, no habilita descargas y no demuestra aceptación
  de un operador.
- La verificación local pasó: 133 pruebas API de PILA/preparación/servicio,
  typecheck y lint de API/web, build de API/web y Browser E2E financiero
  (1/1) contra PostgreSQL desechable con las 77 migraciones aplicadas. El build
  web conserva dos advertencias existentes de `<img>` en identidad.
- **GOAL ACTIVO:** GOAL-02; GOAL-01 permanece pausado. **IMPLEMENTACIÓN
  BLOQUEADA:** la sincronización y merge ordenado de PR espera recuperación de
  cuota de GitHub Actions y límites de Vercel. Por instrucción del usuario, los
  fallos remotos no detienen trabajo local ni la preparación de PRs apiladas;
  no se fusionan hasta retomar la revisión en orden.

### Validación de alcance en cabecera tipo 2 PILA — 2026-10-31

- La siguiente rama, apilada sobre #210, valida la cabecera tipo 2 contra el
  tenant autenticado y el ID/rango de fechas del período aprobado. Que todos
  los snapshots coincidan entre sí no basta si corresponden a otro período o
  tenant.
- Si el tenant o el período congelado no coincide, la API deja los 22 campos
  sin candidatos y no devuelve el tenant ni período de los snapshots ajenos.
- La verificación local pasó: 121 pruebas API de mapper, preparación y
  servicio; typecheck y lint API; build API; Browser E2E financiero (1/1) con
  PostgreSQL desechable y las 77 migraciones. Sin cambios de schema ni descarga
  PILA habilitada.
- En GitHub, `verify` y `browser` fallaron en 1–3 segundos sin ejecutar pasos;
  Vercel rechazó el preview por límite de despliegues de 24 horas. La PR queda
  abierta para sincronización y revisión ordenada cuando vuelva la cuota, sin
  detener la continuación local de GOAL-02.

### Validación de alcance en detalle tipo 2 PILA — continuación — 2026-10-31

- La revisión del mapper de detalle encontró que aceptaba un snapshot PILA v2
  estructuralmente válido aunque su tenant o período congelado no coincidiera
  con el contexto autenticado y el período aprobado solicitado. El endpoint
  consultaba las filas por tenant/período, pero no validaba ese vínculo dentro
  del payload histórico.
- El mapper de detalle ahora exige el tenant autenticado, el ID y el rango de
  fechas del período aprobado antes de proponer candidatos. Si no coinciden,
  mantiene los 98 campos sin candidatos y no retorna identificadores de tenant
  o período ajenos. El informe tampoco utiliza el nombre del snapshot fuera de
  alcance para mostrar empleados con brechas. Los demás mapeos conservan las
  fuentes congeladas y no completan valores desde datos maestros actuales.
- Se agregaron casos negativos para tenant, ID y fechas del período en el
  mapper y en el agregado del informe. La matriz registra el criterio
  `PILA-AT2-52`. La
  descarga sigue deshabilitada y este cambio no afirma compatibilidad con un
  operador.
- **Estado de consolidación (2026-11-02):** #212 reúne el preflight de #209–#212
  sobre #207; #213 añade el soporte de identidad PEP-TUTOR sobre #212; #218 se
  mantiene como corrección posterior sobre #213. Las ramas previas se conservan
  y los heads consolidados deben superar sus propios checks antes de merge.

### Documento PEP-TUTOR en empleados y preflight PILA — PR #213 — 2026-10-31

- La Resolución 1319 de 2026 reconoce el código documental `PC` para
  PEP-TUTOR y exige un número numérico de 7–8 dígitos. La Resolución 1529 de
  2026 incorpora el tipo documental a las validaciones PILA. El código `PC`
  queda disponible en alta, importación Excel, terceros y snapshots nuevos;
  no se convierte información histórica desde PEP o PPT.
- Formularios, DTOs y Excel rechazan números `PC` fuera del rango. PILA
  propone únicamente los campos 3–4; 7–8 y 46–47 siguen pendientes por falta
  de reglas aprobadas de clasificación pensional. La descarga del archivo no
  se habilita. La matriz añade `PILA-AT2-53`.
- Verificación local de la cadena consolidada #212–#213: 7 suites API
  (301 pruebas) y 2 suites web (10 pruebas), typecheck API/web, ESLint API/web,
  validación de Prisma y formato. La validación de Prisma usó una URL ficticia
  sin conectarse a una base de datos.
- El head previo `1f9815f` superó CI, Browser E2E y Vercel Preview. Tras
  sincronizar la rama con `main` (`0083cd9`), el nuevo head debe superar de
  nuevo los tres checks antes del merge.
- **GOAL ACTIVO:** GOAL-02; GOAL-01 permanece pausado. **IMPLEMENTACIÓN
  BLOQUEADA:** ninguna; el merge espera checks remotos de cada head consolidado.
  **ARQUITECTURA DISPONIBLE:** ADR-013, mapper AT2 v30 y matriz versionada; no
  hay exportación PILA ni compatibilidad con operadores habilitadas.

### Validación de identidad PEP-TUTOR y días PILA — PR #218 — 2026-10-31

- Se amplió `pila-source-snapshot.spec.ts` para probar meses calendario de 28,
  29, 30 y 31 días con empleo, contrato y afiliación vigentes durante todo el
  período. Los cuatro subsistemas deben conservar 30 días; un período parcial
  no recibe un candidato.
- La revisión del alta PEP-TUTOR encontró que `PATCH /employees/:id` podía
  cambiar el tipo a `PC` conservando un número incompatible o modificar el
  número sin enviar el tipo. `UpdateEmployeeDto` y `EmployeesService` validan
  ahora el par efectivo al cambiar cualquiera de los dos campos y rechazan el
  update antes de escribir.
- La matriz añade `PILA-AT2-54` y precisa `PILA-AT2-53`: la Resolución 1319
  define el documento PEP-TUTOR numérico de 7–8 dígitos; el campo 4 del
  registro tipo 2 de AT2 v30 admite hasta 16. La validación del documento
  existente permanece en 7–8; no se truncan ni se transforman IDs.
- El Browser E2E de empleados ahora cambia desde la UI el documento a un `PC`
  válido, guarda y confirma el valor después de recargar. Ese recorrido detectó
  que una recarga de sedes podía dejar vacía la sede asignada en el formulario;
  `EmployeeForm` ahora restaura la sede activa después de cargar las opciones y
  respeta una selección que el usuario ya haya cambiado. El E2E dirigido había
  pasado (1/1) sobre PostgreSQL 16 descartable en una revisión anterior.
- Verificación local del árbol #218 sincronizado: 4 suites API (64 pruebas),
  1 suite web (5 pruebas), typecheck y ESLint API/web, `prisma validate`,
  Prettier y `git diff --check`. Los checks remotos deben validar el head
  actualizado; no se habilita descarga PILA ni se declara compatibilidad.
- La información empresarial pública de [SOI](https://www.soi.com.co/contactenos)
  ofrece liquidación y soporte por archivo plano a empresas de 50–200 empleados;
  su [guía de liquidación](https://www.soi.com.co/empresa-como-hacer-y-pagar-la-planilla)
  confirma el cargue de un archivo plano para crear la planilla de pago. El
  escenario demo de 100 empleados cae en ese rango, por lo que SOI sigue siendo
  candidato para la primera prueba (inferencia). Esto no aporta una muestra
  aceptada ni demuestra compatibilidad; hace falta cargar el archivo en una
  cuenta de prueba y conservar el resultado.
- Las correcciones originadas en #218 se incorporaron por fast-forward a la
  rama de #213; #218 se cerró como consolidada allí, sin integrarse en `main` de
  forma independiente. La rama de #213 ya se sincronizó directamente con
  `main` (`0083cd9`) y sus checks deben correr sobre el nuevo head.
- **GOAL ACTIVO:** GOAL-02; GOAL-01 permanece pausado. **ARQUITECTURA
  DISPONIBLE:** preflight y matriz AT2 v30 versionados; el exportador PILA y
  las pruebas de carga en operadores siguen pendientes.

### Planilla E, campo 22 — 2026-11-02

- PR #219 se fusionó en `main` como `884ae55`. Agrega la ubicación laboral
  PILA con vigencias, separada de sede y ARL, y la congela en nuevos snapshots
  PILA v3. Los campos 9–10 solo reciben candidatos cuando una ubicación y una
  afiliación CCF con departamento coincidente cubren todo el período; los
  snapshots históricos v1/v2 no se completan. Esto no genera archivos ni
  prueba carga de operador.
- La cabecera candidata del MVP fija planilla E. AT2 v30 limita el campo 22 a
  planillas N de corrección y exige blanco para otros tipos; el detalle propone
  blanco versionado para E. Planilla N y sus grupos A/C siguen fuera del MVP;
  el campo 28, eventos y otras brechas continúan pendientes.
- `archivoGenerable` permanece falso y `estadoArchivo` en
  `NO_IMPLEMENTADO`. No se habilita descarga ni se afirma compatibilidad con
  operadores.

### Reconciliación pendiente de aportes voluntarios PILA — 2026-11-03

> Estado del 2026-11-03, supersedido por la revisión oficial y corrección de
> candidatos anotadas a continuación.

- AT2 v30 y la Resolución 467 de 2025 incluyen para 48–49 el corte de julio de 2025. La Circular 028 de 2025 suspende ajustes PILA de la Resolución 467 salvo
  una lista explícita que no menciona estos campos. C-264/2026 restablece
  parcialmente la Ley 2381, fija el 1 de abril de 2027 para disposiciones
  declaradas exequibles y deja otras sujetas a subsanación; no aclara
  específicamente 48–49. No se encontró una instrucción oficial posterior que
  resuelva esta interacción.
- El mapper anterior marcaba 28/53 en blanco y 48/49 en cero para planilla E
  desde 2025-07-01. Esa salida asumía aplicable el corte sin resolver la
  Circular, la decisión constitucional posterior ni la falta de fuentes Payroll.
- En esta rama, el mapper mantiene 28, 48, 49 y 53 pendientes para cualquier
  período de planilla E hasta reconciliar la regla y congelar afiliación,
  declaración AVP, importes y retención; el campo 50 sigue pendiente mientras
  48/49 no se resuelven. Es una protección del producto, no una conclusión de que los
  aportes estén prohibidos.
- Las pruebas cubren períodos posterior, histórico y cruzado, intervalo
  invertido, tipo de planilla no soportado y dependencia del campo 50. La carga
  en un operador continúa pendiente.

### Revisión oficial y declaración auditable para campos AVP — 2026-11-04

- **Hechos oficiales:** la Circular Externa 028/2025 suspende los ajustes de la
  Resolución 467 asociados a la Ley 2381, salvo una lista que no incluye los
  campos 48/49. La compilación vigente de Resolución 2388 marca suspendidas las
  modificaciones 467 a dichos campos y remite al texto anterior; el texto
  anterior permite campo 28 blanco o X, usa 48/49 cuando existen aportes
  voluntarios, asigna cero en prima media y condiciona el campo 53 a campo 28
  en X. La Resolución 1529/2026 también fue cotejada y no modifica los campos
  AVP 28, 48, 49 o 53. C-264/2026 fija el 2027-04-01 para las disposiciones
  aprobadas del nuevo sistema y deja otras sujetas a subsanación.
- **Inferencia normativa acotada:** antes del 2027-04-01, la regla anterior se
  aplica a candidatos PILA estándar. No se atribuye a la Corte una decisión
  específica sobre los campos 28/48/49/53; se revisará ante una nueva norma y
  antes de que el período o fecha de pago alcance el corte.
- **Implementación fusionada:** PR #271 quedó en `main` como `aea7d9a`; CI,
  Browser E2E y publicación de imagen API post-merge pasaron. PayrollRun conserva una declaración
  `UNCONFIRMED`, `NONE_CONFIRMED` o `PRESENT` por empleado/período, con actor,
  fecha y auditoría tenant-scoped. Al aprobar, la declaración se congela en
  snapshot PILA v8. Solo `NONE_CONFIRMED`, antes del corte y con dependiente
  01/00 de mes completo, afiliación vigente y sin novedades/eventos permite
  mapear 28 en blanco, 48/49 a cero y 53 en blanco. Falta de confirmación,
  AVP presente, snapshots v1–v7 o período/pago desde el corte mantienen los
  cuatro campos bloqueados. Campo 50 se deriva solo cuando 47–49 están listos.
- Esta corrección habilita candidatos de preflight, no compone ni descarga
  archivos, no calcula aportes AVP y no acredita aceptación de operador. La
  compatibilidad de carga sigue pendiente.
- Fuentes revisadas: [Circular 028/2025](https://www.minsalud.gov.co/Normatividad_Nuevo/Circular%20Externa%20No%20028%20de%202025.pdf),
  [compilación de Resolución 2388/2016](https://normativa.colpensiones.gov.co/compilacion/docs/resolucion_minsaludps_2388_2016.htm),
  [Resolución 1529/2026](https://normativa.colpensiones.gov.co/colpens/compilacion/docs/resolucion_minsaludps_1529_2026.htm),
  [C-264/2026](https://www.corteconstitucional.gov.co/relatoria/2026/C-264-26.htm)
  y [AT2 oficial de MinSalud](https://www.minsalud.gov.co/Proteccion-Social/Paginas/pila.aspx).

### Captura inicial de afiliación PILA — Excel y alta individual — 2026-11-02

- PR #223 se fusionó en `main` como `636aa85`. La importación Excel admite un
  bloque opcional de afiliación inicial por empleado nuevo; omitirlo conserva
  el formato anterior. La afiliación V3 se persiste con el empleado en una
  transacción tenant-scoped y deja auditoría en esa misma transacción. CI,
  Browser E2E y Vercel Preview pasaron antes del merge.
- PR #224 se fusionó en `main` como `dbe5edd`. El formulario de alta individual
  permite la misma captura opcional; formulario, importador y servicio aceptan
  cotizante 01/00 únicamente para contratos laborales estándar
  (`TERMINO_FIJO`, `TERMINO_INDEFINIDO`, `OBRA_LABOR`) y bloquean prestación de
  servicios y aprendizaje. Empleado, afiliación V3 y auditoría se escriben en
  la misma transacción tenant-scoped. CI (1.533 pruebas API), Browser E2E
  (24/24) y Preview pasaron antes del merge.
- Ambos flujos validan longitudes, clase ARL, departamento CCF DIVIPOLA,
  vigencias y declaraciones según tipo de documento. No modifican empleados
  existentes, convierten texto heredado, validan catálogos oficiales de
  administradoras ni habilitan la descarga del archivo PILA.

### Importación masiva de afiliaciones para empleados existentes — 2026-11-02

- ADR-016 acota una plantilla XLSX separada: documento exacto dentro del tenant,
  una versión completa por empleado y lote de hasta 500 filas. Solo agrega o
  deja sin cambios el historial de afiliación; no altera datos del empleado ni
  cambia la importación de empleados nuevos.
- PR #225 se fusionó en `main` como `d52d799`. La implementación valida antes
  de escribir, aplica todo en una transacción tenant-scoped, registra
  auditoría, serializa por empleado para evitar carreras y omite versiones
  idénticas en reintentos. El servicio de afiliaciones conserva el cierre de la
  vigencia anterior y rechaza cruces. CI, Browser E2E y Vercel Preview pasaron
  antes del merge.
- La plantilla y UI explican que el MVP es 01/00, no valida códigos de EPS/AFP/
  ARL/CCF con operadores y no genera ni transmite PILA. Matriz PILA-AT2-59
  incorpora los criterios. La carga no modifica empleados ni snapshots PILA
  aprobados.

### Importación masiva de ubicaciones laborales PILA — 2026-11-02

- ADR-017 continúa ADR-015 con una plantilla independiente para empleados
  existentes: identificación por documento tenant-scoped, municipio DANE y
  vigencia; la interfaz exige confirmación explícita del aportante.
- La rama `codex/goal02-pila-locations-bulk-import` agrega plantilla y API
  Admin-only, validación de filas, escritura transaccional ordenada y auditable,
  y reintento idempotente. Reutiliza el servicio histórico existente para
  cerrar vigencias y rechazar cruces; no modifica sede, afiliación, centro ARL,
  documentos ni snapshots anteriores. No requiere migración.
- PR #226 se fusionó en `main` como `c460fc8`; CI, Browser E2E y Vercel Preview
  pasaron. El recorrido verifica descarga, confirmación, importación,
  persistencia en el detalle y reintento idempotente. El flujo aún no genera ni
  transmite archivos PILA.

### Importación masiva de centro ARL y actividad de riesgos — 2026-11-02

- PR #227 se fusionó en `main` como `00c15b6`. La plantilla de ADR-018 importa
  asignaciones respaldadas por centros ARL del mismo tenant. Valida documento,
  centro, actividad del catálogo vigente, ARL/clase contra afiliaciones y
  fechas; no crea ni modifica centros. La captura exige confirmación del
  aportante, conserva historial, audita, es idempotente y revierte el lote
  ante conflicto. El Browser E2E verifica descarga, importación, persistencia
  tras recargar y reintento sin duplicados.
- Quedaron implementadas las tres importaciones PILA por lote: afiliaciones
  (#225), ubicaciones laborales (#226) y centro ARL/actividad (#227). Ninguna
  rellena snapshots aprobados ni habilita o genera archivos PILA.

### Total de cotización pensional en detalle PILA — 2026-11-03

- AT2 v30 define el campo 50 del detalle tipo 2 como la suma de los campos
  47–49. La regla de formato no modifica los importes ni vuelve a calcular
  contribuciones Payroll.
- En esta rama, el mapper solo propone el campo 50 cuando 47, 48 y 49 tienen
  valores candidatos explícitos y la suma cabe en N9. Como 48–49 carecen de
  fuente Payroll y la vigencia del corte no está reconciliada, el total también
  permanece pendiente. No se infieren ceros.
- La matriz mantiene PILA-AT2-60 como criterio de aceptación. No se habilitan
  serialización, descarga, aceptación de operador, liquidación ni pago.

### Cobertura completa de campos del detalle AT2 — 2026-11-03

- PR #229 se fusionó en `main` como `4eedd84` y PR #230 como `b9ac011`. El
  primero compone el candidato del campo 50 desde 47–49; el segundo explica
  esa relación en la interfaz y la verifica en Browser E2E. CI y Browser E2E
  post-merge de #230 terminaron exitosamente.
- La matriz agrega `PILA-AT2-61`: cada uno de los 98 campos del registro de
  detalle debe estar representado como candidato o pendiente explícito. La
  prueba automatizada compara esa cobertura con el layout AT2 v30 y verifica
  que un snapshot no soportado bloquee los 98 campos. Esto protege el
  preflight ante campos omitidos; no constituye validación normativa completa
  ni habilita composición, descarga o compatibilidad con operadores.

### Regla de aplicabilidad del campo UPC adicional — 2026-11-03

- PR #231 se fusionó en `main` como `89820be`; su prueba de cobertura conserva
  los 98 campos del detalle como candidatos explícitos o bloqueos.
- AT2 v30 §2.1.2.3.23 limita el campo 56 al cotizante 40 y requiere el dato de
  la fuente BDUA del operador. Para el MVP 01/00 queda en blanco; los tipos 40 y
  69 siguen fuera de alcance y sin candidato. El preflight mantiene la descarga
  deshabilitada y no afirma compatibilidad con operadores.

### Guardrail del segundo semestre de prima — 2026-11-03

- La decisión aprobada en ADR-012 limita el MVP a enero–junio. La interfaz
  deshabilita julio–diciembre y la API lo rechaza antes de acceder a datos o
  guardar un lote, evitando borradores no aprobables llenos de líneas
  bloqueadas. El cálculo y publicación del segundo semestre siguen fuera del
  alcance hasta la revisión laboral del corte.

### RET PILA para empleado INACTIVO — estado histórico — 2026-11-03

El bloqueo descrito aquí corresponde al estado de `main` del 2026-11-03 y fue
actualizado por el candidato local anotado en el estado vigente de 2026-11-06.
`INACTIVO` no equivale al estado de negocio `RETIRADO`: solo `RETIRADO` puede
entrar en el alcance acotado nuevo, sujeto a sus guardas y validación.

- **Hechos confirmados en código:** `generatePayroll` y
  `recalculatePayroll` solo seleccionan empleados `ACTIVO`;
  `calculate()` recibe salario mensual, sin días trabajados del período; el
  evento RET solo forma parte del payload de empleados que sí tienen un run.
  Capturar RET para un inactivo permitiría guardar un evento que no aparecería
  en un snapshot aprobado y podría ocultar la liquidación salarial pendiente.
- Por ese motivo la pantalla explica que los inactivos no aparecen y la API
  rechaza el alta con un error explícito. Si un empleado se inactiva después de
  registrar una novedad, generación y reliquidación bloquean el período antes
  de crear o borrar runs, en lugar de excluirlo silenciosamente del snapshot.
  Las guardas de cálculo se verifican en el servicio y el rechazo de alta en
  Browser E2E. La consulta y escritura del evento se realizan en la transacción
  tenant-scoped que instala el contexto RLS de `empleados`.
- **GOAL ACTIVO:** GOAL-02. **IMPLEMENTACIÓN BLOQUEADA:** solo esta capacidad de
  retiro PILA para empleado inactivo; no bloquea el resto del Goal. Antes de
  habilitarla se deben definir y probar el período laboral parcial, días e IBC
  en nómina y su inclusión inmutable en `PayrollSnapshot`, sin derivar valores
  PILA por inferencia. **ARQUITECTURA DISPONIBLE:** ADR-013 consume snapshots
  aprobados y exige segmentación normativa validada; no se añade una nueva
  arquitectura ni se habilita exportación.
- Las condiciones internas de ADR-012 para la demostración enero–junio están
  cubiertas: matriz exhaustiva de códigos `ConceptCodigo` con tipos esperados;
  conceptos o tipos desconocidos bloqueados; fixtures revisados para importes,
  días 30/360 y novedades; y julio–diciembre rechazado antes de persistir.
  `service-premium-calculator.spec.ts` verifica la cobertura y los bloqueos.
  **GOAL ACTIVO:** GOAL-02. **IMPLEMENTACIÓN DISPONIBLE:** prima demostrable
  únicamente para enero–junio con fuentes aprobadas; sin pagos ni Ledger.
  **VALIDACIÓN OPERATIVA PENDIENTE:** revisión laboral independiente y regla
  para el segundo semestre; no bloquean la demo controlada ni el resto del Goal.

### Campos PILA que asigna el operador — 2026-11-03

- **Fuente oficial comprobada:** la descarga directa del Anexo Técnico 2 que
  enlaza MinSalud tiene SHA-256
  `BBB3C2D0486FD7D3934BD640D8E68C60D33686B1604E8EFAA980139FB5686D33`; al
  renderizar la página impresa 15 se confirma AT2 v30, fechado 2026-07-24, y
  que el aportante tipo 1, campos 28 y 29, son asignados por el sistema. La
  página pública actual de SOI solicita tipo de planilla y período (mes/año)
  antes de liquidar o cargar el archivo.
- **Inferencia delimitada:** los mapas candidatos de tipo 1 y cabecera tipo 2
  dejan vacías, manteniendo sus posiciones, las celdas cuyo valor final asigna
  el operador. El serializer solo permite esa representación vacía en campos
  marcados como asignados por el operador. Una carga real todavía debe confirmar
  que SOI acepta la convención; no se declara compatibilidad ni se habilita la
  descarga.
- Se conserva fuera de alcance cualquier dato no congelado en el snapshot; en
  particular la fecha prevista de pago no se convierte en fecha efectiva ni en
  número de radicación. La composición del archivo, la validación local
  completa y los campos laborales/FSP aún pendientes siguen bloqueando la
  exportación.
- Fuentes: [Anexo Técnico 2 de MinSalud](https://www.minsalud.gov.co/sites/rid/Lists/BibliotecaDigital/RIDE/DE/OT/anexo-tecnico2-cotizantes.pdf);
  [pasos de liquidación y carga de SOI](https://www.soi.com.co/empresa-como-hacer-y-pagar-la-planilla).

### Corrección aprobada en lote de prima masiva — 2026-11-03

- El Browser E2E de 100 empleados incluye una corrección aprobada de horas
  extra (+$60.000) congelada en el snapshot de enero. El preview calcula
  $1.105.000 para esa persona y $1.100.000 para las otras 99, con 180 días
  computables para cada una.
- Tras aprobar, la prueba desconecta el navegador, confirma la finalización del
  lote, verifica las 100 publicaciones inmutables con SHA-256 y descarga el PDF
  del empleado corregido. La prueba valida la firma PDF, Content-Type y compara
  el SHA-256 de los bytes descargados con el hash inmutable de su línea.
  También comprueba que la línea conserva la identidad y evidencia de la
  corrección aplicada.
- La prueba unitaria del worker verifica que el HTML enviado al renderizador
  contiene identidad, componentes de la base, días, importe aprobado y versión
  de fórmula. El E2E ahora extrae texto del PDF publicado y comprueba identidad,
  semestre, componentes, días, fórmula, resultado, versión y advertencia de que
  el documento no acredita el pago. El hash descargado sigue comparándose con
  el inmutable de la línea; la extracción usa `pdfjs-dist` solo en las pruebas.
- Evidencia local actual: Browser E2E (1/1, 39,0 s) sobre PostgreSQL 16
  desechable con las 82 migraciones. Esta ejecución no usó la base de desarrollo.
  Las pruebas de cálculo, servicio y worker (52/52), typecheck API/web y builds
  API/web se verificaron en el corte anterior de esta misma rama funcional. La
  prima sigue limitada a enero–junio para demo; revisión laboral independiente
  y regla del segundo semestre siguen pendientes antes de uso operativo.

### Recaudo parcial en el seed de demo financiera — 2026-11-03

- El escenario sintético crea un recaudo por transferencia de $100.000 y lo
  aplica a la factura demo emitida por $285.600 usando `CustomerReceiptsService`.
  La operación es tenant-scoped e idempotente; no borra ni reemplaza recaudos
  existentes y genera el comprobante CI balanceado con débito a Banco y crédito
  a Cartera.
- El Browser E2E verifica la aplicación, los movimientos asociados al tercero,
  el saldo pendiente de $185.600, la repetición idempotente del seed y la vista
  desde Facturación. Los datos siguen marcados como sintéticos; no representan
  recaudos reales ni una validación operativa contable.
- Verificación local en PostgreSQL 16 desechable con 82 migraciones: primera
  ejecución creó un recaudo; la segunda reportó cero recaudos nuevos. La
  consulta confirmó factura $285.600, aplicación $100.000, saldo $185.600 y
  comprobante CI balanceado con Banco 111005 y Cartera 130505.
- Browser E2E local pasó (1/1, 23,7 s) sobre la misma clase de base temporal;
  el test ejecuta el seed con `ts-node` y el `tsconfig` de API para no importar
  directamente servicios Nest decorados desde el transformador Playwright.

### Secuencia global de detalle PILA AT2 v30 — 2026-11-04

- **Bug confirmado en código:** `mapPilaAt2V30DetailCandidate` ponía el valor
  `1` en el campo 2 de cada trabajador. La norma exige un consecutivo por línea
  de detalle; repetir `00001` hace inválido el archivo plano.
- **Fuente normativa:** la compilación vigente de la Resolución 2388, modificada
  por la Resolución 1529 de 2026, define el campo 2 como N5; inicia en `00001`,
  avanza secuencialmente y el aportante informa el campo para archivos planos.
  Ordenar por ID de empleado es una elección determinística local, no un
  requisito atribuido al Ministerio.
- **Corrección local:** el mapper individual deja el campo pendiente. El
  preflight consulta los `PayrollRun` aprobados del tenant/período y solo
  propone la secuencia cuando sus IDs coinciden exactamente con los snapshots,
  cada uno produce una línea mensual estándar, no hay empleados duplicados y
  caben hasta 99.999 registros. La secuencia se asigna en orden estable por ID
  y es todo-o-nada; no expone ni persiste una secuencia parcial. La generación
  y descarga del archivo siguen deshabilitadas.
- **GOAL ACTIVO:** GOAL-02. **IMPLEMENTACIÓN DISPONIBLE:** secuencia candidata
  del campo 2 en el preflight. No queda un bloqueo de cuota de Vercel o GitHub
  Actions: los PR #251 y #252 se fusionaron con sus checks en verde. La
  composición y descarga completas siguen pendientes hasta resolver los campos
  sin fuentes aprobadas y demostrar aceptación por operador. **ARQUITECTURA
  DISPONIBLE:** ADR-013 y la matriz AT2 v30 describen snapshots aprobados,
  alcance 01/00 y los requisitos previos para habilitar la descarga.

### Validación de identidad en detalle PILA — 2026-11-04

- **Bug confirmado en código:** el mapper aceptaba como candidatos los campos
  3–4 sin validar el tipo documental admitido por el MVP ni el formato de su
  número, aunque la matriz PILA-AT2-53 limita los candidatos a CC, CE, TI, PA
  y PC.
- **Corrección:** los tipos fuera de alcance y los números que exceden o no
  cumplen el formato por tipo quedan pendientes con motivo; no se normalizan ni
  se truncan. Se conserva el número aprobado literalmente, incluidos ceros
  iniciales. PC conserva el alcance explícito de PEP-TUTOR (7–8 dígitos).
- La validación solo mejora candidatos del preflight; no persiste datos ni
  habilita serialización, descarga o compatibilidad con operadores. Se basa en
  la matriz AT2 v30 y en la [Resolución 1319 de 2026 sobre PEP-TUTOR](https://www.minsalud.gov.co/sites/rid/Lists/BibliotecaDigital/RIDE/DE/DIJ/resolucion-1319-de-2026.pdf).
- Verificación local: pruebas del mapper 153/153, ESLint, typecheck API y
  Prettier pasan.

### Corrección de límites FSP y protección de ejecuciones pendientes — 2026-11-03

- La tabla vigente del Decreto 1833 de 2016 asigna exactamente 17, 18, 19 y 20 SMMLV al tramo anterior. El cálculo y los parámetros de esta rama representan ambos extremos explícitamente; la migración corrige solo las vigencias anteriores al 1 de abril de 2027 y no toca snapshots.
- Antes de aprobar, la nómina compara la tasa FSP guardada en cada PayrollRun pendiente con la tasa vigente para su IBC. Si difiere, crea un bloqueo tenant-scoped y exige reliquidar; la interfaz no ofrece excluirlo, y la API tampoco permite esa acción. No reescribe cálculos ni snapshots aprobados.
- PR #249 se fusionó en `main` como `8685c36`. La verificación anterior registró 480 pruebas en 7 suites y typecheck API; los checks post-merge se consultan en GitHub. La rama de trabajo actual `codex/goal02-pila-fsp-scope-snapshot` agrega fuente PILA confirmada, snapshot v6 y subcuentas 51/52; aún requiere completar la auditoría, pruebas de navegador y PR.
- PR #249 aporta los tramos inclusivos FSP a snapshots v5. La rama actual implementa en snapshot v6 una declaración auditada de fuente única antes de aprobar y conserva los importes separados solo cuando concilian con `FSP` congelado. Fuentes múltiples/desconocidas, snapshots v1–v5, fechas de transición, novedades sin segmentar y discrepancias siguen bloqueados. Esta capacidad solo genera candidatos de preflight; no serializa ni descarga archivos.

### Validación de identidad en candidatos del aportante PILA — PR #260

- **Bug confirmado en código:** el preflight bloqueaba identificaciones de aportante o representante con tipos incompatibles o formatos no admitidos, mientras el mapa candidato del archivo tipo 1 aún podía mostrar varios de esos valores.
- **Corrección integrada:** PR #260 comparte las reglas de identidad entre el preflight y los mappers de detalle y aportante. El mapa de tipo 1 deja pendiente el número del aportante si no cumple el formato del tipo declarado; bloquea el tipo NI para persona natural, exige el dígito explícito `0` en persona natural y un único dígito declarado en persona jurídica, y valida el tipo/número del representante. No normaliza ni trunca identificaciones.
- La validación del dígito de la persona jurídica solo comprueba que tenga una posición numérica; no verifica su cálculo DIAN. Este cambio solo alinea los candidatos del preflight con las reglas de preparación y el MVP aceptado: no modifica snapshots, no serializa ni descarga archivos y no declara compatibilidad con operadores.
- Verificación: 348 pruebas de preparación y mappers, ESLint y typecheck API locales; checks CI y Browser E2E pre-merge y post-merge, Vercel Preview y publicación de imagen API post-merge pasaron. La aceptación de archivos por un operador sigue pendiente.

### Formato de candidatos del aportante tipo 1 — 2026-11-04

- **Brecha confirmada en código:** algunos valores podían aparecer como candidatos aun cuando excedían el ancho AT2, no cumplían el tipo de campo numérico/alfanumérico, una declaración estaba fuera del MVP, o el correo no pasaba la validación que ya aplica el preflight.
- **Corrección integrada en PR #261 (`d2646b7`):** el mapper comprueba los valores contra el layout AT2 v30, limita declaraciones a las opciones aprobadas, exige CIIU de cuatro dígitos y teléfono numérico, valida el fax y el correo opcionales y conserva pendientes los datos inválidos; no trunca ni modifica el snapshot.
- Este cambio alinea el mapa parcial con ADR-013 y la matriz `PILA-AT2-70`. CI, Browser E2E y publicación de imagen API post-merge pasaron. Sigue sin generar/descargar archivos ni declarar compatibilidad con operadores.

### Validación del layout en candidatos del detalle tipo 2 — 2026-11-04

- **Bug confirmado en código:** el preflight comprobaba longitudes como la de
  apellidos y códigos de administradoras, pero el mapa de detalle podía seguir
  devolviendo el dato fuera de ancho como candidato junto al bloqueo.
- **Corrección integrada en PR #262 (`1909447`):** cada candidato del detalle
  pasa por el validador de tipo y ancho del layout AT2 v30. Un valor inválido
  queda pendiente con el error del campo, sin truncar ni modificar el snapshot;
  los demás candidatos válidos se conservan.
- La matriz añade `PILA-AT2-71`. Los checks post-merge de CI, Browser E2E y
  publicación de imagen API pasaron. No compone ni descarga archivos ni declara
  compatibilidad con operadores.

### Validación del layout en candidatos de la cabecera tipo 2 — 2026-11-04

- **Bug confirmado en código:** la cabecera tipo 2 copiaba directamente los
  valores compartidos del aportante y proponía el código ARL congelado en el
  campo 14 sin comprobar el ancho A6 del layout.
- **Corrección integrada en PR #263 (`0cbcf1e`):** validar valores concretos de cabecera
  con el layout AT2 v30. Un valor inválido queda pendiente con el motivo de
  serialización, sin truncar ni modificar el snapshot; los demás candidatos y
  blancos explícitos se conservan.
- La matriz añade `PILA-AT2-72`. Los checks post-merge de CI, Browser E2E y
  publicación de imagen API pasaron. No compone ni descarga archivos ni declara
  compatibilidad con operadores.

### Blanco contextual del campo 9 del encabezado PILA — 2026-11-04

- **Bug confirmado en código:** para el alcance de planilla E, el mapper
  propone correctamente en blanco el campo 9 numérico N10, pero el serializador
  genérico rechazaba espacios en todos los campos numéricos.
- **Corrección en esta rama:** permitir diez espacios para el campo 9 solo
  cuando el registro sea encabezado tipo 2 y el campo 8 declare planilla E;
  el candidato contextual aplica la misma regla y tipos distintos siguen
  rechazados. La matriz añade `PILA-AT2-73` según la Resolución 2388/2016,
  Anexo Técnico 2, capítulo 1, campo 9 ([texto compilado](https://normativa.colpensiones.gov.co/compilacion/docs/resolucion_minsaludps_2388_2016.htm)).
- El alcance sigue limitado a planilla E del MVP. Este serializador no genera ni
  descarga archivos y no acredita compatibilidad con operadores.

### Puerta segura de serialización de candidatos PILA — 2026-11-04

- **Brecha confirmada en código:** los mappers entregan valores parciales y
  campos pendientes, pero el serializador de registro recibía solo un mapa de
  valores completos; no existía un paso común que negara candidatos no
  soportados o incompletos.
- **Corrección en esta rama:** `serializePilaAt2V30RecordCandidate` exige
  fuentes soportadas, cero campos sin resolver y una decisión explícita para
  cada posición antes de producir la cadena fija. La prueba integrada convierte
  la cabecera de la fixture de nómina y conserva el blanco N10 de planilla E.
- La matriz añade `PILA-AT2-74`. Aún no hay ensamblado de registros tipo 1/2,
  endpoint de descarga ni declaración de compatibilidad con operadores.

### Trazabilidad de empleados en el preflight PILA — 2026-11-04

- **Brecha confirmada en código:** los hallazgos del preflight agrupaban
  empleados por ID, pero la respuesta API descartaba ese ID y la interfaz solo
  mostraba el nombre. Nombres iguales eran indistinguibles y no permitían abrir
  directamente el perfil para corregir los datos fuente.
- **Corrección en esta PR:** las listas de afectados conservan `{id, name}`;
  cada nombre enlaza al perfil del empleado y los nombres repetidos reciben un
  ordinal visible. La consulta que alimenta el reporte ya filtra ejecuciones y
  snapshots por tenant; el enlace usa el ID de esa fila tenant-scoped y la ruta
  de perfil aplica sus propios controles de autorización.
- La matriz y el contrato PILA no cambian. El reporte sigue consumiendo
  snapshots aprobados; generación y descarga del archivo y compatibilidad con
  operadores permanecen fuera de alcance.

### Cotizante PILA 75 — plazo de implementación actualizado — 2026-11-04

- **Hecho normativo:** la Resolución 1529 de 2026 y AT2 v30 fijaron las
  validaciones del tipo 75 para pagos desde el 2026-11-01, período de salud de
  noviembre. La Resolución 2483 de 2026 sí fue publicada en el Diario Oficial
  53.676 el 2026-10-31: modificó el artículo 13 de la Resolución 611 para dar
  hasta el 2027-02-28 a los ajustes de operadores y ADRES e iniciar el mecanismo
  el 2027-03-01; también derogó el artículo 14, que condicionaba el inicio a
  una verificación posterior.
- **Corrección de fuente:** el borrador anterior afirmaba que la Resolución
  002492 de 2026 se publicó en la edición 53.677. Esa edición oficial tiene
  una página institucional y no contiene la resolución; las ediciones oficiales
  listadas hasta la 53.679 (2026-11-03) tampoco acreditan su publicación. El
  [PDF de MinSalud](https://www.minsalud.gov.co/Normativa/Resoluciones/PR%20Modificacion%20Res%202388%20PILA%20Implementacion%20permanencia%20en%20el%20RS%20V2.pdf)
  conserva en blanco el número y la fecha, y la página de [consulta normativa
  de MinSalud](https://www.minsalud.gov.co/Normativa/Paginas/Resoluciones.aspx)
  sigue identificándolo como proyecto. El proyecto propone mover 5.87/5.91 a
  pagos desde el 2027-03-01, pero no se trata como norma vigente hasta hallar
  el acto definitivo publicado.
- **Fechas que no deben confundirse:** la operación del mecanismo está fijada
  para 2027-03-01 por la Resolución 2483; la fecha técnica de los numerales
  5.87/5.91 requiere verificar una modificación definitiva del AT2. Antes de
  habilitar el tipo 75, reconciliar ambos hitos con fuentes oficiales vigentes.
- **Conclusión de alcance:** el MVP aprobado sigue limitado a trabajadores
  dependientes estándar 01/00 y rechaza el tipo 75 porque es una exclusión de
  alcance. Este caso no bloquea el avance ni la validación de 01/00. Si se
  prioriza una fase de soporte al tipo 75, deberá versionar las reglas y validar
  elegibilidad, fuentes, campos, calendario definitivo del AT2 y reglas del
  mecanismo.
- **GOAL ACTIVO:** GOAL-02. **IMPLEMENTACIÓN BLOQUEADA:** el soporte futuro del
  tipo 75 necesita la publicación oficial de la modificación propuesta a 5.87/
  5.91 o una aclaración normativa que reconcilie esos numerales con la fecha de
  operación de la Resolución 2483. **ARQUITECTURA DISPONIBLE:** no hay
  dependencia del tipo 75 para avanzar con el MVP 01/00; el exportador PILA
  completo aún tiene bloqueos propios de campos, composición, fixtures y
  aceptación por operador.

### Dependencias de producción después de PR #275 — 2026-11-04

- Tras retirar las alertas críticas en #275, la auditoría `pnpm audit --prod`
  encontró 12 avisos de severidad alta. Esta rama actualiza Tiptap a 3.32.2,
  Playwright a 1.55.1 y Nodemailer a 10.3.1; fija PostCSS 8.5.23,
  ProseMirror View 1.42.3, body-parser 2.4.0 y qs 6.16.1. La auditoría de
  producción posterior deja 4 avisos altos: `xlsx` (dos avisos),
  `deepmerge-ts` y `zod`.
- El cambio no altera reglas de nómina, facturación ni Ledger. Se mantiene como
  trabajo de seguridad prioritario del Goal. Las dependencias restantes no se
  fuerzan a una versión mayor sin revisar su compatibilidad: `deepmerge-ts` es
  transitiva de Prisma y el aviso de `zod` llega por Puppeteer/Chromium BiDi;
  `xlsx` sigue en 0.18.5 y requiere revisar una sustitución segura de su lector
  antes de cambiar los flujos de importación.
- Los avisos altos de desarrollo y severidad moderada/baja no quedan declarados
  resueltos por esta actualización; volver a auditar al integrar.

### Sustitución de SheetJS vulnerable — 2026-11-04

- PR #276 redujo los avisos altos de producción a cuatro, incluyendo dos de
  `xlsx@0.18.5`, usada para leer los archivos XLSX de empleados y afiliaciones.
  SheetJS publica la versión corregida 0.20.3 en su CDN oficial; npm conserva
  0.18.5. Esta rama incorpora el tarball oficial en `vendor/` y fija su SHA-256
  para que CI y las instalaciones reproducibles no dependan de la CDN.
- Las pruebas de los tres importadores Excel pasan (37 pruebas); también pasan
  `pnpm install --frozen-lockfile`, typecheck y build de API. Se construyó la
  imagen Docker `linux/amd64` y se confirmó que resuelve `xlsx` 0.20.3 en
  runtime. `pnpm audit --prod` deja dos avisos altos: `deepmerge-ts` transitivo
  de Prisma y `zod` en Puppeteer/Chromium BiDi y el workspace web. Los checks de
  GitHub y el E2E pre-merge se verificarán antes del merge.

### Composición local de archivos PILA tipo 1/2 — 2026-11-05

- **Brecha confirmada en el preflight:** los mappers y el serializador podían
  producir registros candidatos, pero no había una composición común de los
  dos archivos fijos a partir de snapshots aprobados.
- **Composición integrada en main (PR #278):** el campo 79 queda capturado por afiliación
  histórica V5 y congelado en snapshot PILA v9, sin completar valores antiguos.
  Solo el indicador normal confirmado permite los candidatos de pensión
  estándar; las tarifas especiales y los históricos desconocidos quedan
  bloqueados. La composición reúne aportante tipo 1, cabecera y detalles tipo 2
  y falla el conjunto completo si hay campos pendientes, duplicados, mezcla de
  tenant/período, texto no representable o longitud inválida.
- **Generación integrada en main (PR #279):** una exportación autenticada,
  tenant-scoped y ligada a nómina aprobada conserva historial append-only,
  versiones de regla/formato, hashes, archivos privados y auditoría; la UI
  permite descargar cada tipo con verificación de integridad.
- **Verificación end-to-end:** PR #280 comprueba preflight, generación,
  persistencia, reintento idempotente y descarga de ambos archivos con nombres,
  codificación, bytes y SHA-256 esperados. PR #281 comprueba desde un segundo
  tenant que la descarga ajena responde 404 sin revelar el hash del archivo.
- El estado `LOCAL_VALIDATED` confirma solo las validaciones locales del
  serializador y el formato/codificación guardados. La aceptación por operador
  sigue `NOT_VERIFIED`: aún requiere pruebas de carga por operador. No se
  transmite, liquida ni paga la planilla, y no se declara compatibilidad
  universal. El MVP de generación queda limitado a dependientes estándar 01/00
  sin bloqueos de preflight; los casos excluidos o con datos faltantes siguen
  sin generar.
- **Siguiente incremento:** validar con evidencia de carga real el archivo en
  cada operador que se pretenda anunciar como compatible. Mantener separadas la
  generación local, aceptación del operador, liquidación y pago.

### Alertas altas de dependencias antes de seguir ampliando GOAL-02 — 2026-11-05

- La auditoría inicial de este checkout encontró dos avisos altos de producción:
  `deepmerge-ts@7.1.5` a través de Prisma y Zod 3 en la web y Puppeteer/Chromium
  BiDi. La rama actualiza Zod a 4.6.7 y el resolver compatible a 5.9.2,
  Puppeteer a 25.16.0 y fija `deepmerge-ts` en 8.0.2. Se ajusta el mensaje de
  validación del formulario demo al API de Zod 4.
- El resolver añade dependencias opcionales de Ajv. Para no introducir alertas
  altas por ese camino ni conservar versiones vulnerables del tooling, el
  lockfile fija versiones parcheadas de `fast-uri`, `browserslist`,
  `baseline-browser-mapping`, `brace-expansion`, `js-yaml` y `source-map-js`,
  conservando las ramas mayores de sus consumidores.
- Verificación local de esta rama: `pnpm audit --prod` no encuentra
  vulnerabilidades; la auditoría completa no informa altas ni críticas y deja
  dos moderadas (`glob`, `minimatch`) y una baja (`deepmerge`), todas en
  dependencias de desarrollo. No se fuerzan sus actualizaciones mayores en este
  cambio.
- Pasan typecheck y build de API y web, validación del schema Prisma, 14 pruebas
  de `PdfRenderService` y 43 pruebas web. El descubrimiento web en Windows
  requirió pasar a Jest una ruta raíz con separadores normalizados porque este
  worktree vive dentro del directorio oculto `.codex`.
- Antes de declarar la seguridad de publicación completa, revisar también los
  checks remotos y volver a consultar Dependabot después de integrar el lockfile.

### Dependencias de desarrollo del repositorio público — 2026-11-05

- La revisión posterior a hacer público el repositorio encontró dos alertas
  moderadas en dependencias transitivas de herramientas de desarrollo:
  `glob` 10/13 y `minimatch` 9/10. Este cambio fuerza sus versiones mínimas
  corregidas (`glob` 14.0.2 y `minimatch` 11.0.1); ambas publican soporte para
  Node 18, que sigue siendo el mínimo declarado por el workspace. La auditoría
  local ya no reporta esas dos alertas.
- `deepmerge` conserva una alerta baja en `4.3.1`, utilizada únicamente por
  Jest y Nest CLI. El paquete upstream no ofrece una versión corregida
  publicada; no se reemplaza por un fork sin evidencia de compatibilidad. La
  auditoría de dependencias de producción no encuentra vulnerabilidades.
- PR #302 se fusionó en `main` como `95466c1` tras pasar CI, Browser E2E, Vercel
  Preview y publicación de imagen API. Dependabot cerró las alertas moderadas
  `glob` y `minimatch`; Secret Scanning no muestra alertas abiertas.
- La auditoría completa conserva una alerta baja de `deepmerge@4.3.1` en
  dependencias de desarrollo, sin versión upstream corregida. La auditoría de
  producción es limpia; no se sustituye por un fork sin evidencia de
  compatibilidad.
- Verificación local de PR #302: pasan `pnpm typecheck`, `pnpm build`, 1.821
  pruebas de API que no requieren PostgreSQL y `pnpm audit --prod`. La suite
  completa y sus checks remotos pasaron en CI después del merge.

### Protocolo de aceptación de archivos PILA en SOI — 2026-11-05

- **Preparación realizada:** las páginas oficiales de SOI describen la carga
  autenticada de archivos planos, la creación posterior de un número y valor de
  planilla y la separación del pago. El Autocorrector de SOI puede identificar
  y modificar redondeos, topes, subsistemas obligatorios y proporcionalidad por
  novedades. Por ello, la validación local no debe confundirse con aceptación
  del operador ni con una liquidación que concilie con PayrollSnapshot.
- **Artefacto:** `docs/research/pila/SOI-OPERATOR-ACCEPTANCE-CHECKLIST.md`
  define precondiciones, evidencia saneada y los estados que se deben registrar
  por separado. Si el operador cambia valores, deben conciliarse antes de
  aceptar o pagar; el producto aún no implementa esa reconciliación.
- **Estado:** no se ha cargado ningún archivo ni se ha probado una cuenta de
  SOI. La aceptación permanece `NOT_VERIFIED`; no se declara compatibilidad.
  El protocolo no transmite datos, no paga planillas y no altera snapshots.
- **GOAL ACTIVO:** GOAL-02. **IMPLEMENTACIÓN BLOQUEADA:** la prueba específica
  de SOI requiere un canal de prueba o una cuenta autorizada y un escenario
  controlado sin pago. **ARQUITECTURA DISPONIBLE:** los archivos locales,
  hashes e historial están disponibles para ejecutar esa validación; mientras
  tanto, se puede avanzar en otros escenarios internos de nómina y finanzas.

### Prima semestral: promedio del auxilio desde snapshots — 2026-11-05

- **Brecha confirmada en `main`:** `PRIMA_SEMESTRAL_V1` usaba el total
  congelado de auxilio solo como indicador de sí/no y reemplazaba el monto por
  el parámetro mensual legal. Así, un snapshot con un auxilio causado
  prorrateado podía producir un promedio mayor al valor que Payroll registró.
- **Implementado y fusionado en PR #293:** `PRIMA_SEMESTRAL_V2` promedia los
  importes reales de `totals.auxilioTransporte` en snapshots aprobados por mes.
  Bloquea si el importe supera el parámetro legal proporcional a los días de
  servicio o si un snapshot con auxilio cruza meses civiles y no puede
  asignarse con certeza. Los lotes V1 aprobados y sus PDFs no se recalculan;
  el nuevo PDF presenta la versión almacenada.
- La prueba incorpora un mes con $140.000 causados frente a $200.000 en los
  otros cinco meses. La base promedio esperada de auxilio es $190.000 y la prima
  $1.095.000. Se mantienen también los resultados de snapshots mensuales
  completos.
- **Limitación confirmada:** Payroll actualmente genera el auxilio completo o
  cero; no registra días de asistencia ni lo prorratea por ausencias. V2
  conserva el monto de origen y bloquea excesos proporcionales, pero el soporte
  end-to-end de ausencias requiere primero modelar y validar su impacto en
  Payroll. La revisión laboral independiente continúa pendiente para el uso
  operativo de primas.

### Nómina para ingresos dentro de un mes — integrado en main (PR #307)

- Antes de PR #307, `main` calculaba el salario mensual completo y solo encontraba contrato
  vigente desde el primer día del período. Esto bloqueaba a un empleado con
  fecha de ingreso y contrato a mitad de un mes completo.
- El incremento prorratea la nómina estándar de un nuevo empleado usando la
  convención 30/360, deja intacto el salario mensual de referencia y congela
  los días liquidados para futuras correcciones. Solo acepta un contrato
  vigente que inicia en la fecha de ingreso y cubre hasta fin de mes.
- La base normativa, las inferencias y exclusiones están documentadas en
  [`PAYROLL-NEW-HIRE-PRORATION.md`](../research/pila/PAYROLL-NEW-HIRE-PRORATION.md).
  Las pruebas cubren los ejemplos PILA de ingreso el 28/29 de febrero y 30/31
  de marzo, el flujo de cálculo y las correcciones encadenadas. El E2E de
  navegador liquida desde la UI un empleado ficticio preparado con ingreso el
  10 de octubre de 2026, con 21 días y el concepto de salario base por
  $5.600.000 sobre una referencia mensual de $8.000.000.
- La regresión entre nómina y prima también comprueba un ingreso el 10 de marzo:
  snapshots de marzo–junio conservan $2.000.000 como salario mensual de
  referencia, el primer mes aporta 21/30 del auxilio, y la prima resulta en
  $678.333 para 111 días 30/360. El cálculo permanece sujeto a revisión laboral.
- No habilita exportación PILA de ingresos parciales: el detalle necesita
  eventos, segmentos, días e IBC aprobados por subsistema, además de prueba de
  carga por operador. Ausencias y derecho individual al auxilio tampoco quedan
  determinados porque falta asistencia y modalidad laboral. La fórmula y la
  prorrata de auxilio requieren revisión laboral independiente antes de usarse
  como liquidación operativa.

### Ingreso a mitad de mes hasta snapshot y Ledger — 2026-11-05

- El E2E de navegador ahora continúa el escenario ficticio del 10 de octubre
  desde el cálculo hasta enviar a revisión, aprobar y causar la nómina en
  Ledger. Comprueba que el snapshot aprobado conserva los $8.000.000 mensuales
  de referencia y 21 días, que el concepto congelado `SALARIO_BASE` es
  $5.600.000, y que el comprobante resultante queda balanceado sin mutar la
  liquidación ni el snapshot.
- El guion de demo explica cómo preparar el empleado y su contrato desde sus
  pantallas y cómo mostrar el snapshot y el comprobante. No crea registros en
  tenants del usuario ni afirma que la exportación PILA de un ingreso parcial
  esté soportada.
- La ejecución de este Browser E2E debe permanecer en la base desechable de CI;
  no correrlo contra una base local o demo persistente.

### Candidato PILA de ingreso único — PR #317 y corrección de exportación en PR #319

- PR #317 se fusionó en `main` como `f6f88bd` después de pasar Browser E2E,
  verify y Vercel Preview. El snapshot PILA v10 congela los
  días de nómina y acepta solo un ING 01/00 fijo, no integral, al inicio del
  contrato y con relación vigente hasta fin de un mes calendario. Mapea ING y
  fecha de campo 80; los campos 36–39 usan el mismo resultado de Payroll tras
  verificar 30/360. El campo 95 usa la base prorrateada congelada como
  `CO_PARAFISCAL_BASE_V2`, no el IBC común.
- El mapper y el preflight aplican la misma condición; el preflight extiende
  cobertura de afiliación, ubicación y riesgo hasta desde la fecha de ingreso,
  solo si los campos del candidato están aprobados. Eventos extra, RET, otras
  novedades, conteo discordante y afiliación o vigencia incompleta siguen
  bloqueados.
- La revisión de AT2 confirmó que el campo 40 representa el IBC definitivo del
  cotizante. En este escenario usa la base salarial prorrateada aprobada y solo
  queda como candidato cuando coincide con los cuatro IBC por subsistema; si
  falta una fuente o hay discordancia, queda bloqueado. El campo 95 mantiene su
  regla independiente `CO_PARAFISCAL_BASE_V2`.
- Las pruebas locales usan el caso del 10-10-2026: 21 días y salario mensual de
  $8.000.000 con concepto aprobado de $5.600.000. El mismatch de 20 días
  permanece bloqueado; una segunda regresión bloquea el campo 40 si no coincide
  con los IBC congelados. Pasan typecheck de API/web, lint dirigido y ocho
  suites PILA/nómina (596 pruebas). La suite PostgreSQL no se pudo ejecutar
  porque falta `DATABASE_URL`; no se conectó a ningún entorno de datos
  persistente.
- El Browser E2E de exportación desde la interfaz descubrió que el mapper de
  cabecera aún bloqueaba los campos 19–20 para este ingreso, aunque detalle y
  preflight lo aceptaban. PR #319 alinea la cabecera con la misma guarda
  estricta de snapshot v10: un solo ING 01/00 coincidente con el ingreso,
  contrato y días aprobados; las regresiones mantienen bloqueados días
  discordantes. Los campos 19–20 agregan cantidad de empleados y suma de IBC
  para parafiscales según la Resolución 2388 de 2016. El PR también verifica
  preflight, generación, persistencia y descarga desde la UI; sus checks deben
  pasar antes de considerarlo listo.
- Este trabajo no declara compatibilidad con operador ni permite transmisión,
  liquidación o pago. Mantiene el resto del alcance y exclusiones de ADR-013.

### Valores candidatos de salario e IBC en el preflight PILA — 2026-11-06

- Preparación PILA muestra por empleado los candidatos para campos 40–45 y 95,
  la fuente congelada en el snapshot y, para la base parafiscal, la versión de
  regla que contiene cada snapshot. Las brechas mantienen su motivo y empleado.
- Los valores provienen únicamente de snapshots aprobados consultados dentro
  del tenant y período. Si hay más de un snapshot o falla la coincidencia de
  tenant/período, no se expone el importe. La ruta conserva el acceso
  `ADMIN`/`OPERADOR` del preflight.
- Estos valores son candidatos parciales; no validan el detalle completo,
  habilitan la generación ni declaran compatibilidad con un operador. La
  exportación, su historial y sus snapshots no se modifican.
- Verificación local: 171 pruebas de preparación PILA; typecheck API/web,
  ESLint dirigido y Prettier pasan. Playwright reconoce el E2E financiero
  actualizado. El Browser E2E funcional correrá en CI con PostgreSQL efímero;
  no se ejecutó localmente para evitar usar la base local de demo. **GOAL
  ACTIVO:** GOAL-02; GOAL-01 permanece pausado. La prueba de carga específica
  con SOI u otro operador sigue dependiendo de un canal controlado y autorizado.
- La publicación Vercel actualiza la web; el workflow de API publica la imagen
  en GHCR pero no actualiza su runtime. La vista informa cuando la API todavía
  no devuelve este nuevo detalle; el despliegue del runtime requiere su
  procedimiento operativo separado y no se hace en este incremento.

### Candidato PILA de VSP desde el primer día del mes — PR #327 integrado

- PR #327 se fusionó en `main` como `abff04bb04eff6e87f86df6e5d4a07e5c4e94034`.
  Los checks post-merge de CI, Browser E2E y publicación de imagen API pasaron;
  el estado Vercel del commit también terminó en verde.
- El candidato cubre una sola VSP de un dependiente 01/00, efectiva el primer
  día de un mes completo, con salario fijo no integral, cobertura
  laboral/afiliatoria de todo el período, 30 días e IBC aprobados y sin otros
  eventos ni novedades. El snapshot aprobado conserva el evento; el mapper solo
  propone el campo 21 y su fecha en el campo 82.
- Variaciones a mitad de mes, concurrentes, múltiples y períodos parciales
  permanecen bloqueados. El caso no declara compatibilidad con operador ni
  habilita el archivo si quedan otros campos pendientes. La matriz PILA-AT2-84
  documenta el alcance frente a la compilación vigente de Resolución 2388 y la
  regla de múltiples registros prevista por la Resolución 2064 de 2025. La
  [Resolución 10 de 2026](https://www.minsalud.gov.co/sites/rid/Lists/BibliotecaDigital/RIDE/VS/TH/abece-remuneracion-internos-medicina-res-10-2026.pdf)
  trata la remuneración y afiliación de internos de medicina (cotizante 73),
  no fundamenta esta regla de PILA.

### Sincronización de estado GOAL-02 y PILA — PR #329 — 2026-11-07

- PR #329 actualiza ADR-013 y la matriz de aceptación para reflejar el estado
  fusionado de RET (#324) y VSP desde el primer día de mes (#327), con evidencia
  contrastada en `main@2c35ef5` antes de integrar este ajuste. El PR se fusionó
  en `main@710f2df`; CI y Browser E2E post-merge pasaron.
- La [Resolución 2064 de 2025](https://minsalud.gov.co/Normatividad_Nuevo/Resolucion%20No%2064%20de%202025.pdf)
  admite registros tipo 2 separados cuando cambia el IBC entre novedades; el aportante calcula los IBC afectados. La fecha o el
  código VSP por sí solos no aportan esos cálculos: Payroll no conserva
  segmentos salariales aprobados, por lo que VSP de mitad de mes y
  concurrencias continúan bloqueadas.
- La prueba real por operador sigue `NOT_TESTED`. Los archivos generados y
  validados localmente no equivalen a aceptación, liquidación ni pago.

### ING+RET en el mismo período — PR #331 — 2026-11-07

- PR #331 se fusionó en `main` como `35f2606f891e9e8e8f4db7fa8eab15bf4ececb78`.
  CI, Browser E2E, Vercel y publicación de imagen API post-merge terminaron en
  verde.
- El candidato requiere exactamente un ING y un RET para dependiente estándar
  01/00, salario fijo no integral, un mes calendario completo, datos coincidentes
  de empleado/contrato/eventos/afiliación y días/IBC aprobados por Payroll. Una
  sola línea tipo 2 cuenta al empleado una vez. Los snapshots v2–v10 mantienen
  su semántica y no se reinterpretan por esta ruta; segmentos, períodos
  parciales, salarios variables/integrales y otras novedades siguen bloqueados.
- La [Resolución 2064 de 2025](https://normograma.supersalud.gov.co/compilacion/docs/resolucion_minsaludps_2064_2025.htm)
  fundamenta el mismo registro para ING y RET del período y la posibilidad de
  múltiples registros cuando cambian los IBC. La [Resolución 10 de
  2026](https://www.minsalud.gov.co/sites/rid/Lists/BibliotecaDigital/RIDE/VS/TH/abece-remuneracion-internos-medicina-res-10-2026.pdf)
  corresponde a internos de medicina y no es fuente de esta regla. No se han
  probado archivos con SOI ni con otro operador; no hay transmisión, liquidación
  ni pago.
- El merge actualizó el frontend en Vercel y publicó la imagen API en GHCR; el
  workflow de publicación por sí solo no actualiza el runtime del VPS.

### Dependencias operativas para demo — R2 privado y correo de OCI — 2026-11-06

- El código ya incluye `CloudflareR2StorageProvider`, transporte SMTP y
  configuración de `REQUIRE_REAL_EMAIL`; el Compose de staging requiere las
  variables de un bucket privado. Esto confirma preparación del software, no que
  los secretos, el bucket o el envío real estén configurados en el VPS.
- `deploy/README.md` contiene evidencia histórica de solo lectura del
  2026-10-25: el runtime llamado staging usaba `STORAGE_PROVIDER=local` y
  compartía la base de datos clasificada como producción. Esa observación no
  acredita el estado actual. Antes de cambiar el provider o enviar datos desde
  el VPS se debe confirmar que el destino esté aislado y que exista una
  recuperación probada; el migrador local→R2 no tiene una reversión demostrada.
- Para R2, usar un bucket privado separado por entorno y un token S3 de
  `Object Read & Write` limitado a ese bucket. La prueba debe verificar
  escritura, lectura, checksum, borrado controlado y aislamiento tenant antes
  de considerar lista la migración. Cloudflare documenta el alcance por bucket
  y el endpoint S3 en su [guía de autenticación R2](https://developers.cloudflare.com/r2/api/tokens/).
- Para OCI Email Delivery, confirmar en la consola el endpoint de la región,
  mantener el `From` en un remitente aprobado, crear credenciales SMTP para una
  identidad de mínimo privilegio y publicar los registros de autenticación del
  dominio. Oracle exige TLS entre la aplicación y Email Delivery; la consola
  documenta TLS implícito en puerto 465 y su guía de conectividad también
  enumera 25, 587 y 465. El ejemplo operativo pasa a usar 465 con TLS
  implícito; usa 587 solo si OCI Console y la conectividad del entorno lo
  confirman, con STARTTLS obligatorio. La aceptación requiere una prueba real de
  invitación y recuperación de acceso, no solo `readiness`. Ver
  [configuración SMTP de OCI](https://docs.oracle.com/en-us/iaas/Content/Email/Reference/gettingstarted_topic-Configure_the_SMTP_connection.htm)
  y [diagnóstico de conectividad y entrega](https://docs.oracle.com/en-us/iaas/Content/Email/Concepts/troubleshooting.htm).
- Las credenciales deben permanecer en el gestor de secretos del entorno, fuera
  de Git y de los logs. No se ha confirmado la configuración actual del VPS ni
  se ha cambiado R2, DNS o OCI en este incremento.
- El preflight `ops:delivery-preflight` añade dos verificaciones manuales para
  un entorno aislado: round-trip sintético R2 con nombre exacto del bucket
  ingresado por el operador, hash y limpieza; y autenticación SMTP con TLS 1.2
  sin enviar correo. Las
  pruebas usan clientes simulados. Esto no sustituye revisar que el bucket sea
  privado, probar aislamiento tenant ni recibir una invitación y recuperación
  reales. No se ha conectado a R2/OCI ni al VPS.
- Actualización al 2026-11-08: el proveedor de runtime y el preflight rechazan
  endpoints R2 que no usen HTTPS bajo `*.r2.cloudflarestorage.com` o incluyan
  puerto personalizado, ruta, credenciales, query o fragmento. Es una guarda
  contra la firma de solicitudes hacia un host configurado por error; no verifica
  la privacidad del bucket, los permisos efectivos, el aislamiento tenant ni la
  entrega de correo. No se han usado credenciales ni conectado a R2, OCI o VPS.
- Actualización al 2026-11-08: en producción o cuando el correo real es
  obligatorio, el transporte SMTP de runtime requiere TLS implícito o STARTTLS
  obligatorio y fija TLS 1.2 mínimo, para aplicar en envíos la misma protección
  que el preflight. En desarrollo/pruebas con correo real opcional se permite
  un sink local sin TLS. Esta corrección no acredita conexión ni entrega real
  desde el VPS.
- Revisión oficial al 2026-11-09: la guía SMTP de OCI indica TLS en puerto 465
  (implícito) y remite el endpoint público a la configuración regional de
  Email Delivery. OCI también enumera 25, 587 y 465 al diagnosticar
  conectividad; eso no reemplaza exigir TLS. Para esta aplicación se recomienda
  465 con `EMAIL_SMTP_SECURE=true`; usar 587 solo si la consola y la red del
  entorno lo confirman, con `EMAIL_SMTP_REQUIRE_TLS=true`. El preflight prueba
  conexión y autenticación, no entrega ni configuración de remitente/SPF/DKIM.
  Ver [Configuring SMTP Connection](https://docs.oracle.com/en-us/iaas/Content/Email/Reference/gettingstarted_topic-Configure_the_SMTP_connection.htm) y [TLS Requirements](https://docs.oracle.com/en-us/iaas/Content/Email/Reference/gettingstarted_topic-tls_requirements.htm).
- Cloudflare documenta tokens `Object Read & Write` acotables a buckets
  concretos para su API S3-compatible; el endpoint se forma con el account ID y
  la región S3 es `auto` ([autenticación](https://developers.cloudflare.com/r2/api/tokens/), [compatibilidad S3](https://developers.cloudflare.com/r2/api/s3/api/)). La
  recomendación sigue siendo bucket privado por
  entorno y token limitado a ese bucket. El round-trip no acredita privacidad
  ni aislamiento tenant.
- Esta revisión no cambia secretos, DNS ni servicios alojados. VPS y entornos
  compartidos permanecen fuera de alcance hasta demostrar aislamiento y
  recuperación.
- La implementación se fusionó como PR #333 (`615cbefe`) y el ajuste de
  clasificación de errores como PR #334 (`6319059a`). Los checks post-merge de
  CI, Browser E2E, publicación de imagen API y Vercel terminaron en verde. El
  preflight queda listo para ejecutar por un operador desde un entorno aislado;
  la configuración de secretos, el cambio del provider y la validación real de
  invitaciones/recuperación en el VPS siguen pendientes y no se simulan como
  completados.

### Ubicación laboral en snapshot aprobado y candidato PILA — 2026-11-07

- La integración PostgreSQL de `PayrollService.aprobar` conserva en el snapshot
  PILA la ubicación laboral vigente consultada desde `PilaUbicacionLaboral`;
  luego el mapper deriva los campos 9 y 10 desde esa ubicación congelada y el
  departamento CCF de la afiliación. El caso confirma municipio `08001` →
  departamento `08` y municipio `001`. No cambia datos del producto ni acredita
  aceptación de un operador; la persistencia desde la ficha del empleado y la
  generación/descarga de archivos permanecen cubiertas por sus pruebas de
  navegador existentes.
- El Browser E2E de `payroll-new-hire-proration-smoke.spec.ts` conecta la captura
  de afiliación y ubicación desde la ficha, la aprobación de nómina y los
  candidatos de campos 9 y 10 derivados del snapshot aprobado. El endpoint de
  preparación y la pantalla de nómina ahora muestran por empleado estos
  candidatos, su fuente y los pendientes; el E2E verifica los códigos `08` y
  `001` en el panel. La descarga permanece bloqueada mientras haya brechas y
  estas sugerencias no acreditan aceptación de operador. La generación y
  descarga de archivos se mantienen en su E2E separado. La prueba usa
  únicamente PostgreSQL efímero de CI.

### Auditoría de RLS y entrega de documentos — 2026-11-08

- Auditoría de solo lectura contrastada con `main@68b3926`: las migraciones
  activan y fuerzan RLS en 19 tablas de empleados, seguridad social, prima,
  PILA, recaudos y facturación electrónica. La suite PostgreSQL de empleados
  enumera las 19; ejercita aislamiento en varios dominios, y las suites de
  facturación electrónica prueban cruces de tenant y escrituras inválidas.
  Esto verifica código/migraciones, no el estado de una base desplegada.
- Las rutas inspeccionadas de descarga de documentos generados y de expediente
  consultan por `id` y `tenantId` antes de llamar a `StorageService`; el ingreso
  manual construye keys con prefijo tenant. Los documentos de contrato y
  expediente siguen sin política RLS y dependen del filtro de aplicación. Las
  pruebas HTTP de entrega sustituyen Prisma y almacenamiento por mocks, por lo
  que no acreditan aislamiento real en R2 ni privacidad efectiva del bucket.
- Hallazgo histórico de seguridad al corte `main@68b3926`: las políticas usaban `current_setting` sobre el GUC
  personalizado `app.current_tenant_id`, que `TenantPrismaService` establece
  para las transacciones tenant-scoped. PostgreSQL acepta opciones personalizadas
  de dos partes; el repositorio no define un mecanismo que haga confiable ese
  valor frente a una sesión SQL que pueda establecerlo. Por tanto RLS es defensa
  contra omisiones de filtro dentro del flujo de aplicación, pero no una barrera
  independiente frente a credenciales SQL comprometidas. El estado de permisos,
  roles y red de la base desplegada no se determinó.
- Clasificación histórica: divergencia documental corregida en ADR-SEC-002, el
  modelo de amenazas y la arquitectura de plataforma; en ese corte quedaba
  pendiente definir una fuente confiable para el tenant. La actualización de
  seguridad de AuditLog se registra en la sección siguiente y no implica que
  una migración se haya aplicado en un entorno desplegado.
- Referencia primaria: [opciones personalizadas de PostgreSQL](https://www.postgresql.org/docs/current/runtime-config-custom.html).

### Contexto firmado de tenant y append protegido de AuditLog — PR #391

- La prueba que cambió el diagnóstico demostró que un rol SQL runtime podía
  falsificar `app.current_tenant_id`; las políticas que confiaban solo en ese
  GUC no constituían una frontera frente a SQL arbitrario.
- La migración propuesta en PR #391 cambia las políticas tenant-scoped para
  comprobar un contexto HMAC firmado, ligado al ID de la transacción actual.
  También revoca el acceso directo a `audit_logs` y canaliza las escrituras por
  una función `SECURITY DEFINER` que valida el evento, el actor humano activo o
  el actor SYSTEM allowlisted. El rol runtime no recibe la clave ni puede asumir
  el rol propietario de las funciones.
- En PostgreSQL 17.11 desechable, la migración completa se aplicó con el rol
  migrador restringido; la suite RLS verificó falsificación de GUC, aislamiento,
  append firmado, actores, reintentos, rollback, reutilización de conexiones y
  concurrencia. El verificador conectado directamente como runtime confirmó
  RLS forzado y ausencia de privilegios de tabla/columna sobre AuditLog y
  `_prisma_migrations`.
- PR #391 aún requiere revisión de los checks actualizados antes de cualquier
  merge. La migración y la clave no se han aplicado a producción. Antes de
  cualquier despliegue, un operador autorizado debe comprobar en modo de solo
  lectura la identidad y privilegios reales del runtime, verificar la clave
  provisionada y seguir el runbook de `deploy/README.md`.
- El control reduce el riesgo de exposición de credenciales SQL runtime; no
  protege frente a un compromiso completo del proceso API o de su secreto HMAC.

### RLS tenant-scoped para el maestro de terceros contables — PR #373 integrada

- La nueva cohorte activa y fuerza RLS en `terceros`, que almacena identidad,
  datos fiscales y contacto de clientes, proveedores y empleados contables.
- `TercerosService` y las rutas de facturación que leen o devuelven relaciones
  con terceros ejecutan consultas dentro de `TenantPrismaService`; los filtros
  `tenantId` se conservan. Los consumidores de Ledger, Payroll y reportes ya
  usan transacciones tenant-scoped.
- La migración y la suite PostgreSQL de accounting comprueban lectura por
  tenant, ausencia de contexto, escritura propia y rechazo/ocultamiento de DML
  cruzado. CI y Browser E2E de PR #373 y los checks post-merge pasaron.
- El inventario documentado pasa de 22 a 23 tablas con RLS. El GUC
  `app.current_tenant_id` sigue sin ser una identidad confiable frente a acceso
  SQL directo con credenciales; la política ofrece defensa adicional para el
  flujo de aplicación tenant-scoped y no cierra ese riesgo independiente.
- PR #373 (merge SHA `3354212f`) protege las consultas runtime y preserva los
  filtros tenant. No aplica cambios a bases desplegadas ni demuestra el estado
  de RLS en producción.

### RLS tenant-scoped para centros de costo — PR #375 integrada

- `centros_costo` es un catálogo tenant-owned que participa en la atribución
  analítica del Ledger y en snapshots de Nómina. No contiene plantillas
  globales.
- PR #375 activa y fuerza RLS; adapta el CRUD de `CentrosCostoService` y la
  resolución de Nómina por sede y mantiene las lecturas relacionadas de Payroll
  dentro de transacciones tenant-scoped.
- La suite PostgreSQL prueba lectura, escritura propia y aislamiento por tenant,
  conservando los filtros `tenantId` de aplicación. CI, Browser E2E y checks
  post-merge pasaron; Browser E2E no publicó artifacts.
- La tabla participa en snapshots y movimientos contables. La migración es
  aditiva: no reescribe datos ni acredita aplicación en una base desplegada.
- PR #375 se fusionó en `main` como
  `45b0fc62ee04df6dd977439b0caa30ec87acdc3a`.

### RLS tenant-scoped para mapeos de cuentas del sistema — PR #376 integrada

- `cuenta_sistema_map` contiene la configuración tenant-owned que determina
  cuentas para contabilizar nómina, facturación, recaudos y cierre. Hasta esta
  cohorte dependía de filtros explícitos `tenantId`, sin política RLS.
- Los consumidores de Payroll, Billing, recaudos y cierre ya usan clientes
  transaccionales tenant-scoped. El CRUD, el preflight contable de Nómina y la
  provisión/desprovisión contable consultaban Prisma directamente; la carga
  sintética financiera y sus pruebas también necesitaban alinearse con el
  contexto tenant.
- PR #376 activa y fuerza RLS, mueve esas rutas a
  `TenantPrismaService`, conserva los filtros de aplicación y amplía las pruebas
  PostgreSQL para lectura, escritura propia y aislamiento por tenant.
- CI y Browser E2E pasaron antes y después del merge. El Browser E2E no publicó
  artifacts. La migración solo afecta futuras aplicaciones de esquema; no se
  ejecutó contra ninguna base desplegada.
- PR #376 se fusionó en `main` como
  `5cb4ceea95f09e8ba453bdc84188b6371edfd477`.

### RLS tenant-scoped para el plan de cuentas PUC — GOAL-02

- `cuentas_contables` combina filas de plantilla PUC global (`tenantId IS NULL`)
  con cuentas clonadas y personalizadas por tenant. ADR-001 define la plantilla
  como lectura compartida y su clonación explícita por tenant; ADR-SEC-002
  identificaba esta tabla como catálogo aún pendiente de RLS.
- La política permite leer plantilla global y filas del tenant activo;
  permite DML únicamente para filas tenant-owned. El CRUD de cuentas se mueve a
  `TenantPrismaService` con comprobación del tenant del contexto, sin cambiar el
  alcance existente de la API ni hacer backfill.
- La prueba PostgreSQL usa un rol `NOSUPERUSER NOBYPASSRLS` y comprueba lectura
  global/propia, ocultamiento de filas ajenas, DML propio y rechazo de escrituras
  a la plantilla o a otro tenant. La migración es aditiva y no se aplica a bases
  desplegadas mediante este cambio.

### RLS tenant-scoped para períodos contables — GOAL-02

- `periodos_contables` solo contiene períodos de un tenant y mantiene la
  unicidad `(tenantId, anio, mes)`. El dominio no permite borrar períodos.
- La política permite leer, insertar y actualizar filas del tenant activo; no
  define política `DELETE`. El servicio CRUD y la generación anual usan
  `TenantPrismaService` y rechazan un tenant explícito distinto del contexto.
- Los consumidores de cierre, Ledger, facturación, recaudos y preflight de
  nómina ya realizan sus lecturas desde transacciones tenant-scoped. La prueba
  PostgreSQL comprueba el aislamiento y la imposibilidad de borrar períodos.
- La migración solo cambia el esquema al aplicarse; no incluye backfill ni fue
  ejecutada contra bases desplegadas.

### RLS tenant-scoped para facturación interna — GOAL-02

- **Alcance:** tablas `customers`, `product_services`, `invoices` e
  `invoice_items`. Las líneas de factura no almacenan `tenantId`; su política
  deriva el tenant de la factura propietaria. Las líneas son snapshots y no
  tienen políticas de actualización ni borrado. Las facturas se cancelan por
  transición de estado y tampoco tienen política de borrado físico.
- **Aplicación:** el CRUD de clientes, productos y facturas usa
  `TenantPrismaService`; las validaciones de cliente/producto y la creación de
  factura ocurren dentro de la misma transacción tenant-scoped. Los flujos de
  recibos y aplicación de pagos ya operaban dentro de ese contexto.
- **Validación:** la suite PostgreSQL usa un rol de prueba `NOBYPASSRLS` para
  comprobar visibilidad por tenant, ausencia de contexto, DML propio y
  aislamiento de líneas a través de su factura. Las pruebas de servicio
  comprueban que el CRUD no use Prisma fuera de la transacción tenant-scoped.
- **Estado operativo:** la migración es aditiva, no reescribe datos y no se
  aplica a bases desplegadas mediante esta tarea. La integración real depende
  de los checks PostgreSQL de CI.

### RLS tenant-scoped para ejecuciones y conceptos de nómina — GOAL-02

- `payroll_runs` almacena valores liquidados y declaraciones PILA de cada
  empleado. La migración exige que período y empleado relacionados pertenezcan
  al mismo tenant; solo permite insertar y recalcular en estados editables, y
  actualizar declaraciones PILA en `CALCULADA` o `EN_REVISION`.
- `payroll_concepts` no guarda `tenantId`; sus permisos se derivan de
  `payroll_runs`. Los conceptos son legibles por el tenant propietario, se
  crean durante cálculo y solo se eliminan durante recálculo editable. No se
  permite actualizarlos ni borrar datos de períodos aprobados.
- El inventario de llamadas confirmó que PayrollService y el exportador PILA
  acceden a runs dentro de `TenantPrismaService`; el resto de accesos de
  escritura de conceptos corresponde al recálculo de nómina. La prueba
  PostgreSQL valida el comportamiento con un rol sin `SUPERUSER` ni
  `BYPASSRLS`, aislamiento de tenant y límites por estado. El seed local de
  demostración crea la ejecución mientras el período está editable y lo
  aprueba antes de guardar el snapshot inmutable, sin cambiar su resultado
  visible. La migración es aditiva y no cambia datos ni comportamiento
  desplegado hasta ser aplicada.

### RLS tenant-scoped para novedades de nómina — GOAL-02

- `payroll_novelties` contiene novedades por empleado y período que alimentan
  el cálculo de nómina. El API actual solo las consulta y crea; no expone
  actualización ni borrado.
- La política permite leer e insertar dentro del tenant activo. La inserción
  exige además que el período y el empleado relacionados pertenezcan al mismo
  tenant; no define permisos RLS de UPDATE ni DELETE.
- `PayrollService` realiza lectura y creación desde `TenantPrismaService`,
  incluidas las consultas previas a generar/recalcular y los bloqueos de
  aprobación. Los filtros existentes `tenantId` se conservan.
- La prueba PostgreSQL verifica aislamiento de filas, inserción propia,
  rechazo de contexto/relaciones cruzadas y ausencia de mutaciones. La
  migración es aditiva y no se aplicó a bases desplegadas durante este cambio.

### RLS tenant-scoped para períodos de nómina — GOAL-02

- `payroll_periods` es el agregado tenant-owned que controla el ciclo de vida
  de una nómina y vincula runs, snapshots, novedades, eventos PILA,
  correcciones y contabilización.
- La migración activa y fuerza RLS. Permite SELECT, INSERT y UPDATE únicamente
  dentro del tenant contextual; no define DELETE porque el dominio no expone
  borrado y conserva el período como raíz histórica.
- Los accesos al período en `PayrollService`, incluidas transiciones,
  generación, corrección, preparación PILA y dashboard, pasan por
  `TenantPrismaService`. Las transacciones de correcciones que leen snapshots
  también conservan el contexto tenant; la aprobación mantiene aislamiento
  Serializable.
- La prueba PostgreSQL verifica aislamiento, escrituras propias, rechazo de
  tenant cruzado, ocultamiento sin contexto y ausencia de DELETE. No modifica
  datos desplegados ni acredita que la migración ya haya sido aplicada fuera
  de CI.

### RLS tenant-scoped para expediente digital — GOAL-02

- `expediente_doc_families` y `expediente_docs` contienen identidad del empleado,
  contratos y documentos PDF publicados, incluida la prima de servicios.
- La migración habilita y fuerza RLS: familias solo admiten lectura e inserción;
  documentos admiten lectura, inserción y actualización, sin política de DELETE.
  Las políticas validan empleado, familia y referencias opcionales a contrato,
  documento generado y línea de prima dentro del mismo tenant. Una FK compuesta
  `(reemplazaId, tenantId)` protege la cadena de revisiones ante referencias
  cruzadas.
- `ExpedienteDocsService`, los accesos al índice desde generación documental y
  las consultas de alertas que devuelven documentos utilizan
  `TenantPrismaService`; se conservan los filtros tenant de aplicación y la
  inmutabilidad de las revisiones.
- La prueba PostgreSQL con rol `NOSUPERUSER NOBYPASSRLS` verifica ausencia de
  contexto, ocultamiento de otro tenant, lectura de historial y descarga,
  carga manual tenant-scoped, referencias cruzadas rechazadas y que RLS bloquea
  el borrado aun con el privilegio SQL `DELETE` concedido. La cadena de
  migraciones y la integración se validaron en PostgreSQL 16 y 17 desechables.
- La migración es aditiva y no se ejecutó en bases desplegadas. El código y las
  pruebas de esta cohorte no demuestran el estado de RLS en staging ni
  producción.

### Auditoría de RLS laboral, documental y de nómina — GOAL-02 (2026-11-15)

El inventario inicial de 21 modelos tenant-scoped sin RLS fue contrastado con
Prisma, los consumidores del API y el catálogo PostgreSQL de una base
desechable. En el HEAD auditado, 12 de esos modelos tienen RLS forzado; los
nueve restantes se explican en la tabla y no deben recibir una política
genérica sin resolver sus rutas preautenticadas, su condición de legado o la
identidad de auditoría. Algunas políticas abarcan tablas dependientes, por lo
que el total de tablas protegidas no equivale al número de modelos del
inventario. Las migraciones son aditivas y todavía no se han aplicado en
staging ni producción.

| Modelo al corte inicial    | Evidencia de código y decisión                                                                                                                                                                                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `User`                     | Login y recuperación identifican el tenant antes de establecer el contexto de sesión; el lookup combina tenant y correo. RLS genérico no es compatible con este punto de entrada sin una ruta de autenticación específica.                                               |
| `PasswordResetToken`       | El inicio de recuperación es público y consume un token opaco antes de autenticarse; por eso no se añadió RLS genérico. Una FK compuesta `tenantId + userId` ahora impide asociarlo a un usuario de otra empresa y el cambio de contraseña repite ambos identificadores. |
| `UserInvitation`           | La aceptación parte de un token opaco sin sesión; consultas y cambios atan ID, tenant y hash. No añadir RLS genérico sin un bootstrap de identidad para el token.                                                                                                        |
| `Plantilla`                | Modelo legado DOCX; no se encontraron lecturas/escrituras mediante el delegate en los servicios activos. La generación vigente usa `DocumentTemplate`, ya protegido.                                                                                                     |
| `AlertGenerationRunTenant` | Resuelto en la cohorte de aislamiento de resultados del scheduler descrita abajo; RLS se instala con contexto explícito por tenant.                                                                                                                                      |
| `AuditLog`                 | `AuditService` escribe por Prisma directo sin instalar/verificar contexto tenant; recibe llamadas de flujos tenant, autenticación pública y scheduler. Centralizar el contexto antes de RLS.                                                                             |
| `Alerta`                   | Tabla legado sin consumidores activos identificados; el módulo vigente usa `alerts_new`, que ya tiene RLS.                                                                                                                                                               |
| `ClienteFE`                | Tabla legado sin consumidores activos identificados; facturación interna usa `customers`.                                                                                                                                                                                |
| `Producto`                 | Tabla legado sin consumidores activos identificados; facturación interna usa `product_services`.                                                                                                                                                                         |
| `Factura`                  | Tabla legado sin consumidores activos identificados; facturación interna usa `invoices`.                                                                                                                                                                                 |

Al corte inicial, la ausencia de RLS en estos diez modelos no demostraba por sí
sola una fuga: los modelos de autenticación usan rutas de identidad
precontexto; cuatro modelos de negocio son legado sin uso activo detectado; y
`AuditLog` necesita resolver su atribución de sistema y tenant. El caso del
coordinador de alertas se resolvió con la política específica documentada al
final de esta sección; no se aplicó una política genérica a todos los modelos.

En `AuditLog`, la búsqueda de código confirma que el único escritor productivo
es `AuditService`, que no instala ni verifica el GUC tenant; sus llamadores
incluyen operaciones autenticadas, login/recuperación/invitaciones públicas y
el scheduler multiempresa. `userId` es obligatorio y no tiene FK: el scheduler
registra el actor sintético `system:alerts-scheduler` y el worker de prima usa
`service-premium-worker`, ninguno de los cuales es una fila de `users`. Por eso
una FK compuesta genérica a usuario tampoco sería compatible. No se encontraron
lecturas productivas de esta tabla. El riesgo demostrado es de integridad y
atribución de auditoría, no una ruta de lectura cruzada. Antes de RLS se debe
definir cómo representar actores de sistema y validar el par tenant/actor en
un punto central; la política no debe convertir identificadores sintéticos en
usuarios ficticios.

La revisión del Ledger encontró además que `registrarComprobante`, la
anulación en período abierto y la creación de reverso invocaban `AuditService`
sin esperar el resultado y descartaban errores, pese a que ADR-001 I9 exige
auditar esas transiciones. Ahora las tres operaciones esperan el registro y le
pasan su cliente transaccional; un fallo de auditoría se propaga y la
transacción de `TenantPrismaService` no confirma el asiento o cambio de estado.
El mismo control se aplicó al cierre de período, reapertura y cierre anual:
el registro se espera dentro de la transacción de la transición. Las pruebas
unitarias verifican el cliente transaccional y la propagación de fallos para
estas seis rutas.

Una revisión posterior encontró cuatro rutas de nómina con el mismo problema:
crear período, generar nómina, reliquidar y crear novedad descartaban errores
de auditoría después de confirmar la operación. Las cuatro ahora esperan
`AuditService.log` dentro de la transacción tenant-scoped, usando su mismo
cliente Prisma. Si la auditoría falla, el error se propaga para que la
transacción revierta los cambios de nómina. Las pruebas unitarias verifican el
cliente transaccional y la propagación; se añade una prueba PostgreSQL que
provoca un fallo de auditoría al crear un período y comprueba que la fila no se
persista. Esa prueba representa el límite real de rollback para el patrón; la
suite no introduce un caso PostgreSQL separado para cada operación de cálculo.

El mismo límite transaccional se aplicó a crear una liquidación laboral y a
aprobarla, marcarla pagada o anularla. Las cuatro rutas entregan el mismo
cliente Prisma a `AuditService.log`; un error se propaga para revertir el cambio
de estado y la auditoría queda obligatoria para la operación. La suite unitaria
de liquidaciones verifica el cliente y la propagación. No se añadió una prueba
PostgreSQL específica para cada transición.

Otra cohorte hizo obligatoria y transaccional la auditoría de cuentas
contables, terceros, centros de costo, mapeos de cuentas, períodos contables y
provisión/desprovisión. Cada escritura entrega el mismo cliente Prisma a
`AuditService.log`; las pruebas unitarias verifican el cliente y la propagación
de errores. No se añadieron pruebas PostgreSQL específicas de rollback para
cada mutación.

La revisión de esos flujos cerró otra cohorte. La creación de contratos y el
cambio de su estado guardan auditoría con la escritura dentro de la misma
transacción tenant-scoped. La creación de lotes también es atómica con su
auditoría; las solicitudes para procesar y reintentar guardan el evento antes
de iniciar el motor, de modo que un fallo de auditoría no despacha el trabajo.
Las pruebas unitarias verifican que se usa el cliente transaccional y que se
propagan fallos; las de lotes comprueban además que el motor no se inicia si no
se registra la solicitud. El CRUD de sedes y empleados tiene el mismo patrón.
Siguen pendientes la importación de empleados y documentos generados. Cada
call site restante debe revisarse por método: registros de fallo, acceso y
telemetría no son por sí mismos una mutación exitosa sin auditoría.

La migración `20261116080000_password_reset_tenant_integrity` valida los datos
existentes y aborta si encuentra un token asociado a otro tenant; luego reemplaza
la FK por una relación compuesta con `users(tenantId, id)`. La suite PostgreSQL
17.11 desechable confirma que el vínculo del mismo tenant se acepta y el
cruzado se rechaza. El modelo sigue sin RLS genérico porque recuperación y
consumo son entradas preautenticadas.

El login consulta por `tenantId + email`, y el método de búsqueda interna por
ID en `UsersService` también exige ahora `tenantId`. La auditoría no encontró
llamadas actuales a ese método, pero se cerró para evitar añadir en el futuro
una búsqueda global a partir de un ID aislado.

La protección de `parametros_legales_nomina` permite SELECT de filas
globales y del override propio y no autoriza DML al runtime; el seed actual
requiere una identidad privilegiada y el runbook de staging quedó corregido
para no ejecutarlo con `staging_runtime`. Sigue pendiente definir una ruta de
seed con privilegio mínimo.

La auditoría encontró que el comentario Prisma de `LoteContrato` describía un
worker BullMQ y descarga ZIP, mientras el código actual procesa el lote de
forma síncrona desde la petición HTTP y no registra consumidores BullMQ activos.
El comentario del modelo quedó alineado con el flujo observado. El motor y
`LotesService` ahora ejecutan sus accesos directos mediante
`TenantPrismaService`; las políticas de lote y plan también verifican que sus
referencias existan dentro del mismo tenant. Cualquier futuro consumidor en
segundo plano deberá instalar un contexto tenant autenticado antes de usar
estas rutas.

La cadena completa de 118 migraciones se aplicó en PostgreSQL 17.11 desechable.
En esta cohorte pasaron las 18 suites PostgreSQL RLS afectadas (83 pruebas) y
cuatro suites unitarias de lotes y resolución documental (75 pruebas). También
pasaron ESLint de todos los TypeScript modificados, typecheck y build de API.
El resultado anterior de 170 suites/2.114 pruebas corresponde al corte previo
y no se volvió a ejecutar en esta cohorte. No se ejecutaron migraciones en bases
desplegadas. La publicación del PR queda retenida hasta poder verificar el
riesgo de Preview y el límite de presupuesto de Vercel.

La auditoría de generación documental localizó cuatro rutas de renderizado:
documentos laborales individuales y por lote, expediente de documentos y
liquidación de prima. Todas delegan el PDF a `PdfRenderService`. Los valores
dinámicos de plantillas se escapan con `escapeHtml`/`replaceHtmlTemplateVariables`;
prima también escapa los datos textuales. El cuerpo de la plantilla se conserva
como HTML porque el producto admite formato enriquecido, pero el renderer
deshabilita JavaScript y bloquea solicitudes que no sean `data:`, `blob:` o
`about:`. No se reprodujo ejecución de script ni lectura cruzada de PDFs.

La entrega de documentos generados y del expediente pasa por controladores con
JWT, tenant activo y roles; las búsquedas incluyen tenant y las respuestas PDF
usan `Cache-Control: private, no-store`. La asociación de cada registro con su
`storageKey` se mantiene por los servicios que construyen claves con el tenant;
no existe una restricción de base que valide la identidad del objeto frente al
tenant del registro. No se reprodujo una clave cruzada desde una ruta HTTP, y
los DTOs no permiten que el cliente envíe `storageKey`; el riesgo observado era
de metadata inconsistente. Como defensa en profundidad, las descargas ahora
aceptan solo la clave canónica generada para el tenant/documento, o la ruta
tenant/empleado o tenant/línea de prima correspondiente; la publicación valida
las mismas identidades antes de guardar referencias. La firma privada también
debe tener la ruta y el nombre generados para el tenant antes de leer Storage.
La clave histórica canónica `pdfs/{tenantId}-{documentId}.pdf` sigue siendo
válida. Estas comprobaciones no sustituyen una futura restricción relacional de
base ni demuestran el estado de datos desplegados. También se confirmó que las
URLs HTTP del logo de empresa son bloqueadas por el renderer junto con las
demás solicitudes remotas; por tanto, pueden no aparecer en el PDF. No se abrió
el acceso de red para resolverlo, pues requeriría un mecanismo seguro de carga
local del activo. Validación posterior de la defensa de claves: 7 suites
unitarias/HTTP (87 pruebas), typecheck y build de API aprobados; las fuentes
modificadas y las specs nuevas pasan ESLint. Dos specs extensas conservan los
mismos hallazgos ESLint que su versión base. En una base temporal PostgreSQL
17.11 se aplicaron las 119 migraciones y la suite real de RLS de expediente
pasó 5/5; el contenedor usó una red dedicada y volumen temporal en RAM, y se
retiró al finalizar. Ninguna base desplegada fue modificada.

### Aislamiento de resultados del scheduler de alertas — GOAL-02 (2026-11-15)

La auditoría detectó que la respuesta de `GET /alerts/generation-runs/latest`
devolvía el estado y los contadores del coordinador global junto con el
resultado del tenant. Aunque las alertas y el resultado hijo ya tenían filtro
por tenant, los agregados del padre revelaban actividad de otras empresas. El
endpoint también exponía el mismo identificador de ejecución global a todos los
tenants participantes.

- `alert_generation_runs` sigue siendo el registro global que coordina y
  agrega la ejecución. `alert_generation_run_tenants` ahora tiene RLS `ENABLE`
  y `FORCE`, con `SELECT`, `INSERT` y `UPDATE` tenant-scoped y sin política de
  borrado físico. La migración aborta si encuentra un resultado sin tenant o
  ejecución padre.
- El scheduler instala el contexto tenant en cada lectura y escritura del
  resultado, incluida la recuperación de ejecuciones vencidas. El endpoint
  devuelve el identificador del resultado hijo para que un tenant no pueda
  correlacionar la misma ejecución con los demás. Los reintentos aceptan ese
  identificador o el ID de padre heredado por pestañas ya abiertas; ambos se
  buscan bajo el tenant autenticado, y solo el backend resuelve el padre.
- La retención conserva la eliminación global del padre y el borrado en
  cascada de sus filas hijas; la prueba PostgreSQL verifica el comportamiento
  con un rol `NOSUPERUSER NOBYPASSRLS` sin política `DELETE` sobre la tabla
  hija.
- Validación local: 119 migraciones aplicadas en PostgreSQL 17.11 temporal;
  18 suites RLS PostgreSQL y 87 pruebas, además de las pruebas unitarias del
  scheduler, typecheck y lint de API/Web. La migración no se aplicó en staging
  ni producción.
- El inventario de los 21 modelos sin RLS queda en 12 protegidos por políticas
  forzadas y nueve pendientes. `AuditLog` conserva su evaluación aparte: no se
  añadió RLS genérico porque el escritor también atiende flujos públicos y de
  sistema sin un contexto tenant centralizado.

### Integridad de claves privadas de exportaciones PILA — GOAL-02 (2026-11-15)

La descarga ya buscaba el registro `PilaExport` con tenant, período e ID, y
verificaba el SHA-256 del objeto. La revisión detectó que el metadato
`storageKey` se usaba para leer Storage sin comprobar que su ruta coincidiera
con el tenant, la exportación y el tipo solicitados. Ahora la descarga exige la
ruta canónica `tenants/{tenantId}/pila-exports/{exportId}/{type-1|type-2}.txt`
antes de leer el objeto. Las regresiones para ambos tipos confirman que una
ruta de otro tenant produce conflicto sin invocar Storage ni registrar la
descarga. La validación de hash se conserva como control adicional de
integridad; no se modificó el esquema ni se ejecutaron migraciones.

### Trazabilidad transaccional de operaciones sensibles — GOAL-02 (2026-11-15)

Se cerró una cohorte adicional de eventos `AuditLog` que podían fallar en
silencio o quedar fuera de la transacción de negocio. La importación masiva de
empleados, la generación de PDF, el CRUD de perfiles contractuales y
configuraciones documentales, los vínculos laborales y los cambios de
restablecimiento de contraseña ahora esperan su evento de auditoría con el
mismo cliente transaccional que persiste la operación. Si falla el evento,
Prisma revierte el cambio. El evento de importación conserva sus contadores y
dejó de almacenar la lista de cédulas.

La descarga del expediente espera un evento tenant-scoped de acceso después de
leer el objeto; si no puede registrarlo, la API no devuelve el contenido. El
evento `LOGIN` ahora comparte transacción con `lastLoginAt` y la creación del
refresh token. El registro público de empresa también escribe
`TENANT_REGISTERED` dentro de la transacción que crea el tenant y su primer
usuario administrador. Un fallo de auditoría revierte esos cambios junto con
la operación y no devuelve tokens. Los registros de fallo de operaciones que
vuelven a lanzar la excepción original y los eventos de correo fallido
permanecen como telemetría de error; no representan escrituras exitosas sin
auditoría.

Validación local de esta rama: 120 migraciones aplicadas en PostgreSQL 17.11
desechable; 24 suites PostgreSQL y 104 pruebas pasaron. Las nueve suites
unitarias y de contrato enfocadas en importación, documentos, perfiles,
vínculos, restablecimiento y acceso documental pasaron con 117 pruebas.
Typecheck y build de API, ESLint de los archivos modificados, Prettier y
`git diff --check` también pasaron. No se modificaron migraciones ni se accedió
a bases desplegadas. El inventario RLS de los 21 modelos sigue en 12 con RLS
forzada y nueve excepciones documentadas; esta cohorte no añade políticas
genéricas.

### Anulación concurrente en período abierto — GOAL-02 (2026-11-17)

La revisión financiera identificó una carrera acotada en `LedgerService.anular`:
dos solicitudes podían leer el mismo comprobante `CONTABILIZADO` antes de
esperar el bloqueo advisory del período. Aunque ese bloqueo serializaba las
transacciones, la segunda conservaba el estado anterior y volvía a actualizar
el comprobante a `ANULADO`, generando un segundo evento de auditoría. No se
duplicaban movimientos contables, pero sí se duplicaba la transición auditada.
La operación ahora vuelve a leer el comprobante después de obtener el bloqueo
y devuelve el estado `ANULADO` ya confirmado sin repetir la actualización ni su
auditoría. La prueba unitaria reproduce el orden de lecturas y bloqueo: fallaba
con dos actualizaciones y dos auditorías, y pasa con una de cada una. Una suite
nueva también fuerza dos solicitudes reales a esperar el advisory lock en
PostgreSQL 17.11 (aislamiento `read committed`) tras aplicar las 122 migraciones
de `main`. En período abierto comprueba una sola transición, una auditoría, dos
movimientos originales y saldo cero. Una falla provocada después de insertar la
auditoría revierte el estado y la fila auditada; el reintento y su repetición
quedan idempotentes y el saldo termina en cero. En período cerrado la
concurrencia crea un solo reverso y mantiene el saldo en cero. La suite de
Ledger pasó 8 pruebas contra la base desechable; no se modifica el esquema ni
se accedió a bases desplegadas. Se observaron ambos contendientes esperando el mismo lock;
esta prueba no constituye un ensayo de carga ni un detector general de
deadlocks.

La inspección de consumidores muestra que las operaciones de corrección de
nómina toman primero sus advisory locks por IDs ordenados y luego el lock del
período mediante Ledger; la anulación toma los mismos tipos de lock en ese
orden. El cierre contable adquiere los locks de períodos en orden cronológico.
No se encontró un camino que adquiera primero el período y después la
dependencia de corrección, ni se reprodujo un ciclo de espera. PostgreSQL usa
`READ COMMITTED` para estas transacciones. Los locks advisory emplean hashes de
tenant e ID: una colisión puede serializar trabajo no relacionado, pero no
duplica ni pierde movimientos. La prueba cubre dos contendientes sobre un
comprobante; estrés sostenido y detección de deadlocks multientidad quedan como
validación futura, no como evidencia aprobada. Revalidación sobre esta base de
`main`: las suites PostgreSQL de cierre, Ledger y causación de nómina pasan 18
pruebas; al añadir regresiones unitarias de esos servicios y la suite PostgreSQL
de RLS de AuditLog, pasan 7 suites y 180 pruebas. La suite completa de API pasa
176 suites y 2.227 pruebas. Typecheck, ESLint de los archivos modificados y
build de API también pasan en la rama integrada.

La lectura del proyecto Vercel `saa-s-web` confirma plan Hobby, repositorio
`Glemynart/SaaS`, rama de producción `main`, Root Directory `apps/web` y
creación Git de deployments habilitada. El proyecto reporta
`enableAffectedProjectsDeployments=true`, pero la API de Vercel no muestra un
`ignoreCommand` configurado; el script `apps/web/scripts/vercel-ignore-build.sh`
no puede considerarse activo. Esta rama sí cambia archivos de `apps/web`, por
lo que el filtrado automático del monorepo no basta para evitar un Preview.
La consulta de Usage no entregó datos de facturación para el período actual y
las métricas actuales de Functions Storage y Deployment Storage no estuvieron
disponibles por CLI/API. La producción más reciente consultada permanece
`READY` en `main@f38a1fb` con el alias `staging.dusema.com`; no hubo deployments
en las 24 horas previas a la consulta. Presupuesto y almacenamiento siguen sin
verificarse: no se publica esta rama ni se abre PR hasta obtener esos datos,
sin deshabilitar checks ni alterar despliegues existentes.

### Auditoría atómica de autenticación — GOAL-02 (2026-11-15)

La revisión de atribución encontró dos brechas en los flujos públicos de
autenticación. El login registraba su evento después de persistir
`lastLoginAt` y el refresh token; el registro inicial de una empresa no tenía
evento de auditoría. Ahora `LOGIN` comparte el cliente transaccional con la
marca de último acceso y el refresh token, y `TENANT_REGISTERED` comparte la
transacción que crea el tenant y al primer usuario administrador. Si falla el
registro de auditoría, la transacción aborta y no se devuelve una sesión.

El endpoint conserva la misma respuesta. El `AuditLog` sigue sin una relación
de clave foránea hacia `User` ni RLS genérico; esa restricción histórica se
mantiene pendiente de una decisión global de atribución para actores públicos
y de sistema. Validación local: 10 suites focalizadas y 127 pruebas aprobadas,
typecheck, ESLint de los archivos de autenticación y build de API aprobados.

### Atribución explícita y RLS de AuditLog — GOAL-02 (2026-11-16)

ADR-025, aceptada bajo delegación de Producto, resuelve la diferencia entre
usuarios humanos, solicitudes públicas y workers. La columna física histórica
`userId` se conserva, mientras Prisma la expone como `actorId` junto con
`actorKind` (`HUMAN` / `SYSTEM`). Las solicitudes públicas de restablecimiento
se registran con el actor de sistema `system:password-reset` y guardan el usuario
objetivo por separado; el scheduler y el worker de prima usan identidades
permitidas explícitamente. Los reintentos manuales siguen atribuidos al admin.

`AuditService` verifica tenant y actor contra el contexto autenticado; las
escrituras humanas sin contexto comprueban que el actor exista en ese tenant.
Las transacciones validan el GUC existente o instalan el tenant solo para esa
transacción. La nueva migración habilita y fuerza RLS en `audit_logs`, con
lectura e inserción por tenant y sin políticas de actualización o eliminación.
El permiso `TRUNCATE` no se concede al rol runtime en el bootstrap administrado;
los roles de aplicación deben permanecer sin ownership, `SUPERUSER` ni
`BYPASSRLS`.

La validación inicial en `codex/goal02-auditlog-actor-attribution` pasó 121
migraciones y las pruebas entonces existentes contra PostgreSQL 16.15
desechable. Después, el PR #391 integró en `main` el contexto firmado y el
append controlado de AuditLog (merge `5046266a50f59ac9e0e0263c42a0b8af07509038`).
La sección siguiente registra la verificación adicional en PostgreSQL 17.11.
El cambio no se ha aplicado ni validado en producción. Antes de desplegarlo debe
confirmarse el rol real de conexión y su ausencia de `BYPASSRLS`, ownership y
privilegios de modificación de AuditLog.

#### Corrección del contexto mutable — GOAL-02 (2026-11-17)

La revisión de amenaza demostró que un rol SQL capaz de ejecutar `set_config`
podía cambiar libremente `app.current_tenant_id`; un GUC sin autenticación no
es una frontera de seguridad. La migración
`20261117000000_signed_tenant_context_and_audit_append` reemplaza la confianza
en ese valor por un contexto HMAC firmado por la API y ligado al ID de la
transacción PostgreSQL. Las funciones de RLS verifican firma, tenant, actor,
tipo de actor y transacción; cualquier divergencia devuelve contexto nulo y
falla cerrada. La clave se almacena en un esquema privado que el runtime no
puede leer, y el rol runtime no recibe `INSERT`, `UPDATE`, `DELETE` ni
`TRUNCATE` directo en `audit_logs`; la escritura pasa por una función
`SECURITY DEFINER` que valida la firma del evento y la identidad del actor.

La verificación local sobre PostgreSQL 17.11 desechable pasó 29 pruebas entre
AuditLog RLS, tablas tenant-scoped y reutilización del contexto de transacción.
La reproducción de un GUC tenant sin firma no obtiene contexto y las escrituras
directas en AuditLog son rechazadas. Esta evidencia confirma el comportamiento
de la migración en un rol no propietario sin `SUPERUSER`/`BYPASSRLS`; no prueba
la identidad ni los privilegios efectivos de la conexión de producción. El
procedimiento de solo lectura previo a cualquier despliegue sigue pendiente.

### Reconciliación diagnóstica de exportaciones PILA — GOAL-02 (2026-11-17)

Se añade `POST /payroll/pila-exports/reconciliation`, limitado a usuarios
`ADMIN`, JWT válido y tenant activo. El tenant proviene del usuario autenticado.
El diagnóstico compara registros de exportación con sus dos objetos canónicos,
verifica existencia, tamaño y SHA-256, y señala referencias cruzadas y objetos
huérfanos. El reporte y su evento de auditoría usan una huella determinista e
idempotente. El endpoint no repara ni elimina archivos, ni modifica
exportaciones históricas.

Para listar en R2, el servidor firma credenciales temporales de 15 minutos con
la única acción `ListObjectsV2`, limitadas a
`tenants/{tenantId}/pila-exports/`. Para leer cada objeto observado, el
reconciliador utiliza un cliente temporal separado con la única acción
`GetObject` y el mismo prefijo tenant; no recurre al cliente general del
proveedor. Ambos clientes temporales se destruyen al terminar. La fachada de
almacenamiento rechaza keys fuera del prefijo y falla cerrada si el proveedor
no implementa lectura acotada. No se agrega una política o credencial R2.

Cloudflare exige que una credencial temporal no exceda los permisos de su clave
padre; por tanto, la clave ya configurada debe permitir el listado y la lectura
de objetos en el bucket correspondiente. Esos permisos efectivos no se
verificaron contra R2 y no se cambió Cloudflare. El adaptador además rechaza
prefijos fuera de los namespaces permitidos y falla si la paginación está
truncada sin un cursor válido. La documentación oficial describe las acciones
`ListObjectsV2` y `GetObject`, y el alcance por `prefixPaths`:
[credenciales temporales de R2](https://developers.cloudflare.com/r2/api/s3/temporary-credentials/).

La recuperación de una escritura de `PilaExport` con resultado de commit
ambiguo ya no borra los objetos si una lectura inmediata todavía no ve la
fila. Cuando no se puede demostrar que la persistencia falló, conserva los dos
objetos para evitar que un commit tardío deje referencias rotas. Las pruebas
unitarias y PostgreSQL usan storage y base desechables; no se accedió a Cloudflare
ni se verificó una cuenta R2 real.

### Cobertura salarial mediante desembolsos verificados — GOAL-02 (2026-11-17)

La regla aprobada para N2D.4 es que solo cuenta como salario cubierto el importe
respaldado por soporte privado revisado y verificado por un ADMIN autorizado.
Aprobación o causación de nómina, declaración manual `PAID` y soporte pendiente
no prueban el desembolso. La verificación administrativa tampoco confirma que
un banco haya ejecutado la transferencia.

Los pagos parciales y múltiples se registran por separado y se acumulan. Sin una
regla laboral aprobada para distribuir importes en días, la liquidación falla
cerrada cuando queda cobertura parcial; el dinero no se convierte en días. Los
reversos son eventos append-only vinculados al desembolso original. No se
reutilizan recibos de clientes.

ADR-026 define una entidad tenant-scoped para exactamente una obligación de
nómina o liquidación, con claves idempotentes, soporte privado, revisión
explícita y AuditLog atómico. Las políticas RLS usan
`audit_private.current_tenant_id()` y una prueba PostgreSQL real rechaza acceso
cuando solo se falsifica el GUC mutable. El runtime no tiene privilegios
destructivos sobre el historial.

#### API integrado primero — PR #395

El incremento de API y migración se integró en `main` mediante PR #395, merge
`2be8c6bd58751ae10d156f94d491f489565636cd`. La implementación cubre
declaraciones, soporte privado, verificación, cancelación, reversos append-only
y reconciliación diagnóstica; esta última no repara ni elimina objetos. La
migración se validó localmente en PostgreSQL 17.11 desechable y CI pasó 184
suites/2.291 pruebas, typecheck, validación Prisma y build. CI y Browser E2E
posteriores al merge también pasaron; Browser no generó artifacts. La migración
no se ha aplicado a producción.

El merge activó automáticamente un deployment Production de Vercel para el SHA
`2be8c6bd`. No cambió archivos web, el deployment terminó success y no se
realizó un despliegue manual. No se verificaron facturación ni consumo.

#### Interfaz y BFF — PR #394

La interfaz para declarar desembolsos, adjuntar soporte, verificar, cancelar y
consultar obligaciones sigue en PR #394. La rama incluye página, BFF, workspace,
pruebas de servicio y smoke E2E. Antes de actualizarla, sus checks habían
aprobado 184 suites/2.291 pruebas y Browser E2E; `no-browser-evidence` omitió la
carga de artifacts. El Preview de Vercel quedó READY. La rama ya se sincronizó
localmente con el nuevo `main`; tras publicar la actualización, deben repetirse
los checks. Por la política precomercial vigente, el merge del código de la interfaz puede
avanzar tras revisión y checks; esto no certifica el flujo ni sustituye el release
compatible del API/esquema. Hasta liberar esa API en el entorno de prueba, las
operaciones de la UI pueden fallar temporalmente. Cualquier operación remota
sobre API/esquema conserva los prerrequisitos de identidad del destino,
backup/restauración, migración desechable, digest ARM64, rollback, costo y
autorización mínima.

#### R2 y operación de producción

El endpoint de reconciliación solo diagnostica y audita; no repara ni borra
objetos. El código genera credenciales temporales R2 de 15 minutos separadas:
`ListObjectsV2` para enumerar el prefijo tenant de PILA o desembolsos, y
`GetObject` para leer una key dentro de ese mismo prefijo. La lectura acotada no
usa las credenciales generales del cliente de almacenamiento. La documentación
oficial de Cloudflare confirma los campos `actions`, `paths.prefixPaths`, el
formato de token y ambas acciones; no se usaron credenciales reales ni se
verificó el alcance de la clave padre contra una cuenta R2.
El soporte de lectura tenant-scoped se integró por PR #397 (merge SHA
`686a4f60`). Los checks de CI y Browser E2E post-merge terminaron en verde;
Browser omitió la carga y no dejó artifacts. Vercel registró un deployment
Production exitoso de la aplicación web; no representa un release del API del
VPS. No se publicó una imagen API ni se ejecutó una migración productiva. El
consumo y la facturación de Vercel no están verificados.

Pendiente antes de liberar en producción: que el preflight de identidad y
privilegios del rol runtime pase en el entorno objetivo; ejecutar la migración
solo mediante un procedimiento aprobado; desplegar la API compatible y comprobar
health checks, endpoints, RLS y soporte privado; y después integrar el UI. La
contabilización de pagos
permanece fuera del incremento: ADR-027 documenta cuentas reales y ejemplos,
pero requiere decisión de Contabilidad/Producto/Nómina sobre cuenta de salida,
tipo de comprobante, fecha/período cerrado, conceptos de liquidación y
semántica/evidencia de reversos.

### H2 — Propuestas tributarias de producto y hash de contenido — 2026-12-05

- Candidato incremental aislado desde `origin/main@1e8c153a`: administración
  tenant-scoped de declaraciones tributarias propuestas para productos, con
  actor ADMIN, componentes y fuentes declaradas, vigencias, versionado e
  idempotencia. Cada propuesta permanece `PENDING_REVIEW` y es inmutable; no se
  consume en Billing, no modifica IVA comercial ni Ledger y no habilita
  numeración o emisión.
- Se conserva el hash SHA-256 canónico del contenido propuesto. Los históricos
  sin hash permanecen `NULL` y no se reclasifican como verificados. La
  migración añade RLS forzado, referencias compuestas tenant-scoped y
  privilegios runtime de lectura/inserción; la interfaz presenta el panel solo
  con identidad de sesión verificada y rol ADMIN.
- La validación PostgreSQL encontró que un login runtime podía insertar un
  componente en una declaración ya confirmada: las filas existentes eran
  inmutables, pero el agregado podía cambiar sin actualizar su hash. La
  migración `20261205110000_product_tax_declaration_component_write_scope`
  restringe la inserción de componentes a la misma transacción que creó la
  declaración; la prueba real conserva la creación inicial de múltiples
  componentes y rechaza la inserción tardía.
- La primera aplicación de la entrega sobre `main` encontró diferencias en
  `schema.prisma` y en la página del catálogo porque los commits H2 habían
  acumulado cambios funcionales previos. La rama candidata conserva el esquema
  y la página de `main`, incorporando únicamente los modelos de propuestas y
  el panel; se excluyó la antigua prueba de página, que cubría cambios previos
  ausentes de `main`.
- Validación local final en el candidato sobre `main@1e8c153a`: PostgreSQL
  17.11 aplicó 126 migraciones (123 de baseline y tres del candidato) tanto en
  instalación limpia como en actualización. Bootstrap autenticó por SCRAM;
  migrator aplicó migraciones y el verificador se conectó con login runtime
  real. La suite PostgreSQL del candidato pasó 11/11 pruebas. El Browser E2E
  pasó contra API y PostgreSQL descartables con dos tenants sintéticos; cubrió
  ADMIN, rechazo de OPERADOR, versiones, hash, tarifa cero, `PENDING_REVIEW`,
  validaciones, recarga, aislamiento y ausencia de efectos financieros. El
  test no llamó al endpoint de emisión MATIAS.
- También pasaron 28 pruebas unitarias focalizadas, typecheck de API, ESLint y
  Prettier del spec afectado. El runner integrado construyó API/Web para el
  E2E. Las bases usaron `tmpfs`, una red interna comprobada sin colisión, sin
  puertos de contenedor publicados y sin volúmenes persistentes; el runner
  limpió los recursos que creó.
- Verificación de Vercel del 2026-12-05: plan Hobby; uso de los últimos 30
  días, hasta las 05:00 del 2026-12-05: Functions Storage 3.33/10 GB para el
  equipo (3.31 GB de `saa-s-web`) y Deployment Storage 1.80/10 GB (1.73 GB de
  `saa-s-web`). `currentSpend` informó USD 0 y el presupuesto no está
  configurado; el CLI no devolvió cifras de facturación, por lo que se conserva
  ese dato como no verificable desde CLI. Hobby pausa el uso que excede el
  incluido; abrir/actualizar un PR genera Preview y fusionar a `main` genera
  Production. El propietario reportó el 2026-12-06 Functions Storage 1.84 GB/10 GB y
  Deployment Storage 959.96 MB/10 GB; el costo monetario del período sigue sin
  verificarse. La política precomercial vigente conserva la integración GitHub /
  Vercel y sus despliegues automáticos. Para cambios operativos de API/esquema
  siguen siendo requisito verificar el destino, backup/restauración, migraciones
  en PostgreSQL desechable, digest ARM64, rollback y costo. MATIAS, aprobación
  fiscal y transmisión permanecen fuera de este incremento.

### Recuperación de CI y staging Docker aislado — actualización 2026-12-06

**GOAL ACTIVO:** GOAL-02. **ARQUITECTURA DISPONIBLE:** el laboratorio local
`deploy/local-staging/compose.yaml` integra Web, API, PostgreSQL 17.11 y Mail
Sink con redes `internal: true`, volúmenes v3 separados, puertos host solo en
loopback, storage local, SMTP sintético y sin MATIAS/DIAN. No incluye Redis:
el código actual no usa un cliente Redis en runtime. El API y el navegador
consumen la identidad `staging_runtime`; el verificador real volvió a pasar
después de recuperar los contenedores. No se repitieron migraciones.

La validación local aplicada al esquema desechable registra 123 migraciones y
la suite PostgreSQL de AuditLog/RLS aprobada; no se volvieron a aplicar
migraciones en esta recuperación. La suite Browser E2E completa pasó en una
sola invocación: 35/35, ejecutada desde el runner dentro de las redes internas,
sin publicación de evidencia. La comprobación autenticada de PostgreSQL
confirmó nuevamente el rol `staging_runtime` sin DDL ni acceso a
`_prisma_migrations`. También pasaron el predicado equivalente al chequeo CI de
Compose (nombres, CIDR, aislamiento y configuración loopback), su prueba fail-closed
sin subnet, la configuración guardada y la sintaxis PowerShell 5.1. En la
continuación anterior pasaron 75 pruebas en 7 suites, typecheck, ESLint, build
de API, Prettier y sintaxis Node. La CI de la rama todavía no se ha ejecutado en
GitHub.

Una invocación de Compose sin fijar los tres CIDR del proyecto v3 intentó
reconciliar sus defaults con recursos históricos y detuvo el stack antes de
ejecutar pruebas. Se restauraron únicamente las redes v3 originales
`10.253.246.0/24`–`10.253.248.0/24` y se reconectaron sus contenedores exactos;
no se borraron volúmenes ni se modificaron los laboratorios v1/v2. La inspección
confirmó etiquetas de proyecto/servicio, propiedad Compose de los ocho
volúmenes y redes v3 internas con los CIDR esperados. Compose ahora exige el
prefijo y los tres CIDR, sin defaults; CI comprueba nombres, CIDR y fallo
cerrado. El nuevo lanzador valida identidad/topología y ofrece operaciones
acotadas sin comando de destrucción; también valida por metadatos la ruta
esperada, los siete archivos regulares y la ACL protegida de secretos
sintéticos, sin abrir ni imprimir sus valores.

La inspección actual de Docker Desktop 29.9.3 (`desktop-linux`, `x86_64`)
muestra bindings loopback configurados en `HostConfig.PortBindings`, pero los
bindings efectivos de `NetworkSettings.Ports` permanecen vacíos incluso tras
recrear únicamente Mail Sink, API y Web desde el Compose validado. Los puertos
host 4000, 3310 y 8025 no aceptan conexiones; el `verify` operativo falla
correctamente. No se debilitó `internal: true` ni se conectó el laboratorio a
otra red. La suite E2E pudo correr por rutas Docker internas y pasó 35/35. Se
preservaron los contenedores E2E anteriores señalados como huérfanos; no se
usó `--remove-orphans` ni se borraron recursos. La interfaz local desde el host
sigue bloqueada por el port forwarding efectivo; no se da por resuelta la
causa del Engine/Desktop.

El propietario reporta desde el dashboard de Vercel, 2026-12-06: Functions
Storage 1.84 GB / 10 GB, Deployment Storage 959.96 MB / 10 GB, deployment
actual Ready en `1e8c153`, dominios sin cambios e integración GitHub conectada.
Es evidencia reportada por el propietario; no se volvió a leer Billing →
Usage. El costo del período y el margen monetario frente a USD 5 siguen sin
verificación y no se infieren del almacenamiento.

**POLÍTICA ACTUALIZADA:** por decisión del propietario se mantienen conectados
GitHub/Vercel y los despliegues automáticos actuales durante la etapa
precomercial; Dusema no tiene clientes activos en producción. Se retiró la
configuración local que deshabilitaba los despliegues Git. Los merges pueden
activar el deployment automático de Vercel y los PR pueden generar Previews;
no se debe publicar sin que el PR y sus costos previsibles se revisen, pero la
desconexión de Git ya no es un prerrequisito.

La instantánea local mostró aproximadamente 237 MiB de RAM en los cuatro
servicios sanos, volúmenes de PostgreSQL y uploads por aproximadamente 100 MB,
imágenes existentes de API 2.16 GB, Web 442 MB y Playwright 6.04 GB, con 4.27
GB libres en el disco local. No se reconstruyeron imágenes. El host local es
x86_64; ARM64 nativo, digests ARM64 y publicación GHCR continúan sin validar.
El costo/espacio actual del VPS no se comprobó en esta fase y no se aprovisionó
staging remoto.

La rama local `codex/goal02-release-control`, basada en `1e8c153a`, contiene la
separación de salida Docker standalone, validación de URL pública para esa
imagen, API file-backed, staging local aislado y guard de identidad Compose.
Los PR #394 y #399 deben revisarse y retargetearse a `main` vigente antes de
actualizar sus ramas; checks viejos no cuentan como validación de nuevos HEAD.

### Recuperación de staging y continuidad tras PR #406 — 2026-12-06

PR #406 quedó fusionado en `main` mediante `52c53bd7155b4bd382d2583c6241cd5d9f5dd9d8`.
En la rama local de continuación, el laboratorio v3 se verificó con PostgreSQL
17.11 y 126 migraciones; la conexión real del runtime conservó privilegios
mínimos y rechazó DDL y acceso a `_prisma_migrations`. La suite Browser E2E
completa pasó 37/37 en una sola ejecución dentro de la red aislada, sin carga
de evidencias. Después, el escenario focalizado de desembolsos pasó 1/1 y
confirmó que repetir la reconciliación conserva la misma huella y un único
evento firmado idempotente. Esto valida el runtime local desechable, no un
release operativo ni la certificación de producción.

El host Windows todavía no puede alcanzar Web/API/Mail Sink: Docker conserva
las declaraciones loopback, pero no publica mappings efectivos. La recreación
guardada de solo esos tres contenedores y una sonda temporal en la red interna
no cambiaron ese resultado; la sonda se retiró y no se alteró la topología ni
los volúmenes. La interfaz desde el host queda bloqueada hasta revisar una
entrada dedicada que mantenga PostgreSQL fuera de esa frontera. La
documentación oficial de Compose explica que `internal: true` crea redes sin
conexión a interfaces del host. Una sonda efímera separada sobre la red bridge
predeterminada publicó un servicio en loopback y respondió HTTP 200; esto
confirma que el reenvío general de Docker Desktop funciona, pero no valida el
ingreso al laboratorio `internal`. No se cambió la topología ni se concluye que
Docker Desktop tenga un fallo general.

El preflight autenticado de MATIAS Sandbox sigue bloqueado: PowerShell 7.6.9
falló al descifrar el archivo DPAPI con `CurrentUser` antes de enviar cualquier
solicitud; no se emitió ningún GET. El informe histórico del PR #406 menciona
27/27 validaciones sintéticas, pero ese resultado sigue siendo histórico. El
incremento actual incorpora un harness offline de 33 casos sintéticos; los 33
pasaron localmente y CI está pendiente. El harness no lee DPAPI ni llama a
MATIAS y no sustituye la validación autenticada del sandbox.

No se publicaron imágenes GHCR ni artefactos de evidencia, no se modificó
Vercel ni se creó Preview. El propietario reportó el 2026-12-06 Functions
Storage 1.84/10 GB y Deployment Storage 959.96 MB/10 GB; el costo del período
continúa sin verificarse. Los cambios locales de recuperación y su CI todavía
requieren revisión antes de publicarse.

### Guard de propiedad por checkout para staging local — 2026-12-06

Una inspección de solo lectura posterior confirmó que el daemon contiene
recursos con el mismo nombre de proyecto v3 pero con metadatos Compose de dos
worktrees distintos. Los contenedores registran rutas diferentes en
`com.docker.compose.project.working_dir` / `config_files`; redes y volúmenes
heredaban solamente el nombre de proyecto y no identificaban el checkout que
los creó. Por esa mezcla no se recrearon, detuvieron ni reconectaron servicios.

La corrección local añade un sello de ruta de checkout a las etiquetas de las
redes y volúmenes, verifica las etiquetas al expandir y antes de operar, y
compara `working_dir` / `config_files` de cada contenedor con el checkout que
ejecuta el guard. El test offline acepta la identidad propia y rechaza un
contenedor de otro checkout, archivos Compose ajenos y recursos heredados sin
sello. Esta validación no se ha aplicado a los recursos existentes: el
laboratorio mezclado permanece intacto y no puede reanudarse mediante el guard
nuevo. El acceso HTTP desde Windows sigue bloqueado; no se debilitó
`internal: true` ni se concluye que el backend de Docker Desktop falle en
general.

El prompt de continuación reporta un preflight MATIAS autenticado anterior;
esa afirmación no se pudo reconciliar con el registro de PR #406. El intento
actual autorizado con PowerShell 7.6.9 volvió a fallar en DPAPI `CurrentUser`
antes de emitir solicitudes HTTP; por ello no se consultaron cuotas ni clientes
y no se modificó la credencial.

### DPAPI textual, preflight autenticado y ubicación fiscal del emisor — 2026-12-07

La lectura de la credencial se corrigió para el formato textual protegido que
produce `ConvertFrom-SecureString | Set-Content`. El harness sintético de
roundtrip y casos negativos pasó 39/39 en Windows PowerShell 5.1.26100.9818 y
39/39 en PowerShell 7.6.9, con `RemoteSigned`. También se reprodujo con un
canario sintético que el lector binario anterior no acepta el texto cifrado que
genera `ConvertFrom-SecureString`. No se leyó ni registró el valor del archivo
autorizado.

El preflight autenticado se ejecutó con consultas GET únicamente al host
Sandbox autorizado. Las cinco rutas allowlisted respondieron HTTP 200:
perfil, tokens, resumen de membresías y listas de clientes activos/inactivos.
La salida conservada contiene solo el resumen sanitizado: perfil activo de
desarrollador, dos tokens vigentes, paquete de 5.000 operaciones con 0
consumidas, sin cuotas asignadas y cero clientes activos/inactivos. No se
identificó qué token listado corresponde al archivo DPAPI. No se hicieron
POST, escrituras remotas, cambios de cuota ni transmisiones.

En `codex/h2-invoice-preparation-draft`, basada en `main@6933b4f`, se prepara
la ubicación fiscal del emisor por tenant como dato separado de la dirección
general: API ADMIN-only, referencia local versionada DANE DIVIPOLA MGN 2025,
auditoría transaccional, BFF autenticado, formulario ADMIN y RLS forzado sin
DELETE/TRUNCATE. El endpoint devuelve solo ubicación y referencia, no la
identidad fiscal innecesaria de la empresa. No prueba datos del RUT ni habilita
transmisión. La validación local pasó Prisma schema validate, typecheck de API
y Web, ESLint de archivos afectados, 18 pruebas API en cuatro suites y 3
pruebas web focalizadas. El cliente generado para estas pruebas fue `engine=none`;
esto no certifica runtime Prisma. Docker Desktop no inició, por lo que siguen
pendientes la migración y las pruebas PostgreSQL/RLS en una base desechable
aislada. Los builds API/Web y la integración real no se declaran aprobados.

Se añadió una prueba PostgreSQL/RLS para aislamiento de lecturas y escrituras,
rechazo de reasignación de tenant, rol sin LOGIN/SUPERUSER/BYPASSRLS y
privilegios efectivos de `saas_ci_runtime` cuando el job lo provisiona. La
prueba usa `SET LOCAL ROLE`; no demuestra autenticación independiente por
contraseña. Pasa typecheck, ESLint y Prettier, pero no se ejecutó localmente
porque Docker Desktop sigue sin iniciar. El CI de la PR la incluirá en la suite
serializada de API y aplicará las migraciones en PostgreSQL 17 antes de correr
los tests. Las 10 pruebas focalizadas de servicio/HTTP volvieron a pasar.

La rama no se publicó ni abrió PR y el diff local fue revisado; aún falta la
validación integrada PostgreSQL/RLS. No se generó Preview ni deployment. El
estado de Vercel sigue siendo el reportado por el propietario el 2026-12-06;
el costo observado del período no está verificado.

### Declaración opcional de condiciones de pago antes de emitir — 2026-12-07

En `codex/h2-d05-payment-declaration`, basada en `main@be594bdd`, se recupera
selectivamente el incremento D05 de captura previa a la emisión interna. Una
persona ADMIN puede registrar condiciones declaradas sobre una factura en
borrador; la declaración es tenant-scoped, append-only, versionada,
idempotente y auditada dentro de la transacción. No acredita un pago, no fija
un código técnico de forma de pago, no es obligatoria y no bloquea la emisión
comercial. La ruta post-emisión existente conserva su contrato separado.

La validación local pasó 37 pruebas API en dos suites, 12 pruebas Web/BFF en
tres suites, typecheck de API y Web, ESLint de fuentes afectadas y
`prisma validate`. El smoke E2E de facturación incorpora la captura opcional y
usa selectores accesibles acotados a la sección; Playwright confirmó que el
test se descubre, pero no se ejecutó el navegador localmente porque Docker
Desktop no inicia. La prueba real PostgreSQL/RLS del nuevo registro quedó
incorporada al test RLS de API; su ejecución local y la migración integrada
siguen pendientes. CI y Browser E2E deben validar la migración y persistencia
contra sus bases efímeras antes de integrar la rama. Este cambio no enlaza el
registro de Billing con una factura electrónica ni habilita preparación o
transmisión fiscal.

### Preflight local de factura interna para preparación fiscal — 2026-12-07

En `codex/h2-fiscal-preparation-draft` se añade un vínculo opcional,
tenant-scoped y sin backfill entre el documento fiscal y su factura Billing.
Un endpoint ADMIN-only de lectura evalúa snapshots comerciales, coherencia del
comprobante Ledger y conflictos en el historial fiscal ya vinculado. La UI y
el BFF mantienen la respuesta privada y sin caché. El resultado es siempre
informativo: no autoriza emisión, no reserva numeración, no modifica datos ni
contacta a MATIAS/DIAN. El vínculo restringe eliminación y cambios de tenant
de la factura origen.

Las validaciones locales pasan: 32 pruebas API focalizadas, 113 pruebas Web en
27 suites, typecheck API/Web, build de tipos y de los tres paquetes, ESLint y
Prettier focalizados, y `prisma validate`. El laboratorio Compose de propiedad
explícita se ejecutó en una red Docker interna, sin publicar puertos y con una
base PostgreSQL 17.11 nueva. Pasaron las dos suites PostgreSQL/RLS: 19 pruebas,
incluidos aislamiento por tenant, relación compuesta con Billing y rechazo de
enlaces/cambios cruzados. El verificador autenticó el runtime como
`staging_runtime` y confirmó la falta de DDL, membresías elevadas y acceso a
`_prisma_migrations`.

El smoke de Playwright se ejecutó dentro de la misma red interna: 1 prueba
Chromium aprobada. Registró y autenticó una empresa sintética, creó cliente,
producto y facturas, guardó y recargó condiciones declaradas, consultó el
preflight por UI/BFF/API, emitió y canceló facturas y comprobó los saldos y el
reverso contable. No se publicó artefacto. Esta evidencia no valida el
port-forwarding de Docker Desktop hacia Windows ni sustituye CI/Browser E2E de
GitHub.

El seed del catálogo terminó por falta de heap con el límite de 768 MiB; se
reprodujo y pasó con 1.5 GiB. El límite local queda fijado en 1536 MiB y 1 CPU.
Todos los contenedores, redes y volúmenes con el ID de proyecto del laboratorio
se retiraron y se verificó que quedaran cero. Persiste una carpeta temporal
local del laboratorio, que solo contiene archivos de Compose y credenciales
sintéticas; la limpieza recursiva fue rechazada por la revisión automática y
no se reintentó.

El preflight autenticado MATIAS Sandbox se ejecutó con el archivo DPAPI local
sin mostrar ni persistir el token. Las cinco rutas GET permitidas devolvieron
HTTP 200; perfil activo de tipo desarrollador; membresía vigente hasta
2027-12-04, cuota 5.000, consumo 0 y 5.000 disponibles; las consultas
devolvieron cero empresas cliente activas y cero inactivas. El endpoint de
tokens informó dos tokens vigentes y fechas de expiración, pero no permite
identificar cuál fila corresponde al PAT protegido; su expiración individual
queda pendiente. No se efectuaron escrituras ni transmisiones. La validación
del laboratorio, este preflight de lectura y las pruebas unitarias no equivalen
a contrato MATIAS completo, aprobación fiscal ni autorización de emisión.

### Borrador de preparación fiscal v2 — 2026-12-07

En `codex/h2-invoice-snapshot-v2` se integra, de forma tenant-scoped, una
consulta ADMIN-only que arma un borrador fiscal v2 desde la factura Billing,
preflight, perfil emisor, ubicación, declaraciones de pago y catálogo DIAN con
procedencia registrada. La consulta usa la transacción tenant actual en
`RepeatableRead`; el BFF responde `private, no-store` y la UI ofrece acceso
desde la factura emitida. El borrador siempre permanece `INCOMPLETE` y
`NOT_AUTHORIZED`: no escribe, no reserva numeración, no crea transmisiones y
no llama a MATIAS ni a DIAN.

Billing no congela actualmente el tipo de persona del tercero. Por eso el
borrador devuelve ese campo histórico como ausente, conserva el maestro actual
solo como sugerencia y deja `BUYER_PERSON_TYPE_MAPPING` pendiente; no infiere
un snapshot retroactivo. Los códigos cuya versión o vigencia no queda
demostrada por el paquete oficial también permanecen sin resolución aprobada.

Validación local de esta rama: 53 pruebas API en cinco suites, 35 pruebas
Web/BFF en cinco suites, typecheck API/Web, build API/Web, ESLint focalizado y
Prettier. No se ejecutaron Browser E2E local ni pruebas PostgreSQL/RLS en esta
rama; permanecen como validaciones integradas requeridas para la entrega. El
test RLS de facturación ya presente en `main` no fue modificado ni ejecutado.

### Desembolsos N2D.4 y preparación de release del API — 2026-12-09

La sección histórica de N2D.4 más arriba refleja el estado a la fecha de cada
anotación. Su mención de PR #394 abierto quedó superada: PR #394 se fusionó el
2026-12-06 (merge ca254b07), PR #395 el 2026-11-17 (merge 2be8c6bd) y PR #422
el 2026-12-09 (merge e64aa0f5). El candidato local de #422 coincide en árbol
con main. CI y Browser E2E post-merge terminaron SUCCESS; las pruebas
PostgreSQL del candidato fueron 13/13 RLS AuditLog y 14/14 desembolsos, y el
servicio obtuvo 18/18 pruebas, según la validación de #422. El Preview Vercel
de PR figuró Ready; esto no demuestra el release operativo del API de VPS.

N2D.4 queda integrada en código y sus checks de PR pasaron; pero
no disponible como flujo operativo hasta instalar API/esquema compatibles.
La observación de VPS del 2026-12-09 mostró que la API llamada staging comparte
la red externa de PostgreSQL/Redis productivos y reporta la base oficina_nitida;
allí estaban las 62 migraciones de la revisión 629375cf y faltaba la migración
employee_disbursements_verified. Main e64aa0f5 tiene 132 migraciones (70
incrementales). El rol runtime observado aún tenía DML sobre
\_prisma_migrations. No se migró ni se modificó configuración remota.

El dictamen de NO-GO y sus puertas reflejan la estrategia anterior de actualizar
el entorno histórico. La decisión posterior de instalación limpia, registrada
en la sección siguiente, reemplaza esas puertas: el stack compartido no se
actualiza; se prepara un proyecto nuevo y aislado con todas las migraciones del
SHA elegido. El laboratorio local existente no se reanudó por mezcla de rutas
de worktree/config y guard de propiedad; su API aparecía reiniciando y
PostgreSQL detenido. Se preservaron sus volúmenes y archivos. La advertencia del
bootstrap redundante sigue documentada y no cuenta como prueba aprobada.

Ver el [informe de desembolsos integrados y preparación de instancia limpia Dusema](GOAL-02-api-release-readiness-2026-12-09.md) para la evidencia histórica del entorno anterior, el plan de esquema limpio y la autorización remota mínima. MATIAS continúa NO-GO para la primera emisión y el worktree PILA permanece intocable.

### Estrategia de instancia limpia Dusema precomercial — 2026-12-09

El propietario confirma que Dusema aún no tiene clientes activos ni datos reales
de clientes; los registros existentes son sintéticos/de prueba y las
interrupciones temporales son aceptables. Se abandona como requisito de release
la reconstrucción histórica de las 62 migraciones del entorno previo. El
procedimiento objetivo crea una base PostgreSQL nueva y vacía, con volumen,
redes y credenciales propios; ejecuta todas las migraciones presentes en un SHA
fijado de `main` mediante un migrator separado; arranca la API con runtime de
mínimo privilegio y carga solo datos sintéticos. No hay backfill y no se
modifican migraciones versionadas.

La observación del 2026-12-09 sigue siendo razón para aislar el nuevo proyecto:
la API llamada staging está en la red externa `la-oficina-nitida_laoficina` y
reportó `oficina_nitida`/`saas_api_runtime`; ese stack no es destino del nuevo
esquema. No se deben tocar PostgreSQL, Redis, Caddy, redes, volúmenes,
credenciales ni otros recursos del proyecto `la-oficina-nitida`. El inventario
de diferencias (62 aplicadas frente a 132 en `main@e64aa0f5`) es histórico y ya
no constituye una puerta de upgrade.

El VPS ARM64 existente es el candidato para build nativo y ejecución en su
almacén Docker local, sin GHCR ni servicios contratados. El diseño usa una
base/red DB privada, migrator y runtime separados, puertos de la nueva UI/API
solo en loopback para túnel SSH, uploads privados propios y SMTP/R2/MATIAS/DIAN
desactivados o locales. El código aún no se obtuvo ni construyó en el VPS; no
se crearon redes, volúmenes, credenciales ni contenedores.

El propietario autorizó expresamente la instalación limpia precomercial en el
VPS existente: proyecto y recursos nuevos etiquetados, credenciales sintéticas
exclusivas, build ARM64 local, PostgreSQL nuevo, migraciones del SHA actual de
`main`, fixtures sintéticos, API/Web por loopback y pruebas integradas. Antes de
la primera escritura aún deben comprobarse el acceso read-only al SHA, la
capacidad actual y las colisiones. La autorización excluye todo recurso de
`la-oficina-nitida`, exposición pública, Caddy/DNS, GHCR y servicios contratados.
Vercel se mantiene conectado con despliegues automáticos; el dato del 6 de
diciembre es almacenamiento, no factura. MATIAS conserva su NO-GO específico;
PILA no se modifica.

### Paquete ejecutable para instancia limpia precomercial — 2026-12-09

La autorización explícita para crear una instancia nueva e independiente de
Dusema en el VPS ARM64 existente ya fue concedida por el propietario. El
paquete local en `deploy/vps-dev/` implementa Compose separado para demo y
validación descartable, imágenes `linux/arm64`, redes/volúmenes con etiquetas
de propietario y SHA, loopback-only, secretos file-backed, verificadores de
roles/migraciones, mail sink local y fixtures sintéticos explícitos. CI añade
un test de configuración que rechaza publicaciones de puertos, redes externas,
identidades/etiquetas ausentes y recursos compartidos entre ambos proyectos.

El paquete todavía necesita pasar revisión, integrarse en `main` y volver a
superar el preflight no sensible del host inmediatamente antes de escribir.
Ningún recurso remoto ha sido creado/modificado por este incremento. No se
toca `la-oficina-nitida`, Vercel se mantiene conectado con sus despliegues
automáticos, no hay publicación GHCR ni servicio nuevo contratado y el costo
incremental previsto es USD 0 sobre la VM existente; la factura OCI no fue
consultada. El SHA de instalación se fijará al `main` resultante del PR, y el
backlog no considera la instancia aceptada hasta verificar migraciones por
manifest exacto, roles, RLS, Browser E2E, Chromium/PDF y acceso por túnel.

### Instalación limpia de Dusema Dev y mantenimiento PostgreSQL — 2026-12-09

La anotación anterior refleja el estado previo al merge y a la instalación; ya
no describe el estado remoto actual. El PR #429 quedó integrado y se instaló en
el VPS ARM64 el SHA `eb73c384cbe84ce3dfcc765ab4bdf814a8f8ae12`, que coincide
con `origin/main`. Las imágenes API/Web son ARM64 nativas, con digests
registrados en `GOAL-02-api-release-readiness-2026-12-09.md`. El volumen
`dusema-dev-clean-demo-postgres-data` es exclusivo del proyecto Dusema y la
verificación autenticada pasó `133/133` migraciones con manifiesto exacto.

La comprobación real de runtime confirmó `staging_bootstrap` en `NOLOGIN`,
`staging_runtime` restringido y sin acceso a `_prisma_migrations`; el estado de
mantenimiento es `migration_memberships=none`. API, Web, PostgreSQL y Mail Sink
están saludables, no publican puertos y solo usan redes internas del proyecto.
Esto cierra el incidente de actualización de PostgreSQL mediante instalación
limpia, no certifica GOAL-02 ni producción.

Seeds sintéticos de dos tenants terminaron para nómina causada, Ledger,
facturas y recaudos. El recorrido de contratos y desembolsos aún no puede
declararse completo: una llamada de escritura de Alfa tuvo salida truncada y la
lectura de reconciliación quedó bloqueada por HTTP 429 en login. No repetir esa
escritura hasta obtener sesión y consultar el estado existente. Browser E2E
38/38 corresponde al check post-merge histórico; no se reejecutó contra la
demo persistente. El detalle, recursos y comando de túnel constan en el informe
de readiness citado arriba.

### Corrección de límites de autenticación y manejo HTTP 429 — 2026-12-10

La caracterización HTTP local reprodujo que las rutas de login, registro y
refresh excluían únicamente `validateResetToken`; por ello una llamada podía
consumir también otros buckets nombrados. Con los límites de producción, el
cuarto login desde una misma IP se rechazaba por el bucket `register` (3/min),
aunque no se hubiera registrado una cuenta. Las rutas compartían además los
buckets de `forgotPassword` (3/hora) y `resetPassword` (5/15 min). El tracker
observado es `req.ip`; Express conserva `trust proxy=false`, por lo que una
cabecera `X-Forwarded-For` manipulada no sustituye la IP del socket.

El candidato local centraliza los límites y aplica a cada operación solo su
bucket previsto, conserva los valores de producción y comparte la política
entre AppModule, controlador y pruebas. El BFF normaliza `Retry-After` sin
exponer el nombre interno del bucket y devuelve 429 sin convertirlo en error de
credenciales; la interfaz conserva el borrador/contraseña ante throttling,
muestra el tiempo informado y no reintenta automáticamente las consultas de
sesión tras un 429. Las pruebas HTTP API con límites de producción y las
pruebas BFF/UI son locales: no equivalen a Browser E2E contra Dusema Dev ni a
prueba de PostgreSQL/RLS.

El 429 observado anteriormente en Dusema Dev no se atribuye retrospectivamente
a un bucket exacto: el BFF antiguo no conservó su cabecera de diagnóstico y no
hay registro remoto que permita reconstruir tracker/contador. No se reiniciaron
servicios para limpiar contadores, no se repitieron escrituras de Alfa y el
estado de contratos/desembolsos/soportes de Alfa sigue pendiente de conciliación
GET después de actualizar la aplicación. PR #431 integró la corrección en
`main@1b90b7f17104e5f8e9bc5d3f6fdcb0eab8b8a261`; CI y Browser E2E pasaron y el
flujo 38/38 también pasó en el proyecto descartable. La demo persistente aún
requiere el upgrade del API/Web para recibir esa corrección.

El primer upgrade a `1b90b7f` se detuvo antes de apagar API/Web y antes de
ejecutar migraciones porque el contenedor one-shot de mantenimiento no quedó
conectado a la red database existente. La diferencia se reprodujo como drift de
la etiqueta `com.dusema.source-sha`: Compose la estaba tratando como identidad
de red aunque cambia con cada release. No hubo cambio de base, volumen ni
servicios. El incremento actual separa esa etiqueta como
`DUSEMA_NETWORK_SOURCE_SHA`, verifica los nombres, propietario, proyecto,
checkout propietario, internal, CIDR y contenedores de cada red, y backfillea la
clave solo desde las tres etiquetas coincidentes. Hasta que el PR pase CI y se
actualice el launcher remoto, no reintentar el upgrade ni modificar las redes.

Validación de este candidato local: API `2 suites/20 pruebas` con entorno de
test, más `1 suite/9 pruebas` ejecutada con límites de producción; Web
`6 suites/9 pruebas`; typecheck API/Web, ESLint de los archivos afectados,
Prettier y builds API/Web aprobados. Supertest ejercita HTTP/Nest/Throttler con
servicios de dominio simulados; las pruebas BFF son unitarias. No es evidencia
de dos sesiones reales, Browser E2E, persistencia ni PostgreSQL/RLS. Ningún
servicio remoto fue actualizado durante esta validación.

### Identidad estable de volúmenes de Dusema Dev — 2026-12-09

La primera actualización posterior a PR #432, fijada al commit
`5a8a2d90a0e4094fd3be4a31056f8817e13908df`, construyó las imágenes ARM64
locales, pero se detuvo antes de ejecutar migraciones: Compose detectó que los
volúmenes de secretos existentes no coincidían con la configuración nueva y
preguntó si debía recrearlos. El operador no aceptó la recreación. API y Web se
restauraron desde sus contenedores existentes; PostgreSQL y sus datos
sintéticos no se modificaron, y no se aplicaron migraciones. La instancia sigue
en la versión anterior hasta que se integre y valide el arreglo de identidad de
volúmenes.

La causa es que Compose había etiquetado recursos persistentes con el SHA de
creación, por lo que las definiciones nuevas parecían ser volúmenes distintos
al cambiar el SHA del release. El arreglo propuesto usa nombres explícitos y
volúmenes externos a Compose, conserva etiquetas y nombres lógicos estables,
verifica propiedad, ruta y consumidores antes de preparar un release, iniciar
servicios, ejecutar seeds, recovery o migraciones, y solo aprovisiona volúmenes
nuevos cuando todos están ausentes. La inicialización verifica también las
redes y subredes existentes antes de crear volúmenes o iniciar contenedores.
`status` y `stop` permanecen disponibles para diagnóstico y parada segura. El
guard no lee contenido de volúmenes ni secretos; rechaza colisiones y
consumidores de otros proyectos. Sus pruebas cubren metadata válida, falta de
volumen, owner/project/nombre/path incorrectos, consumidor ajeno, inicialización
completa y rechazo de volúmenes preexistentes. El PR y sus checks quedan
pendientes antes de reintentar el upgrade.

### Seguimiento de autenticación y demo financiera persistente — 2026-12-10

Esta actualización supersede los estados operativos anteriores de las
secciones «Corrección de límites de autenticación» e «Identidad estable de
volúmenes». PR #431 se integró en `1b90b7f17104e5f8e9bc5d3f6fdcb0eab8b8a261`
y PR #433 en `60a0d9bf399d429e266d1af9f05b5d39d5a9665c`. CI y Browser E2E
post-merge pasaron. La corrección conserva los límites productivos, asigna un
solo bucket por operación, propaga `Retry-After` y evita que el BFF/UI trate
429 como credenciales inválidas. El 429 histórico de la demo no puede
atribuirse retrospectivamente a un bucket exacto.

La instancia Dusema Dev existente se actualizó mediante su launcher, sin
sustituir PostgreSQL ni su volumen. API, Web, PostgreSQL y Mail Sink están
saludables; no hay migraciones pendientes y el manifiesto autenticado coincide
con `133/133`. Bootstrap permanece `NOLOGIN`, runtime no puede modificar
`_prisma_migrations`, y no quedaron membresías temporales del migrator. API y
Web son imágenes ARM64 locales; sus digests y la evidencia operativa completa
están en el [informe de readiness](GOAL-02-api-release-readiness-2026-12-09.md).

La conciliación autenticada de la demo confirmó en Alfa y Beta: 2 clientes,
3 productos, 4 facturas internas, 3 aplicaciones de recaudo y un balance de
prueba de 8 filas cuadrado. Cada empresa tiene un contrato sintético vigente y
un desembolso activo con soporte privado; ambos permanecen `SUPPORTED`, nunca
`VERIFIED`, y no representan transferencias reales. Las pruebas GET cruzadas
de contratos, desembolsos y soportes entre empresas respondieron 404. Los
desembolsos sintéticos con fecha futura se cancelaron antes de registrar los
reemplazos con fecha válida; el historial y los soportes previos se
conservaron. No se repitió ninguna alta ambigua sin consultar primero su
estado.

La suite Browser E2E `38/38` pertenece al runner descartable de CI, no a la
base persistente de demostración. La demo se comprobó aquí mediante login y
lecturas autenticadas del BFF, APIs de nómina/desembolsos y descargas privadas;
no se ejecutó un recorrido Playwright interactivo contra la base persistente.
El acceso del propietario sigue usando túnel SSH a IP privadas actuales de
contenedores, que pueden cambiar al recrearlos. No se verificaron en esta
actualización la factura/costo real de Vercel u OCI. MATIAS permanece NO-GO
para emitir; no hubo transmisión fiscal ni intervención de PILA.

Siguiente prioridad: completar un smoke visual en navegador de la demo
persistente a través del túnel privado y dejar al propietario
un recorrido guiado por Alfa y Beta. Después, continuar H2 solo con tareas del
backlog que no dependan de emisión MATIAS ni de decisiones comerciales
pendientes.

### H2 — Smoke visual de demo y visibilidad de referencias de unidad — 2026-12-10

La demo persistente se revisó mediante navegador Chromium local a través de un
túnel SSH limitado a loopback, sin cambiar servicios ni escribir datos. Alfa y
Beta autenticaron correctamente. Inicio, facturación, facturas, Contabilidad,
reportes, Nómina, períodos, desembolsos, contratos y configuración de
facturación electrónica respondieron HTTP 200; no hubo errores HTTP de esas
rutas ni excepciones de página. En ambas empresas se descargó desde la UI el
soporte privado ya existente (662 bytes por descarga). La página de preparación
se abrió desde una factura interna emitida; al seleccionar Habilitación mostró
`INCOMPLETE`, `NOT_AUTHORIZED` y las condiciones pendientes, sin crear ni
transmitir un documento fiscal. Este smoke corresponde a la base persistente
Alfa/Beta y no sustituye el Browser E2E descartable ni PostgreSQL/RLS.

La revisión de la interfaz detectó que el selector de unidad fiscal candidata
ocultaba el código y la descripción heredados de producto/línea hasta realizar
una búsqueda. El valor se enviaba por el contrato Billing existente y quedaba
congelado para una nueva factura, pero el usuario no podía revisarlo en el
formulario antes de guardar. El cambio local ahora muestra la referencia
seleccionada y conserva el selector para quitarla aun antes de buscar. Sigue
etiquetada como candidata DIAN con fecha de vigencia individual desconocida;
no valida una regla fiscal, no cambia facturas históricas y no habilita
transmisión. La regresión está reproducida y corregida en la rama
`codex/h2-preparation-workflow`; falta completar validaciones y publicar el PR.

La respuesta de soporte MATIAS comunicada por el propietario se incorporó al
[checklist de aceptación](../research/electronic-invoicing/MATIAS-SANDBOX-ACCEPTANCE-CHECKLIST.md),
separando esa declaración del propietario, GET observados, transporte fake y
emisión real no ejecutada. El resumen resuelve condiciones contractuales de
Sandbox para una cohorte, no aprueba mappings tributarios generales. La primera
emisión continúa NO-GO por el bloqueo de ejecución; el payload, UUID y hash
autorizados se preservan y no se reintentaron.

Revisión selectiva de commits MATIAS conservados en ramas locales:

- `ae413a6b` (adaptador Sandbox inactivo) ya es ancestro de `origin/main`; su
  equivalente quedó integrado por PR #420. El provider/catálogo no está
  registrado como proveedor de transmisión activo en el módulo de Nest.
- `0aec600a` (ejecutor one-shot y activación/transmisión) no está integrado;
  se conserva como evidencia histórica y no se recupera porque el POST sigue
  bloqueado y el ejecutor debe seguir fuera de la ruta activa.
- `28609028`, `64511c28` y `2c8a136b` contienen evidencia documental de
  cohorte, respuesta de soporte, limitaciones y bloqueo one-shot. Solo se
  trasladó al checklist el resumen vigente requerido; no se copió el candidato
  entero ni se alteró su historia.
- `5c7988da` corrige la sanitización del script de preflight PowerShell y añade
  pruebas con datos sintéticos. El commit se revisó y es aislable, pero no se
  recuperó en esta entrega: su prueba no pudo ejecutarse porque la política
  local bloquea la ejecución de scripts PowerShell. No se cambió dicha
  política ni se buscó otra vía de ejecución; mantener el commit histórico
  intacto hasta poder validarlo mediante un mecanismo permitido.
- `39a5401a`, `e16d2d8b` y `503fff1d` contienen trabajo histórico de
  transmisión/evidencia y ajustes de fixtures RLS. Sus capacidades principales
  son equivalentes al dominio ya integrado en #420/#421; no se cherry-pickean
  fixtures aislados ni se duplican migraciones. Las ramas y la evidencia fuente
  se preservan.

La identificación exacta de equivalentes para los cambios históricos se
restringe a commits y archivos del repositorio `SaaS`; no se modificaron ni
inspeccionaron worktrees protegidos. H2 sigue activo. El smoke no certifica
emisión MATIAS, DIAN, vigencia fiscal general, Vercel/OCI ni gasto monetario
real.

### H2 — Identidad congelada del adquirente — 2026-12-10

La anotación anterior del borrador v2, fechada 2026-12-07, describe el estado
previo a este incremento; para facturas emitidas desde este cambio queda
superada. Los documentos históricos sin snapshot conservan el dato ausente.

Billing ahora congela `Tercero.tipoPersona` al emitir una factura interna, en
la misma transacción que fija los demás snapshots y registra el comprobante
Ledger. La fuente es exclusivamente el Tercero explícitamente vinculado,
activo, validado contra el tenant y coincidente con el NIT del cliente. La
migración agrega una columna nullable sin backfill; facturas históricas sin el
valor permanecen pendientes y la preparación no las completa desde el maestro.

La preparación fiscal consume el snapshot, informa diferencias posteriores con
el Tercero mutable y conserva su tipo actual solo como sugerencia. El candidato
de código DIAN no queda aprobado ni se habilita la emisión. El workspace muestra
el origen y distingue el snapshot del maestro; no ofrece una acción de edición
posterior a la emisión. El cambio no agrega asientos ni altera el comprobante
contable.

La entrega queda sujeta a validación local/API/Web, PostgreSQL/RLS y Browser
E2E. Tras integrar los checks, actualizar la demo existente con el procedimiento
de mantenimiento fijado por SHA; conservar PostgreSQL y los datos Alfa/Beta.
En el momento de integrar esa entrega, la referencia DIAN para el tipo de
persona del adquirente seguía pendiente. La revisión posterior de esa referencia
y sus límites queda registrada a continuación; el snapshot comercial no
constituye por sí solo el mapping fiscal.

### H2 — Referencia DIAN de tipo de persona del adquirente — 2026-12-10

La identidad de la tabla queda sustentada en el Anexo Técnico FEV 1.9 §13.2.7.3:
`cbc:AdditionalAccountID` representa el tipo de organización y remite a la tabla
13.2.3. La Resolución DIAN 227 de 2025, arts. 1.5.1.10.1–1.5.1.10.4, mantiene
las tablas referenciadas en el repositorio de la Caja de Herramientas, adopta el
Anexo FEV 1.9 y establece que cada versión rige hasta que entre en vigor otra.
La Resolución DIAN 8 de 2024, art. 2, fijó la adopción de la versión 1.9 para el
1 de mayo de 2024. Al 2026-12-10, el índice técnico DIAN publica el Anexo FEV
1.9 y la Caja de Herramientas FEV 1.9; no lista una versión posterior.

En el workbook `Anexo técnico/Tablas referenciadas/13.2.3. Tipo de organización
jurídica (Personas Natural y Juridica) cbc AdditionalAccountID.xlsx`, hoja
`Hoja1`, la celda B4 contiene `1` (“Persona Jurídica y asimiladas”) y B5
contiene `2` (“Persona Natural y asimiladas”). SHA-256 del workbook:
`9656a0689aa5516aecac1131f6f841c5305f579a76df379ca916d41bb80b295c`. El
archivo oficial descargado como Caja de Herramientas FEV 1.9 v2026-2 conserva el
SHA-256 `868bc7ac184f646b47a61e2b3a978c0c195fc958e8ec7b54e95010717aa477e5`,
coincidente con la verificación byte a byte registrada el 2026-12-04; no se
publicó o verificó firma digital. El libro `ControlDeCambios.xlsx` llama
“13.2.3 Tributos” a una fila y no individualiza esta tabla, por lo que no se usa
para atribuirle historial de cambios. La identidad y fecha de adopción se
derivan de la referencia normativa directa, no del nombre del archivo ni de su
fecha de descarga.

El registro fiscal ahora resuelve `JURIDICA → 1` y `NATURAL → 2` únicamente para
preparación con el snapshot inmutable de Billing y fechas desde el 2024-05-01.
Conserva en la referencia la procedencia oficial, hash del archivo, workbook,
hoja y celda. La fecha anterior a esa vigencia, códigos desconocidos y snapshots
históricos ausentes siguen pendientes; nunca se completa el dato histórico
desde el maestro mutable. Los valores son códigos DIAN `cbc:AdditionalAccountID`;
no se equiparan con identificadores de MATIAS. No es una autorización fiscal ni
habilita emisión: los requisitos restantes conservan `NOT_BUILDABLE` y
`NOT_AUTHORIZED`.

Fuentes primarias: [índice técnico DIAN](https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/documentacion-tecnica/), [Anexo Técnico FEV 1.9](https://www.dian.gov.co/impuestos/factura-electronica/Documents/Anexo-Tecnico-Factura-Electronica-de-Venta-vr-1-9.pdf), [Resolución DIAN 8 de 2024](https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0008_2024.htm), [Resolución DIAN 227 de 2025](https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0227_2025.htm).

### H2 — Identificación fiscal y forma de pago DIAN — 2026-12-10

Se completó la referencia de catálogo para preparación fiscal, sin habilitar
emisión ni modificar facturas existentes. El Anexo Técnico FEV 1.9 §13.2.7.1
vincula `cbc:CompanyID.@schemeName` y `sts:ProviderID.@schemeName` con la tabla
13.2.1; §13.2.8.4.1 vincula la forma de pago `cbc:PaymentMeans/ID` con la tabla
13.3.4.1. §13.2.8.4.2 trata por separado los medios de pago
`cbc:PaymentMeansCode` y la tabla 13.3.4.2.

La Resolución DIAN 165 de 2023 adopta el Anexo FEV 1.9; la Resolución 8 de 2024,
art. 2, fijó su adopción para el 1 de mayo de 2024. La Resolución 227 de 2025
compila las disposiciones vigentes sobre adopción y publicación de anexos. La
revisión de las resoluciones 119/2024, 189/2024 y 202/2025 no encontró una
modificación de las secciones 13.2.7.1, 13.2.8.4.1 ni de sus códigos de tabla;
la documentación técnica DIAN consultada continúa ofreciendo el Anexo y la
Caja de Herramientas FEV 1.9. La vigencia se deriva de la referencia normativa
directa y de la adopción del Anexo, no de la fecha de descarga ni de la tabla de
tipo de persona.

La evidencia de Toolbox corresponde a `Caja de herramientas FE - V1.9 -
(v2026-2)`, cuyo archivo ZIP fue registrado byte-idéntico al origen oficial con
SHA-256 `868bc7ac184f646b47a61e2b3a978c0c195fc958e8ec7b54e95010717aa477e5`.
La tabla 13.2.1 está en `Hoja1` del workbook
`13.2.1 Documento de identificación (Tipo de Identificador Fiscal).xlsx`, SHA
`cddf3b2f221487925377c70650ed928d39fdfcf16e4ceb0f8122b34ea7e70fa2`; la tabla
13.3.4.1 está en `Hoja1` de `13.3.4.1. Formas de Pago cbc PaymentMeans ID.xlsx`,
SHA `c21d2095f77defade00d98bf730e0e9b695111bc38fa303e5cf749cb45e89da8`. Las
hojas de control no dan versión/fecha individual para estas dos tablas; esa
limitación queda registrada y no se utiliza como fecha de vigencia. No se
publicó o verificó firma digital de la Caja.

El cruce explícito entre el enum interno `TipoDocIdentidad` y el catálogo DIAN
queda limitado a los valores ya soportados por SaaS: `CC → 13` (B6), `CE → 22`
(B8), `TI → 12` (B5), `PA → 41` (B10), `NIT → 31` (B9), `PEP → 47` (B12) y
`PPT → 48` (B13). El tipo interno `PC` (PEP-TUTOR) no tiene equivalencia
curada en la tabla FEV y sigue pendiente; no se convierte a PEP o PPT. Los
códigos DIAN permanecen separados de identificadores MATIAS. La referencia de
NIT solo identifica el tipo documental: no prueba existencia, inscripción
tributaria ni validez del número o dígito.

Para el emisor, el tipo proviene explícitamente del campo NIT del Tenant. Para
el adquirente, la resolución usa exclusivamente el snapshot congelado de la
factura. Un snapshot histórico ausente, desconocido o fuera de vigencia sigue
pendiente; diferencias y contradicciones con el maestro mutable se siguen
presentando como alertas independientes y jamás completan o reemplazan el dato
histórico. La resolución solo aplica a preparaciones desde el 2024-05-01 y no
realiza backfills.

En forma de pago, la declaración explícita `CONTADO → 1` (B5) o `CREDITO → 2`
(B6) se resuelve para fechas de preparación desde el 2024-05-01. El plazo
acordado/fecha de vencimiento continúa siendo un hecho de la declaración; no se
deduce del saldo de cartera ni de recaudos posteriores.

Actualización 2026-12-11: el Anexo Técnico FEV 1.9 §13.2.8.4.2 identifica
`cbc:PaymentMeansCode` y remite expresamente a la tabla 13.3.4.2 de la Caja de
Herramientas. La adopción de FEV 1.9 desde 2024-05-01 está fijada por la
Resolución DIAN 8 de 2024, art. 2, y compilada en la Resolución 227 de 2025.
El snapshot de la Caja se identifica como `v2026-2`, con ZIP SHA-256
`868bc7ac184f646b47a61e2b3a978c0c195fc958e8ec7b54e95010717aa477e5`; el
workbook de medios es `13.3.4.2 Medios de Pago PaymentMeansCode.xlsx`, hoja
`Hoja1`, SHA-256
`c085486ff9b939d97e72276a4323126f8c462f74f6f7b3aca1ea3fc1b9f291e1`. La
tabla está en la fila 14 del control de la Caja, cuyas celdas de versión, fecha
y modificación están vacías. Por eso la versión/vigencia del registro se
fundamenta en la referencia expresa del Anexo y su adopción legal, no en la
fecha de descarga o en esa fila de control. La página técnica DIAN continúa
publicando FEV 1.9 y su Caja; no se atribuye firma digital a los archivos.

La preparación fiscal resuelve solo las equivalencias literales y con fecha
aplicable: `CASH → 10` (“Efectivo”, B3), `CREDIT_CARD → 48` (“Tarjeta
Crédito”, D3) y `DEBIT_CARD → 49` (“Tarjeta Débito”, B4), desde 2024-05-01.
La categoría comercial sigue guardada como fue declarada; el resultado fiscal
se presenta como referencia del borrador, y el campo persistido
`technicalPaymentMeansCode` permanece `null`. No se deduce medio de la forma de
pago, del plazo, de saldos ni de recaudos. `ELECTRONIC_TRANSFER` sigue pendiente
porque la declaración no distingue varios medios de transferencia de la
tabla; `OTHER` sigue pendiente porque la descripción `ZZZ / “Otro*”` no
especifica el asterisco ni una equivalencia para la categoría. Declaración
ausente, datos faltantes y preparaciones anteriores a la vigencia conservan el
bloqueo. No hay backfill ni escritura, asiento, reserva de número, llamada a
proveedor o transmisión. El borrador continúa `INCOMPLETE`, no construible y
`NOT_AUTHORIZED`; MATIAS permanece NO-GO.

La doctrina DIAN consultada ([Concepto 18075 de 2023](https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_18075_2023.htm), referido también en el
Concepto 2024DP000052599) considera abierto o ejemplificativo el listado y
admite informar ciertos medios no listados, como criptoactivos o pagos en
especie, como “otros”. Esto no determina por sí mismo que la categoría interna
genérica `OTHER` deba codificarse como `ZZZ`, ni explica el asterisco de la
tabla FEV 1.9. Además, [UN/CEFACT 4461](https://unece.org/fileadmin/DAM/trade/untdid/d16b/tred/tred4461.htm) define `ZZZ` como
“Mutually defined”; la declaración actual no acredita por separado que el
medio y su representación hayan sido definidos entre las partes. Por ello la
doctrina sirve como contexto, pero no cambia el mapping ni elimina el bloqueo.

La decisión tampoco resuelve el conflicto entre el requisito de declaración de
medio de la Resolución 227 y FAN03/`PaymentMeansCode` del Anexo cuando no existe
una declaración (incluido el crédito). Ese caso permanece pendiente y no
recibe un código supuesto.

Pruebas focalizadas: los códigos soportados conservan evidencia de fuente,
workbook, hoja y celda; códigos desconocidos, `PC`, snapshot ausente, fechas
inválidas/anteriores y catálogos sin referencia directa permanecen pendientes.
Las formas contado/crédito se resuelven desde la declaración explícita,
mientras que el medio continúa pendiente y la emisión permanece
`NOT_AUTHORIZED`. El borrador sigue `INCOMPLETE` y el candidato no es
`BUILDABLE` por los demás requisitos abiertos (incluidos clasificación fiscal,
precondiciones y autorización).

Fuentes primarias: [Anexo Técnico FEV 1.9, §§13.2.7.1 y 13.2.8.4.1–.2](https://www.dian.gov.co/impuestos/factura-electronica/Documents/Anexo-Tecnico-Factura-Electronica-de-Venta-vr-1-9.pdf#page=723), [documentación técnica DIAN](https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/documentacion-tecnica/), [Resolución DIAN 165 de 2023](https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0165_2023.htm), [Resolución DIAN 8 de 2024](https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0008_2024.htm), [Resolución DIAN 227 de 2025](https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0227_2025.htm), [Concepto DIAN 18075 de 2023](https://normograma.dian.gov.co/dian/compilacion/docs/oficio_dian_18075_2023.htm), [UN/CEFACT 4461](https://unece.org/fileadmin/DAM/trade/untdid/d16b/tred/tred4461.htm), [Resoluciones DIAN 119 de 2024](https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0119_2024.htm), [189 de 2024](https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0189_2024.htm) y [202 de 2025](https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0202_2025.htm).

### H2 — Unidad de medida DIAN — 2026-12-11

El Anexo Técnico FEV 1.9 §13.2.8.6 vincula `@unitCode` de `cbc:InvoicedQuantity` con la tabla DIAN 13.3.6. El §18.3 aclara que las tablas integradas a la Caja pueden modificarse y que esos cambios se informan en `1.1 Control de Cambios`. La Resolución 8 de 2024, art. 2, fija la adopción general de FEV 1.9 desde 2024-05-01; no se aplica automáticamente como vigencia de cada fila del workbook mutable.

La Caja oficial `V1.9 (v2026-2)` fue comprobada contra el ZIP local: SHA-256 `868bc7ac184f646b47a61e2b3a978c0c195fc958e8ec7b54e95010717aa477e5`. El workbook `Anexo técnico/Tablas referenciadas/13.3.6 Unidades de Cantidad @unitCode.xlsx`, hoja `Hoja1`, tiene SHA-256 `64600b5f43e79b80e41f1b23f2f906e316b47e2aa8325a24f0fcbfc962656770`. `1.1 ControlDeCambios.xlsx` tiene SHA-256 `86fc721e9311516ccf07192c721c48294a9e17ec47b3bbe7e1f599ff066cf60c`; la fila 16 contiene `C16=13.3.6 Unidades de Cantidad @unitCode` y deja vacías las columnas D–F de versión, fecha y descripción. El control identifica la tabla, pero no acredita vigencia individual ni cambios de sus filas.

Por esa limitación, `DIAN_FE_UNIT_OF_MEASURE` conserva `catalogVersion=null` y `validFrom=null`. Las filas verificadas por hash/celda siguen siendo candidatas fuente, no una afirmación de vigencia legal. No se infiere una unidad desde nombre, descripción, cantidades, precios ni maestro mutable; no se actualizan snapshots históricos. La preparación solo podrá resolver una selección congelada si el código es inequívoco, la evidencia coincide exactamente con la fila archivada y el catálogo obtiene una vigencia acreditada para la fecha de preparación. Unidades ausentes, alteradas, duplicadas o sin intervalo sustentado siguen pendientes; MATIAS no se usa como catálogo DIAN ni se habilita emisión.

### H2 — Zona horaria fiscal y fecha de evaluación — 2026-12-11

La preparación fiscal deriva su fecha calendario solo de `zonaHorariaFiscal`, configurada explícitamente en `PerfilEmisorElectronico` por empresa y ambiente. `America/Bogota` se presenta como sugerencia seleccionable para Colombia, nunca como valor automático; la [hora legal colombiana es UTC−5 según el INM](https://horalegal.inm.gov.co/) y la [base IANA mantiene las reglas de zonas horarias](https://www.iana.org/time-zones). Configurarla requiere la operación administrativa existente y no concede autorización de emisión.

Los perfiles históricos permanecen nulos, sin backfill. Si falta una zona válida, la fecha local y la fecha de evaluación de catálogos son nulas y las referencias quedan pendientes por `EVALUATION_DATE_UNAVAILABLE`. El borrador registra instante UTC, fecha local, fecha de evaluación, zona, estado y origen del perfil en su hash. La fecha comercial, el vencimiento y el futuro instante fiscal de emisión permanecen separados; no se reserva numeración ni se producen efectos contables, transmisiones o llamadas externas. La configuración se audita y se limita al perfil de la empresa/ambiente actual.

La tabla DIAN 13.3.6 conserva los códigos fuente verificados como candidatos, pero su vigencia individual sigue pendiente. La fila correspondiente del control de cambios debe incluir versión, fecha o descripción que cubra la tabla, o DIAN debe publicar una aclaración, errata o confirmación oficial equivalente. La fecha de descarga y la fecha general de adopción del Anexo 1.9 no sustituyen esa evidencia. Este estándar se aplica por tabla: una vigencia resuelta para otra tabla no se transfiere a unidades de medida.

La configuración temporal tiene implementación local en `codex/h2-dian-payment-means-20261211`; PostgreSQL/RLS, Browser E2E, CI e integración siguen pendientes hasta que el candidato pueda publicarse dentro del límite de USD 5. MATIAS continúa en NO-GO y no se habilita emisión DIAN.

### H2 — Ubicación fiscal explícita de emisor y adquirente — 2026-12-11

La preparación fiscal del emisor consume `ElectronicInvoiceIssuerLocation`, que
se conserva separada de la dirección general del tenant. Para el adquirente,
la dirección de contacto y el municipio comercial del tercero no son ubicación
fiscal ni se sustituyen por ella. La ubicación fiscal del tercero se declara
explícitamente y, al emitir una factura interna nueva, se congela junto con su
procedencia DANE en el snapshot de `Invoice`. Las facturas anteriores conservan
sus columnas nulas; no se ejecuta backfill. La operación permanece dentro del
flujo existente de emisión interna y no crea efectos contables adicionales.

El catálogo local de captura es `DANE_DIVIPOLA_MGN_2025` (versión `2025`): se
preservan como texto los códigos de cinco dígitos municipales y dos dígitos
departamentales, incluidos los ceros iniciales, y se valida que el prefijo
municipal corresponda al departamento. La API vuelve a contrastar el registro
seleccionado con DIVIPOLA MGN 2025; una referencia inexistente o divergente se
rechaza y la modificación se audita sin incluir la dirección.

La tabla DIAN 13.4.3 `Municipios-CityName` no acredita por sí sola una
equivalencia DIAN vigente para cada código DANE. La Caja DIAN FE 1.9 v2026-2
identifica la tabla en control de cambios, pero la entrada disponible no
establece intervalo de vigencia para sus filas. Por ello el borrador conserva
el candidato de municipio con estado pendiente, muestra la fuente DANE y no
equipara los números de DIVIPOLA con `CityName`. Si falta fecha fiscal de
evaluación, informa `EVALUATION_DATE_UNAVAILABLE`. La dirección fiscal
declarada, la referencia DANE, el candidato DIAN y el maestro actual se
presentan como fuentes diferenciadas; una ubicación capturada no significa
validación DIAN ni autoriza emisión.

La evidencia técnica de las tablas oficiales es la descrita en el Anexo FEV
1.9 §13.2.9 y en las tablas 13.4.1 (país), 13.4.2 (departamentos) y 13.4.3
(municipios/`CityName`). El catálogo DIAN conserva versión y vigencia sin
resolver mientras la fuente no las sustente por tabla. No se inventa una
equivalencia ISO para el código departamental numérico DANE ni se utiliza
MATIAS como autoridad normativa.

PR #439 quedó integrado por squash en `main` como
`2cf333ccd584d1c8803736ba76629675505b628b`. El reporte de cierre registra CI
PR `48875189710`, Browser E2E PR `48875189872`, CI post-merge `48876564774`,
Browser E2E post-merge `48876564743`, PostgreSQL/RLS `19/19` y Vercel
post-merge `Success`. Esta entrada actualiza el estado operativo del backlog;
las notas previas permanecen como registro histórico. La nueva ubicación
fiscal se trabaja como incremento local separado en
`codex/h2-issuer-location-20261211`, con base en ese `main`. El formulario y la
API de terceros guardan una declaración fiscal separada de la dirección de
contacto, contrastan el municipio contra DIVIPOLA MGN 2025 y conservan su
procedencia. Las nuevas facturas internas congelan esa declaración como
snapshot aditivo, sin backfill ni efectos contables. El borrador V3 muestra por
separado la ubicación fiscal configurada del emisor, el snapshot del adquirente
y el maestro actual mutable; las coincidencias DIAN cuya vigencia no está
acreditada permanecen pendientes y la emisión no queda autorizada.

La validación local focalizada pasó: API 5 suites/94 pruebas y Web 2 suites/26
pruebas, typecheck API/Web, lint focalizado, build de `@saas/types`, validación
Prisma y formato. Se añadieron casos de aislamiento fiscal a las suites
PostgreSQL/RLS existentes, pero no se ejecutaron localmente sobre la base
persistentemente protegida; quedan para CI, junto con Browser E2E. El
incremento no se ha publicado ni fusionado. No se habilitan MATIAS,
transmisión DIAN, reserva de consecutivos, backfills ni actualización de
Dusema Dev.

### H2 — Responsabilidades tributarias del emisor — 2026-12-11

La configuración conserva separadamente las declaraciones literales de
responsabilidad registradas por el ADMIN y las asociaciones explícitas hacia
candidatos `TaxLevelCode` de DIAN. Una selección queda identificada como
declarativa y técnica; no acredita el RUT, la situación tributaria, el tipo de
tributo de una operación ni la autorización de emisión. El formulario no elige
código por defecto y conserva los valores declarados desconocidos.

El Anexo Técnico FEV 1.9 §13.2.7.6 identifica `cbc:TaxLevelCode` y remite al
workbook de la tabla 13.2.6.1. La hoja de Control de Cambios del snapshot
consultado rotula su fila 10 como 13.2.7.1 y no informa versión, fecha ni
descripción que acredite cambios o vigencia de esa tabla. La Caja DIAN FE 1.9
v2026-2 archivada el 2026-12-04 contiene O-13, O-15, O-23, O-47, O-48, O-49 y
R-99-PN; el workbook 13.2.6.1 tiene SHA-256
`a74350a98f4400189044ab6fc0781075bb89145e0bacbe9589c801a3f4e3c755` y el ZIP
archivado tiene SHA-256
`868bc7ac184f646b47a61e2b3a978c0c195fc958e8ec7b54e95010717aa477e5`. El
micrositio oficial observado el 2026-12-11 continúa publicando FEV 1.9 y su
Caja; esa consulta no re-verificó bytes de una nueva descarga del ZIP. La
adopción general del Anexo desde 2024-05-01 no se transfiere como vigencia
individual al workbook mutable. En consecuencia, los siete valores siguen
siendo candidatos sin `catalogVersion` ni `validFrom` y ninguno elimina
`ISSUER_TAX_RESPONSIBILITY_MAPPING`. R-99-PN no es un valor predeterminado;
el texto del Anexo sobre su uso condicionado tampoco resuelve cómo se aplica
tras las filas adicionales O-48/O-49.

La implementación local añade una selección ADMIN auditada, validación
servidor de declaración y código candidato, evidencia de archivo/hoja/celda,
persistencia JSONB aditiva sin backfill y presentación separada en la UI. El
borrador mantiene pendientes selecciones sin vigencia demostrada, y una
selección fijada a una fuente anterior no se resolverá si cambia el snapshot
vigente. Se conservan zona horaria, ambientes, rangos de numeración e historia;
no se genera XML, reserva numeración, actualiza facturas, transmite ni autoriza
emisión. Fuentes primarias: [Anexo FEV 1.9 §13.2.7.6](https://www.dian.gov.co/impuestos/factura-electronica/Documents/Anexo-Tecnico-Factura-Electronica-de-Venta-vr-1-9.pdf#page=687),
[micrositio técnico DIAN](https://micrositios.dian.gov.co/sistema-de-facturacion-electronica/documentacion-tecnica/),
[Resolución 165 de 2023](https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0165_2023.htm) y
[Resolución 8 de 2024](https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0008_2024.htm).

Validación local focalizada: API 5 suites/76 pruebas; Web 3 suites/35
pruebas; typecheck API/Web, lint focalizado, Prettier focalizado y
`git diff --check` aprobados. No se aplicó la migración ni se ejecutaron las
pruebas PostgreSQL/RLS o Browser E2E localmente. CI ejecuta `prisma migrate
deploy` y Jest completo en PostgreSQL 17 descartable; Browser E2E migra su
PostgreSQL efímero y ejecuta `pnpm test:e2e`. Esos checks, junto con el Preview
automático de Vercel, quedan pendientes de PR. MATIAS permanece NO-GO; no se
transmite a DIAN, no se reserva numeración y no se actualiza Dusema Dev.

### H2 — Clasificación fiscal por línea (2026-12-12)

La preparación V3 mantiene `TAX_CLASSIFICATION` pendiente para cada línea de
Billing. Es correcto no inferirla desde `porcentajeImpuesto`, `impuestos`, un
valor cero, la descripción ni el producto actual. Las líneas de Billing no
conservan un snapshot fiscal versionado; el snapshot aprobado en ADR-028 está
asociado a una línea persistida de factura electrónica, pero el flujo actual de
preparación no crea ni enlaza esa línea. El preflight también clasifica los
borradores electrónicos existentes como historial que requiere revisión.

El Anexo FEV 1.9 §13.2.7.2 identifica `TaxScheme/ID` y `TaxScheme/Name` con la
tabla 13.2.2 “Tributos”; esa referencia no define por sí sola el tratamiento
fiscal de cada producto ni acredita la vigencia de cada entrada. La regla FAX01
aplica solo a tributos que deban reportarse a nivel de ítem y excluye casos
específicos. Se requiere separar el tipo de tributo DIAN del tratamiento
tributario aprobado y su evidencia.

ADR-029 propone un borrador electrónico enlazado e idempotente por factura y
ambiente, con snapshot por línea basado en una decisión tributaria aprobada, y
propone que el preflight distinga un borrador editable sin transmisiones de un
historial de emisión. **Pendiente de decisión de Producto y Contabilidad:**
semántica del campo, identidad/unicidad y ciclo de vida del borrador, fecha de
aplicabilidad, y autoridad/evidencia de aplicación por línea. Hasta resolverlo,
no se implementa una escritura parcial ni se elimina el bloqueo de
clasificación. No hay backfill, modificación de Billing/Ledger, numeración,
XML, MATIAS ni transmisión a DIAN.

### H2 — Identificación fiscal de producto/servicio (2026-12-12)

ProductService conserva una selección explícita por ADMIN, separada del UUID
interno del SaaS y de cualquier SKU comercial. La selección contiene entre una
y tres referencias estándar por producto; cada nueva línea Billing copia esa
selección como snapshot inmutable con procedencia `PRODUCT_DEFAULT`, o registra
`NOT_SELECTED`. Líneas manuales sin producto quedan sin selección; las líneas
históricas conservan los tres campos nuevos en NULL y no se rellenan. La
preparación fiscal proyecta únicamente el snapshot de InvoiceItem, muestra
estándar, código y agencia como valores informados por la empresa y mantiene
`PRODUCT_SERVICE_REFERENCE` pendiente. No consulta el ProductService actual ni
convierte una selección en una resolución fiscal.

El Anexo Técnico FEV 1.9 tabla 13.3.5 identifica los esquemas 001 (UNSPSC,
agencia 10), 010 (GTIN, agencia 9), 020 (Partida Arancelarias, agencia 195) y
999 (estándar del contribuyente; requiere nombre declarado y no usa agencia).
La regla CAZ09 permite hasta tres codificaciones estándar por artículo. Para
la captura se valida forma según la evidencia disponible: UNSPSC con 8 dígitos,
GTIN con 8/12/13/14 dígitos y dígito de control, y subpartida nacional con 10
dígitos. Estas comprobaciones no verifican que el código exista, pertenezca al
artículo, esté vigente o resulte aplicable a una operación. Para 999 no se
infiere una forma de código.

La fila del esquema DIAN y el código de producto son datos diferentes. El
snapshot conserva agencia y candidato del esquema por separado del código
informado. Ni el esquema ni el catálogo del código tienen `schemeVersion`,
`codeCatalogVersion` o `validFrom`: la fila 13.3.5 del snapshot Toolbox no
registra versión/fecha y el catálogo de códigos no se verificó. La guía CCE
consultada fundamenta únicamente la forma UNSPSC; no se usa el archivo descargable
para afirmar membresía o vigencia de códigos. `codeSource` queda como
`TENANT_ASSERTED`.

La documentación MATIAS describe `lines[].code` como código del ítem y
`type_item_identifications_id` como un ID de tabla de su API, con valor por
defecto 4. No se encontró un mapeo contractual entre esos IDs del proveedor y
los `schemeID` DIAN de producto; ambos conceptos permanecen separados. No se
preparan payloads, no se llama a MATIAS ni a DIAN y no se habilita emisión. La
clasificación/tratamiento tributario por línea continúa bajo H2 anterior y
ADR-029; las referencias de producto no la sustituyen.

Fuentes primarias consultadas: [Anexo Técnico DIAN FEV 1.9, CAZ09–CAZ13 y tabla
13.3.5](https://www.dian.gov.co/impuestos/factura-electronica/Documents/Anexo-Tecnico-Factura-Electronica-de-Venta-vr-1-9.pdf#page=526),
[DIAN FAQ sobre subpartida arancelaria de 10 dígitos](https://www.dian.gov.co/atencionciudadano/Paginas/Tramites-y-Servicios-bkup.aspx),
[DIAN, Formulario 500 de 2026](https://www.dian.gov.co/atencionciudadano/formulariosinstructivos/Formularios/2026/Formulario_500_2026.pdf#page=3),
[preguntas frecuentes DIAN de trámites aduaneros](https://www.dian.gov.co/tramitesservicios/tramites-y-servicios/Paginas/tramites-aduaneros.aspx),
[guía CCE sobre estructura UNSPSC](https://www.colombiacompra.gov.co/wp-content/uploads/2025/05/Guia-de-Codificacion-ByS-V3-2026-Final.pdf#page=2),
[GS1 sobre formatos GTIN](https://support.gs1.org/support/solutions/articles/43000734355-what-is-the-required-format-of-gtin-in-gs1-edi-standards-),
[MATIAS campos de facturación](https://docs.matias-api.com/docs/billing-fields/) y
[MATIAS tablas públicas DIAN](https://docs.matias-api.com/docs/endpoints/public-dian/).

### H2 — Revisiones persistentes del borrador fiscal — 2026-12-13

PR #446 quedó integrado en `main` como `04cab0f670c3841f4bba6dfd5b3d431204ba1f79`.
El borrador conserva revisiones históricas append-only y exactamente un
puntero activo por tenant, factura interna y ambiente. La sustitución exige
motivo, autorización, idempotencia y control de concurrencia; se rechaza si el
documento tiene numeración, transición, intento/transmisión o resultado
ambiguo. No reabre documentos fiscales ni modifica Billing, Ledger,
numeración, XML o transmisión.

CI posterior al merge pasó (220 suites; 2.731 pruebas aprobadas, 22 omitidas),
incluido `product-tax-declarations.postgres.spec.ts` contra PostgreSQL 17/RLS;
Browser E2E posterior al merge pasó. Para el candidato, Browser E2E fue 38/38,
Vercel Preview pasó y una revisión independiente aprobó la corrección del
SQLSTATE PostgreSQL `40001` a conflicto HTTP 409. La semántica fiscal de
`TAX_CLASSIFICATION`, la fecha de aplicabilidad y la autorización de emisión
siguen pendientes; MATIAS permanece NO-GO y no se transmite a DIAN.

### Preparación operativa de DUSEMA V1.0 — almacenamiento y correo — 2026-12-13

- **Cloudflare R2 en el VPS — pendiente:** completar configuración de un bucket
  privado dedicado al entorno, aislamiento tenant-scoped, credenciales de
  mínimo privilegio limitadas al bucket y pruebas de recuperación de archivos
  (lectura, checksum y restauración controlada). No migrar soportes ni activar
  R2 hasta validar privacidad, aislamiento y recuperación en el entorno objetivo.
- **OCI Email Delivery — pendiente:** completar transporte SMTP seguro, dominio
  remitente aprobado, SPF, DKIM y DMARC, y pruebas de entrega transaccional con
  verificación del resultado. La configuración del proveedor y DNS no se
  considera acreditada por pruebas con mocks o Mail Sink.
- **Pruebas de correo:** conservar Mail Sink como destino predeterminado de
  pruebas; impedir envíos reales accidentales desde tests, fixtures y entornos
  de validación. Los envíos reales requieren configuración explícita y una
  comprobación del entorno y destinatario.
- Esta preparación no autoriza contratación, ampliación de planes ni cambios
  remotos de R2, OCI o DNS.

### Estado comprobado para preparación del piloto — 2026-12-14

- **Correo — código preparado, operación OCI pendiente:** el runtime ya usa un
  transporte SMTP configurable (`EMAIL_SMTP_HOST`, `EMAIL_SMTP_PORT`, remitente,
  autenticación y TLS); exige TLS implícito o STARTTLS obligatorio en producción
  y fija TLS 1.2 mínimo. `ops:delivery-preflight` valida endpoint regional OCI,
  conexión y autenticación sin enviar mensajes. PR #458 (`10a65a52`) corrigió
  escape HTML de nombres/texto/enlaces en recuperación e invitaciones y rechaza
  enlaces que no sean HTTP(S) absolutos sin credenciales. Pasaron las pruebas
  focalizadas y CI/Browser E2E del PR y del merge. `auth-smoke.spec.ts` ya cubre
  recuperación con SMTP aislado; no se duplicó. No se usaron credenciales OCI ni
  se envió correo externo. Antes de activarlo aún se requieren endpoint de región
  y remitente aprobados, secretos en la custodia del entorno, SPF/DKIM/DMARC,
  verificación SMTP TLS y una entrega real controlada con resultado de rebote y
  recuperación comprobado. Mail Sink sigue siendo el destino de pruebas.
- **Archivos privados — código con guardas; R2 real pendiente:** PR #459
  (`4278ee1f`) impide servir un objeto cuando su longitud difiere de los bytes
  registrados para el documento, antes de registrar la descarga. La consulta y
  autorización tenant-scoped se conservan; los PDFs históricos sin tamaño
  conocido siguen siendo compatibles. El CI ejecutó las pruebas API y
  PostgreSQL/RLS, el Browser E2E y Vercel Preview. Esto detecta truncamiento por
  longitud, no corrupción de igual tamaño, y no acredita un bucket R2 real ni
  su aislamiento. El preflight R2 existente hace un round-trip sintético con
  hash y borrado; sus pruebas usan mocks y no se ejecutó con credenciales. Antes
  de activar R2 se deben verificar bucket privado por entorno, credencial mínima
  limitada al bucket/operaciones y namespace de documentos, descargas cruzadas
  denegadas, upload/read/checksum/delete/recuperación reales y limpieza
  comprobada. El mecanismo actual de credenciales temporales limita prefijos
  para exportaciones de PILA y desembolsos; no acredita un permiso equivalente
  para documentos generales. Además, `GeneratedDocumentsService.remove` elimina
  el registro pero no el objeto: definir retención y tratamiento de objetos
  huérfanos antes de cambiar el almacenamiento o la semántica de borrado. No
  migrar los archivos existentes en esta etapa.
- **Onboarding y soporte — recorrido sintético demostrado:** la aceptación
  integrada previa de empresa nueva hasta primera operación financiera y la
  recuperación de acceso mediante SMTP aislado ya están cubiertas por CI. PR
  #460 (`1bb1fc4c`) corrigió el acceso directo a `/usuarios`: solo un ADMIN
  verificado habilita consultas y acciones administrativas; un OPERADOR recibe
  orientación de permiso y una identidad con error no reutiliza datos ADMIN
  cacheados. Pasaron las pruebas focalizadas (3 casos), CI, Browser E2E, Preview
  y checks posteriores al merge. Esto no implementa registro comercial público,
  pagos o suscripciones, ni demuestra operación con clientes reales. El
  administrador de la nueva empresa todavía debe completar la configuración
  requerida por los flujos contables antes de su primera operación; no se
  establecen valores contables o fiscales automáticos.
- **Criterio del piloto:** estos resultados acreditan código y recorridos
  sintéticos en CI, no aprobación del piloto comercial. El piloto seguirá
  pendiente hasta verificar la configuración externa autorizada, aislamiento y
  recuperación de archivos, entrega real de correo, onboarding de una empresa
  piloto con sus parámetros revisados, y procedimientos de soporte y
  recuperación. No se activa R2/OCI, no se migra almacenamiento y no se cambia
  el estado de MATIAS, que permanece NO-GO.

### Integridad documental y preparación de entrega externa — 2026-12-14

- **Integridad documental (PR #462 integrado en `main@19232fc`):** agrega
  checksums SHA-256 opcionales para documentos generales. Comprueba hash y tamaño
  antes de entregar bytes; la corrupción con longitud idéntica ya no pasa
  inadvertida. Los documentos anteriores sin checksum quedan `UNVERIFIED`, sin
  hash inventado ni backfill; las respuestas públicas exponen el estado, no el
  digest. CI ejecutó persistencia e invisibilidad entre tenants con PostgreSQL/RLS.
- **Claves y acceso R2:** el código integrado rechaza keys no canónicas antes del
  SDK; los accesos ordinarios de documentos consultan `tenantId`, reconstruyen
  la clave canónica y verifican tamaño/checksum. Las credenciales temporales R2
  existentes siguen limitadas a exportaciones PILA y desembolsos, no a
  documentos generales. Una credencial de servidor limitada al bucket conserva
  alcance sobre todos sus objetos; la separación entre tenants depende del API
  y no constituye aislamiento a nivel de credencial del proveedor.
- **Candidato de Compose/runner, PR pendiente:** añade un overlay explícito de
  Dusema Dev que deja local/Mail Sink como default, habilita R2/OCI solo por
  perfil, reserva una red Dusema de salida para API y runners one-shot, monta
  secretos con `*_FILE` y exige una guarda de identidad/confirmación antes de
  iniciar el API. El preflight empaquetado en la imagen no realiza llamadas si
  se ejecuta sin flags. Su validación de Compose/imagen en red `none` no equivale
  a preflight real de R2, autenticación SMTP ni entrega de correo. No se activa
  proveedor, no hay migración de objetos y no se modifica VPS. La activación del
  runtime R2 sobre la demo persistente queda bloqueada: `STORAGE_PROVIDER` es
  global para la API y aún no hay lectura dual de objetos locales en `uploads`.
- **Retención propuesta, pendiente de Producto/Legal:** mantener la eliminación
  física desactivada. La acción actual puede borrar una fila y dejar el objeto
  almacenado; una referencia de expediente puede quedar desacoplada. Antes de
  automatizar cambios, definir periodos por clase documental, solicitudes de
  eliminación y legal hold. Reconciliar huérfanos primero en modo de solo
  lectura; cualquier tombstone, purga o reparación debe preservar auditoría y
  referencias publicadas y requerirá reglas aprobadas. No se implementa una
  política comercial de retención por inferencia.
- **Activación externa finita:** requiere (1) confirmar la suscripción y el uso
  de Cloudflare/OCI vigentes y poder mantener el límite de USD 5; (2) bucket R2
  Standard privado por entorno y token de lectura/escritura limitado a ese
  bucket; (3) identidad IAM SMTP dedicada, endpoint regional, remitente aprobado
  y SPF/DKIM/DMARC en DNS; (4) custodia fuera de Git con propietario/grupo/modo
  exigidos; (5) autorización separada para el preflight R2 (escritura/lectura/
  borrado), autenticación SMTP y un correo de prueba; y (6) pruebas de acceso
  cruzado, integridad/recuperación, logs y consumo antes de declarar el piloto
  habilitado. La cuenta/bucket-level credencial R2 no ofrece límites por tenant
  para documentos generales. Ninguna activación ocurrió en el candidato.
