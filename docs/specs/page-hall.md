# Spec: sala principal (`/museo`)

> Tarea(s): P2.T1, P2.T4 · Estado: **aprobada** (2026-12-04)
> IDs cubiertos: D-01, D-02, D-02', D-04, D-05, D-06, A-30, R-14, R-16, V-03, V-04, V-08
> Compartido: `docs/specs/public-shared.md`
>
> **Reemplazada en la Fase 5** por [ADR-0006](../adr/0006-sala-principal-3d-webgl.md). La sala principal pasa a ser un museo 3D recorrible (WebGL), con un plano 2D como alternativa. Esta spec describe lo que hay hoy en producción hasta que salgan las specs `museum-graph`, `museum-view` y `plan-editor` (P5.T1).

## Comportamiento

**Escritorio.** Una escena (D-01) con el fondo de la sala y las **puertas de todas las áreas activas**, cada una donde la ubicó el artista (`hallPlacement`), más la puerta del **Depósito** si está habilitado. La escena está **fija** (sin parallax, [ADR 0005](../adr/0005-escenas-fijas.md)). Cada puerta tiene pista de clickeable (D-04): con hover o foco crece a 1,2× desde su base (el piso); con movimiento reducido no crece. Lleva un foco cálido en la pared encima, una sombra de contacto en el piso y la sombra común del dibujo (luz y volumen, `theme.md`). Las puertas son de **esquinas rectas** (dibujo provisorio rectangular; la puerta genérica por código también) y una cartela con el nombre del área, **siempre visible** (ver `public-shared.md`). Clic → `/area/[slug]` (o `/deposito`), con el giro de la puerta (V-03) si hay View Transitions.

**Celular.** Paneo horizontal (D-02), igual que la entrada, con la pista "deslizá →" solo la primera visita (`localStorage`, la misma que en la entrada).

**Sin áreas activas ni depósito:** la escena se dibuja igual y una cartela dice "El museo se está armando. Volvé pronto." con link a la entrada.

`MuseumNav`: link a la entrada ("Salir del museo").

## Datos

`getHall()` → `loadHall` en `src/server/queries/hall.ts`:

- `findGlobal('hall', depth: 2)`: `background` (objeto visual `background` con `backgroundMode`, `layers`, `states`), `scene` (igual que la entrada).
- `find('areas', where status = active)` (el acceso ya filtra; el dominio `isAreaVisible` también), `select`: `name`, `slug`, `door` (con sus estados, `depth: 2`), `hallPlacement { x, y, width, z, layer }`. Orden por `name` (para la ubicación automática, abajo).
- `findGlobal('storage', depth: 2)`: `enabled`, `door`, `hallPlacement`.

**Ubicación de las puertas (decidido):** función pura `placeDoors(doors)` en `src/domain/hall.ts` (TDD). Si un área tiene `x` e `y`, se usan. Si no, se **coloca automáticamente en un lugar libre** (A-30): se reparte en una franja libre **sobre el piso** de la escena (base `y` = 90 %, ancho 12 %), de izquierda a derecha por nombre, sin pisar a las ubicadas; todas comparten la misma línea de base. **`y` es la BASE de la puerta** (donde apoya), no su borde de arriba — ajuste aprobado por el dueño, 2026-12-05 ([ADR 0004](../adr/0004-escena-anclada-por-la-base.md)); el fondo provisorio tiene el piso desde ~83 % del alto. `layer` vacío o fuera de rango → la capa de `depth` 0. Un área sin `door` usa una **puerta genérica por código** (marco con tokens y su nombre).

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

Puertas `lazy` salvo las visibles en el primer viewport de escritorio (las que tienen el borde de arriba, `y` − alto nominal, antes del 70 %: `priority`). Solo la isla `Scene` lleva JS.

## Criterios de aceptación

| ID         | Criterio                                                                                                                                                                                                                                                                                                                           | Test                                                                                |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| AC-hall-01 | R-14/R-16: `loadHall` con visitante devuelve solo áreas activas; una `disabled` y una `archived` no aparecen                                                                                                                                                                                                                       | `tests/int/queries-hall.int.spec.ts`                                                |
| AC-hall-02 | La puerta del depósito aparece solo con `storage.enabled = true`                                                                                                                                                                                                                                                                   | `tests/int/queries-hall.int.spec.ts`                                                |
| AC-hall-03 | `placeDoors` respeta las posiciones cargadas y ubica las que faltan sin superponerse, en orden por nombre                                                                                                                                                                                                                          | `src/domain/hall.test.ts`                                                           |
| AC-hall-04 | Etiquetas: `hall`, `areas`, `storage` y los `visual:`/`media:` dibujados                                                                                                                                                                                                                                                           | `src/lib/page-tags.test.ts`                                                         |
| AC-hall-05 | Cada puerta es `<a href="/area/{slug}">` con el nombre del área como nombre accesible; el orden de Tab sigue `x`                                                                                                                                                                                                                   | `src/components/museum/DoorLink/DoorLink.test.tsx`                                  |
| AC-hall-06 | E2E: activar un área en el admin → su puerta aparece en `/museo` en la visita siguiente; desactivarla → desaparece                                                                                                                                                                                                                 | `tests/e2e/visibility.e2e.spec.ts`                                                  |
| AC-hall-07 | D-02: a 390×844 hay paneo horizontal y todas las puertas son alcanzables                                                                                                                                                                                                                                                           | `tests/e2e/mobile.e2e.spec.ts`                                                      |
| AC-hall-08 | Sin áreas activas se ve el mensaje "El museo se está armando"                                                                                                                                                                                                                                                                      | `tests/e2e/hall.e2e.spec.ts`                                                        |
| AC-hall-09 | Un área sin posición recibe una posición libre (A-30); un área sin dibujo de puerta se ve con la puerta genérica por código y su nombre                                                                                                                                                                                            | `src/domain/hall.test.ts` + `src/components/museum/DoorLink/DoorLink.test.tsx`      |
| AC-hall-10 | La cartela con el nombre de cada puerta es visible sin hover ni foco                                                                                                                                                                                                                                                               | `src/components/museum/DoorLink/DoorLink.test.tsx`                                  |
| AC-hall-11 | Ajuste 2026-12-05: `y` es la base de la puerta; las puertas automáticas de la primera fila comparten la línea de piso (`HALL_STRIP_Y = 90`) y las filas de arriba suben un alto de puerta                                                                                                                                          | `src/domain/hall.test.ts`                                                           |
| AC-hall-12 | Ajuste 2026-12-05: el seed de provisorios escribe las puertas en semántica de base (y 90, ancho 12 las de las áreas y el depósito) y repara solo lo que escribió la versión anterior                                                                                                                                               | `tests/int/seed.int.spec.ts`                                                        |
| AC-hall-13 | ADR 0005: en la sala el mouse no mueve ninguna capa                                                                                                                                                                                                                                                                                | `tests/e2e/desktop.e2e.spec.ts`, `src/components/museum/Scene/Scene.test.tsx`       |
| AC-hall-14 | ADR 0005: la puerta crece a 1,2× con hover y con foco de teclado desde su base; con movimiento reducido no crece y conserva el anillo de foco                                                                                                                                                                                      | `tests/e2e/desktop.e2e.spec.ts`                                                     |
| AC-hall-15 | ADR 0005: la puerta genérica no tiene esquinas redondeadas; el dibujo provisorio es `door-rect-*.webp` y el seed repunta el estado `idle`/`hover` de la "Puerta provisoria" (y el `idle` de la "Fachada provisoria", con su hueco recto) desde los medios viejos (`door-idle/hover.webp`) a los nuevos solo si aún apuntan a ellos | `src/components/museum/DoorLink/DoorLink.test.tsx`, `tests/int/seed.int.spec.ts`    |
| AC-hall-16 | ADR 0005: cada puerta lleva foco de pared (`::before`), sombra de contacto en el piso (`::after` del `stage`) y la cartela mantiene `--shadow-plaque`                                                                                                                                                                              | `src/components/museum/DoorLink/DoorLink.test.tsx`, `tests/e2e/desktop.e2e.spec.ts` |

## Fuera de alcance

- Acomodar puertas arrastrando (F-13, Fase 3). Bichito (Fase 5).

## Decisiones del dueño

0. **Escenas fijas (2026-12-05, [ADR 0005](../adr/0005-escenas-fijas.md)):** el museo no rota con el mouse; las puertas crecen 1,2× y no son redondeadas.
1. **Puertas sin posición:** se colocan automáticamente en un lugar libre (A-30).
2. **Área sin dibujo de puerta:** puerta genérica por código con su nombre.
3. **Cartela con el nombre bajo la puerta:** siempre visible.
4. **Pista "deslizá →" en celular:** solo la primera visita.
