# Informe técnico — `QA-01.4E` (auditoría de dependencias, imports y código obsoleto con evidencia)

- **Lote / Prioridad:** `QA-01.4E` — P2 Cierre de saneamiento estructural (`QA-01.4`)
- **Rama:** `qa/01-4e-codigo-obsoleto` (base `main` `3d78202b0d016a23170b3490105dfffdb4786c60`, tras cierre 100 % verificado de `QA-01.4A`–`01.4D` y **`0` incidencias `Pendiente`** en el inventario)
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02) y [MANIFIESTO_RETIRO_LABORATORIOS.md](../MANIFIESTO_RETIRO_LABORATORIOS.md)
- **Alcance auditado:** los **`198` archivos rastreados** en el repositorio (`app/`, `server/`, `scripts/`, `supabase/`, `docs/sql/`, `tests/`, `.github/workflows/`, `package.json` y lockfiles Python).

> **Principio rector cumplido:** solo se retiran elementos con **evidencia estática comprobada de cero referencias**, preservando todas las herramientas `D.4F`, `app/sync-v3-contract.mjs`, los contratos `E.3`–`E.5.6`, los snapshots SQL documentales y el build `dist/` intacto (`19` archivos).

---

## 1. Resultados de la auditoría integral (`198` archivos)

| Dimensión auditada | Verificación ejecutada | Hallazgos confirmados | Decisión |
| --- | --- | --- | --- |
| **Dependencias npm (`package.json` / `npm ls`)** | Uso real de `three@0.187.0`, `@supabase/supabase-js@2.119.2`, `esbuild@0.28.2` | **`0` dependencias sin uso** (las 3 son requeridas por `visor-three.js`, `auth-entry.js`/`index.ts` y `scripts/build-pages.mjs`). | Conservar íntegras. |
| **Lockfiles Python (`requirements-*`)** | Referencias en workflows, documentación y pruebas | `requirements-dev.txt` (fuente legible + doc `app/README.md`), `requirements-dev.lock` (`browser-smoke.yml`), `requirements-ci-yaml.lock` (`incremental-supabase-*.yml`): **`0` obsoletos**. | Conservar íntegros. |
| **Scripts npm (`package.json`)** | Existencia de cada archivo invocado en los `19` scripts | **`19/19` scripts válidos**, `0` rutas rotas. | Conservar íntegros. |
| **Imports ESM (`app/`, `server/`, `scripts/`, `supabase/`)** | Análisis de imports nombrados, default y namespace en todos los `.js`/`.mjs`/`.ts` | **`0` imports sin uso**. | Sin cambios requeridos. |
| **Enlaces HTML y workflows CI** | Validación de `src`/`href` en `app/*.html` y rutas locales en los `11` workflows `.github/workflows/*.yml` | **`0` enlaces ni rutas locales rotas**. | Sin cambios requeridos. |
| **Pruebas automatizadas (`tests/`)** | Descubrimiento por `run-js-coverage.mjs` (`28` módulos LCOV), `test_pages_build.mjs`, `unittest discover` (`11` suites Playwright) y workflows SQL/Supabase | Todas las pruebas productivas y certificaciones CI están conectadas y en verde. | Conservar íntegras. |
| **Símbolos locales muertos (funciones / constantes top-level)** | Búsqueda exhaustiva de declaraciones con `<= 1` ocurrencia en `app/`, `server/`, `scripts/`, `supabase/` y `<script>` inline de `app/*.html` | **`4` símbolos muertos confirmados en `3` archivos** (`pagesOf`, `safeFilename`, `sides`, `key`). | **Eliminados quirúrgicamente en este lote.** |

---

## 2. Código muerto eliminado con evidencia (`4` símbolos en `3` archivos)

| Archivo | Línea previa (`3d78202`) | Símbolo eliminado | Evidencia de desuso | Impacto |
| --- | ---: | --- | --- | --- |
| [app/index.html](../../app/index.html) | `L134` | `function pagesOf(x)` | `0` invocaciones en `app/` y `tests/` (reemplazado por `ArchivitoPreservation` y `normalized(x).pages`). | `-1` línea muerta en `<script>` inline; `0` cambio funcional. |
| [app/index.html](../../app/index.html) | `L135` | `function safeFilename(s)` | `0` invocaciones en `app/` y `tests/` (remanente histórico sin consumidores). | `-1` línea muerta en `<script>` inline; `0` cambio funcional. |
| [app/sync-incremental-lab.mjs](../../app/sync-incremental-lab.mjs) | `L6` | `const sides = [...]` | `0` referencias en el módulo ni fuera de él (`const` privado). | `-1` línea muerta; mantiene `100 %` LCOV. |
| [app/sync-incremental-transport.mjs](../../app/sync-incremental-transport.mjs) | `L9` | `const key = (a, b) => a + "/" + b` | `0` referencias en el módulo (`const` privado); además era la única función no ejecutada en LCOV del archivo. | Eleva cobertura de funciones de `app/sync-incremental-transport.mjs` de `35/36` (`97,22 %`) a **`35/35` (`100,00 %`)**. |

---

## 3. Módulos y artefactos conservados deliberadamente (no son código muerto)

Conforme a [MANIFIESTO_RETIRO_LABORATORIOS.md](../MANIFIESTO_RETIRO_LABORATORIOS.md) §2 y [MATRIZ_DEUDA_TECNICA.md](./MATRIZ_DEUDA_TECNICA.md) §3:

1. **Contrato compartido `app/sync-v3-contract.mjs` (+ `tests/test_sync_v3_contract.mjs`):** importado por `app/sync-incremental.mjs` y empaquetado por los harnesses `E.3`/`E.4`/`E.5`.
2. **Herramientas locales retenidas hasta `D.4F` (excluidas físicamente de `dist/`):** `app/sync-incremental-lab.mjs` (usado por `tests/test_sync_incremental_local.py` y `test_sync_incremental_local_lab.mjs`), `app/sync-incremental-lab-ui.mjs` y `app/sync-v3-metrics.mjs` (cubiertos al `100 %` en `tests/test_sync_incremental_lab_ui.mjs`).
3. **Modelos de referencia y contratos certificados de sincronización/retención:** `app/sync-incremental-transport.mjs`, `app/sync-incremental-retention.mjs`, `app/sync-retention-approval.mjs`.
4. **Exports de contrato / utilidades invocadas internamente:** `summarizeRecords` (`scripts/coverage/lcov-validator.mjs`), `buildCleanChildEnv` (`scripts/coverage/run-js-coverage.mjs`), `validateCatalog` (`server/sync-incremental-service.mjs`) y `ArchivitoCryptoV4.ITERATIONS` (`app/crypto-v4.js`) — todas usadas en ejecución o constantes públicas de contrato.
5. **Scripts SQL documentales y laboratorios manuales de rollback:** los `10` archivos en `docs/sql/` (incluyendo `archivito_bootstrap_readonly_snapshot.sql`, `archivito_key_fingerprint_snapshot.sql` y `cloud_03_5c3b1_candidate.sql`) y los `4` laboratorios manuales `tests/sql/cloud_03_*_lab.sql`.

---

## 4. Verificación y cierre de `QA-01.4`

- Suites ejecutadas: `npm run test:coverage`, `npm run build:pages`, `npm run test:pages`, `node --check` sobre JS/HTML inline, `browser-smoke.yml` (Chromium + Firefox) y `sonarcloud.yml`.
- Con la integración y verificación en `main` de este PR, el bloque **`QA-01.4` (`01.4A`–`01.4E`)** queda **cerrado al 100 %**, habilitando los dos cortes finales del Plan Rector: **`QA-01.5B`** (consolidación final de cobertura) y **`QA-01.6`** (certificación integral y `docs/qa/ACTA_CIERRE_QA_01.md`).

---

## 5. Cierre verificado en `main`

- **Integración:** PR #85 (`squash`) → `main` **`e881764e5648b0ba6f39876fd77788fc9f2e3e9b`** (`3/3` workflows `main` ✅: `SonarCloud` run `48460297354`, `Cloudflare Pages` run `48460297416`, `Navegador local` run `48460297232`; más `8/8` checks activos `SUCCESS` en PR #85 incluyendo las suites Supabase local `E.3`–`E.5.6`).
- **Análisis SonarCloud verificado (`main`):** **`47545d53-4696-4136-b0e3-1667e45eea43`** (`2026-12-10T02:55:24+0000`, `revision = e881764e5648b0ba6f39876fd77788fc9f2e3e9b`, Quality Gate **`OK`**, **`A/A/A`** global): `40` smells (`0` `Pendiente`), `0` vulnerabilidades, `0` bugs, `0` hotspots, `sqale_index = 188 min`, cobertura global **`83,6 %`**, duplicación **`1,8 %`**.
- **Estado del bloque `QA-01.4` (`01.4A`–`01.4E`):** **CERRADO 100 %** en `main` (`e881764`). Siguiente corte: **`QA-01.5B`**.
