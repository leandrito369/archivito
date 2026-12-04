# QA-01.1R — Recalibración del alcance de SonarJS y estrategia SQL PostgreSQL

- **Rama de recalibración:** `qa/01-1r-recalibracion-sonarjs` (PR #69 → `4cc0415`) y reconciliación en `qa/01-1r-reconciliacion-main` (sobre `main` `4b896a5914f3db914bbf7241b4534ce8a9c29e05`)
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02)
- **Inventario histórico preservado (`216` filas):** [INVENTARIO_SONARCLOUD_PRE_RECALIBRACION.csv](./INVENTARIO_SONARCLOUD_PRE_RECALIBRACION.csv)
- **Inventario activo reconciliado (`265` filas: `3` corregidas `QA-01.2A` + `262` abiertas):** [INVENTARIO_SONARCLOUD.csv](./INVENTARIO_SONARCLOUD.csv)
- **Línea base evolutiva:** [LINEA_BASE_CALIDAD.md](./LINEA_BASE_CALIDAD.md)
- **Estado del corte:** **Cerrado y reconciliado en `main` (`4b896a5`, análisis SonarCloud `e1b4b416-3b83-4385-8718-06f20aae8f8b`, workflow `47209301827`).**

---

## 1. `QA-01.1R-A` — Línea base pre-recalibración preservada

Verificada en vivo contra la API pública de SonarCloud antes de modificar `sonar-project.properties`:

| Parámetro | Valor verificado pre-recalibración |
| --- | --- |
| **Commit `main`** | `2a7009e7cdb439c787dad1896b5a271dafc53c2a` (integración PR #68, 0 cambios funcionales respecto de `90ec57b`) |
| **Análisis SonarCloud ID** | `da366be1-4b10-445c-ad7c-e987515263a8` (`2026-11-30T14:27:44+0000`, workflow `46439125971`) |
| **Quality Gate (`Sonar way`, ID `9`)** | `OK` en New Code (período `previous_version` desde `2026-11-30T01:39:33+0000`) |
| **Perfiles activos** | `Sonar way comprehensive` en los 6 lenguajes (`js`, `plsql`, `py`, `ts`, `web`, `yaml`) |
| **Exclusiones vigentes** | `node_modules/**,dist/**,build/**,coverage/**,**/package-lock.json` (+ `**/build-wrapper-dump.json` heredada) |
| **Archivos (`FIL` / `UTS`)** | `60 FIL` / `47 UTS` |
| **Incidencias abiertas / Hotspots** | **216** (`4` vulns `C`, `9` bugs `C`, `203` smells `A`, `0` hotspots) |
| **Cobertura global / líneas / ramas / New Code** | `78,5 %` / `78,0 %` (2.492/3.196) / `79,5 %` (1.212/1.525) / `93,3 %` |
| **Duplicación / NCLOC / Complejidad** | `2,1 %` (2 bloques SQL) / `4.582` / `1.616` ciclomática / `1.143` cognitiva |
| **Respaldo inmutable del inventario** | [INVENTARIO_SONARCLOUD_PRE_RECALIBRACION.csv](./INVENTARIO_SONARCLOUD_PRE_RECALIBRACION.csv) (`216` filas íntegras) |

---

## 2. `QA-01.1R-B` — Cambio de configuración aplicado

Se añadió exclusivamente una directiva en [sonar-project.properties](../../sonar-project.properties), sin alterar código funcional, exclusiones, perfiles, umbrales ni período de New Code:

```properties
sonar.javascript.detectBundles=false
```

---

## 3. `QA-01.1R-C` — Verificación efectiva del alcance (evidencia comprobada en logs)

Se ejecutó un análisis completo de rama mediante `workflow_dispatch` sobre `qa/01-1r-recalibracion-sonarjs` (**run `46443523798`**, `2026-11-30T14:51Z`, `ANALYSIS SUCCESSFUL`):

| Señal del sensor SonarJS / SonarArchitecture | Antes (`main`, run `46433986991`) | Después (`qa/01-1r-recalibracion-sonarjs`, run `46443523798`) | Resultado |
| --- | --- | --- | --- |
| Advertencia `"automatically excluded because they looked like generated code"` | **Presente** (11 módulos omitidos) | **0 ocurrencias** | **Eliminada** |
| `Sensor JavaScript/TypeScript/CSS analysis` — archivos analizados | `46 / 46` | **`57 / 57` (`+11`)** | **+11 módulos efectivamente analizados** |
| `Architecture JS/TS UDG cache` — UDGs construidos | `23 UDG(s) cached` | **`34 UDG(s) cached` (`+11`)** | **100 % con grafo de dependencias** |
| `Architecture JS/TS UDG cache` — archivos fuente sin UDG | **`11 source file(s) without a UDG`** | **`0 source file(s) without a UDG`** | **0 puntos ciegos restantes** |
| Importación LCOV (`coverage/lcov.info`) | `Analysing [.../coverage/lcov.info]` (`54 ms`) | `Analysing [.../coverage/lcov.info]` (exitosa) | **Sin regresiones** |

### Los 11 módulos recuperados del punto ciego

1. `app/backup-v4.js` (464 líneas reales — antes `ncloc=null`, `lines_to_cover=null`)
2. `app/crypto-v4.js` (123 líneas reales — antes `ncloc=null`, `lines_to_cover=null`)
3. `app/capture-existing.js` (170 líneas reales — antes `ncloc=null`, `lines_to_cover=null`)
4. `app/visor-3d-data.js` (115 líneas reales — antes `ncloc=null`, `lines_to_cover=null`)
5. `app/local-generation.js` (24 líneas reales — antes `ncloc=null`, `lines_to_cover=null`)
6. `app/archive-v3.js` (116 líneas reales — antes `ncloc=null`, `ltc=116`)
7. `app/backup-plan.js` (265 líneas reales — antes `ncloc=null`, `ltc=265`)
8. `app/image-mobile.js` (368 líneas reales — antes `ncloc=null`, `ltc=368`)
9. `app/paper-math.js` (61 líneas reales — antes `ncloc=null`, `ltc=61`)
10. `app/perspective.js` (123 líneas reales — antes `ncloc=null`, `ltc=123`)
11. `app/preservation.js` (361 líneas reales — antes `ncloc=null`, `ltc=361`)

### Limitación comprobada del plan gratuito de SonarCloud (bloqueo de lectura API en rama no-`main`)

Al consultar la API de SonarCloud sobre `branch=qa/01-1r-recalibracion-sonarjs`, SonarCloud devolvió:

```json
HTTP 403 {"errors":[{"msg":"Organization is not allowed to access data from non main branches."}]}
```

- En el plan gratuito de SonarCloud, las métricas detalladas, las incidencias de Overall Code y el árbol por archivo (`component_tree`) **solo son consultables sobre `main` y sobre diffs de Pull Request** (donde SonarJS solo evalúa archivos modificados en el PR, no los 11 archivos `app/*.js` intactos).
- **Consecuencia operativa honesta:**
  1. La prueba de análisis efectivo en logs (`46 → 57` archivos JS/TS/CSS y `0 source file(s) without a UDG`) ya quedó demostrada en `run 46443523798`.
  2. La verificación individual de `ncloc` / `lines_to_cover` / `violations` por cada uno de los 11 archivos y la reconciliación cuantitativa exacta de `QA-01.1R-D` (inventario recalibrado + clasificación de `QA-01.2D`) se ejecutará **inmediatamente después de autorizar e integrar este PR en `main`**, sobre el primer análisis `push` en `main` con `sonar.javascript.detectBundles=false`.
  3. **Regla ante fallo del Quality Gate post-fusión:** si la deuda preexistente recién descubierta en los 11 módulos (o el incremento legítimo del denominador de cobertura por `backup-v4.js`, `crypto-v4.js`, `capture-existing.js`, `visor-3d-data.js` y `local-generation.js`) produce un Quality Gate `ERROR` en `main`, se documentará como deuda preexistente recién expuesta — **sin reducir umbrales, sin ocultar incidencias y sin confundirlo con una regresión funcional**.

---

## 4. `QA-01.1R-D` — Tabla comparativa Antes / Después (reconciliación definitiva en `main` `4b896a5`)

Lectura completa sobre `main` tras fusionar **PR #69 (`4cc0415`, `QA-01.1R`)** y **PR #70 (`4b896a5`, `QA-01.2A`)** — análisis SonarCloud **`e1b4b416-3b83-4385-8718-06f20aae8f8b`** (`2026-12-03T21:43:12+0000`, workflow `47209301827` ✅; `pages-build` `47209301694` ✅; `browser-smoke` `47209301849` ✅):

| Indicador | Antes (`main` `2a7009e7` · `detectBundles=true`) | Después (`main` `4b896a5` · `detectBundles=false` + `QA-01.2A`) | Delta / lectura exacta |
| --- | ---: | ---: | --- |
| Archivos JS/TS/CSS analizados por SonarJS | `46` (`11` sin UDG) | **`57`** (`0` sin UDG) | **`+11`** módulos reales recuperados |
| Incidencias abiertas totales | `216` | **`262`** | **`-3`** cerradas en `QA-01.2A` + **`+49`** preexistentes reveladas en 11 módulos |
| Vulnerabilidades / Security Rating | `4` (`C / 3.0`) | **`1` (`C / 3.0`)** | **`-3`** (`S8541`, `S8543`, `S8544` cerradas en PR #70); resta solo `S2245` (`QA-01.2B`) |
| Bugs / Reliability Rating | `9` (`C / 3.0`) | **`12` (`C / 3.0`)** | **`+3`** bugs preexistentes revelados → asignados a **`QA-01.2D`** |
| Code Smells / Maintainability (`sqale_index`) | `203` (`A` · `1.160 min`) | **`249` (`A` · `1.405 min`)** | **`+46`** (`+6` a `QA-01.3`, `+13` a `QA-01.4B`, `+27` a `QA-01.4A`) |
| Security Hotspots | `0` | **`0`** | Sin hotspots nuevos |
| Esfuerzo total abierto | `1.363 min` (`22h 43m`) | **`1.443 min` (`24h 03m`)** | `-180 min` (`QA-01.2A`) `+260 min` (reveladas en 11 módulos) |
| Cobertura global (`coverage`) | `78,5 %` | **`70,3 %`** | Denominador real ampliado (`+548` líneas ejecutables en 5 módulos sin LCOV) |
| Cobertura líneas (`lines_to_cover` / `uncovered`) | `78,0 %` (`3.196` / `704`) | **`66,6 %` (`3.744` / `1.252`)** | Aumento legítimo del denominador (`+548` líneas reales) |
| Cobertura ramas (`conditions_to_cover` / `uncovered`) | `79,5 %` (`1.525` / `313`) | **`79,5 %` (`1.525` / `313`)** | Estable |
| Líneas productivas (`ncloc`) | `4.582` (`js=1.962`) | **`6.624` (`js=3.993`)** | **`+2.042`** líneas reales (2.031 JS + 11 YAML) |
| Complejidad ciclomática / cognitiva | `1.616` / `1.143` | **`2.572` / `2.055`** | Refleja el código real de los 11 módulos manuales |
| Duplicación global | `2,1 %` (`2` bloques SQL · `146` l.) | **`2,1 %` (`2` bloques SQL · `146` l.)** | `0` bloques duplicados nuevos en JS |
| Quality Gate New Code (`Sonar way`) | `OK` (`93,3 %` cob.) | **`OK` (`87,9 %` cob. · `0,0 %` dup.)** | Umbrales intactos y en verde |

### 4.1 Verificación individual de los 11 módulos recuperados en `main` (`4b896a5`)

| Módulo (`app/*.js`) | `ncloc` | `lines_to_cover` | `uncovered_lines` | Cobertura | Incidencias (`B` / `V` / `S`) | Complejidad (`cic` / `cog`) |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| `app/archive-v3.js` | `113` | `116` | `49` | `60,6 %` | `7` (**`1 B`**, `0 V`, `6 S`) | `74` / `78` |
| `app/backup-plan.js` | `242` | `265` | `23` | `85,4 %` | `4` (`0 B`, `0 V`, `4 S`) | `90` / `115` |
| `app/backup-v4.js` | `431` | `265` | `265` | `0,0 %` | `5` (`0 B`, `0 V`, `5 S`) | `131` / `88` |
| `app/capture-existing.js` | `164` | `112` | `112` | `0,0 %` | `1` (`0 B`, `0 V`, `1 S`) | `99` / `102` |
| `app/crypto-v4.js` | `117` | `61` | `61` | `0,0 %` | `14` (`0 B`, `0 V`, `14 S`) | `52` / `43` |
| `app/image-mobile.js` | `336` | `368` | `104` | `71,0 %` | `1` (`0 B`, `0 V`, `1 S`) | `179` / `190` |
| `app/local-generation.js` | `21` | `14` | `14` | `0,0 %` | `2` (`0 B`, `0 V`, `2 S`) | `13` / `3` |
| `app/paper-math.js` | `57` | `61` | `0` | `97,7 %` | `3` (`0 B`, `0 V`, `3 S`) | `32` / `26` |
| `app/perspective.js` | `110` | `123` | `4` | `93,0 %` | `2` (`0 B`, `0 V`, `2 S`) | `62` / `60` |
| `app/preservation.js` | `326` | `361` | `12` | `91,8 %` | `4` (`0 B`, `0 V`, `4 S`) | `139` / `158` |
| `app/visor-3d-data.js` | `114` | `96` | `96` | `0,0 %` | `6` (**`2 B`**, `0 V`, `4 S`) | `85` / `49` |
| **Total 11 módulos** | **`2.031`** | **`1.842`** | **`740`** | — | **`49` (`3 B`, `0 V`, `46 S`)** | **`956` / `912`** |

### 4.2 Asignación exacta de las 49 incidencias reveladas y cierre de `QA-01.2A`

- **Cerradas y verificadas en `main` (`4b896a5` — `QA-01.2A` / PR #70):** `AaIEs9gOzNNCcgBTX7TK` (`S8541`), `AaIEs9gOzNNCcgBTX7TL` (`S8544`), `AaIE5IkeMDFofecq4Q0e` (`S8543`) → marcadas **`Corregida`** en [INVENTARIO_SONARCLOUD.csv](./INVENTARIO_SONARCLOUD.csv).
- **Nuevos bugs asignados a `QA-01.2D` (`3` bugs, `15 min`):**
  1. `AaI93BKHFKYJujZFu1Vr` — `javascript:S7727` en `app/archive-v3.js:81` (`validateImage` pasado directo a `.forEach(...)`).
  2. `AaI93BJ_FKYJujZFu1Vh` — `javascript:S9383` en `app/visor-3d-data.js:74` (promesa flotante en `refresh()`).
  3. `AaI93BJ_FKYJujZFu1Vl` — `javascript:S9383` en `app/visor-3d-data.js:103` (promesa flotante en `#toggle-2d`).
- **Nuevos smells asignados a `QA-01.3` (`6` smells, `51 min`):** `javascript:S3776` × 5 (`archive-v3.js:63`, `backup-plan.js:106,174`, `image-mobile.js:164`, `perspective.js:41`) + `javascript:S3358` × 1 (`visor-3d-data.js:12`).
- **Nuevos smells asignados a `QA-01.4` (`40` smells, `194 min`):** `QA-01.4B` (`javascript:S9382` × 13 en `archive-v3.js`, `backup-v4.js`, `preservation.js`) y `QA-01.4A` (`S7723` × 20, `S6582` × 3, `S7786` × 2, `S7758` × 2).

---

## 5. `QA-01.1R-E` — Limitaciones del análisis SQL y estrategia PostgreSQL para `QA-01.4D`

### 5.1 Diagnóstico comprobado de las 51 advertencias PL/SQL sobre PostgreSQL

SonarCloud analiza todos los archivos `.sql` de `docs/sql/` con el analizador Oracle PL/SQL (`plsql`), generando:
- `WARN The Data Dictionary is not configured for the PLSQL analyzer...`
- **`25` incidencias `plsql:S1192`** (literales repetidos, de las cuales **`10`** están en `docs/sql/cloud_03_5c3b2a_closed_rpc.sql`, bloqueado por MD5 `E.5.6`).
- **`51` advertencias `Unable to fully parse`** en 7 archivos SQL (`cloud_03_5c3b3d3_http_acl_candidate.sql`: 20, `cert_fence_candidate.sql`: 9, `fenced_rpc_candidate.sql`: 9, `closed_rpc.sql`: 5, `storage_catalog.sql`: 3, `closed_fixture_provision.sql`: 3, `cloud_03_5c3b1_candidate.sql`: 2).

### 5.2 Construcciones PostgreSQL incompatibles verificadas en el código

Inspeccionando directamente `docs/sql/cloud_03_5c3b3d3_http_acl_candidate.sql` y `docs/sql/cloud_03_5c3b2a_closed_rpc.sql`, las construcciones nativas de PostgreSQL que el parser Oracle PL/SQL no reconoce son:
1. **Bloques anónimos dollar-quoted:** `do $$ declare ... begin ... end $$;` (y etiquetas personalizadas `$e56_bridge$`).
2. **Bucles y arrays PL/pgSQL:** `foreach t in array array['gates', ...] loop ... end loop;`.
3. **Atributos de función PostgreSQL:** `language plpgsql security definer set search_path='' set lock_timeout='5s'`.
4. **Políticas RLS nativas:** `create policy ... on ... for select/update to ... using(...) with check(...)`.
5. **Tipos y operadores JSONB / casteos PostgreSQL:** `jsonb`, `->`, `->>`, `::uuid`, `::bigint`, `is distinct from`, `for share`, `raise insufficient_privilege using message=...`.

### 5.3 Evaluación de herramientas complementarias compatibles con PostgreSQL

| Herramienta / control | Compatibilidad PostgreSQL | Fortaleza principal | Limitación / costo | Recomendación para `QA-01.4D` |
| --- | --- | --- | --- | --- |
| **PostgreSQL 17 real (`psql -v ON_ERROR_STOP=1` + tests SQL/ACL)** | **100 % nativa** (ya activa en `incremental-cert-sql.yml`, `incremental-cert-fixture.yml`, `incremental-closed-runtime.yml`, `incremental-supabase-*.yml`) | Valida sintaxis real, semántica transaccional, RLS, ACL, fencing, rollback y MD5 exacto | No realiza linting de estilo ni reglas estáticas de migraciones | **Mantener como fuente de verdad de corrección y seguridad SQL** |
| **`SQLFluff` (`--dialect postgres`)** | Muy alta (soporta DDL/DML PostgreSQL, políticas RLS y bloques PL/pgSQL con configuración) | Linting reproducible de estilo/estructura PostgreSQL en CLI/CI con reglas configurables | Puede requerir reglas selectivas para cuerpos `DO $$` / `CREATE FUNCTION ... AS $$` y dependencia Python adicional fijada con hashes | **Candidata principal complementaria** (solo lectura/reporte sin reescribir SQL certificado) |
| **`Squawk` (linter de migraciones PostgreSQL)** | Alta para DDL/migraciones PostgreSQL | Detecta bloqueos peligrosos en migraciones (`ADD COLUMN`, locks, índices no concurrentes) | Enfocada en migraciones DDL de producción, menor cobertura sobre cuerpos `plpgsql` | **Complemento opcional** para futuros DDL fuera de contratos certificados |
| **`plpgsql_check` (extensión PostgreSQL)** | 100 % nativa para funciones `plpgsql` | Análisis estático profundo de tipos, variables sin usar, columnas inexistentes y errores en tiempo de ejecución dentro de funciones `plpgsql` | Requiere compilar o imagen Postgres con extensión `plpgsql_check` en CI | **Evaluar en `QA-01.4D`** para verificación profunda de funciones RPC sin tocar `cloud_03_5c3b2a_closed_rpc.sql` |

### 5.4 Estrategia SQL definida (implementación trasladada a `QA-01.4D`)

1. **Preservación estricta del contrato `E.5.6`:** no alterar `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` (`prosrc` MD5 `2ba9746fdc9d7ae955832f7c07bf1ead`) ni los contratos ACL/fencing certificados por razones cosméticas.
2. **Sin `NOSONAR` ni exclusión ciega de `docs/sql/`:** toda deuda SQL se documenta y clasifica individualmente en `QA-01.4D` separando falsos ruidos de dialecto Oracle PL/SQL de hallazgos reales.
3. **Verificación complementaria nativa PostgreSQL en `QA-01.4D`:** mantener las suites reales sobre `postgres:17` como puerta de corrección y evaluar la incorporación acotada de `sqlfluff --dialect postgres` (o `plpgsql_check` en contenedor desechable) en modo no destructivo para nuevos scripts SQL.
