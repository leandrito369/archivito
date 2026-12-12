# Plan de ejecución — Archivito web compartido y gratuito

**Decisión adoptada:** 22/11/2026 · **Última actualización de estado:** 12/12/2026 (`main` `c7b4aa1` + `CLOUD-04` Fase 3 PR 2)  
**Stack:** Cloudflare Pages Free + Supabase Free  
**Estado actual:** Fase 0 (`0.4A.1` + `0.4A.2`), preservación `0.4B`, saneamiento **`QA-01` (PR #67–#87)**, **Fases 1 y 2 en código/UI (PR #88–#92)** y **Fase 3 (`CLOUD-04`: PWA + Service Worker seguro en PR #93 + guía explícita de migración `localhost -> HTTPS` y runbook de pausa de Supabase Free)** **completados en repositorio** (`main` `c7b4aa1`, SonarCloud `A/A/A`, `92,1 %` cobertura global); **pendiente (Fase 4 — activación Hosted controlada):** provisionar/reactivar Cloudflare Pages + Supabase Free Hosted, aplicar SQL `E.5.6`, configurar Google OAuth y 2 UIDs autorizados, y validar físicamente en iOS/Android.

## Objetivo

Dos personas con sus propias cuentas Google pueden entrar por una **misma URL HTTPS** desde celulares o PC, guardar recuerdos desde cualquier lugar y visualizarlos en biblioteca 2D/3D compartida. Las cartas, fotos y metadatos privados sólo serán legibles por los dos miembros autorizados que posean la clave del archivo.

**Importante:** el código productivo de sesión Google OAuth, clave compartida en RAM, orquestador incremental con badges y diálogo de conflictos (`app/cloud-entry.js`, `app/index.html`, `app/acceso.html`) y la PWA con migración guiada (`app/sw.js`, `app/migration-guide.js`) ya están implementados y probados en el repositorio, pero **todavía no hay despliegue productivo activo ni entorno Hosted conectado** (despliegues automáticos de Cloudflare desactivados y gate remoto `hard-closed`).

## Arquitectura

| Componente | Servicio gratuito | Función | Estado (12/12/2026) |
|---|---|---|---|
| Frontend HTTPS | Cloudflare Pages | Entregar HTML, CSS y JS empaquetado (Three.js, `auth-entry.js`, `cloud-entry.js` y PWA en `dist/`) | Build `dist/` (`30` archivos) verificado en CI (PR #19, #62, #90–#93); sin despliegue automático |
| Identidad | Supabase Auth / Google OAuth | Identificar las dos cuentas | `acceso.html`, `auth-return.js`, `auth-entry.js` y panel de sesión en `index.html` (PR #90); sin OAuth Hosted conectado |
| Membresía privada | PostgreSQL + RLS | Autorizar sólo 2 UIDs; un tercero es rechazado | SQL ACL gestionado `E.5.6` + señal opaca Realtime RLS certificados en stack local (PR #62, #89); sin aplicar en Hosted |
| Índice de recuerdos | Supabase Postgres | Cargar únicamente metadatos cifrados, referencias y revisiones | Contratos, `heads` y RPCs `E.5.6` + orquestador UI certificados en CI (PR #62, #88, #91–#92); sin Hosted activo |
| Fotos y derivados | Supabase Storage | Bucket privado de ciphertext; rutas de assets opacas | Policies y pruebas negativas certificadas en local; sin bucket Hosted activo |
| Avisos de cambios | Supabase Realtime | Notificar cambios opacos sujetos a autorización | Canal opaco RLS (`cloud_03_5c3b4_realtime_signal_candidate.sql`) + integración en `cloud-entry.js` certificados en CI (PR #89, #91); sin Hosted activo |
| Trabajo offline | IndexedDB + Service Worker PWA | Copias, fotos, cola durable local y shell estático offline | IndexedDB + `local-generation.js` + cola durable en `cloud-entry.js` + PWA/SW shell-only (PR #62, #91, #93) |
| Confidencialidad | Web Crypto | Cifrar **antes** de subir; clave compartida de 256 bits en RAM | `shared-crypto.mjs`, `session-key.mjs` y panel de desbloqueo/ciclo de vida en UI (PR #89, #90) |
| Recuperación y migración | Backup cifrado v4 + guía `localhost -> HTTPS` | Exportación/restauración independiente de la nube y recuperación ante pausa de Supabase | **Completado** (PR #18, #63 + `app/migration-guide.js` y [CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md)) |

Ver [ADR-0003](decisiones/ADR-0003-cloudflare-supabase.md). La anterior [ADR-0002 Firebase](decisiones/ADR-0002-acceso-web-compartido.md) queda sustituida.

## Fases con criterios de aceptación

### 0 — Preservación 0.4A.1 y 0.4A.2 (**Completada en `main` — PR #18, #62, #63 · Issue #4 cerrado**)

- [x] Validar en CI el cifrado de respaldo v4: AES-GCM, derivación de clave PBKDF2 600k y manifiesto SHA-256 (`tests/test_backup_v4.py`).
- [x] Restaurar backup cifrado en **un perfil distinto** (Chromium y Firefox reales), sin eliminar ni modificar originales.
- [x] Rechazar contraseña incorrecta, archivo manipulado y IDs ya existentes sin escritura parcial; vista previa y políticas explícitas (`abort`/`skip`/`duplicate`/`replace`, PR #63).
- [x] Diagnóstico de cuota, persistencia, último respaldo v4 y advertencias de recuperación (PR #63).
- [x] Aclarar que este backup **no implementa** cifrado remoto de extremo a extremo ni sincronización.

### 1 — CLOUD-01: empaquetado web, Google Auth y autorización (**Código listo en `main`, Hosted pendiente — Issue #13 abierto**)

- [x] Compilar la aplicación en un directorio estático `dist/` con Three.js **empaquetado**: no publicar `node_modules` ni laboratorios (`scripts/build-pages.mjs`, PR #19, #62, #90–#93).
- [x] Probar la compilación en CI sin despliegue automático (`.github/workflows/pages-build.yml`, `tests/test_pages_build.mjs`).
- [x] Definir migración SQL revisada con RLS, bucket privado, allowlist CORS exacta y puentes `SECURITY DEFINER` sin superuser (`docs/sql/cloud_03_5c3b3d3_http_acl_candidate.sql`, `E.5.6`, PR #62, #88) y ejecutar pruebas **negativas** locales (tercero autenticado y anónimo denegados).
- [ ] Crear/vincular **proyectos propios** Cloudflare Pages y Supabase Hosted en los planes Free, cuando el propietario decida activarlos.
- [ ] Habilitar Google OAuth en Supabase Hosted y configurar callbacks/redirects exactos de Pages y localhost.
- [ ] Establecer un único `archive_id` y **dos** miembros identificados por `auth.users.id` en producción, sin escribir emails/UIDs en Git.
- [ ] Aplicar la migración revisada `E.5.6` en Supabase Hosted y repetir pruebas negativas sobre el entorno real.

**Criterio de salida:** ambas cuentas entran en la URL HTTPS, pero un tercero no puede acceder a la base ni a Storage aunque conozca la URL y la publishable key.

### 2 — CLOUD-02: clave del archivo y cifrado en navegador (**Código/UI en `main`, validación Hosted pendiente — Issue #14 abierto**)

- [x] Implementar y certificar en pruebas el cifrado cliente autenticado (AES-GCM, contexto autenticado, derivación no exportable, `shared-crypto.mjs`, `tests/test_shared_crypto.mjs`, `tests/test_session_key.mjs`).
- [x] Cifrar en el contrato **originales, derivados, título, notas, fechas, etiquetas, remitente y destinatario** (incluyendo `deletedAt` en papelera) antes de salir del navegador (`tests/test_sync_v3_contract.mjs`, `tests/test_sync_incremental.mjs`, PR #89).
- [x] Integrar el flujo de alta, sesión Google OAuth y desbloqueo/rotación en RAM de la clave de 256 bits en la interfaz de usuario (`app/acceso.html`, `app/index.html`, `app/cloud-entry.js`, PR #89 y #90).
- [x] Documentar de cara al usuario final qué metadatos operativos no se pueden ocultar al proveedor (cuentas, tamaños, tiempos y nombres opacos) ([PRIVACIDAD_Y_PRESERVACION.md](PRIVACIDAD_Y_PRESERVACION.md) y [CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md)).
- [ ] Validar extremo a extremo con las dos cuentas reales sobre entorno Hosted desplegado (Fase 4).

**Criterio de salida:** dos usuarios autorizados desbloquean y descifran una carta sintética desde la UI en dos dispositivos; el servidor no dispone del texto ni de las fotos descifradas.

### 3 — CLOUD-03: sincronización local-first (**Código/UI y E2E en `main`, Hosted pendiente — Issue #15 abierto**)

- [x] Especificar y certificar en tests locales/CI el protocolo incremental (reutilización de assets inmutables, descubrimiento `heads`, CAS, idempotencia, leases/fencing, retención/aprobación y pruebas contra stack local de Supabase en PR #62, #88, #89).
- [x] Generaciones locales monotónicas en IndexedDB (`app/local-generation.js`) integradas con biblioteca, captura y backup v4 (PR #62).
- [x] Conectar repositorios local/remoto, cola persistente de operaciones y reintentos en la interfaz principal (`app/index.html`, `app/cloud-entry.js`, PR #91).
- [x] Mostrar estados reales en UI (`Sólo local`, `Pendiente`, `Sincronizando`, `Sincronizado`, `Conflicto`) con diálogo seguro de resolución y copia recuperable antes de sobrescribir (PR #91 y #92).
- [x] Descargar cambios remotos (pull / señal opaca Realtime) y descifrarlos localmente sin recargar manualmente (PR #89 y #91).
- [x] Probar extremo a extremo dos perfiles de navegador simultáneos, reconexión tras caída de red, borrado y resolución de conflictos en CI (`tests/test_cloud_conflict_e2e.py`, PR #92).
- [ ] Repetir prueba de humo controlada entre dos cuentas reales tras activar el entorno Hosted (Fase 4).

**Criterio de salida:** usuario A sube un recuerdo sintético con frente/reverso desde la app y B lo ve; B sube otro y A lo ve; un tercero no tiene acceso por API ni descifra contenido.

### 4 — CLOUD-04: móvil/PWA y migración de recuerdos (**Código y runbook completos, QA físico móvil pendiente — Issue #16 abierto**)

- [x] Manifest (`app/manifest.webmanifest`), íconos propios sin CDN y Service Worker con caché estrictamente de shell público para instalar y operar offline desde pantalla de inicio (`RF-30`, `app/sw-policy.js`, `app/sw.js`, `app/pwa-register.js`, `tests/test_pwa_sw.mjs`, `tests/test_pwa_offline.py`, PR #93).
- [x] Integrar captura y soporte de orientación EXIF / formatos móviles (`RF-19` completado en `main`, PR #64).
- [x] Flujo guiado de migración **explícita** desde `localhost:8000` a `https://<nombre>.pages.dev` vía respaldo cifrado v4 sin compartir IndexedDB (`app/migration-guide.js`, `app/respaldo-v4.html`, `tests/test_migration_guide.mjs`, `tests/test_migration_guide.py`).
- [x] Documentar procedimiento de migración HTTPS y restauración tras pausa del proyecto Free de Supabase (< 90 días y reconstrucción > 90 días) ([CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md)).
- [ ] Validar físicamente en Safari iPhone, Chrome Android y Firefox/Chrome escritorio tras publicar la URL HTTPS en Fase 4 (ver matriz en [CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md)).

**Criterio de salida:** ambos pueden usar Archivito desde celular o PC; una desconexión deja operaciones pendientes, no falsamente completadas.

## Modelo de permisos

- Supabase Auth permite iniciar sesión con Google: eso sólo prueba identidad.
- `archive_members` establece pertenencia y rol `owner` o `editor`; **ningún cliente puede autoañadirse**.
- Policies RLS limitan `archives`, `archive_members` y tablas de sincronización a miembros autorizados; el acceso de escritura/lectura pasa por los puentes privados `E.5.6` sin otorgar privilegios de superusuario.
- Policies de `storage.objects` limitan las rutas al archivo autorizado y el bucket es privado.
- **NUNCA** usar `service_role`, Google OAuth Client Secret ni claves de archivo dentro de páginas publicadas.

## Condiciones económicas

El objetivo es **USD 0**, no una promesa de disponibilidad o capacidad ilimitada. En el plan gratuito Supabase Free incluye aprox. 500 MB de base, 1 GB de Storage y 5 GB de salida no cacheada (con posible pausa por inactividad); Cloudflare Pages Free tiene límites mensuales de compilaciones. Vigilar cuotas y **no activar servicios pagos automáticamente**.

## Gestión del repositorio

- La rama `main` y los recuerdos reales no se modifican sin PR revisado y autorización explícita del propietario.
- No subir fotos reales, backups privados, emails, UIDs reales, secretos o credenciales al repositorio público.
- Un PR técnico por corte, con fixtures sintéticos, CI verde y SonarCloud A/A/A antes de cada merge.

## Dependencias

- [Issue #4](https://github.com/leandrito369/archivito/issues/4): backup cifrado v4 y conflictos (**cerrado** — PR #18 y #63).
- [Issue #13](https://github.com/leandrito369/archivito/issues/13): Hosting Cloudflare Pages + Google OAuth + RLS (abierto — pendiente activación Hosted).
- [Issue #14](https://github.com/leandrito369/archivito/issues/14): clave y cifrado cliente en UI (abierto — código/UI en `main` PR #89–#90; falta verificación Hosted).
- [Issue #15](https://github.com/leandrito369/archivito/issues/15): sincronización bidireccional en UI (abierto — código/UI y E2E en `main` PR #88–#92; falta verificación Hosted).
- [Issue #16](https://github.com/leandrito369/archivito/issues/16): PWA y migración desde localhost (abierto — PWA en `main` PR #93 + migración guiada/runbook; falta QA físico móvil sobre HTTPS).

## Referencias

- [Fase 4 — Runbook de activación Hosted controlada (Cloudflare Pages + Supabase Free)](CLOUD_04_FASE4_ACTIVACION_HOSTED.md)
- [Migración localhost -> HTTPS y recuperación tras pausa de Supabase Free](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md)
- Cloudflare Pages: https://developers.cloudflare.com/pages/get-started/git-integration/
- Configuración de compilación: https://developers.cloudflare.com/pages/configuration/build-configuration/
- Supabase Free: https://supabase.com/pricing
- Google Auth: https://supabase.com/docs/guides/auth/social-sign-in/auth-google
- RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Storage: https://supabase.com/docs/guides/storage/security/access-control

**Este plan distingue explícitamente entre código certificado en `main` y servicios Hosted aún no activados.**
