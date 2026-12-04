# Informe técnico — `QA-01.3A` (complejidad cognitiva en `sync-incremental-retention.mjs` y `sync-v3-contract.mjs`)

- **Lote / Prioridad:** `QA-01.3A` (`L4` parte 1) — P1 Complejidad y mantenibilidad
- **Rama:** `qa/01-3a-complejidad-retencion-v3` (base `main` `64861d5`)
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02)
- **Incidencias objetivo (`5` smells, `88 min`):**
  - `AaIdw_DW5iZkjHIzptLC` (`javascript:S3776`, CRITICAL, `44 min`): `planRetention` en `app/sync-incremental-retention.mjs:18` (complejidad cognitiva `54 → <= 15`).
  - `AaIdw_DW5iZkjHIzptLA`, `AaIdw_DW5iZkjHIzptLB` (`javascript:S3358`, MAJOR, `5 min` × 2): ternarios anidados en `quotaStatus` (`app/sync-incremental-retention.mjs:13`).
  - `AaIdw_Cl5iZkjHIzptKR` (`javascript:S3776`, CRITICAL, `15 min`): `encodeV3Record` en `app/sync-v3-contract.mjs:59` (complejidad cognitiva `25 → <= 15`).
  - `AaIdw_Cl5iZkjHIzptKX` (`javascript:S3776`, CRITICAL, `19 min`): `decodeV3Record` en `app/sync-v3-contract.mjs:93` (complejidad cognitiva `29 → <= 15`).

---

## 1. Contratos e invariantes preservados

- **`app/sync-incremental-retention.mjs`:** se preservan íntegramente el modo puro `dry-run`, `deletionAuthorized: false`, la inmutabilidad de la entrada (`structuredClone`), las reglas de protección (`head`, `original`, `recent-count`, `recent-time`, `pinned`, intents activos/fenced) y los umbrales de cuota (`70 %`, `85 %`, `100 %`).
- **`app/sync-v3-contract.mjs`:** se preservan íntegramente el preflight completo antes del cifrado, el orden secuencial de operaciones `await` (sin paralelizaciones no probadas), la verificación SHA-256 antes de invocar `validateImage`/`makeThumb`, los límites de tamaño (`35 MB` por asset / `128 MB` total / `256 KB` manifest) y la no mutación del recuerdo original.

## 2. Descomposición aplicada

- **`app/sync-incremental-retention.mjs`:**
  - Extrae `quotaState(usedBytes, q)` reemplazando la cadena de ternarios anidados (`S3358`).
  - Descompone `planRetention` en 7 auxiliares puros cohesivos (`validatePlanInput`, `indexAssets`, `validateRefs`, `collectHistories`, `protectionReasons`, `classifyRevisions`, `collectIntents`, `classifyAssets`), llevando `planRetention` y todos sus auxiliares muy por debajo del umbral de complejidad cognitiva `15`.
- **`app/sync-v3-contract.mjs`:**
  - Extrae `validateEncodePage` y `collectPageSides` para `encodeV3Record` (preflight antes de cifrado).
  - Extrae `validateDecodeManifest`, `validateDecodedPage`, `validateAssetDescriptor`, `openAssetSide` y `assertValidThumb` para `decodeV3Record`, manteniendo el orden secuencial exacto.

## 3. Pruebas de caracterización (`QA-01.5A`) y regresión

- Ampliadas `tests/test_sync_incremental_retention.mjs` (inmutabilidad, historial no contiguo con revisión 1, `deletionAuthorized: false`, timestamps futuros, duplicados e intents inválidos) y `tests/test_sync_v3_contract.mjs` (herramientas/miniaturas inválidas, esquema/crop/MIME inválidos antes de cifrar).
- Suites verificadas: `npm run test:coverage` (todas las suites JS incluidas `test_sync_incremental*`, `test_sync_retention_approval`, `test_sync_v3_contract`), `npm run build:pages`, `npm run test:pages`.

## 4. Trazabilidad y cierre verificado en `main`

- **PR / integración:** PR #77 fusionado en `main` (`2295f2e4d71084672340c0421dd9fc941177c149`).
- **CI `main`:** `Cloudflare Pages` (`18s`), `SonarCloud` (`1m21s`) y `Navegador local` (`1m57s`) — **3/3 PASS** (en PR #77 también **8/8 PASS** incluyendo Deno, Supabase local, E4 lifecycle y E5 promotion rollback).
- **SonarCloud `main` (análisis `bd3c8506-d1a8-4d82-8730-74005adaa9cf`, `2026-12-04T14:58:26+0000`):**
  - Las **`5` incidencias objetivo de `QA-01.3A`** (`AaIdw_DW5iZkjHIzptLC`, `AaIdw_DW5iZkjHIzptLA`, `AaIdw_DW5iZkjHIzptLB`, `AaIdw_Cl5iZkjHIzptKR`, `AaIdw_Cl5iZkjHIzptKX`) quedaron **verificadas cerradas** (`Corregida` en `INVENTARIO_SONARCLOUD.csv`).
  - Adicionalmente se resolvieron de manera limpia `5` incidencias incidentales de estilo (`QA-01.4A`: `AaIdw_Cl5iZkjHIzptKS`, `KT`, `AaIdw_DW5iZkjHIzptK-`, `K9`, `K_`) y se consolidó `1` `S9382` (`AaIdw_Cl5iZkjHIzptKZ`) al extraer `openAssetSide`, manteniendo las `3` `S9382` restantes de `sync-v3-contract.mjs` re-rastreadas (`AaJBkPvRYfDl3xC0NmPT/PU/PV`, líneas `159/166/167`) como `Pendiente` para evaluación caso por caso en `QA-01.4B`.
  - **Delta global en `main`:** `code_smells`: `249 → 238` (`-11`), `sqale_index`: `1.405 → 1.287 min` (`-118 min`), cobertura global: `73,6 % → 74,8 %` (`72,3 %` líneas / `80,7 %` ramas; New Code `91,3 %`), duplicación: `2,1 % → 2,0 %`, manteniendo **`0` vulnerabilidades / `0` bugs / `0` hotspots / `A/A/A`**.
