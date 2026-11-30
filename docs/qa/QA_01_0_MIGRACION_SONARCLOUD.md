# QA-01.0 — Migración de SonarCloud a análisis basado en CI (`SONAR_TOKEN`)

- **Línea base:** `main` (`5dacb047eeccdea1f4422b459cc36a0b26ea2030`)
- **Organización SonarCloud:** `leandrolobayan`
- **Proyecto SonarCloud:** `leandrito369_archivito`
- **Plan marco:** [PLAN_RECTOR_QA_01.md](./PLAN_RECTOR_QA_01.md)
- **Línea base cuantitativa:** [LINEA_BASE_CALIDAD.md](./LINEA_BASE_CALIDAD.md)

---

## 1. Motivación técnica

El análisis automático de SonarCloud fue útil en las fases iniciales, pero presenta dos limitaciones estructurales para el estado actual de Archivito:

1. **No importa reportes de cobertura externos (`LCOV`):** SonarCloud reportaba `0,0 %` de cobertura pese a contar con 81 pruebas unitarias JavaScript y 27 pruebas E2E en navegador real.
2. **Clasificación automática incorrecta de `tests/`:** el análisis automático indexaba los 44 archivos de `tests/` como código fuente productivo (`FIL = 100`, `UTS = 0`), distorsionando el conteo de líneas productivas (`ncloc`) e impidiendo medir cobertura real sobre el código del producto.

Migrar a análisis basado en CI resuelve ambos problemas mediante configuración versionada (`sonar-project.properties`), cobertura LCOV verificable (`scripts/coverage/`) y un workflow independiente (`.github/workflows/sonarcloud.yml`).

---

## 2. Auditoría pre-migración (`QA-01.0A`)

Consultado en vivo contra la API pública de SonarCloud el 30/11/2026 sobre el último análisis de `main` (`84a3b920-5ccd-4e93-ae5e-70e4a4959840`, revisión `5dacb047eeccdea1f4422b459cc36a0b26ea2030`):

| Parámetro auditado | Valor observado pre-migración |
| --- | --- |
| `sonar.organization` | `leandrolobayan` |
| `sonar.projectKey` | `leandrito369_archivito` |
| `sonar.autoscan.enabled` | `true` (Análisis Automático activo) |
| `sonar.scanner.autoconfig.enabled` | `true` |
| Archivo de configuración en repo | Ninguno (ni `sonar-project.properties` ni `.sonarcloud.properties`) |
| Quality Gate activo | `Sonar way` (ID `9`, integrado por defecto, Clean as You Code) |
| Condiciones del Quality Gate | `new_security_rating <= A`, `new_reliability_rating <= A`, `new_maintainability_rating <= A`, `new_coverage >= 80%`, `new_duplicated_lines_density <= 3%`, `new_security_hotspots_reviewed == 100%` |
| Perfiles de calidad activos | `Sonar way comprehensive` en los 6 lenguajes detectados (`js`, `plsql`, `py`, `ts`, `web`, `yaml`) |
| Archivos indexados | 100 archivos como `FIL` (44 pertenecientes a `tests/`), 0 archivos como `UTS` |
| GitHub Actions Secrets (`leandrito369/archivito`) | Vacío (`SONAR_TOKEN` aún no creado) |

---

## 3. Arquitectura implementada (`QA-01.0D`, `QA-01.0E`, `QA-01.0F`)

### 3.1 Configuración versionada (`sonar-project.properties`)

- Fija explícitamente `sonar.organization=leandrolobayan`, `sonar.projectKey=leandrito369_archivito`, `sonar.sourceEncoding=UTF-8` y `sonar.python.version=3.12`.
- Opera junto a SonarCloud Autoconfig (`sonar.scanner.autoconfig.enabled=true`), que analiza el proyecto completo por defecto y clasifica automáticamente los archivos de `tests/` como `UTS` sin duplicar propiedades obsoletas (`sonar.sources` / `sonar.tests`).
- Excluye **únicamente** dependencias y artefactos generados (`node_modules/**`, `dist/**`, `build/**`, `coverage/**`, `**/package-lock.json`). No se excluye código fuente, SQL ni workflows.
- Configura `sonar.javascript.lcov.reportPaths=coverage/lcov.info`.

> **Efecto verificado en el primer análisis CI (`PR #67`):** `tests/test_coverage_lcov.mjs` fue clasificado como `UTS` (`new_lines_to_cover = 0`), mientras que `scripts/coverage/lcov-validator.mjs` (`99,06 %`) y `scripts/coverage/run-js-coverage.mjs` (`85,83 %`) importaron su cobertura exacta desde `coverage/lcov.info` en `31 ms`, alcanzando **`95,5 %` de cobertura en New Code** y Quality Gate `OK`.

### 3.2 Instrumentación de cobertura JavaScript (`scripts/coverage/`)

- Usa exclusivamente el motor nativo V8 de Node.js 22 (`node --test --experimental-test-coverage`) con reporte simultáneo `spec` (consola) y `lcov` (`coverage/lcov.info`), sin añadir nuevas dependencias npm.
- [`scripts/coverage/run-js-coverage.mjs`](../../scripts/coverage/run-js-coverage.mjs):
  - Descubre determinísticamente `tests/test_*.mjs` y `tests/test_*.cjs` (excluyendo `test_pages_build.mjs`, que audita artefactos compilados en `dist/`).
  - Borra cualquier `coverage/lcov.info` previo antes de ejecutar y elimina reportes parciales si falla alguna prueba (sin falsos verdes).
  - Limpia `NODE_V8_COVERAGE` y `NODE_TEST_CONTEXT` del entorno hijo para garantizar ejecuciones herméticas.
- [`scripts/coverage/lcov-validator.mjs`](../../scripts/coverage/lcov-validator.mjs):
  - Falla explícitamente si `coverage/lcov.info` falta, está vacío, no contiene registros `SF:`, contiene rutas absolutas/duplicadas/escapadas (`..`), referencia archivos inexistentes, incluye rutas de `tests/`/`dist/`/`node_modules/` o reporta `LF=0`.
- Validado por [`tests/test_coverage_lcov.mjs`](../../tests/test_coverage_lcov.mjs) y expuesto vía `npm run test:coverage`.

### 3.3 Workflow independiente (`.github/workflows/sonarcloud.yml`)

- Independiente de `pages-build.yml`, `browser-smoke.yml` y los workflows de certificación `E.3`–`E.5.6`.
- Triggers: `push` en `main`, `pull_request` (`opened`, `synchronize`, `reopened`) y `workflow_dispatch`.
- Controles de seguridad aplicados:
  - `permissions: contents: read` (mínimo privilegio).
  - Todas las GitHub Actions fijadas a **SHAs completos de 40 caracteres**:
    - `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1` (`v7.0.1`) con `fetch-depth: 0`
    - `actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1` (`v7.1.0`) leyendo `.nvmrc` (`22`)
    - `SonarSource/sonarqube-scan-action@70bad232163b09d998ea0707ee80c0ec80798c16` (`v8.5.1`, con verificación OpenPGP activa del binario del scanner)
  - Instalación reproducible con `npm ci --include=dev --ignore-scripts --no-audit --no-fund`.
  - No utiliza `pull_request_target`.
  - Bloquea el paso del scanner en PRs originados en forks (`github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository`).
  - Expone `SONAR_TOKEN` únicamente en `env` del paso del scanner.

---

## 4. Gestión segura de `SONAR_TOKEN`

| Parámetro | Valor / Política |
| --- | --- |
| Nombre del secreto | `SONAR_TOKEN` |
| Almacenamiento | GitHub Actions Repository Secrets (`leandrito369/archivito`) |
| Alcance mínimo | Permiso de ejecución de análisis sobre `leandrito369_archivito` (preferir token acotado de proyecto/organización si el plan lo habilita; en su defecto, token de usuario con rol mínimo de análisis) |
| Acceso desde frontend (`app/`, `dist/`) | Prohibido |
| Acceso desde Cloudflare / Supabase | Innecesario y prohibido |
| Inclusión en el repositorio o historial Git | Prohibida |
| Exposición en logs o shells | Prohibida |

---

## 5. Procedimiento de corte manual (`QA-01.0C` y `QA-01.0G` → `QA-01.0H`–`QA-01.0J`)

> **Importante:** SonarCloud **no permite** ejecutar Análisis basado en CI mientras el Análisis Automático siga activado; el scanner devolverá error hasta desactivar Automatic Analysis.

### Paso 1 — Crear y registrar `SONAR_TOKEN` (`QA-01.0C`) — Completado

1. En **SonarQube Cloud** (`https://sonarcloud.io`), organización `leandrolobayan` → proyecto `leandrito369_archivito`, se generó el token de análisis.
2. En **GitHub** (`Settings → Secrets and variables → Actions`), quedó registrado el secreto de repositorio **`SONAR_TOKEN`** (`2026-11-30T05:32:53Z`).

### Paso 2 — Desactivar Análisis Automático (`QA-01.0G`) — Completado

1. En **SonarQube Cloud** → `Administration → Analysis Method`, se desactivó **Automatic Analysis** (`sonar.autoscan.enabled = false`).

### Paso 3 — Ejecutar y certificar el primer análisis CI (`QA-01.0H`–`QA-01.0J`) — Completado

1. **Validación en PR #67 (`QA-01.0H`):** completada el `2026-11-30` (`run 46356758523` / `46360795308`), con importación limpia de `coverage/lcov.info` (`31 ms`), **`95,5 %` de `new_coverage`**, `0` incidencias nuevas y Quality Gate **`OK`**.
2. **Validación global en `main` pre-PR #66 (`QA-01.0I`, `eb7b490`, run `46424774008`, análisis `cb84ce9d-9142-4af0-9b5b-d744f9111157`):** cobertura global pasó de `0,0 %` a **`77,5 %`** (`76,4 %` líneas, `79,7 %` ramas, `76,8 %` código nuevo), `100 %` de paridad en los 6 directorios productivos (`app:145`, `docs:25`, `server:15`, `supabase:13`, `scripts:9`, `.github:3`), `tests/` reclasificado de `FIL` a `UTS` (`59 FIL / 45 UTS`) explicando las 55 incidencias retiradas sin contabilizarlas como correcciones.
3. **Validación definitiva post-0.4B en `main` (`QA-01.0J`, `90ec57b`, run `46433986991`, análisis `1599a6bc-97af-42db-8d55-8c7923ee9cd3`):** cobertura global **`78,5 %`** (`78,0 %` líneas, `79,5 %` ramas, `93,3 %` código nuevo), `60 FIL / 47 UTS`, `216` incidencias abiertas (`-1` corrección legítima `Web:S5255` en PR #66), `0` despliegues automáticos de Cloudflare en `main`.

> **Dictamen de cierre de `QA-01.0`:** **CERRADO exclusivamente como certificación de la infraestructura de medición.** La deuda técnica histórica (`4` vulnerabilidades, `9` bugs, `203` code smells en Overall Code) queda inventariada y asignada en `QA-01.1` para corrección a partir de `QA-01.2`.

---

## 6. Plan de rollback

Si surgiera algún bloqueo operativo en la infraestructura de análisis:

1. En SonarQube Cloud (`Administration → Analysis Method`), volver a activar **Automatic Analysis (`ON`)**.
2. Pausar o revertir el workflow `.github/workflows/sonarcloud.yml` para evitar ejecuciones duplicadas contra Automatic Analysis.
3. El proyecto vuelve inmediatamente al estado previo sin impacto sobre Cloudflare Pages, IndexedDB ni las pruebas E2E.

---

## 7. Checklist de seguimiento `QA-01.0`

| Subcorte | Actividad | Responsable | Estado |
| --- | --- | --- | --- |
| `QA-01.0A` | Auditar configuración actual de SonarCloud | Repositorio / Agente | Completado (`2026-11-30`) |
| `QA-01.0B` | Exportar métricas e inventario pre-migración en `main` (`5dacb047`) | Repositorio / Agente | Completado (`LINEA_BASE_CALIDAD.md`) |
| `QA-01.0C` | Crear `SONAR_TOKEN` y guardarlo en GitHub Actions Secrets | Usuario | Completado (`2026-11-30T05:32:53Z`) |
| `QA-01.0D` | Versionar `sonar-project.properties` | Repositorio / Agente | Completado (PR #67 en `main`) |
| `QA-01.0E` | Instrumentar cobertura JS LCOV (`scripts/coverage/`, `package.json`, tests) | Repositorio / Agente | Completado (`92,16 %` en 20 módulos unitarios en `90ec57b`) |
| `QA-01.0F` | Crear workflow independiente `.github/workflows/sonarcloud.yml` | Repositorio / Agente | Completado (PR #67 en `main`) |
| `QA-01.0G` | Desactivar Automatic Analysis en SonarCloud | Usuario | Completado (`sonar.autoscan.enabled=false`) |
| `QA-01.0H` | Ejecutar primer análisis SonarCloud desde GitHub Actions | CI / Agente | Completado (PR #67 `46360795308` y `main` `46424774008`) |
| `QA-01.0I` | Comparar inventario global en `main`, archivos `FIL`/`UTS` y cobertura antes/después | Agente | Completado (`eb7b490` y `90ec57b` en `LINEA_BASE_CALIDAD.md`) |
| `QA-01.0J` | Certificar línea base post-migración y cerrar `QA-01.0` (solo infraestructura de medición) | Agente + Usuario | **Cerrado (`2026-11-30`)** |
