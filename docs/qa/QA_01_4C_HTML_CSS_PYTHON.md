# Informe técnico — `QA-01.4C` (accesibilidad HTML, CSS y pruebas Python)

- **Lote / Prioridad:** `QA-01.4C` (`L8`) — P2 Saneamiento semántico y de pruebas
- **Rama:** `qa/01-4c-html-css-python` (base `main` `64c3dc68cbff10a82e4f3ae6ce8d62b6081bf657`, tras cierre 100 % verificado de `QA-01.4B`)
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02)
- **Incidencias objetivo (`18` smells en `8` archivos):**
  - **`Web:S6819` (`7`):** reemplazo de `role="status"` y `role="dialog"` por elementos semánticos nativos `<output>` (`5`: `app/acceso.html:10,16`, `app/digitalizar.html:67`, `app/index.html:33`, `app/visor-3d.html:71`) y `<dialog>` (`2`: `#editor-wrap` y `#viewer-wrap` en `app/index.html:47,56`).
  - **`css:S7924` (`2`):** contraste WCAG AA (`>= 4.5:1`) en `.point` de `app/digitalizar.html:34` (`#fff` sobre `#945328` → `6.18:1`) y `.thumb .fauxpaper` de `app/index.html:9` (`#5c4833` sobre `background-color:#e8d8be` + degradado sepia → `5.95:1` / `5.43:1` mínimo sobre `#e2cdb0`).
  - **`css:S9449` (`2`):** propiedades explícitas en `transition` de `.btn` (`background-color .18s,border-color .18s,color .18s`) y `.tile` (`transform .18s,border-color .18s,box-shadow .18s`) en `app/index.html:9`.
  - **`python:S9073` (`6`):** separación de aserciones compuestas `assert a and b` en aserciones individuales preservando diagnóstico y semántica negativa (`tests/sql/test_incremental_cert_acl.py:128`, `tests/sql/test_incremental_cert_multisession.py:36,81,190,203`, `tests/sql/test_incremental_closed_runtime.py:129`).
  - **`python:S5899` (`1`):** eliminación del helper sin referencias `snapshot_status` en `tests/test_three_viewer.py:62`.

---

## 1. Contratos visuales, accesibilidad y selectores preservados

- **Compatibilidad de layout `<output>`:** se añadió `display:block` (y márgenes/tipografía idénticos en `app/acceso.html`) en las cuatro vistas para que `<output>` conserve exactamente la caja de bloque previa.
- **Compatibilidad de modales `<dialog>` en Chromium y Firefox:** se normalizaron los estilos user-agent de `<dialog>` en `.dialogback` y `.viewer-back` (`width:100%;height:100%;max-width:none;max-height:none;margin:0;border:0;color:inherit`) y se sincronizó el atributo `open` junto con la clase `.hidden` en `initEditor`, `closeEditor`, `openViewer` y `closeViewer`. Se conservan intactos los selectores E2E (`#editor-wrap`, `#viewer-wrap`, `#message`, `#status`, `#key-status`, clases `dialogback hidden` y `viewer-back hidden`).
- **Aserciones negativas SQL/Runtime intactas:** las pruebas de certificación ACL, multisesión y runtime cerrado continúan verificando código de retorno distinto de cero, mensaje de error exacto, cabeceras `Cache-Control: no-store` / CORS, generación de fence y conflictos CAS.

---

## 2. Pruebas de caracterización (`QA-01.5A`) y regresión

- Ampliación de [test_index_a11y_css.mjs](../../tests/test_index_a11y_css.mjs): verifica ausencia de `role="status"`/`role="dialog"`, presencia de `<output>`/`<dialog>` con IDs/clases E2E, transiciones explícitas en `.btn`/`.tile` y ratio matemático WCAG AA `>= 4.5:1` en `.point` y `.fauxpaper`.
- Suites obligatorias: `npm run test:coverage`, `npm run build:pages`, `npm run test:pages`, `python3 -m py_compile`, `browser-smoke.yml` (Chromium + Firefox), `incremental-closed-runtime.yml`, `incremental-cert-sql.yml`, `incremental-supabase-*.yml` y `sonarcloud.yml`.
- **Criterio de cierre:** las `18` incidencias se marcarán como `Corregida` en `INVENTARIO_SONARCLOUD.csv` únicamente tras verificar su cierre en `main` post-fusión (protocolo de 13 pasos).
