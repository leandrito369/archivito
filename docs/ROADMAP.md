# Hoja de ruta y plan de ejecución — Archivito

**Línea base:** 2026-11-22 · **Última actualización de estado:** 2026-12-21 (`main` `fedb9cb` + cierre `0.3B.2` — pliegues 3D aproximados y ajuste fino táctil).  
Los estados expresan sólo avances comprobados en este repositorio, pruebas automatizadas en CI o validaciones manuales explícitamente confirmadas.

> **Actualización de estado (21/12/2026):**
> - **En `main` y producción HTTPS:** Iteración 0 (`0.2`, PR #5–#6), Iteración 1 (`0.3A`, PR #7–#9, Issue #2 cerrado), **Iteración 2 — visor físico WebGL completo** (`0.3B.1` PR #11/#19/#62 + `0.3B.2` `RF-18` PR #115, Issue #3 cerrado), **Iteración 3 — preservación completa** (`0.4A.1` PR #18, `0.4A.2` PR #63 Issue #4 cerrado, `0.4B` completo PR #64 y #66), **Plan Rector `QA-01` cerrado al 100 %** (PR #67–#87 + acta `QA-01.6`), **Cloud 1.0 (`CLOUD-01..07`, PR #88–#106, Issues #13–#16 cerrados)** sobre Cloudflare Workers Static Assets + Supabase Free (`E.5.6` MD5 `d010b597b7cc21cae66b9fa09d01e3d0` intacto, cuota 900 MB, lease 120 s, clave custodiada sólo Google [`ADR-0004`](decisiones/ADR-0004-acceso-solo-google-clave-custodiada.md), perfiles cifrados de pareja y Realtime RLS), **Iteración 4 — `0.5A` Organización avanzada (`RF-21`, `RF-22`, `RF-23`, PR #107–#111)** e **Iteración 5 — `0.5B` Lectura y captura avanzada (`RF-25`, `RF-26`, `RF-27`, PR #112–#114)** completadas (`archivito-shell-v16`).
> - **Entregables verificados de `0.3B.2` (`RF-18`):** 5 perfiles de pliegue 3D aproximado (`none`, `half-h`, `trifold-h`, `half-v`, `quarter`) sobre malla `48×48` con intensidad regulable, grosor variable (`Fino`/`Normal`/`Cartulina`) con cantos sellados, desplazamiento (*pan*) acotado a 2 dedos, doble toque/doble clic de zoom de lectura, swipe horizontal en modo 2D y controles táctiles ≥ 44 px.
> - **Calidad certificada en `main` (SonarCloud CI):** **`0` vulnerabilidades (`A`)**, **`0` bugs (`A`)**, **`0` hotspots**, **`A` mantenibilidad**, **cobertura global `92,9 %`** y duplicación global `1,7 %`, Quality Gate **`OK`**, suites funcionales Node + Playwright Chromium/Firefox + Pages + PostgreSQL 17 (`sql-lab`) aprobadas.
> - **Próxima evolución opcional:**
>   1. OCR manuscrito local opcional con revisión humana (`0.6` · `RF-28`, sin envío a servidores).
>   2. Limpieza física (GC) de bloques purgados o backend Cloudflare R2 (10 GB gratis) cuando el uso real lo justifique.
>
> El detalle completo está en [Mapa funcional y prioridades](MAPA_FUNCIONAL_Y_PRIORIDADES.md), [Plan de acceso web compartido](PLAN_ACCESO_WEB_COMPARTIDO.md), [Activación Hosted Fase 4](CLOUD_04_FASE4_ACTIVACION_HOSTED.md), [Migración HTTPS y pausa de Supabase](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md), [ADR-0004](decisiones/ADR-0004-acceso-solo-google-clave-custodiada.md), [Plan Rector QA-01](qa/PLAN_RECTOR_QA_01.md) y [Acta de cierre QA-01](qa/ACTA_CIERRE_QA_01.md).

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

## Iteración 2 — 0.3B: visor físico WebGL (**Completada en `main` — `0.3B.1` y `0.3B.2` · PR #11, #19, #62, #115 · Issue #3 cerrado**)

**Entregables verificados**
- **0.3B.1 (PR #11, #19, #62):** visor Three.js local (`app/visor-3d.html`, `app/visor-three.js`, `app/paper-math.js`, `app/visor-3d-data.js`) con frente, dorso, grosor, curvatura regulable, órbita, zoom y cambio de página, fallback 2D permanente y empaquetado autónomo de Three.js en `dist/app/visor-three.js` sin publicar `node_modules`.
- **0.3B.2 (`RF-18`, PR #115):** 5 perfiles de pliegue 3D aproximado (`none`, `half-h`, `trifold-h`, `half-v`, `quarter`) sobre malla `48×48` con intensidad regulable, grosor variable (`Fino`/`Normal`/`Cartulina`) con cantos sellados, ajuste fino táctil (2 dedos zoom + pan acotado, doble toque de lectura, swipe horizontal en 2D y controles ≥ 44 px) y caché `archivito-shell-v16`.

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

## Arquitectura web compartida — Cloud 1.0 (**Completada y cerrada en producción — `CLOUD-01..07` · PR #17, #19, #62, #88–#105**)

La arquitectura adoptada en [ADR-0003](decisiones/ADR-0003-cloudflare-supabase.md) y [ADR-0004](decisiones/ADR-0004-acceso-solo-google-clave-custodiada.md) es **Cloudflare Free (frontend HTTPS estático desde `dist/`) + Supabase Free (Google Auth, PostgreSQL, Storage privado, Realtime)**.

- **Certificado en `main` (`c42e35c`) y validado bidireccionalmente en producción (18/12/2026):**
  - **Compilación estática (`dist/`):** páginas de producto, `visor-three.js`, `auth-entry.js`, `cloud-entry.js`, `migration-guide.js`, manifiesto PWA e íconos propios sin CDN ni laboratorios ([manifiesto de retiro](MANIFIESTO_RETIRO_LABORATORIOS.md)), publicados en Cloudflare Workers Static Assets con cabeceras de seguridad (`dist/_headers`).
  - **Fase 1 — Contratos y seguridad (PR #62, #88, #89):** SQL ACL gestionado `E.5.6` (`docs/sql/cloud_03_5c3b3d3_http_acl_candidate.sql`), allowlist CORS exacta, descubrimiento `heads`, papelera `deletedAt` cifrada, señal opaca Realtime RLS y ciclo de vida de clave.
  - **Fase 2 — UI productiva de sincronización (PR #90–#92):** sesión Google OAuth (`localStorage`) + clave de 256 bits en RAM en `app/index.html`, orquestador productivo con cola durable, badges, diálogo seguro de resolución de conflictos con copia previa y prueba E2E multi-perfil.
  - **Fase 3 — `CLOUD-04` PWA y migración (PR #93–#94):** PWA instalable con Service Worker estrictamente de shell público (`RF-30`), guía explícita de migración `localhost -> HTTPS` vía backup v4 (`app/migration-guide.js`) y runbook de pausa de Supabase Free ([CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md)).
  - **Fase 4 — Activación Hosted controlada (PR #95–#97):** migración aditiva [`cloud_04_production_enable_candidate.sql`](sql/cloud_04_production_enable_candidate.sql) aplicada sobre Supabase Free, Edge Function con CORS estricto desplegada, gate abierto únicamente en el archivo productivo, rechazo comprobado de 3ª cuenta Google en incógnito, sincronización real + PWA en Safari iPhone y migración real `localhost → HTTPS` completada.
  - **`CLOUD-05` — Acceso sólo Google, auto-sync y lápidas cifradas (PR #98–#100):** custodia opcional de clave por RPC guardada ([`cloud_05_managed_key_custody.sql`](sql/cloud_05_managed_key_custody.sql), [ADR-0004](decisiones/ADR-0004-acceso-solo-google-clave-custodiada.md)), sincronización automática al mutar/reconectar/Realtime/polling liviano, corrección de desbordamiento móvil, propagación cifrada de borrados definitivos (`purgedAt`) y estado visual estable.
  - **`CLOUD-06` — Resiliencia móvil, optimización de fotos y cuota 900 MB (PR #101):** recuperación automática de subidas móviles interrumpidas (`syncing` con lease vencido), optimización opcional de fotos grandes (`optimizeImageForStorage`) y migración SQL aditiva [`cloud_06_quota_900mb_and_lease.sql`](sql/cloud_06_quota_900mb_and_lease.sql) (900 MB + lease 120 s preservando `E.5.6`).
  - **`CLOUD-07` — Perfiles cifrados de pareja, autoría y comentarios en hilo (PR #102–#105):** tabla RLS `public.archive_member_profiles` con nombrado cruzado cifrado ([`cloud_07_member_profiles.sql`](sql/cloud_07_member_profiles.sql), `app/member-profiles.mjs`), autoría cifrada por recuerdo + filtro por autor, comentarios en hilo con auto-merge sin conflicto (`app/sync-comments-merge.mjs`), aislamiento de errores por recuerdo, aceleración de digitalización y `archivito-shell-v8`.
  - **Validación cruzada real completada (18/12/2026):** operación bidireccional verificada en vivo entre cuenta 1 (`owner`, Safari iPhone + PC) y cuenta 2 (`editor`, Android Chrome + PC), subiendo y visualizando recuerdos, comentarios y apodos en ambos sentidos; Issues `#13`–`#16` listos para cierre formal.

Ver detalle de criterios en [Plan de acceso web compartido](PLAN_ACCESO_WEB_COMPARTIDO.md).

---

## Iteración 4 — 0.5A: organización avanzada (**Completada en `main` y producción — PR #107–#111**)

**Entregables verificados**
- **Contrato de dominio y sincronización E2E (PR #107):** módulo puro `app/organization.js` y extensión retrocompatible del manifiesto cifrado v3 (`collections`, `place`, `condition`, `datePrecision`, `dateApprox`, `envelopeId`, `envelopeOrder`) en `archive-v3.js`, `sync-v3-contract.mjs`, `sync-incremental.mjs`, `sync-library-bridge.mjs` y `sync-comments-merge.mjs` sin alterar SQL ni Edge Functions (`tests/test_organization.mjs`, `tests/test_sync_library_bridge.mjs`).
- **Interfaz de colecciones, procedencia y sobres (PR #108):** vista dedicada de **Colecciones** (`RF-22`), campos de procedencia ampliada (`RF-23`), vínculo bidireccional **sobre → carta/recuerdos → hojas** con reordenamiento de hojas y agrupamiento en Biblioteca/Línea del tiempo (`RF-21`), probado en Chromium y Firefox reales (`tests/test_organization_ui.py`).
- **Animación universal de apertura de sobre (PR #109–#111):** controlador puro cancelable `app/envelope-reveal.js` (`tests/test_envelope_reveal.mjs`), muestreo automático del color real del sobre, giro 3D 180° hacia reverso vectorial SVG sin conflictos de profundidad, apertura pausada de solapa, carta emergiendo con pausa de presentación, respeto de `prefers-reduced-motion`, botón `Saltar` y caché PWA `archivito-shell-v12`.

---

## Iteración 5 — 0.5B: lectura y captura avanzada (**Completada en `main` — PR #112–#114**)

**Entregables verificados**
- **Transcripción manual editable por cara y buscable (`RF-27`, PR #112):** campos cifrados E2E `frontTranscript` y `backTranscript` por hoja (máx. 12 000 caracteres/cara) en `archive-v3.js`, `sync-v3-contract.mjs`, `sync-incremental.mjs`, `sync-library-bridge.mjs` (sin re-subida de imágenes al transcribir) y `sync-comments-merge.mjs`; búsqueda integrada en `organization.js` (`buildSearchHaystack`), panel de lectura/edición por cara en el visor de `app/index.html` y pruebas unitarias + E2E (`tests/test_transcripts.mjs`, `tests/test_transcripts_ui.py`).
- **Detección asistida de bordes corregible (`RF-25`, PR #113):** motor local puro `app/edge-detect.js` (`ArchivitoEdgeDetect`: mediana perimetral, mapa de distancia RGB 3×3, umbral de Otsu, componente conexa BFS, envolvente convexa y cuadrilátero de área máxima) integrado en `app/digitalizar.html` con autodetección al cargar, botón «Detectar bordes» y ajuste manual fino siempre habilitado (`tests/test_edge_detect.mjs`, `tests/test_digitalizacion.py`).
- **Captura por cámara y carga en lote móvil (`RF-26`, PR #114):** planificador puro `app/batch-capture.js` (`ArchivitoBatchCapture`), botones `📷 Tomar foto` (`capture="environment"`) y carga en lote (`1 foto = 1 hoja` o `Pares frente + reverso`) en el editor de `app/index.html`, cola multi-hoja con «Enderezar pendientes» automático y guardado atómico v3 en `app/digitalizar.html`, caché PWA `archivito-shell-v15` y pruebas unitarias + E2E (`tests/test_batch_capture.mjs`, `tests/test_batch_capture_ui.py`).

---

## Próxima secuencia sugerida

1. **Evolución opcional (`0.6` / Storage):**
   - OCR manuscrito local opcional con revisión humana, sin enviar contenido a servidores (`RF-28`).
   - Limpieza física (GC) de bloques purgados o backend Cloudflare R2 (10 GB gratis) cuando el uso real lo justifique.
2. **Disciplina continua post-`QA-01`:** mantener en todo nuevo PR el estándar certificado (`A/A/A`, `0` vulnerabilidades/bugs/hotspots, `>= 80 %` cobertura real en New Code y Overall, `0` `NOSONAR` y sin romper los hashes MD5 `E.5.6`).

## Regla de avance

Cada PR debe declarar alcance, evidencias de pruebas, riesgos de pérdida de datos y cambios de esquema. **No hacer merge automático** ni publicar cartas privadas, fotos reales, respaldos o credenciales en el repositorio público.
