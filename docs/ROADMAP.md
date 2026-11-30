# Hoja de ruta y plan de ejecución — Archivito

**Línea base:** 2026-11-22 · **Última actualización de estado:** 2026-11-29.  
Los estados expresan sólo avances comprobados en este repositorio, pruebas automatizadas en CI o validaciones manuales explícitamente confirmadas.

> **Actualización de estado (29/11/2026):**
> - **En `main`:** Iteración 0 (`0.2`, PR #5–#6), Iteración 1 (`0.3A`, PR #7–#9, Issue #2 cerrado), Iteración 2 (`0.3B.1` visor Three.js, PR #11, Issue #3 cerrado), Iteración 3 — preservación (`0.4A.1` respaldo cifrado v4 en PR #18 y `0.4A.2` vista previa/conflictos/cuota en PR #63, Issue #4 cerrado) y la base técnica Cloud (`ADR-0003` PR #17, build Pages `dist/` PR #19 y consolidación `E.5.6` + retiro de laboratorios + SonarCloud A/A/A en PR #62).
> - **En PR abierto (pendiente de merge):** `0.4B` — soporte de imágenes móviles (`RF-19`: orientación EXIF `1..8` sin alterar originales y detección HEIC/HEIF por *magic bytes*) en [PR #64](https://github.com/leandrito369/archivito/pull/64), con CI y SonarCloud en verde.
> - **Pendiente:** integrar la sincronización cifrada en la UI de la biblioteca y habilitar despliegue controlado en Cloudflare Pages + Supabase Hosted (cuando el propietario lo decida), además de mejoras locales (`RF-14` hashes persistidos en IndexedDB, `RF-24` papelera recuperable, `RF-29` duplicados por hash, `0.5A` colecciones/sobres y PWA).
>
> El detalle completo de requisitos, brechas y próximos cortes está en [Mapa funcional y prioridades](MAPA_FUNCIONAL_Y_PRIORIDADES.md) y [Plan de acceso web compartido](PLAN_ACCESO_WEB_COMPARTIDO.md).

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

## Iteración 3 — 0.4: preservación (**0.4A.1 y 0.4A.2 en `main` — PR #18, #62, #63 · Issue #4 cerrado; 0.4B en curso**)

**Entregables verificados en `main`**
- **0.4A.1 (PR #18):** respaldo cifrado autenticado **v4** (PBKDF2 600k + AES-GCM-256 + manifiesto SHA-256 de originales y derivados), probado en Chromium y Firefox reales (`app/respaldo-v4.html`, `app/crypto-v4.js`, `app/backup-v4.js`, `tests/test_backup_v4.py`).
- **Interoperabilidad (PR #62):** `backup-v4` sella `ArchivitoLocalGeneration` al restaurar.
- **0.4A.2 (PR #63):** vista previa de importación sin escrituras, políticas explícitas ante conflictos de ID (`abort`, `skip`, `duplicate`, `replace`), bloqueo preventivo si excede cuota libre y panel de diagnóstico local de cuota/persistencia/último respaldo (`app/backup-plan.js`, `tests/test_backup_plan.mjs`).

**En revisión / pendiente dentro de 0.4B**
- **Orientación EXIF móvil y detección HEIC/HEIF (`RF-19`):** implementado en [PR #64](https://github.com/leandrito369/archivito/pull/64) (CI y SonarCloud verdes, pendiente de merge).
- **Complementos pendientes de 0.4B:** persistencia de SHA-256 por original en IndexedDB (`RF-14`), detección de duplicados por hash (`RF-29`), papelera / borrado recuperable (`RF-24`) y eventual separación física de stores con migración reversible (`RF-17`).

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

1. **Cerrar PR #64 (`0.4B` — EXIF móvil y formatos)** tras confirmación final y autorización de merge.
2. **Elegir el siguiente bloque principal:**
   - **Línea local (0.4B complemento / 0.5A):** papelera recuperable (`RF-24`) + SHA-256 persistido y detector de duplicados (`RF-14`/`RF-29`), seguido de PWA offline (`RF-30`) y colecciones/sobres (`RF-21`/`RF-22`).
   - **Línea compartida (`CLOUD-02` / `CLOUD-03`, Issues #14 y #15):** conectar el motor incremental certificado `E.5.6` con la UI de la biblioteca, antes de habilitar despliegue Hosted (`CLOUD-01`, Issue #13) y migración/PWA (`CLOUD-04`, Issue #16).

## Regla de avance

Cada PR debe declarar alcance, evidencias de pruebas, riesgos de pérdida de datos y cambios de esquema. **No hacer merge automático** ni publicar cartas privadas, fotos reales, respaldos o credenciales en el repositorio público.
