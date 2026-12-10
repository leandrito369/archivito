# Plan Rector QA-01 — Revisión 02
## Saneamiento integral de deuda técnica de Archivito

- **Repositorio:** `leandrito369/archivito`
- **Organización / Proyecto SonarCloud:** `leandrolobayan` / `leandrito369_archivito`
- **Estado certificado final (Plan Rector `QA-01` cerrado 100 %):** `main` — `c6909299333a2647121c52504e970837a16198c1` (análisis SonarCloud `19fe0496-5d81-410d-89d1-333c4cd17dba`, `2026-12-10T13:36:59+0000`: **`0` vulnerabilidades / `0` bugs / `0` hotspots / rating global `A/A/A`**, `40` smells [`0` `Pendiente`: `28` `Justificada` + `10` `Restringida` + `2` `Falso positivo`], `sqale_index = 188 min`, **`90,9 %` cobertura global** [`94,0 %` líneas / `84,7 %` ramas / `93,9 %` New Code], `1,8 %` duplicación global, Quality Gate **`OK`**; ver [ACTA_CIERRE_QA_01.md](./ACTA_CIERRE_QA_01.md))
- **Línea base recalibrada definitiva (`QA-01.1R` + `QA-01.2A`):** `main` — `4b896a5914f3db914bbf7241b4534ce8a9c29e05` (análisis SonarCloud `e1b4b416-3b83-4385-8718-06f20aae8f8b`, `2026-12-03T21:43:12+0000`)
- **Línea base documental adoptada (pre-recalibración):** `main` — `2a7009e7cdb439c787dad1896b5a271dafc53c2a` (integración PR #68, análisis SonarCloud `da366be1-4b10-445c-ad7c-e987515263a8`)
- **Línea base técnica auditada (QA-01.1):** `90ec57b89ae2aaf17ecf49dac8fb1d0540300847` (análisis SonarCloud `1599a6bc-97af-42db-8d55-8c7923ee9cd3`)
- **Línea base pre-migración (histórica):** `5dacb047eeccdea1f4422b459cc36a0b26ea2030` (análisis `84a3b920-5ccd-4e93-ae5e-70e4a4959840`)
- **Fecha de adopción de Revisión 02:** 30/11/2026
- **Naturaleza:** mantenimiento correctivo, preventivo y mejora de calidad interna (sin nuevas funcionalidades de negocio).

---

## 1. Objetivo general y principios rectores

Reducir la deuda técnica de Archivito mediante intervenciones sustentadas en evidencia, preservando el comportamiento funcional, la integridad de los recuerdos, la seguridad y los contratos certificados de sincronización incremental (`E.3`–`E.5.6`).

- **SonarCloud es una herramienta de diagnóstico y validación, no el único criterio de calidad.**
- **No se persigue la reducción artificial** del número de incidencias ni de la complejidad cognitiva mediante cambios que empeoren la arquitectura, debiliten pruebas o comprometan la seguridad.
- **Verificación continua:** antes de cada lote se comprueba el estado real de `main`, la CI vigente, la ausencia de despliegues automáticos y el estado `hard-closed` del gate incremental.

---

## 2. Línea base histórica pre-recalibración y definitiva recalibrada

> Los valores pre-recalibración (`90ec57b` / `2a7009e7`) se conservan como referencia histórica inmutable en [INVENTARIO_SONARCLOUD_PRE_RECALIBRACION.csv](./INVENTARIO_SONARCLOUD_PRE_RECALIBRACION.csv). La columna **Definitiva recalibrada (`4b896a5`)** incorpora `sonar.javascript.detectBundles=false` (PR #69) y el cierre verificado de las 3 vulnerabilidades CI de `QA-01.2A` (PR #70).

| Indicador | Pre-recalibración (`90ec57b` / `2a7009e7`) | Definitiva recalibrada (`4b896a5`) |
| --- | ---: | ---: |
| Incidencias abiertas | 216 | **262** (`-3` `QA-01.2A` + `+49` reveladas) |
| Vulnerabilidades reportadas | 4 | **1** (`S2245` en `app/digitalizar.html:277`) |
| Bugs reportados | 9 | **12** (`9` base + `3` en `QA-01.2D`) |
| Code smells | 203 | **249** (`203` base + `46` revelados) |
| Security Hotspots | 0 | **0** |
| Cobertura global | 78,5 % | **70,3 %** (`2.492 / 3.744` líneas) |
| Cobertura New Code | 93,3 % | **87,9 %** |
| Duplicación global | 2,1 % | **2,1 %** (`2` bloques SQL) |
| Security Rating global | C (`3.0`) | **C (`3.0`)** |
| Reliability Rating global | C (`3.0`) | **C (`3.0`)** |
| Maintainability Rating global | A (`1.0`) | **A (`1.0`)** |
| Quality Gate New Code | PASS (`OK`) | **PASS (`OK`)** |
| Módulos JavaScript omitidos por `detectBundles` | 11 | **0** (`57 / 57` analizados) |
| Advertencias de parseo PostgreSQL (`plsql`) | 51 | **51** |
| Incidencias SQL restringidas por MD5 (`E.5.6`) | 10 | **10** |

---

## 3. Secuencia de ejecución obligatoria (Revisión 02)

```text
QA-01.0 — Migración CI (Cerrado en PR #67)
    │
QA-01.1 — Diagnóstico inicial (Cerrado en PR #68)
    │
    ├── QA-01.1R — Recalibración SonarJS (`sonar.javascript.detectBundles=false`)
    │
    └── QA-01.2A — Seguridad de cadena de suministro CI (en paralelo, sin superposición)
              │
    Reconciliación definitiva del inventario en `main`
              │
    QA-01.2 restante (`01.2B`, `01.2C`, `01.2D`) — Seguridad y fiabilidad
              │
    ├── QA-01.3 (`01.3A`–`01.3D`) — Complejidad cognitiva y mantenibilidad
    │
    └── QA-01.4 (`01.4A`–`01.4E`) — Saneamiento semántico y estructural
              │
    QA-01.5B — Ampliación final y certificación de cobertura
              │
    QA-01.6 — Certificación integral y acta de cierre
```

- **`QA-01.5A` (Pruebas de caracterización y protección contra regresiones):** corte **P0 transversal**; se ejecuta antes y durante los cortes correctivos sobre módulos sensibles (`crypto-v4.js`, `backup-v4.js`, `sync-incremental-*.mjs`, `sync-v3-contract.mjs`, `auth-entry.js`, Edge Function incremental).
- **Paralelismo acotado:** solo se ejecutan ramas en paralelo cuando no existe superposición de archivos, contratos ni dependencias.

---

## 4. Estructura y estado de los cortes

| Corte | Prioridad | Alcance principal | Estado |
| --- | --- | --- | --- |
| **`QA-01.0`** | P0 — Habilitante | Migración de SonarCloud a CI (`SONAR_TOKEN`), `sonar-project.properties`, cobertura JS LCOV inicial y `sonarcloud.yml`. | **Cerrado** (PR #67, verificado en `eb7b490` / `90ec57b` — solo infraestructura de medición) |
| **`QA-01.1`** | P0 — Bloqueante | Diagnóstico inicial e inventario paginado de 216 incidencias, detección de punto ciego `detectBundles` (11 módulos) y 51 advertencias PL/SQL. | **Cerrado** (PR #68 en `main` `2a7009e7`) |
| **`QA-01.1R`** | P0 — Recalibración | Activar `sonar.javascript.detectBundles=false`, verificar análisis efectivo de los 11 módulos `app/*.js`, reconciliar inventario/línea base y definir estrategia SQL para `QA-01.4D`. | **Cerrado y reconciliado** (PR #69 → `4cc0415`; reconciliación en `4b896a5`: `57/57` archivos, `0` sin UDG, `+49` preexistentes) |
| **`QA-01.2A`** | P0 — Seguridad CI | Cadena de suministro CI: `S8541`, `S8543`, `S8544`, lockfiles Python con `--require-hashes` y `--only-binary :all:`, `npm ci`, fijación de acciones a SHAs completos y `persist-credentials: false`. | **Cerrado y verificado en `main`** (PR #70 → `4b896a5`; `3` vulnerabilidades cerradas) |
| **`QA-01.2B`** | P0 — Seguridad | `S2245` (`app/digitalizar.html:277`): reemplazo de `Math.random()` por `ArchivitoLocalGeneration.secureUuid()` fail-closed + pruebas `QA-01.5A`. | **Cerrado y verificado en `main`** (PR #72 → `c5fa270`; **`0` vulns / `Security A`**, `local-generation.js` `100 %`) |
| **`QA-01.2C` / `01.2D`** | P0 — Fiabilidad | `QA-01.2C`: `css:S4649` × 8 + `Web:InputWithoutLabelCheck` (`app/index.html`); `QA-01.2D`: `S7727` (`app/archive-v3.js:81`) + `S9383` × 2 (`app/visor-3d-data.js:74,103`). | **Cerrados y verificados en `main`** (PR #73 → `8bb1e6e`, PR #74 → `27e45e8`; **`0` bugs / `Reliability A`**, **`A/A/A` global**, cobertura `73,6 %`) |
| **`QA-01.5A`** | P0 — Transversal | Pruebas de caracterización y escenarios negativos antes de intervenir módulos sensibles. | **Cerrado** (integrado en PR #72–#86) |
| **`QA-01.3`** | P1 — Complejidad | `QA-01.3A` (retención/contratos), `QA-01.3B` (motor incremental/transporte), `QA-01.3C` (auth/digitalización/módulos UI recalibrados), `QA-01.3D` (Edge Function/servicios). | **Cerrado 100 % en `main`** (PR #77–#80 → `c54b5a3`; `25/25` cerradas, `81,3 %` cobertura global) |
| **`QA-01.4`** | P1/P2 — Saneamiento | `QA-01.4A` (estilo JS/TS), `QA-01.4B` (asincronía/secuencialidad `S9382` caso por caso), `QA-01.4C` (HTML/CSS/Python), `QA-01.4D` (SQL PostgreSQL respetando MD5 `E.5.6`), `QA-01.4E` (código obsoleto con evidencia). | **Cerrado 100 % en `main`** (PR #81–#85 → `e881764`: `0` `Pendiente` en todo el inventario, `40` trazadas, `4` símbolos muertos eliminados) |
| **`QA-01.5B`** | P1 — Cobertura final | Auditoría de `lcov-validator.mjs`, cobertura de preservación/criptografía/auth/persistencia, evaluación de cobertura Chromium/Playwright y consolidación `>= 80 %` real (90 % aspiracional en módulos sensibles). | **Cerrado 100 % en `main`** (PR #86 → `c690929`: `31` módulos LCOV `97,86 %`, **`90,9 %` cobertura global SonarCloud**, `93,9 %` New Code) |
| **`QA-01.6`** | P0 — Cierre | Auditoría final SonarCloud, certificación funcional, recertificación Cloud local `E.3`–`E.5.6`, auditoría remota solo lectura, gobernanza y `docs/qa/ACTA_CIERRE_QA_01.md`. | **Certificado — PR de cierre documental ([ACTA_CIERRE_QA_01.md](./ACTA_CIERRE_QA_01.md))** |

---

## 5. Protocolo obligatorio por lote (13 pasos)

1. Verificar `main` y la línea base aplicable.
2. Seleccionar incidencias concretas mediante `issue_key`.
3. Analizar causa raíz y riesgo.
4. Identificar contratos afectados.
5. Establecer pruebas de caracterización (`QA-01.5A`).
6. Implementar la corrección mínima.
7. Ejecutar pruebas específicas y suites aplicables.
8. Consultar SonarCloud sobre el SHA exacto.
9. Comparar resultados antes/después.
10. Actualizar inventario y matriz (sin sobrescribir históricos).
11. Emitir informe técnico.
12. Solicitar autorización explícita de merge.
13. Verificar CI posterior a la integración en `main`.

> No considerar corregida una incidencia únicamente porque desaparezca de un informe parcial de PR.

---

## 6. Política de trazabilidad (8 estados)

| Estado | Significado |
| --- | --- |
| `Pendiente` | Hallazgo identificado sin tratar. |
| `En análisis` | Causa y riesgo bajo revisión. |
| `En corrección` | Cambio y pruebas en desarrollo. |
| `Corregida` | Resolución comprobada mediante evidencia en SHA verificado. |
| `Justificada` | Comportamiento intencional técnicamente sustentado. |
| `Falso positivo` | Se demuestra con evidencia que la regla no aplica. |
| `Diferida` | Deuda real pendiente de otra decisión explícita. |
| `Restringida` | No modificable bajo las certificaciones vigentes (ej. MD5 `E.5.6`). |

> No contabilizar como correcciones los cambios de alcance, reclasificaciones (`FIL → UTS`) o incidencias diferidas.

---

## 7. Invariantes, prohibiciones y condiciones de bloqueo

- **Prohibiciones permanentes:** no alterar bytes originales de fotos; no hacer migraciones destructivas; no romper backups v1–v4; no alterar contratos criptográficos sin autorización; no debilitar ACL/RLS/fencing; no abrir gates remotos; no desplegar en Cloudflare ni Supabase; no usar datos personales ni exponer secretos; no usar `NOSONAR`, exclusiones amplias ni rebajas de umbrales; no paralelizar `await` secuenciales sin prueba; no modificar `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` (`prosrc` MD5 `2ba9746fdc9d7ae955832f7c07bf1ead`) por cosmética; no hacer rebase, amend, force-push ni auto-merge.
- **Condiciones de bloqueo:** detener el lote inmediatamente ante regresión funcional, degradación de seguridad, ruptura de contratos certificados, pérdida de integridad, cambio remoto no autorizado, inconsistencia SHA/SonarCloud, CI fallida sin causa, caída inexplicable de cobertura comparable o necesidad de decisión arquitectónica no autorizada.

---

## 8. Definition of Done de `QA-01`

El saneamiento concluye únicamente cuando el alcance de análisis sea confiable (`detectBundles=false`), todas las incidencias estén trazadas individualmente, no queden vulnerabilidades ni bugs confirmados pendientes ni hotspots sin revisar, los objetivos de cobertura acordados (`>= 80 %` real en New Code y Overall recalibrado) estén satisfechos, el Quality Gate esté en `PASS`, las suites funcionales y Cloud locales (`E.3`–`E.5.6`) estén aprobadas, el gate remoto siga `hard-closed`, no haya despliegues no autorizados y exista `docs/qa/ACTA_CIERRE_QA_01.md`.

---

## 9. Documentación de cierre e informes de `QA-01`

- **[ACTA_CIERRE_QA_01.md](./ACTA_CIERRE_QA_01.md)** — certificación final integral y cumplimiento del *Definition of Done* (`QA-01.6`, `main` `c690929`).
- [QA_01_0_MIGRACION_SONARCLOUD.md](./QA_01_0_MIGRACION_SONARCLOUD.md) — cierre de infraestructura CI + LCOV (`PR #67`).
- [LINEA_BASE_CALIDAD.md](./LINEA_BASE_CALIDAD.md) — evolución histórica verificada (`5dacb047` → `c690929`).
- [QA_01_1_DIAGNOSTICO.md](./QA_01_1_DIAGNOSTICO.md) — diagnóstico inicial pre-recalibración (`216` incidencias, `PR #68`).
- [INVENTARIO_SONARCLOUD_PRE_RECALIBRACION.csv](./INVENTARIO_SONARCLOUD_PRE_RECALIBRACION.csv) — copia histórica preservada (`216` filas).
- [QA_01_1R_RECALIBRACION_SONARJS.md](./QA_01_1R_RECALIBRACION_SONARJS.md) — recalibración `detectBundles=false` y estrategia SQL (`PR #69`, `#71`).
- [INVENTARIO_SONARCLOUD.csv](./INVENTARIO_SONARCLOUD.csv) — inventario reconciliado final (`265` filas, `0` `Pendiente`, paridad 1-a-1 con `40` trazadas).
- [MATRIZ_DEUDA_TECNICA.md](./MATRIZ_DEUDA_TECNICA.md) — dependencias y trazabilidad completa de lotes Revisión 02.
- Informes de lotes ejecutados: [QA_01_2B](./QA_01_2B_CRYPTO_ID_DIGITALIZAR.md), [QA_01_2C](./QA_01_2C_CSS_A11Y_INDEX.md), [QA_01_2D](./QA_01_2D_BUGS_RECALIBRADOS.md), [QA_01_3A](./QA_01_3A_COMPLEJIDAD_RETENCION_V3.md), [QA_01_3B](./QA_01_3B_COMPLEJIDAD_MOTOR_INCREMENTAL.md), [QA_01_3C](./QA_01_3C_COMPLEJIDAD_AUTH_UI.md), [QA_01_3D](./QA_01_3D_COMPLEJIDAD_EDGE_FUNCTION.md), [QA_01_4A](./QA_01_4A_ESTILO_JS_TS.md), [QA_01_4B](./QA_01_4B_ASINCRONIA_S9382.md), [QA_01_4C](./QA_01_4C_HTML_CSS_PYTHON.md), [QA_01_4D](./QA_01_4D_SQL_POSTGRESQL.md), [QA_01_4E](./QA_01_4E_CODIGO_OBSOLETO.md), [QA_01_5B](./QA_01_5B_COBERTURA_FINAL.md).
