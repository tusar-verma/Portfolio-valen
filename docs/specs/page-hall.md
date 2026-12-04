# Spec: sala principal (`/museo`)

> Tarea(s): P2.T1, P2.T4 · Estado: **aprobada** (2026-12-04)
> IDs cubiertos: D-01, D-02, D-02', D-04, D-05, D-06, A-30, R-14, R-16, V-03, V-04, V-08
> Compartido: `docs/specs/public-shared.md`

## Comportamiento

**Escritorio.** Una escena (D-01) con el fondo de la sala y las **puertas de todas las áreas activas**, cada una donde la ubicó el artista (`hallPlacement`), más la puerta del **Depósito** si está habilitado. Cada puerta tiene pista de clickeable (D-04) y una cartela con el nombre del área, **siempre visible** (ver `public-shared.md`). Clic → `/area/[slug]` (o `/deposito`), con el giro de la puerta (V-03) si hay View Transitions.

**Celular.** Paneo horizontal (D-02), igual que la entrada, con la pista "deslizá →" solo la primera visita (`localStorage`, la misma que en la entrada).

**Sin áreas activas ni depósito:** la escena se dibuja igual y una cartela dice "El museo se está armando. Volvé pronto." con link a la entrada.

`MuseumNav`: link a la entrada ("Salir del museo").

## Datos

`getHall()` → `loadHall` en `src/server/queries/hall.ts`:

- `findGlobal('hall', depth: 2)`: `background` (objeto visual `background` con `backgroundMode`, `layers`, `states`), `scene` (igual que la entrada).
- `find('areas', where status = active)` (el acceso ya filtra; el dominio `isAreaVisible` también), `select`: `name`, `slug`, `door` (con sus estados, `depth: 2`), `hallPlacement { x, y, width, z, layer }`. Orden por `name` (para la ubicación automática, abajo).
- `findGlobal('storage', depth: 2)`: `enabled`, `door`, `hallPlacement`.

**Ubicación de las puertas (decidido):** función pura `placeDoors(doors)` en `src/domain/hall.ts` (TDD). Si un área tiene `x` e `y`, se usan. Si no, se **coloca automáticamente en un lugar libre** (A-30): se reparte en una franja libre al pie de la escena (y = 62 %, ancho 12 %), de izquierda a derecha por nombre, sin pisar a las ubicadas. `layer` vacío o fuera de rango → la capa de `depth` 0. Un área sin `door` usa una **puerta genérica por código** (marco con tokens y su nombre).

## Reglas aplicadas

- R-14 / R-16: solo áreas `active`. Las `disabled` y `archived` no tienen puerta.
- Depósito: puerta solo si `storage.enabled`.
- A-30: puertas = datos de las áreas, no del global `hall` (agregar un área agrega su puerta).
- Orden del DOM (y del Tab): puertas por `x` creciente, después los demás objetos con link.
- V-08: el fondo usa `RoomBackground` en modo escena (`cover` o `layers`; `repeat-y` se trata como `cover`).

## Caché

Componente de página cacheado (`'use cache'` + `cacheLife('max')` + `cacheTag`, ver `public-shared.md`). Etiquetas: `hall`, `areas`, `storage`, `site`, `visual:{id}` (fondo, puertas, objetos), `media:{id}`. Un área que se activa o desactiva emite `areas` y `hall`: la sala cambia en la visita siguiente.

## 404

Nunca.

## Metadata

- `title`: "Sala principal". `description`: `site.seo.description`.
- OG: tarjeta con el título del sitio sobre `--color-wall` (la captura de la escena queda para después).

## Rendimiento

Puertas `lazy` salvo las visibles en el primer viewport de escritorio (las de `y` < 70 %, `priority`). Solo la isla `Scene` lleva JS.

## Criterios de aceptación

| ID         | Criterio                                                                                                                                | Test                                                                  |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| AC-hall-01 | R-14/R-16: `loadHall` con visitante devuelve solo áreas activas; una `disabled` y una `archived` no aparecen                            | `tests/int/queries-hall.int.spec.ts`                                  |
| AC-hall-02 | La puerta del depósito aparece solo con `storage.enabled = true`                                                                        | `tests/int/queries-hall.int.spec.ts`                                  |
| AC-hall-03 | `placeDoors` respeta las posiciones cargadas y ubica las que faltan sin superponerse, en orden por nombre                               | `src/domain/hall.test.ts`                                             |
| AC-hall-04 | Etiquetas: `hall`, `areas`, `storage` y los `visual:`/`media:` dibujados                                                                | `src/lib/page-tags.test.ts`                                           |
| AC-hall-05 | Cada puerta es `<a href="/area/{slug}">` con el nombre del área como nombre accesible; el orden de Tab sigue `x`                        | `src/components/museum/DoorLink.test.tsx`                             |
| AC-hall-06 | E2E: activar un área en el admin → su puerta aparece en `/museo` en la visita siguiente; desactivarla → desaparece                      | `tests/e2e/visibility.e2e.spec.ts`                                    |
| AC-hall-07 | D-02: a 390×844 hay paneo horizontal y todas las puertas son alcanzables                                                                | `tests/e2e/mobile.e2e.spec.ts`                                        |
| AC-hall-08 | Sin áreas activas se ve el mensaje "El museo se está armando"                                                                           | `tests/e2e/hall.e2e.spec.ts`                                          |
| AC-hall-09 | Un área sin posición recibe una posición libre (A-30); un área sin dibujo de puerta se ve con la puerta genérica por código y su nombre | `src/domain/hall.test.ts` + `src/components/museum/DoorLink.test.tsx` |
| AC-hall-10 | La cartela con el nombre de cada puerta es visible sin hover ni foco                                                                    | `src/components/museum/DoorLink.test.tsx`                             |

## Fuera de alcance

- Acomodar puertas arrastrando (F-13, Fase 3). Bichito (Fase 5).

## Decisiones del dueño

1. **Puertas sin posición:** se colocan automáticamente en un lugar libre (A-30).
2. **Área sin dibujo de puerta:** puerta genérica por código con su nombre.
3. **Cartela con el nombre bajo la puerta:** siempre visible.
4. **Pista "deslizá →" en celular:** solo la primera visita.
