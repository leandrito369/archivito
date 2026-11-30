# QA-01.1 — Diagnóstico técnico e inventario de deuda de Archivito

- **Rama y SHA auditado (`main`):** `90ec57b89ae2aaf17ecf49dac8fb1d0540300847` (incluye `0.4B` completo: PR #64 + PR #66, y migración CI SonarCloud PR #67)
- **Organización / Proyecto SonarCloud:** `leandrolobayan` / `leandrito369_archivito`
- **Análisis SonarCloud auditado:** `1599a6bc-97af-42db-8d55-8c7923ee9cd3` (`2026-11-30T13:59:32+0000`, GitHub Actions run `46433986991`)
- **Inventario exhaustivo (CSV):** [INVENTARIO_SONARCLOUD.csv](./INVENTARIO_SONARCLOUD.csv) (`216` filas, paginación completa verificada)
- **Matriz y backlog priorizado:** [MATRIZ_DEUDA_TECNICA.md](./MATRIZ_DEUDA_TECNICA.md)
- **Línea base evolutiva:** [LINEA_BASE_CALIDAD.md](./LINEA_BASE_CALIDAD.md)

---

## 1. Resumen ejecutivo

El inventario real y reproducible sobre `main` (`90ec57b`) registra **216 incidencias abiertas** (frente a la referencia histórica desactualizada de 244 de PR #62 y las 272 pre-migración que incluían 55 incidencias de `tests/` mal indexado como `FIL`):

- **4 Vulnerabilidades (`security_rating = C / 3.0`, esfuerzo `190 min`):** 3 en `.github/workflows/browser-smoke.yml` (`S8541`, `S8543`, `S8544`) y 1 en `app/digitalizar.html:277` (`S2245`).
- **9 Bugs (`reliability_rating = C / 3.0`, esfuerzo `13 min`):** 8 `css:S4649` en `app/index.html:9` y 1 `Web:InputWithoutLabelCheck` en `app/index.html:44`.
- **203 Code Smells (`sqale_rating = A / 1.0`, `sqale_index = 1.160 min` / `19h 20m`):** concentrados en el motor de sincronización incremental (`app/sync-*.mjs`, `server/sync-*.mjs`, `supabase/functions/...`) y en 25 reglas `plsql:S1192` sobre SQL PostgreSQL (`docs/sql/`).
- **0 Security Hotspots.**
- **Cobertura medida en CI:** **`78,5 %`** global (`78,0 %` líneas, `79,5 %` ramas; `93,3 %` en New Code).
- **Duplicación global:** **`2,1 %`** (`2` bloques, `146` líneas), localizados **100 %** en dos archivos SQL (`docs/sql/cloud_03_5c3b1_candidate.sql` y `docs/sql/cloud_03_5c3b2a_closed_rpc.sql`) y **`0,0 %`** en JavaScript, TypeScript, HTML, CSS y Python.

---

## 2. Auditoría de configuración de SonarCloud (`QA-01.1D`)

| Aspecto auditado | Estado comprobado en `90ec57b` | Evaluación |
| --- | --- | --- |
| **Método de análisis** | CI-based via `.github/workflows/sonarcloud.yml` (`sonar.autoscan.enabled = false`) | Correcto y trazable por SHA |
| **Quality Gate** | `Sonar way` (ID `9`, por defecto, Clean as You Code) | Umbrales intactos; en `90ec57b` marca `OK` solo porque `VERSION: 0.3.1` movió `previous_version` al `2026-11-30T01:39:33Z`. Overall Security/Reliability siguen en `C`. |
| **Perfiles de calidad** | `Sonar way comprehensive` en los 6 lenguajes (`js`, `plsql`, `py`, `ts`, `web`, `yaml`) | Activos y sin desactivaciones |
| **Alcance y exclusiones** | `sonar.exclusions=node_modules/**,dist/**,build/**,coverage/**,**/package-lock.json` + Autoconfig (`sonar.scanner.autoconfig.enabled=true`) | Sin exclusiones sobre código productivo ni `NOSONAR` |
| **Clasificación `FIL` / `UTS`** | `60 FIL` / `47 UTS` (`172` archivos indexados incluyendo Markdown/JSON) | `tests/` correctamente clasificado como `UTS` |
| **Importación LCOV** | `coverage/lcov.info` importado en `54 ms` (`20` archivos, `2.492/2.704` líneas, `0` rutas sin resolver) | Operativo y validado fail-closed por `lcov-validator.mjs` |
| **Punto ciego `detectBundles`** | `sonar.javascript.detectBundles=true` (por defecto) omitió análisis estático en **11 archivos `app/*.js`** escritos a mano | **Hallazgo crítico de cobertura estática** (ver §2.1) |
| **Dialecto SQL (`.sql` → PL/SQL)** | Analizador Oracle PL/SQL emite **51 advertencias de parseo** sobre 7 archivos PostgreSQL + `Data Dictionary not configured` | **Hallazgo estructural de SQL** (ver §2.2) |

### 2.1 Punto ciego comprobado: `sonar.javascript.detectBundles=true` en 11 archivos `app/*.js`

En el log de `run 46433986991` el analizador JS informó:
`Some of the project files were automatically excluded because they looked like generated code... You can disable bundle detection by setting sonar.javascript.detectBundles=false` y `11 source file(s) without a UDG`.

Los 11 archivos omitidos por el analizador estático (`ncloc = null`, `violations = 0`) son **código manual del núcleo local del producto** con envoltorio IIFE/UMD:

| Archivo omitido del análisis estático | Líneas reales | En LCOV (`lines_to_cover`) | Riesgo del punto ciego |
| --- | ---: | ---: | --- |
| `app/backup-v4.js` | 464 | No (`null`) | **Alto** — exportación/restauración cifrada v4 sin análisis estático ni denominador de cobertura |
| `app/crypto-v4.js` | 123 | No (`null`) | **Alto** — criptografía PBKDF2/AES-GCM v4 sin análisis estático ni denominador de cobertura |
| `app/capture-existing.js` | 170 | No (`null`) | **Medio** — edición no destructiva de hojas sin análisis estático |
| `app/visor-3d-data.js` | 115 | No (`null`) | **Medio** — mapeo de caras/derivados al visor 3D sin análisis estático |
| `app/local-generation.js` | 24 | No (`null`) | **Bajo** — sellado de generación local |
| `app/image-mobile.js` | 368 | Sí (`368`, `71,0 %`) | **Medio** — parser EXIF/HEIC cubierto por LCOV pero sin reglas estáticas |
| `app/preservation.js` | 361 | Sí (`361`, `91,8 %`) | **Medio** — SHA-256/papelera `0.4B` cubierto por LCOV pero sin reglas estáticas |
| `app/backup-plan.js` | 265 | Sí (`265`, `84,5 %` comb.) | **Medio** — políticas de conflicto cubiertas por LCOV pero sin reglas estáticas |
| `app/perspective.js` | 123 | Sí (`123`, `93,0 %`) | **Bajo** — homografía cubierta por LCOV |
| `app/archive-v3.js` | 116 | Sí (`116`, `60,6 %` comb.) | **Medio** — esquema v3/IndexedDB cubierto parcialmente por LCOV sin reglas estáticas |
| `app/paper-math.js` | 61 | Sí (`61`, `97,7 %`) | **Bajo** — geometría 3D cubierta por LCOV |

> **Recomendación (sin aplicar todavía en `QA-01.1`):** evaluar de forma controlada la activación de `sonar.javascript.detectBundles=false` al inicio de `QA-01.2` o `QA-01.5`, asumiendo que revelará incidencias latentes reales y añadirá ~896 líneas ejecutables al denominador de cobertura (reduciendo temporalmente el porcentaje global hasta añadir pruebas unitarias para `backup-v4.js`, `crypto-v4.js` y `capture-existing.js`).

### 2.2 Auditoría del analizador PL/SQL sobre código PostgreSQL

- SonarCloud mapea los 10 archivos `.sql` de `docs/sql/` al sensor Oracle PL/SQL (`plsql`), generando **25 code smells `plsql:S1192`** (literales repetidos) y **51 advertencias `Unable to fully parse`** en 7 archivos porque PostgreSQL usa sintaxis no presente en Oracle PL/SQL (`DO $$`, `SECURITY DEFINER`, `SET search_path`, `ON CONFLICT`, `CREATE POLICY`, `RETURNING`, `pg_proc`).
- Adicionalmente, los únicos **2 bloques duplicados** del repositorio (`2,1 %`, `146` líneas) están entre `docs/sql/cloud_03_5c3b1_candidate.sql` (`91,3 %`) y `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` (`40,1 %`).
- **Invariante crítica:** `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` (`10` incidencias `plsql:S1192`, `5` advertencias de parseo) **NO puede modificarse por estilo** porque las pruebas `E.5.6` exigen el hash MD5 exacto de `prosrc` (`2ba9746fdc9d7ae955832f7c07bf1ead`).

---

## 3. Examen detallado de vulnerabilidades y bugs confirmados (`QA-01.2`)

### 3.1 Vulnerabilidades confirmadas (4 — `security_rating = C`, `190 min`)

| # | Issue Key | Regla | Ubicación exacta | Causa comprobada en código | Riesgo funcional / seguridad | Corrección propuesta (`QA-01.2`) | Regresión requerida |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `AaIEs9gOzNNCcgBTX7TK` | `githubactions:S8541` | `.github/workflows/browser-smoke.yml:26` | `python -m pip install -r requirements-dev.txt` sin `--only-binary :all:` | **Alto (cadena de suministro CI):** permite compilar sdists y ejecutar `setup.py` arbitrario en el runner | Añadir `--only-binary :all:` junto con archivo de requisitos bloqueado | `browser-smoke.yml` (Chromium + Firefox) + SonarCloud CI |
| 2 | `AaIEs9gOzNNCcgBTX7TL` | `githubactions:S8544` | `.github/workflows/browser-smoke.yml:26` | `requirements-dev.txt` no fija árbol transitivo ni hashes verificables | **Alto (reproducibilidad / integridad CI):** dependencias transitivas mutables sin lockfile | Generar `requirements-dev.lock` con versiones exactas y hashes (`--require-hashes`) para Python 3.12 Linux | `browser-smoke.yml` (Chromium + Firefox) + SonarCloud CI |
| 3 | `AaIE5IkeMDFofecq4Q0e` | `githubactions:S8543` | `.github/workflows/browser-smoke.yml:32` | `npm install --ignore-scripts --no-audit --no-fund` en lugar de `npm ci` | **Alto (cadena de suministro CI):** `npm install` puede desviarse del `package-lock.json` | Reemplazar por `npm ci --ignore-scripts --no-audit --no-fund` (y fijar acciones de workflows por SHA completo en `QA-01.2A`) | `browser-smoke.yml` + `pages-build.yml` + SonarCloud CI |
| 4 | `AaIEtAyrOxTf-myh2C6y` | `javascript:S2245` | `app/digitalizar.html:277` | `const id=(crypto.randomUUID?crypto.randomUUID():("rec-"+Date.now()+"-"+Math.random().toString(36).slice(2)));` | **Medio:** fallback usa PRNG no criptográfico (`Math.random()`). En navegadores modernos `crypto.randomUUID` existe, pero el fallback incumple S2245. | Reemplazar el fallback por `crypto.getRandomValues(new Uint8Array(16))` formateado en hex/UUID (igual patrón limpio que `app/index.html`) | `tests/test_digitalizacion.py` + `tests/test_capture_existing.py` (Chromium + Firefox) |

### 3.2 Bugs confirmados (9 — `reliability_rating = C`, `13 min`)

| # | Issue Key(s) | Regla | Ubicación exacta | Causa comprobada en código | Riesgo funcional | Corrección propuesta (`QA-01.2`) | Regresión requerida |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1–8 | `AaIEs9hzzNNCcgBTX7TU` .. `AaIEs9hzzNNCcgBTX7Tb` (×8) | `css:S4649` | `app/index.html:9` | Reglas CSS en la línea 9 declaran `font-family` mediante custom properties/familias sin familia genérica final (`serif` / `sans-serif`) | **Bajo:** degradación tipográfica inconsistente si una fuente no está disponible | Revisar y formatear el bloque `<style>` de `app/index.html` asegurando familia genérica final en todas las declaraciones `font-family` sin introducir nuevas incidencias CSS | `tests/test_browser.py` + `tests/test_firefox_editor_viewer.py` + `npm run test:pages` |
| 9 | `AaIEs9hzzNNCcgBTX7TQ` | `Web:InputWithoutLabelCheck` | `app/index.html:44` | `<input type="file" id="backup-file" class="hidden" accept=".json,application/json">` carece de `<label>` o `aria-label` | **Medio (accesibilidad):** lectores de pantalla no identifican el selector oculto de archivo de respaldo | Añadir `aria-label="Seleccionar archivo de respaldo JSON"` (o `<label for="backup-file" class="hidden">`) preservando el flujo del botón `#backup-import` | `tests/test_browser.py` + `tests/test_archive_v3.py` + `npm run test:pages` |

---

## 4. Distribución completa de las 216 incidencias abiertas (`90ec57b`)

### 4.1 Por tipo, severidad, impacto y lenguaje

| Dimensión | Desglose exacto (`total = 216`) |
| --- | --- |
| **Tipo** | `CODE_SMELL`: **203** (94,0 %) · `BUG`: **9** (4,2 %) · `VULNERABILITY`: **4** (1,9 %) |
| **Severidad** | `CRITICAL`: **39** (18,1 %) · `MAJOR`: **86** (39,8 %) · `MINOR`: **91** (42,1 %) |
| **Impacto Clean Code** | `MAINTAINABILITY`: **203** · `RELIABILITY`: **57** · `SECURITY`: **4** _(una incidencia puede impactar más de una dimensión)_ |
| **Lenguaje / analizador** | `javascript`: **148** (68,5 %) · `plsql`: **25** (11,6 %) · `typescript`: **13** (6,0 %) · `css`: **12** (5,6 %) · `Web`: **8** (3,7 %) · `python`: **7** (3,2 %) · `githubactions`: **3** (1,4 %) |
| **Esfuerzo total estimado** | **1.363 min** (`22h 43m`): `1.160 min` Code Smells + `190 min` Vulnerabilidades + `13 min` Bugs |

### 4.2 Por módulo funcional

| Módulo | Incidencias | % del total | Esfuerzo (min) | Concentración principal |
| --- | ---: | ---: | ---: | --- |
| **Motor Sync Incremental (Cliente)** | 100 | 46,3 % | 656 | `app/sync-incremental-remote.mjs` (21), `sync-incremental-local.mjs` (19), `sync-incremental.mjs` (19), `sync-v3-contract.mjs` (13) |
| **SQL Cloud E.5.6** | 25 | 11,6 % | 100 | `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` (10, MD5 bloqueado), `cloud_03_5c3b3d3_http_acl_candidate.sql` (8) |
| **UI Producto (HTML/CSS)** | 24 | 11,1 % | 108 | `app/index.html` (15, incl. 9 bugs), `app/digitalizar.html` (6, incl. 1 vuln), `app/acceso.html` (2), `app/visor-3d.html` (1) |
| **Auth y Criptografía Compartida** | 17 | 7,9 % | 85 | `app/session-key.mjs` (12), `app/auth-entry.js` (2), `app/shared-crypto.mjs` (2), `app/auth-return.js` (1) |
| **Servidor Sync Incremental** | 15 | 6,9 % | 75 | `server/sync-incremental-fenced-service.mjs` (8), `server/sync-incremental-service.mjs` (7) |
| **Edge Function Sync** | 13 | 6,0 % | 67 | `supabase/functions/archivito-sync-incremental/index.ts` (13) |
| **Build Pages / Tooling** | 9 | 4,2 % | 45 | `scripts/build-pages.mjs` (9) |
| **Pruebas SQL / ACL (`UTS`)** | 6 | 2,8 % | 30 | `tests/sql/test_incremental_cert_multisession.py` (4), `closed_runtime.py` (1), `cert_acl.py` (1) |
| **CI / Workflows** | 3 | 1,4 % | 180 | `.github/workflows/browser-smoke.yml` (3 vulnerabilidades) |
| **Visor 3D Three.js** | 3 | 1,4 % | 15 | `app/visor-three.js` (3) |
| **Pruebas E2E / Unitarias (`UTS`)** | 1 | 0,5 % | 2 | `tests/test_three_viewer.py` (1) |
| **Total** | **216** | **100,0 %** | **1.363** | `33` archivos afectados sobre `107` (`60 FIL` + `47 UTS`) |

### 4.3 Distribución completa por regla (28 reglas, 216 incidencias)

| Regla | Tipo | Severidad | Cantidad | Esfuerzo (min) | Corte asignado |
| --- | --- | --- | ---: | ---: | --- |
| `javascript:S2681` | `CODE_SMELL` | `MAJOR` | 47 | 235 | `QA-01.4` |
| `javascript:S7723` | `CODE_SMELL` | `MINOR` | 36 | 180 | `QA-01.4` |
| `javascript:S9382` | `CODE_SMELL` | `MINOR` | 31 | 155 | `QA-01.4` |
| `plsql:S1192` | `CODE_SMELL` | `CRITICAL` | 25 | 100 | `QA-01.4` _(10 bloqueadas por MD5 `E.5.6`)_ |
| `javascript:S3776` | `CODE_SMELL` | `CRITICAL` | 13 | 221 | `QA-01.3` |
| `css:S4649` | `BUG` | `MAJOR` | 8 | 8 | `QA-01.2` |
| `Web:S6819` | `CODE_SMELL` | `MAJOR` | 7 | 35 | `QA-01.4` |
| `javascript:S6582` | `CODE_SMELL` | `MINOR` | 7 | 35 | `QA-01.4` |
| `typescript:S7723` | `CODE_SMELL` | `MINOR` | 7 | 35 | `QA-01.4` |
| `python:S9073` | `CODE_SMELL` | `MAJOR` | 6 | 30 | `QA-01.4` |
| `javascript:S3358` | `CODE_SMELL` | `MAJOR` | 4 | 20 | `QA-01.3` |
| `typescript:S2681` | `CODE_SMELL` | `MAJOR` | 4 | 20 | `QA-01.4` |
| `javascript:S7758` | `CODE_SMELL` | `MINOR` | 3 | 15 | `QA-01.4` |
| `css:S7924` | `CODE_SMELL` | `MAJOR` | 2 | 10 | `QA-01.4` |
| `css:S9449` | `CODE_SMELL` | `MINOR` | 2 | 10 | `QA-01.4` |
| `javascript:S7781` | `CODE_SMELL` | `MINOR` | 2 | 10 | `QA-01.4` |
| `githubactions:S8541` | `VULNERABILITY` | `MAJOR` | 1 | 60 | `QA-01.2` |
| `githubactions:S8543` | `VULNERABILITY` | `MAJOR` | 1 | 60 | `QA-01.2` |
| `githubactions:S8544` | `VULNERABILITY` | `MAJOR` | 1 | 60 | `QA-01.2` |
| `javascript:S2245` | `VULNERABILITY` | `MAJOR` | 1 | 10 | `QA-01.2` |
| `Web:InputWithoutLabelCheck` | `BUG` | `MAJOR` | 1 | 5 | `QA-01.2` |
| `javascript:S1788` | `CODE_SMELL` | `MAJOR` | 1 | 20 | `QA-01.3` |
| `typescript:S3776` | `CODE_SMELL` | `CRITICAL` | 1 | 7 | `QA-01.3` |
| `javascript:S6353` | `CODE_SMELL` | `MINOR` | 1 | 5 | `QA-01.4` |
| `javascript:S7721` | `CODE_SMELL` | `MAJOR` | 1 | 5 | `QA-01.4` |
| `javascript:S7776` | `CODE_SMELL` | `MINOR` | 1 | 5 | `QA-01.4` |
| `typescript:S9382` | `CODE_SMELL` | `MINOR` | 1 | 5 | `QA-01.4` |
| `python:S5899` | `CODE_SMELL` | `MAJOR` | 1 | 2 | `QA-01.4` |
| **Total** | — | — | **216** | **1.363** | `QA-01.2` (13) · `QA-01.3` (19) · `QA-01.4` (184) |

---

## 5. Brechas de cobertura, complejidad y duplicación (`QA-01.1C` / `QA-01.1E`)

### 5.1 Módulos con `0,0 %` de cobertura medida en SonarCloud (`QA-01.5`)

| Archivo (`FIL`) | `ncloc` | `lines_to_cover` sin cubrir | Situación comprobada |
| --- | ---: | ---: | --- |
| `app/visor-three.js` | 187 | 138 | Ejercitado solo por E2E Chromium/Firefox (`test_three_viewer.py`); sin cobertura LCOV |
| `app/sync-incremental-local.mjs` | 136 | 99 | Ejercitado solo vía Playwright (`test_sync_incremental_local.py`); sin cobertura LCOV |
| `app/auth-entry.js` | 105 | 84 | Integración OAuth PKCE; sin cobertura unitaria LCOV |
| `app/sync-incremental-lab.mjs` | 69 | 52 | Helper de laboratorio de sync; sin cobertura LCOV |
| `scripts/build-pages.mjs` | 92 | 41 | Probado por `test_pages_build.mjs` (excluido del runner LCOV porque audita `dist/`) |
| `supabase/functions/archivito-sync-incremental/index.ts` | 45 | 36 | Edge Function Deno/TS; sin cobertura LCOV |
| `app/sync-incremental-lab-ui.mjs` | 26 | 18 | UI de laboratorio de sync |
| `app/auth-return.js` | 21 | 15 | Probado solo dentro de `test_pages_build.mjs` (sobre `dist/app/auth-return.js`), no en LCOV |
| `app/sync-v3-metrics.mjs` | 15 | 9 | Utilidad de métricas sin test directo en LCOV |
| **5 archivos `app/*.js` ocultos por `detectBundles`** | ~896 reales | `null` | `backup-v4.js`, `crypto-v4.js`, `capture-existing.js`, `visor-3d-data.js`, `local-generation.js` |

### 5.2 Focos de complejidad cognitiva (`14` incidencias `S3776`)

El peor foco del proyecto está en `app/sync-incremental-retention.mjs:18` (**complejidad cognitiva `54`** vs límite `15`), seguido de `app/sync-incremental.mjs:63` (`32`), `app/sync-incremental-remote.mjs:63` (`31`), `app/sync-incremental-lab.mjs:22` (`31`) y `app/sync-v3-contract.mjs:93` (`29`). Todas las 14 alertas `S3776` se concentran en la capa de sincronización incremental (`app/sync-*.mjs` × 13 + `supabase/functions/archivito-sync-incremental/index.ts` × 1).

---

## 6. Hechos comprobados vs. hipótesis y decisiones pendientes

### Hechos comprobados
1. `main` (`90ec57b`) tiene **216 incidencias abiertas** (`4` vulnerabilidades, `9` bugs, `203` code smells, `0` hotspots), cobertura global **`78,5 %`** y duplicación **`2,1 %`** (100 % en SQL).
2. Al integrar PR #66 en `main`, **no se disparó ningún despliegue de Cloudflare** (`Workers Builds: archivito` ausente) y `Supabase Preview` quedó `skipped`.
3. Todas las suites automáticas de `main` (`pages-build`, `browser-smoke` Chromium + Firefox, `sonarcloud.yml`, `SonarCloud Code Analysis`) finalizaron en verde.
4. Las 55 incidencias retiradas al migrar a CI corresponden exclusivamente a reclasificación `FIL → UTS` en `tests/`; el código productivo conservó paridad 100 %.

### Hipótesis técnicas (requieren verificación en cortes posteriores)
1. Activar `sonar.javascript.detectBundles=false` probablemente expondrá incidencias adicionales y reducirá temporalmente el porcentaje global de cobertura al hacer visibles `backup-v4.js`, `crypto-v4.js`, `capture-existing.js`, `visor-3d-data.js` y `local-generation.js`.
2. Parte de las 31 alertas `javascript:S9382` (`await` dentro de bucle) en `app/sync-incremental*.mjs` y `server/sync-incremental*.mjs` pueden corresponder a operaciones secuenciales estrictamente ordenadas (CAS, fencing, lectura ordenada de bloques) que no deben paralelizarse ciegamente con `Promise.all`.

### Bloqueos / decisiones pendientes antes de ejecutar `QA-01.2`–`QA-01.5`
1. **Decisión sobre `sonar.javascript.detectBundles=false`:** definir si se activa en `QA-01.2` (para auditar de inmediato `crypto-v4.js` y `backup-v4.js`) o en `QA-01.5` (cuando se incorporen sus pruebas unitarias LCOV).
2. **Decisión sobre dialecto PostgreSQL (`plsql:S1192` y 51 advertencias de parseo):** dado que `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` tiene MD5 bloqueado por `E.5.6`, en `QA-01.4` deberá decidirse el tratamiento gobernable del perfil SQL sin usar `NOSONAR` ni alterar el hash certificado.
3. **Despliegues Cloudflare pausados:** mantenerlos desactivados durante `QA-01.2`–`QA-01.6` hasta certificación final.
