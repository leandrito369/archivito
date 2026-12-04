# Informe técnico — `QA-01.2C` (corrección de 9 bugs CSS y accesibilidad en `app/index.html`)

- **Lote / Prioridad:** `QA-01.2C` (`L3`) — P0 Fiabilidad / Accesibilidad
- **Rama:** `qa/01-2c-css-a11y-index` (base `main` `c5fa270`)
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02)
- **Incidencias objetivo (`9` bugs):**
  - `css:S4649` × 8 (`AaIEs9hzzNNCcgBTX7TU`, `AaIEs9hzzNNCcgBTX7TV`, `AaIEs9hzzNNCcgBTX7TW`, `AaIEs9hzzNNCcgBTX7TX`, `AaIEs9hzzNNCcgBTX7TY`, `AaIEs9hzzNNCcgBTX7TZ`, `AaIEs9hzzNNCcgBTX7Ta`, `AaIEs9hzzNNCcgBTX7Tb`) en `app/index.html:9`.
  - `Web:InputWithoutLabelCheck` × 1 (`AaIEs9hzzNNCcgBTX7TQ`) en `app/index.html:44`.

---

## 1. Causa raíz y riesgo

1. **Tipografía sin familia genérica (`css:S4649` × 8):** ocho declaraciones abreviadas `font: ... Georgia` en `app/index.html:9` (`.brandmark`, `.brand strong`, `.stat strong`, `.thumb .fauxpaper`, `.tile h3`, `.empty .mark`, `.viewer-top h2`, `.papersurface.emptyback`) carecían de respaldo genérico `serif`, provocando degradación inconsistente en dispositivos sin fuente `Georgia`.
2. **Control de archivo sin etiqueta asociada (`Web:InputWithoutLabelCheck` × 1):** el control `<input type="file" id="backup-file" class="hidden" accept=".json,application/json">` en `app/index.html:44` carecía de `<label for="backup-file">` y `aria-label`, degradando su accesibilidad para lectores de pantalla.

## 2. Cambio mínimo aplicado

- **`app/index.html:9`:** se añade `,serif` exclusivamente a las 8 declaraciones `font: ... Georgia` afectadas, sin alterar estilos, diseño ni ningún otro selector.
- **`app/index.html:44`:** se asocia `<label for="backup-file" class="hidden">Seleccionar archivo de respaldo JSON</label>` y `aria-label="Seleccionar archivo de respaldo JSON"` a `#backup-file`, conservando intactos `id="backup-file"`, `class="hidden"` y `accept=".json,application/json"`.

## 3. Pruebas de caracterización (`QA-01.5A`) y regresión

- **`tests/test_index_a11y_css.mjs`:** valida automáticamente que el 100 % de las declaraciones `font`/`font-family` de `app/index.html` incluyan familia genérica y que `#backup-file` disponga de `<label for>` + `aria-label` preservando los atributos y el único `<script>` inline.
- **Suites de regresión:** `npm run test:coverage`, `npm run build:pages`, `npm run test:pages` y `browser-smoke.yml` (`test_browser.py`, `test_archive_v3.py`, `test_firefox_editor_viewer.py`, `test_preservation_trash.py`).

## 4. Trazabilidad y verificación de cierre en `main` (`8bb1e6e`)

- **PR integrado:** PR #73 → `main` **`8bb1e6ecc68bf2ebd457fe2aa3a5a4abc2d7201a`** (`2026-12-04T14:21Z`).
- **Workflows CI en `main`:** `pages-build` `47353122001` ✅, `browser-smoke` `47353122153` ✅, `sonarcloud.yml` `47353121952` ✅.
- **Verificación SonarCloud en `main` (`a616b7e4-1cc3-4766-be6c-9e853ec2fe55`, `2026-12-04T14:23:29+0000`):**
  - `bugs`: `12` → **`3`** (las 9 incidencias `css:S4649` × 8 y `Web:InputWithoutLabelCheck` × 1 cerradas y marcadas **`Corregida`** en [INVENTARIO_SONARCLOUD.csv](./INVENTARIO_SONARCLOUD.csv)).
  - `vulnerabilities`: **`0`** · `security_hotspots`: **`0`** · Quality Gate: **`OK`**.
- **Estado del corte `QA-01.2C`:** **Cerrado y verificado en `main`.**
