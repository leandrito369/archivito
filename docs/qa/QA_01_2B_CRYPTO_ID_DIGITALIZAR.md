# Informe técnico — `QA-01.2B` (eliminación de fallback `Math.random()` en `app/digitalizar.html`)

- **Lote / Prioridad:** `QA-01.2B` (`L2`) — P0 Seguridad
- **Rama:** `qa/01-2b-crypto-id-digitalizar` (base `main` `4b896a5914f3db914bbf7241b4534ce8a9c29e05`)
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02)
- **Incidencia objetivo:** `AaIEtAyrOxTf-myh2C6y` (`javascript:S2245`, `VULNERABILITY`, `MAJOR`, `SECURITY:MEDIUM`, `app/digitalizar.html:277`) — última vulnerabilidad abierta en `main` tras el cierre de `QA-01.2A`.

---

## 1. Causa raíz y riesgo

Al guardar una carta digitalizada nueva desde `app/digitalizar.html:277`, si `crypto.randomUUID` no estaba disponible el código recurría a `"rec-" + Date.now() + "-" + Math.random().toString(36).slice(2)`, usando un PRNG no criptográfico (`Math.random()`, `javascript:S2245`). Era la última aparición restante de `Math.random()` en `app/`, `server/`, `supabase/` y `scripts/`.

## 2. Contratos afectados y decisión mínima

- **Contratos revisados:** `ArchivitoLocalGeneration` (`app/local-generation.js`, ya obligatorio en `scripts/build-pages.mjs` y cargado por `index.html`, `digitalizar.html` y `respaldo-v4.html`), esquema `v3`/`v4` (`app/archive-v3.js`), preservación de bytes originales y sello atómico `syncGeneration`.
- **Cambio mínimo aplicado:**
  1. `app/local-generation.js`: expone `ArchivitoLocalGeneration.secureUuid(cryptoApi = root.crypto)` (usa `crypto.randomUUID()` cuando existe; si falta, genera UUIDv4 RFC 4122 con `crypto.getRandomValues(new Uint8Array(16))`; si Web Crypto no está disponible, falla en cerrado lanzando `new Error("El navegador no ofrece generación criptográfica aleatoria segura (Web Crypto).")`). Reutiliza `secureUuid()` dentro de `stamp(record)` sin alterar el formato UUIDv4 de `syncGeneration` ni los mensajes previos, y añade exportación CommonJS para pruebas unitarias y cobertura LCOV real.
  2. `app/digitalizar.html:277`: reemplaza el fallback con `Math.random()` por `const id = ArchivitoLocalGeneration.secureUuid();`.

## 3. Pruebas de caracterización (`QA-01.5A`) y regresión

- **Unitarias (`tests/test_local_generation_id.mjs`, integradas en `npm run test:coverage`):**
  - Uso de `crypto.randomUUID()` cuando está disponible.
  - Fallback determinístico y aleatorio vía `crypto.getRandomValues()` cumpliendo RFC 4122 v4 (bits de versión `4` y variante `8/9/a/b`, 64 IDs únicos).
  - Comportamiento **fail-closed** (sin `Math.random()`) ante ausencia de API Web Crypto (`null` y `{}`).
  - Caracterización `QA-01.5A` de `generation()`, `stamp()` (inmutabilidad, registros heredados sin `syncGeneration`, rechazos) y compatibilidad con `ArchivitoArchiveV3.normalize()`.
- **E2E navegador real (`tests/test_digitalizacion.py`):**
  - Preservación de la prueba existente de digitalización sin mutar el original ni crear IndexedDB.
  - Nueva prueba real: (a) sin `window.crypto.randomUUID`, guarda correctamente usando `getRandomValues` con UUIDv4 y SHA-256 original intacto; (b) sin `randomUUID` ni `getRandomValues`, falla en cerrado mostrando error `Web Crypto` en `#status` y sin crear/escribir IndexedDB.

## 4. Trazabilidad y verificación de cierre en `main` (`c5fa270`)

- **PR integrado:** PR #72 → `main` **`c5fa27019d0b80f69f1fcf9d0719be7151bd6cac`** (`2026-12-04T00:33Z`).
- **Workflows CI en `main`:** `pages-build` `47237252212` ✅, `browser-smoke` `47237252102` ✅, `sonarcloud.yml` `47238221431` ✅.
- **Verificación SonarCloud en `main` (`3375bdc5-3522-4ba1-a5a9-48893f2bedb2`, `2026-12-04T00:44:04+0000`):**
  - `vulnerabilities`: `1` → **`0`** (`AaIEtAyrOxTf-myh2C6y` cerrada y marcada **`Corregida`** en [INVENTARIO_SONARCLOUD.csv](./INVENTARIO_SONARCLOUD.csv)).
  - `security_rating`: `C (3.0)` → **`A (1.0)`** · `security_hotspots`: **`0`**.
  - `app/local-generation.js`: **`100,0 %`** (`29/29` líneas, `18/18` ramas, `0` bugs, `0` vulnerabilidades).
  - Cobertura global en `main`: `70,3 %` → **`70,8 %`** (`2.521 / 3.759` líneas) · Quality Gate: **`OK`** (`88,2 %` cobertura New Code).
- **Estado del corte `QA-01.2B`:** **Cerrado y verificado en `main`.**
