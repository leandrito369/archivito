# Plan de ejecución — Archivito web compartido y gratuito

**Decisión adoptada:** 22/11/2026 · **Última actualización de estado:** 29/11/2026  
**Stack:** Cloudflare Pages Free + Supabase Free  
**Estado actual:** Fase 0 (`0.4A.1` + `0.4A.2`) **completada en `main`**; base técnica de compilación estática, cifrado cliente, protocolo incremental y SQL ACL gestionado `E.5.6` **certificada en `main` (PR #19, #62)**; **pendiente:** integración en la UI de la biblioteca principal, despliegue/conexión a proyectos Hosted (Cloudflare Pages + Supabase) y PWA/migración (`CLOUD-04`).

## Objetivo

Dos personas con sus propias cuentas Google pueden entrar por una **misma URL HTTPS** desde celulares o PC, guardar recuerdos desde cualquier lugar y visualizarlos en biblioteca 2D/3D compartida. Las cartas, fotos y metadatos privados sólo serán legibles por los dos miembros autorizados que posean la clave del archivo.

**Importante:** la interfaz principal actual (`app/index.html`) todavía guarda todo únicamente en IndexedDB local por navegador y origen. Aunque el motor criptográfico, el protocolo incremental y el SQL ACL `E.5.6` están certificados en pruebas locales/CI, **todavía no hay sincronización activa en la UI ni despliegue productivo conectado**.

## Arquitectura

| Componente | Servicio gratuito | Función | Estado (29/11/2026) |
|---|---|---|---|
| Frontend HTTPS | Cloudflare Pages | Entregar HTML, CSS y JS empaquetado (Three.js incluido en `dist/`) | Build `dist/` verificado en CI (PR #19, #62); sin despliegue automático |
| Identidad | Supabase Auth / Google OAuth | Identificar las dos cuentas | Página `acceso.html` + retorno PKCE `auth-return.js` en `main`; sin OAuth Hosted conectado |
| Membresía privada | PostgreSQL + RLS | Autorizar sólo 2 UIDs; un tercero es rechazado | SQL ACL gestionado `E.5.6` certificado en stack local (PR #62); sin aplicar en Hosted |
| Índice de recuerdos | Supabase Postgres | Cargar únicamente metadatos cifrados, referencias y revisiones | Contratos y RPCs `E.5.6` certificados en CI; sin UI conectada |
| Fotos y derivados | Supabase Storage | Bucket privado de ciphertext; rutas de assets opacas | Policies y pruebas negativas certificadas en local; sin bucket Hosted activo |
| Avisos de cambios | Supabase Realtime | Notificar cambios sujetos a autorización | Pendiente |
| Trabajo offline | IndexedDB | Copias, fotos y cola local de sincronización | Almacenamiento local + `local-generation.js` en `main`; cola de sync en UI pendiente |
| Confidencialidad | Web Crypto | Cifrar **antes** de subir; clave compartida entre dos personas | Motor `shared-crypto.mjs` y `session-key` certificados en tests; sin UI conectada |
| Recuperación | Backup cifrado v4 | Exportación/restauración independiente de la nube | **Completado en `main`** (PR #18 y PR #63) |

Ver [ADR-0003](decisiones/ADR-0003-cloudflare-supabase.md). La anterior [ADR-0002 Firebase](decisiones/ADR-0002-acceso-web-compartido.md) queda sustituida.

## Fases con criterios de aceptación

### 0 — Preservación 0.4A.1 y 0.4A.2 (**Completada en `main` — PR #18, #62, #63 · Issue #4 cerrado**)

- [x] Validar en CI el cifrado de respaldo v4: AES-GCM, derivación de clave PBKDF2 600k y manifiesto SHA-256 (`tests/test_backup_v4.py`).
- [x] Restaurar backup cifrado en **un perfil distinto** (Chromium y Firefox reales), sin eliminar ni modificar originales.
- [x] Rechazar contraseña incorrecta, archivo manipulado y IDs ya existentes sin escritura parcial; vista previa y políticas explícitas (`abort`/`skip`/`duplicate`/`replace`, PR #63).
- [x] Diagnóstico de cuota, persistencia, último respaldo v4 y advertencias de recuperación (PR #63).
- [x] Aclarar que este backup **no implementa** cifrado remoto de extremo a extremo ni sincronización.

### 1 — CLOUD-01: empaquetado web, Google Auth y autorización (**Parcial en `main` — Issue #13 abierto**)

- [x] Compilar la aplicación en un directorio estático `dist/` con Three.js **empaquetado**: no publicar `node_modules` ni laboratorios (`scripts/build-pages.mjs`, PR #19 y #62).
- [x] Probar la compilación en CI sin despliegue automático (`.github/workflows/pages-build.yml`, `tests/test_pages_build.mjs`).
- [x] Definir migración SQL revisada con RLS, bucket privado y puentes `SECURITY DEFINER` sin superuser (`docs/sql/cloud_03_5c3b3d3_http_acl_candidate.sql`, `E.5.6`, PR #62) y ejecutar pruebas **negativas** locales (tercero autenticado y anónimo denegados).
- [ ] Crear/vincular **proyectos propios** Cloudflare Pages y Supabase Hosted en los planes Free, cuando el propietario decida activarlos.
- [ ] Habilitar Google OAuth en Supabase Hosted y configurar callbacks/redirects exactos de Pages y localhost.
- [ ] Establecer un único `archive_id` y **dos** miembros identificados por `auth.users.id` en producción, sin escribir emails/UIDs en Git.
- [ ] Aplicar la migración revisada `E.5.6` en Supabase Hosted y repetir pruebas negativas sobre el entorno real.

**Criterio de salida:** ambas cuentas entran en la URL HTTPS, pero un tercero no puede acceder a la base ni a Storage aunque conozca la URL y la publishable key.

### 2 — CLOUD-02: clave del archivo y cifrado en navegador (**Motor en `main`, UI pendiente — Issue #14 abierto**)

- [x] Implementar y certificar en pruebas el cifrado cliente autenticado (AES-GCM, contexto autenticado, derivación no exportable, `shared-crypto.mjs`, `tests/test_shared_crypto.mjs`, `tests/test_session_key.mjs`).
- [x] Cifrar en el contrato **originales, derivados, título, notas, fechas, etiquetas, remitente y destinatario** antes de salir del navegador (`tests/test_sync_v3_contract.mjs`, `tests/test_sync_incremental.mjs`).
- [ ] Integrar el flujo de alta, intercambio seguro y recuperación de la clave del archivo en la interfaz de usuario (`acceso.html` / biblioteca).
- [ ] Documentar de cara al usuario final qué metadatos operativos no se pueden ocultar al proveedor (cuentas, tamaños, tiempos).

**Criterio de salida:** dos usuarios autorizados desbloquean y descifran una carta sintética desde la UI en dos dispositivos; el servidor no dispone del texto ni de las fotos descifradas.

### 3 — CLOUD-03: sincronización local-first (**Protocolo `E.5.6` certificado en `main`, UI pendiente — Issue #15 abierto**)

- [x] Especificar y certificar en tests locales/CI el protocolo incremental (reutilización de assets inmutables, CAS, idempotencia, leases/fencing, retención/aprobación y pruebas contra stack local de Supabase en PR #62).
- [x] Generaciones locales monotónicas en IndexedDB (`app/local-generation.js`) integradas con biblioteca, captura y backup v4 (PR #62).
- [ ] Conectar repositorios local/remoto, cola persistente de operaciones y reintentos en la interfaz principal (`app/index.html`).
- [ ] Mostrar estados reales en UI: `Sólo local`, `Pendiente`, `Sincronizando`, `Sincronizado`, `Conflicto` (con copia recuperable antes de resolver conflictos).
- [ ] Descargar cambios remotos (pull / Realtime) y descifrarlos localmente sin recargar manualmente.
- [ ] Probar extremo a extremo dos navegadores simultáneos, reconexión tras caída de red, borrado y cargas parciales.

**Criterio de salida:** usuario A sube un recuerdo sintético con frente/reverso desde la app y B lo ve; B sube otro y A lo ve; un tercero no tiene acceso por API ni descifra contenido.

### 4 — CLOUD-04: móvil/PWA y migración de recuerdos (**Parcial — Issue #16 abierto**)

- [ ] Manifest y Service Worker con caché estática segura para instalar y operar offline desde pantalla de inicio (`RF-30`).
- [ ] Integrar captura y soporte de orientación EXIF / formatos móviles (`RF-19` implementado en [PR #64](https://github.com/leandrito369/archivito/pull/64), pendiente de merge).
- [ ] Flujo de migración **explícita** desde `localhost:8000` a `https://<nombre>.pages.dev` vía respaldo cifrado v4 (no comparten IndexedDB).
- [ ] Validar en Safari iPhone, Chrome Android y Firefox/Chrome escritorio.
- [ ] Documentar procedimiento de restauración tras pausa del proyecto Free de Supabase.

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
- [Issue #13](https://github.com/leandrito369/archivito/issues/13): Hosting Cloudflare Pages + Google OAuth + RLS (abierto).
- [Issue #14](https://github.com/leandrito369/archivito/issues/14): clave y cifrado cliente en UI (abierto).
- [Issue #15](https://github.com/leandrito369/archivito/issues/15): sincronización bidireccional en UI (abierto).
- [Issue #16](https://github.com/leandrito369/archivito/issues/16): PWA y migración desde localhost (abierto).

## Referencias

- Cloudflare Pages: https://developers.cloudflare.com/pages/get-started/git-integration/
- Configuración de compilación: https://developers.cloudflare.com/pages/configuration/build-configuration/
- Supabase Free: https://supabase.com/pricing
- Google Auth: https://supabase.com/docs/guides/auth/social-sign-in/auth-google
- RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Storage: https://supabase.com/docs/guides/storage/security/access-control

**Este plan distingue explícitamente entre código certificado en `main` y servicios Hosted aún no activados.**
