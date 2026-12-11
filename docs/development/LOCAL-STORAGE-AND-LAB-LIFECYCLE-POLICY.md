# Política de almacenamiento local y ciclo de vida de laboratorios

**Estado:** vigente para desarrollo de Dusema
**Actualizada:** 2026-12-11

Esta política protege el almacenamiento del equipo Windows/Docker Desktop y los
hosts de desarrollo de Dusema. No autoriza cambios en VPS, producción, otros
proyectos, recursos de propiedad desconocida ni servicios compartidos.

## Reglas permanentes

1. Mantener como máximo **un laboratorio descartable por host**. Conservar por
   separado la demo persistente de Dusema; una validación que pueda borrar sus
   fixtures debe usar el único laboratorio descartable.
2. Antes de crear un laboratorio, registrar su finalidad, SHA fuente, nombre
   exacto del proyecto Compose, contenedores, redes, volúmenes e imágenes que
   creará, identidad de sus credenciales, evidencia que debe preservarse y
   procedimiento de retirada. No reutilizar recursos históricos ni aceptar
   propiedad dudosa.
3. Medir el espacio libre y el uso atribuible al proyecto antes de builds o
   laboratorios. Comparar la capacidad disponible con el pico esperado del
   build, las imágenes que se conservarán y una versión recuperable. Para
   Windows: objetivo mayor de **40 GiB** libres; alerta por debajo de **30
   GiB**; suspender builds pesados por debajo de **20 GiB**. Entre 20 y 40 GiB,
   continuar un build pesado solo si el espacio estimado y la recuperación
   caben con margen. Usar las herramientas ya disponibles; no instalar
   monitorización adicional.
4. Preferir CI efímero cuando su costo y límites estén comprobados. Reutilizar
   imágenes compatibles e inmutables; agrupar builds ARM64 para no reconstruir
   la misma base repetidamente. No publicar artefactos privados como públicos.
5. No alterar configuración global de Docker, builders compartidos, límites de
   recursos, firewall, puertos o VHDX como respuesta a falta de espacio. No
   ejecutar `docker system prune`, `docker volume prune` ni limpiezas por
   prefijo. La compactación de VHDX es una operación manual del propietario y
   no se inicia desde Codex.
6. Conservar una demo persistente identificada y sus volúmenes. Mantener
   fixtures de pruebas destructivas en el proyecto descartable, separado de la
   demo.

## Ciclo obligatorio del laboratorio descartable

### Antes de crearlo

- Confirmar el contexto/host Docker seleccionado, espacio, versión de Docker y
  builder que se usaría.
- Confirmar que el límite de un laboratorio por host está libre.
- Asignar un nombre único y labels de proyecto que permitan demostrar la
  propiedad; usar redes, volúmenes, base y credenciales propios.
- Registrar de antemano el procedimiento de retirada de **cada recurso exacto**.
- No empezar si el laboratorio necesita recursos compartidos de identidad
  desconocida o si no se puede demostrar el aislamiento requerido.

### Durante la validación

- Registrar SHA, arquitectura efectiva, digest cuando haya imagen, migraciones,
  resultados y fallos reproducibles.
- Guardar evidencia mínima y sanitizada. Excluir secretos, tokens, cadenas de
  conexión, datos personales y dumps de bases.
- No conservar un laboratorio completo solo para mantener logs o fallos
  históricos: preservar el diagnóstico útil y seguir el plan de retirada.

### Después de completar su finalidad

1. Confirmar que la evidencia necesaria está preservada y sanitizada.
2. Inventariar los recursos por nombre y labels exactos; comprobar montajes,
   consumidores, referencias de red y propiedad exclusiva.
3. Retirar solo los recursos exactos registrados para ese laboratorio. No
   borrar una imagen o volumen por nombre parcial, antigüedad o prefijo.
4. Si ownership, consumidor o contenido no son verificables, dejar ese recurso
   intacto y documentar el bloqueo; no ampliar la limpieza.
5. Comprobar que el laboratorio dejó de consumir recursos. No iniciar otro
   descartable en el host hasta cerrar esta verificación.

Los worktrees integrados pueden retirarse solo cuando el commit está preservado
en la rama destino, el worktree está limpio y su contenido no es la única copia
de cambios pendientes. Nunca limpiar un worktree para cumplir esta política.

## BuildKit

En la revisión del 2026-12-11, Docker Buildx local era `v0.38.1`; su ayuda
incluye `buildx prune --max-used-space`, que impone un límite durante una poda
manual. Ese parámetro no configura por sí solo una política persistente de GC.
El uso de BuildKit observado era **0 B**. Se adopta **10 GB** como objetivo a
evaluar para un builder aislado, no como configuración global. No cambiar ni
podar builders compartidos; antes de usar un límite persistente, comprobar la
versión, el builder afectado, su ownership y su impacto sobre otros proyectos.

## Línea base de mantenimiento — 2026-12-11

El propietario confirmó: Windows tenía 88,35 GiB libres, el VHDX de Docker
ocupaba 26,64 GiB, el host reportaba 3 contenedores, 18 imágenes, 96 volúmenes y
BuildKit en 0 B. El volumen `saas_postgres_data` pertenece al proyecto Compose
`saas` y se conserva. El respaldo cifrado en E: fue verificado por el
propietario y se conserva. No repetir limpieza ni compactación por esta línea
base.

La inspección de solo lectura también observó PostgreSQL nativo de Windows en
5432 y el contenedor `saas_postgres_dev` publicado en 5433 con bind no limitado
a loopback. No se observaron conexiones establecidas durante esa consulta, pero
eso no demuestra que no existan consumidores configurados. No se cambió ningún
bind, firewall ni servicio; la necesidad de acceso desde red permanece por
confirmar con los consumidores.

El último espacio reportado en el VPS fue 18 GiB. Es una medición temporal, no
una reserva ni una garantía; hacer un preflight de capacidad antes de cada
operación que construya o almacene artefactos allí.
