# Matriz de deuda técnica y backlog priorizado (`QA-01.1F`)

- **Línea base anclada (`main`):** `90ec57b89ae2aaf17ecf49dac8fb1d0540300847`
- **Análisis SonarCloud:** `1599a6bc-97af-42db-8d55-8c7923ee9cd3` (`2026-11-30T13:59:32+0000`)
- **Fuente trazable (1 a 1):** [INVENTARIO_SONARCLOUD.csv](./INVENTARIO_SONARCLOUD.csv) (`216` incidencias abiertas)
- **Diagnóstico completo:** [QA_01_1_DIAGNOSTICO.md](./QA_01_1_DIAGNOSTICO.md)

---

## 1. Resumen de asignación por corte QA-01

| Corte | Prioridad | Incidencias asignadas | Esfuerzo estimado | Objetivo verificable |
| --- | --- | ---: | ---: | --- |
| **`QA-01.2`** — Seguridad y fiabilidad | **P0 — Crítico** | **13** (`4` vulns + `9` bugs) | `203 min` (`3h 23m`) | Llevar `security_rating` y `reliability_rating` en Overall Code de `C` (`3.0`) a **`A` (`1.0`)**, fijar dependencias CI y eliminar PRNG débil / bugs HTML-CSS |
| **`QA-01.3`** — Complejidad y mantenibilidad | **P1 — Alto** | **19** (`14` `S3776` + `4` `S3358` + `1` `S1788`) | `268 min` (`4h 28m`) | Reducir las 14 funciones sobre el umbral de complejidad cognitiva `15` (pico `54`) y simplificar ternarios/parámetros sin romper contratos `E.5.6` |
| **`QA-01.4`** — Duplicación y código innecesario | **P1 — Medio** | **184** (`174` accionables + `10` restringidas por MD5 `E.5.6`) | `892 min` (`14h 52m`) | Resolver code smells JS/TS/HTML/CSS/Python (`S2681`, `S7723`, `S9382`, `S6819`, etc.) y definir tratamiento gobernable del perfil SQL sin alterar el hash `E.5.6` |
| **`QA-01.5`** — Cobertura real de pruebas | **P1 — Alto** | _Transversal (cobertura)_ | — | Superar `80 %` sostenido en Overall y New Code cubriendo módulos hoy en `0 %` (`visor-three.js`, `sync-incremental-local.mjs`, `auth-return.js`, `auth-entry.js`, `build-pages.mjs`) y evaluando `detectBundles=false` |
| **`QA-01.6`** — Certificación integral y gobernanza | **P1 — Cierre** | _Certificación final_ | — | Quality Gate `PASS`, Overall `A/A/A`, suites Chromium + Firefox + SQL/Supabase local en verde y reactivación controlada del roadmap `0.5A`/`0.5B` |
| **Total trazado** | — | **216** | **1.363 min (`22h 43m`)** | **100 % de las incidencias del CSV asignadas** |

---

## 2. Matriz operativa por lote de trabajo (backlog ejecutable)

| Lote | Corte | Prioridad | Módulo / archivos clave | Reglas y conteo | Esfuerzo | Restricciones / invariantes | Pruebas de regresión obligatorias | Criterio de cierre |
| --- | --- | --- | --- | --- | ---: | --- | --- | --- |
| **`L1`** | `QA-01.2A` | P0 | `.github/workflows/browser-smoke.yml` (+ auditoría de SHAs en workflows) | `githubactions:S8541` (1), `S8543` (1), `S8544` (1) → **3 vulns** | `180 min` | No usar `pull_request_target`; no romper instalación Playwright Chromium+Firefox; no tocar despliegue Cloudflare | `browser-smoke.yml`, `pages-build.yml`, `sonarcloud.yml` | 0 vulnerabilidades `githubactions:*` en `main` |
| **`L2`** | `QA-01.2B` | P0 | `app/digitalizar.html:277` | `javascript:S2245` (1) → **1 vuln** | `10 min` | Mantener formato de IDs compatible con IndexedDB v3 y respaldo v4; no alterar bytes de originales | `tests/test_digitalizacion.py`, `tests/test_capture_existing.py`, `npm run test:pages` | `security_rating = A (1.0)` en Overall Code |
| **`L3`** | `QA-01.2C` | P0 | `app/index.html:9` y `app/index.html:44` | `css:S4649` (8), `Web:InputWithoutLabelCheck` (1) → **9 bugs** | `13 min` | Cuidar línea 9 de CSS para no introducir nuevas incidencias `css:*` al formatear; preservar selectores E2E y `#backup-import` | `tests/test_browser.py`, `tests/test_archive_v3.py`, `tests/test_firefox_editor_viewer.py`, `tests/test_preservation_trash.py` | `reliability_rating = A (1.0)` en Overall Code (0 bugs) |
| **`L4`** | `QA-01.3A` | P1 | `app/sync-incremental-retention.mjs` (L18: 54), `app/sync-incremental.mjs` (L43/63/114/140), `app/sync-incremental-remote.mjs` (L35/63), `app/sync-incremental-transport.mjs` (L47/107), `app/sync-v3-contract.mjs` (L59/93), `app/sync-incremental-local.mjs` (L105), `app/sync-incremental-lab.mjs` (L22) | `javascript:S3776` (13), `javascript:S3358` (3) → **16 smells** | `236 min` | Preservar 100 % contratos fail-closed, orden de bloques, CAS, fencing y retención sin bajar cobertura LCOV (`>= 92 %`) | `npm run test:coverage` + `test_sync_incremental_local.py` + `incremental-cert-*` | 0 alertas `javascript:S3776` en `app/sync-*.mjs` |
| **`L5`** | `QA-01.3B` | P1 | `supabase/functions/archivito-sync-incremental/index.ts` (L13), `app/auth-entry.js`, `app/digitalizar.html` | `typescript:S3776` (1), `javascript:S3358` (1), `javascript:S1788` (1) → **3 smells** | `32 min` | Mantener gate remoto `hard-closed` y no desplegar a Supabase Hosted; conservar bundle `dist/app/auth-entry.js` | `npm run build:pages && npm run test:pages` + `incremental-supabase-local.yml` + `test_digitalizacion.py` | 0 alertas `S3776` / `S3358` / `S1788` en todo el repo |
| **`L6`** | `QA-01.4A` | P1 | `app/sync-*.mjs`, `server/sync-*.mjs`, `app/session-key.mjs`, `app/shared-crypto.mjs`, `scripts/build-pages.mjs`, `supabase/functions/.../index.ts` | `javascript:S2681` (47), `typescript:S2681` (4), `javascript:S7723` (36), `typescript:S7723` (7), `javascript:S6582` (7), `S7758` (3), `S7781` (2), `S6353` (1), `S7721` (1), `S7776` (1) → **109 smells** | `535 min` | No alterar mensajes de error exactos validados por tests ni contratos criptográficos AAD/PBKDF2/AES-GCM | `npm run test:coverage` + `npm run build:pages && npm run test:pages` + suites `incremental-*` | Reducción a 0 de reglas de estilo JS/TS sin regresiones |
| **`L7`** | `QA-01.4B` | P1 | `app/sync-*.mjs`, `server/sync-*.mjs`, `supabase/functions/.../index.ts` | `javascript:S9382` (31), `typescript:S9382` (1) → **32 smells** | `160 min` | **No paralelizar ciegamente:** revisar caso por caso si `await` en bucle protege invariantes secuenciales (CAS, fencing, chunking) antes de usar `Promise.all` | `npm run test:coverage` + `incremental-cert-fixture.yml` + `incremental-closed-runtime.yml` | Cada instancia resuelta por refactor seguro o documentada individualmente si el orden secuencial es obligatorio |
| **`L8`** | `QA-01.4C` | P2 | `app/index.html`, `app/digitalizar.html`, `app/acceso.html`, `app/visor-3d.html`, `tests/sql/*.py`, `tests/test_three_viewer.py` | `Web:S6819` (7), `css:S7924` (2), `css:S9449` (2), `python:S9073` (6), `python:S5899` (1) → **18 smells** | `87 min` | Preservar accesibilidad, apariencia visual, selectores de Playwright y aserciones de certificación SQL/Python | `browser-smoke.yml` (Chromium + Firefox) + `incremental-cert-sql.yml` | 0 incidencias pendientes en HTML/CSS y pruebas Python |
| **`L9`** | `QA-01.4D` | P2 | `docs/sql/cloud_03_5c3b*.sql` (6 archivos; 10 de las 25 en `cloud_03_5c3b2a_closed_rpc.sql`) | `plsql:S1192` (25: `15` pendientes + `10` **restringidas por MD5 `E.5.6`**) + `51` advertencias de parseo PostgreSQL | `100 min` | **PROHIBIDO modificar `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` por cosmética** (`prosrc` MD5 `2ba9746fdc9d7ae955832f7c07bf1ead`). Prohibido `NOSONAR` o exclusiones ciegas. | `incremental-cert-sql.yml`, `incremental-closed-runtime.yml`, `incremental-supabase-local.yml`, `incremental-supabase-promotion.yml` | Decisión documentada de gobierno de dialecto PostgreSQL vs Oracle PL/SQL sin romper `E.5.6` |
| **`L10`** | `QA-01.5` | P1 | `app/auth-return.js`, `app/visor-three.js`, `app/sync-incremental-local.mjs`, `app/auth-entry.js`, `scripts/build-pages.mjs` + decisión sobre `sonar.javascript.detectBundles=false` (`backup-v4.js`, `crypto-v4.js`, `capture-existing.js`, `visor-3d-data.js`, `local-generation.js`) | Cobertura real (hoy `78,5 %` global, `704` líneas sin cubrir + ~896 líneas ocultas por `detectBundles`) | — | Sin falsos verdes; mantener validación fail-closed en `lcov-validator.mjs` | `npm run test:coverage` + `sonarcloud.yml` + `browser-smoke.yml` | Cobertura global `>= 80 %` real, decisión explícita sobre `detectBundles` ejecutada y verificada |

---

## 3. Reglas de trazabilidad y estado

1. Cada PR de `QA-01.2` en adelante debe actualizar la columna `estado` en [INVENTARIO_SONARCLOUD.csv](./INVENTARIO_SONARCLOUD.csv) (`Pendiente` → `En revisión` → `Corregida` o `Justificada`) enlazando el SHA de resolución y la corrida de `sonarcloud.yml`.
2. Las 10 incidencias marcadas `Restringida (MD5 E.5.6)` en `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` permanecen protegidas contra edición cosmética hasta una eventual decisión arquitectónica explícita con recertificación `E.5.6`.
3. Ningún lote puede bajar la cobertura global o de New Code, degradar la validación fail-closed de `scripts/coverage/lcov-validator.mjs` ni reactivar despliegues automáticos durante `QA-01`.
