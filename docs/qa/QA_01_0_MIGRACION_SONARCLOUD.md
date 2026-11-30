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

- Fija explícitamente `sonar.organization=leandrolobayan`, `sonar.projectKey=leandrito369_archivito` y `sonar.sourceEncoding=UTF-8`.
- Separa de forma disjunta el código productivo y la suite de pruebas:
  - `sonar.sources=app,server,scripts,supabase,docs,.github`
  - `sonar.tests=tests`
- Excluye **únicamente** dependencias y artefactos generados (`node_modules/**`, `dist/**`, `build/**`, `coverage/**`, `**/package-lock.json`). No se excluye código fuente, SQL ni workflows.
- Configura `sonar.javascript.lcov.reportPaths=coverage/lcov.info`.

> **Efecto esperado y documentado al separar `sonar.tests=tests`:** los 44 archivos de `tests/` pasarán de `FIL` (fuente productivo) a `UTS` (pruebas unitarias). En la línea base pre-migración existían **62 incidencias** dentro de `tests/` (sobre 272 totales); el inventario post-migración (`QA-01.0I`) verificará que las **210 incidencias** de código productivo, SQL y workflows permanezcan íntegras y visibles, mientras que `tests/` deje de penalizar `new_coverage`.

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

### Paso 1 — Crear y registrar `SONAR_TOKEN` (`QA-01.0C`)

1. En **SonarQube Cloud** (`https://sonarcloud.io`), ingresar a la organización `leandrolobayan` → proyecto `leandrito369_archivito` (o `My Account → Security`).
2. Generar un nuevo token de análisis (por ejemplo `archivito-github-actions-ci`) con el menor alcance disponible para ejecutar análisis.
3. En **GitHub** (`https://github.com/leandrito369/archivito/settings/secrets/actions`), pulsar **New repository secret**:
   - **Name:** `SONAR_TOKEN`
   - **Secret:** pegar el token generado.
4. No pegar ni guardar el valor del token en código, issues ni chats.

### Paso 2 — Desactivar Análisis Automático (`QA-01.0G`)

1. En **SonarQube Cloud**, abrir `leandrolobayan` → `leandrito369_archivito` → **Administration → Analysis Method**.
2. Desactivar el interruptor **Automatic Analysis** (`OFF`).
3. Confirmar que el método activo pasa a **GitHub Actions** (CI-based analysis).

### Paso 3 — Ejecutar y certificar el primer análisis CI (`QA-01.0H`–`QA-01.0J`)

1. Re-ejecutar el workflow **SonarCloud — análisis estático y cobertura JS (CI)** en el PR de `QA-01.0` (o dispararlo vía `workflow_dispatch` tras fusionar).
2. Verificar en los logs de `SonarSource/sonarqube-scan-action`:
   - `coverage/lcov.info` fue leído e importado sin warnings de rutas no resueltas.
   - `Quality Gate` evaluado sobre el SHA exacto del commit.
3. Registrar las métricas post-migración en la tabla comparativa de [LINEA_BASE_CALIDAD.md](./LINEA_BASE_CALIDAD.md) (`QA-01.0I`) y marcar `QA-01.0J` como cerrado.

---

## 6. Plan de rollback

Si surgiera algún bloqueo operativo durante el corte:

1. En SonarQube Cloud (`Administration → Analysis Method`), volver a activar **Automatic Analysis (`ON`)**.
2. Pausar o revertir el workflow `.github/workflows/sonarcloud.yml` para evitar ejecuciones duplicadas contra Automatic Analysis.
3. El proyecto vuelve inmediatamente al estado previo sin impacto sobre Cloudflare Pages, IndexedDB ni las pruebas E2E.

---

## 7. Checklist de seguimiento `QA-01.0`

| Subcorte | Actividad | Responsable | Estado |
| --- | --- | --- | --- |
| `QA-01.0A` | Auditar configuración actual de SonarCloud | Repositorio / Agente | Completado (`2026-11-30`) |
| `QA-01.0B` | Exportar métricas e inventario pre-migración en `main` (`5dacb047`) | Repositorio / Agente | Completado (`LINEA_BASE_CALIDAD.md`) |
| `QA-01.0C` | Crear `SONAR_TOKEN` y guardarlo en GitHub Actions Secrets | Usuario (manual) | **Pendiente** |
| `QA-01.0D` | Versionar `sonar-project.properties` | Repositorio / Agente | Completado |
| `QA-01.0E` | Instrumentar cobertura JS LCOV (`scripts/coverage/`, `package.json`, tests) | Repositorio / Agente | Completado (`81/81` tests, `93,22%` en módulos unitarios) |
| `QA-01.0F` | Crear workflow independiente `.github/workflows/sonarcloud.yml` | Repositorio / Agente | Completado |
| `QA-01.0G` | Desactivar Automatic Analysis en SonarCloud | Usuario (manual) | **Pendiente** |
| `QA-01.0H` | Ejecutar primer análisis SonarCloud desde GitHub Actions | CI / Agente | Bloqueado por `0C` + `0G` |
| `QA-01.0I` | Comparar inventario, archivos indexados y cobertura antes/después | Agente | Bloqueado por `0H` |
| `QA-01.0J` | Certificar línea base post-migración y cerrar `QA-01.0` | Agente + Usuario | Bloqueado por `0I` |
