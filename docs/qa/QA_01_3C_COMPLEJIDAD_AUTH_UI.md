# Informe técnico — `QA-01.3C` (complejidad y mantenibilidad en auth, digitalización y módulos UI recalibrados)

- **Lote / Prioridad:** `QA-01.3C` (`L5` parte 1) — P1 Complejidad y mantenibilidad
- **Rama:** `qa/01-3c-complejidad-auth-ui` (base `main` `9845d09`)
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02)
- **Incidencias objetivo (`8` smells, `76 min`):**
  - `AaIdw_Ca5iZkjHIzptKN` (`javascript:S3358`, MAJOR, `5 min`): ternario anidado en `showKeyPanel` (`app/auth-entry.js:21`).
  - `AaIEtAyrOxTf-myh2C6v` (`javascript:S1788`, MAJOR, `20 min`): parámetro con valor por defecto antes de parámetro opcional sin valor por defecto en `canvasBlob` (`app/digitalizar.html:218`).
  - `AaI93BKHFKYJujZFu1Vq` (`javascript:S3776`, CRITICAL, `14 min`): `decode` en `app/archive-v3.js:63` (`24 → <= 15`).
  - `AaI93BKTFKYJujZFu1Vu` (`javascript:S3776`, CRITICAL, `8 min`): `resolveImportPlan` en `app/backup-plan.js:106` (`18 → <= 15`).
  - `AaI93BKTFKYJujZFu1Vw` (`javascript:S3776`, CRITICAL, `9 min`): `assessStorage` en `app/backup-plan.js:174` (`19 → <= 15`).
  - `AaI93BJjFKYJujZFu1Va` (`javascript:S3776`, CRITICAL, `7 min`): `readExifOrientation` en `app/image-mobile.js:164` (`17 → <= 15`).
  - `AaI93BJcFKYJujZFu1VY` (`javascript:S3776`, CRITICAL, `8 min`): `linearSystem` en `app/perspective.js:41` (`18 → <= 15`).
  - `AaI93BJ_FKYJujZFu1Vg` (`javascript:S3358`, MAJOR, `5 min`): ternario anidado en `chosen` (`app/visor-3d-data.js:12`).

---

## 1. Contratos e invariantes preservados

- **OAuth PKCE y acceso compartido:** `app/auth-entry.js` conserva intactos los textos visibles, permisos `owner`/`editor`, el flujo PKCE y la compilación `esbuild` en `dist/app/auth-entry.js`.
- **Digitalización y originales:** `app/digitalizar.html` conserva la preservación intacta de originales, generación de derivados PNG (`quality = undefined`) y miniaturas JPEG (`quality = 0.78`), y selectores E2E.
- **Respaldos v1–v4, EXIF, homografía y visor 3D/2D:** compatibilidad total con v1/v2/v3, políticas `abort`/`skip`/`duplicate`/`replace`, detección EXIF `1..8`, eliminación de Gauss con pivoteo parcial y selección de derivado/original en modo 2D/3D sin contaminar `visor-three.js`.

## 2. Descomposición aplicada por módulo

- **`app/auth-entry.js`:** extrae `keyStatusMessage(access)` eliminando el ternario anidado (`S3358`).
- **`app/digitalizar.html`:** reemplaza la firma `canvasBlob(canvas, mime="image/png", quality)` por `canvasBlob(canvas, { mime = "image/png", quality } = {})` (`S1788`) y `new Error(...)` (`S7723`), actualizando sus dos puntos de invocación.
- **`app/archive-v3.js`:** extrae `decodeDerivedSide`, `decodePage` y `buildDecodedRecord`, preservando el paso secuencial y el cierre de `S7727`.
- **`app/backup-plan.js`:** extrae `duplicateConflicts` (con `new TypeError(...)` cerrando también `S7786`), `assessQuota` y `assessBackupAge`.
- **`app/image-mobile.js`:** extrae `isStandaloneMarker`, `readNextJpegMarker` e `isExifApp1` para `readExifOrientation`.
- **`app/perspective.js`:** extrae `findPivotRow` y `eliminateColumn` para `linearSystem`.
- **`app/visor-3d-data.js`:** reescribe `chosen(p, face)` con guarda explícita eliminando el ternario anidado (`S3358`).

## 3. Pruebas de caracterización (`QA-01.5A`) y regresión

- Ampliadas [test_backup_plan.mjs](../../tests/test_backup_plan.mjs), [test_image_mobile.mjs](../../tests/test_image_mobile.mjs), [test_perspective.cjs](../../tests/test_perspective.cjs) y [test_qa_01_2d_bugs.mjs](../../tests/test_qa_01_2d_bugs.mjs).
- Suites obligatorias: `npm run test:coverage`, `npm run build:pages`, `npm run test:pages`, `node --check` sobre HTML/JS y `browser-smoke.yml` (Chromium + Firefox reales, incluyendo `test_digitalizacion.py`, `test_capture_existing.py`, `test_archive_v3.py`, `test_backup_v4.py`, `test_mobile_exif.py` y `test_three_viewer.py`).

## 4. Trazabilidad y criterio de cierre

Las `8` incidencias objetivo de `QA-01.3C` se marcarán como `Corregida` en `INVENTARIO_SONARCLOUD.csv` únicamente tras verificar su cierre en `main` post-fusión conforme al protocolo de 13 pasos.
