# Hoja de ruta y plan de ejecución — Archivito

**Línea base:** 2026-11-22 · **Última actualización de estado:** 2026-12-12 (`main` `c7b4aa1` + `CLOUD-04` Fase 3 PR 2).  
Los estados expresan sólo avances comprobados en este repositorio, pruebas automatizadas en CI o validaciones manuales explícitamente confirmadas.

> **Actualización de estado (12/12/2026):**
> - **En `main`:** Iteración 0 (`0.2`, PR #5–#6), Iteración 1 (`0.3A`, PR #7–#9, Issue #2 cerrado), Iteración 2 (`0.3B.1` visor Three.js, PR #11, Issue #3 cerrado), **Iteración 3 — preservación completa**: `0.4A.1` (PR #18), `0.4A.2` (PR #63, Issue #4 cerrado) y **`0.4B` completo** (`RF-19` EXIF móvil + HEIC/HEIF en PR #64; `RF-14` SHA-256 persistido en IndexedDB, `RF-29` detector de duplicados y `RF-24` papelera recuperable en PR #66), **Plan Rector `QA-01` completo al 100 %** (PR #67–#87 + acta de cierre `QA-01.6`), **Cloud Fases 1 y 2 completas en código/UI** (PR #88 CORS exacto + `heads`, PR #89 papelera cifrada + señal opaca Realtime RLS + ciclo de vida de clave, PR #90 sesión Google OAuth + clave 256 bits en RAM en `app/index.html`, PR #91 orquestador productivo + badges de sincronización en `app/index.html`, PR #92 diálogo seguro de conflictos y E2E multi-perfil) y **Cloud Fase 3 (`CLOUD-04`):** PWA instalable con Service Worker estrictamente de shell público (`RF-30`, PR #93) + guía explícita de migración `localhost -> HTTPS` y runbook de pausa de Supabase Free ([CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md)).
> - **Calidad certificada en `main` (`c7b4aa1`, SonarCloud CI):** **`0` vulnerabilidades (`A`)**, **`0` bugs (`A`)**, **`0` hotspots**, **`40` smells gobernados (`0` `Pendiente`, `A`, `sqale_index = 188 min`)**, **cobertura global `92,1 %`** (`94,8 %` líneas / `86,0 %` ramas, `1,3 %` duplicación global), Quality Gate **`OK`**, suites funcionales Node + Playwright Chromium/Firefox + Pages y Cloud local `E.3`–`E.5.6` aprobadas; despliegues automáticos de Cloudflare desactivados sobre `main` y gate de sincronización remoto `hard-closed` (proyecto Free pausado).
> - **Próximos focos habilitados:**
>   1. **Fase 4 (activación Hosted controlada, cuando el propietario lo decida):** migración aditiva [`cloud_04_production_enable_candidate.sql`](sql/cloud_04_production_enable_candidate.sql) certificada en PG17 y runbook paso a paso ([CLOUD_04_FASE4_ACTIVACION_HOSTED.md](CLOUD_04_FASE4_ACTIVACION_HOSTED.md)) para reactivar/provisionar Cloudflare Pages + Supabase Free Hosted, aplicar SQL `E.5.6`, configurar Google OAuth + 2 UIDs autorizados y ejecutar validación física en iOS/Android (`Issues #13–#16`).
>   2. **Línea local `0.5A` / `0.5B`:** colecciones temáticas (`RF-22`), relación sobre → carta → hojas (`RF-21`), metadatos de procedencia (`RF-23`), transcripción por cara (`RF-27`), cámara/lote y detección asistida de bordes (`RF-25`/`RF-26`).
>
> El detalle completo está en [Mapa funcional y prioridades](MAPA_FUNCIONAL_Y_PRIORIDADES.md), [Plan de acceso web compartido](PLAN_ACCESO_WEB_COMPARTIDO.md), [Activación Hosted Fase 4](CLOUD_04_FASE4_ACTIVACION_HOSTED.md), [Migración HTTPS y pausa de Supabase](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md), [Plan Rector QA-01](qa/PLAN_RECTOR_QA_01.md) y [Acta de cierre QA-01](qa/ACTA_CIERRE_QA_01.md).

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

## Arquitectura web compartida — Cloudflare Pages + Supabase Free (**Fases 1–3 completas en código/UI — PR #17, #19, #62, #88–#93; sin despliegue Hosted**)

La arquitectura adoptada en [ADR-0003](decisiones/ADR-0003-cloudflare-supabase.md) es **Cloudflare Pages Free (frontend HTTPS) + Supabase Free (Google Auth, PostgreSQL, Storage privado, Realtime)**.

- **Ya certificado en el repositorio:**
  - **Compilación estática (`dist/`):** páginas de producto, `visor-three.js`, `auth-entry.js`, `cloud-entry.js`, `migration-guide.js`, manifiesto PWA e íconos propios sin CDN ni laboratorios ([manifiesto de retiro](MANIFIESTO_RETIRO_LABORATORIOS.md)).
  - **Fase 1 — Contratos y seguridad (PR #62, #88, #89):** SQL ACL gestionado `E.5.6` (`docs/sql/cloud_03_5c3b3d3_http_acl_candidate.sql`), allowlist CORS exacta, descubrimiento `heads`, papelera `deletedAt` cifrada, señal opaca Realtime RLS y ciclo de vida de clave.
  - **Fase 2 — UI productiva de sincronización (PR #90–#92):** sesión Google OAuth (`localStorage`) + clave de 256 bits en RAM en `app/index.html`, orquestador productivo con cola durable, badges (`Sólo local`/`Pendiente`/`Sincronizando`/`Sincronizado`/`Conflicto`), diálogo seguro de resolución de conflictos con copia previa y prueba E2E multi-perfil.
  - **Fase 3 — `CLOUD-04` PWA y migración (PR #93 + PR 2):** PWA instalable con Service Worker estrictamente de shell público (`RF-30`), guía explícita de migración `localhost -> HTTPS` vía backup v4 (`app/migration-guide.js`) y runbook de pausa de Supabase Free ([CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md)).
- **Pendiente para cerrar Iteración 4 (`1.0`, Fase 4 — Issues #13–#16):**
  - Provisionar/reactivar Cloudflare Pages + Supabase Free Hosted (2 UIDs autorizados, Google OAuth, bucket privado, aplicar SQL `E.5.6`) sólo cuando el propietario decida activarlo.
  - Ejecutar la matriz de validación física en Safari iPhone, Chrome Android y escritorio sobre la URL HTTPS publicada.

Ver detalle de criterios en [Plan de acceso web compartido](PLAN_ACCESO_WEB_COMPARTIDO.md).

---

## Próxima secuencia sugerida

1. **Fase 4 — Activación Hosted controlada (cuando el propietario lo decida — Issues #13–#16):** reactivar/crear Supabase Free Hosted + Cloudflare Pages, aplicar migraciones `E.5.6`, configurar Google OAuth + 2 UIDs, abrir gate de forma controlada y completar QA físico en iPhone/Android.
2. **Línea de producto local (`0.5A` → `0.5B`):**
   - **0.5A:** colecciones temáticas (`RF-22`), relación sobre → carta → hojas (`RF-21`) y metadatos de procedencia (`RF-23`) (`RF-30` PWA ya integrada en `main` con PR #93).
   - **0.5B:** transcripción manual por cara buscable (`RF-27`), captura por cámara/lote (`RF-26`) y detección asistida de bordes corregible (`RF-25`).
3. **Disciplina continua post-`QA-01`:** mantener en todo nuevo PR el estándar certificado (`A/A/A`, `0` vulnerabilidades/bugs/hotspots, `>= 80 %` cobertura real en New Code y Overall, `0` `NOSONAR` y sin romper los hashes MD5 `E.5.6`).

## Regla de avance

Cada PR debe declarar alcance, evidencias de pruebas, riesgos de pérdida de datos y cambios de esquema. **No hacer merge automático** ni publicar cartas privadas, fotos reales, respaldos o credenciales en el repositorio público.
