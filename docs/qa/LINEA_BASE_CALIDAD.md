# Línea base de calidad — Archivito (`QA-01.0B` / `QA-01.0E`)

- **Commit de referencia (`main`):** `5dacb047eeccdea1f4422b459cc36a0b26ea2030`
- **Organización / Proyecto SonarCloud:** `leandrolobayan` / `leandrito369_archivito`
- **Análisis pre-migración capturado:** `84a3b920-5ccd-4e93-ae5e-70e4a4959840` (`2026-11-30T01:39:33+0000`, Análisis Automático)
- **Propósito:** congelar una fotografía reproducible y exacta de la calidad antes de desactivar el Análisis Automático, y habilitar la comparación directa antes/después en `QA-01.0I`.

---

## 1. Comparativa de métricas globales (Antes vs. Después de `QA-01.0`)

| Métrica | Antes — Análisis Automático (`5dacb047`) | Después — CI + LCOV (`QA-01.0I`) |
| --- | --- | --- |
| Estado Quality Gate (`Sonar way`) | **ERROR** (`new_security_rating = 3`, umbral `<= 1`) | _Pendiente de `QA-01.0H`_ |
| Incidencias abiertas totales | **272** (210 prod/config + 62 en `tests/`) | _Pendiente de `QA-01.0H`_ |
| Vulnerabilidades | **4** (`security_rating = C / 3.0`) | _Pendiente de `QA-01.0H`_ |
| Bugs | **9** (`reliability_rating = C / 3.0`) | _Pendiente de `QA-01.0H`_ |
| Code Smells | **259** (`sqale_rating = A / 1.0`) | _Pendiente de `QA-01.0H`_ |
| Security Hotspots | **0** | _Pendiente de `QA-01.0H`_ |
| Cobertura reportada en SonarCloud | **No reportada (0,0 %)** | _Pendiente de `QA-01.0H`_ |
| Duplicación global (`duplicated_lines_density`) | **1,3 %** (2 bloques duplicados) | _Pendiente de `QA-01.0H`_ |
| Líneas de código (`ncloc`) | **8.793** (`py=3792; js=2687; plsql=1087; web=767; yaml=415; ts=45`) | _Pendiente de `QA-01.0H`_ |
| Complejidad ciclomática / cognitiva | **2.513** / **1.682** | _Pendiente de `QA-01.0H`_ |
| Archivos indexados (`FIL` / `UTS`) | **100 `FIL`** / **0 `UTS`** | _Esperado: ~58 `FIL` / ~45 `UTS`_ |

> **Evidencia del primer análisis CI (`QA-01.0H`, PR #67 — run `46356758523`):**
> - Quality Gate `Sonar way`: **`OK`** (`new_security_rating = A`, `new_reliability_rating = A`, `new_maintainability_rating = A`, `new_duplicated_lines_density = 0,0 %`, `new_security_hotspots_reviewed = 100,0 %`).
> - Cobertura importada desde `coverage/lcov.info` (`31 ms`, 0 advertencias de rutas): **`95,5 %` de `new_coverage`** (`scripts/coverage/lcov-validator.mjs`: `99,06 %` sobre 244 líneas / 76 condiciones; `scripts/coverage/run-js-coverage.mjs`: `85,83 %` sobre 97 líneas / 23 condiciones; `tests/test_coverage_lcov.mjs` clasificado como `UTS` con `0` líneas a cubrir).
> - La columna **Después — CI + LCOV (`QA-01.0I`)** sobre el árbol completo de `main` se completará inmediatamente tras fusionar el PR #67 y ejecutar el primer análisis `push` en `main`.

---

## 2. Detalle del Quality Gate pre-migración (`main`)

Período de New Code: `previous_version` desde `2026-11-22T19:20:07+0000`.

| Condición | Umbral | Valor observado | Estado |
| --- | --- | --- | --- |
| `new_security_rating` | `<= 1` (A) | `3` (C) | **ERROR** |
| `new_reliability_rating` | `<= 1` (A) | `1` (A) | OK |
| `new_maintainability_rating` | `<= 1` (A) | `1` (A) | OK |
| `new_duplicated_lines_density` | `<= 3,0 %` | `1,5 %` | OK |
| `new_security_hotspots_reviewed` | `>= 100 %` | `100,0 %` | OK |
| `new_coverage` | `>= 80 %` | _Sin datos en Análisis Automático_ | N/A |

---

## 3. Inventario crítico pre-migración (`4` Vulnerabilidades y `9` Bugs)

### 3.1 Vulnerabilidades abiertas (4) — Objetivo `QA-01.2`

| Issue Key | Regla | Severidad | Archivo y línea | Descripción |
| --- | --- | --- | --- | --- |
| `AaIEs9gOzNNCcgBTX7TK` | `githubactions:S8541` | MAJOR | `.github/workflows/browser-smoke.yml:26` | `pip install` sin `--only-binary :all:` |
| `AaIEs9gOzNNCcgBTX7TL` | `githubactions:S8544` | MAJOR | `.github/workflows/browser-smoke.yml:26` | Dependencias Python sin lock de versiones resueltas |
| `AaIE5IkeMDFofecq4Q0e` | `githubactions:S8543` | MAJOR | `.github/workflows/browser-smoke.yml:32` | `npm install` sin lock estricto (`npm ci`) |
| `AaIEtAyrOxTf-myh2C6y` | `javascript:S2245` | MAJOR | `app/digitalizar.html:270` | Uso de PRNG no criptográfico (`Math.random()`) |

### 3.2 Bugs abiertos (9) — Objetivo `QA-01.2`

| Issue Key | Regla | Severidad | Archivo y línea | Descripción |
| --- | --- | --- | --- | --- |
| `AaIEs9hzzNNCcgBTX7TU` .. `AaIEs9hzzNNCcgBTX7Tb` (×8) | `css:S4649` | MAJOR | `app/index.html:9` | Falta familia tipográfica genérica en `font-family` |
| `AaIEs9hzzNNCcgBTX7TQ` | `Web:InputWithoutLabelCheck` | MAJOR | `app/index.html:34` | Campo `<input>` sin `<label>` asociado |

---

## 4. Distribución total de las 272 incidencias pre-migración

### 4.1 Por severidad, categoría y calidad de software

| Dimensión | Desglose |
| --- | --- |
| **Tipo** | `CODE_SMELL`: 259 · `BUG`: 9 · `VULNERABILITY`: 4 |
| **Severidad** | `CRITICAL`: 56 · `MAJOR`: 93 · `MINOR`: 123 |
| **Impacto Clean Code** | `MAINTAINABILITY`: 259 · `RELIABILITY`: 72 · `SECURITY`: 4 _(una incidencia puede impactar más de una dimensión)_ |
| **Lenguaje / analizador** | `javascript`: 188 · `plsql`: 40 · `typescript`: 13 · `css`: 12 · `Web`: 9 · `python`: 7 · `githubactions`: 3 |
| **Directorio raíz** | `app`: 145 · `tests`: 62 · `docs`: 25 · `server`: 15 · `supabase`: 13 · `scripts`: 9 · `.github`: 3 |

### 4.2 Distribución completa por regla (30 reglas, 272 incidencias)

| Regla | Cantidad | Corte previsto | Observaciones |
| --- | ---: | --- | --- |
| `javascript:S2681` | 52 | `QA-01.4` | Bloques multilínea / llaves omitidas |
| `javascript:S7723` | 51 | `QA-01.4` | `Error(...)` sin `new` |
| `javascript:S9382` | 47 | `QA-01.4` | Patrones modernos JS / declaraciones |
| `plsql:S1192` | 40 | `QA-01.1` / `QA-01.4` | SQL PostgreSQL analizado con perfil Oracle PL/SQL; **no alterar `docs/sql/cloud_03_5c3b2a_closed_rpc.sql`** (hash MD5 `E.5.6`) |
| `javascript:S3776` | 15 | `QA-01.3` | Complejidad cognitiva (concentrada en `app/sync-*.mjs` y tests de sync) |
| `css:S4649` | 8 | `QA-01.2` | Bugs de `font-family` en `app/index.html:9` |
| `javascript:S6582` | 7 | `QA-01.4` | Optional chaining |
| `typescript:S7723` | 7 | `QA-01.4` | `supabase/functions/archivito-sync-incremental/index.ts` |
| `Web:S6819` | 7 | `QA-01.3` / `QA-01.4` | Semántica HTML / roles ARIA |
| `python:S9073` | 6 | `QA-01.4` | Pruebas Python (`tests/`) |
| `javascript:S3358` | 5 | `QA-01.3` | Operadores ternarios anidados |
| `typescript:S2681` | 4 | `QA-01.4` | `supabase/functions/archivito-sync-incremental/index.ts` |
| `javascript:S7758` | 3 | `QA-01.4` | `codePointAt` / string APIs |
| `javascript:S7781` | 2 | `QA-01.4` | `replaceAll` |
| `css:S7924` | 2 | `QA-01.2` / `QA-01.4` | Contraste / CSS |
| `css:S9449` | 2 | `QA-01.4` | CSS moderno |
| Otras 14 reglas (×1 c/u) | 14 | `QA-01.2`–`QA-01.4` | `githubactions:S8541`, `S8543`, `S8544`, `javascript:S2245`, `Web:InputWithoutLabelCheck`, `Web:S5255`, `typescript:S3776`, `typescript:S9382`, `python:S5899`, `javascript:S1788`, `S6353`, `S7721`, `S7776`, `S7784` |

### 4.3 Archivos con mayor concentración de incidencias (Top 15)

| Archivo | Incidencias |
| --- | ---: |
| `app/sync-incremental-remote.mjs` | 21 |
| `app/sync-incremental-local.mjs` | 19 |
| `app/sync-incremental.mjs` | 19 |
| `app/index.html` | 16 |
| `tests/test_sync_incremental_remote.mjs` | 14 |
| `supabase/functions/archivito-sync-incremental/index.ts` | 13 |
| `app/sync-v3-contract.mjs` | 13 |
| `app/session-key.mjs` | 12 |
| `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` _(MD5 bloqueado por `E.5.6`)_ | 10 |
| `tests/test_sync_incremental_service.mjs` | 9 |
| `scripts/build-pages.mjs` | 9 |
| `docs/sql/cloud_03_5c3b3d3_http_acl_candidate.sql` | 8 |
| `server/sync-incremental-fenced-service.mjs` | 8 |
| `tests/sql/cloud_03_5c3a2_incremental_transaction_lab.sql` | 8 |
| `server/sync-incremental-service.mjs` | 7 |

---

## 5. Línea base local de cobertura JavaScript (`QA-01.0E`)

Ejecutado con `npm run test:coverage` (Node.js `v22.23.5`, 16 archivos de prueba unitaria JS, **81/81 pruebas aprobadas**, reporte validado en `coverage/lcov.info` de 53 KiB):

| Archivo | Líneas | Ramas | Funciones |
| --- | ---: | ---: | ---: |
| `app/auth-access.mjs` | 15/15 (100,00 %) | 13/14 (92,86 %) | 1/1 (100,00 %) |
| `app/backup-plan.js` | 242/265 (91,32 %) | 56/84 (66,67 %) | 13/13 (100,00 %) |
| `app/image-mobile.js` | 264/368 (71,74 %) | 104/150 (69,33 %) | 17/23 (73,91 %) |
| `app/paper-math.js` | 61/61 (100,00 %) | 25/27 (92,59 %) | 10/10 (100,00 %) |
| `app/perspective.js` | 119/123 (96,75 %) | 40/48 (83,33 %) | 16/16 (100,00 %) |
| `app/session-key.mjs` | 60/67 (89,55 %) | 33/39 (84,62 %) | 12/13 (92,31 %) |
| `app/shared-crypto.mjs` | 92/92 (100,00 %) | 40/48 (83,33 %) | 16/16 (100,00 %) |
| `app/sync-incremental-remote.mjs` | 117/117 (100,00 %) | 90/135 (66,67 %) | 19/23 (82,61 %) |
| `app/sync-incremental-retention.mjs` | 80/80 (100,00 %) | 63/69 (91,30 %) | 12/12 (100,00 %) |
| `app/sync-incremental-transport.mjs` | 124/124 (100,00 %) | 101/129 (78,29 %) | 29/30 (96,67 %) |
| `app/sync-incremental-wire.mjs` | 71/71 (100,00 %) | 54/63 (85,71 %) | 17/17 (100,00 %) |
| `app/sync-incremental.mjs` | 160/160 (100,00 %) | 122/144 (84,72 %) | 22/22 (100,00 %) |
| `app/sync-retention-approval.mjs` | 61/61 (100,00 %) | 56/61 (91,80 %) | 28/33 (84,85 %) |
| `app/sync-v3-contract.mjs` | 120/121 (99,17 %) | 92/109 (84,40 %) | 19/19 (100,00 %) |
| `scripts/coverage/lcov-validator.mjs` | 242/244 (99,18 %) | 75/76 (98,68 %) | 12/13 (92,31 %) |
| `scripts/coverage/run-js-coverage.mjs` | 87/97 (89,69 %) | 16/23 (69,57 %) | 8/8 (100,00 %) |
| `server/sync-incremental-fenced-service.mjs` | 61/61 (100,00 %) | 49/56 (87,50 %) | 14/14 (100,00 %) |
| `server/sync-incremental-service.mjs` | 100/100 (100,00 %) | 57/88 (64,77 %) | 22/22 (100,00 %) |
| **Total (18 archivos instrumentados)** | **2.076/2.227 (93,22 %)** | **1.086/1.363 (79,68 %)** | **287/305 (94,10 %)** |

---

## 6. Comandos de reproducción

Los datos de esta línea base se pueden reproducir en cualquier momento contra la API pública de SonarCloud y la suite local:

```bash
# Métricas y estado del Quality Gate en SonarCloud
curl -s "https://sonarcloud.io/api/measures/component?component=leandrito369_archivito&metricKeys=alert_status,bugs,vulnerabilities,code_smells,security_hotspots,security_rating,reliability_rating,sqale_rating,coverage,duplicated_lines_density,ncloc,complexity,cognitive_complexity,files"
curl -s "https://sonarcloud.io/api/qualitygates/project_status?projectKey=leandrito369_archivito"
curl -s "https://sonarcloud.io/api/issues/search?componentKeys=leandrito369_archivito&statuses=OPEN,CONFIRMED,REOPENED&ps=500&p=1"

# Cobertura JavaScript LCOV local + validación estricta
npm run test:coverage
```
