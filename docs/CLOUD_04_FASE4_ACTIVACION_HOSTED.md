# CLOUD-04 · Fase 4 — Runbook de activación Hosted controlada (Cloudflare Pages + Supabase Free)

- **Issues de referencia:** [#13 (CLOUD-01)](https://github.com/leandrito369/archivito/issues/13) · [#14 (CLOUD-02)](https://github.com/leandrito369/archivito/issues/14) · [#15 (CLOUD-03)](https://github.com/leandrito369/archivito/issues/15) · [#16 (CLOUD-04)](https://github.com/leandrito369/archivito/issues/16)
- **Documentos relacionados:** [Plan de acceso web compartido](PLAN_ACCESO_WEB_COMPARTIDO.md) · [Migración localhost → HTTPS y pausa de Supabase](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md) · [Ciclo de vida de clave compartida](CLOUD_02_KEY_LIFECYCLE.md) · [Compilación Cloudflare Pages](CLOUDFLARE_PAGES_BUILD.md)
- **Regla de privacidad permanente:** **nunca** subir a Git, issues ni logs: `service_role`, Client Secret de Google OAuth, emails personales, UIDs reales (`auth.users.id`), contraseñas de backup v4, código de clave de 256 bits ni fotografías reales.

---

## 0. Precondiciones antes de activar nada

1. `main` en verde (`pages-build`, `browser-smoke`, `incremental-cert-sql` y `SonarCloud CI` en `A/A/A`).
2. **Respaldo cifrado v4 actualizado** de tus recuerdos reales desde `http://localhost:8000/app/respaldo-v4.html` guardado fuera del navegador (pendrive/disco externo), con verificación SHA-256 completada en `app/index.html`.
3. **Dos cuentas Google** listas (propietario `owner` y segundo miembro `editor`) + una **tercera cuenta Google** (o ventana anónima) para la prueba negativa obligatoria de rechazo `403`.
4. Confirmar en el **Supabase Dashboard** el estado del proyecto anterior (`pjzathwsanxenmjmeizg`, actualmente inalcanzable por pausa/inactividad):
   - **Escenario 1 (Restaurar):** si el panel ofrece **Restore project** (`< 90 días`), restaurarlo y saltar el Paso 1A.
   - **Escenario 2 (Proyecto nuevo):** si fue archivado (`> 90 días`) o preferís empezar limpio, crear un nuevo proyecto **Supabase Free** (región cercana, p. ej. `sa-east-1` / `us-east-1`) y ejecutar desde el Paso 1A.

---

## 1. Base de datos PostgreSQL y Storage privado en Supabase

Ejecutar en **Supabase Dashboard → SQL Editor** (como rol `postgres` no-superuser), **en este orden exacto** y comprobando que cada bloque termine sin errores:

### Paso 1A — Sólo si es un proyecto Supabase Free NUEVO
1. [`docs/sql/archivito_bootstrap_readonly_snapshot.sql`](sql/archivito_bootstrap_readonly_snapshot.sql) *(crea `public.archives`, `public.archive_members`, RLS base y el primer registro en `public.archives`)*
2. [`docs/sql/archivito_key_fingerprint_snapshot.sql`](sql/archivito_key_fingerprint_snapshot.sql) *(agrega `public.archives.key_fingerprint` con formato 64 hex)*
3. [`docs/sql/cloud_03_5c3b2a_closed_rpc.sql`](sql/cloud_03_5c3b2a_closed_rpc.sql) *(crea esquema `archivito_inc`, 8 tablas con RLS, fila inicial `enabled=false` en `archivito_inc.gates` y `public.sync_inc_step`)*
4. [`docs/sql/cloud_03_5c3b2b_storage_catalog.sql`](sql/cloud_03_5c3b2b_storage_catalog.sql) *(crea bucket privado `archivito-inc-private` de 4 MB por bloque `application/octet-stream` y `public.sync_inc_inspect`)*

> Si **restauraste** `pjzathwsanxenmjmeizg`, omití 1A y verificá primero con consulta de sólo lectura que `md5(prosrc)` de `public.sync_inc_step` coincida con `2ba9746fdc9d7ae955832f7c07bf1ead` (antes de `E.5.6`) o `d010b597b7cc21cae66b9fa09d01e3d0` (si `E.5.6` ya estuviera instalado).

### Paso 1B — Capa `E.5.6`, señal opaca Realtime y habilitación productiva (en ambos escenarios)
Ejecutar en orden dentro de una transacción o bloque a bloque:

5. [`docs/sql/cloud_03_5c3b3d_cert_fence_candidate.sql`](sql/cloud_03_5c3b3d_cert_fence_candidate.sql) *(esquema `archivito_inc_cert_candidate`, `windows`, `fences`, `guard_window`, `claim`, `assert_fence`)*
6. [`docs/sql/cloud_03_5c3b3d_fenced_rpc_candidate.sql`](sql/cloud_03_5c3b3d_fenced_rpc_candidate.sql) *(`wire_identity`, `claim_begin`, `fenced_step`)*
7. [`docs/sql/cloud_03_5c3b3d3_http_acl_candidate.sql`](sql/cloud_03_5c3b3d3_http_acl_candidate.sql) *(rol `archivito_cert_executor`, puentes `lock_session`/`object_matches`, parche verificado `E.5.6` sobre `sync_inc_step`, `dispatch` y `public.sync_inc_cert_http`)*
8. [`docs/sql/cloud_03_5c3b4_realtime_signal_candidate.sql`](sql/cloud_03_5c3b4_realtime_signal_candidate.sql) *(tabla `public.archive_sync_signals` sin texto plano, RLS para miembros y trigger atómico sobre `archivito_inc.heads`)*
9. [`docs/sql/cloud_04_production_enable_candidate.sql`](sql/cloud_04_production_enable_candidate.sql) *(levanta únicamente los topes de laboratorio: UUIDs arbitrarios, revisiones `>= 1`, alta por `owner` y `editor`, cuota 256 MB; **deja el gate y la ventana cerrados `enabled = false`**)*

### Verificación de sólo lectura posterior a 1B
```sql
select
  (select md5(prosrc) = 'd010b597b7cc21cae66b9fa09d01e3d0'
   from pg_proc where oid = 'public.sync_inc_step(uuid,text,jsonb,uuid,text)'::regprocedure) as step_e56_ok,
  (select count(*) from public.archives) as archives_count,
  (select count(*) from storage.buckets where id = 'archivito-inc-private' and public = false) as bucket_private_ok,
  (select coalesce(bool_or(enabled), false) from archivito_inc.gates) as any_gate_open;
```
Resultado esperado antes de dar de alta miembros: `step_e56_ok = true`, `archives_count = 1`, `bucket_private_ok = 1`, `any_gate_open = false`.

---

## 2. Configurar Cloudflare Pages / Workers Static Assets Free (frontend HTTPS)

En **Cloudflare Dashboard → Workers & Pages → Connect to Git (`leandrito369/archivito`)**:

| Parámetro | Valor exacto |
|---|---|
| Production branch | `main` |
| Build command | `npm run build:pages` |
| Build output directory *(Pages)* | `dist` |
| Deploy command *(Workers Static Assets)* | `npx wrangler deploy --assets=./dist --name=archivito --compatibility-date=2026-12-01` |
| Variable `NODE_VERSION` | `22` |
| Variable pública `ARCHIVITO_SUPABASE_URL` | `https://<TU-PROJECT-REF>.supabase.co` |
| Variable pública `ARCHIVITO_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_...` *(de Project Settings → API Keys; **nunca** `service_role`)* |
| Previews / Automatic deployments | Desactivar *Previews* en PRs (`wrangler preview` obsoleto); mantener despliegue de `main` bajo control explícito |

Anotar la URL HTTPS final asignada, por ejemplo: `https://<tu-archivito>.pages.dev` o `https://<tu-archivito>.<subdominio>.workers.dev` *(sin barra `/` al final para `ARCHIVITO_ALLOWED_ORIGINS`)*.

---

## 3. Configurar Google OAuth (Google Cloud Console + Supabase Auth)

1. En **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID (Web application)**:
   - **Authorized redirect URIs:** `https://<TU-PROJECT-REF>.supabase.co/auth/v1/callback` *(suficiente para el flujo PKCE de Supabase Auth)*
2. En **Supabase Dashboard → Authentication → Providers → Google**:
   - Activar Google y pegar Client ID + Client Secret (sólo en el panel de Supabase, nunca en Git ni Cloudflare).
3. En **Supabase Dashboard → Authentication → URL Configuration**:
   - **Site URL:** `https://<TU-DOMINIO-HTTPS>/app/`
   - **Redirect URLs (exactas):**
     - `https://<TU-DOMINIO-HTTPS>/app/`
     - `http://localhost:8000/app/` *(opcional sólo para pruebas locales)*

---

## 4. Desplegar Edge Function `archivito-sync-incremental`

- **Opción A — Supabase CLI (local):**

```bash
supabase link --project-ref <TU-PROJECT-REF>
supabase secrets set ARCHIVITO_ALLOWED_ORIGINS="https://<TU-DOMINIO-HTTPS>"
supabase functions deploy archivito-sync-incremental --no-verify-jwt
```

- **Opción B — Sin instalar CLI (Supabase Dashboard Web Editor):**
  1. En **Edge Functions → Secrets**, crear `ARCHIVITO_ALLOWED_ORIGINS` con el origen HTTPS exacto sin barra final.
  2. En **Edge Functions → `archivito-sync-incremental` → Settings**, confirmar **Verify JWT = OFF**.
  3. Empaquetar los módulos puros compartidos en un único `index.ts` (manteniendo externo `npm:@supabase/supabase-js@2.119.2`), pegarlo en **Code** y pulsar **Deploy**.

> **Por qué `--no-verify-jwt` / Verify JWT = OFF:** el gateway de Supabase no debe interferir con preflights `OPTIONS` ni reemplazar la verificación real; la Edge Function valida explícitamente el `Origin` contra `ARCHIVITO_ALLOWED_ORIGINS` y ejecuta `admin.auth.getUser(token)` + `lock_session(p_actor, p_session)` en PostgreSQL antes de leer/escribir nada.

---

## 5. Alta de los 2 miembros reales, huella de clave y apertura controlada del gate

1. **Identificación previa (sin autorización todavía):**
   - Cada una de las dos personas entra una vez a `https://<tu-archivito>.pages.dev/app/acceso.html` con su cuenta Google.
   - Ambos deben ver **«Cuenta autenticada, sin autorización»** (prueba que Google Auth no otorga acceso por sí solo).
   - En **Supabase Dashboard → Authentication → Users**, copiá los dos UUID reales (`<OWNER_UID>` y `<EDITOR_UID>`).
2. **Generar la clave compartida de 256 bits (offline / en persona):**
   - El propietario genera el código privado de 256 bits en la pantalla de acceso/nube, anota su **huella SHA-256 (`<KEY_FINGERPRINT_64_HEX>`)** y entrega el código secreto a la segunda persona por un canal privado fuera de GitHub/Supabase (en persona o gestor de contraseñas cifrado).
3. **Provisionar membresía, huella, ventana productiva y abrir el gate (SQL Editor):**

```sql
-- Reemplazar los 4 placeholders antes de ejecutar (NO guardar valores reales en Git).
do $$
declare
  v_archive uuid := (select id from public.archives limit 1);
  v_owner   uuid := '<OWNER_UID>'::uuid;
  v_editor  uuid := '<EDITOR_UID>'::uuid;
  v_key     text := '<KEY_FINGERPRINT_64_HEX>';
begin
  update public.archives
     set key_fingerprint = v_key
   where id = v_archive;

  insert into public.archive_members(archive_id, user_id, role)
  values (v_archive, v_owner, 'owner'),
         (v_archive, v_editor, 'editor')
  on conflict (archive_id, user_id) do nothing;

  insert into archivito_inc.gates(archive_id, enabled, quota_bytes)
  values (v_archive, true, 268435456)
  on conflict (archive_id) do update
    set enabled = true,
        quota_bytes = 268435456;

  insert into archivito_inc_cert_candidate.windows(
    id, archive_id, owner_id, editor_id, key_id,
    opened_at, expires_at, enabled, quota_bytes, max_operations
  ) values (
    gen_random_uuid(), v_archive, v_owner, v_editor, v_key,
    clock_timestamp(), clock_timestamp() + interval '5 years',
    true, 268435456, 100000
  )
  on conflict (archive_id) do update
    set owner_id = excluded.owner_id,
        editor_id = excluded.editor_id,
        key_id = excluded.key_id,
        opened_at = excluded.opened_at,
        expires_at = excluded.expires_at,
        enabled = true,
        quota_bytes = excluded.quota_bytes,
        max_operations = excluded.max_operations;
end $$;
```

> **Límite operativo a vigilar en `E.5.6`:** `public.sync_inc_step` mantiene el tope de seguridad de `512` operaciones acumuladas y `256 MB` de cuota por archivo (acorde al plan Supabase Free de 1 GB de Storage). Antes de acercarte a esos límites, exportá un backup v4 verificado y evaluá retención/GC controlada.

---

## 6. Kill-switch inmediato (cierre de emergencia sin pérdida de datos)

En cualquier momento podés cerrar el acceso incremental en < 1 segundo sin borrar ningún dato local ni remoto:

```sql
update archivito_inc.gates set enabled = false;
update archivito_inc_cert_candidate.windows set enabled = false;
```

---

## 7. Checklist de verificación obligatoria antes de migrar recuerdos reales

### A. Pruebas negativas (todas DEBEN ser rechazadas)
- [ ] **Tercera cuenta Google** en `https://<tu-archivito>.pages.dev/app/acceso.html` → muestra *sin autorización* y no lee `archives`, `archive_members` ni `archive_sync_signals`.
- [ ] **Llamada anónima** (`POST /functions/v1/archivito-sync-incremental?action=heads` sin `Authorization`) → `401` / `403`.
- [ ] **Origen CORS no autorizado** (`Origin: https://evil.example`) → `403` sin cabecera `Access-Control-Allow-Origin`.

### B. Prueba positiva con 1 recuerdo sintético entre las 2 cuentas
- [ ] `owner` inicia sesión, desbloquea clave 256 bits en RAM, crea 1 recuerdo sintético y verifica badge **`Sincronizado`**.
- [ ] `editor` abre en otro dispositivo/perfil, inicia sesión, desbloquea la misma clave y recibe el recuerdo automáticamente (vía Realtime/pull) con foto y texto íntegros.
- [ ] Verificar en Supabase Storage (`archivito-inc-private`) que sólo existen bloques opacos binarios y en `public.archive_sync_signals` sólo UUIDs + `revision` (cero texto plano).
- [ ] Probar modo avión / offline: editar sin red deja badge **`Pendiente`** y sincroniza al reconectar.

### C. QA físico móvil y migración real
- [ ] **Safari iPhone:** «Añadir a pantalla de inicio», apertura standalone offline, foto real + aviso HEIC/HEIF si aplica, respaldo v4.
- [ ] **Chrome Android:** instalación PWA, apertura standalone offline, orientación EXIF real, sincronización.
- [ ] **Migración real `localhost → HTTPS`:** seguir [CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md](CLOUD_04_MIGRACION_Y_PAUSA_SUPABASE.md) desde `/app/respaldo-v4.html` (analizar sin importar → restaurar atómicamente → verificar SHA-256 → sincronizar hacia la nube).
