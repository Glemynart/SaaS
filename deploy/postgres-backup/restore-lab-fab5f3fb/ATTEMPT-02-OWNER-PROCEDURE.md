# Intento 02 — procedimiento del propietario

## Alcance y evidencia previa

- Laboratorio exclusivo: `dusema-restore-fab5f3fb`.
- Origen: `44a38999e665bb7212f9e67f51305367a6877579`.
- Destino fijo: `fab5f3fb97ce7f5ace03c2e53ea46b62f3d5e542`.
- Esquema esperado: 134 migraciones antes del ensayo y 137 después.
- Intento anterior: `attempt-01`, `FAILED_INCOMPLETE`, 2026-12-14 01:30:33 UTC; falló porque faltaba la cabecera SHA256 en el stream.
- Helper anterior instalado: SHA-256 `9879d03b1dbc629cb43975abdcf592917aa190c7ac3791f2439ebcd1ba33e51f`.
- El propietario confirmó que los nueve volúmenes y la evidencia del intento anterior estaban vacíos después del fallo. El código vuelve a comprobarlo; cualquier discrepancia detiene el procedimiento.
- El intento 01, su marcador y su directorio de evidencia no se borran, renombran ni editan.
- La prueba Windows–SSH sintética aprobada envió 2.097.289 bytes: cabecera LF exacta, bytes idénticos, digest y EOF correctos, receptor sin privilegios. No leyó los respaldos, no ejecutó GPG real y no escribió archivos remotos.

Este procedimiento no restaura ni inicia servicios. Si una verificación falla, no reintentar ni finalizar.

## Identidades fijas y hashes del candidato

El candidato integrado debe ser el commit de squash documentado al final del PR de esta tarea. Antes de transferir el helper al VPS, comprobar el hash publicado en el PR:

| Archivo local | SHA-256 esperado |
| --- | --- |
| `safe_restore_stream.py` | `df970a2be887f9ef5b4ebf710621b0cc2d8a99ffba9019a89fab3fcf0e79a4af` |
| `binary_stream_sender.py` | `4a58a753372408aa410a3305399d218e0eb8e285ec689277136e8cc676f94611` |

Los seis launchers remotos —preflight, stream y finalize de volúmenes/configuración— se conservan. El helper verifica y registra sus hashes instalados en `attempt-02-transition.json`; no se reemplazan durante esta tentativa.

## 1. Transferir el helper nuevo a un destino de staging único

Desde PowerShell, en la raíz del checkout integrado:

Mantén esta sesión abierta: las secciones siguientes reutilizan `$python`, `$ssh`, `$key`, `$hostName`, `$sender` y `$summary`.

```powershell
$python = 'C:\Users\seguc\AppData\Local\Programs\Python\Python314\python.exe'
$ssh = "$env:WINDIR\System32\OpenSSH\ssh.exe"
$key = 'C:\Users\seguc\Downloads\de-pronto.key'
$hostName = 'ubuntu@157.137.228.201'
$helper = (Resolve-Path '.\deploy\postgres-backup\restore-lab-fab5f3fb\safe_restore_stream.py').Path
$expectedHelper = 'df970a2be887f9ef5b4ebf710621b0cc2d8a99ffba9019a89fab3fcf0e79a4af'
$localHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $helper).Hash.ToLowerInvariant()
if ($localHash -ne $expectedHelper) { throw 'Helper SHA-256 distinto; detenerse.' }
& $ssh -T -i $key -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=20 $hostName 'mkdir -m 0700 /home/ubuntu/dusema-restore-fab5f3fb/attempt-02-source'
if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear el directorio único; no sobrescribir uno existente.' }
& (Get-Command scp.exe).Source -i $key -o BatchMode=yes -o StrictHostKeyChecking=yes $helper "$hostName`:/home/ubuntu/dusema-restore-fab5f3fb/attempt-02-source/safe_restore_stream.py"
if ($LASTEXITCODE -ne 0) { throw 'Transferencia del código fallida; no instalar.' }
```

El `mkdir` debe fallar si ese destino ya existe. No cambiarlo por `mkdir -p` ni reutilizar otro staging.

## 2. Preservar el helper instalado e instalar el nuevo atómicamente

Un administrador autorizado debe ejecutar este bloque en una sesión administrativa existente con UID efectivo 0. No conceder acceso root general, no editar `sudoers` y no ejecutar si no existe esa vía administrativa. El bloque falla si el helper actual, una ruta, el respaldo protegido o el código staged no coinciden con lo esperado.

```sh
set -eu
BASE=/var/lib/dusema-restore-fab5f3fb
PROJECT=/home/ubuntu/dusema-restore-fab5f3fb
LIVE=$BASE/safe_restore_stream.py
STAGED=$PROJECT/attempt-02-source/safe_restore_stream.py
VERSIONS=$BASE/versions
VERSION=$VERSIONS/attempt-01
BACKUP=$VERSION/safe_restore_stream.py
BACKUP_TMP=$VERSION/.safe_restore_stream.py.attempt-01.tmp
TEMP=$BASE/.safe_restore_stream.attempt-02.tmp
OLD_SHA=9879d03b1dbc629cb43975abdcf592917aa190c7ac3791f2439ebcd1ba33e51f
NEW_SHA=df970a2be887f9ef5b4ebf710621b0cc2d8a99ffba9019a89fab3fcf0e79a4af

test "$(id -u)" = 0
test -d "$BASE" && test ! -L "$BASE"
test "$(stat -c '%u:%g:%a' -- "$BASE")" = '0:0:700'
test -d "$PROJECT" && test ! -L "$PROJECT"
test "$(stat -c '%u:%g:%a' -- "$PROJECT")" = '1001:1001:750'
test -f "$LIVE" && test ! -L "$LIVE"
test "$(stat -c '%u:%g:%a' -- "$LIVE")" = '0:0:500'
test "$(sha256sum -- "$LIVE" | awk '{print tolower($1)}')" = "$OLD_SHA"
test -f "$STAGED" && test ! -L "$STAGED"
test "$(sha256sum -- "$STAGED" | awk '{print tolower($1)}')" = "$NEW_SHA"

ensure_dir() {
  path=$1
  if test -e "$path"; then
    test -d "$path" && test ! -L "$path"
    test "$(stat -c '%u:%g:%a' -- "$path")" = '0:0:700'
  else
    install -d -o root -g root -m 0700 -- "$path"
  fi
}
ensure_dir "$VERSIONS"
ensure_dir "$VERSION"
test ! -e "$BACKUP_TMP"

if test -e "$BACKUP"; then
  test -f "$BACKUP" && test ! -L "$BACKUP"
  test "$(stat -c '%u:%g:%a' -- "$BACKUP")" = '0:0:500'
  test "$(sha256sum -- "$BACKUP" | awk '{print tolower($1)}')" = "$OLD_SHA"
else
  install -o root -g root -m 0500 -- "$LIVE" "$BACKUP_TMP"
  test "$(sha256sum -- "$BACKUP_TMP" | awk '{print tolower($1)}')" = "$OLD_SHA"
  ln -- "$BACKUP_TMP" "$BACKUP"
  rm -- "$BACKUP_TMP"
fi
test "$(stat -c '%u:%g:%a' -- "$BACKUP")" = '0:0:500'
test "$(sha256sum -- "$BACKUP" | awk '{print tolower($1)}')" = "$OLD_SHA"

test ! -e "$TEMP"
install -o root -g root -m 0500 -- "$STAGED" "$TEMP"
test "$(stat -c '%u:%g:%a' -- "$TEMP")" = '0:0:500'
test "$(sha256sum -- "$TEMP" | awk '{print tolower($1)}')" = "$NEW_SHA"
mv -T -- "$TEMP" "$LIVE"
test "$(stat -c '%u:%g:%a' -- "$LIVE")" = '0:0:500'
test "$(sha256sum -- "$LIVE" | awk '{print tolower($1)}')" = "$NEW_SHA"
test "$(sha256sum -- "$BACKUP" | awk '{print tolower($1)}')" = "$OLD_SHA"

/usr/bin/env -i /usr/bin/python3 -I -S "$LIVE" volumes prepare-attempt-02
```

La última línea crea una sola vez el journal root-only `/var/lib/dusema-restore-fab5f3fb/attempt-02-transition.json`. Registra el SHA del marcador anterior, estado/motivo/fecha, SHA del helper anterior, los nueve volúmenes vacíos, cero entradas de evidencia, cero miembros TAR escritos, actor configurado `ubuntu` (no atestiguado por el helper), UID administrativo y hashes del helper más los seis launchers instalados. La operación no borra ni cambia el marcador anterior ni escribe en los volúmenes.

Si aparece `ATTEMPT_TRANSITION_READY`, conservar la salida sanitizada como evidencia. Si el journal ya existe o el comando falla, no volver a ejecutarlo ni eliminarlo.

## 3. Confirmar la ventana y ejecutar preflights

Justo antes de la transferencia, el propietario debe confirmar que no hay operaciones administrativas Docker concurrentes. No detener contenedores ni timers. El preflight también debe pasar y comprueba identidad de recursos, ausencia de consumidores en los volúmenes destino y espacio disponible.

```powershell
& $ssh -T -i $key -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=20 $hostName 'sudo -n /usr/local/sbin/dusema-restore-fab5f3fb-volumes-preflight'
if ($LASTEXITCODE -ne 0) { throw 'Preflight de volúmenes falló; no ejecutar GPG.' }
& $ssh -T -i $key -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=20 $hostName 'sudo -n /usr/local/sbin/dusema-restore-fab5f3fb-config-preflight'
if ($LASTEXITCODE -ne 0) { throw 'Preflight de configuración falló; no ejecutar GPG.' }
```

Cada comando debe imprimir `READY_FOR_RESTORE`, el SHA objetivo fijado y su tipo correcto. El emisor vuelve a ejecutar el preflight inmediatamente antes de cada stream.

## 4. Enviar y finalizar volúmenes

Verificar `binary_stream_sender.py` contra el SHA de la tabla. El sender vuelve a calcular el SHA-256 del ciphertext antes de iniciar GPG, transmite `SHA256=<digest>\n` en ASCII con LF y copia el plaintext como bytes hasta EOF. No escribe plaintext, no reintenta y nunca finaliza.

```powershell
$sender = (Resolve-Path '.\deploy\postgres-backup\restore-lab-fab5f3fb\binary_stream_sender.py').Path
$expectedSender = '4a58a753372408aa410a3305399d218e0eb8e285ec689277136e8cc676f94611'
if ((Get-FileHash -Algorithm SHA256 -LiteralPath $sender).Hash.ToLowerInvariant() -ne $expectedSender) { throw 'Sender SHA-256 distinto; detenerse.' }
$result = & $python $sender send-volumes --ssh-key $key
$senderExit = $LASTEXITCODE
if ($senderExit -ne 0) { throw 'Resultado incierto o fallido; no reintentar ni finalizar.' }
$summary = $result | ConvertFrom-Json
if ($summary.gpg_exit -ne 0 -or $summary.ssh_exit -ne 0 -or $summary.remote_state -ne 'AWAITING_OWNER_GPG_CONFIRMATION') { throw 'No se confirmó el estado esperado; no finalizar.' }
```

Solo con esos indicadores ejecutar la finalización manual existente:

```powershell
& $ssh -T -i $key -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=20 $hostName 'sudo -n /usr/local/sbin/dusema-restore-fab5f3fb-volumes-finalize'
if ($LASTEXITCODE -ne 0) { throw 'Finalización de volúmenes falló; detenerse.' }
```

Debe aparecer `Owner-confirmed restore finalization passed`. No iniciar servicios.

## 5. Enviar y finalizar configuración

Volver a confirmar que la restauración de volúmenes terminó y que sigue vigente la ventana exclusiva. El helper/preflight debe validar las cinco rutas permitidas y su destino aislado.

```powershell
& $ssh -T -i $key -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=20 $hostName 'sudo -n /usr/local/sbin/dusema-restore-fab5f3fb-config-preflight'
if ($LASTEXITCODE -ne 0) { throw 'Preflight de configuración falló; no ejecutar GPG.' }
$result = & $python $sender send-config --ssh-key $key
$senderExit = $LASTEXITCODE
if ($senderExit -ne 0) { throw 'Resultado incierto o fallido; no reintentar ni finalizar.' }
$summary = $result | ConvertFrom-Json
if ($summary.gpg_exit -ne 0 -or $summary.ssh_exit -ne 0 -or $summary.remote_state -ne 'AWAITING_OWNER_GPG_CONFIRMATION') { throw 'No se confirmó el estado esperado; no finalizar.' }
& $ssh -T -i $key -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=20 $hostName 'sudo -n /usr/local/sbin/dusema-restore-fab5f3fb-config-finalize'
if ($LASTEXITCODE -ne 0) { throw 'Finalización de configuración falló; detenerse.' }
```

No arrancar PostgreSQL, API ni Web hasta que ambas finalizaciones estén confirmadas y se vuelva a revisar el aislamiento del laboratorio.

## Política de fallo

Cualquier error de transporte, timeout, salida no cero, marcador inesperado o estado ambiguo detiene el procedimiento. No retransmitir, no eliminar marcadores/evidencia, no limpiar volúmenes y no crear otra tentativa. Conservar los respaldos cifrados y solicitar una revisión nueva de estado.

## Estado de publicación

Completar tras el PR: enlace/ID, SHA de squash, checks, revisión independiente y verificación post-merge.
