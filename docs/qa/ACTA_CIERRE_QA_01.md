# Acta de cierre formal — Plan Rector `QA-01` (Revisión 02)
## Certificación integral de saneamiento de deuda técnica de Archivito

- **Repositorio:** `leandrito369/archivito`
- **Organización / Proyecto SonarCloud:** `leandrolobayan` / `leandrito369_archivito`
- **Plan rector de referencia:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02)
- **Corte de certificación (`QA-01.6`):** `main` — **`c6909299333a2647121c52504e970837a16198c1`** (integración de PR #86 `QA-01.5B`, `2026-12-10T13:35:51Z`)
- **Análisis SonarCloud certificado:** **`19fe0496-5d81-410d-89d1-333c4cd17dba`** (`2026-12-10T13:36:59+0000`, `projectVersion = 0.3.1`, workflow CI `48558057426` ✅)
- **Fecha de emisión del acta:** 10/12/2026
- **Dictamen final:** **APROBADO Y CERRADO AL 100 %** (todos los criterios de *Definition of Done* de §8 del Plan Rector satisfechos con evidencia verificada en `main`).

---

## 1. Resumen ejecutivo del saneamiento (`QA-01.0` → `QA-01.6`)

Entre el **30/11/2026** y el **10/12/2026** se ejecutó de punta a punta el **Plan Rector `QA-01` (Revisión 02)** mediante **20 Pull Requests secuenciales (`#67`–`#86`)**, cada uno con pruebas de regresión, verificación de CI y SonarCloud en `main` y autorización explícita previa al merge, sin alterar funcionalidades de negocio, sin romper compatibilidad v1–v4, sin tocar originales fotográficos ni abrir despliegues remotos.

| Dimensión de calidad | Recalibrada definitiva (`4b896a5` · `QA-01.1R`+`01.2A`) | Estado certificado final (`c690929` · `QA-01.5B`/`01.6`) | Variación verificada |
| --- | ---: | ---: | ---: |
| **Quality Gate (`Sonar way`)** | `OK` (`87,9 %` cob. nueva) | **`OK` (`93,9 %` cob. nueva · `0,0 %` dup.)** | **6/6 condiciones PASS** |
| **Vulnerabilidades / Security Rating** | `1` (`C / 3.0`) _(4 antes de `01.2A`)_ | **`0` (`A / 1.0`)** | **`-4` reales (`100 %` erradicadas)** |
| **Bugs / Reliability Rating** | `12` (`C / 3.0`) | **`0` (`A / 1.0`)** | **`-12` reales (`100 %` erradicados)** |
| **Security Hotspots** | `0` | **`0`** (`100 %` revisados) | **Estable (`0`)** |
| **Code Smells / Maintainability Rating** | `249` (`A / 1.0`) | **`40` (`A / 1.0`) — `0` `Pendiente`** | **`-209` cerrados (`-83,9 %`)** |
| **Deuda técnica abierta (`sqale_index`)** | `1.405 min` (`23h 25m`) _(`1.443 min` total)_ | **`188 min` (`3h 08m`)** | **`-1.255 min` (`-87,0 %`)** |
| **Cobertura global (`coverage`)** | `70,3 %` | **`90,9 %`** | **`+20,6` pp (meta `>= 80 %` superada)** |
| **Cobertura de líneas (`line_coverage`)** | `66,6 %` (`2.492 / 3.744`) | **`94,0 %` (`4.939 / 5.255`)** | **`+27,4` pp (`+2.447` líneas cubiertas)** |
| **Cobertura de ramas (`branch_coverage`)** | `79,5 %` (`1.212 / 1.525`) | **`84,7 %` (`2.188 / 2.583`)** | **`+5,2` pp (`+976` ramas cubiertas)** |
| **Cobertura New Code (`new_coverage`)** | `87,9 %` | **`93,9 %` (`93,87 %`)** | **`+6,0` pp (meta `>= 80 %` superada)** |
| **Duplicación global / New Code** | `2,1 %` (`2` bloques SQL) / `0,0 %` | **`1,8 %` (`2` bloques SQL) / `0,0 %`** | **`-0,3` pp (`0` duplicación JS/TS)** |
| **Módulos JS/TS sin UDG (`detectBundles=false`)** | `0` (`57/57` en `4b896a5`; `11` omitidos antes) | **`0` (`34/34` UDG en caché, `0` sin UDG)** | **Punto ciego eliminado 100 %** |
| **Usos de `NOSONAR` / rebajas de umbral** | `0` / `0` | **`0` / `0`** | **Integridad de medición 100 %** |

---

## 2. Evolución completa verificada en `main` (`5dacb047` → `c690929`)

| Hito / Corte | Commit `main` | PRs | Análisis SonarCloud | Abiertas (`V / B / S`) | `sqale_index` | Cob. global | Cob. New Code | Ratings (`S/R/M`) |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| Pre-migración (Automático) | `5dacb047` | — | `84a3b920-...` | `272` (`4 / 9 / 259`) | — | `0,0 %` | — | `C / C / A` |
| `QA-01.0` — Migración CI + LCOV | `eb7b490` | #67 | `cb84ce9d-...` | `217` (`4 / 9 / 204`) | — | `77,5 %` | `76,8 %` | `C / C / A` |
| `QA-01.1` — Diagnóstico + `0.4B` | `90ec57b` / `2a7009e` | #66, #68 | `1599a6bc-...` / `da366be1-...` | `216` (`4 / 9 / 203`) | `1.160 min` | `78,5 %` | `93,3 %` | `C / C / A` |
| `QA-01.1R` + `01.2A` — Recalibrada | `4b896a5` | #69, #70, #71 | `e1b4b416-...` | `262` (`1 / 12 / 249`) | `1.405 min` | `70,3 %` | `87,9 %` | `C / C / A` |
| `QA-01.2` — Seguridad y fiabilidad | `27e45e8` / `64861d5` | #72–#76 | `a76a5a7f-...` | `249` (`0 / 0 / 249`) | `1.405 min` | `73,6 %` | `88,7 %` | **`A / A / A`** |
| `QA-01.3` — Complejidad cognitiva | `c54b5a3` | #77–#80 | `055f1a23-...` | `186` (`0 / 0 / 186`) | `899 min` | `81,3 %` | `93,2 %` | **`A / A / A`** |
| `QA-01.4` — Saneamiento semántico y SQL | `e881764` | #81–#85 | `47545d53-...` | `40` (`0 / 0 / 40`) | `188 min` | `83,6 %` | `92,0 %` | **`A / A / A`** |
| **`QA-01.5B` / `01.6` — Cobertura y cierre** | **`c690929`** | **#86** | **`19fe0496-...`** | **`40` (`0 / 0 / 40`)** | **`188 min`** | **`90,9 %`** | **`93,9 %`** | **`A / A / A`** |

> **Nota de transparencia contable:** la variación `-55` entre `5dacb047` y `eb7b490` corresponde exclusivamente a la reclasificación `FIL → UTS` de `tests/` (no contabilizada como correcciones). El aumento `+49` en `QA-01.1R` corresponde a deuda preexistente revelada al desactivar `detectBundles`. Todas las **225 incidencias cerradas** del inventario recalibrado corresponden a correcciones reales verificadas sobre `main`.

---

## 3. Trazabilidad completa del inventario (`INVENTARIO_SONARCLOUD.csv` vs SonarCloud vivo)

Auditoría ejecutada el `2026-12-10` contra la API viva de SonarCloud (`/api/issues/search?statuses=OPEN,CONFIRMED,REOPENED`) sobre el análisis `19fe0496-5d81-410d-89d1-333c4cd17dba` (`main` `c690929`):

| Estado de trazabilidad en [INVENTARIO_SONARCLOUD.csv](./INVENTARIO_SONARCLOUD.csv) | Cantidad | Porcentaje | Esfuerzo abierto | Evidencia documental |
| --- | ---: | ---: | ---: | --- |
| `Corregida` | **225** | `84,91 %` | `0 min` | PR #70–#84 verificados en `main` (`0` vulns, `0` bugs, `0` complejidad, `0` HTML/CSS/Py) |
| `Justificada` (`javascript:S9382` secuencialidad obligatoria) | **28** | `10,57 %` | `140 min` | [QA_01_4B_ASINCRONIA_S9382.md](./QA_01_4B_ASINCRONIA_S9382.md) (PR #82 → `64c3dc6`) |
| `Restringida (MD5 E.5.6)` (`plsql:S1192` en `cloud_03_5c3b2a_closed_rpc.sql`) | **10** | `3,77 %` | `40 min` | [QA_01_4D_SQL_POSTGRESQL.md](./QA_01_4D_SQL_POSTGRESQL.md) (PR #84 → `3d78202`) |
| `Falso positivo` (`plsql:S1192` en regexes DDL `CHECK` PostgreSQL) | **2** | `0,75 %` | `8 min` | [QA_01_4D_SQL_POSTGRESQL.md](./QA_01_4D_SQL_POSTGRESQL.md) (PR #84 → `3d78202`) |
| `Pendiente` / `En análisis` / `En corrección` / `Diferida` | **0** | `0,00 %` | `0 min` | — |
| **Total reconciliado** | **265** | **100,00 %** | **`188 min`** | **Paridad 1-a-1 exacta (`Live - CSV = ∅`, `CSV - Live = ∅`)** |

---

## 4. Auditoría de Pull Requests integrados (`#67`–`#86`)

| PR | Corte | Merge SHA en `main` | Resultado verificado |
| ---: | --- | --- | --- |
| **#67** | `QA-01.0` | `eb7b490` | Migración SonarCloud a CI (`SONAR_TOKEN`), `sonar-project.properties` y cobertura LCOV nativa. |
| **#68** | `QA-01.1` | `2a7009e` | Diagnóstico inicial, inventario histórico (`216` incidencias) y detección de punto ciego `detectBundles`. |
| **#69** | `QA-01.1R` | `4cc0415` | Activación `sonar.javascript.detectBundles=false` y adopción del Plan Rector Revisión 02. |
| **#70** | `QA-01.2A` | `4b896a5` | Seguridad de cadena de suministro CI (`-3` vulnerabilidades `S8541`/`S8543`/`S8544`, SHAs fijos, lockfiles `--require-hashes`). |
| **#71** | `QA-01.1R` | `2c5dfc4` | Reconciliación definitiva del inventario en `main` (`+49` hallazgos revelados, `57/57` archivos analizados). |
| **#72** | `QA-01.2B` | `c5fa270` | Reemplazo de `Math.random()` por `secureUuid()` fail-closed (`-1` vulnerabilidad `S2245` → **`0` vulns / Security `A`**). |
| **#73** | `QA-01.2C` | `8bb1e6e` | Corrección de `8` `css:S4649` y `1` `Web:InputWithoutLabelCheck` (`#backup-file`) en `app/index.html` (`-9` bugs). |
| **#74** | `QA-01.2D` | `27e45e8` | Corrección de `3` bugs recalibrados (`S7727`, `S9383` × 2) → **`0` bugs / Reliability `A` / `A/A/A` global**. |
| **#75–#76** | `QA-01.2` | `6f8c48d` / `64861d5` | Registro de cierre verificado 100 % de `QA-01.2` en inventario y documentos vivos. |
| **#77** | `QA-01.3A` | `2295f2e` | Reducción de complejidad cognitiva en `sync-incremental-retention.mjs` y `sync-v3-contract.mjs` (`-11` smells). |
| **#78** | `QA-01.3B` | `9845d09` | Descomposición de motor incremental (`sync-incremental*.mjs`, `-36` smells; cobertura global cruza `80,0 %`). |
| **#79** | `QA-01.3C` | `63ec58a` | Reducción de complejidad en `auth-entry.js`, `digitalizar.html` y módulos UI recalibrados (`-10` smells). |
| **#80** | `QA-01.3D` | `c54b5a3` | Complejidad en Edge Function y servicios (`-6` smells → **`QA-01.3` 100 % cerrado**, `81,3 %` cobertura). |
| **#81** | `QA-01.4A` | `3d0bda8` | Saneamiento de estilo JS/TS (`-104` smells, `83,4 %` cobertura). |
| **#82** | `QA-01.4B` | `64c3dc6` | Auditoría caso por caso de `39` `S9382` (`-11` paralelizados con seguridad + `28` secuenciales `Justificada`). |
| **#83** | `QA-01.4C` | `488435b` | Saneamiento completo HTML/CSS/Python (`-18` smells → `0` incidencias HTML/CSS/Python). |
| **#84** | `QA-01.4D` | `3d78202` | Tratamiento de `25` `plsql:S1192` (`-13` constantes PostgreSQL 17, `10` `Restringida` MD5 `E.5.6`, `2` `Falso positivo` → **`0` `Pendiente`**). |
| **#85** | `QA-01.4E` | `e881764` | Auditoría forense de `198` archivos: eliminación de `4` símbolos muertos confirmados → **`QA-01.4` 100 % cerrado**. |
| **#86** | `QA-01.5B` | `c690929` | Endurecimiento de `lcov-validator.mjs` y ampliación de suites unitarias (`31` módulos LCOV `97,86 %` → **`90,9 %` global SonarCloud**). |

---

## 5. Certificación funcional, cobertura y recertificación Cloud local (`E.3`–`E.5.6`)

### 5.1 Suites funcionales, cobertura y build estático sobre `main` (`c690929`)
- **Cobertura unitaria JS/LCOV (`npm run test:coverage` local + CI `48558057426` ✅):** **`121/121` PASS**, `31` módulos productivos instrumentados: **`4.939 / 5.047` líneas (`97,86 %`)**, **`2.188 / 2.583` ramas (`84,71 %`)**, **`649 / 683` funciones (`95,02 %`)**. Todos los módulos sensibles (criptografía, preservación, backup v4, auth, persistencia, motor incremental y servidor) superan **`>= 93 %`** de líneas.
- **Navegador real Chromium + Firefox (`browser-smoke.yml`, run `48558057500` ✅):** **`28/28` pruebas E2E PASS** (`55,83 s`: CRUD IndexedDB, digitalización/perspectiva, visor Three.js 3D/fallback 2D, EXIF/HEIC móvil, SHA-256/duplicados/papelera, respaldo cifrado v4 en Chromium y Firefox reales) + `5/5` `test_perspective.cjs` + `5/5` `test_paper_math.cjs`.
- **Compilación estática Cloudflare Pages sin despliegue (`pages-build.yml`, run `48558057548` ✅ + local):** `dist/` generado con `19` archivos limpios (sin `node_modules`, sin laboratorios ni datos privados) y **`4/4` `test_pages_build.mjs` PASS**.

### 5.2 Recertificación Cloud local (`E.3`–`E.5.6`) e invariantes criptográficos/SQL
- **Integridad de hash MD5 `E.5.6` (verificada sobre `c690929`):**
  - `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` `prosrc` MD5 = **`2ba9746fdc9d7ae955832f7c07bf1ead`** (exacto; SHA-256 del archivo: `fda54961677604f71908e2c89d27c9a48b60fe309daa0f115b34993042f0bfdd`).
  - Parche quirúrgico `do $e56_step$` (`docs/sql/cloud_03_5c3b3d3_http_acl_candidate.sql`): valida y produce exactamente `prosrc` MD5 = **`d010b597b7cc21cae66b9fa09d01e3d0`**.
- **PostgreSQL 17 aislado (`incremental-cert-sql.yml`, run `48558327094` ✅ ejecutado el `10/12/2026` directamente sobre `main` `c690929`):** PASS completo de carreras multisesión CAS, rollback de fencing y privilegios efectivos no-superuser + puentes privados `E.5.6`.
- **Ciclo de sesión offline (`test_incremental_session_lifecycle.py`):** **`5/5` PASS** en ejecución local sobre `c690929` (y CI `46445499669` ✅).
- **Stack local Deno + PostgreSQL 17 + Supabase (`E.3`, `E.4`, `E.5`):** certificados en verde sobre `e881764` (PR #85 — último commit que modificó `app/`; `git diff --stat e881764..c690929` confirma cero cambios en `app/`, `server/`, `docs/sql/` y `supabase/`):
  - `closed-runtime` (`48458970034` ✅)
  - `supabase-local` — `E.3` (`48458970465` ✅)
  - `supabase-lifecycle` — `E.4` (`48458970293` ✅)
  - `supabase-promotion` — `E.5` (`48458970579` ✅)
- **Fixture aislado A/B/C (`incremental-cert-fixture.yml`):** PASS (`46445499575` ✅; archivos de fixture sin modificaciones posteriores).

---

## 6. Auditoría remota solo lectura y gobernanza

1. **Gate incremental `hard-closed` en código SQL:** confirmado `inc_gate_hard_closed` en `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` y `enabled boolean not null default false` en `docs/sql/cloud_03_5c3b1_candidate.sql`.
2. **Sonda HTTP negativa solo lectura (`incremental-closed-http.yml`, run `48558334689` del `10/12/2026` sobre `c690929`):**
   - Los 5 casos negativos (`preflight`, `no_token`, `invalid_token`, `wrong_origin`, `wrong_method`) devolvieron `transport_unavailable` (`URLError`).
   - La verificación DNS de solo lectura confirmó `gaierror [Errno -2] Name or service not known` (`NXDOMAIN`) para `pjzathwsanxenmjmeizg.supabase.co`, comportamiento consistente con un proyecto Supabase Free pausado por inactividad tras la última sonda activa en verde del `30/11/2026` (`run 46445499735` ✅).
   - **Conclusión de seguridad:** no existe endpoint remoto abierto ni expuesto; cuando el propietario decida reactivar el proyecto Hosted para `CLOUD-01`, deberá volver a ejecutar `incremental-closed-http.yml` antes de cualquier intervención remota.
3. **Ausencia de despliegues no autorizados:**
   - `repos/leandrito369/archivito/deployments`: **`0`** despliegues registrados.
   - Cloudflare Pages `Workers Builds`: ausente en `main`.
   - `Supabase Preview`: `skipped` en todos los commits y PRs.
4. **Privacidad, higiene de código y flujo Git:**
   - `0` ocurrencias de `NOSONAR` en `app/`, `server/`, `scripts/`, `supabase/` y `docs/sql/`.
   - `0` fotografías personales, cartas reales, backups privados, emails, UIDs reales o secretos en el repositorio.
   - `0` rebases, amends, force-pushes ni auto-merges en toda la ejecución de `QA-01`.
   - Únicos issues abiertos en el repositorio: `#13` (`CLOUD-01`), `#14` (`CLOUD-02`), `#15` (`CLOUD-03`) y `#16` (`CLOUD-04`).

---

## 7. Verificación punto por punto del *Definition of Done* (`PLAN_RECTOR_QA_01.md` §8)

| Criterio de cierre (`§8`) | Estado | Evidencia verificada |
| --- | :---: | --- |
| Alcance de análisis confiable (`sonar.javascript.detectBundles=false`) | ✅ | `34 UDG(s) cached, 0 source file(s) without a UDG` en `48558057426` (`c690929`). |
| Todas las incidencias trazadas individualmente (`0` `Pendiente`) | ✅ | `265/265` filas en `INVENTARIO_SONARCLOUD.csv` (`225` Corregida, `28` Justificada, `10` Restringida, `2` Falso positivo, `0` Pendiente); paridad 1-a-1 con `40` abiertas. |
| Sin vulnerabilidades ni bugs confirmados pendientes ni hotspots sin revisar | ✅ | `0` vulnerabilidades (`A`), `0` bugs (`A`), `0` hotspots (`100 %` revisados). |
| Objetivos de cobertura real satisfechos (`>= 80 %` New Code y Overall recalibrado) | ✅ | **`90,9 %` Overall** (`94,0 %` líneas / `84,7 %` ramas) y **`93,9 %` New Code**; todos los módulos sensibles `>= 93 %` en LCOV. |
| Quality Gate en `PASS` (`OK`) sin atajos | ✅ | `Sonar way = OK` (6/6 condiciones), `0` `NOSONAR`, `0` rebajas de umbral. |
| Suites funcionales y Cloud locales (`E.3`–`E.5.6`) aprobadas | ✅ | `121/121` Node, `28/28` Playwright Chromium+Firefox, `4/4` Pages, `5/5` session lifecycle, `sql-lab` (`48558327094`), `closed-runtime` + `E.3`/`E.4`/`E.5` (`48458970034`–`48458970579`). |
| Gate remoto `hard-closed` y sin despliegues no autorizados | ✅ | `inc_gate_hard_closed` + `enabled=false`; endpoint Hosted `NXDOMAIN`/pausado; `0` deployments; `Workers Builds` inactivo; `Supabase Preview: skipped`. |
| Emisión de `docs/qa/ACTA_CIERRE_QA_01.md` y sincronización de `ROADMAP.md` | ✅ | Emitida en `QA-01.6` junto con la actualización de `docs/ROADMAP.md`, `docs/MAPA_FUNCIONAL_Y_PRIORIDADES.md` y documentos `docs/qa/*`. |

---

## 8. Próximos pasos habilitados tras el cierre de `QA-01`

Con la deuda técnica saneada y la base certificada en `A/A/A` y `90,9 %` de cobertura real, quedan habilitadas las dos líneas de producto definidas en [ROADMAP.md](../ROADMAP.md):

1. **Línea local-first (`0.5A` → `0.5B`):**
   - **`0.5A`:** PWA instalable con caché offline real (`RF-30`), colecciones temáticas (`RF-22`), vínculo sobre → carta → hojas (`RF-21`) y metadatos de procedencia (`RF-23`).
   - **`0.5B`:** transcripción manual buscable por cara (`RF-27`), captura por cámara/lote (`RF-26`) y detección asistida de bordes corregible (`RF-25`).
2. **Línea web compartida (`1.0` — Issues `#13`–`#16`):**
   - Conectar en la UI principal (`app/index.html` / `app/acceso.html`) el motor incremental y criptográfico `E.5.6` ya certificado (`CLOUD-02` / `CLOUD-03`), y activar Cloudflare Pages + Supabase Hosted (`CLOUD-01` / `CLOUD-04`) solo cuando el propietario lo decida expresamente.
