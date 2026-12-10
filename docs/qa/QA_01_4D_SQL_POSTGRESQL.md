# Informe técnico — `QA-01.4D` (tratamiento SQL PostgreSQL y preservación MD5 `E.5.6`)

- **Lote / Prioridad:** `QA-01.4D` (`L9`) — P2 Saneamiento SQL y trazabilidad de dialecto
- **Rama:** `qa/01-4d-sql-postgresql` (base `main` `488435b7767f6512287df196175ccf7cfbf3e169`, tras cierre 100 % verificado de `QA-01.4C`)
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md) (Revisión 02) y estrategia `QA-01.1R-E` en [QA_01_1R_RECALIBRACION_SONARJS.md](./QA_01_1R_RECALIBRACION_SONARJS.md)
- **Alcance auditado:** **`25/25` incidencias `plsql:S1192`** abiertas en `main` (`488435b`) en `5` archivos SQL de `docs/sql/`.

> **Invariantes absolutos cumplidos:**
> - `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` permanece **100 % intacto** (`prosrc` MD5 `2ba9746fdc9d7ae955832f7c07bf1ead`).
> - El parche quirúrgico `do $e56_step$` en `docs/sql/cloud_03_5c3b3d3_http_acl_candidate.sql` permanece **100 % intacto** (`prosrc` parcheado MD5 `d010b597b7cc21cae66b9fa09d01e3d0`).
> - **Cero `NOSONAR`**, cero exclusiones de `docs/sql/`, cero cambios en el gate `hard-closed` y cero despliegues remotos.

---

## 1. Clasificación integral de las `25` incidencias `plsql:S1192`

| Categoría / Estado | Cantidad | Archivos | Criterio técnico |
| --- | ---: | --- | --- |
| **Refactorizadas con PostgreSQL 17 idiomático (`Corregida` tras verificar `main`)** | **`13`** (`-52 min`) | `cloud_03_5c3b2b_storage_catalog.sql` (`3`), `cloud_03_5c3b3d_cert_fence_candidate.sql` (`2`), `cloud_03_5c3b3d3_http_acl_candidate.sql` (`8`) | Constantes `CONSTANT` nativas PL/pgSQL y condición estándar `insufficient_privilege` (SQLSTATE `42501`), preservando semántica, ACL, RLS y mensajes de error exactos. |
| **Restringida por contrato `E.5.6` (`Restringida (MD5 E.5.6)`)** | **`10`** | `cloud_03_5c3b2a_closed_rpc.sql` (`10`) | Archivo bloqueado por huella `md5(prosrc) = '2ba9746fdc9d7ae955832f7c07bf1ead'` verificada en CI (`test_incremental_cert_acl.py`, `test_supabase_local_closed_stack.py`, `test_supabase_local_promotion_rollback.py`). |
| **Falso positivo de dialecto Oracle PL/SQL sobre DDL PostgreSQL (`Falso positivo`)** | **`2`** | `cloud_03_5c3b1_candidate.sql` (`1`), `cloud_03_5c3b3d_cert_fence_candidate.sql` (`1`) | Regla Oracle PL/SQL `S1192` exige constantes para el literal regex `'^[0-9a-f]{64}$'` dentro de restricciones DDL `CREATE TABLE ... CHECK(...)`, donde PostgreSQL no admite declaraciones `CONSTANT` (y sustituir columnas por un `DOMAIN` alteraría el catálogo frente a `cloud_03_5c3b2a_closed_rpc.sql`). |
| **Total `QA-01.4D`** | **`25`** | `5` archivos | **`0` incidencias `Pendiente` remanentes en todo el repositorio.** |

---

## 2. Intervenciones aplicadas (`13` incidencias `plsql:S1192` eliminadas en `3` archivos)

| Archivo | `issue_key` (en `488435b`) | Literal previo | Corrección idiomática PostgreSQL 17 | Equivalencia verificada |
| --- | --- | --- | --- | --- |
| `docs/sql/cloud_03_5c3b2b_storage_catalog.sql` | `AaIdw_GW5iZkjHIzptL_` (`L8`), `L-` (`L18`), `MA` (`L19`) | `'invalid'` (×7), `'committed'` (×3), `'not found'` (×3) | Constantes `c_invalid`, `c_committed` y `c_not_found` en `public.sync_inc_inspect` con `raise exception using message=...`. | Idéntico SQLSTATE `P0001` y `SQLERRM` exacto (`3 → 0`). |
| `docs/sql/cloud_03_5c3b3d_cert_fence_candidate.sql` | `AaIdw_Fm5iZkjHIzptLy` (`L53`), `Lx` (`L83`) | `'42501'` (×6), `'30 seconds'` (×3) | Condición estándar PostgreSQL `raise insufficient_privilege using message=...` (equivale a SQLSTATE `42501`, alineado con `http_acl_candidate.sql`) y `c_lease constant interval := interval '30 seconds'` en `claim()`. | Idéntico SQLSTATE `42501`, mensajes y ventana de lease de 30s (`3 → 1`, quedando solo el DDL `Falso positivo`). |
| `docs/sql/cloud_03_5c3b3d3_http_acl_candidate.sql` | `MC`, `MD`, `ME`, `MF`, `MI` (`L36`), `MH` (`L127`), `MB`, `MG` (`L167`) | 5 nombres de tabla en 3 listas `array[...]` (×3 c/u), `'certification denied'` (×5), `'intent'` (×3), `'claim'` (×3) | `rw_tables constant text[]` en bloque `do $$` generando las mismas 19 políticas RLS; `c_denied constant text` en `lock_actor_context` y `actor_guard`; `c_claim` y `c_intent` en `dispatch`. Bloque `do $e56_step$` (MD5 `sync_inc_step`) intacto. | Mismas 19 políticas RLS, ACLs, MD5 `d010b597...` y mensajes exactos (`8 → 0`). |

---

## 3. Trazabilidad de `10` `Restringida` y `2` `Falso positivo`

- **`10` `Restringida (MD5 E.5.6)` (`docs/sql/cloud_03_5c3b2a_closed_rpc.sql`):** `AaIdw_F35iZkjHIzptL6` (`L12`), `L5` (`L16`), `Lz` (`L16`), `L1` (`L46`), `L0` (`L100`), `L2` (`L100`), `L3` (`L101`), `L4` (`L101`), `L7` (`L105`), `L8` (`L117`). Sin modificar por bloqueo criptográfico `prosrc` MD5 `2ba9746fdc9d7ae955832f7c07bf1ead`.
- **`2` `Falso positivo` (dialecto Oracle PL/SQL sobre DDL `CREATE TABLE CHECK` PostgreSQL):**
  - `AaIdw_GL5iZkjHIzptL9` (`docs/sql/cloud_03_5c3b1_candidate.sql:12`, `'^[0-9a-f]{64}$'` × 4 en `CHECK(...)` de tablas DDL).
  - `AaIdw_Fm5iZkjHIzptLw` (`docs/sql/cloud_03_5c3b3d_cert_fence_candidate.sql:11`, `'^[0-9a-f]{64}$'` × 3: 2 en `CHECK(...)` de tablas DDL `L11, L25` + 1 en `claim()` `L70`).

---

## 4. Estrategia de verificación nativa PostgreSQL y cierre

- **Fuente de verdad SQL:** las 5 suites reales sobre `postgres:17` y Supabase local (`incremental-cert-sql.yml`, `incremental-closed-runtime.yml`, `incremental-supabase-local.yml`, `incremental-supabase-lifecycle.yml`, `incremental-supabase-promotion.yml`) ejecutan de punta a punta todos los scripts modificados verificando sintaxis real, semántica transaccional, RLS, ACL, SQLSTATE `42501`, rollback atómico y huellas MD5 `E.5.6` (`2ba9746f...` / `d010b597...`).
- **Advertencias PL/SQL (`51` `Unable to fully parse`):** documentadas desde `QA-01.1R` como ruido inherente del parser Oracle PL/SQL frente a sintaxis válida PostgreSQL 17 (`DO $$`, `SECURITY DEFINER`, `SET search_path`, `CREATE POLICY`, operadores `->`/`->>`); no generan bloqueos de Quality Gate ni fallos en PostgreSQL 17.
- **Criterio de cierre:** las `13` incidencias refactorizadas se marcarán como `Corregida` en `INVENTARIO_SONARCLOUD.csv` únicamente tras verificar su cierre en `main` post-fusión (protocolo de 13 pasos).

---

## 5. Cierre verificado en `main`

- **Integración:** PR #84 (`squash`) → `main` **`3d78202b0d016a23170b3490105dfffdb4786c60`** (`3/3` workflows `main` ✅: `SonarCloud` run `48458106205`, `Cloudflare Pages` run `48458106220`, `Navegador local` run `48458106269`; más `9/9` checks activos `SUCCESS` en PR #84 incluyendo las 5 suites PostgreSQL 17 / Supabase local `E.3`–`E.5.6`).
- **Análisis SonarCloud verificado (`main`):** **`7b5c2a61-7597-412b-8fa3-bb032bfe4fb0`** (`2026-12-10T02:38:50+0000`, `revision = 3d78202b0d016a23170b3490105dfffdb4786c60`, Quality Gate **`OK`**, **`A/A/A`** global).
- **Resultados verificados:**
  - **`13` incidencias `plsql:S1192` cerradas (`Corregida`) + `2` `Falso positivo` DDL + `10` `Restringida (MD5 E.5.6)` intactas (`25/25` resueltas/trazadas):** `code_smells` descendió de **`53` → `40`** (`-13` exactas; `0` vulnerabilidades, `0` bugs, `0` hotspots; `sqale_index`: **`240 min` → `188 min`**, `-52 min`).
  - **Cero incidencias `Pendiente` en todo el inventario (`265/265` trazadas):** `225 Corregida` + `28 Justificada` (`S9382`) + `10 Restringida (MD5 E.5.6)` + `2 Falso positivo` (`plsql:S1192` DDL) = `40` abiertas = `188 min` exactos.
  - **Cobertura global:** **`83,6 %`** (`83,2 %` líneas, `84,5 %` ramas, New Code `92,0 %`; duplicación `1,8 %`).
- **Estado del subcorte:** **Cerrado 100 %** en `main` (`3d78202`). Siguiente y último subcorte de `QA-01.4`: **`QA-01.4E`** (auditoría de código muerto/obsoleto con evidencia).
