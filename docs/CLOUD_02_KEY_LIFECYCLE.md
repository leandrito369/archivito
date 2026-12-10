# CLOUD-02 — Ciclo de vida de la clave compartida, recuperación, rotación y revocación

- **Issue de referencia:** [#14 — CLOUD-02: Cifrado de contenido en el dispositivo y clave compartida](https://github.com/leandrito369/archivito/issues/14)
- **Módulos certificados:** [app/shared-crypto.mjs](../app/shared-crypto.mjs), [app/session-key.mjs](../app/session-key.mjs), [app/sync-incremental.mjs](../app/sync-incremental.mjs), [app/crypto-v4.js](../app/crypto-v4.js)
- **Arquitectura marco:** [ADR-0003](decisiones/ADR-0003-cloudflare-supabase.md) · [Plan de acceso web compartido](PLAN_ACCESO_WEB_COMPARTIDO.md)

---

## 1. Modelo criptográfico y fronteras de confianza

Archivito separa deliberadamente **dos controles independientes y complementarios**:

1. **Autorización de acceso (Supabase Auth + `public.archive_members` + RLS + `E.5.6`):** verifica identidad Google OAuth y membresía (`owner` o `editor`) en PostgreSQL, Storage y Realtime. Un tercero autenticado o un anónimo no puede leer, escribir ni suscribirse a señales.
2. **Confidencialidad extremo a extremo en el cliente (Web Crypto AES-256-GCM):** cada recuerdo y cada fotografía (original y derivado) se cifran **en el navegador** antes de subir, con una clave aleatoria de 256 bits que **jamás se envía al servidor, ni se guarda en Git, ni se persiste en `localStorage` ni en logs**.

### Qué ve el proveedor vs. qué permanece cifrado

| Dato | Visible en Supabase / red | Protegido por E2EE (AES-256-GCM + AAD) |
| --- | :---: | :---: |
| Cuentas Google (`auth.users.id`), fechas de login y sesiones activas | Sí | No (requerido para OAuth y RLS) |
| UUIDs opacos (`archive_id`, `memory_id`, `operation_id`, `asset_id`) | Sí | No (sin nombres ni fechas reales) |
| Huella verificadora `key_fingerprint` (`SHA-256` de la clave de 256 bits) | Sí | No (solo verificador público; no permite derivar la clave) |
| Tamaños aproximados de bloques cifrados, cantidad de revisiones y horarios | Sí | No (metadato operativo inherente al transporte/Storage) |
| **Fotografías originales y derivados corregidos** | **No** (solo ciphertext en `archivito-inc-private`) | **Sí** (nonce aleatorio 96 bits + AAD ligado a `archive_id`, `memory_id`, `asset_id`, `born`, `key_id`) |
| **Título, fecha, remitente, destinatario, notas, etiquetas, favorito, recortes, nombres de hoja y estado de papelera (`deletedAt`)** | **No** (solo ciphertext en `archivito_inc.manifests`) | **Sí** (envelope `metadata` cifrado con AAD ligado a `archive_id`, `memory_id`, `revision`, `key_id`) |

---

## 2. Generación y transferencia segura entre las dos personas

1. **Generación offline (solo `owner`):** el propietario genera el código privado de 256 bits en su dispositivo mediante `generateRecoveryCode()` (entropía CSPRNG `crypto.getRandomValues`, formato legible con suma de verificación, **nunca** `Math.random()`).
2. **Registro administrativo de la huella:** únicamente la huella `key_fingerprint` (`64` caracteres hexadecimales, `SHA-256` de la clave) se registra en `public.archives.key_fingerprint`. El código secreto **nunca** se escribe en PostgreSQL, variables de entorno ni en el repositorio.
3. **Transferencia fuera de banda (out-of-band):** el propietario entrega el código a la segunda persona en persona, por papel guardado en lugar seguro o mediante un gestor de contraseñas confiable. **No enviar el código por WhatsApp, correo electrónico sin cifrar, capturas sincronizadas en la nube ni notas sin cifrar.**
4. **Almacenamiento en el navegador:**
   - La sesión Google OAuth (en Fase 2+) puede persistir su token de refresco para comodidad en PWA móvil, pero la **clave de 256 bits desbloqueada (`CryptoKey`) permanece exclusivamente en memoria RAM**, marcada como no exportable y borrada inmediatamente al pulsar **Bloquear**, cerrar sesión o al dispararse `pagehide`.
   - Un miembro autorizado sin el código privado puede iniciar sesión, pero **no puede descifrar** ningún recuerdo ni subir operaciones válidas.

---

## 3. Procedimiento ante pérdida de dispositivo o limpieza del navegador

- **Si una persona pierde el teléfono o borra los datos del navegador:**
  1. Si el dispositivo perdido pudo quedar desbloqueado o comprometido, ejecutar primero el procedimiento de revocación de sesión (§5) para invalidar `auth.sessions` de esa cuenta y cambiar/proteger la cuenta Google.
  2. En el dispositivo nuevo, abrir la URL HTTPS de Archivito, iniciar sesión con su cuenta Google autorizada e ingresar nuevamente el código privado de 256 bits guardado fuera de banda.
  3. El cliente verificará que el `SHA-256` coincide con `public.archives.key_fingerprint`, desbloqueará la `CryptoKey` en memoria y descargará/descifrará la biblioteca mediante `action=heads` + `manifest` + `download`, verificando cada `SHA-256` antes de guardar en IndexedDB local.
- **Respaldo independiente:** mantener periódicamente un **respaldo cifrado v4** (`app/respaldo-v4.html`) descargado en almacenamiento offline (pendrive / disco externo), totalmente independiente de Supabase y Cloudflare.

---

## 4. Procedimiento ante pérdida del código privado de 256 bits

> **Verdad criptográfica honesta:** ni Supabase, ni Cloudflare ni el administrador de la base de datos pueden recuperar el código de 256 bits ni descifrar los bloques almacenados si se pierde la clave.

- **Escenario A — Al menos una persona aún conserva la biblioteca local o un respaldo cifrado v4 válido (con su contraseña v4):**
  1. Exportar inmediatamente un respaldo cifrado **v4** actualizado desde el dispositivo que todavía conserva los recuerdos en IndexedDB local (`app/respaldo-v4.html`) y verificar su restauración en un perfil limpio de prueba.
  2. Ejecutar una **rotación completa de clave** (§5) creando un nuevo código de 256 bits y re-subiendo los recuerdos cifrados con la clave nueva.
- **Escenario B — Se perdieron simultáneamente el código de 256 bits, todos los navegadores con IndexedDB local y todos los respaldos v4:**
  - Los datos remotos cifrados son **irrecuperables**. Por este motivo el código privado debe resguardarse en al menos **dos copias físicas/gestores separados** y complementarse con respaldos v4 offline.

---

## 5. Rotación planificada de clave y revocación de acceso

### 5.1 Rotación de la clave del archivo
Dado que cada bloque inmutable y manifiesto liga su AAD a `key_id` (`key_fingerprint`) y `public.sync_inc_step` exige coincidencia exacta con `public.archives.key_fingerprint`:

1. **Congelar sincronización y respaldar:** ambos usuarios completan envíos pendientes; el propietario exporta y verifica un respaldo cifrado **v4** íntegro.
2. **Cerrar gate temporalmente:** cerrar la ventana/gate de sincronización en PostgreSQL para impedir escrituras concurrentes durante la rotación.
3. **Generar nueva clave de 256 bits:** generar el nuevo código y registrar su nueva huella `key_fingerprint` en un archivo nuevo (o tras limpieza administrativa acordada del historial cifrado anterior), entregando el nuevo código fuera de banda al miembro autorizado.
4. **Re-cifrar y verificar:** restaurar el respaldo v4 verificado en el cliente con la nueva clave, subir en lotes cifrados, comprobar hashes SHA-256 en ambos dispositivos y destruir el código antiguo una vez verificada la migración.

### 5.2 Revocación de un miembro o sesión
1. **Revocación inmediata de sesión:** cerrar sesión o eliminar filas en `auth.sessions` para el usuario afectado. Gracias al puente `E.5.6` (`archivito_inc_cert_candidate.lock_session` con `FOR SHARE`), cualquier operación HTTP en vuelo se serializa y toda solicitud posterior es rechazada inmediatamente con `403` / `certification session denied`.
2. **Retiro de membresía:** eliminar la fila del usuario en `public.archive_members`. A partir de esa transacción, PostgreSQL RLS, Storage, Edge Function y Realtime bloquean cualquier lectura, escritura o notificación.
3. **Rotación recomendada tras retiro definitivo:** si se retira definitivamente el acceso de una persona que conocía el código de 256 bits, ejecutar también la rotación de clave (§5.1) para proteger futuros recuerdos.
4. **Límite técnico honesto:** revocar el acceso en Supabase impide todo acceso **futuro** a la nube, pero **no puede borrar copias que la otra persona ya haya descargado, descifrado o exportado localmente en su propio dispositivo**.
