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

Las suites que crean, actualizan o limpian fixtures se ejecutan solo con el
proyecto `dusema-dev-clean-validation`. Nunca apuntan a `postgres_data` de la
demo. Los tags, redes, puertos, credenciales y volúmenes son distintos.

```bash
VALIDATION=(docker compose --project-name dusema-dev-clean-validation \
  --env-file "$ROOT/config/validation.env" \
  --file "$SRC/deploy/local-staging/compose.yaml" \
  --file "$SRC/deploy/vps-dev/compose.validation.yaml")
"${VALIDATION[@]}" build --pull secret-materializer web e2e
"${VALIDATION[@]}" pull postgres mail-sink
"${VALIDATION[@]}" --profile validation --profile e2e up --detach --no-build web-tls
"${VALIDATION[@]}" --profile validation --profile e2e run --rm e2e
```

La imagen Playwright se construye en ARM64 nativo y la suite crea datos solo en
la base descartable independiente. `@saas/types` se compila dentro de la imagen
E2E; no requiere un directorio `packages/types/dist` generado en el host. La red y el volumen de la demo no se montan
en ese proyecto. Conservación o destrucción posterior de la base de validación
se decide tras verificar que cada recurso tenga el label de propietario y el
prefijo `dusema-dev-clean-validation`; la demo y sus volúmenes nunca forman
parte de esa operación.

Registrar el resultado del test, el SHA, versiones, `docker image inspect`,
salud y uso de recursos; no subir reportes o artefactos del navegador a servicios
externos. Mantener la validación comercial, fiscal o bancaria fuera de este
entorno.

## Alta del primer usuario de demo

La instancia inicia sin usuarios ni datos de negocio. Desde el túnel, registrar
un tenant de prueba con correo reservado `example.test`, completar la activación
desde el Mail Sink local y autenticarse. No usar datos personales, certificados
ni direcciones de correo reales.

Si se necesita el seed financiero sintético, se ejecuta explícitamente después
de crear ese usuario/tenant, usando sus UUID de tenant y actor. El comando no
acepta una base remota ni una identidad distinta de `staging_runtime`:

```bash
TENANT_ID='<tenant-uuid-de-demo>'
ACTOR_ID='<user-uuid-admin-del-mismo-tenant>'
"${DEMO[@]}" --profile demo-seed run --rm \
  -e "FINANCIAL_DEMO_SEED_TENANT_ID=$TENANT_ID" \
  financial-demo-seed --tenant-id "$TENANT_ID" --actor-id "$ACTOR_ID" --confirm-demo
```

No activar la profile `demo-seed` en `up`; el job solo se ejecuta por el comando
explícito. El seed es idempotente y los registros son sintéticos/no operativos.

## Túnel y uso desde el computador

Dejar el servicio SSH del VPS abierto y ejecutar localmente en PowerShell desde
la carpeta Descargas:

```powershell
ssh -i .\de-pronto.key `
  -L 3310:127.0.0.1:3310 `
  -L 4000:127.0.0.1:4000 `
  -L 8025:127.0.0.1:8025 `
  ubuntu@157.137.228.201
```

En el mismo computador, abrir `http://127.0.0.1:3310`. El puerto API solo se
reenvía para las solicitudes del navegador; la base PostgreSQL no tiene túnel ni
puerto host publicado. Mail Sink queda disponible en
`http://127.0.0.1:8025`.

## Parar, iniciar y actualizar

Para detener solo este proyecto, sin retirar contenedores, redes, imágenes ni
volúmenes:

```bash
"${DEMO[@]}" stop
```

Para iniciarlo de nuevo:

```bash
"${DEMO[@]}" --profile demo up --detach --no-build web mail-sink
```

No actualizar automáticamente contra `main`. Para una versión nueva, fijar y
revisar el SHA, confirmar que el checkout está limpio, verificar los requisitos
y compatibilidad de migraciones de ese SHA, fijar nuevos tags de imagen y
reconstruir ARM64. Ejecutar el migrator únicamente con el proyecto demo y su
base identificada; luego validar runtime, health y Browser E2E en el proyecto
independiente. Si el nuevo migrator o la nueva API falla, detener el proyecto y
conservar base, imágenes y logs sanitizados para diagnóstico; no reconectar a la
base de `la-oficina-nitida` ni intentar rollback SQL a ciegas. La actualización
de esquema es deliberada; para volver a un esquema limpio se requiere crear un
proyecto y una base nuevos con identidad verificada, sin borrar volúmenes
existentes automáticamente.

## Límites de aceptación

La instalación se acepta como entorno precomercial de desarrollo cuando quedan
registrados SHA y digests `linux/arm64`; migraciones exactas; autenticación real
por `staging_runtime`; bootstrap `NOLOGIN`; migrator separado; rechazo de DDL y
de acceso runtime a `_prisma_migrations`; RLS cross-tenant; API/Web/SMTP local
saludables; E2E PostgreSQL y navegador en la base separada; PDFs/Chromium y
soportes privados comprobados; y puertos solo loopback. Esto no es certificación
comercial ni autorización de emisión DIAN/MATIAS.
