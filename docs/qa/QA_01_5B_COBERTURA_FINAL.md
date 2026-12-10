# Informe técnico — `QA-01.5B` (auditoría de `lcov-validator.mjs` y consolidación final de cobertura)

- **Lote / Prioridad:** `QA-01.5B` (`L10`) — P1 Cobertura y verificación previa a certificación final
- **Rama:** `qa/01-5b-cobertura-final` (base `main` `e881764e5648b0ba6f39876fd77788fc9f2e3e9b`, tras cierre 100 % verificado de `QA-01.4`)
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02)
- **Objetivo del Plan Rector:** auditar [lcov-validator.mjs](../../scripts/coverage/lcov-validator.mjs), consolidar cobertura real `>= 80 %` global y en New Code (con meta aspiracional `>= 90 %` en módulos sensibles de preservación, criptografía, autenticación y persistencia), evaluar cobertura Chromium/Playwright y mantener cero alteraciones artificiales del reporte LCOV.

---

## 1. Auditoría y endurecimiento de la infraestructura LCOV (`scripts/coverage/`)

1. **`scripts/coverage/run-js-coverage.mjs` (`89,69 %` líneas / `100,00 %` funciones):**
   - Ejecuta cobertura V8 nativa (`node --test --experimental-test-coverage --test-reporter=lcov`) sin mocks ni transformaciones sintéticas.
   - Excluye exclusivamente `tests/**`, `node_modules/**`, `dist/**`, limpia `coverage/lcov.info` antes y ante cualquier fallo, y sanea `NODE_V8_COVERAGE` / `NODE_TEST_CONTEXT`.
2. **`scripts/coverage/lcov-validator.mjs` (`99,21 %` líneas / `98,78 %` ramas):**
   - Rechaza archivos vacíos, directivas malformadas, conteos negativos, `SF:` duplicados, rutas absolutas, escapes `..`, prefijos no productivos (`tests/`, `node_modules/`, `dist/`, `build/`, `coverage/`), archivos inexistentes/no regulares y `LF=0`.
   - **Endurecimiento aplicado en `QA-01.5B`:** `finalizeRecord` ahora rechaza explícitamente contadores inconsistentes (`LH > LF`, `BRH > BRF`, `FNH > FNF`), cubierto al `100 %` en [test_coverage_lcov.mjs](../../tests/test_coverage_lcov.mjs).
   - Durante el desarrollo de este lote, el propio validador detectó y bloqueó un `SF:` duplicado generado por múltiples `import()` con query string; la suite de `auth-entry.js` se diseñó con un único `import()` limpio preservando la integridad estricta del LCOV.

---

## 2. Ampliación de pruebas reales sobre módulos sensibles (`+810` líneas LCOV reales)

| Módulo sensible | Cobertura previa (`e881764`) | Cobertura LCOV verificada (`QA-01.5B`) | Suite añadida / ampliada | Escenarios reales validados |
| --- | ---: | ---: | --- | --- |
| `app/capture-existing.js` | `0,0 %` (`0/112`) | **`100,00 %`** líneas (`170/170`) · `90,09 %` ramas | [test_capture_existing.mjs](../../tests/test_capture_existing.mjs) | `parseQuery`, `cropMeta`, `load`, `save`, bloqueo optimista (`updatedAt`+`generation`), guardia papelera, protección de originales, alta única de reverso y espejos legacy. |
| `app/auth-entry.js` | `0,0 %` (`0/88`) | **`97,37 %`** líneas (`111/114`) · `84,91 %` ramas · `100 %` funcs | [test_auth_entry.mjs](../../tests/test_auth_entry.mjs) | Flujo OAuth PKCE (`?code=`), propietario sin clave (`key-generate`, `key-show`, `key-lock`), editor, desbloqueo válido/inválido (`key-unlock`), `denied`, error de red, `login`/`logout`, `onAuthStateChange` y limpieza en `pagehide`. |
| `app/backup-v4.js` | `0,0 %` (`0/265`) | **`93,10 %`** líneas (`432/464`) · `75,20 %` ramas | [test_backup_v4_unit.mjs](../../tests/test_backup_v4_unit.mjs) | Exportación real PBKDF2 600k + AES-256-GCM, vista previa y políticas `abort`/`skip`/`duplicate`/`replace`, bloqueo preventivo por cuota, contraseñas inválidas, `diag-persist` (concedida/denegada/no soportada) y `refreshDiagnostics`. |
| `app/image-mobile.js` | `74,38 %` (`299/402`) | **`96,27 %`** líneas (`387/402`) · `100 %` funcs | [test_image_mobile.mjs](../../tests/test_image_mobile.mjs) | `inspectImageBlob` (normalización MIME sin mutar bytes), `browserAutoOrientsBitmap` (auto, manual y fallback error), `drawOrientedCanvas` (matriz manual EXIF 6 + auto), `orientedSize` y `createThumbnail`. |

---

## 3. Resumen consolidado de cobertura LCOV (`31` archivos productivos)

- **Suite unitaria Node (`npm run test:coverage`):** **`121/121` pruebas PASS**, **`31` archivos instrumentados**:
  - **Líneas LCOV:** **`4.939 / 5.047` (`97,86 %`)** (frente a `4.129 / 4.290` / `96,25 %` en `28` archivos).
  - **Ramas LCOV:** **`2.188 / 2.583` (`84,71 %`)** (frente a `1.877 / 2.221` / `84,51 %`).
  - **Funciones LCOV:** **`649 / 683` (`95,02 %`)**.
- **Módulos sensibles (criptografía, preservación, auth, persistencia, motor incremental y servidor):** **todos superan `>= 93 %` de líneas LCOV** (`crypto-v4.js` `100 %`, `shared-crypto.mjs` `100 %`, `archive-v3.js` `100 %`, `capture-existing.js` `100 %`, `local-generation.js` `100 %`, `auth-access.mjs` `100 %`, `auth-return.js` `100 %`, `sync-incremental-remote.mjs` `100 %`, `sync-incremental-wire.mjs` `100 %`, `sync-incremental-retention.mjs` `100 %`, `sync-retention-approval.mjs` `100 %`, `server/sync-incremental-*.mjs` `100 %`, `sync-v3-contract.mjs` `99,44 %`, `session-key.mjs` `98,51 %`, `backup-plan.js` `98,31 %`, `sync-incremental.mjs` `98,20 %`, `sync-incremental-local.mjs` `97,90 %`, `sync-incremental-transport.mjs` `97,61 %`, `auth-entry.js` `97,37 %`, `preservation.js` `96,70 %`, `image-mobile.js` `96,27 %`, `backup-v4.js` `93,10 %`).

---

## 4. Evaluación de cobertura Chromium/Playwright y alcance de los 3 archivos sin LCOV Node

Solo restan **`3` archivos JS/TS ejecutables** fuera del LCOV unitario de Node (de `34` archivos medibles en SonarCloud):
1. `app/visor-three.js` (`139` líneas): renderizador WebGL Three.js, verificado de punta a punta con renderizado real y muestreo de píxeles en Chromium (`tests/test_three_viewer.py` en `browser-smoke.yml`).
2. `scripts/build-pages.mjs` (`41` líneas): CLI de compilación estática `dist/`, verificado de punta a punta en `tests/test_pages_build.mjs` (`pages-build.yml`).
3. `supabase/functions/archivito-sync-incremental/index.ts` (`28` líneas): adaptador fino `Deno.serve` cuya lógica HTTP pura (`readBoundedBody`, `readEdgePayload`, `buildEdgeResponse`) está cubierta al `100 %` en `server/sync-incremental-fenced-service.mjs`, y verificado en runtime real por `closed-runtime`, `supabase-local`, `supabase-lifecycle` y `supabase-promotion`.

**Decisión técnica sobre cobertura Chromium/Playwright:** dado que el LCOV nativo de Node ya alcanza **`97,86 %`** sobre `31/34` módulos (proyectando **`~91 %` global** en SonarCloud, holgadamente por encima del objetivo `>= 80 %` y `>= 90 %` en módulos sensibles), introducir un segundo pipeline de extracción V8/CDP sobre bundles minificados en Playwright solo para cubrir `visor-three.js` añadiría fragilidad de mapas de fuente sin aportar valor real por encima de las pruebas E2E WebGL existentes. Se conserva el flujo LCOV nativo único, determinista y auditado.

---

## 5. Criterio de cierre y verificación definitiva en `main`

- **Integración en `main`:** PR #86 (`c6909299333a2647121c52504e970837a16198c1`, `2026-12-10T13:35:51Z`).
- **Workflows CI en `main` (`3/3` ✅):** `SonarCloud` (`48558057426`), `Cloudflare Pages` (`48558057548`) y `Navegador local` (`48558057500` — `28/28` Playwright Chromium+Firefox).
- **SonarCloud verificado en `main` (análisis `19fe0496-5d81-410d-89d1-333c4cd17dba`, `2026-12-10T13:36:59+0000`):**
  - **Cobertura global:** **`90,9 %`** (`+7,3` pp respecto a `83,6 %` en `e881764` y **`+20,6` pp** desde la línea base recalibrada `70,3 %`).
  - **Cobertura de líneas / ramas:** **`94,0 %`** (`4.939 / 5.255`) / **`84,7 %`** (`2.188 / 2.583`).
  - **Cobertura New Code:** **`93,9 %`** (`0,0 %` duplicación nueva, Quality Gate **`OK`**).
  - **Deuda y seguridad:** `0` vulnerabilidades (`A`), `0` bugs (`A`), `0` hotspots, `40` smells (`0` `Pendiente`, `sqale_index = 188 min`, Maintainability `A`), `0` archivos sin UDG.
- **Estado final:** **`QA-01.5B` CERRADO AL 100 % EN `main`**; ver certificación integral en [ACTA_CIERRE_QA_01.md](./ACTA_CIERRE_QA_01.md).
