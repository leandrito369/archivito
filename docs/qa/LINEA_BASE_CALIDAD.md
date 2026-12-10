# Línea base de calidad — Archivito (`QA-01.0` cerrado / `QA-01.1` / `QA-01.1R`)

- **Organización / Proyecto SonarCloud:** `leandrolobayan` / `leandrito369_archivito`
- **Infraestructura de medición (`QA-01.0`):** **Cerrada y certificada** (análisis basado en CI con `SONAR_TOKEN`, `sonar-project.properties` y cobertura JS LCOV nativa en `.github/workflows/sonarcloud.yml`; `sonar.autoscan.enabled = false`).
- **Línea base pre-recalibración preservada (`main`):** `90ec57b89ae2aaf17ecf49dac8fb1d0540300847` (código `0.4B`, análisis `1599a6bc-97af-42db-8d55-8c7923ee9cd3`) y `2a7009e7cdb439c787dad1896b5a271dafc53c2a` (PR #68 documental, análisis `da366be1-4b10-445c-ad7c-e987515263a8`, métricas idénticas).
- **Línea base definitiva recalibrada (`main`):** **`4b896a5914f3db914bbf7241b4534ce8a9c29e05`** (tras integrar PR #69 `QA-01.1R` y PR #70 `QA-01.2A`; análisis SonarCloud `e1b4b416-3b83-4385-8718-06f20aae8f8b`).
- **Estado certificado final — cierre 100 % de `QA-01` (`main`):** **`c6909299333a2647121c52504e970837a16198c1`** (PR #86 `QA-01.5B` + certificación `QA-01.6`; análisis SonarCloud **`19fe0496-5d81-410d-89d1-333c4cd17dba`**, `2026-12-10T13:36:59+0000`, `3/3` workflows `main` ✅: `SonarCloud` `48558057426`, `Cloudflare Pages` `48558057548`, `Navegador local` `48558057500`, más `sql-lab` PostgreSQL 17 `48558327094` ✅): **`40` incidencias abiertas** (**`0` `Pendiente` en todo el inventario**: `28` `S9382` justificadas + `10` SQL `Restringida (MD5 E.5.6)` + `2` SQL `Falso positivo` DDL; **`0` vulnerabilidades — `A`**, **`0` bugs — `A`**, `40` code smells — `A`, **`0` hotspots**; `sqale_index = 188 min`), **cobertura global `90,9 %`** (`94,0 %` líneas [`4.939/5.255`], `84,7 %` ramas [`2.188/2.583`]; New Code **`93,9 %`**, `0,0 %` dup. nueva, Quality Gate **`OK`**) y duplicación global **`1,8 %`**. Ver [ACTA_CIERRE_QA_01.md](./ACTA_CIERRE_QA_01.md).
- **Hito previo — cierre 100 % de `QA-01.4` (`main`):** **`e881764e5648b0ba6f39876fd77788fc9f2e3e9b`** (PR #85 `QA-01.4E`; análisis SonarCloud **`47545d53-4696-4136-b0e3-1667e45eea43`**, `3/3` workflows `main` ✅): `40` smells (`0` `Pendiente`, `sqale_index = 188 min`), cobertura global `83,6 %`, `4` símbolos muertos eliminados.
- **Hito previo — cierre 100 % de `QA-01.4D` (`main`):** **`3d78202b0d016a23170b3490105dfffdb4786c60`** (PR #84; análisis SonarCloud **`7b5c2a61-7597-412b-8fa3-bb032bfe4fb0`**, `3/3` workflows `main` ✅): `40` smells (`-13` exactas, `sqale_index = 188 min`), `0` `Pendiente`.
- **Hito previo — cierre 100 % de `QA-01.4C` (`main`):** **`488435b7767f6512287df196175ccf7cfbf3e169`** (PR #83; análisis SonarCloud **`ea787f94-6eff-496e-b3c7-b165c0b82561`**, `3/3` workflows `main` ✅): `53` smells (`-18` exactas, `sqale_index = 240 min`), cobertura global `83,6 %`.
- **Hito previo — cierre 100 % de `QA-01.4B` (`main`):** **`64c3dc68cbff10a82e4f3ae6ce8d62b6081bf657`** (PR #82; análisis SonarCloud **`6ad5df93-0dfc-46db-84df-5ac5ce10dbce`**, `3/3` workflows `main` ✅): `71` smells (`-11` exactas + `28` `S9382` justificadas, `sqale_index = 327 min`), cobertura global `83,6 %`.
- **Hito previo — cierre 100 % de `QA-01.4A` (`main`):** **`3d0bda807ce9b0cfc7d6d0199785da4dbc57f605`** (PR #81; análisis SonarCloud **`0ba131ed-c97c-4f20-ad56-053180ff4108`**, `3/3` workflows `main` ✅): `82` smells (`-104` exactas, `sqale_index = 382 min`), cobertura global `83,4 %` (`83,1 %` líneas, `84,3 %` ramas).
- **Hito previo — cierre 100 % de `QA-01.3` (`main`):** **`c54b5a342fffe8789f5c7a4bfe0055a77572c5ab`** (PR #80; análisis SonarCloud **`055f1a23-b53b-44e6-8f6f-1e34b3ab3a4f`**, `2026-12-09T17:29:38+0000`, `3/3` workflows `main` ✅): `186` smells (`0` abiertas en `QA-01.3` — `25/25` cerradas; `sqale_index = 899 min`), cobertura global `81,3 %` (`80,1 %` líneas, `84,1 %` ramas).
- **Hito previo — cierre verificado de `QA-01.3C` (`main`):** **`63ec58a409e234b71d6e0e20ed3cd9c9939f0a35`** (PR #79; análisis **`e66fe80c-3084-43d7-9bf7-078cb0a12327`**): `192` smells, `80,9 %` cobertura global.
- **Hito previo — cierre completo de `QA-01.2` (`main`):** **`27e45e8259bf0dce1b002d4ac2eb8efbe888d7e6`** / **`64861d5`** (PR #73, #74, #76; análisis **`a76a5a7f-8eb7-4297-9e67-eec7206804af`**): **`249` incidencias abiertas** (**`0` vulnerabilidades**, **`0` bugs**, **`0` hotspots**, **`A/A/A` global**) y cobertura global **`73,6 %`**.

> **Alcance del cierre de `QA-01.0` y `QA-01.1R`:** `QA-01.0` certifica la infraestructura de medición y `QA-01.1R` elimina el punto ciego de los 11 módulos `app/*.js`. Las 49 incidencias adicionales y el descenso de cobertura global (`78,5 % → 70,3 %`) corresponden a deuda y líneas ejecutables preexistentes recién medidas, **no a regresiones funcionales**. La reducción real verificada en `QA-01.2A` (PR #70) es de **`-3` vulnerabilidades** (`S8541`, `S8543`, `S8544`).

---

## 1. Comparativa evolutiva de la línea base (`5dacb047` → `eb7b490` → `90ec57b` / `2a7009e7` → `QA-01.1R`)

| Indicador | Pre-migración — Automático (`5dacb047`) | Post-migración CI — Pre-PR #66 (`eb7b490`) | Pre-recalibración CI + `0.4B` (`90ec57b` / `2a7009e7`) | Recalibrada definitiva (`4b896a5` · `QA-01.1R` + `QA-01.2A`) |
| --- | --- | --- | --- | --- |
| **Análisis SonarCloud ID** | `84a3b920-5ccd-4e93-ae5e-70e4a4959840` | `cb84ce9d-9142-4af0-9b5b-d744f9111157` | `1599a6bc-...` / `da366be1-...` | **`e1b4b416-3b83-4385-8718-06f20aae8f8b`** |
| **Workflow CI (`sonarcloud.yml`)** | N/A (Análisis Automático) | Run `46424774008` (`1m09s`) | Run `46433986991` / `46439125971` | **Run `47209301827`** ✅ (`4cc0415`: `47209285912` ✅) |
| **Workflows adicionales en `main`** | `pages-build` `46336175165`, `browser-smoke` `46336175176` | `pages-build` `46424773918`, `browser-smoke` `46424773990` | `pages-build` `46439126127` ✅, `browser-smoke` `46439126008` ✅ | **`pages-build` `47209301694` ✅, `browser-smoke` `47209301849` ✅** |
| **Despliegue Cloudflare en `main`** | Activo (`Version 02a3c904...`) | Activo (`Version 563cb774...`) | **Desactivado** (`Workers Builds` ausente; `Supabase Preview`: `skipped`) | **Desactivado** |
| **Versión detectada (`projectVersion`)** | `not provided` | `0.3.1` (desde `package.json`) | `0.3.1` | `0.3.1` |
| **Estado Quality Gate (`Sonar way`)** | **ERROR** (`new_security_rating = 3`) | **ERROR** (`new_security_rating = 3`, `new_coverage = 76,8 %`) | **OK** _(solo New Code desde `2026-11-30T01:39:33Z`; ver §3)_ | **OK** (`87,9 %` cob. nueva · `0,0 %` dup.) |
| **Cobertura global (`coverage`)** | No reportada (`0,0 %`) | **77,5 %** | **78,5 %** | **70,3 %** _(+548 líneas reales sin LCOV)_ |
| **Cobertura de líneas (`line_coverage`)** | No reportada | **76,4 %** (2.076 / 2.719; 643 sin cubrir) | **78,0 %** (2.492 / 3.196; 704 sin cubrir) | **66,6 %** (2.492 / 3.744; 1.252 sin cubrir) |
| **Cobertura de ramas (`branch_coverage`)** | No reportada | **79,7 %** (1.085 / 1.362; 277 sin cubrir) | **79,5 %** (1.212 / 1.525; 313 sin cubrir) | **79,5 %** (1.212 / 1.525; 313 sin cubrir) |
| **Cobertura código nuevo (`new_coverage`)** | Sin datos | **76,8 %** (umbral `>= 80 %`) | **93,3 %** (PR #67 + PR #66 combinados) | **87,9 %** |
| **Incidencias abiertas totales** | **272** | **217** (`-55` por reclasificación `FIL → UTS`) | **216** (`-1` corrección real `Web:S5255` en PR #66) | **262** (`-3` cerradas PR #70 + `+49` reveladas PR #69) |
| **Vulnerabilidades (`security_rating`)** | **4** (`C / 3.0`) | **4** (`C / 3.0`) | **4** (`C / 3.0`) | **1** (`C / 3.0` — solo `S2245` en `digitalizar.html`) |
| **Bugs (`reliability_rating`)** | **9** (`C / 3.0`) | **9** (`C / 3.0`) | **9** (`C / 3.0`) | **12** (`C / 3.0` — `+3` bugs en `archive-v3`/`visor-3d-data`) |
| **Code Smells (`sqale_rating` / deuda)** | **259** (`A / 1.0`) | **204** (`A / 1.0`) | **203** (`A / 1.0` · `sqale_index = 1.160 min` / `19h 20m`) | **249** (`A / 1.0` · `sqale_index = 1.405 min` / `23h 25m`) |
| **Security Hotspots** | **0** | **0** | **0** | **0** |
| **Esfuerzo total de remediación** | — | — | **1.363 min** (`22h 43m`) | **1.443 min** (`24h 03m`) |
| **Duplicación global** | **1,3 %** (2 bloques) | **2,4 %** (2 bloques) | **2,1 %** (2 bloques, `146` líneas — 100 % en SQL `docs/sql/`) | **2,1 %** (2 bloques, `146` líneas — `0` nuevos en JS) |
| **Líneas productivas (`ncloc`)** | 8.793 _(incluía `tests/` como `FIL`)_ | 3.982 | **4.582** (`js=1962; web=1365; plsql=754; yaml=456; ts=45`) | **6.624** (`js=3993; web=1365; plsql=754; yaml=467; ts=45`) |
| **Complejidad ciclomática / cognitiva** | 2.513 / 1.682 _(incluía `tests/`)_ | 1.616 / 1.143 | **1.616 / 1.143** | **2.572 / 2.055** |
| **Archivos indexados (`FIL` / `UTS`)** | **100 `FIL`** / **0 `UTS`** | **59 `FIL`** / **45 `UTS`** | **60 `FIL`** / **47 `UTS`** | **60 `FIL`** / **47 `UTS`** |
| **Módulos JS analizados / omitidos sin UDG** | — | `46` / `11` omitidos | `46` / `11` omitidos | **`57` / `0` omitidos** _(verificado en `main` `4b896a5`)_ |

### 1.1 Evolución verificada durante `QA-01.2` en `main` (`4b896a5` → `c5fa270` → `8bb1e6e` → `27e45e8`)

| Indicador | Recalibrada (`4b896a5` · `01.2A`) | Post-`QA-01.2B` (`c5fa270` · PR #72) | Post-`QA-01.2C` (`8bb1e6e` · PR #73) | Cierre `QA-01.2D` (`27e45e8` · PR #74) |
| --- | ---: | ---: | ---: | ---: |
| Análisis SonarCloud ID | `e1b4b416-...` | `3375bdc5-...` | `a616b7e4-...` | **`a76a5a7f-8eb7-4297-9e67-eec7206804af`** |
| Incidencias abiertas | `262` | `261` (`-1`) | `252` (`-9`) | **`249`** (`-3` · total **`-16`** en `QA-01.2`) |
| Vulnerabilidades (`security_rating`) | `1` (`C / 3.0`) | **`0` (`A / 1.0`)** | **`0` (`A / 1.0`)** | **`0` (`A / 1.0`)** |
| Bugs (`reliability_rating`) | `12` (`C / 3.0`) | `12` (`C / 3.0`) | `3` (`C / 3.0`) | **`0` (`A / 1.0`)** |
| Code Smells (`sqale_rating`) / Hotspots | `249` (`A`) / `0` | `249` (`A`) / `0` | `249` (`A`) / `0` | **`249` (`A`) / `0`** |
| Esfuerzo total abierto | `1.443 min` | `1.433 min` | `1.420 min` | **`1.405 min`** (`23h 25m` · `-218 min` en `QA-01.2`) |
| Cobertura global (`coverage`) | `70,3 %` | `70,8 %` | `70,8 %` | **`73,6 %`** (`+3,3 %` desde `4b896a5`) |
| Cobertura líneas / ramas | `66,6 %` / `79,5 %` | `67,1 %` / `79,8 %` | `67,1 %` / `79,8 %` | **`70,9 %` (`2.678/3.778`) / `79,9 %`** |
| Quality Gate New Code | `OK` (`87,9 %`) | `OK` (`88,2 %`) | `OK` (`88,2 %`) | **`OK` (`88,7 %` · `0,0 %` dup.)** |

### 1.2 Evolución verificada durante `QA-01.3` en `main` (`27e45e8` → `2295f2e` → `9845d09` → `63ec58a` → `c54b5a3`)

| Indicador | Cierre `QA-01.2` (`27e45e8`) | `01.3A` (`2295f2e` · #77) | `01.3B` (`9845d09` · #78) | `01.3C` (`63ec58a` · #79) | Cierre `01.3D` (`c54b5a3` · #80) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Análisis SonarCloud ID | `a76a5a7f-...` | `bd3c8506-...` | `61ff2c75-...` | `e66fe80c-...` | **`055f1a23-b53b-44e6-8f6f-1e34b3ab3a4f`** |
| Incidencias abiertas (smells) | `249` (`0` V / `0` B) | `238` (`-11`) | `202` (`-36`) | `192` (`-10`) | **`186`** (`-6` · **total `-63` en `QA-01.3`**) |
| Esfuerzo total abierto (`sqale_index`) | `1.405 min` | `1.287 min` | `1.014 min` | `931 min` | **`899 min`** (`-506 min` en `QA-01.3`) |
| Cobertura global / líneas / ramas | `73,6 %` / `70,9 %` / `79,9 %` | `74,8 %` / `72,3 %` / `80,7 %` | `80,0 %` / `78,7 %` / `82,7 %` | `80,9 %` / `79,6 %` / `83,9 %` | **`81,3 %` / `80,1 %` / `84,1 %`** |
| Quality Gate New Code / Duplicación | `OK` (`88,7 %`) / `2,1 %` | `OK` (`91,3 %`) / `2,0 %` | `OK` (`92,6 %`) / `1,9 %` | `OK` (`93,1 %`) / `1,8 %` | **`OK` (`93,2 %`) / `1,8 %`** |

### 1.3 Evolución verificada durante `QA-01.4` en `main` (`c54b5a3` → `3d0bda8` → `64c3dc6` → `488435b` → `3d78202`)

| Indicador | Cierre `QA-01.3` (`c54b5a3` · #80) | `01.4A` (`3d0bda8` · #81) | `01.4B` (`64c3dc6` · #82) | `01.4C` (`488435b` · #83) | Cierre `01.4D` (`3d78202` · #84) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Análisis SonarCloud ID | `055f1a23-...` | `0ba131ed-...` | `6ad5df93-...` | `ea787f94-...` | **`7b5c2a61-7597-412b-8fa3-bb032bfe4fb0`** |
| Incidencias abiertas (smells) | `186` (`0` V / `0` B) | `82` (`-104`) | `71` (`-11`) | `53` (`-18`) | **`40`** (`-13` · **`0` `Pendiente`**) |
| Esfuerzo total abierto (`sqale_index`) | `899 min` | `382 min` | `327 min` | `240 min` | **`188 min`** (`-52 min`) |
| Cobertura global / líneas / ramas | `81,3 %` / `80,1 %` / `84,1 %` | `83,4 %` / `83,1 %` / `84,3 %` | `83,6 %` / `83,2 %` / `84,5 %` | `83,6 %` / `83,2 %` / `84,5 %` | **`83,6 %` / `83,2 %` / `84,5 %`** |
| Quality Gate New Code / Duplicación | `OK` (`93,2 %`) / `1,8 %` | `OK` (`92,0 %`) / `1,8 %` | `OK` (`92,0 %`) / `1,8 %` | `OK` (`92,0 %`) / `1,8 %` | **`OK` (`92,0 %`) / `1,8 %`** |

### 1.4 Cierre final verificado (`QA-01.4E` → `QA-01.5B` → certificación `QA-01.6` en `main`)

| Indicador | Cierre `QA-01.4E` (`e881764` · #85) | Cierre `QA-01.5B` / `QA-01.6` (`c690929` · #86) |
| --- | ---: | ---: |
| Análisis SonarCloud ID | `47545d53-4696-4136-b0e3-1667e45eea43` | **`19fe0496-5d81-410d-89d1-333c4cd17dba`** |
| Incidencias abiertas (`V / B / S / H`) | `40` (`0 / 0 / 40 / 0`, `0` `Pendiente`) | **`40` (`0 / 0 / 40 / 0`, `0` `Pendiente`)** |
| Esfuerzo abierto (`sqale_index`) / Ratings | `188 min` / `A / A / A` | **`188 min` / `A / A / A`** |
| Cobertura global (`coverage`) | `83,6 %` | **`90,9 %`** (`+20,6` pp desde `4b896a5`) |
| Cobertura líneas / ramas | `83,2 %` / `84,5 %` | **`94,0 %` (`4.939/5.255`) / `84,7 %` (`2.188/2.583`)** |
| Quality Gate New Code / Duplicación | `OK` (`92,0 %`) / `1,8 %` | **`OK` (`93,9 %` · `0,0 %` dup.) / `1,8 %`** |
| Módulos LCOV validados (`npm run test:coverage`) | `28` (`96,25 %` líneas) | **`31` (`97,86 %` líneas · `121/121` PASS)** |

---

## 2. Reclasificación `FIL` / `UTS` y justificación exacta de las 55 incidencias retiradas

> **Regla de contabilidad estricta:** las **55 incidencias** que dejaron de aparecer entre `5dacb047` (`272`) y `eb7b490` (`217`) **NO se contabilizan como correcciones de código**.

| Directorio raíz | Pre-migración (`5dacb047`, Automático) | Post-migración (`eb7b490`, CI) | Post-0.4B (`90ec57b`, CI) | Causa exacta de variación |
| --- | ---: | ---: | ---: | --- |
| `app/` | 145 | 145 | **144** | Paridad 100 % en `eb7b490`; `-1` en `90ec57b` por corrección legítima de `Web:S5255` (`aria-label` en `<aside>` de `app/index.html` en PR #66) |
| `docs/` | 25 | 25 | **25** | Paridad 100 % |
| `server/` | 15 | 15 | **15** | Paridad 100 % |
| `supabase/` | 13 | 13 | **13** | Paridad 100 % |
| `scripts/` | 9 | 9 | **9** | Paridad 100 % (`scripts/coverage/` aportó 0 incidencias) |
| `.github/` | 3 | 3 | **3** | Paridad 100 % (`sonarcloud.yml` aportó 0 incidencias) |
| `tests/` | 62 | **7** | **7** | **Reclasificación de `tests/` de `FIL` (código fuente) a `UTS` (pruebas):** 55 incidencias correspondían a reglas de código productivo (`javascript:*` y `plsql:S1192` sobre `tests/*.mjs` y `tests/sql/*.sql`) que no aplican a archivos clasificados como `UTS`; permanecen 7 incidencias Python de alcance `UTS` (`python:S9073` × 6, `python:S5899` × 1). |
| **Total** | **272** | **217** | **216** | **0 incidencias productivas ocultadas** |

---

## 3. Análisis del Quality Gate en `main` (condiciones incumplidas y cambio de período New Code)

1. **En `eb7b490` (inmediatamente tras migrar a CI):** el Quality Gate `Sonar way` (ID `9`) permaneció en **`ERROR`** con dos condiciones incumplidas sobre el período `previous_version` iniciado el `2026-11-22T19:20:07+0000`:
   - `new_security_rating`: **`3` (`C`)** vs umbral `<= 1` (`A`) — causada por las 4 vulnerabilidades abiertas (`.github/workflows/browser-smoke.yml:26,32` y `app/digitalizar.html`).
   - `new_coverage`: **`76,8 %`** vs umbral `>= 80 %` — primera medición real disponible tras activar LCOV.
2. **En `90ec57b` (tras integrar PR #66):** el Quality Gate pasó a **`OK` (`Green (was Red)`)** con `new_coverage = 93,3 %`, `new_duplicated_lines_density = 0,0 %` y `A/A/A` en New Code.
   - **Causa comprobada del cambio de período:** al migrar de Análisis Automático (`projectVersion = "not provided"`) a CI Scanner (`projectVersion = "0.3.1"` leído desde `package.json`), SonarCloud registró el evento `VERSION: 0.3.1` y desplazó la fecha de inicio de `previous_version` de `2026-11-22T19:20:07+0000` a **`2026-11-30T01:39:33+0000`**.
   - **Advertencia de gobernanza:** el estado `OK` en `90ec57b` refleja fielmente que los cambios nuevos recientes (PR #67 + PR #66) tienen `0` incidencias y `93,3 %` de cobertura, **pero NO significa que la rama `main` esté libre de deuda crítica**: en Overall Code siguen abiertas **4 vulnerabilidades (`security_rating = C / 3.0`)** y **9 bugs (`reliability_rating = C / 3.0`)**, cuya corrección obligatoria corresponde a **`QA-01.2`**.

---

## 4. Hallazgos de infraestructura y analizadores registrados en `90ec57b`

### 4.1 Advertencias del analizador PL/SQL sobre código PostgreSQL (`51` advertencias en `7` archivos)

SonarCloud asocia la extensión `.sql` al perfil Oracle `PL/SQL` (`Sonar way comprehensive`) y emite:
- `WARN The Data Dictionary is not configured for the PLSQL analyzer...`
- **`51` advertencias `Unable to fully parse`** ante sintaxis nativa de PostgreSQL (`DO $$`, `SECURITY DEFINER`, `SET search_path`, `ON CONFLICT`, `CREATE POLICY`, `RETURNING`, `pg_proc`):

| Archivo SQL (`docs/sql/`) | Advertencias de parseo | Líneas afectadas | Restricción |
| --- | ---: | --- | --- |
| `docs/sql/cloud_03_5c3b3d3_http_acl_candidate.sql` | 20 | 35 (×2), 63, 65, 77, 96, 101, 120, 123, 124, 144, 146, 147, 159, 164, 166, 206, 207, 211, 218 | Contrato ACL `E.5.6` |
| `docs/sql/cloud_03_5c3b3d_cert_fence_candidate.sql` | 9 | 38, 42, 43, 59, 64, 66, 100, 105, 106 | Certificación fencing |
| `docs/sql/cloud_03_5c3b3d_fenced_rpc_candidate.sql` | 9 | 7, 10, 11, 32, 34, 35, 43, 47, 48 | RPC fenced |
| `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` | 5 | 74 (×2), 94, 96, 99 | **MD5 `prosrc` bloqueado por `E.5.6` (`2ba9746fdc9d7ae955832f7c07bf1ead`)** |
| `docs/sql/cloud_03_5c3b2b_storage_catalog.sql` | 3 | 4, 6, 7 | Catálogo Storage |
| `docs/sql/cloud_03_5c3b3d4_closed_fixture_provision.sql` | 3 | 8, 14, 17 | Provisión fixture local |
| `docs/sql/cloud_03_5c3b1_candidate.sql` | 2 | 74 (×2) | Esquema candidato |

### 4.2 Punto ciego de `sonar.javascript.detectBundles=true` (11 archivos `app/*.js`)

En el log del scanner (`run 46433986991`) quedó comprobado:
- `INFO Some of the project files were automatically excluded because they looked like generated code... You can disable bundle detection by setting sonar.javascript.detectBundles=false`
- `11 source file(s) without a UDG`: SonarJS omite el análisis estático (`ncloc = null`, `violations = 0`) en 11 archivos escritos a mano con envoltorio UMD/IIFE (`app/archive-v3.js`, `app/backup-plan.js`, `app/backup-v4.js`, `app/capture-existing.js`, `app/crypto-v4.js`, `app/image-mobile.js`, `app/local-generation.js`, `app/paper-math.js`, `app/perspective.js`, `app/preservation.js`, `app/visor-3d-data.js`).
- Los 6 módulos cubiertos por LCOV sí importan su cobertura (`archive-v3`, `backup-plan`, `image-mobile`, `paper-math`, `perspective`, `preservation`), pero los otros 5 (`backup-v4`, `capture-existing`, `crypto-v4`, `local-generation`, `visor-3d-data`) no suman líneas ejecutables al denominador global ni reciben reglas estáticas. Su evaluación controlada queda documentada en [QA_01_1_DIAGNOSTICO.md](./QA_01_1_DIAGNOSTICO.md) para decisión explícita antes de `QA-01.2` / `QA-01.5`.

---

## 5. Cobertura JavaScript LCOV local (`90ec57b`, `npm run test:coverage`)

Ejecutado sobre `main` (`90ec57b`) con 17 archivos de prueba unitaria JS (incluyendo `tests/test_preservation.mjs` de `0.4B`):

| Archivo | Líneas | Ramas | Funciones |
| --- | ---: | ---: | ---: |
| `app/archive-v3.js` | 67/116 (57,76 %) | 19/26 (73,08 %) | 7/10 (70,00 %) |
| `app/auth-access.mjs` | 15/15 (100,00 %) | 13/14 (92,86 %) | 1/1 (100,00 %) |
| `app/backup-plan.js` | 242/265 (91,32 %) | 56/84 (66,67 %) | 13/13 (100,00 %) |
| `app/image-mobile.js` | 264/368 (71,74 %) | 104/150 (69,33 %) | 17/23 (73,91 %) |
| `app/paper-math.js` | 61/61 (100,00 %) | 25/27 (92,59 %) | 10/10 (100,00 %) |
| `app/perspective.js` | 119/123 (96,75 %) | 40/48 (83,33 %) | 16/16 (100,00 %) |
| `app/preservation.js` | 349/361 (96,68 %) | 107/136 (78,68 %) | 32/33 (96,97 %) |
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
| **Total LCOV (20 archivos)** | **2.492/2.704 (92,16 %)** | **1.212/1.525 (79,48 %)** | **326/348 (93,68 %)** |

---

## 6. Procedimiento de rollback de la infraestructura de medición

Si el flujo CI de SonarCloud debiera revertirse por indisponibilidad del token o incidencia del scanner:

1. En SonarQube Cloud (`leandrolobayan` → `leandrito369_archivito` → **Administration → Analysis Method**), reactivar **Automatic Analysis (`ON`)**.
2. Deshabilitar o revertir `.github/workflows/sonarcloud.yml` para evitar colisión con Automatic Analysis (SonarCloud prohíbe ambos modos simultáneos).
3. El rollback no impacta `pages-build.yml`, `browser-smoke.yml`, los workflows de certificación SQL/Supabase ni el almacenamiento IndexedDB del usuario.

---

## 7. Referencias y reproducibilidad

- Acta de cierre y certificación final (`QA-01.6`): [ACTA_CIERRE_QA_01.md](./ACTA_CIERRE_QA_01.md)
- Inventario activo reconciliado (`265` filas, `0` `Pendiente`, `c690929`): [INVENTARIO_SONARCLOUD.csv](./INVENTARIO_SONARCLOUD.csv)
- Inventario histórico pre-recalibración (`216` filas, `90ec57b`): [INVENTARIO_SONARCLOUD_PRE_RECALIBRACION.csv](./INVENTARIO_SONARCLOUD_PRE_RECALIBRACION.csv)
- Diagnóstico detallado (`QA-01.1`): [QA_01_1_DIAGNOSTICO.md](./QA_01_1_DIAGNOSTICO.md)
- Matriz de deuda y prioridades: [MATRIZ_DEUDA_TECNICA.md](./MATRIZ_DEUDA_TECNICA.md)

```bash
# Reproducir consulta completa de la línea base en main (90ec57b)
curl -s "https://sonarcloud.io/api/measures/component?component=leandrito369_archivito&metricKeys=alert_status,bugs,vulnerabilities,code_smells,security_hotspots,security_rating,reliability_rating,sqale_rating,sqale_index,coverage,line_coverage,branch_coverage,lines_to_cover,uncovered_lines,conditions_to_cover,uncovered_conditions,duplicated_lines_density,duplicated_blocks,ncloc,complexity,cognitive_complexity,files"
curl -s "https://sonarcloud.io/api/qualitygates/project_status?projectKey=leandrito369_archivito"
curl -s "https://sonarcloud.io/api/issues/search?componentKeys=leandrito369_archivito&statuses=OPEN,CONFIRMED,REOPENED&ps=500&p=1"
npm run test:coverage
```
