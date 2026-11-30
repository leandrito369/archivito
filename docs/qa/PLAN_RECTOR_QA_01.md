# Plan Rector QA-01 — Saneamiento de deuda técnica de Archivito

- **Proyecto:** `leandrito369/archivito`
- **Organización SonarCloud:** `leandrolobayan` (`projectKey: leandrito369_archivito`)
- **Línea base inicial (pre-migración):** `main` — `5dacb047eeccdea1f4422b459cc36a0b26ea2030`
- **Línea base definitiva post-0.4B (CI + LCOV):** `main` — `90ec57b89ae2aaf17ecf49dac8fb1d0540300847` (análisis SonarCloud `1599a6bc-97af-42db-8d55-8c7923ee9cd3`)
- **Fecha de actualización:** 30/11/2026
- **Naturaleza:** mantenimiento correctivo, preventivo y mejora de calidad interna (sin nuevas funcionalidades de negocio).

---

## 1. Objetivo general

Reducir la deuda técnica acumulada durante el desarrollo y la consolidación de Archivito, establecer mecanismos confiables y reproducibles de medición de calidad (análisis estático + cobertura real en CI), y garantizar que las futuras funcionalidades del roadmap (`0.5A`, `0.5B` y `1.0`) se construyan sobre una arquitectura mantenible, segura y verificable.

> **Alcance estricto:** `QA-01` no incorpora nuevas funcionalidades de producto ni modifica los contratos funcionales o de seguridad ya certificados.

---

## 2. Invariantes no negociables

1. **Sin atajos cosméticos:** prohibido resolver incidencias mediante `NOSONAR`, exclusiones amplias de código productivo, desactivación de reglas, rebaja de umbrales del Quality Gate o aceptación masiva de deuda sin justificación técnica individual.
2. **Integridad de recuerdos:** ninguna refactorización puede alterar los bytes originales de las fotografías, romper la apertura de recuerdos existentes ni introducir migraciones destructivas de IndexedDB.
3. **Gate remoto y despliegues intactos:** no desplegar ni modificar Supabase Hosted ni Cloudflare durante `QA-01` (despliegues automáticos de Cloudflare verificados desactivados sobre `main` desde `90ec57b`); el gate de sincronización remota permanece `hard-closed`.
4. **Contrato SQL `E.5.6` protegido:** no modificar `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` por cosmética de estilo (`plsql:S1192`), dado que las pruebas de certificación `E.5.6` verifican el hash MD5 exacto de `prosrc` (`2ba9746fdc9d7ae955832f7c07bf1ead`).
5. **Privacidad y secretos:** jamás versionar fotos privadas, respaldos, correos, UIDs reales ni `SONAR_TOKEN`; nunca exponer secretos en logs ni en código del cliente.
6. **Gobernanza de ramas:** ningún PR se fusiona en `main` sin aprobación explícita.

---

## 3. Línea base verificada en `main` (`90ec57b` — incluye `0.4B` completo)

| Indicador | Pre-migración (`5dacb047`, Automático) | Post-migración + `0.4B` (`90ec57b`, CI + LCOV) |
| --- | --- | --- |
| Método de análisis SonarCloud | Análisis automático (`autoscan=true`) | **CI con `SONAR_TOKEN`** (`sonarcloud.yml`, `autoscan=false`) |
| Quality Gate (`Sonar way`) | `ERROR` (`new_security_rating = 3`) | `OK` en New Code (`93,3 %` cob., `0` issues); **Overall Security/Reliability siguen en `C`** |
| Incidencias abiertas totales | 272 _(62 en `tests/` mal indexado como `FIL`)_ | **216** (`-55` por reclasificación `FIL→UTS`, `-1` fix real `Web:S5255` en PR #66) |
| Vulnerabilidades (`security_rating`) | 4 (`C / 3.0`) | **4** (`C / 3.0`) — `.github/workflows/browser-smoke.yml` (3) y `app/digitalizar.html:277` (1) |
| Bugs (`reliability_rating`) | 9 (`C / 3.0`) | **9** (`C / 3.0`) — `app/index.html:9` (8) y `app/index.html:44` (1) |
| Code Smells (`sqale_rating`) | 259 (`A / 1.0`) | **203** (`A / 1.0` · `sqale_index = 1.160 min`) |
| Security Hotspots | 0 | **0** |
| Cobertura global / líneas / ramas | No reportada (`0,0 %`) | **`78,5 %`** (`78,0 %` líneas · `79,5 %` ramas · `93,3 %` New Code) |
| Duplicación global | 1,3 % (2 bloques) | **2,1 %** (2 bloques SQL en `docs/sql/`; `0,0 %` en JS/TS/HTML/CSS/Py) |
| Archivos indexados (`FIL` / `UTS`) | `100 FIL` / `0 UTS` | **`60 FIL` / `47 UTS`** |
| Pruebas E2E de navegador (`main`) | 27/27 aprobadas | **PASS** (Chromium + Firefox, incluye `tests/test_preservation_trash.py`) |
| Gate remoto / Cloudflare auto-deploy | Hard-closed / Activo | **Hard-closed / Desactivado en `main`** |

---

## 4. Estructura y estado de cortes (`QA-01.0` → `QA-01.6`)

| Corte | Prioridad | Responsabilidad principal | Estado |
| --- | --- | --- | --- |
| **`QA-01.0`** | P0 — Habilitante | Migrar SonarCloud de Análisis Automático a CI (`SONAR_TOKEN`), versionar `sonar-project.properties` e instrumentar cobertura JS LCOV inicial. | **Cerrado (`2026-11-30`)** — PR #67 en `main` (`eb7b490`) y verificado en `90ec57b` *(exclusivamente infraestructura de medición)* |
| **`QA-01.1`** | P0 — Bloqueante | Diagnóstico e inventario exhaustivo paginado de `main` (`90ec57b`), auditoría de SonarCloud y matriz de trazabilidad. | **Completado en PR documental independiente** (`QA_01_1_DIAGNOSTICO.md`, `INVENTARIO_SONARCLOUD.csv`, `MATRIZ_DEUDA_TECNICA.md`) |
| **`QA-01.2`** | P0 — Crítico | Corrección de las **4 vulnerabilidades** y **9 bugs** confirmados (`browser-smoke.yml`, `app/digitalizar.html:277`, `app/index.html:9,44`) para llevar Overall Security y Reliability a **`A`**. | **Siguiente corte (pendiente de autorización)** |
| **`QA-01.3`** | P1 — Alto | Reducción de las **14 alertas `S3776`** (complejidad cognitiva hasta `54`), **4 `S3358`** y **1 `S1788`** en `app/sync-*.mjs`, `supabase/functions/...` y `app/digitalizar.html`. | Pendiente |
| **`QA-01.4`** | P1 — Medio | Saneamiento de los **184 code smells** restantes (`S2681`, `S7723`, `S9382`, `Web:S6819`, `python:S9073`, etc.) y gobierno de los 25 `plsql:S1192` respetando el MD5 `E.5.6`. | Pendiente |
| **`QA-01.5`** | P1 — Alto | Cobertura real `>= 80 %` en módulos JS/TS hoy en `0 %` y evaluación controlada de `sonar.javascript.detectBundles=false` (11 archivos `app/*.js`). | Pendiente |
| **`QA-01.6`** | P1 — Cierre | Certificación integral en `main`, Overall `A/A/A`, Quality Gate `PASS` y reactivación controlada del roadmap `0.5A` / `0.5B`. | Pendiente |

---

## 5. Entregables vigentes de `QA-01`

- [QA_01_0_MIGRACION_SONARCLOUD.md](./QA_01_0_MIGRACION_SONARCLOUD.md) — auditoría, configuración CI, gestión `SONAR_TOKEN`, rollback y cierre de `QA-01.0`.
- [LINEA_BASE_CALIDAD.md](./LINEA_BASE_CALIDAD.md) — evolución `5dacb047 → eb7b490 → 90ec57b`, reclasificación `FIL`/`UTS` y advertencias PL/SQL.
- [QA_01_1_DIAGNOSTICO.md](./QA_01_1_DIAGNOSTICO.md) — diagnóstico completo de las 216 incidencias, vulnerabilidades, bugs, punto ciego `detectBundles` y dialecto PostgreSQL.
- [INVENTARIO_SONARCLOUD.csv](./INVENTARIO_SONARCLOUD.csv) — inventario reproducible de las 216 incidencias abiertas en `90ec57b`.
- [MATRIZ_DEUDA_TECNICA.md](./MATRIZ_DEUDA_TECNICA.md) — lotes `L1`–`L10`, prioridades, restricciones y pruebas de regresión requeridas.
