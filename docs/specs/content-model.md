# Spec: modelo de contenido y admin

> Tarea(s): P1.T3, P1.T4, P1.T4b, P1.T7, P1.T8 · Estado: **aprobada** (2026-12-04)
> IDs cubiertos: A-10', A-11, A-12, A-20, A-41', A-44', A-51, D-14, R-04, R-06, R-18, V-07, V-08, V-09
> Reglas de negocio: `docs/specs/domain-rules.md`

## Comportamiento

El artista entra a `/admin` (en español) y puede cargar todo el museo sin código: áreas, obras con imágenes, series, estantes, objetos visuales, etiquetas y los ajustes globales. Los nombres que ve son los del glosario (§2 del diseño), no los del código.

La base de `docs/design.md` §5 aplica, con los cambios de §13. Abajo, solo lo que **precisa o cambia**.

## Colecciones

Grupo del admin entre paréntesis. Todas con `slug` generado del título (A-12), editable y único.

### `areas` — Áreas (Museo)

- `name`, `slug`, `status` (`active` · `disabled` · `archived`; default `disabled`, F-10), `intro` (richText).
- `door`, `background`, `defaultShelfType` → `visual-objects`, filtrados por categoría (`door`, `background`, `shelf`).
- `hallPlacement` `{ x, y, width, z, layer }` en %; `x` = borde izquierdo, **`y` = base de la puerta** (ajuste 2026-12-05, ADR 0004); `mascotSpots[]` `{ x, y, side }`; `mascotEnabled`.
- `layoutVersion` (entero, solo lectura en el admin, A-44').
- Lista del admin: oculta las `archived` por defecto (R-14).

### `works` — Obras (Museo)

- `title`, `slug`, `area` (obligatorio), `status` (`draft` · `published` · `archived`; default `draft`), `showInStorage`.
- `images[]` `{ media, role (principal · detalle · proceso · ambiente), caption }`; ≥1 para publicar.
- `date` `{ year, month, circa }`, `technique`, `materials`, `dimensions`, `shortDescription`, `description` (richText), `tags`.
- `series`: join de `series.works`, solo lectura, `defaultLimit: 0`.
- Sin botón de borrar (A-41').

### `series` — Series (Museo)

- `title`, `slug`, `status`, `works` (relación ordenada hasMany), `description`, `shortDescription`, `cover` → media.
- Se puede borrar: borra sus estantes, no sus obras.

### `shelves` — Estantes (Museo)

- `area`, `kind` (`work` · `series`), `work` o `series` (se muestra el que corresponde a `kind`).
- `grid` `{ x, y, w, h }`, `maxVisible` (solo serie, D-14), `shelfType` → objeto visual `shelf`.
- `items[]` `{ work, scale 0.2–3, offsetX, offsetY }` (A-11).
- `text` `{ mode (auto · custom), custom, anchor (left · right · below · free), span, freeGrid }`.
- Índices: `unique(work)` (R-04), `unique(area, series)` (R-06) + `CHECK` kind↔FK en migración manual (A-10').
- En la Fase 1 se editan como fichas; desde la Fase 3 se acomodan en el modo edición.

### `visual-objects` — Objetos visuales (Biblioteca)

- `name`, `category` (`door` · `shelf` · `background` · `mascot` · `decoration` · `frame`), `status` (`active` · `archived`).
- `states[]` `{ name, media, loop }`. Nombres sugeridos: `idle`, `hover`, `active`, `peek`, `flee` (texto libre con sugerencias).
- `shelfParts` `{ left, middle, right, supportLineY }` solo si es `shelf` (V-07).
- `backgroundMode` + `layers[]` solo si es `background` (V-08).
- `audio` → media (bichito). Los tipos de audio se habilitan en `media` en la Fase 5.

### `media` — Medios (Biblioteca)

Ya existe (S-1). Se agrega `credit` (opcional). El borrado queda bloqueado si el medio está en uso (AC-dom-52).

### `tags` — Etiquetas (Biblioteca)

`name`, `slug`.

### `users` — Usuarios (Sistema) · A-51

- `name`, `email`, `password`, `role: 'admin'`.
- `auth`: `maxLoginAttempts: 5`, `lockTime: 15 min`, `forgotPassword` con mail en español.
- Crear usuarios: solo un admin. Sin el primer usuario, Payload muestra su pantalla de "crear el primer usuario" (solo pasa con la base vacía).
- **Email:** **SMTP de Gmail** con nodemailer (`@payloadcms/email-nodemailer`) y una contraseña de aplicación de Google (requiere verificación en dos pasos). Límite ~500 mails/día, de sobra. Si más adelante hay dominio propio, se puede pasar a Resend sin tocar el resto. Variables nuevas en `.env.example`, `env.ts` y `docs/setup/environment.md`. Sin variables de email (local/tests), Payload escribe el mail en la consola.
- Script `pnpm admin:reset-password <email>`: pide la contraseña nueva por consola (sin eco), nunca como argumento, y desbloquea la cuenta.

## Globals (Ajustes)

| Global     | Campos                                                                                              |
| ---------- | --------------------------------------------------------------------------------------------------- |
| `site`     | `title`, `about` (richText), `contact`, `social[]` `{ label, url }`, `seo` `{ description, image }` |
| `entrance` | `scene` (campo `Scene` compartido), `mascotSpots[]`, `mascotEnabled`                                |
| `hall`     | `background`, `scene`, `mascotSpots[]`, `mascotEnabled`, `layoutVersion` (A-44')                    |
| `mascot`   | `visual` → objeto visual `mascot`, `phrases[]`, `minDelay`, `maxDelay`, `chance`, `enabled`         |
| `storage`  | `enabled`, `door` → objeto visual `door`, `hallPlacement`                                           |

`Scene` = `{ aspect, layers[] { depth, objects[] { visual, x, y, width, z, link } } }`, definido una vez en `src/fields/scene.ts`. `x` es el borde izquierdo e **`y` la base** del objeto (ajuste aprobado por el dueño, 2026-12-05, [ADR 0004](../adr/0004-escena-anclada-por-la-base.md)); en el admin el campo se llama "Y de la base (%)".

## Acceso (P1.T4)

- **Admin** (sesión iniciada): todo, salvo borrar obras y áreas (A-41').
- **Visitante:** solo lectura, filtrada según `domain-rules.md` → Visibilidad. Globals: lectura pública.
- Medios y objetos visuales: lectura pública (son las imágenes del sitio).

## Migraciones (P1.T7)

- Una migración `content_model` generada + una manual `shelves_kind_check` con el `CHECK`.
- CI (`migrations`) verifica que no haya drift. Se aplican a Neon con el deploy (`vercel-build`).

## Scripts (P1.T8)

- `pnpm seed` (antes `seed:placeholders`): carga los dibujos provisorios (V-09): un objeto visual por categoría (puerta, estante en 3 partes, fondo, bichito) desde `scripts/seed/assets/placeholders/` (WebP/PNG propios o CC0, **sin SVG**), más 2 áreas de ejemplo. Idempotente.
- `pnpm seed:import <dir> [--dry-run]` (A-24): estructura `area/obra/*.jpg` + `obra.yml` validado con zod. Idempotente por slug. Rutas con `path.join`.
- Los dos usan `context.disableRevalidate` y la Local API.

## Criterios de aceptación

| ID       | Criterio                                                                                                                | Test                                                   |
| -------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| AC-cm-01 | Cada colección y global existe con los campos de esta spec; `payload-types.ts` regenerado                               | `pnpm typecheck`                                       |
| AC-cm-02 | Los selectores de objeto visual solo ofrecen la categoría correcta (`filterOptions`)                                    | `content-model.int.spec.ts`                            |
| AC-cm-03 | El slug se genera del título y es único (`-2` si se repite)                                                             | `content-model.int.spec.ts`                            |
| AC-cm-04 | Un área nueva nace `disabled` con `layoutVersion = 0`                                                                   | `content-model.int.spec.ts`                            |
| AC-cm-05 | A-51: tras 5 contraseñas incorrectas la cuenta queda bloqueada; el script la desbloquea                                 | `users.int.spec.ts`                                    |
| AC-cm-06 | A-51: "olvidé mi contraseña" genera un token y con él se cambia la contraseña                                           | `users.int.spec.ts`                                    |
| AC-cm-07 | A-51: sin sesión no se puede crear un usuario si ya existe uno                                                          | `users.int.spec.ts`                                    |
| AC-cm-08 | Migraciones aplican sobre una base vacía sin drift                                                                      | CI `migrations`                                        |
| AC-cm-09 | `pnpm seed` dos veces seguidas no duplica nada (provisorios y sala de demostración)                                     | `seed.int.spec.ts`                                     |
| AC-cm-10 | `seed:import --dry-run` informa qué crearía sin escribir; un `obra.yml` inválido falla con el archivo y campo           | `import.int.spec.ts`                                   |
| AC-cm-11 | E2E: el admin está en español y muestra las colecciones agrupadas (Museo, Biblioteca, Ajustes, Sistema)                 | `tests/e2e/admin.e2e.spec.ts`                          |
| AC-cm-12 | R-14: el listado de áreas del admin oculta las archivadas, salvo que se filtre por Estado (p. ej. `Estado = Archivada`) | `admin-filters.test.ts`, `tests/e2e/admin.e2e.spec.ts` |

## Fuera de alcance

- Modo edición, editor de grilla y escenas (Fases 3 y 5). Vistas propias del admin (Fase 6).
- Audio en `media` (Fase 5). Login con Google (`docs/todo.md`).
