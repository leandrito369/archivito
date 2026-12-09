# Informe técnico — `QA-01.4B` (análisis caso por caso de asincronía `javascript:S9382`)

- **Lote / Prioridad:** `QA-01.4B` (`L7`) — P1 Saneamiento semántico y estructural
- **Rama:** `qa/01-4b-asincronia-s9382` (base `main` `3d0bda807ce9b0cfc7d6d0199785da4dbc57f605`, tras cierre 100 % verificado de `QA-01.4A`)
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02)
- **Alcance auditado:** **`39/39` incidencias `javascript:S9382`** abiertas en `main` (`3d0bda8`), distribuidas en `10` archivos JS/MJS.

> **Principio rector cumplido:** **cero paralelizaciones ciegas con `Promise.all`**, **cero `NOSONAR`**, **cero rebajas de umbrales**. Solo se paralelizaron operaciones puras, acotadas y sin efectos secundarios ni riesgo de RAM/lease/orden; toda secuencialidad obligatoria por contrato, fencing/lease, revocación o cota de memoria móvil queda documentada y trazada individualmente como **`Justificada`**.

---

## 1. Resumen ejecutivo de decisiones (`39/39` incidencias)

| Categoría | Cantidad | Reducción neta esperada de `S9382` | Criterio técnico aplicado |
| --- | ---: | ---: | --- |
| **Refactorizadas con paralelismo acotado y puro (`1 → 0` / `2 → 0`)** | `6` | **`-6`** | Buffers ya presentes en memoria (`Uint8Array`), caras fijas (`<= 4`) de una sola hoja o copias de `17` archivos estáticos disjuntos en CLI de build (`build-pages.mjs`). |
| **Consolidadas con paralelismo intra-elemento (`4 → 1` y `3 → 1`)** | `7` | **`-5`** (`2` bucles externos pasan a **`Justificada`**) | Paralelismo seguro dentro de una hoja (`<= 4` caras en `archive-v3.js:encodePage`) o dentro de un activo ya cargado (`sha256Hex + seal` sobre el mismo `Uint8Array` en `sync-v3-contract.mjs:sealPendingAsset`), manteniendo secuencial el bucle externo para acotar picos de RAM. |
| **Secuencialidad obligatoria sin modificar (`Justificada`)** | `26` | `0` | Invariantes de seguridad, revocación/lease/fencing, detección fail-closed de cuotas/duplicados, orden determinista de persistencia o límite de memoria RAM/GPU móvil (`<= 128 MB` / `<= 250 MB` / `1000` recuerdos). |
| **Total auditado `QA-01.4B`** | **`39`** | **`-11` smells (`39 → 28`, `-55 min`)** | `11` eliminadas + `28` justificadas técnicamente (`26` intactas + `2` bucles externos tras consolidación). |

---

## 2. Intervenciones aplicadas (`11` smells eliminados en `7` archivos)

| Archivo | Función / helper | `issue_key` (en `3d0bda8`) | Cambio seguro aplicado | Invariantes verificados |
| --- | --- | --- | --- | --- |
| `app/sync-incremental-transport.mjs` | `fingerprint()` | `AaIdw_EJ5iZkjHIzptLM` (`L28`) | Validación síncrona completa de forma, IDs y tamaños antes de calcular `sha256Hex` en paralelo con `Promise.all` sobre `Uint8Array` ya en memoria; se preserva `assets.sort(...)`. | 0 RAM extra, huella determinista idéntica, fail-closed intacto (`1 → 0`). |
| `app/sync-incremental-wire.mjs` | `makeIncrementalWire()` + `buildUploadSpecs()` | `AaIdw_FI5iZkjHIzptLY` (`L49`) | Construcción síncrona de vistas `subarray` sin copia y registro en `objects`, seguida de cálculo `sha256Hex` con `Promise.all` preservando orden exacto de `h.refs` y `chunks[0..n-1]`. | 0 copias extra, orden wire determinista idéntico (`1 → 0`). |
| `app/sync-incremental.mjs` | `validateIncrementalDelta()` + `collectDeltaVerification()` | `AaJBrJo6UUxwUiRdd7-l` (`L274`) | Validación síncrona de refs heredadas, tamaños y ausencia de sobrantes (`fresh.size`) antes de verificar `sha256Hex` en paralelo sobre `Uint8Array` ya en memoria. | 0 RAM extra, rechazo inmediato de estructura/herencia (`1 → 0`). |
| `app/preservation.js` | `stampPageHashes()` + `resolveSideHash()` | `AaI93BJtFKYJujZFu1Vb` (`L79`) | Cálculo concurrente acotado a las `<= 4` caras (`ALL_SIDES`) de una sola hoja reutilizando hashes válidos de `previousPage` cuando el `Blob` no cambió. | Concurrencia acotada `<= 4`, orden de claves idéntico, sin mutar entrada (`1 → 0`). |
| `scripts/build-pages.mjs` | `main()` + `copyPublicFile()` | `AaIdw_Hp5iZkjHIzptMn` (`L31`), `AaIdw_Hp5iZkjHIzptMq` (`L36`) | Copia concurrente de los `17` archivos estáticos únicos del `Set` `publicFiles` con verificación obligatoria y lista blanca `.html`/`.js`. | Cero estado compartido, `19` archivos exactos en `dist/` (`2 → 0`). |
| `app/archive-v3.js` | `encode()` + `encodePage()` | `AaI93BKHFKYJujZFu1Vm`, `Vn`, `Vo`, `Vp` (`L53`–`L56`) | Extracción de `encodePage` que convierte en paralelo las `<= 4` caras de una sola hoja (`Promise.all`), manteniendo secuencial el bucle externo de hojas en `encode`. | Reduce `4 → 1` (`-3` smells); mantiene cota de RAM entre hojas (`<= 4` `FileReader` simultáneos). |
| `app/sync-v3-contract.mjs` | `encodeV3Record()` + `sealPendingAsset()` | `AaIdw_Cl5iZkjHIzptKU`, `KV`, `KW` (`L106`–`L107`) | Extracción de `sealPendingAsset` que ejecuta `sha256Hex(bytes)` y `seal(..., bytes)` en paralelo sobre el mismo buffer ya leído, manteniendo secuencial el bucle externo sobre `state.pending`. | Reduce `3 → 1` (`-2` smells); mantiene 1 activo en claro a la vez y orden determinista de `assets`. |

---

## 3. Trazabilidad individual de incidencias `Justificada` (`28` secuenciales obligatorias)

### 3.1 `26` incidencias secuenciales intactas (marcadas `Justificada` en `INVENTARIO_SONARCLOUD.csv`)

| Archivo | Línea (`3d0bda8`) | `issue_key` | Función | Justificación técnica de secuencialidad obligatoria |
| --- | ---: | --- | --- | --- |
| `app/archive-v3.js` | 136 | `AaJByMrRtv0sEcAujDZc` | `decode` | Invoca `makeThumb` (rasterización Canvas/ImageBitmap) hoja por hoja; paralelizar hasta `25` hojas dispara picos de memoria GPU/RAM móvil y pierde aborto fail-fast. |
| `app/backup-v4.js` | 312 | `AaI93BJIFKYJujZFu1VS` | `decodeAndVerifyV4` | Decodifica hasta `1000` recuerdos (`<= 250 MB`) generando miniaturas y verificando IDs duplicados fail-closed; paralelizar causa OOM en navegadores móviles. |
| `app/backup-v4.js` | 321 | `AaI93BJIFKYJujZFu1VT` | `decodeAndVerifyV4` | Verifica manifiesto SHA-256 inmediatamente tras cada recuerdo decodificado antes de continuar procesando el resto del respaldo de hasta `250 MB`. |
| `app/backup-v4.js` | 368 | `AaI93BJIFKYJujZFu1VU` | `export-form` (`submit`) | Calcula manifiesto SHA-256 por recuerdo manteniendo alineación índice a índice `records[i]` ↔ `manifest[i]` y evitando duplicar buffers en RAM sobre hasta `1000` recuerdos. |
| `app/backup-v4.js` | 369 | `AaI93BJIFKYJujZFu1VV` | `export-form` (`submit`) | Codifica cada recuerdo a DataURL Base64 (+33 % tamaño) de forma secuencial para evitar agotamiento de memoria móvil en bibliotecas grandes. |
| `app/preservation.js` | 94 | `AaI93BJtFKYJujZFu1Vc` | `stampRecordHashes` | Itera hojas (`<= 25`) llamando a `stampPageHashes` (que ya paraleliza sus `<= 4` caras) para acotar copias `blob.arrayBuffer()` a 1 hoja por vez. |
| `app/preservation.js` | 180 | `AaI93BJtFKYJujZFu1Vd` | `verifyRecordIntegrity` | Lee blobs y calcula SHA-256 cara por cara preservando orden determinista `[pageIndex, side]` de `mismatches` y acotando picos `ArrayBuffer` a 1 imagen a la vez. |
| `app/preservation.js` | 195 | `AaI93BJtFKYJujZFu1Ve` | `verifyLibraryIntegrity` | Audita la biblioteca completa (hasta `1000` recuerdos) secuencialmente; paralelizar agotaría RAM en dispositivos móviles. |
| `app/sync-incremental-local.mjs` | 50 | `AaJb71hYfk6BsDhpybuO` | `prepare` | Lee bloques de hasta `4 MB` vía callback externo `readChunk` bajo cota estricta `size <= LIMIT` (`64 MB`) con aborto fail-fast antes de continuar leyendo. |
| `app/sync-incremental-local.mjs` | 53 | `AaJb71hYfk6BsDhpybuP` | `prepare` | Verifica `sha256Hex` bloque a bloque antes de acumular tamaño y admitir en la cola durable IndexedDB, abortando inmediatamente ante bloque corrupto o exceso de cuota. |
| `app/sync-incremental-local.mjs` | 137 | `AaIdw_FT5iZkjHIzptLt` | `verifiedChunks` | Ejecuta `await assertLease()` antes de verificar cada bloque de `4 MB` para abortar de inmediato si el arrendamiento local expiró o fue reemplazado. |
| `app/sync-incremental-local.mjs` | 139 | `AaIdw_FT5iZkjHIzptLu` | `verifiedChunks` | Valida `sha256Hex` bajo protección por bloque de `assertLease()` antes de emitir cualquier petición remota, evitando trabajo o tráfico bajo lease vencido. |
| `app/sync-incremental-remote.mjs` | 203 | `AaJBrJv4UUxwUiRdd7-r` | `publish` | Sube activos secuencialmente con `fence`, `assertLease`, `guard()` (revocación de sesión), corte temprano ante recibo terminal (`earlyEnd`) y progreso ordenado; paralelizar viola serialización de lease/fencing y satura la Edge Function con subidas multi-MB. |
| `app/sync-incremental-remote.mjs` | 228 | `AaIdw_DG5iZkjHIzptK6` | `readAsset` | Descarga bloques de `4 MB` secuencialmente vía `request("download")` (que aplica `ioGuard`, `getSession` y `timeoutMs`), evitando tráfico redundante ante error o revocación y preservando `progress` ordenado. |
| `app/sync-incremental-remote.mjs` | 228 | `AaIdw_DG5iZkjHIzptK7` | `readAsset` | Verifica `sha256Hex` de cada bloque inmediatamente tras descargarlo para fallar en cerrado antes de descargar bloques posteriores de `4 MB`. |
| `app/sync-incremental-wire.mjs` | 73 | `AaIdw_FI5iZkjHIzptLa` | `readIncrementalAsset` | Invoca `readChunk` secuencialmente (punto de control de autorización/revocación por bloque de `4 MB` y cota de buffers temporales antes de copiar en `out`). |
| `app/sync-incremental-wire.mjs` | 75 | `AaJb71jufk6BsDhpybuQ` | `readIncrementalAsset` | Verifica `sha256Hex` de cada bloque recién copiado (`snap`) con aborto fail-fast antes de solicitar el siguiente bloque de `4 MB`. |
| `app/sync-incremental.mjs` | 212 | `AaJBrJo6UUxwUiRdd7-k` | `prepareIncremental` | Cifra/reutiliza hasta `100` activos (`<= 128 MB`) verificando unicidad en `ids` y orden determinista de `refs`/`newAssets` mientras acota el pico de RAM a 1 activo simultáneo. |
| `app/sync-incremental.mjs` | 299 | `AaJBrJo6UUxwUiRdd7-m` | `decodeIncrementalPage` | Descifra las caras de una hoja invocando `readAsset` externo (control de sesión/autorización) y acotando buffers descifrados en memoria. |
| `app/sync-incremental.mjs` | 306 | `AaJBrJo6UUxwUiRdd7-n` | `validateDecodedPageImages` | Valida imágenes decodificadas una a la vez (`createImageBitmap`/decodificador del navegador) para prevenir picos de memoria GPU/RAM. |
| `app/sync-incremental.mjs` | 319 | `AaJBrJo6UUxwUiRdd7-o` | `decodeIncremental` | Decodifica hojas secuencialmente para acotar el pico de RAM descifrada (hasta `128 MB`) y fallar en cerrado si una hoja falla autenticación o `readAsset`. |
| `app/sync-incremental.mjs` | 322 | `AaJBrJo6UUxwUiRdd7-p` | `decodeIncremental` | Ejecuta validación visual de imágenes hoja por hoja una vez autenticados todos los bytes, acotando memoria de decodificación. |
| `app/sync-incremental.mjs` | 325 | `AaJBrJo6UUxwUiRdd7-q` | `decodeIncremental` | Genera y valida miniaturas (`makeThumb` sobre `<canvas>`) secuencialmente para acotar memoria GPU/Canvas y abortar fail-closed ante miniatura inválida. |
| `app/sync-v3-contract.mjs` | 162 | `AaJBkPvRYfDl3xC0NmPT` | `decodeV3Record` | Descifra y verifica SHA-256 de hasta `100` activos (`<= 128 MB`) secuencialmente para acotar RAM simultánea y fallar en cerrado antes de invocar validadores locales. |
| `app/sync-v3-contract.mjs` | 169 | `AaJBkPvRYfDl3xC0NmPU` | `decodeV3Record` | Valida cada `Blob` autenticado secuencialmente (`validateImage`) preservando el contrato de autenticar todos los bytes antes de decodificar y acotando RAM gráfica. |
| `app/sync-v3-contract.mjs` | 170 | `AaJBkPvRYfDl3xC0NmPV` | `decodeV3Record` | Genera y valida cada miniatura (`makeThumb` + `assertValidThumb`) secuencialmente para evitar picos de memoria Canvas/GPU. |

### 3.2 `2` bucles externos que pasarán a `Justificada` tras verificación post-fusión en `main`

- **`app/archive-v3.js` (`encode`, bucle externo de hojas):** tras consolidar `4 → 1` (`encodePage`), el único `await` remanente en el bucle de hojas mantiene acotados los `FileReader`/DataURLs a `<= 4` caras simultáneas (1 hoja por vez).
- **`app/sync-v3-contract.mjs` (`encodeV3Record`, bucle externo de activos):** tras consolidar `3 → 1` (`sealPendingAsset`), el único `await` remanente en el bucle de `state.pending` acota la memoria de texto en claro a 1 activo por vez (frente a `<= 128 MB`) y preserva orden determinista de `assets`.

---

## 4. Pruebas de caracterización (`QA-01.5A`) y verificación

- Nuevas pruebas añadidas:
  - [test_qa_01_2d_bugs.mjs](../../tests/test_qa_01_2d_bugs.mjs): verifica que `archive-v3.encode` paraleliza las `4` caras de una hoja manteniendo orden exacto y barrera secuencial entre hojas.
  - [test_preservation.mjs](../../tests/test_preservation.mjs): verifica que `stampPageHashes` calcula determinísticamente las `4` caras, reutiliza hashes de `previousPage` y rechaza hojas inválidas.
  - [test_sync_incremental_wire.mjs](../../tests/test_sync_incremental_wire.mjs): verifica que `makeIncrementalWire` preserva el orden determinista multi-activo y multi-bloque (`uploads` y `chunks[0..1]`) y pasa roundtrip con `decodeIncremental`.
- Suites obligatorias ejecutadas: `npm run test:coverage`, `npm run build:pages`, `npm run test:pages`, `browser-smoke.yml`, `incremental-closed-runtime.yml`, `incremental-cert-fixture.yml`, `incremental-supabase-*.yml` y `sonarcloud.yml`.
## 5. Cierre verificado en `main`

- **Integración:** PR #82 (`squash`) → `main` **`64c3dc68cbff10a82e4f3ae6ce8d62b6081bf657`** (`3/3` workflows `main` ✅: `SonarCloud` run `48381385784`, `Cloudflare Pages` run `48381385892`, `Navegador local` run `48381385835`).
- **Análisis SonarCloud verificado (`main`):** **`6ad5df93-0dfc-46db-84df-5ac5ce10dbce`** (`2026-12-09T19:04:17+0000`, `revision = 64c3dc68cbff10a82e4f3ae6ce8d62b6081bf657`, Quality Gate **`OK`**, **`A/A/A`** global).
- **Resultados verificados:**
  - **`11` incidencias `S9382` cerradas (`Corregida`) + `28` trazadas como `Justificada` (`39/39` cerradas — `0` `Pendiente` en `QA-01.4B`):** `code_smells` descendió de **`82` → `71`** (`-11`; `0` vulnerabilidades, `0` bugs, `0` hotspots; `sqale_index`: **`382 min` → `327 min`**, `-55 min`).
  - **Reconciliación exacta de los `2` bucles externos consolidados:** `AaJcMdvQysMKrJ5biWYk` (`app/archive-v3.js:69`, reemplazando en su lugar a `AaI93BKHFKYJujZFu1Vm`, con `Vn`/`Vo`/`Vp` marcadas `Corregida`) y `AaJcMdq0ysMKrJ5biWYj` (`app/sync-v3-contract.mjs:112`, reemplazando en su lugar a `AaIdw_Cl5iZkjHIzptKU`, con `KV`/`KW` marcadas `Corregida`), manteniendo paridad exacta `265` filas (`194 Corregida` + `28 Justificada` + `10 Restringida (MD5 E.5.6)` + `33 Pendiente` = `71` abiertas = `327 min`).
  - **Cobertura global:** ascendió de **`83,4 %` → `83,6 %`** (`83,2 %` líneas `4.131/4.965`, `84,5 %` ramas `1.877/2.221`, New Code `92,0 %`; duplicación `1,8 %`).
- **Estado del subcorte:** **Cerrado 100 %** en `main` (`64c3dc6`). Siguiente lote: **`QA-01.4C`** (`18` incidencias HTML/CSS/Python).
