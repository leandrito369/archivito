# Archivito — mapa funcional, estado y prioridades

**Corte de análisis:** 29 de noviembre de 2026  
**Ámbito:** biblioteca privada y local de cartas, fotografías, sobres y otros recuerdos, con horizonte de uso compartido privado entre dos personas.  
**Fuente de estado:** código y PRs de `leandrito369/archivito`, pruebas automatizadas en CI (Node, Playwright Chromium/Firefox, SQL/Supabase local), SonarCloud (A/A/A) y validaciones manuales confirmadas por el usuario.

> **Distinción de estado (29/11/2026):** la rama `main` (`82e788e`) integra las iteraciones **0 (`0.2`)**, **1 (`0.3A`)**, **2 (`0.3B.1` visor Three.js)**, **3 (`0.4A.1` respaldo cifrado v4 y `0.4A.2` conflictos/vista previa/cuota)** y el **motor base de sincronización incremental Cloud `E.5.6`** (certificado localmente, aún sin conectar a la UI principal ni desplegado en Cloudflare Pages / Supabase Hosted). El soporte de imágenes móviles **0.4B (`RF-19`)** está implementado y con CI/SonarCloud en verde en **[PR #64](https://github.com/leandrito369/archivito/pull/64)**, pendiente de merge. No se considera implementada en producción una función sólo planificada, en PR o sin despliegue activo.

## 1. Objetivo y recorrido de usuario

**Objetivo de producto:** preservar la imagen y el contexto de un recuerdo físico, localizarlo y manipularlo digitalmente sin perder el material de origen. La experiencia futura incluye compartirlo de forma privada entre dos personas, pero el núcleo sigue siendo local-first.

**Recorrido completo deseado:**

1. Capturar o importar imágenes del frente, reverso y de varias hojas.
2. Enderezar/corregir perspectiva y conservar fotografía original y derivado por separado.
3. Registrar título, fecha, remitente, destinatario, notas, etiquetas, vínculos y colecciones.
4. Encontrar el recuerdo en biblioteca, favoritos, línea del tiempo o colecciones.
5. Leerlo en 2D o explorarlo como objeto 3D aproximado; navegar hojas y caras.
6. Exportar un respaldo cifrado seguro, verificarlo, previsualizar conflictos y restaurar sin pérdida.
7. En etapa posterior, compartir la colección entre dos personas con permisos privados y sincronización cifrada.

## 2. Convenciones

- **P0 / imprescindible:** seguridad de datos, preservación o funcionamiento básico; no postergar si expone recuerdos a pérdida.
- **P1 / próxima:** valor de producto alto o mejora necesaria para uso cotidiano.
- **P2 / mejora:** optimización o facilidad que no bloquea la biblioteca.
- **P3 / horizonte:** depende de infraestructura y decisiones de seguridad/operación posteriores.
- **Main:** función integrada en `main`. **PR #64:** implementada y verificada en CI, pendiente de merge. **Parcial:** existe parte del alcance en `main`. **Pendiente:** aún no implementada.
- **Versión objetivo:** propuesta, no compromiso de fecha ni de disponibilidad.

## 3. Mapa de requisitos funcionales

| ID | Módulo / función | Estado comprobado | Prioridad | Próximo corte |
|---|---|---|---|---|
| **RF-01** | Biblioteca: alta, lectura, edición y borrado de recuerdos | **Main** (PR #6) | P0 | Mantener regresiones |
| **RF-02** | Hojas ordenadas con fotografías frente y reverso opcional | **Main** (PR #6, #8) | P0 | Mantener regresiones |
| **RF-03** | Datos de cada recuerdo: tipo, título, fecha, remitente, destinatario, notas y etiquetas | **Main** (PR #6) | P1 | Validar fechas y procedencia |
| **RF-04** | Búsqueda, favoritos, filtros y cronología | **Main** (PR #6) | P1 | Mejorar filtros combinados |
| **RF-05** | Cargar y conservar fotografías originales por cara, sin modificación destructiva | **Main** (PR #6–#9) | P0 | Persistir hash SHA-256 por hoja |
| **RF-06** | Digitalización manual: seleccionar cuatro esquinas, corregir perspectiva y previsualizar | **Main** (PR #7–#9) | P0 | Mantener regresiones |
| **RF-07** | Guardar derivado de frente/reverso vinculado a su fuente; editar hojas existentes | **Main** (PR #8–#9) | P0 | Mantener regresiones |
| **RF-08** | Visor de lectura y CSS 3D: giro, zoom, frente/reverso, varias hojas | **Main** (PR #6) | P0 | Fallback permanente |
| **RF-09** | Visor físico con Three.js: malla, grosor, curvatura, texturas y órbita | **Main** (PR #11, #19, #62) | P1 | Mantener regresiones |
| **RF-10** | Modo 2D ante fallo de WebGL y alternancia de originales/derivados | **Main** (PR #11) | P1 | Mantener regresiones |
| **RF-11** | Importación/exportación de respaldos heredados v1, v2 y v3 | **Main** (PR #6, #8) | P0 | Mantener compatibilidad (no cifrados) |
| **RF-12** | Importación atómica tras validación de archivos, sin registros a medias | **Main** (PR #8, #18, #63) | P0 | Mantener regresiones |
| **RF-13** | Respaldo **cifrado v4** (PBKDF2 + AES-GCM) y restauración integral verificable | **Main** (PR #18, #62) | P0 | Mantener regresiones |
| **RF-14** | Integridad SHA-256 para originales, derivaciones y backups | **Parcial en Main** (verificada en backups v4 en PR #18; falta persistir hash por hoja en IndexedDB) | P0 | **0.4B complemento** |
| **RF-15** | Diagnóstico de capacidad disponible, cuota, persistencia y respaldo reciente | **Main** (PR #63) | P0 | Mantener regresiones |
| **RF-16** | Vista previa de importación sin escrituras y resolución explícita de conflictos por ID (`abort`/`skip`/`duplicate`/`replace`) | **Main** (PR #63) | P0 | Mantener regresiones |
| **RF-17** | Modelo separado de activos originales/derivados y migraciones explícitas de IndexedDB | **Parcial**: vínculo lógico por página en v3, blobs embebidos | P1 | 0.4B / 0.5 |
| **RF-18** | Papel 3D más fiel: pliegues **aproximados**, bordes, grosor regulable y lectura táctil | **Parcial**: curvatura regulable y grosor en `main` (PR #11) | P1/P2 | 0.3B.2 |
| **RF-19** | Soporte confiable de imagen móvil: orientación EXIF (`1..8`), HEIC/HEIF por *magic bytes* y MIME vacío sin modificar originales | **PR #64** (CI Chromium/Firefox y SonarCloud verdes; pendiente de merge) | P1 | **Cerrar PR #64** |
| **RF-20** | Optimización de fotos grandes, miniaturas, carga diferida, liberación de GPU y móvil | **Parcial**: miniaturas, límites y liberación por hoja en `main` | P1 | 0.3B.2 / 0.4B |
| **RF-21** | Relaciones entre **sobre → carta → hojas**, adjuntos y orden de apertura | **Pendiente** | P1 | 0.5A |
| **RF-22** | Colecciones temáticas y vínculos entre recuerdos | **Pendiente** | P1 | 0.5A |
| **RF-23** | Procedencia y descripción ampliada (lugar, autoría, estado físico, fecha estimada) | **Parcial**: metadatos básicos | P1 | 0.5A |
| **RF-24** | Eliminación recuperable (papelera), historial de modificaciones y deshacer | **Pendiente** | P1 | **0.4B complemento** |
| **RF-25** | Captura asistida automática de bordes con ajuste manual final | **Pendiente**; cuatro puntos manuales en `main` | P2 | 0.5B |
| **RF-26** | Escaneo de varias fotos por lote o por cámara del móvil | **Pendiente** | P2 | 0.5B |
| **RF-27** | Transcripción manual editable asociada a cada cara; notas sobre la imagen | **Pendiente**; notas generales sí existen | P2 | 0.5B |
| **RF-28** | OCR manuscrito opcional, con revisión humana, sin subir contenido por defecto | **Pendiente** | P2 | 0.6 |
| **RF-29** | Detector de duplicados por hash y sugerencias de consolidación | **Pendiente** | P2 | **0.4B complemento** |
| **RF-30** | Aplicación instalable (PWA), caché offline de recursos y pruebas de desconexión | **Pendiente**; la app actual se sirve localmente o vía build estático `dist/` | P1 | 0.5A / CLOUD-04 |
| **RF-31** | Dos usuarios, Google OAuth y permisos privados por archivo (`archive_members` + RLS) | **Parcial (base en Main, sin despliegue Hosted)**: build `acceso.html`/`auth-return.js` y SQL ACL `E.5.6` certificados en local (PR #62) | P3 | CLOUD-01 |
| **RF-32** | Sincronización cifrada local-first con resolución de conflictos, revocación y recuperación | **Parcial (motor en Main, sin UI ni Hosted)**: cifrado compartido y protocolo incremental `E.5.6` certificados en tests (PR #62) | P3 | CLOUD-02 / CLOUD-03 |
| **RF-33** | Reconstrucción física de dobleces reales a partir de múltiples vistas | **Investigación futura**, no atribuible a dos fotos planas | P3 | Exploración |

### Qué NO debemos afirmar

- Un papel con textura y curvatura en WebGL **no es fotogrametría ni un escaneo de sus dobleces reales**.
- IndexedDB no garantiza conservación indefinida; en ventanas privadas los navegadores rechazan la persistencia y una limpieza del navegador puede borrar recuerdos.
- El respaldo JSON v3 heredado **no está cifrado**; para proteger cartas privadas debe usarse el respaldo cifrado **v4**.
- Aunque el respaldo v4 verifica SHA-256 de originales y derivados, todavía **no** existen hashes persistidos en IndexedDB para detección automática de duplicados.
- `0.4B` (`RF-19`, PR #64) aún **no** está fusionado en `main`.
- La sincronización remota en la interfaz de usuario, el despliegue productivo en Cloudflare Pages / Supabase Hosted, la PWA instalable y el OCR **no están activos en producción**.

## 4. Mapa de requisitos no funcionales

| ID | Propiedad | Exigencia medible de aceptación | Estado |
|---|---|---|---|
| **RNF-01** | Privacidad | Sin transferir fotografías ni metadatos íntimos a servidores o telemetría por defecto | Cumplido en diseño local-first; sin CDN ni telemetría |
| **RNF-02** | Integridad | SHA-256 del original al importar/capturar y comparado tras exportar/restaurar | Verificado en backups v4 (PR #18); falta persistir por hoja en IndexedDB |
| **RNF-03** | Recuperabilidad | Restauración de una colección de prueba en perfil limpio, con todas las caras y derivados | Cumplido y probado en Chromium + Firefox (`tests/test_backup_v4.py`, PR #18 y #63) |
| **RNF-04** | Compatibilidad | Pruebas de CRUD, visor, digitalización y backups en Firefox y Chromium; evaluación móvil | Escritorio Chromium + Firefox validados en CI; imágenes móviles en PR #64; QA físico móvil pendiente |
| **RNF-05** | Accesibilidad | Operar funciones críticas sin mouse, con controles etiquetados y lectura 2D | Parcial; controles semánticos y lectura 2D activos; auditoría completa pendiente |
| **RNF-06** | Rendimiento | Carga bajo demanda y no agotar memoria con fotos grandes o al pasar hojas | Controles iniciales (slices 128 KB en PR #64, límites 35 MB); presupuesto medible pendiente |
| **RNF-07** | Seguridad | Respaldo cifrado autenticado, política de contraseña, error ante corrupción, sin exposición en Git | Cumplido en respaldo v4 (PR #18) y SonarCloud A/A/A (PR #62); sync remota pendiente de UI/Hosted |
| **RNF-08** | Portabilidad | Mantener compatibilidad v1/v2/v3 y evolución a v4 sin pérdida | Cumplido (v1–v4 soportados) |
| **RNF-09** | Mantenibilidad | Pruebas automatizadas de regresión, PRs pequeños, cambios de modelo documentados | Cumplido: CI multi-workflow + SonarCloud A/A/A sin exclusiones |
| **RNF-10** | Fidelidad documental | Original siempre recuperable; toda transformación vinculada, explícita y reversible | Cumplido en v3/v4 con manifiesto SHA-256 en respaldos |

## 5. Modelo de dominio objetivo y relaciones

```mermaid
flowchart TD
  C[Colección] --> R[Recuerdo]
  S[Sobre] -->|contiene o acompaña| R
  R --> P[Hoja ordenada]
  P --> CF[Frente]
  P --> CB[Reverso opcional]
  CF --> O[Fotografía original inmutable]
  CB --> O2[Fotografía original inmutable]
  O --> D[Derivado corregido]
  O2 --> D2[Derivado corregido]
  D --> T[Parámetros y procedencia del recorte]
  D2 --> T2[Parámetros y procedencia del recorte]
  R --> M[Metadatos y notas]
  R -.-> B[Respaldo seguro e íntegro v4]
```

**Nota de implementación:** hoy Original y Derivado están vinculados lógicamente como blobs dentro de cada hoja en IndexedDB (`schemaVersion: 3`, con `syncGeneration` vía `local-generation.js`); el diagrama muestra el **modelo conceptual objetivo**, no tablas físicas separadas. No migrar stores sin prueba de restauración y rollback.

**Invariantes del producto:**

1. Reemplazar/recortar un derivado nunca sobrescribe el `Blob` original.
2. El reverso vacío se diferencia de un reverso con foto sin digitalización.
3. Una hoja pertenece a un recuerdo y tiene orden estable.
4. La importación de respaldo se valida y previsualiza antes de escribir; por defecto cancela ante IDs repetidos y sólo omite, duplica o reemplaza bajo elección explícita.
5. El modo 3D es opcional; la lectura 2D debe ser siempre posible.
6. Cualquier mecanismo de cifrado prueba **restauración** además de exportación, sin exponer claves en logs ni en Git.

## 6. Ruta de ejecución actualizada

| Orden | Corte | Resultado verificable | Estado |
|---|---|---|---|
| **0** | **0.3B.1 — Visor Three.js** | PR #11 integrado + bundle Pages sin `node_modules` (PR #19, #62) | **Completado en `main`** (Issue #3 cerrado) |
| **1** | **0.4A.1 — Respaldo cifrado v4** | Cifrado autenticado AES-GCM + manifiesto SHA-256 + restauración en perfil limpio (PR #18) | **Completado en `main`** (Issue #4 cerrado) |
| **2** | **0.4A.2 — Conflictos y diagnóstico de cuota** | Vista previa sin escrituras, políticas `abort`/`skip`/`duplicate`/`replace`, cuota y persistencia (PR #63) | **Completado en `main`** (Issue #4 cerrado) |
| **3** | **Base Cloud `E.5.6` y consolidación** | SQL ACL managed sin superuser, retiro de laboratorios, `dist/` limpio y SonarCloud A/A/A (PR #62) | **Completado en `main`** (sin despliegue Hosted) |
| **4** | **0.4B.1 — Imágenes móviles (`RF-19`)** | EXIF `1..8` sin tocar originales, rechazo claro HEIC/HEIF por *magic bytes*, MIME vacío móvil | **En [PR #64](https://github.com/leandrito369/archivito/pull/64)** (pendiente de merge) |
| **5** | **0.4B.2 — Protección y deduplicación local** | Papelera/borrado recuperable (`RF-24`) + SHA-256 persistido en IndexedDB y detector de duplicados (`RF-14`/`RF-29`) | **Siguiente sugerido (línea local)** |
| **6** | **0.5A — Organización y PWA offline** | Colecciones (`RF-22`), sobre→carta (`RF-21`), procedencia (`RF-23`) y PWA instalable (`RF-30`) | **Pendiente** |
| **7** | **CLOUD-01..04 — Biblioteca compartida 1.0** | Conectar UI con auth/clave/sync incremental `E.5.6` (Issues #14–#15), despliegue controlado Pages+Supabase (Issue #13) y migración/PWA (Issue #16) | **Pendiente de integración UI y despliegue** |

## 7. Criterios de salida inmediatos

- **Cierre de PR #64 (`0.4B.1`):** confirmar el aviso inline en el modal para HEIC disfrazado de `.jpg` y autorizar merge a `main`.
- **Siguiente corte (a elegir por el propietario):**
  - *Si priorizamos producto local:* **0.4B.2** (papelera recuperable + hashes SHA-256 persistidos + aviso de duplicados sin pérdida de compatibilidad v4).
  - *Si priorizamos acceso compartido:* **CLOUD-02 / CLOUD-03 en UI** (conectar `app/index.html` con clave compartida y cola local-first sobre el motor `E.5.6` ya certificado, antes de tocar producción Hosted).

## 8. Referencias de gobierno

- **Issues cerrados por cumplimiento en `main`:** [Issue #2](https://github.com/leandrito369/archivito/issues/2) (`0.3A`, PR #7–#9), [Issue #3](https://github.com/leandrito369/archivito/issues/3) (`0.3B.1`, PR #11), [Issue #4](https://github.com/leandrito369/archivito/issues/4) (`0.4A.1`–`0.4A.2`, PR #18 y #63).
- **PR abierto:** [PR #64](https://github.com/leandrito369/archivito/pull/64) (`0.4B` — orientación EXIF móvil y formatos).
- **Issues abiertos (línea web compartida):** [Issue #13](https://github.com/leandrito369/archivito/issues/13) (`CLOUD-01`), [Issue #14](https://github.com/leandrito369/archivito/issues/14) (`CLOUD-02`), [Issue #15](https://github.com/leandrito369/archivito/issues/15) (`CLOUD-03`), [Issue #16](https://github.com/leandrito369/archivito/issues/16) (`CLOUD-04`).
- [Privacidad y preservación](PRIVACIDAD_Y_PRESERVACION.md) · [Manifiesto de retiro de laboratorios](MANIFIESTO_RETIRO_LABORATORIOS.md) · [ADR-0001](decisiones/ADR-0001-local-first.md) · [ADR-0003](decisiones/ADR-0003-cloudflare-supabase.md).

**Restricción permanente:** este repositorio es público. Ninguna fotografía real, respaldo privado, contraseña ni dato íntimo debe incluirse en commits, issues, logs o evidencias de CI.
