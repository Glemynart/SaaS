# GOAL-02 — Desembolsos integrados y preparación de instancia limpia Dusema

- Fecha de corte: 2026-12-09
- Repositorio: Glemynart/SaaS
- Goal activo: GOAL-02 — Evolución Financiera y Cumplimiento Electrónico

## Dictamen ejecutivo

**N2D.4 está integrado en código y validado por CI/E2E. El siguiente paso es una instancia limpia de desarrollo Dusema en el VPS; no es un release comercial.**

- PR #422 está fusionado. La punta de origin/main fue verificada como e64aa0f55b75e6f2acbae3333280d88a793d8c53.
- PR #394 también está fusionado desde el 6 de diciembre de 2026, merge ca254b076d0246e8b9f1dbdf3e2009dbaeeda4f8. PR #395 permanece integrado desde el 17 de noviembre, merge 2be8c6bd58751ae10d156f94d491f489565636cd.
- El candidato local de desembolsos b2b479345d4073a4f59c6a953924dfa633641b84 tiene el mismo árbol que origin/main. No se creó otra rama para esos cambios.
- Los checks post-merge CI y Browser E2E de #422 terminaron SUCCESS. La comprobación Vercel de PR fue SUCCESS y el Preview observado figuró Ready. No se verificó desde el dashboard el estado final de Production ni la factura.
- El flujo integrado cubre declaración de desembolso, soporte privado, verificación, reverso, recuperación de respuesta perdida, reintento con la misma clave e aislamiento entre tenants. Esto no significa que el API de la VPS tenga ya el esquema ni el código compatible.
- El propietario confirma que Dusema sigue en etapa precomercial, no tiene clientes activos ni datos reales de clientes; las interrupciones temporales son aceptables. No se requieren continuidad comercial ni reconstrucción de datos históricos sintéticos para esta instancia.

La instancia histórica llamada staging comparte una red Docker externa con PostgreSQL y Redis de `la-oficina-nitida`; su API reportó la base `oficina_nitida` y el rol `saas_api_runtime`. No se debe actualizar ni usar ese stack para validar el esquema nuevo. La diferencia histórica entre 62 migraciones aplicadas en esa instalación y las 132 de `main@e64aa0f5` ya no es un requisito de release: por decisión del propietario, el destino será una instalación limpia con una base nueva y vacía, aplicando el conjunto completo de migraciones actuales. No se migrarán datos históricos sintéticos ni se modificarán migraciones versionadas.

**Estrategia vigente — instalación limpia precomercial:** preparar en el VPS existente un proyecto Dusema independiente, con PostgreSQL propio, volumen, redes privadas y credenciales exclusivas, migrator separado y runtime de mínimo privilegio. El código se fijará a un SHA de `main`; se construirá nativamente en ARM64 y se conservará la imagen en el almacén Docker local del VPS, sin publicar GHCR. Se cargarán únicamente fixtures sintéticos. El despliegue aún no se ejecutó: faltan la autorización remota acotada que se detalla en la sección 7 y la verificación del mecanismo disponible para obtener el código sin exponer credenciales.

## 1. Cierre de N2D.4

| Dimensión                                          | Estado     | Evidencia                                                                                                     |
| -------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------- |
| API y migración de desembolsos                     | INTEGRADAS | PR #395, merge 2be8c6bd                                                                                       |
| UI y BFF                                           | INTEGRADOS | PR #394, merge ca254b07                                                                                       |
| Recuperación/idempotencia del alta ambigüa         | INTEGRADA  | PR #422, merge e64aa0f5                                                                                       |
| Pruebas PostgreSQL del candidato                   | APROBADAS  | 13 pruebas RLS AuditLog + 14 pruebas PostgreSQL de desembolsos, en el laboratorio de PR #422                  |
| Pruebas de servicio                                | APROBADAS  | 18 pruebas del servicio de desembolsos, reportadas por CI/PR                                                  |
| Browser E2E                                        | APROBADO   | Flujo de respuesta perdida tras persistir, recarga, misma clave, soporte privado y denegaciones entre tenants |
| CI y Browser E2E post-merge                        | APROBADOS  | Runs de push para e64aa0f5: CI y Browser E2E SUCCESS                                                          |
| Aplicación del esquema y release del API en la VPS | PENDIENTES | La instancia observada sigue en una ruta de red compartida; no se migró ni desplegó                           |

Las pruebas listadas son evidencia previa del merge (#422) y de los checks de GitHub, no pruebas vueltas a ejecutar en esta revisión. La incidencia del bootstrap redundante del laboratorio se conserva: el intento previo salió 1 y no se cuenta como aprobado. El lanzador actual lo informa como advertencia solo cuando el finalizador y ambas suites PostgreSQL constan exitosos. No hay evidencia suficiente para atribuir un defecto reproducible al código del lanzador ni para corregirlo sin reactivar el laboratorio protegido; no se cambió.

## 2. Revisión Git y de integración

- origin/main remoto: e64aa0f55b75e6f2acbae3333280d88a793d8c53.
- PR #422: MERGED, base main; merge SHA e64aa0f55b75e6f2acbae3333280d88a793d8c53.
- PR #394: MERGED, base main; merge SHA ca254b076d0246e8b9f1dbdf3e2009dbaeeda4f8.
- PR #395: MERGED, base main; merge SHA 2be8c6bd58751ae10d156f94d491f489565636cd.
- Los checks de workflows de #422 para el HEAD de PR y el merge en main fueron CI SUCCESS y Browser E2E SUCCESS. El check/status de Vercel fue SUCCESS; comentario del bot mostró Preview Ready el 9 de diciembre.
- No se cambió el workflow de imagen del API, la configuración Vercel ni la integración GitHub.

La rama de certificación de desembolsos está limpia y su árbol equivale a main tras el squash merge. Se conserva su worktree local para no retirar recursos ignorados ni datos cuyo ciclo de vida no está revisado. La rama histórica MATIAS conserva sus cuatro commits propios; el candidato MATIAS limpio sobre e64aa0f5 conserva esos cuatro commits y excluye los tres commits de nómina ya integrados. Ambos worktrees siguen limpios. No se eliminó ninguna rama o worktree. No se accedió al worktree PILA.

## 3. Inventario de VPS — observación de solo lectura

La consulta SSH de solo lectura y las comprobaciones sanitizadas de contenedores/runtime se registraron el 2026-12-09. No se leyeron variables de entorno, archivos de secretos ni filas de negocio.

| Componente                       | Observación                                                                                                                                                                                                                                                                                                           |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host                             | ARM64 / aarch64; Docker linux/arm64; 4 CPU; 23 GiB RAM; aproximadamente 21 GiB libres en el momento observado; sin swap. Sistema raíz/daemon: 45 GiB, 17 GiB usados y 28 GiB disponibles.                                                                                                                             |
| API del proyecto llamado staging | Contenedor healthy con imagen ghcr.io/glemynart/saas/api@sha256:b5e441d62986632b09e301dc1dcbe7fbd067afcf9f6ecbebaa48c3a52a2be6d8, arquitectura linux/arm64 y etiqueta de revisión 629375cf0378472f22ade09beda460741a8af6bf. No corresponde a e64aa0f5.                                                                |
| Compose activo observado         | Directorio /home/ubuntu/la-oficina-nitida/staging; archivo docker-compose.yml.                                                                                                                                                                                                                                        |
| Caddy de staging                 | Running; no se observó healthcheck configurado.                                                                                                                                                                                                                                                                       |
| Base y rol informados por la API | PostgreSQL 17.10; base oficina_nitida; rol saas_api_runtime. La transacción de diagnóstico fue explícitamente READ ONLY y no leyó datos de negocio.                                                                                                                                                                   |
| Migraciones en esa base          | 62 aplicadas, 0 sin terminar y 0 revertidas. El código fuente asociado al contenedor también contenía 62 migraciones, coincidentes con esa lista. No existe allí employee_disbursements ni employee_disbursement_reversals y falta 20261117130000_employee_disbursements_verified.                                    |
| Privilegios runtime              | LOGIN; sin SUPERUSER, CREATEDB, CREATEROLE, REPLICATION ni BYPASSRLS; sin membresías observadas. Sin embargo, SELECT/INSERT/UPDATE/DELETE estaban concedidos sobre \_prisma_migrations. Aunque no se observó TRUNCATE, ese DML permite alterar historial de migraciones y es un bloqueo de seguridad para el release. |
| Roles bootstrap/migrator         | No se verificaron mediante autenticación independiente en el servicio actual. La comprobación de runtime no acredita su existencia ni sus permisos.                                                                                                                                                                   |
| Red                              | API y Caddy de staging comparten la red Docker externa la-oficina-nitida_laoficina con los servicios PostgreSQL y Redis productivos. Es bridge e internal=false. No se modificó ni se probó conectividad adicional.                                                                                                   |
| Almacenamiento de archivos       | La API monta /app/uploads desde /home/ubuntu/la-oficina-nitida/staging/uploads. No se verificó que R2 sea consumidor operativo ni que este bind esté cubierto por un backup restaurable.                                                                                                                              |
| Configuración/secretos           | No inspeccionados. No se infiere APP_ENVIRONMENT, URL de base, R2, SMTP ni otros valores.                                                                                                                                                                                                                             |
| Costo OCI/VPS                    | DESCONOCIDO; no se consultó facturación.                                                                                                                                                                                                                                                                              |

El nombre staging no demuestra aislamiento: el dato observado es que el proyecto de API staging usa una red compartida con el PostgreSQL/Redis productivos y reporta oficina_nitida. No se leyeron ni modificaron datos y no se afirma que la base carezca de información real.

La documentación deploy/README.md describe otro directorio futuro, staging-isolated. No corresponde al Compose activo observado. No ejecutar esos comandos sobre la instalación actual ni tratar ese diseño documental como infraestructura ya creada.

## 4. Esquema limpio y compatibilidad

### Evidencia histórica del entorno anterior

En la observación del 2026-12-09, el contenedor de API correspondía al commit `629375cf0378472f22ade09beda460741a8af6bf`; esa instalación registraba 62 migraciones completadas y ejecutaba sobre `oficina_nitida`. La referencia verificada de `origin/main` era `e64aa0f55b75e6f2acbae3333280d88a793d8c53`, con 132 directorios de migración bajo `apps/api/prisma/migrations`. El rol de runtime observado tenía DML sobre `_prisma_migrations`.

Estos datos describen el stack anterior y justifican no conectarle la nueva API ni aplicar allí migraciones. **No son una exigencia de reconstruir las 62 migraciones ni de hacer upgrade de esa base.** Tampoco autorizan a modificar, borrar o sustituir recursos del proyecto `la-oficina-nitida`.

### Ruta de instalación aprobada por estrategia

1. Fijar un SHA actual de `main` y verificar que el checkout/artefacto corresponde exactamente a ese SHA.
2. Aprovisionar una base PostgreSQL nueva y vacía, en un volumen propio del proyecto Dusema; sin copiar datos, importar dumps ni realizar backfills.
3. Ejecutar en esa base el bootstrap de roles y luego `prisma migrate deploy` con identidad `migrator` separada. La referencia e64 tenía 132 migraciones; antes de la ejecución se contará el conjunto del SHA elegido y se aplicará el conjunto completo que contiene, no un delta respecto al entorno antiguo.
4. Arrancar API como `runtime`, verificar identidad de base/rol, privilegios mínimos, RLS y rechazo de acceso a `_prisma_migrations`; poblar únicamente datos sintéticos.
5. Conservar la DB nueva independiente aunque una migración falle; corregir sobre esa instalación controlada o recrear únicamente recursos que tengan etiquetas e identidad inequívocas del proyecto nuevo y autorización expresa.

La validación de CI y Browser E2E de `main@e64aa0f5` demuestra que la suite se ejecutó sobre PostgreSQL efímero en GitHub. No demuestra que ese job usara roles separados: el workflow de CI aplica migraciones como `postgres`. Por ello el nuevo entorno debe validar por conexiones autenticadas independientes los roles bootstrap/migrator/runtime y los privilegios efectivos.

El laboratorio local `deploy/local-staging` es una referencia técnica, no un destino que deba reanudarse ni Compose aprobado para la VPS. El código refleja credenciales y servicios separados, PostgreSQL privado, y SMTP/R2 locales/deshabilitados; la mezcla de worktrees que ya se detectó en sus recursos permanece intacta. La validación local completa continúa separada de la instalación nueva del VPS.

## 5. Construcción ARM64 en el VPS existente

El host observado es ARM64 nativo (`aarch64` / Docker `linux/arm64`), por lo que es el candidato disponible para construir y ejecutar sin QEMU. No se ha construido ni iniciado una imagen nueva. La imagen antigua observada pertenece a `629375cf`, no al `main` de referencia.

El procedimiento futuro construirá API y Web desde el SHA fijado y conservará las imágenes únicamente en el almacén Docker local del VPS; no requiere GHCR, bucket, servicio nuevo ni artefacto público. `deploy/Dockerfile.api` fija pnpm `11.6.0` y usa lockfile congelado; sin embargo, usa tags de Node sin digest y paquetes APT de Chromium/fonts desde repositorios mutables. Antes de llamar al resultado reproducible byte a byte, habría que fijar bases y paquetes APT. Como criterio de instalación precomercial, se registrarán SHA fuente, `linux/arm64`, digest local de cada imagen, versiones de Node/pnpm/Prisma/Chromium y logs de build sanitizados.

Las pruebas de aceptación ARM64 incluirán generación de Prisma Client, build e inicio de API/Web, health/readiness, migración limpia, rol runtime autenticado, RLS multi-tenant, facturación interna, Ledger, nómina, desembolsos, autorización/descarga de soportes privados, Chromium y PDF real, y Browser E2E. Esta ruta no activa el workflow inerte ni publica imágenes.

## 6. Backups, capacidad de recuperación y costo

La lectura sanitizada del estado del host mostró dusema-postgres-backup.timer loaded/active/enabled. La ejecución observada del 8 de diciembre terminó con resultado success; en una ventana acotada del journal se observaron marcadores de completado, aceptación OCI y checksum, sin marcador de error. No se copiaron logs crudos ni valores secretos. Esto demuestra ejecución de job y marcadores, no que el artefacto pueda recuperarse ni que su checksum pueda volver a verificarse desde un restore.

La documentación reportó una restauración manual el 23 de octubre; el job periódico también se observó exitoso el 8 de diciembre. Ninguno se toma como prueba de recuperación del nuevo entorno. La cobertura de los uploads nuevos debe diseñarse aparte. La restauración histórica deja de ser un prerrequisito para crear la instancia limpia porque no se conservarán datos históricos sintéticos; backups y restore siguen siendo una capacidad de producto que debe desarrollarse antes de una operación comercial.

Costos monetarios de Vercel y OCI no verificados. La última evidencia aportada por el propietario (6 de diciembre) indicó Functions Storage 1.84/10 GB y Deployment Storage 959.96 MB/10 GB. Esos valores son almacenamiento, no factura; no hay nueva lectura del dashboard ni margen monetario confirmado frente al límite USD 5. No hubo contratación ni consumo remoto iniciado por esta revisión.

## 7. Procedimiento de instalación limpia y autorización remota mínima

### Topología objetivo

- Un Compose project nuevo, con nombre y directorio inequívocos de Dusema; no reutilizar `/home/ubuntu/la-oficina-nitida/staging` ni la red externa `la-oficina-nitida_laoficina`.
- PostgreSQL propio con volumen nuevo, sin puerto publicado. Una red `internal: true` dedicada conecta DB, bootstrap de una sola ejecución, migrator y API.
- API/Web del SHA actual de `main`. Mantener la DB en una red `internal: true` y sin puertos publicados. Si la prueba de puerto en Linux requiere una red de ingreso separada, conectarle solo Web/API y publicar únicamente en loopback para acceso por túnel SSH; no tocar Caddy, DNS, certificados ni dominios existentes. La [documentación de Compose](https://docs.docker.com/compose/how-tos/networking/#internal-networks) indica que una red interna no tiene gateway externo y que un servicio conectado también a una red pública sí puede salir a Internet; por eso no se afirmará aislamiento de egress solo por separar la red DB. La topología de ingreso y su egress deben comprobarse antes de exponer la UI.
- Credenciales exclusivas del nuevo proyecto: bootstrap deshabilitado después de inicializar roles, migrator separado y runtime con DML estrictamente necesario sin acceso a `_prisma_migrations`. Materializar los secretos en archivos con propietario/permisos restrictivos; no pasarlos como argumentos ni registrarlos.
- La configuración actual expone `REDIS_URL`, pero la búsqueda del código API no encontró un consumidor runtime. Se omite Redis del primer arranque para no añadir un servicio sin uso; si una prueba funcional del SHA fijado demuestra dependencia, se provisionará Redis Dusema con red/volumen propios, sin conectarlo a Redis de `la-oficina-nitida`.
- SMTP apuntará a sink local o permanecerá deshabilitado. R2 y MATIAS/DIAN estarán desactivados. El almacenamiento de documentos será un volumen privado exclusivo de Dusema.
- Egress externo cerrado por defecto para PostgreSQL. La API no necesita SMTP, R2 ni MATIAS en esta certificación; las llamadas de actualización de dependencias/build se realizan durante el build bajo control, no desde el runtime. Si API/Web necesitan una segunda red no interna para ingreso, revisar el egress que esta habilita y no cambiar el firewall Docker global sin autorización explícita y un análisis de impacto.

### Secuencia propuesta

1. Registrar SHA exacto de `origin/main`, espacio libre, recursos Docker, identidades y nombres propuestos; confirmar que el nuevo path y los identificadores de recursos no existen y que ningún recurso objetivo pertenece a `la-oficina-nitida`.
2. Confirmar un mecanismo ya autorizado y de mínimo privilegio para traer el código del SHA al host. Si requiere credenciales nuevas o de escritura, detenerse hasta que el propietario prepare acceso read-only seguro.
3. Crear solo el directorio y los recursos nuevos etiquetados `owner=dusema-dev-clean` y el SHA; construir localmente en ARM64 y registrar digest/versiones.
4. Crear volumen/base vacíos, ejecutar bootstrap, verificar roles por autenticación real y ejecutar el migrator contra el nuevo DB. Comprobar exactamente el número de migraciones del SHA.
5. Ejecutar seed sintético, runtime checks, health/readiness y pruebas de dominios (Billing, Ledger, payroll, disbursements, archivos privados, RLS), seguido de Browser E2E y Chromium/PDF. Verificar desde el host real de ARM64 que el acceso por loopback/túnel funciona y que ni PostgreSQL ni Redis tienen bindings de host; la limitación de port-forwarding observada en Docker Desktop no predice el resultado en Linux.
6. Mantener el nuevo entorno solo en loopback/túnel SSH. No conmutar Caddy ni modificar los servicios existentes. Tras aceptación, decidir separadamente si se deja temporalmente en paralelo o se autoriza detener un servicio específico; no borrar recursos ni volúmenes antiguos.
7. Si falla, detener únicamente contenedores del nuevo proyecto usando su identidad exacta y preservar volumen/logs sanitizados para diagnóstico. No tocar stacks, redes, volúmenes ni Caddy compartidos; la recuperación es volver a la situación anterior sin migraciones ni cambios sobre recursos previos.

### Autorización y precondiciones para la escritura remota

La autorización explícita del propietario está concedida en esta conversación para crear el nuevo directorio Compose de Dusema, redes/volúmenes etiquetados, credenciales sintéticas exclusivas en archivos protegidos, imágenes ARM64 solo en Docker local, PostgreSQL vacío, aplicar migraciones completas del SHA aprobado de `main`, cargar fixtures sintéticos y arrancar API/Web exclusivamente en loopback para las pruebas enumeradas. No autoriza modificar, detener, eliminar, conectar ni reutilizar ningún recurso de `la-oficina-nitida`; tampoco autoriza puertos públicos, Caddy/DNS, credenciales productivas, GHCR, servicios contratados ni transmisión fiscal.

La autorización no sustituye el preflight inmediatamente anterior a la escritura. Antes de crear el directorio o recursos deben volver a verificarse ARM64, CPU/memoria/disco libres, identidad del host, ausencia de colisiones en ruta, nombres, subredes y puertos, y acceso anónimo de solo lectura al SHA exacto de `main`. Se detendrá esa operación si cualquier recurso objetivo tiene propiedad ambigua o si el margen proyectado puede superar USD 5. El plan no crea VM, disco, IP, bucket ni servicio facturable; el costo incremental previsto es USD 0 al utilizar la VM y el almacenamiento Docker ya existentes. No se ha consultado la factura OCI ni puede afirmarse que el gasto histórico del tenant sea cero.

La rama de este paquete debe integrarse en `main` antes de instalarlo: el SHA operativo será el `main` resultante, verificado nuevamente con GitHub y `git ls-remote`, no el SHA anterior de base. El checkout será público/solo lectura, limpio y fijado exactamente a ese SHA. Hasta que el paquete esté en `main` y el preflight actual pase, no se han creado directorios, secretos, redes, volúmenes ni contenedores remotos.

### Vercel y GitHub

Se conserva la integración GitHub/Vercel y los despliegues automáticos vigentes; no se cambiará su configuración ni se desconectará Vercel. Según la directiva del propietario, un Preview normal del PR y el despliegue automático asociado al merge son efectos aceptados de la integración. La última medición proporcionada por el propietario es del 6 de diciembre: Functions Storage 1.84/10 GB y Deployment Storage 959.96 MB/10 GB; no es una verificación actual ni una factura, por lo que el costo monetario permanece desconocido. No se harán despliegues manuales. Se observarán los checks y cualquier Preview generado, sin exceder el límite de USD 5.

### Criterios de aceptación del nuevo entorno

Se acepta para uso de desarrollo cuando el SHA fuente y digests locales están registrados; no hay redes compartidas con `la-oficina-nitida`; DB y uploads son exclusivos; la base se confirma vacía antes de migrar y al final tiene todas las migraciones del SHA; conexiones autenticadas verifican los roles bootstrap/migrator/runtime y runtime no tiene DDL ni acceso DML a `_prisma_migrations`; RLS rechaza lecturas/escrituras cruzadas y el contexto ausente falla de forma segura; API/Web, autenticación, Billing, Ledger, nómina y desembolsos pasan sus pruebas; los soportes siguen privados; Browser E2E, Chromium y PDF pasan; SMTP real, R2 y proveedores fiscales permanecen deshabilitados. Esto valida una instancia de desarrollo aislada, no un release comercial ni GOAL-02 completo.

## 8. MATIAS y conservación

El incidente de primera emisión permanece NO-GO por approval_policy=never, sin escalación disponible y sin solicitud POST. Se preservan cuatro commits propios de MATIAS, el ejecutor one-shot, la autorización, el UUID y el hash autorizados en sus worktrees separados. No se volvió a consultar, emitir, conciliar ni alterar el journal. No se accedió al worktree protegido de PILA.

## 9. Validaciones realizadas en esta revisión

- GitHub, consulta de solo lectura: PR #394, #395 y #422; CI y Browser E2E del merge de #422 SUCCESS.
- Git remoto: origin/main coincide con e64aa0f55b75e6f2acbae3333280d88a793d8c53.
- Comparación estática histórica: 62 directorios de migración en el SHA desplegado frente a 132 en `main@e64aa0f5`; se conserva solo como descripción del stack viejo, no como delta de upgrade.
- Lectura SSH/Prisma previa del 2026-12-09 fue solo lectura, con transacción READ ONLY, sin secretos ni filas de negocio.
- pnpm install --offline --frozen-lockfile: completado con 0 paquetes descargados; pnpm 11.6.0.
- `git diff --check`: sin errores de whitespace. `pnpm exec prettier --check` pasó en ambos documentos después de editar.

No se ejecutaron tests, build, Docker/Compose, SQL, migraciones, despliegues, consultas de escritura, llamadas MATIAS ni cambios de recursos. Los resultados de PR citados arriba son evidencia histórica/CI, no una reejecución de esta revisión.

## 10. Estado al cierre del informe inicial

- Rama de documentación: codex/goal02-api-release-readiness.
- Base: e64aa0f55b75e6f2acbae3333280d88a793d8c53.
- Cambios de esta actualización: estrategia de instancia limpia, topología aislada, secuencia de instalación y autorización remota mínima en el informe y backlog.
- Push, PR, merge, migración, despliegue, imagen GHCR, cambio Vercel, acción MATIAS o modificación de recursos: ninguno.

Referencias del repositorio: `docs/goals/GOAL-02-backlog.md`, `docs/goals/GOAL-02-base-financial-regulatory-evolution.md`, `deploy/README.md`, `deploy/local-staging/README.md`, `deploy/Dockerfile.api`, `.github/workflows/api-image.yml` y [documentación de redes internas de Docker Compose](https://docs.docker.com/compose/how-tos/networking/#internal-networks).

## 11. Paquete para la instalación autorizada — 2026-12-09

La autorización de instalación limpia descrita en esta continuidad ya fue
concedida por el propietario. El paquete local `deploy/vps-dev/` contiene:

- Compose de demo persistente y validación descartable, separados por proyecto,
  redes, volúmenes, credenciales, tags ARM64, puertos loopback y labels de dueño
  y SHA en cada servicio/recurso.
- Inicializador de configuración file-backed con secretos sintéticos separados
  para demo y pruebas; no imprime los valores.
- Verificador de Compose que usa `docker compose config` solamente y rechaza
  redes externas, puertos fuera de loopback, base publicada, modos de red no
  previstos, identidades/labels incompletos y recursos compartidos entre ambos
  proyectos.
- Verificador de migraciones que autentica como `staging_migrator` y compara
  nombres y SHA-256 de todos los `migration.sql` contra la imagen fuente.
- Runbook para instalación desde el SHA exacto de `main`, build ARM64 local,
  roles, healthchecks, RLS/E2E sobre otra base, túnel SSH y operación segura.

Validación local actual: `docker compose config` y el contrato para ambos
modelos pasan; ESLint, Node syntax, `bash -n`, Prettier y `git diff --check`
pasan. Estas son verificaciones de configuración/scripts; no se inició Docker,
no se construyó una imagen y no se validó PostgreSQL/RLS o Browser E2E en el
VPS. El paquete requiere revisión e integración en `main`. Antes de escribir en
el host se repetirá el preflight de ARM64, CPU/RAM/disco, identidad, ruta,
subredes, puertos, volúmenes, imágenes y acceso read-only al SHA actual. No se
han creado recursos remotos en esta fase. El costo incremental previsto es USD
0 al usar la VM existente; la factura OCI sigue sin verificarse.

La prueba del contrato Compose se añadió al workflow CI; Vercel mantiene su
conexión y los despliegues automáticos. Se espera el Preview normal del PR y el
deployment automático de `main` al merge, sin despliegues manuales ni cambios
de configuración. El almacenamiento reportado el 6 de diciembre no es una
medición actual ni una factura.

## 12. Instalación limpia y verificación posterior — 2026-12-09

Esta sección reemplaza el estado previo a instalación de la sección 11. La
fuente fijada `eb73c384cbe84ce3dfcc765ab4bdf814a8f8ae12` coincide con
`origin/main`; el checkout remoto está limpio. El host sigue siendo ARM64
nativo. Se construyeron localmente y se ejecutan sin publicar en GHCR:

| Imagen                                                          | Arquitectura  | Digest local                                                              |
| --------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------- |
| `dusema-dev-clean-api:eb73c384cbe84ce3dfcc765ab4bdf814a8f8ae12` | `linux/arm64` | `sha256:bf49a3a079d1be52d09cc550b2503d031f75bf947daaa1e7c43f7b253ba28d81` |
| `dusema-dev-clean-web:eb73c384cbe84ce3dfcc765ab4bdf814a8f8ae12` | `linux/arm64` | `sha256:c068ae0270e6afb7302e205f43c17491b9868cbfcb1a08734eb322a3b3e58a91` |

La base `dusema_release_control_disposable` está en el volumen exacto
`dusema-dev-clean-demo-postgres-data`. Antes de sustituirlo se verificaron su
nombre, labels, mount y pertenencia exclusiva al proyecto; no se usó el prefijo
como único criterio. El nuevo volumen tiene owner/project/SHA registrados. No
se eliminaron otros volúmenes ni se modificó `la-oficina-nitida`. El volumen
privado de uploads se preservó; el inventario previo había reportado cero
archivos, y no se copiaron soportes entre bases.

El verificador autenticado de migraciones confirmó `staging_migrator`, base
correcta, `133/133`, manifiesto exacto de nombres y checksums, cero migraciones
incompletas y cero revertidas. `verify-runtime-role` pasó con conexión real de
`staging_runtime`: bootstrap continúa `NOLOGIN`, runtime no tiene privilegios
DDL ni acceso a `_prisma_migrations`, no hereda roles de migración/mantenimiento
y el contrato del helper tributario requerido está presente. La identidad de
mantenimiento informó `migration_memberships=none`; no quedan membresías
temporales. No se reabrió bootstrap.

API, Web, PostgreSQL y Mail Sink aparecen `healthy`; readiness API y la ruta de
login Web devolvieron HTTP 200. Ningún contenedor del proyecto publica puertos
del host. Las redes database/frontend/mail son `internal=true` y sus miembros
son exclusivamente servicios `dusema-dev-clean-demo`. Las redes conservan
labels de procedencia del stack previo (`5d2cf3a1`); esto no cambia la
identidad de las imágenes/checkout `eb73c384` ni demuestra relación con
`la-oficina-nitida`. Túnel desde PowerShell en Descargas:

```powershell
ssh -N -o ExitOnForwardFailure=yes -o StrictHostKeyChecking=yes -i .\de-pronto.key `
  -L 127.0.0.1:3310:172.22.10.10:3000 `
  -L 127.0.0.1:4000:172.22.11.10:4000 `
  ubuntu@157.137.228.201
```

Abrir `http://127.0.0.1:3310`. El archivo privado de cuentas sintéticas está
en `/home/ubuntu/dusema-dev-clean/secrets/demo/financial-demo-accounts.json`
(owner `ubuntu`, modo `0400`); sus valores no se copiaron a documentación ni a
la conversación. El launcher soporta `start`, `stop`, `status` y `resources`;
usar `start`/`stop` en lugar de `docker compose up` para el ciclo diario, pues
el launcher evita reactivar servicios one-shot.

Los seeds financieros terminaron para Alfa y Beta: cada tenant tiene clientes,
productos, facturación interna y recaudos sintéticos; ambos tienen nómina
causada y comprobante Ledger balanceado. Alfa creó 2 clientes, 3 productos, 4
facturas y 2 recaudos; Beta terminó idempotentemente y no duplicó esos registros.
Los IDs de períodos y comprobantes están disponibles en la evidencia operativa
privada; no son prueba de pago real.

La continuación del recorrido tiene resultado incierto: una llamada posterior
intentó consultar/crear un contrato y un desembolso sintético de Alfa, pero su
salida de herramienta se truncó. La autenticación posterior para reconciliar
respondió repetidamente `HTTP 429` (`ThrottlerException: Too Many Requests`),
sin `Retry-After`; no se repitió ninguna escritura. Por tanto no se afirma si
ese intento alcanzó a crear contrato, desembolso o soporte. Antes de cualquier
reintento deben funcionar lecturas autenticadas y conciliarse los registros
existentes. El login del producto no se reinició ni se alteró su limitador.

Browser E2E 38/38 es evidencia histórica del check post-merge de PR #429, no
una reejecución contra esta instancia. No se ejecutó la suite sobre la base
persistente de demo. Así, el ciclo de actualización PostgreSQL queda cerrado
para la instalación limpia y las membresías del migrator, pero el recorrido de
dos empresas para contratos, desembolsos, soportes privados y aislamiento de
lectura permanece **INCOMPLETO / BLOQUEADO por autenticación 429 y reconciliación
del intento ambiguo**. No se declara la instancia certificada para producción,
ni se ejecutaron operaciones MATIAS/DIAN.

Al momento de la verificación, `/` reportaba 12 GB libres (45 GB total, 33 GB
usados). Los cuatro contenedores principales consumían aproximadamente 259 MB
de RAM conjunta; son mediciones puntuales. No se añadieron servicios
contratados. La factura OCI y el costo monetario histórico no se consultaron,
por lo que no se presenta un costo monetario como verificado.
