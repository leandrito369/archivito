# Informe técnico — `QA-01.4A` (saneamiento de estilo e idiomas JS/TS)

- **Lote / Prioridad:** `QA-01.4A` (`L6`) — P1 Saneamiento semántico y estructural
- **Rama:** `qa/01-4a-estilo-js-ts` (base `main` `c54b5a3`, tras cierre 100 % de `QA-01.3`)
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02)
- **Incidencias objetivo (`104` smells JS/TS en `26` archivos, excluyendo `S9382` reservado a `QA-01.4B`):**
  - `javascript:S7723` (`48`) y `typescript:S7723` (`4`): uso explícito de `new Error(...)` en lugar de `Error(...)`.
  - `javascript:S2681` (`31`) y `typescript:S2681` (`3`): llaves explícitas y saltos de línea claros en sentencias condicionales y bucles de una línea, sin alterar el flujo de control.
  - `javascript:S6582` (`7`): uso de encadenamiento opcional (`?.`) en guardas simples.
  - `javascript:S7758` (`5`): `String.fromCodePoint()` y `codePointAt()` en conversión de bytes `0..255` (`crypto-v4.js`, `shared-crypto.mjs`, `sync-incremental-fenced-service.mjs`).
  - `javascript:S7781` (`2`): `replaceAll()` con literales en `verifiedSession` (`sync-incremental-fenced-service.mjs`).
  - `javascript:S7776` (`1`): `publicFiles` como `Set` con `.has()` en `scripts/build-pages.mjs`.
  - `javascript:S7721` (`1`): promoción de `query(q)` al ámbito de módulo en `server/sync-incremental-service.mjs`.
  - `javascript:S7786` (`1`): `new TypeError(...)` en validación de tipo de `classifyImport` (`app/backup-plan.js`).
  - `javascript:S6353` (`1`): clase concisa `\d` en `parseFence` (`server/sync-incremental-fenced-service.mjs`).

---

## 1. Contratos e invariantes preservados

- **Sin reemplazos regex masivos ciegos:** cada edición se aplicó quirúrgicamente verificando la semántica real y preservando todos los mensajes de error visibles al usuario y aserciones de prueba.
- **Criptografía y preservación intactas:** `app/crypto-v4.js` y `app/shared-crypto.mjs` mantienen compatibilidad bit a bit en PBKDF2 600k, AES-256-GCM, AAD y Base64/Base64url; `app/backup-v4.js`, `app/capture-existing.js`, `app/digitalizar.html`, `app/visor-three.js` y `app/visor-3d-data.js` conservan todos los selectores y contratos.
- **Cloud local `E.3`–`E.5.6` y `dist/` intactos:** preservada la línea de importación de `index.ts`, la tupla `MODULES`, `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` (MD5 `E.5.6`), gate remoto `hard-closed` y ausencia de despliegues remotos.
- **Asincronía `S9382` intacta:** ninguna operación `await` secuencial fue paralelizada (se evalúa caso por caso en `QA-01.4B`).

## 2. Pruebas de caracterización (`QA-01.5A`) y regresión

- Nuevas suites unitarias Node:
  - [test_crypto_v4.mjs](../../tests/test_crypto_v4.mjs): cobertura real de `app/crypto-v4.js` (PBKDF2 600k + AES-256-GCM, detección de manipulación AAD/ciphertext, contraseñas inválidas, sobre inválido, Web Crypto ausente, SHA-256 y verificación de manifiestos).
  - [test_auth_return.mjs](../../tests/test_auth_return.mjs): cobertura real de `app/auth-return.js` (`resolveAuthReturn` y redirección segura en el mismo origen).
  - [test_sync_incremental_lab_ui.mjs](../../tests/test_sync_incremental_lab_ui.mjs): cobertura real de `app/sync-incremental-lab-ui.mjs` y `app/sync-v3-metrics.mjs`, más ampliaciones en `test_backup_plan.mjs` y `test_session_key.mjs`.
- Suites obligatorias: `npm run test:coverage`, `npm run build:pages`, `npm run test:pages`, `node --check` sobre JS/HTML/TS, `browser-smoke.yml` (Chromium + Firefox), `incremental-closed-runtime.yml`, `incremental-supabase-*.yml` y `sonarcloud.yml`.

## 3. Trazabilidad y criterio de cierre

Las `104` incidencias objetivo de `QA-01.4A` se marcarán como `Corregida` en `INVENTARIO_SONARCLOUD.csv` únicamente tras verificar su cierre en `main` post-fusión conforme al protocolo de 13 pasos.

