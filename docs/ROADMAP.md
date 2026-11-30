# Hoja de ruta y plan de ejecución — Archivito

**Línea base:** 2026-11-22 · **Última actualización de estado:** 2026-11-30 (`main` `90ec57b`).  
Los estados expresan sólo avances comprobados en este repositorio, pruebas automatizadas en CI o validaciones manuales explícitamente confirmadas.

> **Actualización de estado (30/11/2026):**
> - **En `main`:** Iteración 0 (`0.2`, PR #5–#6), Iteración 1 (`0.3A`, PR #7–#9, Issue #2 cerrado), Iteración 2 (`0.3B.1` visor Three.js, PR #11, Issue #3 cerrado), **Iteración 3 — preservación completa**: `0.4A.1` (PR #18), `0.4A.2` (PR #63, Issue #4 cerrado) y **`0.4B` completo** (`RF-19` EXIF móvil + HEIC/HEIF en PR #64; `RF-14` SHA-256 persistido en IndexedDB, `RF-29` detector de duplicados y `RF-24` papelera recuperable en PR #66), la base técnica Cloud (`ADR-0003` PR #17, build Pages `dist/` PR #19 y consolidación `E.5.6` PR #62) y la infraestructura de medición **QA-01.0** (SonarCloud CI con `SONAR_TOKEN` + cobertura JS LCOV en PR #67).
> - **En ejecución (calidad interna — Plan Rector QA-01):** **QA-01.0 cerrado** (infraestructura de medición certificada en `90ec57b`, cobertura global `78,5 %`), **QA-01.1** (diagnóstico e inventario de 216 incidencias abiertas) en PR documental independiente; despliegues automáticos de Cloudflare pausados sobre `main` y gate de sincronización remoto `hard-closed`.
> - **Pendiente (tras completar el saneamiento QA-01):** línea local `0.5A` (PWA offline `RF-30`, colecciones `RF-22`, sobre→carta `RF-21`, procedencia `RF-23`) y `0.5B` (transcripción por cara `RF-27`, cámara/lote y detección asistida de bordes `RF-25`/`RF-26`), además de la línea compartida `1.0` (UI de sincronización cifrada + despliegue controlado Cloudflare Pages / Supabase Hosted cuando el propietario lo decida).
>
> El detalle completo está en [Mapa funcional y prioridades](MAPA_FUNCIONAL_Y_PRIORIDADES.md), [Plan de acceso web compartido](PLAN_ACCESO_WEB_COMPARTIDO.md) y [Plan Rector QA-01](qa/PLAN_RECTOR_QA_01.md).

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

## Plan Rector de calidad — QA-01 (**`QA-01.0` cerrado en `main` PR #67; `QA-01.1` completado en PR documental**)

- **QA-01.0 (cerrado en `main`, PR #67, verificado en `90ec57b`):** migración de SonarCloud a CI con `SONAR_TOKEN`, configuración versionada (`sonar-project.properties`), cobertura JS LCOV nativa (`scripts/coverage/`, `78,5 %` global en `main`) y workflow independiente (`.github/workflows/sonarcloud.yml`).
- **QA-01.1 (PR documental independiente):** diagnóstico completo de las **216 incidencias abiertas** en `90ec57b`, auditoría de SonarCloud y backlog priorizado ([Plan Rector QA-01](qa/PLAN_RECTOR_QA_01.md), [Diagnóstico](qa/QA_01_1_DIAGNOSTICO.md), [Matriz](qa/MATRIZ_DEUDA_TECNICA.md)).
- **Siguiente corte inmediato:** **`QA-01.2`** (corrección de las 4 vulnerabilidades y 9 bugs confirmados), seguido de `QA-01.3`–`QA-01.6` antes de abrir nuevas funcionalidades.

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

1. **Completar saneamiento QA-01 (`QA-01.2` → `QA-01.6`):** eliminar las 4 vulnerabilidades y 9 bugs (`QA-01.2`), reducir complejidad cognitiva (`QA-01.3`), limpiar duplicación/code smells respetando el MD5 `E.5.6` (`QA-01.4`), consolidar cobertura real `>= 80 %` (`QA-01.5`) y certificar `main` (`QA-01.6`).
2. **Retomar producto local (`0.5A` → `0.5B`):**
   - **0.5A:** PWA instalable con caché offline real (`RF-30`), colecciones temáticas (`RF-22`), relación sobre → carta → hojas (`RF-21`) y metadatos de procedencia (`RF-23`).
   - **0.5B:** transcripción manual por cara buscable (`RF-27`), captura por cámara/lote (`RF-26`) y detección asistida de bordes corregible (`RF-25`).
3. **Línea compartida (`CLOUD-02` / `CLOUD-03`, Issues #14 y #15):** conectar el motor incremental certificado `E.5.6` con la UI de la biblioteca, antes de habilitar despliegue Hosted (`CLOUD-01`, Issue #13) y migración/PWA (`CLOUD-04`, Issue #16).

## Regla de avance

Cada PR debe declarar alcance, evidencias de pruebas, riesgos de pérdida de datos y cambios de esquema. **No hacer merge automático** ni publicar cartas privadas, fotos reales, respaldos o credenciales en el repositorio público.
