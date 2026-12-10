# Hoja de ruta y plan de ejecución — Archivito

**Línea base:** 2026-11-22 · **Última actualización de estado:** 2026-12-10 (`main` `c690929`).  
Los estados expresan sólo avances comprobados en este repositorio, pruebas automatizadas en CI o validaciones manuales explícitamente confirmadas.

> **Actualización de estado (10/12/2026):**
> - **En `main`:** Iteración 0 (`0.2`, PR #5–#6), Iteración 1 (`0.3A`, PR #7–#9, Issue #2 cerrado), Iteración 2 (`0.3B.1` visor Three.js, PR #11, Issue #3 cerrado), **Iteración 3 — preservación completa**: `0.4A.1` (PR #18), `0.4A.2` (PR #63, Issue #4 cerrado) y **`0.4B` completo** (`RF-19` EXIF móvil + HEIC/HEIF en PR #64; `RF-14` SHA-256 persistido en IndexedDB, `RF-29` detector de duplicados y `RF-24` papelera recuperable en PR #66), la base técnica Cloud (`ADR-0003` PR #17, build Pages `dist/` PR #19 y consolidación `E.5.6` PR #62) y el **saneamiento integral Plan Rector `QA-01` completo al 100 %** (PR #67–#86 + acta de cierre `QA-01.6`).
> - **Calidad certificada en `main` (`c690929`, análisis SonarCloud `19fe0496`):** **`0` vulnerabilidades (`A`)**, **`0` bugs (`A`)**, **`0` hotspots**, **`40` smells trazados (`0` `Pendiente`, `A`, `sqale_index = 188 min`)**, **cobertura global `90,9 %`** (`94,0 %` líneas / `84,7 %` ramas / `93,9 %` New Code, `31` módulos LCOV al `97,86 %`), Quality Gate **`OK`**, suites funcionales (`121/121` Node + `28/28` Playwright Chromium/Firefox + `4/4` Pages) y Cloud local `E.3`–`E.5.6` aprobadas; despliegues automáticos de Cloudflare desactivados sobre `main` y gate de sincronización remoto `hard-closed` (proyecto Free pausado/`NXDOMAIN`).
> - **Próximo foco habilitado:** línea local `0.5A` (PWA offline `RF-30`, colecciones `RF-22`, sobre→carta `RF-21`, procedencia `RF-23`) y `0.5B` (transcripción por cara `RF-27`, cámara/lote y detección asistida de bordes `RF-25`/`RF-26`), o bien retomar la línea compartida `1.0` (Issues `#13`–`#16`: UI de sincronización cifrada + despliegue controlado Cloudflare Pages / Supabase Hosted cuando el propietario lo decida).
>
> El detalle completo está en [Mapa funcional y prioridades](MAPA_FUNCIONAL_Y_PRIORIDADES.md), [Plan de acceso web compartido](PLAN_ACCESO_WEB_COMPARTIDO.md), [Plan Rector QA-01](qa/PLAN_RECTOR_QA_01.md) y [Acta de cierre QA-01](qa/ACTA_CIERRE_QA_01.md).

---

## Iteración 0 — Base y adopción del prototipo 0.2 (**Completada en `main` — PR #5, #6**)

**Objetivo:** pasar de un repositorio documental a una aplicación reproducible y probada.

**Entregables verificados**
- Biblioteca `app/index.html` integrada con IndexedDB real, CRUD, búsqueda, filtros, favoritos y cronología.
- Instrucciones de ejecución por `localhost`, fixtures sintéticos y pruebas E2E en navegador real (`tests/test_browser.py`).
- Compatibilidad de importación con respaldos v1 y v2 sin alterar originales.

---

## Iteración 1 — 0.3A: captura y digitalización asistida (**Completada en `main` — PR #7–#9 · Issue #2 cerrado**)

**Entregables verificados**
- Esquema versionado v3 con originales y derivados vinculados por hoja/cara (`app/archive-v3.js`).
- Selector manual de cuatro esquinas y rectificación por homografía en JavaScript local (`app/digitalizar.html`, `app/perspective.js`, `tests/test_perspective.cjs`).
- Digitalización no destructiva sobre hojas y caras ya existentes (`app/capture-existing.js`, `tests/test_capture_existing.py`).
- Exportación/restauración v3 validada en navegador real (`tests/test_archive_v3.py`).

---

## Iteración 2 — 0.3B: visor físico WebGL (**0.3B.1 completada en `main` — PR #11, #19, #62 · Issue #3 cerrado**)

**Entregables verificados**
- Visor Three.js local (`app/visor-3d.html`, `app/visor-three.js`, `app/paper-math.js`, `app/visor-3d-data.js`) con frente, dorso, grosor, curvatura regulable, órbita, zoom y cambio de página.
- Fallback 2D permanente ante ausencia o pérdida de WebGL.
- Empaquetado autónomo de Three.js en `dist/app/visor-three.js` sin publicar `node_modules` (`scripts/build-pages.mjs`, `tests/test_pages_build.mjs`).

**Pendiente opcional (`0.3B.2`):** pliegues aproximados adicionales y ajuste fino táctil (`RF-18`).

---

## Iteración 3 — 0.4: preservación (**Completada en `main` — `0.4A.1`, `0.4A.2` y `0.4B` · PR #18, #62, #63, #64, #66 · Issue #4 cerrado**)

**Entregables verificados en `main`**
- **0.4A.1 (PR #18):** respaldo cifrado autenticado **v4** (PBKDF2 600k + AES-GCM-256 + manifiesto SHA-256 de originales y derivados), probado en Chromium y Firefox reales (`app/respaldo-v4.html`, `app/crypto-v4.js`, `app/backup-v4.js`, `tests/test_backup_v4.py`).
- **Interoperabilidad (PR #62):** `backup-v4` sella `ArchivitoLocalGeneration` al restaurar.
- **0.4A.2 (PR #63):** vista previa de importación sin escrituras, políticas explícitas ante conflictos de ID (`abort`, `skip`, `duplicate`, `replace`), bloqueo preventivo si excede cuota libre y panel de diagnóstico local de cuota/persistencia/último respaldo (`app/backup-plan.js`, `tests/test_backup_plan.mjs`).
- **0.4B.1 (PR #64):** soporte confiable de imágenes móviles (`RF-19`): orientación EXIF `1..8` en visualización/derivados sin alterar bytes originales, detección HEIC/HEIF por *magic bytes* y manejo de MIME vacío móvil (`app/image-mobile.js`, `tests/test_image_mobile.mjs`, `tests/test_mobile_exif.py`).
- **0.4B.2 (PR #66):** persistencia de SHA-256 por original en IndexedDB (`RF-14`), panel de verificación física y detector de duplicados por hash (`RF-29`), y papelera / borrado recuperable con restauración y vaciado explícito (`RF-24`), manteniendo compatibilidad v3/v4 (`app/preservation.js`, `tests/test_preservation.mjs`, `tests/test_preservation_trash.py`).

**Pendiente opcional para evaluación futura:** separación física de stores en IndexedDB con migración reversible (`RF-17`).

---

## Plan Rector de calidad — QA-01 (**Completado y certificado 100 % en `main` — PR #67–#86 + `QA-01.6`**)

- **`QA-01.0` / `QA-01.1` / `QA-01.1R` (PR #67–#69, #71):** migración de SonarCloud a CI con `SONAR_TOKEN`, cobertura JS LCOV nativa (`scripts/coverage/`), activación de `sonar.javascript.detectBundles=false` (`0` módulos omitidos) y reconciliación completa del inventario (`265` hallazgos).
- **`QA-01.2` (PR #70, #72–#76 → `27e45e8`):** erradicación del `100 %` de vulnerabilidades (`-4` reales: cadena de suministro CI + `S2245` `secureUuid()` fail-closed) y bugs (`-12` reales: CSS, accesibilidad `#backup-file`, `archive-v3.js` y `visor-3d-data.js`) → **`0` vulns / `0` bugs / `0` hotspots / `A/A/A` global**.
- **`QA-01.3` (PR #77–#80 → `c54b5a3`):** reducción de complejidad cognitiva en retención, contrato v3, motor incremental, auth/UI y Edge Function (`25/25` cerradas, `-506 min` deuda técnica, cobertura global `> 80 %`).
- **`QA-01.4` (PR #81–#85 → `e881764`):** saneamiento integral JS/TS (`-104`), auditoría caso por caso `S9382` (`-11` + `28` `Justificada`), HTML/CSS/Python (`-18` → `0`), SQL PostgreSQL respetando MD5 `E.5.6` (`-13` + `10` `Restringida` + `2` `Falso positivo` → **`0` `Pendiente`**) y eliminación de `4` símbolos muertos confirmados.
- **`QA-01.5B` y `QA-01.6` (PR #86 → `c690929` + [Acta de cierre QA-01](qa/ACTA_CIERRE_QA_01.md)):** endurecimiento de `lcov-validator.mjs`, ampliación de suites unitarias (`31` módulos LCOV al `97,86 %`, **`90,9 %` cobertura global SonarCloud**, `93,9 %` New Code), recertificación funcional + Cloud local `E.3`–`E.5.6` y auditoría de gobernanza.

---

## Arquitectura web compartida — Cloudflare Pages + Supabase Free (**Base técnica `E.5.6` en `main` — PR #17, #19, #62; sin despliegue Hosted**)

La arquitectura adoptada en [ADR-0003](decisiones/ADR-0003-cloudflare-supabase.md) es **Cloudflare Pages Free (frontend HTTPS) + Supabase Free (Google Auth, PostgreSQL, Storage privado, Realtime)**.

- **Ya certificado en `main`:**
  - Compilación estática acotada en `dist/` con páginas de producto, bundle `auth-entry.js` y retorno OAuth PKCE (`app/acceso.html`, `app/auth-return.js`), retirando laboratorios obsoletos ([manifiesto de retiro](MANIFIESTO_RETIRO_LABORATORIOS.md)).
  - Contratos y pruebas automatizadas de cifrado compartido (`shared-crypto.mjs`), clave de sesión, sincronización incremental, retención y puentes SQL ACL gestionados `E.5.6` (`docs/sql/cloud_03_5c3b3d3_http_acl_candidate.sql`) certificados localmente contra PostgreSQL, GoTrue y Supabase Storage.
- **Pendiente para cerrar Iteración 4 (`1.0`, Issues #13–#16):**
  - Integrar sesión, clave compartida y sincronización incremental offline/online en la UI principal (`app/index.html`).
  - Provisionar y desplegar Cloudflare Pages + Supabase Hosted (2 UIDs autorizados, Google OAuth, bucket privado) sólo cuando el propietario decida activarlo.
  - PWA instalable y migración guiada desde `localhost` a HTTPS (`CLOUD-04`, Issue #16).

Ver detalle de criterios en [Plan de acceso web compartido](PLAN_ACCESO_WEB_COMPARTIDO.md).

---

## Próxima secuencia sugerida

1. **Línea de producto local (`0.5A` → `0.5B`):**
   - **0.5A:** PWA instalable con caché offline real (`RF-30`), colecciones temáticas (`RF-22`), relación sobre → carta → hojas (`RF-21`) y metadatos de procedencia (`RF-23`).
   - **0.5B:** transcripción manual por cara buscable (`RF-27`), captura por cámara/lote (`RF-26`) y detección asistida de bordes corregible (`RF-25`).
2. **Línea compartida (`CLOUD-02` / `CLOUD-03`, Issues #14 y #15):** conectar el motor incremental certificado `E.5.6` con la UI de la biblioteca, antes de habilitar despliegue Hosted (`CLOUD-01`, Issue #13) y migración/PWA (`CLOUD-04`, Issue #16).
3. **Disciplina continua post-`QA-01`:** mantener en todo nuevo PR el estándar certificado (`A/A/A`, `0` vulnerabilidades/bugs/hotspots, `>= 80 %` cobertura real en New Code y Overall, `0` `NOSONAR` y sin romper los hashes MD5 `E.5.6`).

## Regla de avance

Cada PR debe declarar alcance, evidencias de pruebas, riesgos de pérdida de datos y cambios de esquema. **No hacer merge automático** ni publicar cartas privadas, fotos reales, respaldos o credenciales en el repositorio público.
