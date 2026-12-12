# CLOUD-04 — Migración explícita `localhost` → HTTPS y recuperación tras pausa de Supabase Free

- **Issue de referencia:** [#16 — CLOUD-04: PWA instalable y migración segura desde localhost](https://github.com/leandrito369/archivito/issues/16)
- **Módulos involucrados:** [app/respaldo-v4.html](../app/respaldo-v4.html), [app/migration-guide.js](../app/migration-guide.js), [app/backup-v4.js](../app/backup-v4.js), [app/sw-policy.js](../app/sw-policy.js), [app/sw.js](../app/sw.js), [app/pwa-register.js](../app/pwa-register.js)
- **Arquitectura marco:** [ADR-0003](decisiones/ADR-0003-cloudflare-supabase.md) · [Plan de acceso web compartido](PLAN_ACCESO_WEB_COMPARTIDO.md) · [Ciclo de vida de clave compartida](CLOUD_02_KEY_LIFECYCLE.md)

---

## 1. Por qué la migración debe ser explícita

Los navegadores aíslan **IndexedDB**, **`localStorage`** y **`CacheStorage` (Service Worker)** estrictamente por **origen** (`esquema + host + puerto`):

- `http://localhost:8000` (o `http://127.0.0.1:8000`) y `https://<tu-sitio>.pages.dev` **no comparten recuerdos, fotos ni caché**.
- Por diseño de privacidad (`local-first`), Archivito **nunca** sube automáticamente recuerdos locales ni transfiere archivos o contraseñas mediante parámetros URL.
- El único mecanismo certificado para trasladar tu biblioteca desde `localhost` a HTTPS —preservando bytes originales intactos, derivados, metadatos, papelera y hashes SHA-256— es el **respaldo cifrado autenticado v4** (`PBKDF2 600k + AES-GCM-256 + manifiesto SHA-256`).

---

## 2. Runbook de migración guiada: `http://localhost` → `https://<sitio>.pages.dev`

### Precondiciones
- Verificar que la biblioteca local en `localhost` abre correctamente y pasar el chequeo del panel de integridad SHA-256 en `app/index.html` (si faltaran hashes heredados, pulsar **Calcular hashes faltantes**).
- Elegir una **frase de contraseña v4 de al menos 12 caracteres** y guardarla en un gestor de contraseñas o soporte físico separado (Archivito no guarda esta contraseña).

### Paso 1 — Exportar respaldo cifrado v4 en el origen local
1. En el navegador que contiene tus recuerdos (`http://localhost:8000/app/respaldo-v4.html`), verificar en la tarjeta **Migración explícita: localhost → HTTPS** que el distintivo indique `Origen local`.
2. Confirmar el conteo de recuerdos en **Estado de almacenamiento y respaldo**.
3. En **Exportar copia v4**, ingresar la frase de contraseña y pulsar **Generar archivo cifrado** para descargar el archivo `.archivito`.
4. *(Opcional)* Validar la URL destino HTTPS (`https://<tu-sitio>.pages.dev`) en la sección de migración: la herramienta valida estrictamente el esquema `https://` (rechaza `http://`, `localhost`, credenciales o parámetros sensibles) y genera un enlace limpio hacia `<origen>/app/respaldo-v4.html` sin enviar datos.

### Paso 2 — Analizar sin importar y restaurar en el origen HTTPS
1. Abrir `https://<tu-sitio>.pages.dev/app/respaldo-v4.html` y verificar que la guía muestre **`Origen HTTPS`**.
2. En **Restaurar copia v4**, seleccionar el archivo `.archivito` exportado en el Paso 1 e ingresar la frase de contraseña v4.
3. Dejar seleccionada la política segura por defecto: **«Cancelar si hay IDs repetidos (sin sobrescribir)»** (si ya hubiera recuerdos previos en HTTPS, evaluar explícitamente `skip` o `duplicate`).
4. Pulsar **«Analizar sin importar»** para revisar cantidad de recuerdos, conflictos y tamaño estimado **sin escribir en IndexedDB**.
5. Si el resumen coincide con tu biblioteca local, pulsar **«Verificar y restaurar»** (descifrado + verificación SHA-256 de cada original/derivado + escritura atómica).

### Paso 3 — Verificación posterior y resguardo
1. Abrir `https://<tu-sitio>.pages.dev/app/index.html`, comprobar que todos los recuerdos, hojas, derivados y papelera estén visibles y ejecutar **Verificar SHA-256 ahora** en el panel de integridad.
2. **No borrar** el perfil ni los datos de `localhost` hasta confirmar que la biblioteca HTTPS quedó completa y verificada.
3. Conservar el archivo `.archivito` en almacenamiento offline (pendrive / disco externo), independiente del navegador y de la nube.
4. *(Solo cuando el propietario haya activado la sincronización Hosted en Fase 4)*: iniciar sesión con Google, desbloquear la clave compartida de 256 bits en memoria RAM y ejecutar la primera sincronización cifrada.

---

## 3. Recuperación ante pausa del proyecto gratuito de Supabase Free

En el plan gratuito (**Supabase Free**, USD 0), un proyecto puede quedar **pausado automáticamente** tras ~7 días sin actividad.

> **Garantía local-first:** durante una pausa de Supabase Free, **ningún recuerdo guardado en tu dispositivo se pierde**. La PWA instalada sigue abriendo el shell público estático offline (`archivito-shell-v2`), tu biblioteca permanece intacta en IndexedDB local y podés seguir creando/editando recuerdos y exportando respaldos cifrados v4. Las operaciones de nube simplemente quedan en cola local pendiente hasta reconectar.

### Escenario A — Proyecto pausado dentro del período de restauración (< 90 días)
1. Ingresar al **Supabase Dashboard** del propietario y seleccionar **Restore project**.
2. Esperar a que PostgreSQL, Auth, Storage y Edge Functions vuelvan al estado `Healthy`.
3. Verificar en SQL Editor (solo lectura) que siguen intactos:
   - `public.archive_members` (solo los 2 UIDs autorizados) y `public.archives.key_fingerprint`.
   - El estado esperado del gate (`archivito_inc.gates`) y las policies RLS / bucket privado `archivito-inc-private`.
4. Abrir Archivito HTTPS, iniciar sesión con Google, desbloquear la clave de 256 bits en RAM y disparar una sincronización:
   - Los cambios creados offline durante la pausa se suben desde la cola local durable; si hubo edición concurrente en el otro dispositivo, se presenta el diálogo de resolución segura de conflictos (3 opciones, sin sobrescritura silenciosa).

### Escenario B — Proyecto archivado/eliminado (> 90 días) o migración a un nuevo proyecto Supabase Free
Gracias al modelo `local-first` y a los respaldos cifrados v4, **no hay pérdida de datos** siempre que exista al menos una copia en IndexedDB local o un archivo `.archivito` v4 con su contraseña:

1. **Congelar y respaldar primero:** desde un dispositivo con la biblioteca completa (o restaurando el último `.archivito` v4 verificado en un navegador limpio), exportar un respaldo cifrado **v4** actualizado y comprobar su integridad SHA-256.
2. **Crear nuevo proyecto Supabase Free:**
   - Habilitar Google OAuth con los mismos redirects exactos de Cloudflare Pages.
   - Aplicar el esquema y los puentes gestionados `E.5.6` revisados, crear el bucket privado `archivito-inc-private`, insertar los 2 UIDs en `public.archive_members` y registrar la huella `key_fingerprint` (64 hex SHA-256) de la clave de 256 bits.
   - Ejecutar las pruebas negativas (anónimo y tercer usuario autenticado rechazados con `403`).
3. **Actualizar variables públicas del build:** actualizar `ARCHIVITO_SUPABASE_URL` y `ARCHIVITO_SUPABASE_PUBLISHABLE_KEY` (nunca `service_role`) en el build de Cloudflare Pages y publicar la nueva compilación estática.
4. **Resincronizar:**
   - Dispositivo 1 (`owner`): inicia sesión, desbloquea la clave de 256 bits en RAM y sincroniza la biblioteca verificada hacia el nuevo proyecto.
   - Dispositivo 2 (`editor`): inicia sesión, desbloquea la clave en RAM y recibe las cabezas cifradas (`action=heads` + `manifest` + `download`), resolviendo cualquier edición local pendiente mediante el diálogo de conflictos.

---

## 4. Matriz de validación multiplataforma (CI vs. QA físico pendiente)

| Entorno | Estado actual | Evidencia / alcance |
| --- | --- | --- |
| **Chromium escritorio (Linux CI)** | **Verificado en CI** | `tests/test_browser.py`, `test_backup_v4.py`, `test_preservation_trash.py`, `test_pwa_offline.py` (SW offline real), `test_migration_guide.py` (migración v4 entre contextos aislados), `test_cloud_sync_e2e.py` (multi-perfil + conflictos) |
| **Firefox escritorio (Linux CI)** | **Verificado en CI** | `tests/test_firefox_editor_viewer.py`, `test_backup_v4.py`, `test_mobile_exif.py`, `test_preservation_trash.py`, `test_three_viewer.py` |
| **Chrome Android (dispositivo físico)** | **Pendiente de QA manual (si aplica)** | Verificar instalación «Añadir a pantalla de inicio», apertura standalone offline, cámara/EXIF real y restauración v4 sobre HTTPS |
| **Safari iOS / iPhone (dispositivo físico)** | **Validado en producción (12/12/2026)** | Confirmados en vivo sobre HTTPS: acceso Google + clave 256 bits en RAM (`owner`), sincronización real, PWA móvil y migración real `localhost → HTTPS` vía respaldo v4; pendiente prueba cruzada desde cuenta `editor` |
