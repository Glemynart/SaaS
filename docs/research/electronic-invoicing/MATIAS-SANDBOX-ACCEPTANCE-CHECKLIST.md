# Validación contractual de MATIAS Sandbox

**Estado al 2026-12-08:** autenticación y seis consultas GET allowlisted
confirmadas; el contrato de emisión de la cuenta y su compatibilidad efectiva
siguen sin certificar. No se ejecutó ningún POST, no se descargaron archivos y
no se transmitió un documento.

**Alcance:** preparar una única factura sintética de prueba. Este documento no
certifica DIAN, aplicabilidad tributaria, preparación para producción ni
autorización para emitir.

## Evidencia autenticada de la cuenta Sandbox

El preflight PowerShell 5.1 usa el PAT DPAPI en memoria, host fijo, GET
allowlisted y redirecciones bloqueadas. Su salida fue sanitizada; no se
conservaron respuestas completas ni campos privados. Las seis solicitudes
autenticadas del 2026-12-08 respondieron HTTP 200 con la cabecera de entorno
`sandbox` y respuesta de proveedor exitosa.

| Consulta de solo lectura           | Resultado sanitizado observado                                                                                                                                           | Lo que no demuestra                                                                                                                                              |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /company`                     | Registro de la empresa propia presente; campos de identidad legal y ubicación presentes.                                                                                 | No confirma que la empresa propia esté autorizada como emisor para el contrato de factura ni publica aquí sus datos.                                             |
| `GET /resolutions?limit=15&page=1` | 11 registros; la primera página estaba completa. Una resolución de tipo 7 estaba activa, vigente el 2026-12-08, con rango configurado y número inicial dentro del rango. | No se registran número de resolución, prefijo, consecutivo ni rangos privados. La configuración de cuenta no resuelve la discrepancia contractual del proveedor. |
| `GET /software?page=1`             | Cuatro registros; `type_id` 1–4, todos en `environment_id=2` (pruebas/habilitación); estado de proceso de prueba `INITIAL`.                                              | No confirma que la habilitación de facturación esté terminada. Se omitieron identificadores, PIN, clave técnica, `testsetid` y número inicial.                   |
| `GET /memberships/summary`         | Membresía Developer; límite 5.000, consumo 0, restante 5.000, no ilimitada, vigencia hasta 2027-12-04.                                                                   | No establece cuántas unidades consume una emisión aceptada, rechazada o ambigua ni su costo monetario.                                                           |
| `GET /certificate`                 | Registro presente, categoría de extensión P12, no vencido al 2026-12-08.                                                                                                 | No se expone nombre, certificado, contraseña ni identidad titular; no acredita por sí solo habilitación DIAN/Sandbox.                                            |
| `GET /document-type`               | 15 filas; ID 7 presente e ID 1 ausente.                                                                                                                                  | El catálogo observado de una cuenta no reemplaza un contrato versionado ni certifica el significado fiscal aplicable.                                            |

La cuenta propia es el escenario inicial elegido porque evita crear una empresa
cliente o realizar otra escritura remota. La empresa propia sí aparece
configurada, pero MATIAS aún debe confirmar que puede actuar como emisor sin
`client_uuid`. Un informe de preflight anterior registró cero clientes Sandbox;
no se repitió la consulta de clientes en esta fase y no se asume que ese conteo
continúe vigente.

Se excluyeron `GET /company/settings` (puede crear valores por defecto),
endpoints de sincronización, cualquier consulta a DIAN y toda operación de
escritura. La salida no contiene PII, UUID de cuenta ni material secreto.

## Fuentes oficiales, versión y procedencia

Las páginas y recursos se consultaron directamente el 2026-12-08. Los SHA-256
corresponden al cuerpo HTTP de la fuente pública, calculado en memoria. No se
guardaron cuerpos de respuesta en el repositorio. `info.version=3.2.0` del
OpenAPI, la versión OpenAPI `3.0.0` y el pie de página `v3.10.0` observado en
el sitio documental son identificadores distintos; no se asume equivalencia.

| Fuente oficial                                                                                        | Versión declarada relevante                                       |  Bytes | SHA-256                                                            |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | -----: | ------------------------------------------------------------------ |
| [OpenAPI JSON](https://docs.matias-api.com/openapi.json)                                              | OpenAPI `3.0.0`; `info.version` `3.2.0`                           | 558362 | `2c97979d60d513d472df3956238d1c99b67b90a02560d9a2767394e59185c7c6` |
| [Colección Postman — página](https://docs.matias-api.com/docs/sandbox/postman/)                       | La página declara 43 solicitudes                                  |  42045 | `d4f9f220312a240c11c91281a3426dd4d2ee906eae299804c3997dfec2370370` |
| [Colección Postman — JSON](https://docs.matias-api.com/sandbox-quickstart.postman_collection.json)    | Metadatos de colección dicen 23 solicitudes; difiere de la página | 265094 | `9233e4e8a3725669ffe5330e7b9c70e536b672a3b0ab31adf7d980fa3f3fa8b3` |
| [Quickstart Sandbox](https://docs.matias-api.com/docs/sandbox/quickstart/)                            | Sin versión de API declarada en la página                         | 124643 | `4bc8d5de294f771f3329535c47a189c926d0e8f4c6f77511eae3fb7a1bae46a6` |
| [Índice de ejemplos de facturación](https://docs.matias-api.com/docs/jsons-billing/invoices/)         | Sin versión declarada                                             |  67332 | `7f032ac9ccc972409830d075440fa7cfaa8a4586a4dfd855141ec5d85ee05d2e` |
| [Ejemplo de factura](https://docs.matias-api.com/docs/jsons-billing/invoice/)                         | Sin versión declarada                                             |  83162 | `9be5658841999b1824de974ee5c2c3f667eda00f1f9ad33461fb0e889ef723c9` |
| [Ejemplo de consumidor final](https://docs.matias-api.com/docs/jsons-billing/invoice-final-consumer/) | Sin versión declarada                                             |  74985 | `56074d16f8f7a10672dd81c088b89587f1a709afde710e310386f2dd720ec2b4` |
| [Campos de facturación](https://docs.matias-api.com/docs/billing-fields/)                             | Sin versión de API declarada; pie documental `v3.10.0` observado  | 395072 | `94dd077dfce3d1d7603cefece748d53283f9466f3e1b5d84f7d297a3c21397d6` |
| [Facturación y POS](https://docs.matias-api.com/docs/endpoints/invoices-pos/)                         | Sin versión de API declarada                                      | 150520 | `ece4009340b7cf1d2b299acdc0820c61f6d1088e743b4a34600a5cd3b70803d9` |
| [Resoluciones DIAN](https://docs.matias-api.com/docs/endpoints/dian-resolutions/)                     | Sin versión de API declarada                                      | 148288 | `d68e37d6f1fa6ce745546f5f3d0d0c331376fd0cc44462e26aff7451ede085a3` |
| [Software DIAN](https://docs.matias-api.com/docs/endpoints/dian-software/)                            | Sin versión de API declarada                                      | 149018 | `1d4021a123fca62f871536b8bbb4cdce9c4234320f7e2830d78ef0c40ac431fa` |
| [Certificado digital](https://docs.matias-api.com/docs/endpoints/digital-certificate/)                | Sin versión de API declarada                                      | 105736 | `124a4dfdec4f68a1042e3a44a0f01866d40e5dc1b81b4087c666d21359db2049` |
| [Empresa](https://docs.matias-api.com/docs/endpoints/company/)                                        | Sin versión de API declarada                                      | 240579 | `de6937671b5cf7fa87d6228bdb316fe143554531fba32d76950e8b078e30721b` |

La colección Postman se inspeccionó como dato y no se importó ni ejecutó. Su
página incluye flujo de registro de cuenta productiva, autenticación/PAT y
solicitudes de escritura; la diferencia 43/23 debe resolverse con MATIAS antes
de considerarla inventario completo. No utilizar sus variables, scripts ni
ejemplos como fuente de credenciales o de automatización ejecutable.

## Discrepancia del tipo documental

La evidencia actual favorece `type_document_id=7` como candidato experimental
para factura electrónica estándar:

- `billing-fields` identifica el ID API 7 con código DIAN 01 (venta) y dice que
  se envía el ID de base de datos, no el código DIAN.
- La documentación de resoluciones dice que el tipo de la resolución y el de
  emisión deben coincidir, identifica 7 como factura electrónica y advierte
  que 1 y 3 no sirven para localizar la resolución de emisión.
- Los ejemplos oficiales de factura y factura con consumidor final usan tipo 7.
- Los GET de esta cuenta muestran tipo 7 y una resolución 7 activa, mientras
  que el catálogo de tipos observado no contiene 1.
- La página `invoices-pos` sigue afirmando que 1 es factura estándar y 7 es
  salud. Esta contradicción pública no está resuelta por una respuesta
  contractual de MATIAS para la cuenta/versiones concretas.

Por tanto, el ID 7 queda fijado únicamente en el mapper de laboratorio
`matias-sandbox-first-cohort-v1-experimental`; no se publica ni activa un
mapping global o de producto. MATIAS debe confirmar por escrito el ID de
emisión para la cuenta antes de una solicitud real.

## Cohorte sintética preparada — solo dry-run

Escenario elegido: cuenta propia Developer Sandbox como contexto candidato,
consumidor final sin objeto `customer`, una línea sintética, cantidad uno,
COP por omisión documentada (`currency_id` omitido), importe unitario/base
COP 10.00, y tasa 19%/`tax_id=1` exclusivamente como muestra documental. El
tratamiento de impuesto no expresa criterio tributario para Dusema ni para un
cliente real. Pago de contado y medio 10 también son referencias del ejemplo,
no valores certificados para la cuenta. Unidad 1093, tipo de identificación
4 y precio de referencia 1 son referencias de muestra, no mappings de
catálogo aprobados.

El mapper exige resolución tipo 7 coincidente, activa, vigente y con número
dentro del rango. Para impedir emisión accidental, el fixture solo acepta
resolución y prefijo sintéticos fijos y claramente no utilizables. El payload
usa UUID estable derivado de identidad sintética. No contiene comprador,
correo, adjuntos, credenciales, datos personales ni valores de resolución real.
El CLI no admite argumentos: no tiene lector de PAT, transporte HTTP, ruta
POST, reintento ni descarga de evidencia.

Reproducir únicamente en local:

```powershell
pnpm --filter @saas/api exec ts-node --project tsconfig.json scripts/matias-first-cohort-dry-run.ts
pnpm --filter @saas/api exec ts-node --project tsconfig.json scripts/matias-first-cohort-v1.spec.ts
```

Salida del fixture al 2026-12-08: `type_document_id=7`, COP 10.00 + impuesto
de muestra COP 1.90 = total COP 11.90; pago exacto COP 11.90; correo
deshabilitado; cero llamadas; SHA-256 del payload
`43f80dcdc07a80394dff4bad49714c6c2266e63b77e7d00f51ef47baa50c347a`.
La resolución sintética hace que el payload sea deliberadamente no emitible.

## Matriz de aceptación

| Área                                     | Estado                                      | Evidencia / requisito restante                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Autenticación de lectura                 | PASS                                        | Seis GET allowlisted respondieron HTTP 200 y marcador Sandbox el 2026-12-08. No se identifica ni expone el PAT.                                                                                                                                                                                                                                                                                                                                |
| Configuración del emisor                 | PARCIAL                                     | Empresa, resolución y certificado presentes; software DIAN en `INITIAL`. MATIAS debe confirmar el emisor, habilitación y preparación efectiva.                                                                                                                                                                                                                                                                                                 |
| Catálogo de cuenta                       | PASS con límites                            | Tipo 7 presente y 1 ausente en GET; una resolución 7 activa. No acredita contratos ni vigencia legal por sí solo.                                                                                                                                                                                                                                                                                                                              |
| Contrato documental                      | PARCIAL / CONFLICTO                         | Fuentes favorecen 7; `invoices-pos` contradice. Requiere respuesta contractual de MATIAS.                                                                                                                                                                                                                                                                                                                                                      |
| Mapper experimental / importes           | PASS local                                  | Validación exacta, BigInt para centavos, rechazo de fracciones de centavo, UUID estable, totales coherentes, schema estricto. No equivale a compatibilidad real.                                                                                                                                                                                                                                                                               |
| Transporte falso                         | EXISTENTE                                   | Las pruebas de `MatiasSandboxElectronicInvoiceProvider` verifican el host fijo y outcomes con fetch falso. No son aceptación del proveedor.                                                                                                                                                                                                                                                                                                    |
| Emisión real o simulada                  | NO EJECUTADA                                | Ningún `POST /invoice` se realizó ni queda autorizado en esta preparación.                                                                                                                                                                                                                                                                                                                                                                     |
| Rechazo / timeout / reintento / colisión | PENDIENTE                                   | No se enviaron Magic Values; la conducta publicada debe validarse en Sandbox después de autorización separada.                                                                                                                                                                                                                                                                                                                                 |
| Manifiesto                               | PARCIAL                                     | Pruebas locales validan varios metadatos, rechazan manifiestos mayores de 10 entradas y descartan URLs/rutas. No se consultó un manifiesto real.                                                                                                                                                                                                                                                                                               |
| Evidencia privada múltiple               | IMPLEMENTACIÓN LOCAL; INTEGRACIÓN PENDIENTE | Se añadió un modelo tenant-scoped append-only para runtime, migración con RLS y registro idempotente de varios blobs ya obtenidos por una ruta confiable. Las pruebas cubren hash, aislamiento de intento, auditoría y reintentos. No hay downloader, endpoint de descarga ni archivos reales; el test PostgreSQL/RLS no se ejecutó. Una transacción fallida puede dejar blobs privados huérfanos para una reconciliación explícita posterior. |
| Aceptación DIAN / producción             | FUERA DE ALCANCE                            | El sandbox simula respuestas; no acredita conformidad ni autorización productiva.                                                                                                                                                                                                                                                                                                                                                              |

## Evidencia, límites y comportamiento de errores

- El cliente actual de MATIAS limita el host al Sandbox, usa `redirect: manual`,
  requiere `X-MATIAS-Environment: sandbox`, limita cuerpos y no retransmite
  automáticamente una respuesta incierta. El adaptador no está registrado en
  Nest ni conectado al flujo productivo.
- La reconciliación no fabrica `acceptedAt`; solo conserva una hora de
  aceptación entregada por MATIAS. Un resultado ambiguo se concilia antes de
  cualquier retransmisión. El UUID remoto no sustituye la idempotencia interna
  de ADR-020.
- `listEvidenceManifest` devuelve solo UUID/tipo/nombre saneados y descarta
  rutas o URL; la lectura se limita a 10 entradas. La prueba local valida
  varios elementos y que ninguna URL se siga. El nuevo registro permite varios
  objetos privados por intento de conciliación, los relaciona con el UUID ya
  guardado en el resultado, limita tamaño/contenido, registra hashes y audita
  las altas dentro de la transacción tenant. Los blobs se entregan como bytes;
  el código no hace descargas HTTP. El contrato de descarga del proveedor,
  autorización de esa operación, lectura posterior y RLS con PostgreSQL real
  siguen pendientes. Si falla la persistencia tras una carga a storage, el
  objeto privado puede quedar huérfano; la detección/reparación se mantiene
  separada y no elimina archivos automáticamente.
- La página oficial de Postman declara 43 requests y la metadata del JSON 23.
  No se importó ni ejecutó la colección. No usar su flujo productivo.
- Las consultas GET no establecen el costo monetario ni la cuota exacta de una
  emisión. La membresía muestra 5.000 restantes, pero no debe suponerse que una
  emisión consume exactamente una unidad.

## Autorización y respuestas que faltan antes de una primera emisión

La siguiente autorización operativa debe especificar una sola operación,
después de resolver estas condiciones de GO/NO-GO con MATIAS:

1. Confirmar que la cuenta propia Developer puede emitir la factura estándar
   como emisor sin `client_uuid`; no crear una subcuenta. Si exige otra empresa,
   detenerse y pedir autorización independiente para crearla.
2. Confirmar por escrito el tipo documental aplicable (`7` frente a la página
   contradictoria que marca `1`) para la cuenta y versión de API concretas.
3. Confirmar que el software de facturación pasó de `INITIAL` al estado de
   habilitación que permite el caso, y que resolución/certificado/numeración
   son aceptados para esa prueba. No incluir sus valores privados en el repo.
4. Confirmar por contrato los campos y códigos para consumidor final, unidad,
   identificación de ítem, impuesto, pagos y totales. El fixture usa valores
   tomados solo de muestras públicas y no reemplaza esa confirmación.
5. Confirmar la cuota/costo de emisión aceptada, rechazada y ambigua, y la
   cuota de conciliación. Si MATIAS no lo aclara, registrar costo/cuota como
   desconocidos antes de decidir.
6. Acordar evidencia recuperable: el manifiesto solo se lista; verificar si
   hay un endpoint GET directo, fijo y documentado para cada artefacto y si la
   membresía lo permite. No hacer POST de descarga ni seguir URL arbitraria.

Si todas las condiciones se confirman, la solicitud posterior debe autorizar
exactamente una llamada a
`POST https://sandbox-api.matias-api.com/api/ubl2.1/invoice`, una sola factura
sintética, sin datos reales, sin correo ni adjuntos, sin subcuentas y sin
reintento automático. Debe aceptar que el documento y el posible consecutivo
queden persistidos en la cuenta Sandbox. Cualquier timeout o respuesta
ambigua detiene la ejecución y requiere conciliación por el UUID antes de
considerar otra emisión. El límite de gasto personal de USD 5 se conserva; el
costo/cuota de MATIAS se marca desconocido hasta confirmación.

**GOAL-02/H2 sigue abierto.** Ni esta preparación, ni los GET, ni las pruebas
locales equivalen a una emisión probada o a una liberación del producto.

## Actualización contractual y de evidencia — 2026-12-10

Esta actualización incorpora el resumen de respuesta de soporte de MATIAS
aportado expresamente por el propietario. Codex no abrió ni verificó el correo
original; por tanto, los puntos siguientes se clasifican como **confirmados por
la declaración del propietario sobre la respuesta de soporte**, no como una
inspección independiente del proveedor. Supera únicamente los bloqueos de
Sandbox que indica y no aprueba un contrato general ni mappings fiscales para
clientes.

| Punto                      | Respuesta de soporte comunicada por el propietario                                                                                                          | Alcance                                                                                                                         |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Emisor                     | La empresa propia Developer Sandbox puede emitir sin empresa cliente ni `client_uuid`.                                                                      | Cuenta propia de Sandbox; no aplica a producción ni autoriza subcuentas.                                                        |
| Tipo documental            | Factura estándar usa `type_document_id=7`.                                                                                                                  | Caso Sandbox indicado; la página `invoices-pos` conserva una discrepancia documental. No es mapping global.                     |
| DIAN y estado del software | Sandbox no transmite a DIAN y no requiere habilitación DIAN, aunque el software aparezca `INITIAL`.                                                         | Solo Sandbox; no acredita preparación fiscal o productiva.                                                                      |
| Consumidor final y correo  | Omitir el objeto `customer` y usar `send_email=0`.                                                                                                          | Forma del ejemplo/cohorte Sandbox; no sustituye validación del payload real.                                                    |
| Aceptación                 | Aceptar únicamente cuando `response.IsValid == "true"` y `response.StatusCode == "00"`.                                                                     | Criterio comunicado para normalizar una respuesta; aún no observado en una emisión real.                                        |
| Timeout y conciliación     | Consultar únicamente `GET /documents/{uuid}` antes de considerar otra operación.                                                                            | No retransmitir por ausencia observada; una consulta vacía no autoriza otro POST.                                               |
| ZipKey / ZIP status        | ZipKey y `POST /status/zip/{trackId}` corresponden a habilitación/producción, no a la conciliación Sandbox descrita.                                        | No ejecutar ni inferir que estos flujos están validados.                                                                        |
| Costo y cuota              | Soporte informó costo monetario Sandbox de USD 0 y una unidad solo por factura validada, una vez; rechazos, timeouts y consultas no consumen por sí mismos. | Información reportada para Sandbox. No verifica consumo posterior, cargos de otros servicios ni el presupuesto global de USD 5. |

### Separación de evidencia

| Categoría           | Evidencia y límite                                                                                                                                                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Contrato comunicado | Resumen de soporte aportado por el propietario, limitado a la cohorte Sandbox descrita. No se inspeccionó la fuente original.                                                                                                                                            |
| Observación por GET | Los informes previos registran GET autenticados allowlisted y respuestas de cuenta/catálogos. La consulta previa del UUID autorizado respondió HTTP 200 con `dataRecord=null`; el informe de esa ejecución registra cero POST. Esta tarea no repitió consultas externas. |
| Transporte falso    | Las pruebas locales con transporte simulado verifican el código, el host restringido y la normalización de respuestas sintéticas. No prueban que MATIAS acepte el payload.                                                                                               |
| Emisión real        | **NO EJECUTADA / NO-GO**. No existe HTTP status de emisión, `IsValid`, `StatusCode`, CUFE, `trackId`, consecutivo consumido ni hash de respuesta real.                                                                                                                   |

La declaración del propietario no convierte los valores de la cohorte en
reglas DIAN para productos o clientes. Permanecen pendientes, entre otros, la
aplicabilidad tributaria de cada venta, los mappings generales y su vigencia,
la revisión de snapshots, el tratamiento de clientes reales, la evidencia
privada y la certificación fiscal. Ningún código candidato de unidad,
producto/servicio, impuesto, responsabilidad o medio de pago se aprueba por
una sola respuesta de soporte o por un ejemplo.

Se preservan sin cambios la autorización one-shot previa, el payload y el
UUID; su hash SHA-256 es
`ed2e90f34e7b3e74d0c531a46707ca21e32347eaf8990e96a77fcef7d256509c` y el UUID
es `3130abcf-ac4a-59fb-b895-d8b45b408eff`. No se regeneraron, retransmitieron
ni utilizaron en esta actualización. El ejecutor real sigue deshabilitado por
defecto, no está registrado como adaptador activo en Nest y no hay acción de
emisión en la UI. El bloqueo de ejecución anterior permanece; no se buscó una
vía alternativa.

**Dictamen vigente:** el contrato reportado reduce incertidumbre para la
primera cohorte de MATIAS Sandbox, pero la compatibilidad efectiva de emisión
sigue pendiente porque no se ejecutó el POST. H2 continúa abierto.
