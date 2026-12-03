# QA-01.1R — Recalibración del alcance de SonarJS y estrategia SQL PostgreSQL

- **Rama de recalibración:** `qa/01-1r-recalibracion-sonarjs` (desde `main` `2a7009e7cdb439c787dad1896b5a271dafc53c2a`)
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02)
- **Inventario histórico preservado (`216` filas):** [INVENTARIO_SONARCLOUD_PRE_RECALIBRACION.csv](./INVENTARIO_SONARCLOUD_PRE_RECALIBRACION.csv)
- **Línea base evolutiva:** [LINEA_BASE_CALIDAD.md](./LINEA_BASE_CALIDAD.md)
- **Estado del corte:** **Verificación técnica de scanner completada (`57/57` archivos, `0` sin UDG); pendiente de autorización de merge a `main` para lectura API completa de `QA-01.1R-D` (limitación del plan gratuito de SonarCloud sobre ramas no-`main`).**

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

## 4. `QA-01.1R-D` — Tabla comparativa Antes / Después (lista para reconciliación post-merge en `main`)

| Indicador | Antes (`main` `2a7009e7` · `detectBundles=true`) | Después (`main` post-fusión PR `QA-01.1R` · `detectBundles=false`) | Delta / lectura |
| --- | ---: | --- | --- |
| Archivos JS/TS/CSS analizados por SonarJS | `46` (`11` sin UDG) | _Verificado en rama: **`57`** (`0` sin UDG); confirmar en `main`_ | `+11` módulos reales |
| Incidencias abiertas totales | `216` | _Pendiente de lectura API en `main` tras merge_ | Deuda preexistente descubierta (no regresión) |
| Vulnerabilidades / Security Rating | `4` (`C / 3.0`) | _Pendiente de lectura API en `main` tras merge_ | Reclasificar nuevos hallazgos en `QA-01.2D` |
| Bugs / Reliability Rating | `9` (`C / 3.0`) | _Pendiente de lectura API en `main` tras merge_ | Reclasificar nuevos hallazgos en `QA-01.2D` |
| Code Smells / Maintainability (`sqale_index`) | `203` (`A` · `1.160 min`) | _Pendiente de lectura API en `main` tras merge_ | Reasignar a `QA-01.3` / `QA-01.4` |
| Security Hotspots | `0` | _Pendiente de lectura API en `main` tras merge_ | Revisar todos los que aparezcan en `QA-01.2D` |
| Cobertura global (`coverage`) | `78,5 %` | _Pendiente de lectura API en `main` tras merge_ | Esperado menor % por denominador real (`+5` archivos `app/*.js`) |
| Cobertura líneas (`lines_to_cover` / `uncovered`) | `78,0 %` (`3.196` / `704`) | _Pendiente de lectura API en `main` tras merge_ | Aumento legítimo del denominador |
| Cobertura ramas (`conditions_to_cover` / `uncovered`) | `79,5 %` (`1.525` / `313`) | _Pendiente de lectura API en `main` tras merge_ | Aumento legítimo del denominador |
| Complejidad ciclomática / cognitiva | `1.616` / `1.143` | _Pendiente de lectura API en `main` tras merge_ | Reflejará los 11 módulos manuales |
| Duplicación global | `2,1 %` (2 bloques SQL) | _Pendiente de lectura API en `main` tras merge_ | Verificar si surge duplicación JS real |
| Quality Gate New Code (`Sonar way`) | `OK` (`93,3 %` cob.) | _Pendiente de lectura API en `main` tras merge_ | Mantener umbrales intactos |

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
