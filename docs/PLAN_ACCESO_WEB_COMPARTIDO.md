# Plan de ejecución — Archivito web compartido y gratuito

**Decisión adoptada:** 22/11/2026 · **Última actualización de estado:** 12/12/2026 (`main` `a167c6e` + cierre Fase 4)  
**Stack:** Cloudflare Workers Static Assets Free + Supabase Free  
**Estado actual:** Fases 0–3, saneamiento **`QA-01` (PR #67–#87)** y **Fase 4 (activación Hosted controlada, PR #95–#96)** **completadas y operativas en producción HTTPS** (12/12/2026): frontend estático `dist/` publicado en Cloudflare, backend Supabase Free con `E.5.6` + Realtime RLS + Fase 4A + Edge Function con CORS exacto, Google OAuth + clave de 256 bits en RAM verificados (`owner`), 3ª cuenta Google rechazada en incógnito, sincronización real y PWA validados en Safari iPhone, y migración real `localhost → HTTPS` completada vía backup v4. **Único pendiente manual:** confirmar ingreso y edición bidireccional desde la **cuenta 2 (`editor`)** *(y Chrome Android si aplica)*.

## Objetivo

Dos personas con sus propias cuentas Google pueden entrar por una **misma URL HTTPS** desde celulares o PC, guardar recuerdos desde cualquier lugar y visualizarlos en biblioteca 2D/3D compartida. Las cartas, fotos y metadatos privados sólo serán legibles por los dos miembros autorizados que posean la clave del archivo.

**Importante:** el entorno productivo HTTPS está activo y verificado para la cuenta propietaria (`owner`), con rechazo comprobado de terceros y archivo fixture histórico mantenido cerrado. La biblioteca sigue siendo `local-first` (IndexedDB + respaldos cifrados v4 independientes de la nube).

## Arquitectura

| Componente | Servicio gratuito | Función | Estado (12/12/2026) |
|---|---|---|---|
| Frontend HTTPS | Cloudflare Workers Static Assets | Entregar HTML, CSS y JS empaquetado (`dist/`, `30` archivos + `_headers`) | **Activo en producción** (`main` `a167c6e`, cabeceras de seguridad y cero laboratorios verificados en vivo) |
| Identidad | Supabase Auth / Google OAuth | Identificar las dos cuentas | **Activo en producción** (`acceso.html`, `auth-return.js`, `auth-entry.js` y panel en `index.html`) |
| Membresía privada | PostgreSQL + RLS | Autorizar sólo 2 UIDs; un tercero es rechazado | **Activo en producción** (`E.5.6` + Fase 4A + 3ª cuenta rechazada en incógnito) |
| Índice de recuerdos | Supabase Postgres | Cargar únicamente metadatos cifrados, referencias y revisiones | **Activo en producción** (`heads`, RPCs `E.5.6` + orquestador UI + Edge Function con CORS exacto) |
| Fotos y derivados | Supabase Storage | Bucket privado de ciphertext (`archivito-inc-private`); rutas opacas | **Activo en producción** (bucket privado verificado) |
| Avisos de cambios | Supabase Realtime | Notificar cambios opacos sujetos a autorización | **Activo en producción** (`cloud_03_5c3b4_realtime_signal_candidate.sql` + `cloud-entry.js`) |
| Trabajo offline | IndexedDB + Service Worker PWA | Copias, fotos, cola durable local y shell estático offline | **Activo en producción** (`archivito-shell-v2`, validado en Safari iPhone y CI) |
| Confidencialidad | Web Crypto | Cifrar **antes** de subir; clave compartida de 256 bits en RAM | **Activo en producción** (`shared-crypto.mjs`, `session-key.mjs`, desbloqueo verificado) |
| Recuperación y migración | Backup cifrado v4 + guía `localhost -> HTTPS` | Exportación/restauración independiente de la nube y recuperación ante pausa de Supabase | **Validado en producción** (migración real `localhost → HTTPS` completada el 12/12/2026) |

Ver [ADR-0003](decisiones/ADR-0003-cloudflare-supabase.md). La anterior [ADR-0002 Firebase](decisiones/ADR-0002-acceso-web-compartido.md) queda sustituida.

## Fases con criterios de aceptación

### 0 — Preservación 0.4A.1 y 0.4A.2 (**Completada en `main` — PR #18, #62, #63 · Issue #4 cerrado**)

- [x] Validar en CI el cifrado de respaldo v4: AES-GCM, derivación de clave PBKDF2 600k y manifiesto SHA-256 (`tests/test_backup_v4.py`).
- [x] Restaurar backup cifrado en **un perfil distinto** (Chromium y Firefox reales), sin eliminar ni modificar originales.
- [x] Rechazar contraseña incorrecta, archivo manipulado y IDs ya existentes sin escritura parcial; vista previa y políticas explícitas (`abort`/`skip`/`duplicate`/`replace`, PR #63).
- [x] Diagnóstico de cuota, persistencia, último respaldo v4 y advertencias de recuperación (PR #63).
- [x] Aclarar que este backup **no implementa** cifrado remoto de extremo a extremo ni sincronización.

### 1 — CLOUD-01: empaquetado web, Google Auth y autorización (**Activo en producción, falta confirmación cuenta 2 — Issue #13**)

- [x] Compilar la aplicación en un directorio estático `dist/` con Three.js **empaquetado**: no publicar `node_modules` ni laboratorios (`scripts/build-pages.mjs`, PR #19, #62, #90–#93).
- [x] Probar la compilación en CI sin despliegue automático (`.github/workflows/pages-build.yml`, `tests/test_pages_build.mjs`).
- [x] Definir migración SQL revisada con RLS, bucket privado, allowlist CORS exacta y puentes `SECURITY DEFINER` sin superuser (`docs/sql/cloud_03_5c3b3d3_http_acl_candidate.sql`, `E.5.6`, PR #62, #88, #95) y ejecutar pruebas **negativas** locales.
- [x] Desplegar el frontend HTTPS en Cloudflare Workers Static Assets Free y conectar el proyecto Supabase Free (12/12/2026).
- [x] Habilitar Google OAuth en Supabase Hosted y configurar callbacks/redirects exactos de HTTPS.
- [x] Establecer un único archivo productivo y **dos** miembros identificados por `auth.users.id` en producción (sin escribir emails/UIDs en Git; archivo fixture histórico mantenido cerrado).
- [x] Aplicar la migración revisada `E.5.6` + Realtime + Fase 4A en Supabase Hosted y verificar rechazo de anónimo (`401`), origen CORS ajeno (`403`) y tercera cuenta Google en incógnito.

**Criterio de salida:** ambas cuentas entran en la URL HTTPS, pero un tercero no puede acceder a la base ni a Storage aunque conozca la URL y la publishable key *(cuenta 1 `owner` y tercero ya verificados en vivo; pendiente confirmación de ingreso de cuenta 2 `editor`)*.

### 2 — CLOUD-02: clave del archivo y cifrado en navegador (**Activo en producción, falta prueba cuenta 2 — Issue #14**)

- [x] Implementar y certificar en pruebas el cifrado cliente autenticado (AES-GCM, contexto autenticado, derivación no exportable, `shared-crypto.mjs`, `tests/test_shared_crypto.mjs`, `tests/test_session_key.mjs`).
- [x] Cifrar en el contrato **originales, derivados, título, notas, fechas, etiquetas, remitente y destinatario** (incluyendo `deletedAt` en papelera) antes de salir del navegador (`tests/test_sync_v3_contract.mjs`, `tests/test_sync_incremental.mjs`, PR #89).
- [x] Integrar el flujo de alta, sesión Google OAuth y desbloqueo/rotación en RAM de la clave de 256 bits en la interfaz de usuario (`app/acceso.html`, `app/index.html`, `app/cloud-entry.js`, PR #89 y #90).
- [x] Documentar de cara al usuario final qué metadatos operativos no se pueden ocultar al proveedor (cuentas, tamaños, tiempos y nombres opacos) ([PRIVACIDAD_Y_PRESERVACION.md](PRIVACIDAD_Y_PRESERVACION.md) y [CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md)).
- [x] Generar clave de 256 bits en producción, registrar huella SHA-256 y verificar desbloqueo en RAM (`owner`, 12/12/2026).
- [ ] Confirmar desbloqueo y descifrado con la **cuenta 2 (`editor`)** en su dispositivo.

**Criterio de salida:** dos usuarios autorizados desbloquean y descifran una carta sintética desde la UI en dos dispositivos; el servidor no dispone del texto ni de las fotos descifradas.

### 3 — CLOUD-03: sincronización local-first (**Activo en producción, falta cruce con cuenta 2 — Issue #15**)

- [x] Especificar y certificar en tests locales/CI el protocolo incremental (reutilización de assets inmutables, descubrimiento `heads`, CAS, idempotencia, leases/fencing, retención/aprobación y pruebas contra stack local de Supabase en PR #62, #88, #89, #95).
- [x] Generaciones locales monotónicas en IndexedDB (`app/local-generation.js`) integradas con biblioteca, captura y backup v4 (PR #62).
- [x] Conectar repositorios local/remoto, cola persistente de operaciones y reintentos en la interfaz principal (`app/index.html`, `app/cloud-entry.js`, PR #91).
- [x] Mostrar estados reales en UI (`Sólo local`, `Pendiente`, `Sincronizando`, `Sincronizado`, `Conflicto`) con diálogo seguro de resolución y copia recuperable antes de sobrescribir (PR #91 y #92).
- [x] Descargar cambios remotos (pull / señal opaca Realtime) y descifrarlos localmente sin recargar manualmente (PR #89 y #91).
- [x] Probar extremo a extremo dos perfiles de navegador simultáneos, reconexión tras caída de red, borrado y resolución de conflictos en CI (`tests/test_cloud_sync_ui.py`, PR #92) y sincronización real en producción desde iPhone (`owner`, 12/12/2026).
- [ ] Confirmar sincronización bidireccional en vivo entre cuenta 1 (`owner`) y **cuenta 2 (`editor`)**.

**Criterio de salida:** usuario A sube un recuerdo sintético con frente/reverso desde la app y B lo ve; B sube otro y A lo ve; un tercero no tiene acceso por API ni descifra contenido.

### 4 — CLOUD-04: móvil/PWA y migración de recuerdos (**Validado en iPhone y migración real completada — Issue #16**)

- [x] Manifest (`app/manifest.webmanifest`), íconos propios sin CDN y Service Worker con caché estrictamente de shell público para instalar y operar offline desde pantalla de inicio (`RF-30`, `app/sw-policy.js`, `app/sw.js`, `app/pwa-register.js`, `tests/test_pwa_sw.mjs`, `tests/test_pwa_offline.py`, PR #93).
- [x] Integrar captura y soporte de orientación EXIF / formatos móviles (`RF-19` completado en `main`, PR #64).
- [x] Flujo guiado de migración **explícita** desde `localhost:8000` a HTTPS vía respaldo cifrado v4 sin compartir IndexedDB (`app/migration-guide.js`, `app/respaldo-v4.html`, PR #94) — **ejecutado y validado exitosamente en producción (12/12/2026)**.
- [x] Documentar procedimiento de migración HTTPS, activación Fase 4 y restauración tras pausa del proyecto Free de Supabase ([CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md), [CLOUD_04_FASE4_ACTIVACION_HOSTED.md](CLOUD_04_FASE4_ACTIVACION_HOSTED.md)).
- [x] Validar físicamente en **Safari iPhone** y escritorio sobre la URL HTTPS publicada (12/12/2026).
- [ ] Validar físicamente en **Chrome Android** *(opcional, si uno de los usuarios utiliza Android)*.

**Criterio de salida:** ambos pueden usar Archivito desde celular o PC; una desconexión deja operaciones pendientes, no falsamente completadas.

## Modelo de permisos

- Supabase Auth permite iniciar sesión con Google: eso sólo prueba identidad.
- `archive_members` establece pertenencia y rol `owner` o `editor`; **ningún cliente puede autoañadirse**.
- Policies RLS limitan `archives`, `archive_members` y tablas de sincronización a miembros autorizados; el acceso de escritura/lectura pasa por los puentes privados `E.5.6` sin otorgar privilegios de superusuario.
- Policies de `storage.objects` limitan las rutas al archivo autorizado y el bucket es privado.
- **NUNCA** usar `service_role`, Google OAuth Client Secret ni claves de archivo dentro de páginas publicadas.

## Condiciones económicas

El objetivo es **USD 0**, no una promesa de disponibilidad o capacidad ilimitada. En el plan gratuito Supabase Free incluye aprox. 500 MB de base, 1 GB de Storage y 5 GB de salida no cacheada (con posible pausa por inactividad); Cloudflare Free tiene límites mensuales de compilaciones. Vigilar cuotas y **no activar servicios pagos automáticamente**.

## Gestión del repositorio

- La rama `main` y los recuerdos reales no se modifican sin PR revisado y autorización explícita del propietario.
- No subir fotos reales, backups privados, emails, UIDs reales, secretos o credenciales al repositorio público.
- Un PR técnico por corte, con fixtures sintéticos, CI verde y SonarCloud A/A/A antes de cada merge.

## Dependencias

- [Issue #4](https://github.com/leandrito369/archivito/issues/4): backup cifrado v4 y conflictos (**cerrado** — PR #18 y #63).
- [Issue #13](https://github.com/leandrito369/archivito/issues/13): Hosting HTTPS + Google OAuth + RLS (activo en producción; pendiente confirmación cuenta 2 para cierre formal).
- [Issue #14](https://github.com/leandrito369/archivito/issues/14): clave y cifrado cliente en UI (activo en producción; pendiente confirmación cuenta 2 para cierre formal).
- [Issue #15](https://github.com/leandrito369/archivito/issues/15): sincronización bidireccional en UI (activo en producción; pendiente prueba cruzada cuenta 2 para cierre formal).
- [Issue #16](https://github.com/leandrito369/archivito/issues/16): PWA y migración desde localhost (validado en Safari iPhone + migración real completada; pendiente Chrome Android sólo si aplica).

## Referencias

- [Fase 4 — Runbook de activación Hosted controlada (Cloudflare + Supabase Free)](CLOUD_04_FASE4_ACTIVACION_HOSTED.md)
- [Migración localhost -> HTTPS y recuperación tras pausa de Supabase Free](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md)
- Cloudflare Pages: https://developers.cloudflare.com/pages/get-started/git-integration/
- Configuración de compilación: https://developers.cloudflare.com/pages/configuration/build-configuration/
- Supabase Free: https://supabase.com/pricing
- Google Auth: https://supabase.com/docs/guides/auth/social-sign-in/auth-google
- RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Storage: https://supabase.com/docs/guides/storage/security/access-control

**Este plan distingue explícitamente entre validaciones ya confirmadas en producción y la prueba cruzada pendiente con la cuenta `editor`.**
