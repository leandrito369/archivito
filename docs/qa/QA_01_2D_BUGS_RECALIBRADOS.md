# Informe técnico — `QA-01.2D` (corrección de los 3 bugs revelados en la recalibración `QA-01.1R`)

- **Lote / Prioridad:** `QA-01.2D` — P0 Fiabilidad
- **Rama:** `qa/01-2d-bugs-recalibrados` (base `main` `c5fa270`)
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02)
- **Incidencias objetivo (`3` bugs):**
  1. `AaI93BKHFKYJujZFu1Vr` — `javascript:S7727` en `app/archive-v3.js:81`.
  2. `AaI93BJ_FKYJujZFu1Vh` — `javascript:S9383` en `app/visor-3d-data.js:74`.
  3. `AaI93BJ_FKYJujZFu1Vl` — `javascript:S9383` en `app/visor-3d-data.js:103`.

---

## 1. Causa raíz y riesgo

1. **`app/archive-v3.js:81` (`javascript:S7727`):** `.forEach(validateImage)` pasa los tres argumentos `(element, index, array)` a `validateImage`. Si un consumidor proporciona una función `validateImage(blob, opciones)` con segundo parámetro opcional, recibe el índice numérico del bucle.
2. **`app/visor-3d-data.js:74` y `:103` (`javascript:S9383`):** `refresh()` invoca `redraw()` y `#toggle-2d.onclick` invoca `enable3D()` — ambas funciones `async` que capturan internamente sus errores vía `try/catch` → `fallback(...)` — sin marcar explícitamente el descarte de la promesa devuelta (`void`).

## 2. Cambio mínimo aplicado

- **`app/archive-v3.js:81`:** reemplaza `.forEach(validateImage)` por `.forEach(image => validateImage(image))`, garantizando exactamente 1 argumento y sin incrementar la complejidad cognitiva de `decode()`.
- **`app/visor-3d-data.js:74` y `:103`:** añade operador explícito `void redraw()` y `void enable3D()` preservando el manejo interno `try/catch` → `fallback(...)` y el modo 2D ante fallo de WebGL.

## 3. Pruebas de caracterización (`QA-01.5A`) y regresión

- **`tests/test_qa_01_2d_bugs.mjs`:**
  - Prueba directa de `S7727` con validador estricto (`args.length === 1`) sobre `front`, `back`, `frontDerived` y `backDerived`.
  - Caracterización completa de `ArchivitoArchiveV3` (`v1`/`v2`/`v3`, `encode`, `decode`, `validateBackup` y rechazos fail-closed).
  - Caracterización de `app/visor-3d-data.js` (`loadRecord`, `refresh`, navegación `#next`/`#prev`/`#front`/`#back`/`#sources`, `#toggle-2d` y `pagehide`, verificando `0` rechazos no controlados).
- **Suites de regresión:** `npm run test:coverage`, `npm run build:pages`, `npm run test:pages` y `browser-smoke.yml` (`test_archive_v3.py`, `test_backup_v4.py`, `test_three_viewer.py`, `test_mobile_exif.py`).

## 4. Trazabilidad y verificación de cierre en `main` (`27e45e8`)

- **PR integrado:** PR #74 → `main` **`27e45e8259bf0dce1b002d4ac2eb8efbe888d7e6`** (`2026-12-04T14:27Z`).
- **Workflows CI en `main`:** `pages-build` `47354125625` ✅, `browser-smoke` `47354125485` ✅, `sonarcloud.yml` `47354125512` ✅.
- **Verificación SonarCloud en `main` (`a76a5a7f-8eb7-4297-9e67-eec7206804af`, `2026-12-04T14:27:54+0000`):**
  - `bugs`: `3` → **`0`** · `reliability_rating`: `C (3.0)` → **`A (1.0)`** (`AaI93BKHFKYJujZFu1Vr`, `AaI93BJ_FKYJujZFu1Vh` y `AaI93BJ_FKYJujZFu1Vl` marcadas **`Corregida`** en [INVENTARIO_SONARCLOUD.csv](./INVENTARIO_SONARCLOUD.csv)).
  - `vulnerabilities`: **`0`** (`A / 1.0`) · `security_hotspots`: **`0`** · `sqale_rating`: **`A (1.0)`** → **rating global `A / A / A` en `main`**.
  - Cobertura de módulos intervenidos: `app/archive-v3.js` `60,6 % → 95,3 %` (`100,0 %` líneas) y `app/visor-3d-data.js` `0,0 % → 85,3 %` (`93,9 %` líneas).
  - Cobertura global en `main`: `70,8 %` → **`73,6 %`** (`70,9 %` líneas · `79,9 %` ramas) · Quality Gate: **`OK`** (`88,7 %` cobertura New Code).
- **Estado del corte `QA-01.2D` (y bloque P0 `QA-01.2`):** **Cerrado y verificado en `main`.**
