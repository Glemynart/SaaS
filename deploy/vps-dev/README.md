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
- No hay gateway de salida en las redes de runtime. MATIAS, DIAN y R2 no se
  configuran. SMTP apunta a un Mail Sink local y los archivos usan un volumen
  privado `uploads`.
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

`resources` muestra CPU/RAM de los contenedores etiquetados como Dusema y espacio
de `/home`; no ejecuta limpiezas globales. Revisar también `df -h /` si hace
falta conocer el espacio de sistema.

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
"${DEMO[@]}" build --pull secret-materializer web
"${DEMO[@]}" pull postgres mail-sink
"${DEMO[@]}" --profile demo up --detach --no-build web mail-sink
"${DEMO[@]}" --profile operations run --rm --no-deps verify-migration-state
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

El orden efectivo es: materializar secretos; crear PostgreSQL vacío; bootstrap
de roles; aplicar todas las migraciones del SHA; cargar catálogos globales;
provisionar la clave privada de AuditLog; retirar membresía privilegiada del
migrator; convertir bootstrap en `NOLOGIN`; autenticar y verificar runtime; y
solo entonces arrancar API/Web. Una migración fallida deja el stack detenido y
no se conecta a bases de otro proyecto.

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

El checkout y las imágenes de la demo persistente aún corresponden a
`5d2cf3a1bbf2430edc81f8eb9daabb77aca34441`; la instalación del nuevo launcher
está pendiente de resolver la migración de privilegios descrita abajo. No
ejecutar el antiguo `docker compose start` para reiniciarla: se observó que
recorre dependencias y puede reintentar el materializador one-shot. Mantener la
instancia actual en ejecución hasta que el launcher y la migración compatibles
puedan actualizarse juntos. Para validar el arreglo del launcher, usar el
proyecto descartable independiente.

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

No usar `git pull` ni desplegar automáticamente sin fijar el SHA. Para mover el
checkout de código, detener primero la demo, resolver la referencia remota y
exigir fast-forward exacto:

```bash
ROOT=/home/ubuntu/dusema-dev-clean
SRC="$ROOT/source"
bash "$SRC/deploy/vps-dev/dusema-dev.sh" stop
SHA='<40-character-approved-main-sha>'
REMOTE_SHA="$(git ls-remote https://github.com/Glemynart/SaaS.git refs/heads/main | cut -f1)"
test "$REMOTE_SHA" = "$SHA"
test "$(git -C "$SRC" branch --show-current)" = main
test -z "$(git -C "$SRC" status --porcelain)"
git -C "$SRC" fetch origin main
git -C "$SRC" merge --ff-only "$SHA"
test "$(git -C "$SRC" rev-parse HEAD)" = "$SHA"
test -z "$(git -C "$SRC" status --porcelain)"
node "$SRC/deploy/vps-dev/verify-compose-contract.cjs"
```

Si `main` avanzó, el checkout está sucio, hay colisión de recursos, el
verificador Compose falla o el SHA no coincide, detenerse sin actualizar. Antes
de compilar, revisar el diff de migraciones, Dockerfiles, dependencias y código
runtime. Si cambian componentes runtime, exigir espacio ARM64 suficiente, fijar
tags por SHA, construir localmente y verificar arquitectura/digest. Validar
primero instalación limpia, privilegios, API y Browser E2E en la base descartable.

El candidato `20261209110000_grant_tax_capability_helper_to_runtime` se ha
aplicado en una instalación limpia antes de revocar la membresía temporal del
migrator. En una base ya finalizada, `staging_migrator` no conserva membresía en
`saas_audit_log_function_owner`, que la migración necesita para `SET ROLE`. Por
tanto, no ejecutar todavía esa migración sobre una demo existente con el
bootstrap finalizado: falta un procedimiento aprobado de elevación temporal y
revocación verificable para migraciones futuras. No reabrir `staging_bootstrap`,
no ejecutar `up` para intentar repetir la cadena y no aplicar la migración como
`staging_runtime`. Mantener la instancia persistente en su SHA actual hasta que
ese paso privilegiado tenga un procedimiento aislado, reproducible y probado.

Una vez satisfecho ese prerrequisito y aplicada la migración, reiniciar API y
Web con `--profile demo up --no-deps` para sus servicios explícitos; nunca hacer
`up` de la cadena completa después de que bootstrap quedó `NOLOGIN`. Ejecutar
`dusema-dev.sh start`, validar readiness, runtime ACL y los bindings de loopback.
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
