# Plan de implementación: Portfolio-museo

## Contexto

Portfolio artístico con forma de museo interactivo: entrada → sala principal con puertas (áreas) → sala con estantes → obra o serie. Lo edita el artista sin código. El diseño completo y aprobado en conversación está en `ideas.md`, con IDs D-/A-/V-/R-/F-/Q-. La carpeta está vacía salvo ese archivo.

Un revisor independiente verificó la documentación actual con Context7 y npm el 2026-12-03, y el usuario respondió las preguntas abiertas. Este plan va desde crear el proyecto hasta el lanzamiento. Cada fase deja algo usable y desplegado.

## Paso 0: guardar las decisiones nuevas (antes de codear)

**Respuestas del dueño**, para agregar a `ideas.md` como decisiones nuevas:

- **R-17 confirmado.** La obra de un área deshabilitada **se muestra** si se llega desde una serie, sin link a su sala. R-16 cede ante R-17 en ese caso.
- **D-14.** Un estante de serie muestra como máximo **N obras, elegidas y ordenadas por el artista**: `Shelf.maxVisible` y el orden de `Shelf.items`. Si la serie tiene más, aparece un link "ver toda la serie (N)".
- **D-15.** El modo edición funciona **solo en pantallas ≥1024 px**. En pantallas más chicas, la barra dice "editá desde una computadora".
- **A-05 confirmado.** Uso no comercial, así que Vercel Hobby sirve.
- **Defaults asumidos:**
  - Medios en `r2.dev` hasta el lanzamiento; un subdominio propio de medios bloquea el lanzamiento (Cloudflare desaconseja `r2.dev` en producción).
  - Se guardan los originales, con aviso por encima de 25 MB.

**Llamadas técnicas del revisor** (cada una tiene su ADR):

| Tema                 | Decisión                                                                                                                                                                                                             |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Versiones            | **Payload 3.94.x fijado exacto** (v4 sigue en beta y los docs "main" de Context7 son de v4: consultar con `version: 3.x`). **Next 16.x**, **Node 26 LTS** (ver ADR-0001).                                            |
| Grilla               | Grilla pública en **CSS Grid** (renderizada en el servidor, funciona sin JavaScript). react-grid-layout v2 **solo en modo edición**, envolviendo los mismos `<Shelf>`. Un test E2E de captura compara ambos modos.   |
| Conflictos (A-44)    | Entero `Area.layoutVersion` / `Hall.layoutVersion` con compare-and-swap (`UPDATE … WHERE layout_version=$1`) en lugar de `updatedAt`.                                                                                |
| Unicidad R-04 / R-06 | Índices únicos simples: los NULL son distintos en Postgres, así que no hacen falta índices parciales. Un `CHECK` de coherencia kind↔FK en una migración manual.                                                      |
| R-01                 | Lo garantizan los flujos de creación (obra/serie + estante en una sola transacción), no una restricción de base de datos (R-11 permite obras publicadas sin estante).                                                |
| Cambio de área       | Cambiar `Work.area` borra su estante propio en la misma transacción, con aviso.                                                                                                                                      |
| Texto del estante    | Campo nuevo `Shelf.text.span` para el ancho del texto pegado.                                                                                                                                                        |
| Medios               | Tamaños generados en el servidor con sharp (Payload) incluso con `clientUploads`. Lo valida S-1. Sin optimización de imágenes de Next (límite de Hobby): `<ArtImage>` arma el `srcset` desde los tamaños de Payload. |
| Edición              | `draftMode()` se activa tras `payload.auth`. Sin borrado por defecto en Works y Areas: solo existen las acciones de zona de peligro.                                                                                 |
| Celular (D-02)       | Paneo con `overflow-x` nativo + `useScroll({container, axis:'x'})`.                                                                                                                                                  |
| Caché                | `updateTag` en las acciones del servidor, `revalidateTag(tag,'max')` en los hooks (Next 16). Las etiquetas se envían después del commit.                                                                             |

Además: mover `ideas.md` a `docs/design.md` en P0.T2, y copiar este plan a `docs/plan.md`.

## Convenciones (para agentes y para depurar)

- **Spec antes de codear:** `docs/specs/<feature>.md` con criterios `AC-<feature>-NN` que citan R-/F-/D-/A- y nombran su test. **Al cerrar cada módulo:** `docs/implementation/<module>.md` (archivos, flujo de datos, dónde se aplica cada invariante, recetas de depuración, trampas).
- Los tests llevan el ID en el nombre: `it('R-03: …')`. Los errores son `DomainError('R-03_VIOLATION', details)`. Los logs, `[action] key=value`.
- TDD en `src/domain`, hooks y acciones del servidor. La UI se valida con E2E y revisión humana.
- Toda llamada anidada a Payload pasa `req`, para no salirse de la transacción.
- `pnpm trace` lista cada ID con su spec y su test, y falla si una R-xx no tiene test.
- Fin de cada fase: CI verde, deploy a producción, docs actualizados.

## Fase 0: arranque, servicios externos y spikes

**Entregable:** URL de producción con `/admin` funcionando; CI verde; spikes resueltos con ADR.

- **P0.T1 Herramientas.** Node 26 LTS (fnm o volta), `corepack enable`, Docker Desktop con WSL2. `.nvmrc`, `.gitattributes` (`eol=lf`), `.editorconfig`.
- **P0.T2 Proyecto.** `pnpx create-payload-app@3.94.2 -t blank` con Postgres, generado en una subcarpeta temporal y movido a la raíz.
  - Mover `ideas.md` → `docs/design.md`.
  - `git init`, repo privado en GitHub, `main` protegida.
  - Payload y `@payloadcms/*` con versiones exactas; `engines` y `packageManager` en `package.json`.
- **P0.T3 Infra local.** `docker-compose.yml` (`pg-dev` en :5432; `pg-test` en :5433 con tmpfs), `.env.example`, `src/lib/env.ts` (variables validadas con zod). Scripts `db:up`, `db:test:up`.
- **P0.T4 Calidad.**
  - ESLint y Prettier.
  - Vitest con proyectos `unit`, `int` (secuencial, con helper de TRUNCATE) y `comp` (jsdom).
  - Playwright con proyectos de escritorio y Pixel 7.
  - Scripts: `lint`, `typecheck`, `test:*`, `generate:types`, `generate:importmap`, `migrate:create`, `migrate`.
- **P0.T5 Docs base.**
  - `CLAUDE.md` con comandos, mapa, IDs y trampas: correr `generate:importmap`; no hacer schema-push a Neon; docs de Payload 3.x.
  - `AGENTS.md` apuntando a `CLAUDE.md`.
  - Plantillas de spec, de implementación y de ADR.
  - ADR-0001 (versiones).
  - `scripts/trace.ts`.
- **P0.T6 Servicios externos.**
  - **Neon:** ramas `main` y `preview`; URL con pooling para la app y sin pooling para migraciones.
  - **R2:** buckets `museo-media` y `museo-media-dev`; tokens; CORS `GET, PUT, HEAD` con headers `content-type, if-none-match`; regla para abortar subidas multipart viejas; acceso público.
  - **Vercel:** Node 26; build vía script `vercel-build` (`migrate:prod` + `build`); región junto a Neon; variables de entorno (`DATABASE_URL*`, `PAYLOAD_SECRET`, `S3_*` con `region=auto` y `forcePathStyle`, `NEXT_PUBLIC_SERVER_URL`, `NEXT_PUBLIC_MEDIA_URL`).
- **P0.T7 CI** (GitHub Actions):
  - `check`: lint, tipos, unit, comp, trace.
  - `int`: con Postgres como servicio.
  - `e2e`: build de producción + seed + Playwright.
  - `migrations`: base vacía → migrate → `migrate:create` no debe generar nada.

**Spikes** (cada uno cierra con un ADR):

- **S-1 Subidas (A-21/22/23).**
  - Qué se prueba: colección `media` con tamaños WebP y `clientUploads: true` sobre R2, en un preview de Vercel:
    - un JPEG de 15 MB subido desde el admin;
    - el mismo archivo por la vía propia (`/api/storage-s3-generate-signed-url` → `PUT` → create);
    - un WebP animado de 2 MB.
  - Éxito: los 4 tamaños existen, ancho y alto completos, la animación conserva sus cuadros, la función tarda menos de 30 s.
  - Si falla:
    - sin tamaños por la vía propia → un `afterChange` regenera los tamaños con sharp;
    - R2 rechaza el `PUT` → configurar el checksum del SDK a `WHEN_REQUIRED`;
    - la animación se rompe → separar las colecciones `media` y `assets`.
- **S-2 Join (Work.series ← Series.works hasMany).** Se resuelve con un test de integración en la Fase 1, usando `defaultLimit: 0`. Si falla: campo virtual en `afterRead`.
- **S-3 View Transitions.** `<ViewTransition>` + `<Link transitionTypes>`. Si falla: animación de salida con Motion, o quitar D-06 (es una mejora, no un requisito).

## Fase 1: dominio, modelo de contenido y admin

**Entregable:** el artista carga todo en `/admin`, en español, en producción, con cada R-xx aplicada en el servidor y los dibujos provisorios cargados.

- **P1.T1 Specs.** `docs/specs/content-model.md` y `domain-rules.md` (un criterio de aceptación por R-01…R-18, más D-14).
- **P1.T2 Dominio puro en `src/domain/`, TDD, paralelizable por archivo:**
  - `errors`
  - `shelves` (R-02…R-06)
  - `series` (R-07/08/10, A-11 `reconcileItems`, D-14 `maxVisible`)
  - `visibility` (R-12/16/17)
  - `lifecycle` (R-11…R-15)
  - `usage` (medios huérfanos, R-18)
  - `gallery` (D-13), `navigation` (D-12), `slug` (A-12)
  - `grid` (A-31, D-03, hueco libre A-30)
  - `layout-diff`, `history` (A-42)
  - Objetivo: 100 % de cobertura.
- **P1.T3 Colecciones y globals.** Según §5 de `ideas.md`, más:
  - `layoutVersion` en Area y Hall;
  - `Shelf.text.span` y `Shelf.maxVisible`;
  - join `Work.series` con `defaultLimit: 0`;
  - índices `unique(work)` y `unique(area, series)`;
  - `filterOptions` por categoría de objeto visual;
  - admin en español.
- **P1.T4 Acceso** (`src/access`). Lectura pública de lo publicado en áreas activas, más la excepción de R-17; todo lo demás requiere admin. Bloqueo de login por intentos fallidos. Tests de integración primero.
- **P1.T4b Cuentas (A-51).**
  - `users`: `maxLoginAttempts: 5`, `lockTime` 15 min; crear usuarios solo si sos admin (registro público cerrado).
  - Adaptador de email (SMTP con nodemailer, o Resend si hay dominio verificado) → "Olvidé mi contraseña" funcionando. Variables nuevas en `docs/setup/environment.md`.
  - Verificar el cambio de email y contraseña en `/admin/account`; un admin puede desbloquear o restablecer al otro.
  - Script `scripts/admin-reset-password.ts` (`pnpm admin:reset-password <email>`), con Local API y contraseña pedida por consola, nunca como argumento.
  - Tests de integración: bloqueo, desbloqueo, reset por token, el script.
- **P1.T5 Hooks** con tests de integración primero:
  - estantes: R-02/03/05 y limpieza A-11;
  - obras: al menos una imagen para publicar; cambio de área; archivar (R-12); cascada al borrar (R-13); medios huérfanos;
  - áreas: borrado (R-15);
  - objetos visuales: R-18.
- **P1.T6 Caché.** `src/lib/cache-tags.ts` (función pura, A-15) y `src/server/revalidate.ts`, que respeta `context.disableRevalidate` y envía las etiquetas después del commit.
- **P1.T7 Migraciones.** `migrate:create init` + migración manual con el `CHECK` de kind. Aplicar a Neon.
- **P1.T8 Scripts.**
  - `seed:placeholders` (V-09, assets CC0 o SVG).
  - `seed:import <dir> [--dry-run]` (A-24: `area/obra/*.jpg` + `obra.yml` validado con zod; idempotente por slug; rutas compatibles con Windows).
  - Test de integración con fixtures.
- **P1.T9 Docs.** `docs/implementation/{domain,content-model,hooks}.md` + ADRs.

## Fase 2: museo público (solo lectura)

**Entregable:** entrada → museo → área → obra → serie → depósito, en escritorio y celular, con arte provisorio.

- **P2.T1 Specs.** Una por página.
- **P2.T2 Consultas** (`src/server/queries`). Con caché por etiquetas, más una vía sin caché para el modo edición. Tests de integración de 404 (R-16) y de R-17.
- **P2.T3 Componentes** (`src/components/museum`), en paralelo:
  - `AnimatedObject` (V-04 fallback a idle, V-06, D-04, D-05 poster)
  - `ArtImage`
  - `ShelfFrame` (V-07, tres partes + línea de apoyo)
  - `RoomBackground` (V-08)
  - `Scene` (A-30, D-01, D-02 parallax y paneo)
  - `ShelfGrid` (24 columnas en CSS Grid; D-03 una columna por debajo de 768 px)
  - `SeriesShelf` (D-14 con link "ver toda la serie")
  - `blockRegistry` (A-45)
  - `DoorLink`
  - Tests de componente para la lógica de estados y el orden.
- **P2.T4 Rutas** en `src/app/(frontend)`: `/`, `museo`, `area/[slug]`, `obra/[slug]` (`?serie=`, D-12), `serie/[slug]`, `deposito`. Con `generateStaticParams`, `notFound` y metadata OG.
- **P2.T5 Accesibilidad.** `MotionConfig reducedMotion="user"`, CSS `prefers-reduced-motion`, `:focus-visible`, links reales.
- **P2.T6 E2E.** Navegación del visitante, celular (paneo y una columna), visibilidad, presupuesto de peso (sala < 1,5 MB en la primera carga). Lighthouse de accesibilidad ≥ 95.

## Fase 3: autenticación y editor de estantes

**Entregable:** el artista mueve, redimensiona y quita estantes, ajusta obras y textos, usa deshacer/rehacer, guarda de forma atómica y recibe aviso de conflicto.

- **P3.T1 Specs.** `edit-mode`, `layout-save` (aprobadas 2026-12-08), `shelf-carousel` (D-17); se tocan `domain-rules` (AC-dom-13/16/18), `page-work` (resumen, D-16) y `design.md` §13 (D-16, D-17).
- **P3.T2 Auth.**
  - `src/server/auth.ts` `requireEditor()` (`payload.auth({headers})`); toda acción lo llama primero.
  - Rutas `editar/entrar` y `editar/salir` (draftMode).
  - Link "Editar en el museo" en el admin.
  - Tests: toda acción sin sesión responde `UNAUTHORIZED`.
  - _Precisado por las specs (2026-12-08):_ `editorFromHeaders`/`getEditor`/`requireEditor`; `safeReturnPath`; "Salir" por `POST` (formulario, no `<Link>`); botones del admin con `beforeDocumentControls` (Areas) y `afterNavLinks` + `pnpm generate:importmap`. Rama de edición en `/area/[slug]` (`draftMode()` dentro del `<Suspense>`) y `loadAreaEditState` + `projectShelf` compartida con `loadArea`.
  - _Estado (2026-12-08):_ **hecho** `auth.ts` (`editorFromHeaders`/`getEditor`/`requireEditor`, `ActionError` `UNAUTHORIZED`), `safeReturnPath`, `/editar/entrar` y `/editar/salir`, botones del admin (AC-edit-01…04, AC-save-02; `docs/implementation/auth.md`). **Pasa a P3.T3/T4:** la rama de edición en `/area/[slug]`, `loadAreaEditState` + `projectShelf` (AC-edit-09) y la `EditBar` con "Salir" / "Tu sesión venció" (AC-edit-06). "Toda acción sin sesión responde `UNAUTHORIZED`" se prueba con cada acción (la primera, `saveAreaLayout`, en P3.T5: AC-save-01).
- **P3.T3 Capa de edición** (`src/components/editor`): `EditModeProvider` (reducer de historial), `EditBar`, guarda de cambios sin guardar, badges "no publicado", bloqueo por debajo de 1024 px (D-15).
  - _Estado (2026-12-08):_ **hecho** rama de edición en `/area/[slug]` (`draftMode()` → `getEditor()` → `loadAreaEditState`), `projectShelf` compartido (AC-edit-09), `EditModeProvider` (historial de 100, validación con el dominio, `dirty` por `layoutDiff`, borrador local), `EditBar`, `UnsavedGuard`, badges y "Ver como visitante", D-15, teclado; el editor carga diferido (`EditorEntry`) y el visitante no lo baja (AC-edit-05…07, 09…16, 22, 23, 42; `docs/implementation/editor.md`). **Pasa a P3.T4:** `editorRegistry` (AC-edit-44), arrastre/redimensión con el mouse, panel del estante. **A P3.T5:** `onSave` real y diálogo de conflicto.
- **P3.T4 `GridEditor`.** Antes, la grilla pública pasa a filas fijas con la cartela recortada (D-16, `ShelfGrid.module.css`); el editor avisa cuando el texto no entra. Después, react-grid-layout 2.4.x (`useContainerWidth`, `noCompactor`, `preventCollision`), mismos `<Shelf>`, manijas del texto, `ItemAdjuster` (offset con arrastre de Motion, escala de 0.2 a 3), selector de `maxVisible` y de qué obras se muestran (D-14).
  - _Estado (2026-12-08):_ **hecho** D-18 (`work-size.ts`, obra de alto propio en filas, AC-dom-66/67), filas fijas y cartela recortada (D-16), `GridEditor` con react-grid-layout 2.4 (arrastre/redimensión validados por el dominio, cartelas ancladas acompañan, libres con caja propia), `ItemAdjuster`, `ShelfPanel` (tipo, cartela, obras, `SeriesControls`, quitar), `editorRegistry`, avisos medidos y `reconcileItems` en orden del estante (AC-edit-20…23, 30…32, 34…36, 44; `docs/implementation/editor.md`). **Pasa a P3.T7:** el carrusel por desborde.
- **P3.T5 `saveAreaLayout(areaId, expectedVersion, shelves[])`.** Pasos: validar con el dominio → transacción → compare-and-swap → aplicar el diff con `req` → commit → `updateTag`.
  - Tests primero: rollback ante una violación a mitad de lote; `CONFLICT` con versión vieja; R-11.
  - _Estado (2026-12-09):_ **hecho** acción `saveAreaLayout` (`src/server/actions/layout.ts`) + core (`src/server/layout/`: zod estricto, CAS en la conexión de la transacción, validación completa, diff con `req`, `alreadySaved`, `CONFLICT`), `bumpLayoutVersion` en `shelves` (y `Areas.layoutVersion` protegido del formulario), `site.limits` + `src/lib/limits.ts` + migración `site_limits` (aditiva), `updateTag('area:{id}')` tras el commit; cliente: Guardar/Ctrl+S, `ConflictDialog` ("Recargar la sala" · "Cancelar"), mensaje con lo que quedó sin ubicar (AC-save-01, 03…19; `docs/implementation/layout-save.md`). Adelanta de P3.T6 los e2e de guardar → visitante (AC-edit-40), F-06 (AC-edit-33) y conflicto entre pestañas (AC-edit-41): `tests/e2e/edit-flow.e2e.spec.ts`, `edit-conflict.e2e.spec.ts`. Desvío: la entrada acepta corrimientos de ±`OFFSET_LIMIT` (decisión 12 de `edit-mode.md`), no ±100.
  - _Precisado por `layout-save.md` (2026-12-08):_ el orden real es forma (zod) → transacción → **CAS primero** (SQL `UPDATE … WHERE layout_version = $expected` en la conexión de la transacción, que bloquea la fila) → validar el layout completo con el dominio → aplicar el diff → commit → `updateTag`. Se agregan: código `CONFLICT` en `DomainErrorCode`; hook `bumpLayoutVersion` en `shelves` (toda escritura de layout fuera de la acción sube la versión); reintento idempotente (`alreadySaved`). `reconcileItems` conserva el orden del estante y agrega al final las obras nuevas (decidido 2026-12-08; cambian AC-dom-13/16/18, ver `domain-rules.md`). Límites configurables en el global `site` (grupo `limits`) con defaults y rangos en `src/lib/limits.ts` + migración.
- **P3.T6 E2E.** Editar → guardar → visible como visitante; F-06; conflicto entre dos pestañas; paridad de capturas entre edición y público. Incluye `draft.e2e` (AC-pub-19, pendiente de la Fase 2) y el chequeo de que el visitante no descarga el código del editor.
  - _Estado (2026-12-09):_ **hecho** (el avance del carrusel se cerró con P3.T7): `tests/e2e/edit-parity.e2e.spec.ts` (AC-edit-24, AC-edit-34: cajas de estantes, cartelas y obras ±1 px a 1280 y 1440 px), `tests/e2e/draft.e2e.spec.ts` (AC-edit-08, AC-pub-19) y lo adelantado en P3.T5 (AC-edit-40, AC-edit-33, AC-edit-41; AC-edit-07 en `budget.e2e`). La paridad encontró un bug real: la cartela con `box-sizing: content-box` crecía por su relleno (9,75 px de más en edición a 1280 px, y 16 px de ancho de más en público); arreglo en `ShelfGrid.module.css` (`docs/implementation/editor.md`, "P3.T6").
- **P3.T7 Carrusel de estante de serie (D-17 reescrita por D-18, `shelf-carousel.md`).** Carrusel **por desborde** y solo con CSS: en escritorio la fila de un estante de serie es `overflow-x: auto` (sin `scroll-snap` desde el 2026-12-09), con márgenes automáticos (reparto parejo sin cortar el principio) y `--row-headroom` para que las obras altas sigan sobresaliendo; `ShelfCarouselControls` (cliente) dibuja las flechas solo si `scrollWidth > clientWidth` y avanza una página visible. Ya **no** depende de los límites de P3.T5 (`shelfMaxWorks` se eliminó). Va **antes de P3.T6**: la paridad de capturas tiene que incluirlo.
  - _Estado (2026-12-09):_ **hecho** `ShelfFrame` (fila `overflow-x: auto` + `scroll-snap` solo en escritorio, `--row-headroom` / `--row-footroom`), `ShelfCarouselControls` + `ShelfCarouselLayer` (flechas, `aria-roledescription`, movimiento reducido), flechas del editor fuera del contenido `inert`, `availableRows` y `sinkRows` en `work-size.ts` (AC-car-01…09; `docs/implementation/components.md`, `editor.md`). Completa el avance del carrusel de P3.T6 (`edit-parity.e2e`) y suma `tests/e2e/carousel.e2e.spec.ts`.
  - _Largo automático (2026-12-09, bug del dueño):_ mover una obra de un carrusel traía todas a la página visible (el área era la caja visible y `FIT_ITEMS` corría las de fuera de la vista). Ahora el área a lo ancho es la **pista** del carrusel (sin final; arrastrar contra el borde desplaza la fila y alarga la pista), sin `scroll-snap`; flechas a la altura de la tabla y barra fina del tema (AC-car-10…13; `tests/e2e/edit-carousel.e2e.spec.ts`; `docs/implementation/editor.md`, `components.md`).
- **P3.T8 Resumen en la ficha (D-16, `page-work.md`).** Casilla `Work.showAbstract` + migración; `loadWork` y `WorkPage` muestran `shortDescription` como resumen; ayuda nueva de `shortDescription` en el admin. Es chico (un campo y unas líneas), por eso entra en la Fase 3.
  - _Estado (2026-12-09):_ **hecho** `Work.showAbstract` (+ migración aditiva `work_show_abstract`), `loadWork` lo devuelve, `WorkPage` muestra el resumen arriba de la descripción; AC-work-15 (`WorkPage.test`, `queries-work.int`).

## Fase 4: flujos de contenido en el lugar (F-01…F-09)

**Entregable:** crear, ubicar, archivar y restaurar sin código, desde la sala en modo edición (solo salas de áreas, ≥ 1024 px).

_Estado (2026-12-09):_ ✅ **Fase 4 terminada** (P4.T1…P4.T6). CI corre `pnpm trace --strict`.

- **P4.T1 Specs.** `docs/specs/content-flows.md` (una sola spec para F-01…F-08, criterios `AC-flow-NN`; por qué una y no una por flujo: comparten el patrón de acción, la regla de cambios sin guardar, la subida y las entradas). F-09 queda en P6.T2.
  - _Estado (2026-12-09):_ ✅ **aprobada.** El dueño aceptó las 15 recomendaciones (sección "Decisiones del dueño" de la spec; precisión en `docs/design.md` §13): las cuatro entradas para ubicar en esta fase (lo mínimo de P6.T4 pasa a P4.T5), estante nuevo 6 × 4 / 12 × 4, obra publicada por defecto, archivar con elección del depósito obligatoria, restaurar eligiendo el lugar (+ "Deshacer archivado"), "Guardar y seguir" con cambios sin guardar, tope de 60 MB por foto.
  - _Restauración del plan:_ las secciones Fase 4…"Verificación final" se habían borrado sin querer de este archivo en el commit `fa0d16d` (P3.T1); se recuperan de su versión anterior. Solo cambian la Fase 4 y P6.T4.
- **P4.T2 Subida y piezas puras.** ✅ (2026-12-09; `docs/implementation/content-flows.md`)
  - `src/lib/upload.ts` (cliente): protocolo de `clientUploads` de storage-s3 3.94 (URL firmada → `PUT` a R2 con progreso → `POST /api/media` con la referencia), modo `server` sin R2; tipos de `Media`, aviso 25 MB / 3 MB animado, tope de 60 MB (decisión 15) también en `upload.limits.fileSize`; varias en paralelo (AC-flow-21…23; la parte de la cola y `deleteMedia` es unit; las barras por archivo y cancelar el formulario quedan para el comp de P4.T4).
  - _Hecho:_ `src/lib/upload.ts` + `src/lib/upload-limits.ts` (también usados por `Media` y `payload.config.ts`); `findFreeSpot(…, fromY, text?)` + `occupiedCells` y `defaultShelfSize` con 100 % de cobertura del dominio.
  - Dominio (TDD): `findFreeSpot(…, fromY)` (A-30, AC-flow-19) y `defaultShelfSize` (D-18, AC-flow-20).
- **P4.T3 Acciones** (`src/server/actions/content.ts`, núcleos en `src/server/content/`), tests primero (AC-flow-01…18): ✅ (2026-12-09; `docs/implementation/content-flows.md`). Sin migración (la decisión 11 no agrega campos). Con esto `pnpm trace --strict` ya pasa; el job de CI cambia al cerrar la fase.
  - Transacción de sala compartida (`runContentTx` en `room-tx.ts`) con el CAS extraído de `saveAreaLayout` (`casAreaVersion` en `session-db.ts`).

| Acción                                                                                   | Flujo / regla         |
| ---------------------------------------------------------------------------------------- | --------------------- |
| `createWorkAt`                                                                           | F-01, R-01, A-13      |
| `createSeriesAt`                                                                         | F-02, R-07…R-09       |
| `placeSeries`                                                                            | F-05, R-05, R-06      |
| `placeWork`                                                                              | F-03/F-08, R-03, R-04 |
| `updateSeriesWorks`                                                                      | F-04, R-10, A-11      |
| `archiveWork`                                                                            | F-07, R-12            |
| `restoreWork`                                                                            | F-08, R-12            |
| `searchWorks`, `listUnplaced`, `loadPlacementTarget`, `loadContentFormOptions` (lectura) | F-02…F-05, R-11       |

- **P4.T4 UI del editor.** "+ acá" (`AddHere`, gancho `onEmptyCell`) + `Agregar…` en la barra, `WorkQuickForm` ("Crear y abrir ficha completa" lleva al admin), `SeriesQuickForm`, `SeriesWorksEditor` (Reorder de Motion + ↑/↓), `ArchiveDialog`, bandeja "Sin ubicar", modo ubicar (`PlacingBanner`), acciones `CONTENT_APPLIED` y de modo ubicar en el reducer. Con cambios sin guardar, los flujos piden "Guardar y seguir" (decisión 12) (AC-flow-23…32).
  - _Estado (2026-12-09):_ ✅ **hecha** (AC-flow-23…32 en comp/unit; `docs/implementation/content-flows.md`, sección "UI del editor", y `editor.md`). `ContentFlowsProvider` (guarda "Guardar y seguir", `CONTENT_APPLIED`, CONFLICT → `loadRoomEditState` sin perder lo escrito), `AddHere` (fantasma + menú), `QuickForms`, `SeriesWorksEditor`, `ArchiveDialog` (+ "Deshacer archivado"), `UnplacedTray`, `PlacingBanner`; entradas `?ubicar=obra:{id}[&restaurar=1]` y `?archivar=obra:{id}` (para el `Archivar…` de la barra de la obra). Acción de lectura nueva `loadRoomEditState`. El botón `Archivar…` de la barra de la obra y los E2E, en P4.T6.
- **P4.T5 Entradas desde fuera de la sala.** Ruta `GET /editar/ubicar?obra=…[&restaurar=1]`; botones del admin en la ficha de la obra ("Ubicar en su sala" / "Restaurar y ubicar" + "Ver en el museo", `beforeDocumentControls` + `pnpm generate:importmap`; se adelanta de P6.T4); barra de la página de la obra y "Restaurar" del depósito en modo edición (AC-flow-33…36). Depende de la decisión 1.
  - _Estado (2026-12-09):_ ✅ **hecha** (AC-flow-33…36, `docs/implementation/content-flows.md`, sección "Entradas desde fuera de la sala"). `src/lib/place-path.ts`, ruta `/editar/ubicar` (aterriza en `/area/{slug}?ubicar=obra:{id}[&restaurar=1]`), `PlaceInMuseum` en `Works`, ranuras de servidor sin JS de cliente en `/obra/[slug]` y `/deposito`. El `Archivar…` de la barra de la obra y los E2E se hicieron en P4.T6.
- **P4.T6 E2E.** Crear obra, series (crear, ubicar en otra sala, cambiar obras), quitar → volver a ubicar, archivar y restaurar (respeta `showInStorage`), conflicto con una acción de contenido, accesibilidad (AC-flow-37…43). Al cerrar la fase, `pnpm trace --strict` deja de fallar por R-01 y F-02…F-08 (`docs/implementation/testing.md`).
  - _Estado (2026-12-09):_ ✅ **hecha** (`docs/implementation/content-flows.md`, sección "E2E y cierre"). Specs nuevos `flow-create-work`, `flow-series`, `flow-place`, `flow-archive-restore`, `flow-conflict` y `flow-a11y`, todos en el proyecto en serie `serial-flow` (crean salas activas e invalidan el hall, que cuentan `hall`/`visibility`; archivar toca `/deposito`). Cerró lo que faltaba de P4.T4/T5: `Archivar…` en la barra de la obra, "Ver en el museo" solo para obras publicadas (admin y panel del editor), series en borrador en el selector de F-05, test de integración de `loadRoomEditState`. Dos bugs: la sala pública quedaba vieja una visita después de una acción de contenido (los hooks mandaban `revalidateTag(…, 'max')` después del `updateTag`; ahora la acción invalida también las etiquetas de las cascadas) y `aria-required` inválido en el `ArchiveDialog`. CI `check` pasa a `pnpm trace --strict`.
  - _Revisión de subidas (2026-12-10):_ ✅ arreglados I1 (cancelar/quitar frena también las fotos en cola; abortar en "Procesando…" borra el `media`), I2/I4 (URLs de R2 codificadas; nombre único antes de la URL firmada), I3 (`Media.forceSelect` + un solo `MEDIA_SELECT`), M3 servidor (tope de 60 MB en `beforeOperation`, AC-flow-45) y M4 (`S3_*` obligatorias en Vercel). Lo diferido está en `docs/todo.md` ("Deuda técnica de las subidas") y nombrado abajo en su fase.
- **Docs al cerrar cada tarea:** `docs/implementation/content-flows.md` (nuevo) + `editor.md` y `layout-save.md` (CAS compartido).

## Fase 5: museo 3D recorrible, editor de plano y bichito

Rearmada el 2026-12-11 por [ADR-0006](adr/0006-sala-principal-3d-webgl.md): la sala principal pasa a ser un museo 3D (WebGL), armado como un grafo de piezas. La entrada y las salas de estantes no cambian.

**Entregable:**

- `/museo` recorrible en 3D, con guía y con la alternativa en plano 2D.
- La artista arma pasillos, curvas, cruces, escaleras y pisos en un editor de plano (F-10, F-13).
- Escondites (F-14) y el bichito vivo.
- La escena de la entrada se edita sobre el sitio (agregado el 2026-12-12, P5.T10).

- **P5.T1 Specs.** `museum-graph`, `museum-view`, `plan-editor`, `mascot`, `entrance-editor`. Deciden, entre otras cosas:
  - el modelo de datos del grafo en `Hall`;
  - las reglas de validación;
  - el presupuesto de peso y de cuadros por segundo;
  - cómo se asoma el bichito en 3D.
- **P5.T2 Dominio del grafo** (`src/domain/museum/`), TDD con 100 % de cobertura:
  - nodos, tramos y pisos;
  - validación: superposición, curvas demasiado cerradas, puertas sin lugar;
  - geometría generada (sin three.js);
  - carteles por salida;
  - ruta más corta;
  - avance sobre rieles.
- **P5.T3 Datos.** El campo del grafo en `Hall` con `layoutVersion`, la migración, y el seed con un museo provisorio que tenga todas las áreas.
- **P5.T4 Visor 3D.** Componente de cliente diferido con three.js directo (sin fiber, ADR-0006), con niveles de calidad y dibujo solo cuando algo cambia (versiones exactas, consultar documentación actual):
  - texturas desde los objetos visuales;
  - navegación (botones, teclado, arrastre);
  - carteles, plano, "Llevame a…";
  - puerta → sala del área.
- **P5.T5 Alternativa 2D.** Plano renderizado en el servidor con las puertas como links. Se muestra sin WebGL, con movimiento reducido y mientras carga.
- **P5.T6 Editor de plano** (≥1024 px):
  - vista desde arriba por piso: arrastrar nodos, unir tramos, manijas de curva, escaleras;
  - puertas y objetos en las paredes;
  - vista 3D al lado;
  - deshacer y rehacer;
  - acción `saveMuseumGraph` (`requireEditor`, valida con el dominio, compare-and-swap).
- **P5.T7 Editor de escondites** (F-14, D-08): en el grafo del museo (capa "Bichito"), en las salas de áreas (herramienta "Escondites") y en la entrada (P5.T10).
- **P5.T8 Bichito.**
  - _Deuda (`docs/todo.md`, UP-M6):_ se resuelve con la colección nueva `audio` y se borra `VisualObjects.audio` (`mascot.md`).
  - `src/domain/mascot.ts`: planificador con RNG y reloj inyectados (D-08, D-10), TDD.
  - Se asoma solo en escondites visibles; clic → `flee` (D-09).
  - Audio solo después de la primera interacción, con silencio persistente (D-11).
  - Tests con temporizadores simulados.
- **P5.T9 E2E.**
  - Recorrido con la alternativa 2D.
  - Modo de prueba del 3D con capturas.
  - Editor de plano: guardar, conflicto, validación.
  - Bichito.
  - Editor de la entrada.
- **P5.T10 Editor de la escena de entrada** (F-13 para la entrada; estaba en la P5.T2 original y se recupera por decisión del dueño, 2026-12-12):
  - sobre `/` en modo edición (≥1024 px): mover y redimensionar objetos en %, capas y orden, link de cada objeto, agregar y quitar objetos, escondites del bichito;
  - acción `saveEntranceScene` (`requireEditor`, compare-and-swap con un `layoutVersion` nuevo en `entrance`);
  - mismos patrones del editor de salas: historial, borrador local, guarda de cambios sin guardar.

## Fase 6: admin a medida y mantenimiento

Depende de la Fase 1. T2 depende de P3.T2. Puede correr en paralelo a las fases 2 a 5.

- **P6.T1 Vistas del admin.** `/admin/sin-ubicar` (R-11), medios sin usar, objetos visuales sin usar, con banners de conteo. Correr `generate:importmap`.
  - _Deuda de subidas (`docs/todo.md`, UP-M6):_ `uploadMode` obligatorio en `AreaEditorShell`; errores de Payload en inglés dentro de los mensajes de subida.
- **P6.T2 Zona de peligro** con confirmación tipeada: `hardDeleteWork` (R-13) y `hardDeleteArea` (R-15, mover o borrar obras). Integración + E2E.
- **P6.T3** Panel de usos del objeto visual (R-18).
- **P6.T4** Botones "Ver en el museo" y "Agregar a su sala" (F-03): _aprobada la decisión 1 de `content-flows.md` (2026-12-09), lo mínimo pasa a P4.T5 (ficha de la obra); acá queda "Ver en el museo" en la ficha de las series y el link desde la vista "sin ubicar" (P6.T1)._
- **P6.T5 Scripts.**
  - `convert:frames <dir>` (sharp animado; alternativa `img2webp`).
  - `cleanup:orphans [--apply]` (simulación por defecto; incluye claves de R2 sin documento). _Ver `docs/todo.md` UP-M2:_ margen > 6 h (vida del recibo firmado) y la carpeta `_objectKey` entera (original + tamaños + `poster`).
  - _Deuda (`docs/todo.md`, UP-M7):_ test de contrato del protocolo de `clientUploads` (MinIO en Docker o `pnpm smoke:r2` contra `museo-media-dev`); antes de cualquier actualización de Payload.
  - `backup:db`: `pg_dump` semanal a R2 con un GitHub Action.

## Fase 7: pulido y lanzamiento

- **P7.T1** Bisagra de puerta (V-03), inclinación de cuadros, hover (V-06), View Transitions, auditoría de movimiento reducido.
  - _Deuda (`docs/todo.md`, UP-M5):_ `beforeunload` con subidas en curso y timeouts del XHR/fetch de la subida.
- **P7.T2** Carga diferida, precarga de estados hover, presupuesto de peso en el celular, sitemap y robots.
  - _Deuda (`docs/todo.md`, UP-I5):_ prueba de carga de subidas en preview (JPEG/PNG de 60 MB + WebP animado grande, dos a la vez) → tope duro para animaciones o de megapíxeles; `generatePoster` con `sharp(path)` y cabecera APNG sin leer todo el archivo.
- **P7.T3** `docs/artist-guide.md` (§9.5 de `ideas.md` + capturas) y una sesión de recorrido con el artista.
- **P7.T4** Subdominio de medios, CORS de producción, revisión final de ADRs, tag `v1.0.0`.
  - _Deuda (`docs/todo.md`):_ UP-M1 `nosniff` + `CSP: sandbox` en el dominio de medios (o MIME exigidos en la URL firmada); UP-M3 comprobar con `curl` que R2 exige el `Content-Length` firmado; UP-M6 revisar `read: anyone` de `media` (fotos de obras en borrador por `/api/media`).

## Dependencias y paralelismo

```
P0 ─► P1 ─┬─► P2 ─► P3 ─► P4 ─► P5 ─► P7
          └─► P6 (T2 espera P3.T2) ─────► P7
```

**Se puede paralelizar con subagentes:**

- archivos de P1.T2;
- P1.T3 en paralelo con P1.T8;
- componentes de P2.T3;
- acciones y UI de P4, una vez fijadas las firmas en la spec;
- P5.T2 en paralelo con P5.T4;
- toda la Fase 6.

**Cuellos de botella seriales:** `payload.config.ts`, migraciones, `generate:types`. Un solo dueño por fase.

## Riesgos principales

| Riesgo                                      | Mitigación                                                        |
| ------------------------------------------- | ----------------------------------------------------------------- |
| Sin tamaños tras la subida directa en v3    | S-1 + fallback con `afterChange` y sharp                          |
| Docs de v4 usados por error                 | Versiones fijadas + regla en `CLAUDE.md` + ADR-0001               |
| Node 22.21                                  | P0.T1                                                             |
| Checksum o CORS de R2                       | S-1 sobre R2 real; `WHEN_REQUIRED`                                |
| Memoria y tiempo de sharp en Vercel         | Medido en S-1; aviso por encima de 25 MB                          |
| Editor distinto del sitio público           | Mismos `<Shelf>` + E2E de paridad                                 |
| Caché vieja o revalidación antes del commit | Etiquetas después del commit; `updateTag`; modo edición sin caché |
| Desvío de migraciones                       | Job `migrations` en CI; nunca push a Neon                         |
| Hooks fuera de la transacción               | Pasar `req` siempre; tests de rollback                            |
| Windows (Docker, CRLF, rutas)               | WSL2, `.gitattributes`, `path.join`, CI en Ubuntu                 |

## Verificación final (de punta a punta)

- [ ] `pnpm lint && pnpm typecheck && pnpm test:unit && pnpm test:comp && pnpm test:int && pnpm test:e2e` en verde, y `pnpm trace` sin R-xx sin test ni F-xx sin spec.
- [ ] Clon limpio en Windows: `pnpm i && pnpm db:up && pnpm dev && pnpm seed:placeholders` muestra un museo funcional.
- [ ] Producción: el recorrido completo, incluidas las flechas con `?serie=`, en escritorio y en un celular real.
- [ ] Sin sesión: no hay UI de edición; las acciones responden `UNAUTHORIZED`; borradores y áreas deshabilitadas dan 404, salvo la excepción de R-17.
- [ ] Con sesión: guardado atómico, aviso de conflicto, deshacer/rehacer, confirmación al salir con cambios. Por debajo de 1024 px se bloquea la edición.
- [ ] F-01…F-14 hechos en producción sin código. F-11 se refleja en todo el sitio sin deploy.
- [ ] Una foto de 20 MB genera 4 tamaños WebP; un WebP animado de 2 MB conserva sus cuadros.
- [ ] El borrado definitivo pide escribir el título; los medios compartidos sobreviven; R-18 bloquea con la lista de usos.
- [ ] Con movimiento reducido no hay parallax y se ven los posters. El audio del bichito espera la primera interacción y el silencio persiste.
- [ ] La sala pesa < 1,5 MB en la primera carga; accesibilidad ≥ 95. Backup semanal activo. Guía del artista revisada con él.
