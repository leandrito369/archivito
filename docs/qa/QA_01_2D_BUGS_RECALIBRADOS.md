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

## 4. Trazabilidad y criterio de cierre

Las 3 incidencias se marcarán `Corregida` en `INVENTARIO_SONARCLOUD.csv` únicamente tras verificar su cierre en `main` post-fusión conforme al protocolo de 13 pasos.
