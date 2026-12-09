# Informe técnico — `QA-01.3D` (complejidad cognitiva en Edge Function incremental)

- **Lote / Prioridad:** `QA-01.3D` (`L5` parte 2 — cierre de `QA-01.3`) — P1 Complejidad y mantenibilidad
- **Rama:** `qa/01-3d-complejidad-edge-function` (base `main` `63ec58a`)
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02)
- **Incidencia objetivo (`1` smell, `7 min` — última pendiente de `QA-01.3`):**
  - `AaIdw_HT5iZkjHIzptMc` (`typescript:S3776`, CRITICAL, `7 min`): handler `Deno.serve` en `supabase/functions/archivito-sync-incremental/index.ts:13` (`17 → <= 15`).

---

## 1. Contratos e invariantes preservados

- **Entorno local exclusivamente:** sin despliegues en Supabase Hosted ni Cloudflare, gate remoto `hard-closed` y `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` (MD5 `E.5.6`) intacto.
- **Compatibilidad de empaquetado local:** se preserva literalmente la línea de importación `../../../server/sync-incremental-fenced-service.mjs` validada por `tests/remote/test_supabase_local_closed_stack.py`.
- **Seguridad fail-closed:** autenticación (`verifyUser`) previa a la lectura acotada del cuerpo (`4.194.304` bytes para `block`, `600.000` bytes para JSON), validación estricta de `Origin`, método, `Content-Type` (`415`), cabeceras CORS/`Cache-Control: no-store`/`Vary: Origin` y respuestas `401`/`403`/`405`/`204`/`200` inalteradas.

## 2. Descomposición aplicada

- **`server/sync-incremental-fenced-service.mjs`:** incorpora los auxiliares puros Web-standard (`readBoundedBody`, `readEdgePayload` y `buildEdgeResponse`, con `TypeError` en `download` y cancelación segura en `finally`), ya incluidos en la tupla `MODULES` del empaquetado local de Supabase y cubiertos con pruebas unitarias reales en Node (`tests/test_sync_incremental_remote.mjs`).
- **`supabase/functions/archivito-sync-incremental/index.ts`:** delega la lectura acotada de payload y la construcción de respuesta a `readEdgePayload` y `buildEdgeResponse`, reduciendo la complejidad cognitiva del handler `Deno.serve` muy por debajo de `15` (`17 → <= 10`) y eliminando además deuda incidental (`S2681`, `S7723`, `S9382` en la lectura previa de cuerpo) sin alterar la línea de importación ni los contratos HTTP/CORS/ACL/fencing.

## 3. Regresión obligatoria

- Validación de sintaxis TypeScript local (`esbuild` parser TS) + `npm run test:coverage` + `npm run build:pages && npm run test:pages`.
- En CI: `incremental-closed-runtime.yml` (`deno check` + integración real Deno HTTP + PostgreSQL RPC cerrado), `incremental-supabase-local.yml` (stack Docker local), `incremental-supabase-lifecycle.yml` (`E.4`), `incremental-supabase-promotion.yml` (`E.5`), `browser-smoke.yml`, `pages-build.yml` y `sonarcloud.yml`.

## 4. Trazabilidad y cierre verificado en `main` (`QA-01.3` cerrado 100 %)

- **PR / integración:** PR #80 fusionado en `main` (`c54b5a342fffe8789f5c7a4bfe0055a77572c5ab`).
- **CI `main`:** `Cloudflare Pages` (`18s`), `SonarCloud` (`1m33s`) y `Navegador local` — **3/3 PASS** (en PR #80 también **8/8 PASS** incluyendo `deno check`, runtime Deno+PostgreSQL y Supabase local E3/E4/E5).
- **SonarCloud `main` (análisis `055f1a23-b53b-44e6-8f6f-1e34b3ab3a4f`, `2026-12-09T17:29:38+0000`):**
  - La incidencia objetivo `AaIdw_HT5iZkjHIzptMc` (`typescript:S3776`) quedó **verificada cerrada** (`Corregida` en `INVENTARIO_SONARCLOUD.csv`), completando el **100 % de `QA-01.3` (`25/25`)**.
  - Adicionalmente se cerraron `5` incidencias incidentales en `index.ts` (`AaIdw_HT5iZkjHIzptMY`, `MZ`, `Ma`, `Mb`, `Mk`) con **`0` incidencias nuevas ni re-rastreadas**.
  - **Delta global en `main`:** `code_smells`: `192 → 186` (`-6`), `sqale_index`: `931 → 899 min` (`-32 min`), **cobertura global: `80,9 % → 81,3 %`** (`80,1 %` líneas / `84,1 %` ramas; New Code `93,2 %`), duplicación `1,8 %`, manteniendo **`0` vulnerabilidades / `0` bugs / `0` hotspots / `A/A/A`**.

