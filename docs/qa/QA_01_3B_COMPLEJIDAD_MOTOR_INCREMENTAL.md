# Informe técnico — `QA-01.3B` (complejidad cognitiva en `app/sync-incremental*.mjs`)

- **Lote / Prioridad:** `QA-01.3B` (`L4` parte 2) — P1 Complejidad y mantenibilidad
- **Rama:** `qa/01-3b-complejidad-motor-incremental` (base `main` `2295f2e`)
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02)
- **Incidencias objetivo (`11` smells, `148 min`):**
  - `AaIdw_B25iZkjHIzptJ6` (`javascript:S3776`, CRITICAL, `7 min`): `authenticatedManifest` en `app/sync-incremental.mjs:43` (`17 → <= 15`).
  - `AaIdw_B25iZkjHIzptJ7` (`javascript:S3776`, CRITICAL, `22 min`): `prepareIncremental` en `app/sync-incremental.mjs:63` (`32 → <= 15`).
  - `AaIdw_B25iZkjHIzptKD` (`javascript:S3776`, CRITICAL, `10 min`): `validateIncrementalDelta` en `app/sync-incremental.mjs:114` (`20 → <= 15`).
  - `AaIdw_B25iZkjHIzptKF` (`javascript:S3776`, CRITICAL, `15 min`): `decodeIncremental` en `app/sync-incremental.mjs:140` (`25 → <= 15`).
  - `AaIdw_FT5iZkjHIzptLf` (`javascript:S3358`, MAJOR, `5 min`): ternario anidado en `canonical` (`app/sync-incremental-local.mjs:13`).
  - `AaIdw_FT5iZkjHIzptLv` (`javascript:S3776`, CRITICAL, `6 min`): `drainIncrementalLab` en `app/sync-incremental-local.mjs:105` (`16 → <= 15`).
  - `AaIdw_DG5iZkjHIzptKr` (`javascript:S3776`, CRITICAL, `16 min`): callback de `request` en `app/sync-incremental-remote.mjs:35` (`26 → <= 15`).
  - `AaIdw_DG5iZkjHIzptK3` (`javascript:S3776`, CRITICAL, `21 min`): `publish` en `app/sync-incremental-remote.mjs:63` (`31 → <= 15`).
  - `AaIdw_EJ5iZkjHIzptLO` (`javascript:S3776`, CRITICAL, `14 min`): `publish` en `app/sync-incremental-transport.mjs:47` (`24 → <= 15`).
  - `AaIdw_EJ5iZkjHIzptLR` (`javascript:S3776`, CRITICAL, `11 min`): `audit` en `app/sync-incremental-transport.mjs:107` (`21 → <= 15`).
  - `AaIdw_Dl5iZkjHIzptLH` (`javascript:S3776`, CRITICAL, `21 min`): `runIncrementalLab` en `app/sync-incremental-lab.mjs:22` (`31 → <= 15`).

---

## 1. Contratos e invariantes preservados

- **Sin módulos externos nuevos:** todos los auxiliares se mantienen internos a cada `.mjs` para preservar la tupla fija `MODULES` del empaquetado local de Supabase (`tests/remote/test_supabase_local_closed_stack.py`) y el aislamiento de `dist/` (`tests/test_pages_build.mjs`).
- **Idempotencia, CAS y fencing:** se preservan la frontera síncrona de commit sin `await` posterior a `validateIncrementalDelta` en `sync-incremental-transport.mjs`, la serialización de renovaciones de lease en `sync-incremental-local.mjs`, el envío exacto de cabeceras `x-archivito-generation` / `x-archivito-fence` en `sync-incremental-remote.mjs` y el orden secuencial de operaciones `await` (sin paralelizaciones ciegas).
- **Seguridad y fail-closed:** sin cambios en AAD, AES-GCM-256, validación SHA-256 de ciphertext/plaintext, límites de tamaño (`35 MB`/`128 MB`/`600 KB`) ni contratos SQL `E.5.6`.

## 2. Descomposición aplicada por módulo

- **`app/sync-incremental.mjs`:** `validateManifestSide`, `validateManifestPage`, `loadPriorManifest`, `validatePreparePage`, `collectPagePendingSides`, `collectPreparedPages`, `sealOrReuseAsset`, `collectPreviousRefs`, `indexFreshAssets`, `verifyDeltaRef`, `decryptIncrementalSide`, `decodeIncrementalPage`, `validateDecodedPageImages` y `assertValidThumb`.
- **`app/sync-incremental-local.mjs`:** `canonical` sin ternario anidado (`toSorted`), `isValidConflictResult`, `assertValidDrainResult`, `renewLeaseOnce` y `createLeaseController`.
- **`app/sync-incremental-remote.mjs`:** `buildRequestHeaders`, `readExactBinaryBody`, `readBoundedJsonBody`, `executeIncrementalHttp`, `validateStagingStart`, `readVerifiedChunk`, `startPublish` y `uploadOneAsset`.
- **`app/sync-incremental-transport.mjs`:** `checkReplayOrKey`, `verifyCommitRefs`, `commitArchiveRevision`, `collectAuditReferences` y `countAuditAnomalies`.
- **`app/sync-incremental-lab.mjs`:** `runMeasured`, `createLabDecoder`, `runLabRead`, `buildWriteDraft`, `prepareWriteJob` y `prepareLabOperation`.

## 3. Pruebas de caracterización (`QA-01.5A`) y regresión

- Nueva suite unitaria Node [test_sync_incremental_local_lab.mjs](../../tests/test_sync_incremental_local_lab.mjs) que ejercita los módulos productivos reales `app/sync-incremental-local.mjs` y `app/sync-incremental-lab.mjs` con shim en memoria de IndexedDB/Canvas exclusivamente dentro de la prueba.
- Ampliadas [test_sync_incremental.mjs](../../tests/test_sync_incremental.mjs), [test_sync_incremental_remote.mjs](../../tests/test_sync_incremental_remote.mjs) y [test_sync_incremental_transport.mjs](../../tests/test_sync_incremental_transport.mjs) con casos negativos de caracterización.
- Suites obligatorias: `npm run test:coverage`, `npm run build:pages`, `npm run test:pages`, `browser-smoke.yml` (incluyendo `tests/test_sync_incremental_local.py` en Chromium real), `incremental-closed-runtime.yml`, `incremental-supabase-local.yml`, `incremental-supabase-lifecycle.yml` e `incremental-supabase-promotion.yml`.

## 4. Trazabilidad y cierre verificado en `main`

- **PR / integración:** PR #78 fusionado en `main` (`9845d09ef893acf8eda4341841a847e6389bb36e`).
- **CI `main`:** `Cloudflare Pages` (`17s`), `SonarCloud` (`1m18s`) y `Navegador local` (`1m54s`) — **3/3 PASS** (en PR #78 también **8/8 PASS** incluyendo Deno, Supabase local, E4 lifecycle y E5 promotion rollback).
- **SonarCloud `main` (análisis `61ff2c75-6fc8-4b5b-939f-4adcc7c59a47`, `2026-12-04T15:28:30+0000`):**
  - Las **`11` incidencias objetivo de `QA-01.3B`** (`10` `S3776` + `1` `S3358`, `148 min`) quedaron **verificadas cerradas** (`Corregida` en `INVENTARIO_SONARCLOUD.csv`).
  - Adicionalmente se resolvieron `21` incidencias incidentales de estilo (`QA-01.4A`: `S2681`, `S7723`, `S6582`) y se consolidaron `4` `S9382` (`QA-01.4B`) al agrupar operaciones en `sealOrReuseAsset` y `decryptIncrementalSide`, manteniendo las `8` `S9382` restantes re-rastreadas como `Pendiente` para `QA-01.4B`.
  - **Delta global en `main`:** `code_smells`: `238 → 202` (`-36`), `sqale_index`: `1.287 → 1.014 min` (`-273 min`), **cobertura global: `74,8 % → 80,0 %`** (`78,7 %` líneas `3.576/4.541` / `82,7 %` ramas; New Code `92,6 %` — alcanzando el umbral `>= 80 %` del Plan Rector), duplicación: `2,0 % → 1,9 %`, manteniendo **`0` vulnerabilidades / `0` bugs / `0` hotspots / `A/A/A`**.

