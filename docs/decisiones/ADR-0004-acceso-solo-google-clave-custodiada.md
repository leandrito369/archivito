# ADR-0004 — Acceso sólo con Google mediante custodia opcional de clave en Supabase

- **Estado:** Aceptada por el propietario (12/12/2026)
- **Relacionada con:** [ADR-0001](ADR-0001-local-first.md) · [ADR-0003](ADR-0003-cloudflare-supabase.md) · [Ciclo de vida de clave](../CLOUD_02_KEY_LIFECYCLE.md)
- **Módulos:** [docs/sql/cloud_05_managed_key_custody.sql](../sql/cloud_05_managed_key_custody.sql), [app/session-key.mjs](../../app/session-key.mjs), [app/cloud-sync-ui.mjs](../../app/cloud-sync-ui.mjs), [app/auth-entry.js](../../app/auth-entry.js)

## Contexto

En el diseño inicial de `CLOUD-02`, la clave privada de 256 bits (`archivito1...`) se ingresaba manualmente en cada sesión del navegador y se borraba en cada evento `pagehide`. En el uso cotidiano desde celular (PWA Safari iOS), esto obligaba a ambos miembros a pegar el código de 63 caracteres repetidamente y bloqueaba la sincronización automática al reabrir la app.

## Decisión

Habilitar un modo **opcional y aditivo** de custodia administrada de la clave del archivo en PostgreSQL (`archivito_inc_cert_candidate.managed_keys`) expuesto exclusivamente mediante la función `SECURITY DEFINER` `public.archivito_fetch_managed_key(p_archive uuid)`:

1. **Acceso sin fricción sólo con Google:** cuando un archivo registra su clave en `managed_keys`, cualquiera de los 2 miembros autorizados (`owner` / `editor`) inicia sesión con Google en cualquier dispositivo y el cliente obtiene y desbloquea automáticamente la `CryptoKey` no exportable en RAM, iniciando la sincronización automática sin pedir código manual.
2. **Controles estrictos preservados:** la RPC exige `auth.uid()`, verificación de sesión vigente en `auth.sessions` (`lock_session` `FOR SHARE`), membresía activa en `public.archive_members`, gate abierto en `archivito_inc.gates` y coincidencia de suma de verificación contra `public.archives.key_fingerprint`. Anónimos, terceros autenticados, sesiones revocadas y consultas directas a `managed_keys` siguen rechazados (`403` / `permission denied`).
3. **Compatibilidad hacia atrás:** si un archivo no registra fila en `managed_keys` (la RPC devuelve `NULL`), el cliente cae automáticamente al modo de ingreso manual sin romper ningún contrato.
4. **Cifrado de transporte/almacenamiento y backups intactos:** las fotografías y metadatos siguen viajando y almacenándose cifrados en AES-256-GCM en Storage/Postgres (`E.5.6`) y los respaldos offline **v4** siguen siendo 100 % independientes y zero-knowledge con su propia frase de contraseña.

## Consecuencia de seguridad aceptada explícitamente

- Con la custodia activada, **el límite de confianza cambia respecto a E2EE estricto**: la confidencialidad frente a terceros, Internet público y otras cuentas Google sigue garantizada por OAuth + RLS + `archive_members` + `lock_session`, pero el propietario de la cuenta administrativa de Supabase (o un compromiso total de la base PostgreSQL) podría leer `managed_keys` y descifrar el contenido almacenado en la nube.
- El propietario puede volver al modo manual en cualquier momento borrando la fila de `archivito_inc_cert_candidate.managed_keys` y rotando la clave según [CLOUD_02_KEY_LIFECYCLE.md](../CLOUD_02_KEY_LIFECYCLE.md).
