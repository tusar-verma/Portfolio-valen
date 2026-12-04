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

- **P3.T1 Specs.** `edit-mode`, `layout-save`.
- **P3.T2 Auth.**
  - `src/server/auth.ts` `requireEditor()` (`payload.auth({headers})`); toda acción lo llama primero.
  - Rutas `editar/entrar` y `editar/salir` (draftMode).
  - Link "Editar en el museo" en el admin.
  - Tests: toda acción sin sesión responde `UNAUTHORIZED`.
- **P3.T3 Capa de edición** (`src/components/editor`): `EditModeProvider` (reducer de historial), `EditBar`, guarda de cambios sin guardar, badges "no publicado", bloqueo por debajo de 1024 px (D-15).
- **P3.T4 `GridEditor`.** react-grid-layout 2.4.x (`useContainerWidth`, `noCompactor`, `preventCollision`), mismos `<Shelf>`, manijas del texto, `ItemAdjuster` (offset con arrastre de Motion, escala de 0.2 a 3), selector de `maxVisible` y de qué obras se muestran (D-14).
- **P3.T5 `saveAreaLayout(areaId, expectedVersion, shelves[])`.** Pasos: validar con el dominio → transacción → compare-and-swap → aplicar el diff con `req` → commit → `updateTag`.
  - Tests primero: rollback ante una violación a mitad de lote; `CONFLICT` con versión vieja; R-11.
- **P3.T6 E2E.** Editar → guardar → visible como visitante; F-06; conflicto entre dos pestañas; paridad de capturas entre edición y público.

## Fase 4: flujos de contenido en el lugar (F-01…F-09)

**Entregable:** crear, ubicar, archivar y restaurar sin código.

- **P4.T1** Specs `flow-F-xx`.
- **P4.T2** `src/lib/upload.ts` según el resultado de S-1: múltiples archivos, progreso, validación de tipo y tamaño (A-23).
- **P4.T3 Acciones** (`src/server/actions/content.ts`), tests primero:

| Acción              | Flujo / regla |
| ------------------- | ------------- |
| `createWorkAt`      | F-01          |
| `createSeriesAt`    | F-02          |
| `placeSeries`       | F-05          |
| `placeWork`         | F-03/F-08     |
| `updateSeriesWorks` | F-04          |
| `archiveWork`       | F-07          |
| `restoreWork`       | F-08          |

- **P4.T4 UI.** "+ acá", `WorkQuickForm` ("Más datos" lleva al admin), `SeriesQuickForm`, `SeriesWorksEditor` (Reorder de Motion). Los formularios rápidos se desactivan si el layout tiene cambios sin guardar.
- **P4.T5 E2E.** Crear obra, series, archivar y restaurar (respeta `showInStorage`).

## Fase 5: editor de escenas, sala principal y bichito

**Entregable:** F-10, F-13, F-14 y el bichito vivo.

- **P5.T1** Specs `scenes` y `mascot`.
- **P5.T2 `SceneEditor`.** Arrastre en %, capas y z. Acciones `saveHallLayout` (compare-and-swap con `Hall.layoutVersion`, posiciones de las áreas y del depósito) y `saveEntranceScene`. Las áreas nuevas caen en un hueco libre.
- **P5.T3** Editor de escondites (F-14, D-08).
- **P5.T4 Bichito.**
  - `src/domain/mascot.ts`: planificador con RNG y reloj inyectados (D-08, D-10), TDD.
  - `Mascot.tsx`: solo escondites visibles (IntersectionObserver); clic → `flee` (D-09).
  - Audio solo después de la primera interacción, con silencio persistente (D-11).
  - Tests con temporizadores simulados.
- **P5.T5** E2E de la sala principal y del bichito.

## Fase 6: admin a medida y mantenimiento

Depende de la Fase 1. T2 depende de P3.T2. Puede correr en paralelo a las fases 2 a 5.

- **P6.T1 Vistas del admin.** `/admin/sin-ubicar` (R-11), medios sin usar, objetos visuales sin usar, con banners de conteo. Correr `generate:importmap`.
- **P6.T2 Zona de peligro** con confirmación tipeada: `hardDeleteWork` (R-13) y `hardDeleteArea` (R-15, mover o borrar obras). Integración + E2E.
- **P6.T3** Panel de usos del objeto visual (R-18).
- **P6.T4** Botones "Ver en el museo" y "Agregar a su sala" (F-03).
- **P6.T5 Scripts.**
  - `convert:frames <dir>` (sharp animado; alternativa `img2webp`).
  - `cleanup:orphans [--apply]` (simulación por defecto; incluye claves de R2 sin documento).
  - `backup:db`: `pg_dump` semanal a R2 con un GitHub Action.

## Fase 7: pulido y lanzamiento

- **P7.T1** Bisagra de puerta (V-03), inclinación de cuadros, hover (V-06), View Transitions, auditoría de movimiento reducido.
- **P7.T2** Carga diferida, precarga de estados hover, presupuesto de peso en el celular, sitemap y robots.
- **P7.T3** `docs/artist-guide.md` (§9.5 de `ideas.md` + capturas) y una sesión de recorrido con el artista.
- **P7.T4** Subdominio de medios, CORS de producción, revisión final de ADRs, tag `v1.0.0`.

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
