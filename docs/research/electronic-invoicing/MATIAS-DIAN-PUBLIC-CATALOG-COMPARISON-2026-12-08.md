# Comparación pública de catálogos DIAN/MATIAS — 2026-12-08

## Alcance y método

- Se ejecutó `pnpm exec ts-node --project tsconfig.json -r tsconfig-paths/register scripts/compare-dian-matias-public-catalogs.ts` desde `apps/api`.
- El extractor hizo 20 solicitudes GET públicas, secuenciales y sin autenticación a los catálogos allowlisted de MATIAS. No usó PAT, no consultó datos de cuenta, no realizó escrituras y no guardó las respuestas completas.
- La fuente local DIAN se limita a la Caja de Herramientas FE 1.9 (2026-2) y a los registros/versiones declarados por el catálogo interno. La validez individual de una tabla permanece `UNKNOWN` cuando el control de cambios de la fuente no la demuestra.
- La comparación normaliza códigos/etiquetas solo para detectar candidatos. No asigna equivalencias jurídicas, mappings operativos ni vigencia. En todos los cruces `validity=UNKNOWN` y `mappingSelected=false`.
- Los hashes son SHA-256 de filas canónicas ordenadas por claves y filas. Permiten detectar cambios al repetir la consulta; no certifican la fuente ni su vigencia.

## Diez pares priorizados

| Catálogo DIAN                 | Filas DIAN | Catálogo MATIAS     | Filas MATIAS | Código y etiqueta exactos | Validez   | Mapping seleccionado |
| ----------------------------- | ---------: | ------------------- | -----------: | ------------------------: | --------- | -------------------- |
| `DIAN_FE_DOCUMENT_TYPE`       |          1 | `documentTypes`     |           15 |                         0 | `UNKNOWN` | No                   |
| `DIAN_FE_CURRENCY`            |          1 | `currencies`        |           17 |                         1 | `UNKNOWN` | No                   |
| `DIAN_FE_IDENTIFICATION_TYPE` |         13 | `identityDocuments` |           18 |                         6 | `UNKNOWN` | No                   |
| `DIAN_FE_COUNTRY`             |        249 | `countries`         |          249 |                       162 | `UNKNOWN` | No                   |
| `DIAN_FE_DEPARTMENT`          |         33 | `departments`       |           33 |                         0 | `UNKNOWN` | No                   |
| `DIAN_FE_MUNICIPALITY`        |      1.125 | `cities`            |        1.123 |                       986 | `UNKNOWN` | No                   |
| `DIAN_FE_UNIT_OF_MEASURE`     |      1.093 | `quantityUnits`     |        1.093 |                     1.077 | `UNKNOWN` | No                   |
| `DIAN_FE_PAYMENT_FORM`        |          2 | `paymentMethods`    |            2 |                         2 | `UNKNOWN` | No                   |
| `DIAN_FE_PAYMENT_MEANS`       |         76 | `paymentMeans`      |           77 |                        59 | `UNKNOWN` | No                   |
| `DIAN_FE_TAX_TYPE`            |         22 | `taxes`             |           22 |                        21 | `UNKNOWN` | No                   |

La comparación de tipos documentales no encontró coincidencia exacta entre la
tabla DIAN de una fila y las 15 filas MATIAS. La documentación MATIAS actualmente
publica `type_document_id=1` como Factura Electrónica de Venta y `7` como
Factura Sector Salud; esta referencia documental no resuelve por sí sola la
discrepancia observada en el catálogo público. El mapping de la primera cohorte
permanece bloqueado a confirmación contractual y prueba Sandbox.

Los resultados de pagos (`paymentMethods` 2/2; `paymentMeans` 59/76 exactos) y
de impuestos (21/22 exactos) son señales estructurales para revisión. No
convierten códigos MATIAS en códigos DIAN ni autorizan su uso fiscal.

## Inventario MATIAS y huellas

| Catálogo MATIAS           | Filas | SHA-256 canónico                                                   |
| ------------------------- | ----: | ------------------------------------------------------------------ |
| `destinationEnvironment`  |     2 | `676cdaa2cc2af66439af27665d94cedc4992ed987277c7b8f8c83cd69b5b0a85` |
| `documentTypes`           |    15 | `9ba7ebbe4f5e37d988fe79bc9ff8e661ca3bcc5c950d914f4293877ede8b0d48` |
| `paymentMethods`          |     2 | `0f9b259dd469db09ec11bfb34449719353f937303b59acd4737684726f4ea5fd` |
| `paymentMeans`            |    77 | `da671940d20479b6d73aeb938290b196d97d1817d5d06e2ca2877642fc3a4423` |
| `identityDocuments`       |    18 | `d480d5223fb2a6b69903f18bc8a1866780267579e4a1e0106c8e6863cd9e8950` |
| `organizationTypes`       |     2 | `11533dfc07408a4d9031252b707d714c7de913338e4c291ef96ffcbdf355879f` |
| `fiscalRegimes`           |     5 | `f1bbadad51cce5fe7f5bb20b49a76df58db6753995519c7a6a87ba8af2f8f5da` |
| `accountingRegimes`       |     2 | `af25eb17c5ce1888d52d6e4b5ba6832790efe3eed7ed030e9f30b4396dd6d37e` |
| `deliveryConditions`      |    11 | `8a4d4b3d8f8333d3666bac27c51245336f9b3a61f75b436b591242df7573cc12` |
| `correctionNotes`         |    20 | `64c38b14615bd720eef39847d32560ac8a689a89a30dd445051de95ea7e3aa46` |
| `discountCodes`           |     2 | `2580a3fe84f5b0bae4cca8cc959ce2fe484217565c5aa178f23dd460ba0a2ad4` |
| `operationTypes`          |    15 | `00fe37f0a0d7acc432b6d87eefd3b467af3c3e734ad9ad7b5b2a826998104db3` |
| `taxes`                   |    22 | `abc3c00eb78986ad509a835942ac74e57225832c337ccc3611d0bb031d7f001a` |
| `quantityUnits`           | 1.093 | `72502e0bf2ff519d56962bdf60e61b32a497fdc2ecb5254ead8c1a23d93a7ef3` |
| `itemIdentificationTypes` |     4 | `ef588ea4f1daab3df1afe6051fa166969ade6a734a427b6e6f6db9ea3e7f5663` |
| `referencePrices`         |     3 | `bdd47515433ca82415b0a42b4ebe26424ea97ba9baadc85a5867fdcaa0c1ef0c` |
| `cities`                  | 1.123 | `139fd902ee2484fbd5c281a9059aa9c4339e70520538113e3491b78bd1bd0fec` |
| `departments`             |    33 | `3ec2b2cfb039822da1e523f635f8093d561a71ead2ff76d6ee693b4c0da977cc` |
| `countries`               |   249 | `a380ca5ddc339ce51555b55fecacf618dae0780367dc8bc9b2413535a6bb6fa9` |
| `currencies`              |    17 | `d42bdd90ad82b3449e87f8e34440e68ae86e14e6297854e996c048d9eb02bbaf` |

## Limitaciones

- La salida no conserva filas, etiquetas ni respuestas HTTP completas; solo inventario, conteos y huellas agregadas.
- Los catálogos públicos no validan credenciales, configuración del emisor, membresía, cuotas, contexto de empresa ni payload de emisión.
- La consulta documentada muestra fecha del documento y marcas de creación/actualización, pero no establece una fecha contractual de aceptación DIAN para esta respuesta; el adaptador no registra la hora local como si proviniera del proveedor.
- No se llamó a `POST /invoice`, no se creó una subcuenta y no se descargaron archivos.
- La corrida es una instantánea del 2026-12-08; cambios futuros deben compararse como una nueva revisión, sin reinterpretar retroactivamente la vigencia.
