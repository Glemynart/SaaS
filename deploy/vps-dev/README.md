# Instancia limpia de Dusema en el VPS existente

Esta guía instala un entorno precomercial independiente en el VPS ARM64
existente. No modifica el stack `la-oficina-nitida`, Caddy, DNS, el firewall,
Vercel ni servicios fiscales. La demo persistente y la validación destructible
usan proyectos Compose, redes, volúmenes, puertos e identidades distintos.

## Topología y límites

- Proyecto demo: `dusema-dev-clean-demo`; base `dusema_release_control_disposable`;
  volúmenes con prefijo `dusema-dev-clean-demo-`.
- Proyecto de pruebas: `dusema-dev-clean-validation`; tiene otra base y recursos
  con prefijo `dusema-dev-clean-validation-`.
- PostgreSQL, API, Web, Mail Sink y trabajos de inicialización solo se conectan
  a redes Compose internas. PostgreSQL no publica puertos.
- API/Web/mail sink publican, respectivamente, `127.0.0.1:4000`,
  `127.0.0.1:3310` y `127.0.0.1:8025` en demo. La validación usa 4010, 3311 y 8026. La UI se abre desde el computador del propietario mediante túnel SSH.
- En la configuración predeterminada no hay gateway de salida en las redes de
  runtime: MATIAS, DIAN y R2 no se configuran, SMTP apunta al Mail Sink local y
  los archivos usan el volumen privado `uploads`. El overlay opcional
  `compose.external-delivery.yaml` agrega una red de salida de propiedad Dusema
  únicamente a la API con el perfil `external-delivery`. Los runners R2 y OCI
  viven en archivos Compose independientes y cada uno recibe únicamente la
  configuración y los secretos de su proveedor; ninguno carga el Compose demo.
- Redis se omite: el código API de este SHA no tiene un consumidor runtime
  demostrado.
- La demo usa PostgreSQL 17.11, `staging_migrator` para migraciones y
  `staging_runtime` para la API. El bootstrap se vuelve `NOLOGIN` al terminar.
- Los nombres de las imágenes locales incluyen el SHA. No se publica a GHCR ni
  a otro registro.

La red `internal` no es una regla de firewall del host. Por ello se valida en
Linux que el túnel entra solo por loopback, que PostgreSQL no tiene binding y
que los servicios no comparten redes con `la-oficina-nitida`. La compilación y
las descargas de dependencias ocurren antes de iniciar los servicios.

## Preparación opcional de R2 y OCI (deshabilitada por defecto)

El archivo `compose.external-delivery.yaml` solo debe añadirse a los dos
Compose canónicos de Dusema (`deploy/local-staging/compose.yaml` y
`deploy/vps-dev/compose.demo.yaml`). No usar
`deploy/docker-compose.staging.yml`: es una composición histórica que se une a
la red compartida `la-oficina-nitida`.

Sin perfil, el overlay no activa API ni Web y no añade el servicio de salida al
modelo Compose efectivo. El modo externo exige el perfil
`external-delivery`, el identificador exacto `dusema-dev-clean-demo`, una marca
de confirmación literal y validaciones fail-closed en
`external-delivery-entrypoint.cjs`. La marca es un control técnico, no una
autorización del propietario. El lanzamiento seguiría sujeto a autorización
independiente y al proceso de ciclo de vida del entorno.

El runtime recibe credenciales como archivos Docker Compose, no como valores de
entorno. Los runners one-shot están separados: R2 solo recibe sus dos archivos;
OCI solo recibe las credenciales SMTP. Ambos se ejecutan sin privilegios, sin
puertos publicados, en la red Dusema de salida y sin iniciar base de datos,
Mail Sink ni otros servicios. Sin argumentos, el CLI solo imprime ayuda, sale
con código 2 y no realiza llamadas. Los preflights reales requieren flags
explícitos: R2 hace una escritura, lectura, comprobación de hash e intento de
borrado de un objeto aleatorio; SMTP realiza una conexión TLS y autenticación,
sin enviar correo.

### Preparación posterior por el propietario

No realizar estos pasos hasta aprobar explícitamente el uso externo y comprobar
el gasto vigente de las cuentas. Este cambio no crea buckets, usuarios OCI,
credenciales, registros DNS, conexiones de proveedor ni cargos.

1. **Cloudflare R2:** verificar cuenta, suscripción y facturación. Crear un
   bucket Standard privado dedicado a Dusema Dev; no habilitar `r2.dev`, dominios
   públicos ni CORS para el navegador. Crear un token S3 `Object Read & Write`
   aplicado únicamente a ese bucket, con expiración si está disponible. Obtener
   endpoint y nombre del bucket desde la consola. El guard admite el endpoint
   estándar y los endpoints jurisdiccionales documentados EU, US y FedRAMP; se
   debe usar exactamente el endpoint que corresponda al bucket. Cloudflare
   requiere una suscripción para crear credenciales y el nivel de permiso del token es por
   bucket, no por tenant. La tarifa y las cuotas se comparten según la cuenta;
   revisar el uso existente antes de cualquier prueba y detenerse si no se puede
   mantener el límite de USD 5. La cuota gratuita publicada no es un tope de
   gasto ni garantiza una factura de USD 0 ([documentación S3](https://developers.cloudflare.com/r2/get-started/s3/),
   [autenticación](https://developers.cloudflare.com/r2/api/tokens/),
   [precios](https://developers.cloudflare.com/r2/pricing/)).
2. **OCI Email Delivery:** seleccionar la región y copiar el endpoint SMTP
   regional desde la consola. Crear un usuario IAM dedicado a envío y generar
   credenciales SMTP Oracle; no usar credenciales de consola/API ni un usuario
   administrador. El administrador OCI debe asignar una política para enviar
   mediante el Approved Sender en su compartimento. La referencia de políticas
   asigna `SmtpSend` a `APPROVED_SENDER_USE`; `use approved-senders` es más
   acotado que `use email-family`. La política vigente
   `Allow group email-delivery to use email-family in tenancy` permanece sin
   cambios y no se considera de mínimo privilegio. Una propuesta para que el
   administrador IAM evalúe, sin aplicarla en este cambio, es:

   ```text
   Allow group email-delivery to use approved-senders in compartment <sender-compartment> where target.approved-sender.emailaddress = 'no-reply@dusema.com'
   ```

   Sustituir el compartimento por el que realmente contiene ese Approved
   Sender y validar la política con el administrador IAM antes de cambiarla.
   OCI indica que el filtro de dirección no se aplica a `ListSenders`; este
   candidato no se ha desplegado ni probado. No conceder `manage email-family`
   a la identidad runtime. OCI documenta además la política del principal
   `EmailDelivery` para leer la configuración de correo; configurarla conforme
   a la guía oficial. La identidad administrativa que crea el dominio,
   DKIM y Approved Sender debe ser separada y limitada al compartimento
   ([referencia de políticas de Email Delivery](https://docs.oracle.com/en-us/iaas/Content/Identity/policyreference/emailpolicyreference.htm)).
   Crear el Email Domain, configurar DKIM con el CNAME generado,
   publicar el SPF correspondiente a la región sin duplicar un registro SPF
   existente, y definir DMARC con un buzón atendido para reportes. Crear y
   verificar el Approved Sender exacto. Para `sa-bogota-1`, esta configuración
   sigue los valores regionales mostrados por la consola del propietario:
   puerto 587, `SMTP_SECURE=false` y `SMTP_REQUIRE_TLS=true`. El runtime exige
   STARTTLS, TLS 1.2 como mínimo y validación de certificado. La página genérica
   de OCI identifica 465 como el puerto TLS estándar, mientras su diagnóstico
   de conectividad enumera también 587; no generalizar este puerto a otras
   regiones y validar una conexión/autenticación real contra el host regional
   antes de habilitar el servicio ([guía inicial](https://docs.oracle.com/en-us/iaas/Content/Email/Reference/gettingstarted.htm),
   [SMTP](https://docs.oracle.com/en-us/iaas/Content/Email/Reference/gettingstarted_topic-Configure_the_SMTP_connection.htm),
   [puertos de conectividad](https://docs.oracle.com/en-us/iaas/Content/Email/Concepts/troubleshooting.htm),
   [credenciales](https://docs.oracle.com/en-us/iaas/Content/Identity/access/working-with-smtp-credentials.htm),
   [SPF](https://docs.oracle.com/en-us/iaas/Content/Email/Tasks/configurespf.htm),
   [DKIM](https://docs.oracle.com/en-us/iaas/Content/Email/Tasks/configure-dkim-using-the-console.htm),
   [dominio y DMARC](https://docs.oracle.com/en-us/iaas/Content/Email/Reference/gettingstarted_topic-create-email-domain.htm)).

3. **Custodia por proveedor:** usar la raíz fuera de Git
   `/home/ubuntu/dusema-delivery-preflight`; cada comando crea bajo ella un
   directorio de laboratorio único con SHA y hora. Mantener cada laboratorio
   privado (`ubuntu`, `0700`) y cada
   directorio `secrets` como `root:1000`, `0750`. El laboratorio R2 contiene solo
   `r2-access-key-id` y `r2-secret-access-key`; el de OCI solo
   `oci-smtp-user` y `oci-smtp-password`. Cada archivo debe ser regular, no
   symlink, `root:1000`, modo `0440`. Su entorno no secreto se guarda por
   separado en `runner.env`, `ubuntu`, modo `0600`. Nunca colocar valores
   secretos en el env-file, argumentos, logs, Git o chat. No usar el directorio
   combinado de credenciales del runtime para estas pruebas.
4. **Contrato de ejecución:** los dos archivos
   `compose.delivery-preflight-r2.yaml` y
   `compose.delivery-preflight-oci.yaml` son Compose independientes. Cada uno
   modela un único servicio, sus dos secretos, una red de egreso propia y sin
   dependencias, volúmenes ni puertos. El servicio va como UID:GID `1000:1000`,
   ARM64, sistema de archivos de solo lectura, sin capacidades, con límite de
   128 MiB y 0,20 CPU, y `restart: no`. Usar una etiqueta de proyecto única por
   intento. La imagen debe existir localmente como
   `dusema-dev-clean-api:<SHA>`, construida desde el checkout fijado; cada
   Compose deriva el tag del mismo `DUSEMA_PREFLIGHT_SHA` y
   `--pull never` impide buscar una imagen remota.
   No cargar `compose.yaml`, `compose.demo.yaml`, `compose.external-delivery.yaml`
   ni `demo.env` al ejecutar un preflight. Compose interpola los archivos de
   forma independiente y los elementos de nivel superior no se desactivan por
   perfiles; separar los archivos evita que la configuración de un proveedor
   exija variables o archivos inertes del otro ([perfiles](https://docs.docker.com/reference/compose-file/profiles/),
   [interpolación](https://docs.docker.com/reference/compose-file/interpolation/)).
5. **R2 — procedimiento independiente (requiere autorización explícita para
   una única escritura de objeto):** la llamada escribe 32 bytes aleatorios,
   los lee, compara SHA-256 y longitud, elimina el objeto y verifica su ausencia.
   Usa el bucket dedicado `dusema-dev-private`, el endpoint exacto conservado
   por el propietario y el token limitado a ese bucket. Son varias operaciones
   R2 compartidas; detenerse si el uso o el presupuesto acumulado de USD 5 no
   se puede confirmar. No repetir una ejecución fallida o ambigua. Si informa
   `R2_CLEANUP_FAILED`, conservar la clave sintética mostrada, no volver a
   ejecutar el preflight y conciliar/eliminar solo esa clave bajo autorización.

   Ejemplo para ejecutarse manualmente en el host aprobado, después de que el
   propietario haya introducido los dos secretos de R2 por un canal seguro:

   ```bash
   set -Eeuo pipefail
   set +x
   SHA='<SHA-40-hex-del-release-aprobado>'
   [[ "$SHA" =~ ^[0-9a-f]{40}$ ]]
   SOURCE=/home/ubuntu/dusema-dev-clean/source
   BASE=/home/ubuntu/dusema-delivery-preflight
   RUN_ID="$(date -u +%Y%m%dT%H%M%SZ)-$$"
   LAB="$BASE/r2-${SHA:0:12}-$RUN_ID"
   ENV_FILE="$LAB/runner.env"
   SECRETS="$LAB/secrets"
   IMAGE="dusema-dev-clean-api:$SHA"
   COMPOSE=()
   COMPOSE_RUN_STARTED=0
   cleanup_lab() {
     local original_status=$? cleanup_status=0
     trap - EXIT INT TERM HUP
     if [[ "$COMPOSE_RUN_STARTED" == 1 && ${#COMPOSE[@]} -gt 0 ]]; then
       set +e
       "${COMPOSE[@]}" down --remove-orphans >/dev/null
       cleanup_status=$?
       set -e
       if [[ "$cleanup_status" != 0 ]]; then
         printf '%s\n' 'Compose cleanup failed; preserve this lab and its files, then inspect only this unique project.' >&2
         exit 1
       fi
     fi
     if ! sudo rm -f -- "$SECRETS/r2-access-key-id" "$SECRETS/r2-secret-access-key" ||
       ! rm -f -- "$ENV_FILE"; then
       printf '%s\n' 'Local secret cleanup failed; preserve this lab and inspect its exact paths.' >&2
       exit 1
     fi
     if [[ -d "$SECRETS" ]] && ! sudo rmdir -- "$SECRETS"; then
       printf '%s\n' 'Secret directory is not empty; preserve this lab and inspect it manually.' >&2
       exit 1
     fi
     if [[ -d "$LAB" ]] && ! rmdir "$LAB"; then
       printf '%s\n' 'Lab directory is not empty; preserve it and inspect it manually.' >&2
       exit 1
     fi
     exit "$original_status"
   }
   trap cleanup_lab EXIT
   trap 'exit 130' INT
   trap 'exit 129' HUP
   trap 'exit 143' TERM
   [[ "$(id -un)" == ubuntu ]]
   [[ "$(git -C "$SOURCE" rev-parse HEAD)" == "$SHA" ]]
   DOCKER_CONTEXT="$(docker context show)"
   DOCKER_ENDPOINT="$(docker context inspect "$DOCKER_CONTEXT" --format '{{.Endpoints.docker.Host}}')"
   [[ "$DOCKER_ENDPOINT" == unix://* ]]
   IMAGE_ID="$(docker image inspect --format '{{.Id}}' "$IMAGE")"
   [[ -n "$IMAGE_ID" ]]
   [[ "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$IMAGE")" == linux/arm64 ]]
   printf 'Pinned image: %s %s\n' "$IMAGE" "$IMAGE_ID"
   if [[ ! -e "$BASE" && ! -L "$BASE" ]]; then mkdir -m 0700 "$BASE"; fi
   [[ -d "$BASE" && ! -L "$BASE" && "$(stat -c '%u:%a' "$BASE")" == "$(id -u):700" ]]
   [[ ! -e "$LAB" && ! -L "$LAB" ]]
   mkdir -m 0700 "$LAB"
   sudo install -d -o root -g 1000 -m 0750 "$SECRETS"
   read -r -p 'R2 endpoint (non-secret, exact HTTPS endpoint): ' R2_ENDPOINT
   [[ "$R2_ENDPOINT" =~ ^https://[A-Fa-f0-9]{32}(\.(eu|us|fedramp))?\.r2\.cloudflarestorage\.com$ ]]
   cat >"$ENV_FILE" <<EOF
   DUSEMA_PREFLIGHT_SHA=$SHA
   DUSEMA_R2_PREFLIGHT_SECRETS_DIR=$SECRETS
   DUSEMA_R2_ENDPOINT=$R2_ENDPOINT
   DUSEMA_R2_BUCKET=dusema-dev-private
   EOF
   chmod 0600 "$ENV_FILE"
   sudo install -o root -g 1000 -m 000 /dev/null "$SECRETS/r2-access-key-id"
   sudo install -o root -g 1000 -m 000 /dev/null "$SECRETS/r2-secret-access-key"
   PROJECT="dusema-r2-preflight-${SHA:0:12}-$RUN_ID"
   printf 'LAB=%s PROJECT=%s\n' "$LAB" "$PROJECT"
   unset DUSEMA_PREFLIGHT_SHA DUSEMA_R2_PREFLIGHT_SECRETS_DIR DUSEMA_R2_ENDPOINT DUSEMA_R2_BUCKET
   COMPOSE=(docker compose --project-name "$PROJECT" --env-file "$ENV_FILE"
     --file "$SOURCE/deploy/vps-dev/compose.delivery-preflight-r2.yaml")
   "${COMPOSE[@]}" config --quiet
   write_secret() {
     local prompt="$1" target="$2" value
     [[ -f "$target" && ! -L "$target" ]]
     IFS= read -r -s -p "$prompt: " value </dev/tty
     printf '\n' >/dev/tty
     printf '%s' "$value" | sudo tee "$target" >/dev/null
     unset value
     sudo chmod 0440 "$target"
   }
   write_secret 'R2 access key ID' "$SECRETS/r2-access-key-id"
   write_secret 'R2 secret access key' "$SECRETS/r2-secret-access-key"
   COMPOSE_RUN_STARTED=1
   set +e
   "${COMPOSE[@]}" run --pull never --rm --no-deps delivery-preflight-r2 \
     --r2-write --confirm-r2-bucket=dusema-dev-private
   PREFLIGHT_STATUS=$?
   set -e
   [[ "$PREFLIGHT_STATUS" == 0 ]]
   ```

   El éxito esperado es `R2 round-trip, SHA-256 and cleanup: PASS (...)`. Ante
   cualquier error, conservar la salida sanitizada, no reintentar y comprobar
   primero el estado del objeto únicamente si el preflight reporta fallo de
   limpieza. En ese caso, el proceso retira las credenciales locales al parar el
   contenedor; cualquier borrado posterior necesita autorización separada y
   volver a introducir el token de forma segura. No volver a ejecutar el
   preflight. El trap registra `LAB` y `PROJECT` para inspección. Tras una
   ejecución normal, elimina los archivos de secreto y `runner.env`; el borrado
   no garantiza borrado físico seguro. Si `docker compose down` falla, conserva
   el laboratorio y sus archivos para inspección dirigida.

6. **OCI — procedimiento independiente (requiere autorización explícita para
   una única conexión/autenticación SMTP; no envía correo):** el preflight usa el
   endpoint `smtp.email.sa-bogota-1.oci.oraclecloud.com`, el remitente aprobado
   `no-reply@dusema.com`, puerto 587, `secure=false` y `requireTLS=true`.
   Introducir únicamente el usuario y la contraseña SMTP generados para
   `dusema-dev-smtp`; no usar credenciales de consola/API. No añadir destinatario,
   MIME ni comando de envío. La salida esperada es
   `SMTP TLS connection and authentication: PASS (no email sent)`. Detenerse
   tras cualquier error/timeout; OCI puede limitar fallos de autenticación y no
   debe repetirse la conexión sin entender la causa.

   ```bash
   set -Eeuo pipefail
   set +x
   SHA='<SHA-40-hex-del-release-aprobado>'
   [[ "$SHA" =~ ^[0-9a-f]{40}$ ]]
   SOURCE=/home/ubuntu/dusema-dev-clean/source
   BASE=/home/ubuntu/dusema-delivery-preflight
   RUN_ID="$(date -u +%Y%m%dT%H%M%SZ)-$$"
   LAB="$BASE/oci-${SHA:0:12}-$RUN_ID"
   ENV_FILE="$LAB/runner.env"
   SECRETS="$LAB/secrets"
   IMAGE="dusema-dev-clean-api:$SHA"
   COMPOSE=()
   COMPOSE_RUN_STARTED=0
   cleanup_lab() {
     local original_status=$? cleanup_status=0
     trap - EXIT INT TERM HUP
     if [[ "$COMPOSE_RUN_STARTED" == 1 && ${#COMPOSE[@]} -gt 0 ]]; then
       set +e
       "${COMPOSE[@]}" down --remove-orphans >/dev/null
       cleanup_status=$?
       set -e
       if [[ "$cleanup_status" != 0 ]]; then
         printf '%s\n' 'Compose cleanup failed; preserve this lab and its files, then inspect only this unique project.' >&2
         exit 1
       fi
     fi
     if ! sudo rm -f -- "$SECRETS/oci-smtp-user" "$SECRETS/oci-smtp-password" ||
       ! rm -f -- "$ENV_FILE"; then
       printf '%s\n' 'Local secret cleanup failed; preserve this lab and inspect its exact paths.' >&2
       exit 1
     fi
     if [[ -d "$SECRETS" ]] && ! sudo rmdir -- "$SECRETS"; then
       printf '%s\n' 'Secret directory is not empty; preserve this lab and inspect it manually.' >&2
       exit 1
     fi
     if [[ -d "$LAB" ]] && ! rmdir "$LAB"; then
       printf '%s\n' 'Lab directory is not empty; preserve it and inspect it manually.' >&2
       exit 1
     fi
     exit "$original_status"
   }
   trap cleanup_lab EXIT
   trap 'exit 130' INT
   trap 'exit 129' HUP
   trap 'exit 143' TERM
   [[ "$(id -un)" == ubuntu ]]
   [[ "$(git -C "$SOURCE" rev-parse HEAD)" == "$SHA" ]]
   DOCKER_CONTEXT="$(docker context show)"
   DOCKER_ENDPOINT="$(docker context inspect "$DOCKER_CONTEXT" --format '{{.Endpoints.docker.Host}}')"
   [[ "$DOCKER_ENDPOINT" == unix://* ]]
   IMAGE_ID="$(docker image inspect --format '{{.Id}}' "$IMAGE")"
   [[ -n "$IMAGE_ID" ]]
   [[ "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$IMAGE")" == linux/arm64 ]]
   printf 'Pinned image: %s %s\n' "$IMAGE" "$IMAGE_ID"
   if [[ ! -e "$BASE" && ! -L "$BASE" ]]; then mkdir -m 0700 "$BASE"; fi
   [[ -d "$BASE" && ! -L "$BASE" && "$(stat -c '%u:%a' "$BASE")" == "$(id -u):700" ]]
   [[ ! -e "$LAB" && ! -L "$LAB" ]]
   mkdir -m 0700 "$LAB"
   sudo install -d -o root -g 1000 -m 0750 "$SECRETS"
   cat >"$ENV_FILE" <<EOF
   DUSEMA_PREFLIGHT_SHA=$SHA
   DUSEMA_OCI_PREFLIGHT_SECRETS_DIR=$SECRETS
   DUSEMA_EXTERNAL_EMAIL_FROM=no-reply@dusema.com
   DUSEMA_OCI_SMTP_HOST=smtp.email.sa-bogota-1.oci.oraclecloud.com
   EOF
   chmod 0600 "$ENV_FILE"
   sudo install -o root -g 1000 -m 000 /dev/null "$SECRETS/oci-smtp-user"
   sudo install -o root -g 1000 -m 000 /dev/null "$SECRETS/oci-smtp-password"
   PROJECT="dusema-oci-preflight-${SHA:0:12}-$RUN_ID"
   printf 'LAB=%s PROJECT=%s\n' "$LAB" "$PROJECT"
   unset DUSEMA_PREFLIGHT_SHA DUSEMA_OCI_PREFLIGHT_SECRETS_DIR DUSEMA_EXTERNAL_EMAIL_FROM DUSEMA_OCI_SMTP_HOST
   COMPOSE=(docker compose --project-name "$PROJECT" --env-file "$ENV_FILE"
     --file "$SOURCE/deploy/vps-dev/compose.delivery-preflight-oci.yaml")
   "${COMPOSE[@]}" config --quiet
   write_secret() {
     local prompt="$1" target="$2" value
     [[ -f "$target" && ! -L "$target" ]]
     IFS= read -r -s -p "$prompt: " value </dev/tty
     printf '\n' >/dev/tty
     printf '%s' "$value" | sudo tee "$target" >/dev/null
     unset value
     sudo chmod 0440 "$target"
   }
   write_secret 'OCI SMTP username' "$SECRETS/oci-smtp-user"
   write_secret 'OCI SMTP password' "$SECRETS/oci-smtp-password"
   COMPOSE_RUN_STARTED=1
   set +e
   "${COMPOSE[@]}" run --pull never --rm --no-deps delivery-preflight-oci \
     --smtp-verify --confirm-smtp-connect
   PREFLIGHT_STATUS=$?
   set -e
   [[ "$PREFLIGHT_STATUS" == 0 ]]
   ```

   Al terminar, retirar solo los archivos `oci-smtp-user`,
   `oci-smtp-password` y `runner.env` de ese laboratorio; no dejar credenciales
   SMTP en la demo. El borrado no garantiza eliminación física segura. Ninguno
   de estos comandos inicia el runtime externo ni modifica PostgreSQL, Web,
   Mail Sink, volúmenes de la demo, DNS, IAM o credenciales del proveedor.

7. **Activación runtime (bloqueada para la demo persistente actual):** no ejecutar
   el comando siguiente en la demo mientras exista el bloqueo de compatibilidad
   de `uploads` indicado abajo. Solo podría considerarse en un entorno vacío o
   después de resolverlo mediante un cambio y validación aprobados. Si esa
   precondición se satisface en el futuro, aplicar además bucket privado, scopes,
   permisos de archivos, pruebas reales de aislamiento y recuperación, DNS,
   prueba controlada de correo y presupuesto. En una ventana separada, como
   `ubuntu`, repetir la validación y adquisición exclusiva del lock del paso 5,
   cargar las mismas rutas y ejecutar únicamente:

   ```bash
   docker compose --project-name dusema-dev-clean-demo \
     --env-file "$ROOT/config/demo.env" \
     --env-file "$ROOT/config/external-delivery.env" \
     --file "$ROOT/source/deploy/local-staging/compose.yaml" \
     --file "$ROOT/source/deploy/vps-dev/compose.demo.yaml" \
     --file "$ROOT/source/deploy/vps-dev/compose.external-delivery.yaml" \
     --profile external-delivery \
     up -d --no-deps --pull never api web
   ```

   API y Web mantienen sus puertos en loopback; `--no-deps` impide reiniciar
   PostgreSQL o Mail Sink. Para volver a local, mantener otra vez el lock y usar
   solo los dos Compose canónicos sin el overlay:

   ```bash
   docker compose --project-name dusema-dev-clean-demo \
     --env-file "$ROOT/config/demo.env" \
     --file "$ROOT/source/deploy/local-staging/compose.yaml" \
     --file "$ROOT/source/deploy/vps-dev/compose.demo.yaml" \
     up -d --no-deps --pull never api web
   ```

   Si el gasto, el comportamiento del proveedor o una prueba resulta incierto,
   detener únicamente API y Web del perfil externo mientras se conserva el lock;
   luego devolver ambos servicios al perfil local:

   ```bash
   docker compose --project-name dusema-dev-clean-demo \
     --env-file "$ROOT/config/demo.env" \
     --env-file "$ROOT/config/external-delivery.env" \
     --file "$ROOT/source/deploy/local-staging/compose.yaml" \
     --file "$ROOT/source/deploy/vps-dev/compose.demo.yaml" \
     --file "$ROOT/source/deploy/vps-dev/compose.external-delivery.yaml" \
     --profile external-delivery stop api web
   ```

   No repetir preflights ambiguos. Para R2, conservar la clave sintética que el
   preflight indique solo si la limpieza falló y comprobar/remediar ese objeto
   antes de continuar. Si no se puede verificar gasto dentro de USD 5, mantener
   API/Web locales y no ejecutar nuevas operaciones externas.

   Si cualquier preflight falla, no activar el runtime externo, conservar logs
   sanitizados y no reintentar hasta entender la causa. La parada no elimina
   bucket, objetos, red ni secretos.

### Alcance de las credenciales y limitaciones

Los documentos generales usan claves canónicas `pdfs/<tenantId>-<documentId>.pdf`.
La lectura carga el documento mediante la consulta `tenantId` de la sesión,
reconstruye su clave canónica y verifica tamaño/checksum antes de entregar bytes.
Las credenciales R2 del proveedor son, sin embargo, de bucket completo: un token
filtrado no queda aislado por tenant. El helper de credenciales temporales
actualmente cubre prefijos de PILA y desembolsos; no habilita documentos
generales. Por eso el aislamiento tenant-scoped de esta ruta depende del API y
de su control de acceso, no de R2. La prueba de preflight no acredita que el
proveedor imponga un namespace por tenant. La opción de credenciales temporales
para documentos generales queda como limitación independiente que requiere
diseño/prueba antes de una afirmación de aislamiento a nivel proveedor.

La eliminación/retención de documentos y los objetos huérfanos siguen sujetos a
decisión de Producto/Legal. No configurar lifecycle/purga automática ni migrar
el volumen `uploads` en este incremento.

**Bloqueo conocido de runtime:** `STORAGE_PROVIDER` selecciona el almacén de
documentos para la API completa. La demo actual conserva archivos en el volumen
local `uploads` y no tiene lectura dual local/R2. Activar este overlay sobre
esa demo sin resolver antes esa compatibilidad puede dejar inaccesibles los
documentos locales. Este candidato prepara el Compose y los preflights aislados;
no ejecutar la activación runtime del paso 6 sobre la demo persistente. Para
habilitarla hará falta una decisión posterior sobre lectura compatible o una
migración expresamente autorizada, además de sus E2E.

## Preflight en el VPS

Ejecutar como `ubuntu`, sin `sudo` salvo que una comprobación demuestre que la
cuenta no tiene acceso a Docker. Si Docker exige permisos distintos, detenerse y
resolver únicamente el acceso de esa cuenta; no cambiar el daemon ni el
firewall.

```bash
uname -m
docker info --format '{{.OSType}}/{{.Architecture}}'
nproc
awk '/MemAvailable/ { print $2 " kB available" }' /proc/meminfo
df -h / /home
docker system df
docker ps --all --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}'
docker network ls --format 'table {{.Name}}\t{{.Driver}}'
docker volume ls --format 'table {{.Name}}'
ip route
ss -lnt
```

Confirmar `aarch64` y `linux/arm64`, al menos 8 GiB de RAM disponible y 20 GiB
libres en `/home` antes de construir API, Web y Playwright. Confirmar que las
seis rutas nuevas, tres subredes por proyecto, nombres de red/volumen, tags de
imagen y puertos indicados están libres. Revisar subredes con `docker network
inspect` y las rutas del host; no inferir disponibilidad solo porque el nombre
esté libre. Si existe cualquier colisión, no crear recursos y elegir prefijos,
subredes o puertos nuevos mediante una revisión de este archivo.

El costo incremental previsto es **USD 0**: se usa la VM, el disco ya asignado,
Docker local y repositorios públicos; no se crea una VM, disco, IP, balanceador,
bucket o servicio facturable. Esto no verifica la factura vigente ni el consumo
del tenant OCI. Si el preflight muestra que hace falta ampliar recursos o que la
operación podría exceder el límite autorizado de USD 5, detenerse.

## Operación diaria sin repetir bootstrap

Usar el lanzador versionado, como `ubuntu`, para la demo ya instalada:

```bash
bash /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev/dusema-dev.sh status
bash /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev/dusema-dev.sh start
bash /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev/dusema-dev.sh stop
bash /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev/dusema-dev.sh resources
```

`start` valida los labels del proyecto y llama `docker start` únicamente para
los IDs de contenedor ya comprobados. No usa `docker compose start`: en la
versión instalada de Compose, `start` no ofrece `--no-deps` y siguió la cadena
`depends_on`, reintentando el materializador one-shot. Luego comprueba los
healthchecks de PostgreSQL y Mail Sink y ejecuta la verificación autenticada de
`staging_runtime` con `run --no-deps` antes de iniciar API y Web por ID. No
recorre dependencias, no vuelve a arrancar bootstrap ni ejecuta migraciones. Si
falta un contenedor, falla de forma cerrada; no lo crea.
`stop` conserva contenedores, redes, imágenes y volúmenes. El lanzador confirma
el proyecto y los labels de propiedad antes de operar.

`initialize`, `start`, `stop`, `seed`, `prepare-upgrade`,
`recover-migration-memberships` y `upgrade-schema` toman el lock exclusivo
`config/.dusema-lifecycle.lock` con permisos `0600`. Esto impide que dos
actualizaciones, la preparación del SHA/configuración o una recuperación y un
arranque se crucen y revoquen una membresía que otra migración todavía está
usando. El directorio `config` debe
pertenecer a `ubuntu` y no ser escribible por grupo/otros; el host debe tener
`flock` de util-linux. Si el lock está ocupado, la segunda operación falla sin
modificar servicios ni base de datos. `status` y `resources` siguen siendo de
solo lectura.

`resources` muestra CPU/RAM de los contenedores etiquetados como Dusema y espacio
de `/home`; no ejecuta limpiezas globales. Revisar también `df -h /` si hace
falta conocer el espacio de sistema.

## Actualizar esquema y API conservando la demo

El ciclo de mantenimiento solo está disponible para una base inicializada con
el `migration-maintenance-provisioner` de esta versión. La base persistente
actual de Dusema Dev fue sustituida, con autorización del propietario, por una
instalación limpia que incluye esa identidad y sus rutinas; no volver a
reemplazarla para resolver bloqueos de launcher. Una instalación legacy que no
tenga mantenimiento falla antes de detener API/Web o ejecutar una migración.
No se reactiva bootstrap ni se conceden permisos al runtime para recuperar una
base legacy. Este procedimiento nunca elimina volúmenes.

Para una instalación que ya tenga la identidad de mantenimiento, preparar cada
release desde un checkout limpio, fijado a un SHA de `main` verificado. No usar
`git pull` ni construir desde un árbol sucio:

```bash
cd /home/ubuntu/dusema-dev-clean/source
test -z "$(git status --porcelain)"
git fetch origin main
SHA="$(git rev-parse origin/main)"
git checkout --detach "$SHA"
test "$(git rev-parse HEAD)" = "$SHA"
bash deploy/vps-dev/prepare-upgrade.sh "$SHA"
node deploy/vps-dev/verify-compose-contract.cjs
bash deploy/vps-dev/dusema-dev.sh upgrade-schema
```

`prepare-upgrade.sh` exige que HEAD limpio coincida con el SHA y actualiza de
forma atómica únicamente los campos no secretos de `config/demo.env` (SHA,
tags locales de API/Web/E2E y cantidad esperada de migraciones). No lee ni
imprime secretos. Antes de cambiar el archivo, comprueba las tres redes exactas
del proyecto persistente: nombre, propietario, proyecto Compose, nombre lógico,
ruta propietaria, driver bridge, modo interno, CIDR y contenedores conectados.
La etiqueta `DUSEMA_NETWORK_SOURCE_SHA` identifica el SHA con que se crearon
esas redes; es metadato estable de identidad, separado del SHA de release de
API/Web. Para una instalación antigua que aún no tenga esa clave, el preparador
la deriva de las tres etiquetas existentes solo si coinciden entre sí y con la
identidad y los CIDR verificados, y la agrega en la misma actualización
atómica. Una discrepancia detiene el proceso antes de modificar la configuración.
El launcher vuelve a comprobar esas redes antes de `upgrade-schema`, de iniciar
el one-shot de mantenimiento, de iniciar la demo y de cargar seeds. Compose no
debe recrear redes ni cambiar sus etiquetas durante un release; si la identidad
no coincide, detenerse y revisar el inventario del proyecto Dusema sin alterar
redes o recursos compartidos.

`verify-compose-contract.cjs` valida el contrato sin iniciar servicios.
`upgrade-schema` compila API/Web en el host ARM64, verifica sus
arquitecturas y la identidad del proyecto, PostgreSQL y su volumen nombrado.
Después comprueba/revoca cualquier membresía residual mediante el login de
mantenimiento, detiene solo API/Web, concede al migrator las dos membresías
temporales `SET TRUE, INHERIT FALSE, ADMIN FALSE`, ejecuta el probe de
privilegios y las migraciones, revoca y confirma la ausencia de membresías,
verifica el esquema y los permisos runtime, y recrea únicamente API/Web con
`--no-deps`. PostgreSQL, su contenedor, su volumen, Mail Sink, redes y datos
sintéticos se conservan.

Los recursos persistentes del proyecto tienen nombres estables basados en
`DUSEMA_STAGING_RESOURCE_PREFIX` y son volúmenes Docker externos a Compose.
Los upgrades no los recrean ni cambian su identidad por el SHA de la versión.
Antes de preparar un upgrade, el lanzador comprueba los nueve nombres exactos,
las etiquetas de propietario/proyecto/volumen, la ruta del checkout y los
contenedores consumidores. Si una identidad no coincide, aborta antes de
modificar la configuración del release, iniciar servicios, ejecutar seeds o
migraciones. `status` y `stop` siguen disponibles para diagnóstico y parada
segura. En una primera instalación se crean los volúmenes solo cuando todos
están ausentes; si alguno ya existe, la inicialización se detiene y requiere
revisar su propiedad. Nunca confirmar un prompt de Compose para recrear un
volumen persistente.

La inicialización también verifica primero que las redes existentes coincidan
con la identidad y subredes autorizadas, antes de crear volúmenes o iniciar
contenedores.

La credencial de mantenimiento vive exclusivamente en
`secrets/demo/db-maintenance-password` con modo `0400` y en su volumen
file-backed dedicado. Solo bootstrap, los one-shots de concesión y revocación,
y el servicio puntual `migration-maintenance` la montan. No se entrega a API,
Web, workers, E2E ni al proceso migrator. El login no tiene `SUPERUSER`,
`CREATEROLE`, `CREATEDB`, `BYPASSRLS` ni membresías; ejecuta funciones
`SECURITY DEFINER` fijas cuyo propietario es un broker `NOLOGIN`.

Si la actualización se interrumpe, el `EXIT/INT/TERM` trap intenta revocar y
verificar las membresías antes de salir. Si el host pierde el proceso o la
revocación falla, no reiniciar API/Web. Recuperar primero con:

```bash
bash /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev/dusema-dev.sh recover-migration-memberships
```

Ese comando solo consulta estado y, si encuentra concesiones, las revoca con la
identidad de mantenimiento; no inicia bootstrap, migraciones ni runtime. Si no
puede probar que el estado terminó en `migration_memberships=none`, mantener
API/Web detenidos y revisar el error. Una migración fallida no se deshace
automáticamente; no falsificar `_prisma_migrations` ni reintentar hasta revisar
el estado real con el verificador versionado. El volumen de PostgreSQL no se
borra ni reemplaza en esta actualización.

Después de un `PASS`, comprobar readiness/login por el túnel SSH y ejecutar la
validación Browser E2E disponible para el SHA en el proyecto descartable. El
ciclo PostgreSQL no sustituye las pruebas funcionales ni la validación RLS.

## Fijar y obtener el código

Usar exclusivamente el SHA de `main` aprobado para esa instalación. Estos
comandos leen el repositorio público y rechazan que `main` haya avanzado entre
la verificación y el clone:

```bash
SHA='<40-character-main-sha>'
REMOTE_SHA="$(git ls-remote https://github.com/Glemynart/SaaS.git refs/heads/main | cut -f1)"
test "$REMOTE_SHA" = "$SHA"
install -d -m 0700 /home/ubuntu/dusema-dev-clean
git clone --depth 1 --branch main https://github.com/Glemynart/SaaS.git /home/ubuntu/dusema-dev-clean/source
test "$(git -C /home/ubuntu/dusema-dev-clean/source rev-parse HEAD)" = "$SHA"
test -z "$(git -C /home/ubuntu/dusema-dev-clean/source status --porcelain)"
```

Si el directorio existe, el clone no coincide, el checkout está sucio o `main`
avanzó, detenerse. No reutilizarlo ni hacer checkout destructivo.

## Crear credenciales nuevas y validar el modelo Compose

`prepare-instance.sh` es de una sola ejecución: comprueba el SHA/checkout,
requiere ARM64, rechaza rutas preexistentes y genera credenciales aleatorias
exclusivas para demo y pruebas. Las escribe bajo `secrets/{demo,validation}` con
modo `0400`; los directorios usan `0700`. Solo los nombres de archivo entran en
variables de contenedor. No ejecutar el inicializador otra vez ni imprimir esos
archivos.

```bash
cd /home/ubuntu/dusema-dev-clean/source
bash deploy/vps-dev/prepare-instance.sh "$SHA"
node deploy/vps-dev/verify-compose-contract.cjs
```

La verificación usa valores sintéticos temporales de contrato, invoca solo
`docker compose config`, no inicia Docker ni lee credenciales, y borra únicamente
su directorio temporal propio.

Antes del primer `up`, volver a inspeccionar colisiones. Los recursos persistentes
tienen labels `com.dusema.owner=dusema-dev-clean` y el SHA fuente; los recursos
de pruebas usan `dusema-dev-clean-validation`. No usar `docker system prune`,
`docker volume prune` ni `docker network prune`.

## Construir e iniciar la demo

La plataforma está fijada a `linux/arm64`; el builder elige dependencias ARM64
del Dockerfile. La compilación debe ocurrir en el VPS ARM64, no en QEMU.

```bash
ROOT=/home/ubuntu/dusema-dev-clean
SRC="$ROOT/source"
DEMO=(docker compose --project-name dusema-dev-clean-demo --env-file "$ROOT/config/demo.env" \
  --file "$SRC/deploy/local-staging/compose.yaml" \
  --file "$SRC/deploy/vps-dev/compose.demo.yaml")
"${DEMO[@]}" build --pull=false api web
"${DEMO[@]}" pull postgres mail-sink
bash "$SRC/deploy/vps-dev/dusema-dev.sh" initialize
"${DEMO[@]}" --profile operations run --rm --no-deps --pull never verify-runtime-role
"${DEMO[@]}" ps --all
```

El verificador se autentica como `staging_migrator` y compara cada nombre y
SHA-256 de `migration.sql` aplicado con los archivos incluidos en la imagen API
del SHA fijado. No acepta solo que coincida el número de filas.

El comando `up` de esta sección es exclusivamente para la primera instalación
de un proyecto vacío. Su grafo de dependencias ejecuta los servicios one-shot
de materialización, bootstrap, migración, seed, revocación y finalización. No
repetirlo para arrancar o reiniciar una demo ya instalada: `staging_bootstrap`
queda `NOLOGIN` al final. Para el segundo arranque y los reinicios, usar el
lanzador `dusema-dev.sh start`; este solo inicia contenedores existentes,
comprueba PostgreSQL y Mail Sink, y ejecuta el verificador con `run --no-deps`
antes de iniciar API y Web. Para parar y volver a iniciar, usar los subcomandos
`stop` y `start`. Si falta un contenedor, el lanzador falla cerrado en vez de
recrear el grafo.

El orden de la primera instalación es: materializar secretos; crear PostgreSQL
vacío; bootstrap de roles y concesión inicial al `initial-migrator` de las dos
únicas membresías `SET TRUE, INHERIT FALSE, ADMIN FALSE`; comprobar esas
opciones; aplicar todas las migraciones del SHA; provisionar la clave privada
de AuditLog; crear el login independiente de mantenimiento y el broker
`NOLOGIN` con ADMIN-only sobre los dos roles propietarios; quitar las
membresías iniciales del migrator usando el grantor bootstrap; cargar los
catálogos; finalizar bootstrap como `NOLOGIN`; verificar runtime y, solo
entonces, arrancar API/Web.

Las actualizaciones usan el migrator distinto del perfil `operations`, sin
dependencia de bootstrap. El login de mantenimiento concede temporalmente las
dos membresías SET-only, el probe verifica la identidad y la imposibilidad de
delegar ADMIN, y el migrator ejecuta Prisma. El launcher revoca las membresías
en `finally`, comprueba `migration_memberships=none` y, si hubo interrupción, la
siguiente ejecución detecta y recupera cualquier residual antes de migrar. Una
migración fallida conserva su estado real; no se falsifica `_prisma_migrations`
ni se vuelve a ejecutar bootstrap.

Comprobar los healthchecks y las respuestas sin imprimir body ni cabeceras:

```bash
curl --fail --silent --output /dev/null --write-out 'API readiness HTTP %{http_code}\n' \
  http://127.0.0.1:4000/readiness
curl --fail --silent --output /dev/null --write-out 'Web login HTTP %{http_code}\n' \
  http://127.0.0.1:3310/login
curl --fail --silent --output /dev/null --write-out 'Mail Sink HTTP %{http_code}\n' \
  http://127.0.0.1:8025/health
docker image inspect "dusema-dev-clean-api:$SHA" --format '{{.Id}} {{.Os}}/{{.Architecture}}'
docker image inspect "dusema-dev-clean-web:$SHA" --format '{{.Id}} {{.Os}}/{{.Architecture}}'
```

Los tres tests HTTP solo registran el código de respuesta. Un estado fuera de
2xx, un healthcheck no saludable, una identidad inesperada o cualquier puerto
no-loopback bloquean la aceptación.

## PostgreSQL/RLS y Browser E2E desechables

Las suites que crean, actualizan o limpian fixtures se ejecutan en un proyecto
descartable nuevo, con prefijo `dusema-dev-clean-validation-e2e-<SHA8>`. No se
reutiliza la validación histórica: su base ya completó el bootstrap y no se
reabre el rol `staging_bootstrap` para agregar usuarios después. El inicializador
rechaza rutas preexistentes y exige imágenes locales ARM64 verificadas; no
descarga ni construye imágenes.

```bash
SHA='<40-character-merged-main-sha>'
IMAGE_SHA='<40-character-existing-arm64-image-sha>'
bash "$SRC/deploy/vps-dev/prepare-e2e-validation-project.sh" "$SHA" "$IMAGE_SHA"
SHORT_SHA="${SHA:0:8}"
PROJECT="dusema-dev-clean-validation-e2e-$SHORT_SHA"
VALIDATION=(docker compose --project-name "$PROJECT" \
  --env-file "$ROOT/config/validation-e2e-$SHORT_SHA.env" \
  --file "$SRC/deploy/local-staging/compose.yaml" \
  --file "$SRC/deploy/vps-dev/compose.validation.yaml")
"${VALIDATION[@]}" --profile validation --profile e2e up --detach --no-build postgres mail-sink api web web-tls
bash "$SRC/deploy/vps-dev/dusema-dev.sh" e2e "$SHORT_SHA"
```

Para este incremento se pueden reutilizar las imágenes ARM64 ya construidas si
la revisión confirma que no cambiaron aplicación, dependencias, Prisma ni
Dockerfiles; anotar `IMAGE_SHA` por separado del SHA de los archivos de pruebas.
Si esa condición no se cumple, el inicializador debe detenerse y se reevalúa
espacio antes de compilar. El runner obtiene las pruebas del checkout SHA fijado
por mounts de solo lectura; `@saas/types` ya está incluido en la imagen E2E
existente.

La instalación nueva inicia una base vacía: provisiona los roles, aplica
migraciones y catálogos, provisiona la clave de AuditLog, crea el rol fixture
solo en validación, vuelve bootstrap `NOLOGIN` y verifica `staging_runtime`
antes de iniciar API. El rol `staging_e2e_fixture` solo puede insertar en cinco
tablas de fixtures y leer sus columnas `id`; únicamente puede actualizar
`users.rol`. Su `BYPASSRLS` aplica solo a esa identidad descartable para crear
fixtures multi-tenant. No hay privilegios agregados a `staging_runtime`, ni
credencial fixture en API, demo o migrator. El runner lee la URL desde archivo
de solo lectura y la entrega únicamente al proceso Playwright.

La primera instalación ejecuta los one-shots por dependencias. Las repeticiones
usan el lanzador, que invoca `run --no-deps e2e`; no usar `run e2e` sin
`--no-deps`, porque Compose recorrería dependencias one-shot de bootstrap y
migraciones. No usar `up` para reiniciar la demo persistente.

El proyecto SHA-scoped no comparte redes, volúmenes, credenciales ni bases con
la demo o con `la-oficina-nitida`. Mantenerlo para conservar evidencia; no
eliminar recursos sin inventariar labels y confirmar su propiedad.

Registrar el resultado del test, el SHA, versiones, `docker image inspect`,
salud y uso de recursos; no subir reportes o artefactos del navegador a servicios
externos. Mantener la validación comercial, fiscal o bancaria fuera de este
entorno.

## Recorrido financiero con dos empresas sintéticas

La demo inicia sin usuarios ni datos de negocio. Con el túnel activo, crear dos
empresas independientes desde el flujo de registro con nombres que indiquen
`Demo`, correos reservados bajo `example.test`, NIT y datos de empleados
explícitamente sintéticos. No utilizar nombres, NIT, documentos, contratos o
correos de personas/empresas reales. Iniciar sesión con cada administrador en
perfiles de navegador separados para mantener cookies y sesión aisladas.

El endpoint BFF de registro responde con `tenant.id` y `user.id`. Para el seed,
obtener esos dos UUID sintéticos de la respuesta de red del navegador; no copiar
contraseñas ni cookies. El seed existente verifica que el usuario sea ADMIN
activo del tenant, que la base use `staging_runtime`, y que el nombre de la
empresa identifique explícitamente datos de demo/prueba. Ejecutarlo por separado
para cada empresa:

```bash
bash /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev/dusema-dev.sh seed \
  '<tenant-a-uuid>' '<admin-a-uuid>'

bash /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev/dusema-dev.sh seed \
  '<tenant-b-uuid>' '<admin-b-uuid>'
```

El seed existente agrega datos tenant-scoped e idempotentes para clientes,
productos, facturas internas, recaudos, empleados, nómina y comprobantes
contables. No crea contratos, desembolsos ni soportes privados; completar esos
flujos desde la UI con datos sintéticos y un archivo de prueba privado, y
verificar la descarga autenticada bajo cada tenant. El Mail Sink local permite
inspeccionar correos sintéticos sin entregar correo externo. No activar
`demo-seed` en `up`; cada ejecución es explícita y usa `--no-deps` para evitar
recorrer bootstrap o migraciones.

## Túnel y uso desde el computador

El Compose declara API, Web y Mail Sink en loopback (`127.0.0.1:4000`,
`127.0.0.1:3310` y `127.0.0.1:8025`) y PostgreSQL sin puertos publicados. Sin
embargo, el 9 de diciembre de 2026 se recrearon únicamente esos tres servicios
con `--no-deps --no-build --force-recreate` y se comprobó que la publicación no
quedó activa: `HostConfig.PortBindings` mostró las direcciones esperadas, pero
`NetworkSettings.Ports` quedó en `null`, `docker port` no mostró mappings, `ss`
no encontró listeners y las consultas HTTP al loopback devolvieron `000`. Los
contenedores se mantuvieron saludables y sus endpoints dentro de las redes
privadas devolvieron HTTP `200`. No cambiar el daemon Docker, firewall, Caddy,
DNS ni servicios compartidos para forzar el mapping.

Mientras el host no active y verifique los mappings, conserva el túnel SSH a
las IP privadas actuales de los contenedores. Obtén las direcciones de cada
sesión; no reutilices IPs guardadas antes de recrear un contenedor:

```bash
OWNER=dusema-dev-clean
PROJECT=dusema-dev-clean-demo
for service in web api mail-sink; do
  id="$(docker ps --quiet \
    --filter "label=com.dusema.owner=$OWNER" \
    --filter "label=com.docker.compose.project=$PROJECT" \
    --filter "label=com.docker.compose.service=$service")"
  test -n "$id" || { printf 'Dusema service missing: %s\n' "$service" >&2; exit 1; }
  docker inspect --format '{{.Name}} {{range $name, $network := .NetworkSettings.Networks}}{{$name}}={{$network.IPAddress}} {{end}}' "$id"
done
```

Usa Web y API desde la red `dusema-dev-clean-demo-frontend`, y Mail Sink desde
`dusema-dev-clean-demo-mail`. Antes de abrir el túnel, confirma desde el VPS:

```bash
curl --fail --silent --output /dev/null --write-out 'API HTTP %{http_code}\n' http://<API_FRONTEND_IP>:4000/readiness
curl --fail --silent --output /dev/null --write-out 'Web HTTP %{http_code}\n' http://<WEB_FRONTEND_IP>:3000/login
curl --fail --silent --output /dev/null --write-out 'Mail Sink HTTP %{http_code}\n' http://<MAIL_NETWORK_IP>:8025/health
```

Luego, en PowerShell local desde `Descargas`, sustituye los tres destinos por
las IPs recién observadas y abre el túnel privado:

```powershell
ssh -N -o ExitOnForwardFailure=yes -i .\de-pronto.key `
  -L 127.0.0.1:3310:<WEB_FRONTEND_IP>:3000 `
  -L 127.0.0.1:4000:<API_FRONTEND_IP>:4000 `
  -L 127.0.0.1:8025:<MAIL_NETWORK_IP>:8025 `
  ubuntu@157.137.228.201
```

Con el túnel activo, abrir `http://127.0.0.1:3310`; el navegador llega a la API
por el puerto local 4000. Mail Sink queda en `http://127.0.0.1:8025`. PostgreSQL
no se reenvía ni se publica. Los puertos locales deben estar libres antes de
abrir el túnel. Los bindings de loopback solo pueden usarse después de que
`docker inspect` muestre mappings efectivos, `ss` vea listeners en loopback y
las tres consultas HTTP locales respondan `200`.

La base y los servicios que siguen ejecutándose corresponden al release
`eb73c384cbe84ce3dfcc765ab4bdf814a8f8ae12`. El checkout y `demo.env` quedaron
preparados para `main@1b90b7f`, pero el intento de upgrade terminó antes de
detener API/Web o migrar por la discrepancia de etiqueta de red descrita abajo.
No ejecutar `docker compose start` para cambiar el release: recorre dependencias
y puede reintentar jobs one-shot. Mantener la instancia en ejecución hasta que
el guard de identidad de red esté integrado y el launcher actualizado.

## Parar, iniciar y actualizar

Para detener solo este proyecto, sin retirar contenedores, redes, imágenes ni
volúmenes:

```bash
bash /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev/dusema-dev.sh stop
```

Para iniciarlo de nuevo:

```bash
bash /home/ubuntu/dusema-dev-clean/source/deploy/vps-dev/dusema-dev.sh start
```

No usar `up` para el ciclo diario: este puede recorrer dependencias y volver a
ejecutar jobs one-shot. `start` solo inicia contenedores existentes y verifica
la identidad runtime antes de Web.

No usar `git pull` ni desplegar automáticamente sin fijar el SHA. Todas las
actualizaciones usan el procedimiento único de la sección
«Actualizar esquema y API conservando la demo»: parte de un checkout limpio,
obtiene `main`, fija el SHA aprobado y deja el código en `detached HEAD` en ese
SHA exacto. No se requiere cambiar a una rama local `main` ni hacer merge. El
procedimiento canónico ejecuta `prepare-upgrade.sh`, valida el contrato Compose
y solicita al launcher el ciclo de mantenimiento; no reconstruir el checkout
ni recrear PostgreSQL para resolver una discrepancia documental.

Si `main` avanzó, el checkout está sucio, hay colisión de recursos, el
verificador Compose falla o el SHA no coincide, detenerse sin actualizar. Antes
de compilar, revisar el diff de migraciones, Dockerfiles, dependencias y código
runtime. Si cambian componentes runtime, exigir espacio ARM64 suficiente, fijar
tags por SHA, construir localmente y verificar arquitectura/digest. Validar
primero instalación limpia, privilegios, API y Browser E2E en la base descartable.

La primera instalación tiene un ciclo separado: el bootstrap temporal concede
al `initial-migrator` únicamente las dos membresías `SET TRUE, INHERIT FALSE,
ADMIN FALSE` que exige la validación de migración existente. Tras aplicar las
migraciones y provisionar AuditLog, se instala la identidad de mantenimiento,
se retiran los grants iniciales usando el grantor bootstrap y este queda
`NOLOGIN`. No se ejecuta el perfil de actualización durante el bootstrap.

Las actualizaciones posteriores usan exclusivamente el perfil `operations`:
antes de parar API/Web, el launcher autentica mantenimiento y recupera cualquier
membresía residual del broker. Luego concede al migrator solo `SET TRUE,
INHERIT FALSE, ADMIN FALSE`, comprueba que no puede delegar `ADMIN`, ejecuta
Prisma Migrate y revoca/verifica las membresías mediante las rutinas fijas del
broker. Una interrupción deja API/Web detenidos; el siguiente intento recupera
residuales antes de volver a migrar. No se reabre `staging_bootstrap` ni se
falsifica `_prisma_migrations`.

La nota histórica sobre la demo en `5d2cf3a1bbf2430edc81f8eb9daabb77aca34441`
ya no describe el entorno: la base actual fue instalada limpiamente en
`eb73c384cbe84ce3dfcc765ab4bdf814a8f8ae12` con maintenance independiente y 133
migraciones. En el intento posterior de actualizar al main `1b90b7f`, Compose
falló al ejecutar el one-shot de mantenimiento porque el modelo de red tenía
una etiqueta de release distinta de la red existente. El launcher se detuvo
antes de apagar API/Web o aplicar migraciones; el contenedor, volumen y datos
de PostgreSQL permanecieron intactos. La corrección documentada arriba separa
la identidad inmutable de esas redes del SHA de API/Web y agrega una verificación
de propiedad antes de usar Compose. No sustituir la base ni tocar recursos de
`la-oficina-nitida` para corregir esta discrepancia.

Una vez integrado el guard de red, usar el procedimiento `prepare-upgrade.sh`,
`verify-compose-contract.cjs` y `dusema-dev.sh upgrade-schema`; el launcher
controla la parada y recreación de API/Web, mantenimiento temporal del migrator,
revocación y comprobaciones posteriores. No hacer `up` de la cadena completa
después de que bootstrap quedó `NOLOGIN`. Tras una actualización aprobada,
`dusema-dev.sh start` verifica readiness, ACL runtime y bindings de loopback.
No revertir SQL a ciegas ni borrar volúmenes; si falla, detener solo Dusema y
conservar evidencia sanitizada.

Si la nueva API falla, detener solo Dusema y conservar base, imágenes y logs
sanitizados para diagnóstico. No reconectar a `la-oficina-nitida` ni intentar
rollback SQL a ciegas. Un rollback de binarios solo es aceptable si el esquema
sigue compatible; la actualización de esquema es deliberada. No borrar
volúmenes existentes automáticamente.

## Límites de aceptación

La instalación se acepta como entorno precomercial de desarrollo cuando quedan
registrados SHA y digests `linux/arm64`; migraciones exactas; autenticación real
por `staging_runtime`; bootstrap `NOLOGIN`; migrator separado; rechazo de DDL y
de acceso runtime a `_prisma_migrations`; RLS cross-tenant; API/Web/SMTP local
saludables; E2E PostgreSQL y navegador en la base separada; PDFs/Chromium y
soportes privados comprobados; y puertos solo loopback. Esto no es certificación
comercial ni autorización de emisión DIAN/MATIAS.
