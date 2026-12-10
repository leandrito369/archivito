# Matriz de deuda técnica y dependencias — Revisión 02 (`QA-01.1F` / `QA-01.1R`)

- **Plan rector vigente:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02)
- **Estado certificado final (`main`):** `c6909299333a2647121c52504e970837a16198c1` (análisis `19fe0496-5d81-410d-89d1-333c4cd17dba`, **Plan Rector `QA-01` cerrado 100 %** tras PR #67–#86; ver [ACTA_CIERRE_QA_01.md](./ACTA_CIERRE_QA_01.md))
- **Inventario histórico preservado (`216` incidencias):** [INVENTARIO_SONARCLOUD_PRE_RECALIBRACION.csv](./INVENTARIO_SONARCLOUD_PRE_RECALIBRACION.csv)
- **Inventario activo reconciliado (`265` filas: `225` corregidas + `28` justificadas + `10` restringidas + `2` falsos positivos + `0` pendientes):** [INVENTARIO_SONARCLOUD.csv](./INVENTARIO_SONARCLOUD.csv)
- **Informe de recalibración:** [QA_01_1R_RECALIBRACION_SONARJS.md](./QA_01_1R_RECALIBRACION_SONARJS.md)

---

## 1. Matriz de dependencias entre cortes (Revisión 02)

| Corte / Subcorte | Prioridad | Depende de | Paralelizable con | Rama orientativa | Estado |
| --- | --- | --- | --- | --- | --- |
| **`QA-01.0`** | P0 | — | Ninguno | `qa/01-0-migracion-sonarcloud-ci` | **Cerrado** (PR #67) |
| **`QA-01.1`** | P0 | `QA-01.0` | Ninguno | `qa/01-1-diagnostico-e-inventario` | **Cerrado** (PR #68) |
| **`QA-01.1R`** | P0 | `QA-01.1` | `QA-01.2A` (0 archivos compartidos) | `qa/01-1r-recalibracion-sonarjs` | **Cerrado** (PR #69 → `4cc0415`) |
| **`QA-01.2A`** | P0 | `QA-01.1` | `QA-01.1R` (0 archivos compartidos) | `qa/01-2a-ci-supply-chain` | **Cerrado** (PR #70 → `4b896a5`; 3 vulns CI verificadas cerradas) |
| **Reconciliación inventario** | P0 | Fusión de `QA-01.1R` en `main` | Ninguno | `qa/01-1r-reconciliacion-main` | **Cerrado** (PR #71 → `2c5dfc4`) |
| **`QA-01.5A`** (caracterización) | P0 transversal | Reconciliación inventario | Previo/junto a cada lote correctivo | Integrado en cada lote o previo | **Cerrado** (integrado en PR #72–#86) |
| **`QA-01.2B`** (`S2245`) | P0 | Reconciliación + `QA-01.5A` | Disjunto de `01.2C`/`01.2D` | `qa/01-2b-crypto-id-digitalizar` | **Cerrado** (PR #72 → `c5fa270`; `0` vulns, `Security A`) |
| **`QA-01.2C`** (`index.html`) | P0 | `QA-01.2B` + `QA-01.5A` | Disjunto de `01.2D` | `qa/01-2c-css-a11y-index` | **Cerrado** (PR #73 → `8bb1e6e`; `-9` bugs) |
| **`QA-01.2D`** (recalibrados) | P0 | `QA-01.2C` + `QA-01.5A` | Integración secuencial | `qa/01-2d-bugs-recalibrados` | **Cerrado** (PR #74 → `27e45e8`; **`0` bugs, `A/A/A` global**) |
| **`QA-01.3A`** (retención/v3) | P1 | `QA-01.2` + `QA-01.5A` | Disjunto de `01.3B` | `qa/01-3a-complejidad-retencion-v3` | **Cerrado** (PR #77 → `2295f2e`; `-5` `QA-01.3A` + `-6` `QA-01.4`, `74,8 %` cob.) |
| **`QA-01.3B`** (motor incremental) | P1 | `QA-01.3A` + `QA-01.5A` | Disjunto de `01.3C` | `qa/01-3b-complejidad-motor-incremental` | **Cerrado** (PR #78 → `9845d09`; `-11` `QA-01.3B` + `-25` `QA-01.4`, **`80,0 %` cob.**) |
| **`QA-01.3C`** (auth/UI) | P1 | `QA-01.3B` + `QA-01.5A` | Disjunto de `01.3D` | `qa/01-3c-complejidad-auth-ui` | **Cerrado** (PR #79 → `63ec58a`; `-8` `QA-01.3C` + `-2` `QA-01.4A`, **`80,9 %` cob.**) |
| **`QA-01.3D`** (Edge Function) | P1 | `QA-01.3C` + `QA-01.5A` | Disjunto de `01.4` | `qa/01-3d-complejidad-edge-function` | **Cerrado** (PR #80 → `c54b5a3`; **`QA-01.3` 100 % cerrado**, **`81,3 %` cob.**) |
| **`QA-01.4A`** (estilo JS/TS) | P1 | `QA-01.3` + `QA-01.5A` | Disjunto de `01.4B` | `qa/01-4a-estilo-js-ts` | **Cerrado** (PR #81 → `3d0bda8`; `-104` smells, **`83,4 %` cob.**) |
| **`QA-01.4B`** (asincronía `S9382`) | P1 | `QA-01.4A` + `QA-01.5A` | Disjunto de `01.4C` | `qa/01-4b-asincronia-s9382` | **Cerrado** (PR #82 → `64c3dc6`; `-11` smells + `28` `Justificada`, **`83,6 %` cob.**) |
| **`QA-01.4C`** (HTML/CSS/Python) | P2 | `QA-01.4B` + `QA-01.5A` | Disjunto de `01.4D` | `qa/01-4c-html-css-python` | **Cerrado** (PR #83 → `488435b`; `-18` smells, **`0` HTML/CSS/Py**) |
| **`QA-01.4D`** (SQL PostgreSQL) | P2 | `QA-01.4C` + `QA-01.5A` | Disjunto de `01.4E` | `qa/01-4d-sql-postgresql` | **Cerrado** (PR #84 → `3d78202`; `-13` smells + `2` FP + `10` MD5 `E.5.6`, **`0` `Pendiente`**) |
| **`QA-01.4E`** (código obsoleto) | P2 | `QA-01.4D` | Disjunto de `01.5B` | `qa/01-4e-codigo-obsoleto` | **Cerrado** (PR #85 → `e881764`; `4` símbolos muertos eliminados, **`QA-01.4` 100 % cerrado**) |
| **`QA-01.5B`** | P1 | `QA-01.3` y `QA-01.4` | Ninguno | `qa/01-5b-cobertura-final` | **Cerrado** (PR #86 → `c690929`; `31` módulos LCOV `97,86 %`, **`90,9 %` cob. global SonarCloud**) |
| **`QA-01.6`** | P0 cierre | `QA-01.5B` | Ninguno | `qa/01-6-certificacion-cierre` | **Certificado — PR de cierre documental (`ACTA_CIERRE_QA_01.md`)** |

---

## 2. Resumen de asignación final verificada en `main` (`c690929`)

| Corte | Prioridad | Incidencias abiertas (`40`) | Cerradas verificadas (`225`) | Esfuerzo abierto (`188 min`) | Notas Revisión 02 |
| --- | --- | ---: | ---: | ---: | --- |
| **`QA-01.2`** (`01.2A`–`01.2D`) | P0 — Crítico | **`0`** (`0` vulns + `0` bugs) | **`16`** (`01.2A` #70, `01.2B` #72, `01.2C` #73, `01.2D` #74) | **`0 min`** | **CERRADO 100 % en `main` (`27e45e8`): `0` vulns, `0` bugs, `0` hotspots, `A/A/A` global** |
| **`QA-01.3`** (`01.3A`–`01.3D`) | P1 — Alto | **`0`** | **`25`** (`01.3A` #77, `01.3B` #78, `01.3C` #79, `01.3D` #80) | **`0 min`** | **CERRADO 100 % en `main` (`c54b5a3`): `0` `S3776`, `0` `S3358`, `0` `S1788` (`-319 min`)** |
| **`QA-01.4`** (`01.4A`–`01.4E`) | P1/P2 | **40** (`0` `Pendiente`: `28` `Justificada` `S9382` + `10` `Restringida` MD5 `E.5.6` + `2` `Falso positivo` DDL) | **`184`** (`38` inc. + `104` `01.4A` + `11` `01.4B` + `18` `01.4C` + `13` `01.4D`) | `188 min` | **CERRADO 100 % en `main` (`e881764`): `0` `Pendiente` en todo el inventario + `4` símbolos muertos eliminados** |
| **`QA-01.5A` / `QA-01.5B`** | P0 / P1 | _Transversal + cobertura final_ | — | — | **CERRADO 100 % en `main` (`c690929`, PR #86): cobertura global `90,9 %` (`94,0 %` líneas, `84,7 %` ramas, `93,9 %` New Code)** |
| **`QA-01.6`** | P0 — Cierre | _Certificación integral_ | — | — | **CERTIFICADO en [ACTA_CIERRE_QA_01.md](./ACTA_CIERRE_QA_01.md): suites locales + Cloud `E.3`–`E.5.6` + auditoría remota solo lectura** |

---

## 3. Matriz operativa de lotes (backlog ejecutable Revisión 02)

| Subcorte | Lote orig. | Prioridad | Archivos / foco | Incidencias base | Restricciones e invariantes | Regresión obligatoria |
| --- | --- | --- | --- | --- | --- | --- |
| **`QA-01.1R`** | Nuevo | P0 | `sonar-project.properties`, `docs/qa/*` | `11` módulos sin UDG + estrategia SQL | Sin cambios funcionales ni de umbrales; preservar CSV histórico | `sonarcloud.yml` (`57/57` archivos, `0` sin UDG) |
| **`QA-01.2A`** | `L1` | P0 | `.github/workflows/*.yml`, `requirements-dev.lock`, `requirements-ci-yaml.lock` | `S8541`, `S8543`, `S8544` (3 vulns) + tags mutables | Sin `pull_request_target`; preservar Playwright Chromium+Firefox y `E.3`–`E.5.6`; 0 despliegues Cloudflare | `browser-smoke.yml`, `pages-build.yml`, `sonarcloud.yml`, `incremental-*.yml` |
| **`QA-01.2B`** | `L2` | P0 | `app/digitalizar.html:277` | `javascript:S2245` (1 vuln) | Eliminar fallback `Math.random()`; probar comportamiento sin API crypto; compatibilidad v3/v4 | `test_digitalizacion.py`, `test_capture_existing.py` + test unitario fallback |
| **`QA-01.2C`** | `L3` | P0 | `app/index.html:9`, `app/index.html:44` | `css:S4649` (8), `Web:InputWithoutLabelCheck` (1) → 9 bugs | Corregir solo declaraciones afectadas; validar accesibilidad real de `#backup-file` | `test_browser.py`, `test_archive_v3.py`, `test_firefox_editor_viewer.py`, `test_preservation_trash.py` |
| **`QA-01.2D`** | Nuevo | P0 | `app/archive-v3.js:81`, `app/visor-3d-data.js:74,103` | `S7727` (`AaI93BKHFKYJujZFu1Vr`), `S9383` × 2 (`AaI93BJ_FKYJujZFu1Vh`, `AaI93BJ_FKYJujZFu1Vl`) → 3 bugs | Preservar compatibilidad v1–v4 y fallback 2D del visor Three.js | `test_archive_v3.py`, `test_backup_v4.py`, `test_three_viewer.py`, `npm run test:coverage` |
| **`QA-01.3A`** | `L4` (parte) | P1 | `app/sync-incremental-retention.mjs`, `app/sync-v3-contract.mjs` | `S3776` (3), `S3358` (2) | Preservar `dry-run` y `deletionAuthorized:false` | `npm run test:coverage` + `test_sync_incremental_retention` / `test_sync_v3_contract` |
| **`QA-01.3B`** | `L4` (parte) | P1 | `app/sync-incremental.mjs`, `sync-incremental-local.mjs`, `sync-incremental-remote.mjs`, `sync-incremental-transport.mjs`, `sync-incremental-lab.mjs` | `S3776` (10), `S3358` (1) | Preservar idempotencia, CAS, fencing, orden y cola durable | `npm run test:coverage` + `test_sync_incremental_local.py` + `incremental-cert-*` |
| **`QA-01.3C`** | `L5` (parte) | P1 | `app/auth-entry.js`, `app/digitalizar.html` (+ recalibrados) | `S3358` (1), `S1788` (1) | No alterar OAuth PKCE ni preservación de originales | `build:pages` + `test:pages` + `test_digitalizacion.py` |
| **`QA-01.3D`** | `L5` (parte) | P1 | `supabase/functions/archivito-sync-incremental/index.ts`, `server/sync-*.mjs` | `typescript:S3776` (1) | Entorno local exclusivamente; mantener CORS, ACL, fencing y fail-closed | `incremental-closed-runtime.yml`, `incremental-supabase-local.yml`, `incremental-supabase-lifecycle.yml` |
| **`QA-01.4A`** | `L6` | P1 | Módulos JS/TS (`app/`, `server/`, `scripts/`, `supabase/`) | `109` smells base (`S2681`, `S7723`, `S6582`, etc.) + _delta_ | Sin reemplazos regex masivos ciegos; conservar mensajes de error y contratos | `npm run test:coverage` + `build:pages` + `test:pages` |
| **`QA-01.4B`** | `L7` | P1 | Módulos async JS/TS | `32` smells base (`S9382`) + _delta_ | **Nunca usar `Promise.all` automáticamente**; justificar individualmente si la secuencialidad es obligatoria | `npm run test:coverage` + `incremental-cert-fixture.yml` + `incremental-closed-runtime.yml` |
| **`QA-01.4C`** | `L8` | P2 | `app/*.html`, `tests/sql/*.py`, `tests/test_three_viewer.py` | `18` smells (`Web:S6819`, `css:S7924/S9449`, `python:S9073/S5899`) | Preservar selectores E2E, apariencia visual y aserciones negativas | `browser-smoke.yml` (Chromium + Firefox) + `incremental-cert-sql.yml` |
| **`QA-01.4D`** | `L9` | P2 | `docs/sql/cloud_03_5c3b*.sql` | `25` `plsql:S1192` (`10` **Restringida** MD5 `E.5.6`) + `51` parse warnings | **PROHIBIDO modificar `cloud_03_5c3b2a_closed_rpc.sql`** (`2ba9746fdc9d7ae955832f7c07bf1ead`) | `incremental-cert-sql.yml` + `incremental-supabase-*.yml` + estrategia SQL (`QA-01.1R-E`) |
| **`QA-01.4E`** | Nuevo | P2 | Dependencias, imports y código obsoleto confirmado | _Solo con evidencia real_ | Preservar herramientas D.4F y `sync-v3-contract.mjs`; `dist/` intacto | `build:pages` + `test:pages` + `npm run test:coverage` |
| **`QA-01.5B`** | `L10` | P1 | `scripts/coverage/lcov-validator.mjs`, `crypto-v4.js`, `backup-v4.js`, auth, IndexedDB, navegador/Edge | Cobertura real `>= 80 %` global/New Code (90 % aspiracional en sensibles) | Sin alteraciones artificiales del reporte LCOV | `npm run test:coverage` + `sonarcloud.yml` + `browser-smoke.yml` |
| **`QA-01.6`** | Cierre | P0 | Certificación integral, auditoría remota solo lectura, `ACTA_CIERRE_QA_01.md` | — | Gate remoto `hard-closed`; 0 despliegues no autorizados | Todas las suites funcionales y Cloud locales `E.3`–`E.5.6` |

---

## 4. Estados válidos y reglas de actualización

Se adoptan los 8 estados de Revisión 02 (`Pendiente`, `En análisis`, `En corrección`, `Corregida`, `Justificada`, `Falso positivo`, `Diferida`, `Restringida`). Cada actualización debe registrar `issue_key`, decisión, PR, commit, evidencia de regresión y estado verificado en SonarCloud.
