# Plan de ejecución — Archivito web compartido y gratuito

**Decisión adoptada:** 22/11/2026 · **Última actualización de estado:** 18/12/2026 (`main` `c42e35c` · cierre formal Cloud 1.0 `CLOUD-01..07`)  
**Stack:** Cloudflare Workers Static Assets Free + Supabase Free  
**Estado actual:** **Cloud 1.0 (`CLOUD-01..07`, PR #88–#105) y saneamiento `QA-01` (PR #67–#87) completados, validados en vivo en ambos dispositivos y cerrados formalmente (18/12/2026):** frontend estático `dist/` publicado en Cloudflare Workers (`archivito-shell-v8`), backend Supabase Free con `E.5.6` (MD5 `d010b597b7cc21cae66b9fa09d01e3d0` intacto), cuota 900 MB, lease 120 s, Realtime RLS, clave custodiada sólo Google ([ADR-0004](decisiones/ADR-0004-acceso-solo-google-clave-custodiada.md)), perfiles cifrados de pareja y comentarios en hilo con auto-merge. Validación física cruzada completada entre cuenta 1 (`owner`, Safari iPhone + PC) y cuenta 2 (`editor`, Android Chrome + PC), tercera cuenta rechazada en incógnito, migración real `localhost → HTTPS` completada vía backup v4 y archivos fixture históricos cerrados.

## Objetivo

Dos personas con sus propias cuentas Google pueden entrar por una **misma URL HTTPS** desde celulares o PC, guardar recuerdos desde cualquier lugar y visualizarlos en biblioteca 2D/3D compartida. Las cartas, fotos y metadatos privados sólo serán legibles por los dos miembros autorizados que posean la clave del archivo.

**Importante:** el entorno productivo HTTPS está activo y verificado bidireccionalmente para ambas cuentas autorizadas (`owner` y `editor`), con rechazo comprobado de terceros y archivos fixture históricos mantenidos cerrados. La biblioteca sigue siendo `local-first` (IndexedDB + respaldos cifrados v4 independientes de la nube).

## Arquitectura

| Componente | Servicio gratuito | Función | Estado (18/12/2026) |
|---|---|---|---|
| Frontend HTTPS | Cloudflare Workers Static Assets | Entregar HTML, CSS y JS empaquetado (`dist/` + `_headers`) | **Activo y validado** (`main` `c42e35c`, cabeceras de seguridad y cero laboratorios verificados en vivo) |
| Identidad | Supabase Auth / Google OAuth | Identificar las dos cuentas | **Activo y validado** (`owner` + `editor` en Safari iOS, Android Chrome y PC) |
| Membresía privada | PostgreSQL + RLS | Autorizar sólo 2 UIDs; un tercero es rechazado | **Activo y validado** (`E.5.6` + Fase 4A + 3ª cuenta rechazada en incógnito + archivos históricos cerrados) |
| Índice de recuerdos | Supabase Postgres | Cargar únicamente metadatos cifrados, referencias y revisiones | **Activo y validado** (`heads`, RPCs `E.5.6`, cuota 900 MB, lease 120 s, lápidas `purgedAt` y auto-merge de comentarios) |
| Fotos y derivados | Supabase Storage | Bucket privado de ciphertext (`archivito-inc-private`); rutas opacas | **Activo y validado** (bucket privado + optimización opcional `optimizeImageForStorage`) |
| Avisos de cambios | Supabase Realtime | Notificar cambios opacos sujetos a autorización | **Activo y validado** (`archive_sync_signals` + `archive_member_profiles` en publicación Realtime RLS) |
| Trabajo offline | IndexedDB + Service Worker PWA | Copias, fotos, cola durable local y shell estático offline | **Activo y validado** (`archivito-shell-v8`, probado en Safari iPhone, Android Chrome y CI) |
| Confidencialidad | Web Crypto | Cifrar **antes** de subir; clave compartida de 256 bits en RAM | **Activo y validado** (`shared-crypto.mjs`, `session-key.mjs` y custodia opcional sólo Google [ADR-0004](decisiones/ADR-0004-acceso-solo-google-clave-custodiada.md)) |
| Perfiles y comentarios | PostgreSQL RLS + manifiesto cifrado | Apodos cruzados cifrados (`owner ↔ editor`), autoría y comentarios en hilo | **Activo y validado** (`CLOUD-07`, PR #102–#105, verificado en vivo en ambos dispositivos) |
| Recuperación y migración | Backup cifrado v4 + guía `localhost -> HTTPS` | Exportación/restauración independiente de la nube y recuperación ante pausa de Supabase | **Validado en producción** (migración real `localhost → HTTPS` completada el 12/12/2026) |

Ver [ADR-0003](decisiones/ADR-0003-cloudflare-supabase.md) y [ADR-0004](decisiones/ADR-0004-acceso-solo-google-clave-custodiada.md). La anterior [ADR-0002 Firebase](decisiones/ADR-0002-acceso-web-compartido.md) queda sustituida.

## Fases con criterios de aceptación

### 0 — Preservación 0.4A.1 y 0.4A.2 (**Completada en `main` — PR #18, #62, #63 · Issue #4 cerrado**)

- [x] Validar en CI el cifrado de respaldo v4: AES-GCM, derivación de clave PBKDF2 600k y manifiesto SHA-256 (`tests/test_backup_v4.py`).
- [x] Restaurar backup cifrado en **un perfil distinto** (Chromium y Firefox reales), sin eliminar ni modificar originales.
- [x] Rechazar contraseña incorrecta, archivo manipulado y IDs ya existentes sin escritura parcial; vista previa y políticas explícitas (`abort`/`skip`/`duplicate`/`replace`, PR #63).
- [x] Diagnóstico de cuota, persistencia, último respaldo v4 y advertencias de recuperación (PR #63).
- [x] Aclarar que este backup **no implementa** cifrado remoto de extremo a extremo ni sincronización.

### 1 — CLOUD-01: empaquetado web, Google Auth y autorización (**Completada y validada — Issue #13**)

- [x] Compilar la aplicación en un directorio estático `dist/` con Three.js **empaquetado**: no publicar `node_modules` ni laboratorios (`scripts/build-pages.mjs`, PR #19, #62, #90–#93).
- [x] Probar la compilación en CI sin despliegue automático (`.github/workflows/pages-build.yml`, `tests/test_pages_build.mjs`).
- [x] Definir migración SQL revisada con RLS, bucket privado, allowlist CORS exacta y puentes `SECURITY DEFINER` sin superuser (`docs/sql/cloud_03_5c3b3d3_http_acl_candidate.sql`, `E.5.6`, PR #62, #88, #95) y ejecutar pruebas **negativas** locales.
- [x] Desplegar el frontend HTTPS en Cloudflare Workers Static Assets Free y conectar el proyecto Supabase Free (12/12/2026).
- [x] Habilitar Google OAuth en Supabase Hosted y configurar callbacks/redirects exactos de HTTPS.
- [x] Establecer un único archivo productivo y **dos** miembros identificados por `auth.users.id` en producción (sin escribir emails/UIDs en Git; archivos históricos mantenidos cerrados).
- [x] Aplicar la migración revisada `E.5.6` + Realtime + Fase 4A en Supabase Hosted y verificar rechazo de anónimo (`401`), origen CORS ajeno (`403`) y tercera cuenta Google en incógnito.

**Criterio de salida:** cumplido — ambas cuentas (`owner` y `editor`) inician sesión en la URL HTTPS; tercera cuenta y anónimos quedan rechazados por API y RLS.

### 2 — CLOUD-02: clave del archivo y cifrado en navegador (**Completada y validada — Issue #14**)

- [x] Implementar y certificar en pruebas el cifrado cliente autenticado (AES-GCM, contexto autenticado, derivación no exportable, `shared-crypto.mjs`, `tests/test_shared_crypto.mjs`, `tests/test_session_key.mjs`).
- [x] Cifrar en el contrato **originales, derivados, título, notas, fechas, etiquetas, remitente, destinatario, papelera (`deletedAt`), lápidas (`purgedAt`), autoría y comentarios** antes de salir del navegador (`tests/test_sync_v3_contract.mjs`, `tests/test_sync_incremental.mjs`, PR #89, #100, #103–#104).
- [x] Integrar el flujo de alta, sesión Google OAuth, desbloqueo/rotación en RAM y custodia opcional sólo Google ([ADR-0004](decisiones/ADR-0004-acceso-solo-google-clave-custodiada.md), PR #89, #90, #98).
- [x] Documentar de cara al usuario final qué metadatos operativos no se pueden ocultar al proveedor (cuentas, tamaños, tiempos y nombres opacos) ([PRIVACIDAD_Y_PRESERVACION.md](PRIVACIDAD_Y_PRESERVACION.md) y [CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md)).
- [x] Generar clave de 256 bits en producción, registrar huella SHA-256 y verificar desbloqueo en RAM (`owner`, 12/12/2026).
- [x] Confirmar desbloqueo y descifrado con la **cuenta 2 (`editor`)** en su dispositivo Android Chrome y en PC (18/12/2026).

**Criterio de salida:** cumplido — ambos usuarios autorizados desbloquean y descifran recuerdos en sus dispositivos; Postgres y Storage sólo reciben ciphertext.

### 3 — CLOUD-03: sincronización local-first (**Completada y validada — Issue #15**)

- [x] Especificar y certificar en tests locales/CI el protocolo incremental (reutilización de assets inmutables, descubrimiento `heads`, CAS, idempotencia, leases/fencing, retención/aprobación y pruebas contra stack local de Supabase en PR #62, #88, #89, #95, #101).
- [x] Generaciones locales monotónicas en IndexedDB (`app/local-generation.js`) integradas con biblioteca, captura y backup v4 (PR #62).
- [x] Conectar repositorios local/remoto, cola persistente de operaciones, recuperación automática de leases vencidos y reintentos aislados por recuerdo en la interfaz principal (`app/index.html`, `app/cloud-entry.js`, PR #91, #99, #101, #105).
- [x] Mostrar estados reales y estables en UI (`Sólo local`, `Pendiente`, `Sincronizando`, `Sincronizado`, `Conflicto`) con diálogo seguro de resolución y auto-merge de comentarios sin conflicto (PR #91, #92, #100, #104).
- [x] Descargar cambios remotos (pull / señal opaca Realtime / polling liviano) y propagar borrados definitivos (`purgedAt`) sin recargar manualmente (PR #89, #91, #99, #100).
- [x] Probar extremo a extremo dos perfiles de navegador simultáneos, reconexión tras caída de red, borrado, perfiles/comentarios y resolución de conflictos en CI (`tests/test_cloud_sync_ui.py`, `tests/test_couple_social_ui.py`, PR #92, #104).
- [x] Confirmar sincronización bidireccional en vivo entre cuenta 1 (`owner`, Safari iPhone + PC) y **cuenta 2 (`editor`, Android Chrome + PC)** con operaciones confirmadas de ambos roles en producción (18/12/2026).

**Criterio de salida:** cumplido — ambos usuarios suben, ven, editan, comentan y borran recuerdos bidireccionalmente desde distintos dispositivos; un tercero no accede ni descifra contenido.

### 4 — CLOUD-04: móvil/PWA y migración de recuerdos (**Completada y validada — Issue #16**)

- [x] Manifest (`app/manifest.webmanifest`), íconos propios sin CDN y Service Worker con caché estrictamente de shell público para instalar y operar offline desde pantalla de inicio (`RF-30`, `app/sw-policy.js`, `app/sw.js` `archivito-shell-v8`, `app/pwa-register.js`, `tests/test_pwa_sw.mjs`, `tests/test_pwa_offline.py`, PR #93, #99–#105).
- [x] Integrar captura, soporte EXIF / formatos móviles (`RF-19`, PR #64) y optimización opcional de fotografías grandes (`optimizeImageForStorage`, PR #101).
- [x] Flujo guiado de migración **explícita** desde `localhost:8000` a HTTPS vía respaldo cifrado v4 sin compartir IndexedDB (`app/migration-guide.js`, `app/respaldo-v4.html`, PR #94) — **ejecutado y validado exitosamente en producción (12/12/2026)**.
- [x] Documentar procedimiento de migración HTTPS, activación Fase 4 y restauración tras pausa del proyecto Free de Supabase ([CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md), [CLOUD_04_FASE4_ACTIVACION_HOSTED.md](CLOUD_04_FASE4_ACTIVACION_HOSTED.md)).
- [x] Validar físicamente en **Safari iPhone**, **Chrome Android** y escritorio sobre la URL HTTPS publicada (12/12/2026 y 18/12/2026).

**Criterio de salida:** cumplido — ambos usan Archivito desde celular (Safari iOS y Android Chrome) y PC sobre la misma biblioteca compartida, con migración v4 verificada y resiliencia offline.

### 5 — Extensiones operativas Cloud 1.0 (`CLOUD-05`, `CLOUD-06`, `CLOUD-07`) (**Completadas y activas en producción — PR #98–#105**)

- [x] **`CLOUD-05` (PR #98–#100):** custodia opcional de clave para acceso sólo con Google ([`cloud_05_managed_key_custody.sql`](sql/cloud_05_managed_key_custody.sql), [ADR-0004](decisiones/ADR-0004-acceso-solo-google-clave-custodiada.md)), auto-sync en vivo, layout móvil sin desbordamiento horizontal, lápidas cifradas de borrado definitivo (`purgedAt`) e indicador de estado estable.
- [x] **`CLOUD-06` (PR #101):** recuperación automática de subidas móviles varadas en `syncing`, optimización opcional de fotos grandes (`optimizeImageForStorage`) y ampliación SQL a **900 MB + lease de 120 s** ([`cloud_06_quota_900mb_and_lease.sql`](sql/cloud_06_quota_900mb_and_lease.sql), aplicado y verificado en producción).
- [x] **`CLOUD-07` (PR #102–#105):** perfiles de pareja cifrados con nombrado cruzado ([`cloud_07_member_profiles.sql`](sql/cloud_07_member_profiles.sql), `app/member-profiles.mjs`), autoría cifrada y filtro por autor, comentarios cifrados en hilo con auto-merge (`app/sync-comments-merge.mjs`), aislamiento de errores por recuerdo y aceleración de digitalizaciones.

## Modelo de permisos

- Supabase Auth permite iniciar sesión con Google: eso sólo prueba identidad.
- `archive_members` establece pertenencia y rol `owner` o `editor`; **ningún cliente puede autoañadirse**.
- Policies RLS limitan `archives`, `archive_members`, `archive_sync_signals`, `archive_member_profiles` y tablas de sincronización a miembros autorizados; el acceso de escritura/lectura pasa por los puentes privados `E.5.6` sin otorgar privilegios de superusuario.
- Policies de `storage.objects` limitan las rutas al archivo autorizado y el bucket es privado.
- **NUNCA** usar `service_role`, Google OAuth Client Secret ni claves de archivo dentro de páginas publicadas.

## Condiciones económicas

El objetivo es **USD 0**, no una promesa de disponibilidad o capacidad ilimitada. En el plan gratuito Supabase Free incluye aprox. 500 MB de base, 1 GB de Storage (cuota interna fijada en 900 MB con margen de seguridad) y 5 GB de salida no cacheada (con posible pausa por inactividad); Cloudflare Free tiene límites mensuales de compilaciones. Vigilar cuotas y **no activar servicios pagos automáticamente**.

## Gestión del repositorio

- La rama `main` y los recuerdos reales no se modifican sin PR revisado y autorización explícita del propietario.
- No subir fotos reales, backups privados, emails, UIDs reales, secretos o credenciales al repositorio público.
- Un PR técnico por corte, con fixtures sintéticos, CI verde y SonarCloud A/A/A antes de cada merge.

## Dependencias

- [Issue #4](https://github.com/leandrito369/archivito/issues/4): backup cifrado v4 y conflictos (**cerrado** — PR #18 y #63).
- [Issue #13](https://github.com/leandrito369/archivito/issues/13): Hosting HTTPS + Google OAuth + RLS (**completado y verificado en vivo** — PR #19, #62, #88–#90, #95–#98).
- [Issue #14](https://github.com/leandrito369/archivito/issues/14): clave y cifrado cliente en UI (**completado y verificado en vivo** — PR #62, #89–#90, #95, #98, #100, #102–#104).
- [Issue #15](https://github.com/leandrito369/archivito/issues/15): sincronización bidireccional en UI (**completado y verificado bidireccionalmente en vivo** — PR #88–#92, #95, #98–#105).
- [Issue #16](https://github.com/leandrito369/archivito/issues/16): PWA y migración desde localhost (**completado y verificado en Safari iOS, Android Chrome y PC** — PR #64, #93–#94, #99–#105).

## Referencias

- [ADR-0003 — Cloudflare + Supabase](decisiones/ADR-0003-cloudflare-supabase.md)
- [ADR-0004 — Acceso sólo Google con clave custodiada](decisiones/ADR-0004-acceso-solo-google-clave-custodiada.md)
- [Fase 4 — Runbook de activación Hosted controlada (Cloudflare + Supabase Free)](CLOUD_04_FASE4_ACTIVACION_HOSTED.md)
- [Migración localhost -> HTTPS y recuperación tras pausa de Supabase Free](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md)
- Cloudflare Pages: https://developers.cloudflare.com/pages/get-started/git-integration/
- Configuración de compilación: https://developers.cloudflare.com/pages/configuration/build-configuration/
- Supabase Free: https://supabase.com/pricing
- Google Auth: https://supabase.com/docs/guides/auth/social-sign-in/auth-google
- RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Storage: https://supabase.com/docs/guides/storage/security/access-control

**Cloud 1.0 (`CLOUD-01..07`) quedó formalmente cerrado y verificado bidireccionalmente en producción el 18/12/2026.**
