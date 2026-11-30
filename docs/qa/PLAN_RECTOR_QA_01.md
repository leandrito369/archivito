# Plan Rector QA-01 — Saneamiento de deuda técnica de Archivito

- **Proyecto:** `leandrito369/archivito`
- **Organización SonarCloud:** `leandrolobayan` (`projectKey: leandrito369_archivito`)
- **Línea base de referencia:** `main` — `5dacb047eeccdea1f4422b459cc36a0b26ea2030`
- **Fecha de adopción:** 30/11/2026
- **Naturaleza:** mantenimiento correctivo, preventivo y mejora de calidad interna (sin nuevas funcionalidades de negocio).

---

## 1. Objetivo general

Reducir la deuda técnica acumulada durante el desarrollo y la consolidación de Archivito, establecer mecanismos confiables y reproducibles de medición de calidad (análisis estático + cobertura real en CI), y garantizar que las futuras funcionalidades del roadmap (`0.4B` complemento, `0.5A`, `0.5B`) se construyan sobre una arquitectura mantenible, segura y verificable.

> **Alcance estricto:** `QA-01` no incorpora nuevas funcionalidades de producto ni modifica los contratos funcionales o de seguridad ya certificados.

---

## 2. Invariantes no negociables

1. **Sin atajos cosméticos:** prohibido resolver incidencias mediante `NOSONAR`, exclusiones amplias de código productivo, desactivación de reglas o aceptación masiva de deuda sin justificación técnica individual.
2. **Integridad de recuerdos:** ninguna refactorización puede alterar los bytes originales de las fotografías, romper la apertura de recuerdos existentes ni introducir migraciones destructivas de IndexedDB.
3. **Gate remoto y despliegues intactos:** no desplegar ni modificar Supabase Hosted ni Cloudflare Pages durante `QA-01`; el gate de sincronización remota permanece `hard-closed`.
4. **Contrato SQL `E.5.6` protegido:** no modificar `docs/sql/cloud_03_5c3b2a_closed_rpc.sql` por cosmética de estilo (`plsql:S1192`), dado que las pruebas de certificación `E.5.6` verifican el hash MD5 exacto de `prosrc` (`2ba9746fdc9d7ae955832f7c07bf1ead`).
5. **Privacidad y secretos:** jamás versionar fotos privadas, respaldos, correos, UIDs reales ni `SONAR_TOKEN`; nunca exponer secretos en logs ni en código del cliente.
6. **Gobernanza de ramas:** ningún PR se fusiona en `main` sin aprobación explícita.

---

## 3. Situación de partida verificada en `main` (`5dacb047`)

| Indicador | Referencia histórica (PR #62) | Línea base verificada en `main` (`5dacb047`) |
| --- | --- | --- |
| Método de análisis SonarCloud | Análisis automático | Análisis automático (`sonar.autoscan.enabled=true`) |
| Quality Gate (`Sonar way`) | — | **ERROR** (`new_security_rating = 3` vs umbral `<= 1`) |
| Incidencias abiertas totales | 244 | **272** (210 en código/config + 62 en `tests/` mal indexado como `FIL`) |
| Vulnerabilidades | — | **4** (`3` en `.github/workflows/browser-smoke.yml`, `1` en `app/digitalizar.html`) |
| Bugs | — | **9** (`8` `css:S4649` + `1` `Web:InputWithoutLabelCheck` en `app/index.html`) |
| Code Smells | — | **259** |
| Security Hotspots | — | **0** |
| Cobertura reportada en SonarCloud | 0,0 % | No reportada (**0,0 %**) |
| Duplicación global | — | **1,3 %** (2 bloques duplicados) |
| Tamaño y complejidad | — | 8.793 NCLOC / 2.513 complejidad / 1.682 complejidad cognitiva |
| Pruebas E2E de navegador | 27/27 aprobadas | 27/27 aprobadas (Chromium + Firefox) |
| Gate de sincronización remoto | Hard-closed | Hard-closed |

> **Nota sobre PR #66 (`0.4B` complemento):** el PR #66 (`feat/04b-sha256-duplicados-y-papelera`) se encuentra abierto y en verde con 0 incidencias nuevas en SonarCloud, a la espera de decisión explícita de fusión. `QA-01.0` se desarrolla sobre una rama limpia desde `main` (`5dacb047`) para no acoplar la migración de CI a cambios de producto.

---

## 4. Estructura reorganizada de cortes (`QA-01.0` → `QA-01.6`)

La incorporación de **`QA-01.0`** adelanta la migración de SonarCloud a análisis basado en CI (`SONAR_TOKEN`) e instrumentación inicial de cobertura JavaScript LCOV, de modo que todo el saneamiento posterior se mida de forma reproducible y trazable contra cada SHA.

| Corte | Prioridad | Responsabilidad principal | Estado |
| --- | --- | --- | --- |
| **`QA-01.0`** | P0 — Habilitante | Migrar SonarCloud de Análisis Automático a CI (`SONAR_TOKEN`), versionar `sonar-project.properties` e instrumentar cobertura JS LCOV inicial. | **Validado en PR #67** (`Quality Gate OK`, `95,5 %` `new_coverage`; pendiente fusión a `main` para `QA-01.0I`–`0J`) |
| **`QA-01.1`** | P0 — Bloqueante | Diagnóstico e inventario completo de deuda técnica sobre el análisis CI estabilizado, clasificación por riesgo/módulo y matriz de trazabilidad. | Pendiente de cierre de `QA-01.0` |
| **`QA-01.2`** | P0 — Crítico | Corrección de vulnerabilidades (`browser-smoke.yml`, `app/digitalizar.html`), bugs (`app/index.html`), permisos de workflows y fiabilidad de almacenamiento/OAuth. | Pendiente |
| **`QA-01.3`** | P1 — Alto | Reducción de complejidad cognitiva (`S3776` en `app/sync-*.mjs`, `supabase/functions/...`) y modularización de páginas extensas (`index.html`, `digitalizar.html`). | Pendiente |
| **`QA-01.4`** | P1 — Medio | Reducción de duplicación (`1,3 %`), limpieza de patrones obsoletos (`S2681`, `S7723`, `S9382`) y tratamiento documentado del perfil SQL sin romper `E.5.6`. | Pendiente |
| **`QA-01.5`** | P1 — Alto | Ampliación de cobertura real de pruebas (módulos JS no cubiertos en `app/`, pruebas Python/SQL con reporte de cobertura y verificación de regresiones). | Pendiente |
| **`QA-01.6`** | P1 — Cierre | Certificación integral en `main`, Quality Gate en `PASS` estable y gobernanza preventiva para el roadmap `0.5A` / `0.5B`. | Pendiente |

---

## 5. Detalle operativo de los cortes

### `QA-01.0` — Migración de SonarCloud a CI (`SONAR_TOKEN`)

- **Documentación y runbook:** [QA_01_0_MIGRACION_SONARCLOUD.md](./QA_01_0_MIGRACION_SONARCLOUD.md)
- **Línea base cuantitativa:** [LINEA_BASE_CALIDAD.md](./LINEA_BASE_CALIDAD.md)
- **Entregables de repositorio:** `sonar-project.properties`, `.github/workflows/sonarcloud.yml`, `scripts/coverage/`, `tests/test_coverage_lcov.mjs`, `package.json`, `docs/qa/*.md`.
- **Criterio de cierre:** primer análisis CI exitoso con importación LCOV real, comparación documentada antes/después sin pérdidas ocultas de alcance y confirmación de ausencia de conflicto con Análisis Automático.

### `QA-01.1` — Diagnóstico e inventario de deuda técnica

- **Subcortes:** `QA-01.1A` (inventario Overall + New Code en CI), `QA-01.1B` (clasificación por regla/severidad/archivo/lenguaje/categoría), `QA-01.1C` (mapa de módulos críticos), `QA-01.1D` (auditoría de perfiles y Quality Gate), `QA-01.1E` (línea base de cobertura, duplicación y complejidad), `QA-01.1F` (backlog priorizado y matriz de trazabilidad).
- **Entregables previstos:** `docs/qa/QA_01_1_DIAGNOSTICO.md`, `docs/qa/INVENTARIO_SONARCLOUD.csv`, `docs/qa/MATRIZ_DEUDA_TECNICA.md`.

### `QA-01.2` — Seguridad y fiabilidad

- Precedencia absoluta sobre mejoras estéticas.
- Foco inicial verificado en `main`:
  - `githubactions:S8541`, `githubactions:S8543`, `githubactions:S8544` en `.github/workflows/browser-smoke.yml` + fijación por SHA completo de todas las GitHub Actions en los workflows existentes.
  - `javascript:S2245` (`Math.random()`) en `app/digitalizar.html:270`.
  - 8 bugs `css:S4649` y 1 bug de accesibilidad `Web:InputWithoutLabelCheck` en `app/index.html`.

### `QA-01.3` — Complejidad y mantenibilidad

- Reducir las 16 alertas de complejidad cognitiva (`javascript:S3776` × 15 + `typescript:S3776` × 1) concentradas en `app/sync-*.mjs` y `supabase/functions/archivito-sync-incremental/index.ts`.
- Extraer lógica inline extensa de `app/index.html` y `app/digitalizar.html` con pruebas de regresión E2E (Chromium + Firefox) en cada paso.

### `QA-01.4` — Duplicación y código innecesario

- Sanear code smells sistemáticos (`javascript:S2681`, `S7723`, `S9382`, `S6582`, `S3358`, `Web:S6819`, `python:S9073`) preservando contratos públicos y sin alterar el hash SQL certificado por `E.5.6`.

### `QA-01.5` — Cobertura real de pruebas

- Extender la cobertura real medida hacia los módulos del producto en `app/` hoy ejercitados solo vía E2E (`archive-v3.js`, `backup-v4.js`, `capture-existing.js`, `crypto-v4.js`, `visor-3d-data.js`, `auth-return.js`, `local-generation.js`) y evaluar integración de cobertura Python cuando aporte señal real sin acoplar Supabase al pipeline liviano.

### `QA-01.6` — Certificación integral y gobernanza

- Verificación completa: `sonarcloud.yml`, `pages-build.yml`, `browser-smoke.yml` (Chromium + Firefox) y workflows de certificación incremental en verde.
- Quality Gate en `PASS` sobre `main`, reporte final de cierre y reactivación controlada del roadmap funcional (`0.5A`, `0.5B`).
