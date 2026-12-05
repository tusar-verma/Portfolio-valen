# Spec: página de entrada (`/`)

> Tarea(s): P2.T1, P2.T4 · Estado: **aprobada** (2026-12-04)
> IDs cubiertos: D-01, D-02, D-02', D-04, D-05, D-06, A-30, V-01, V-04
> Compartido: `docs/specs/public-shared.md` · Tema: `docs/specs/theme.md`

## Comportamiento

**Escritorio.** El visitante llega a la fachada del museo: una escena (D-01) con capas dibujadas por el artista, **fija**: sin parallax ni movimiento con el mouse ([ADR 0005](../adr/0005-escenas-fijas.md)). Los objetos con link (la puerta del museo, como mínimo) tienen pista de clickeable (D-04): con hover o foco crecen a 1,2× desde su base (el piso); con movimiento reducido no crecen. La puerta lleva un foco cálido en la pared y una sombra de contacto en el piso. Clic en la puerta → `/museo`, con transición si el navegador la soporta (D-06).

**Celular.** La misma escena, con el alto de la pantalla y paneo horizontal con el dedo (D-02, D-02'). Arranca centrada. Una pista "deslizá →" en una cartela chica **solo la primera visita** (recordada en `localStorage`), que se va al primer paneo.

**Sin escena cargada** (global vacío o sin objetos con link): la página no queda en blanco. Muestra el título del sitio en una cartela y un link "Entrar al museo" a `/museo`, con el tema.

Siempre hay un `<h1>` con el título del sitio (visible en la cartela o solo para lectores de pantalla si la escena ya lo dibuja) y `MuseumNav` no se muestra (es la puerta de entrada).

## Datos

`getEntrance()` → `loadEntrance(payload, {}, viewer)` en `src/server/queries/entrance.ts`:

- `findGlobal('entrance', depth: 2)`: `scene.aspect`, `scene.layers[].depth`, `objects[] { visual, x, y, width, z, link }`; de cada `visual`: `name`, `category`, `states[] { name, media, loop }`; de cada `media`: `url`, `width`, `height`, `alt`, `sizes`.
- `getSite()`: `title`, `seo.description`, `seo.image`.
- Objetos visuales `archived` o sin estado `idle` ni ningún otro: no se dibujan (log `[entrance] skip visual=…`).
- `mascotSpots`/`mascotEnabled` se leen pero no se usan (Fase 5).

## Reglas aplicadas

- A-30 / D-01: la escena es datos; `<Scene>` la dibuja (proporción `scene.aspect`, capas por `depth`, objetos en %; `z` ordena dentro de la capa).
- V-04: cada objeto muestra su estado `idle` (o el primero que tenga).
- **Posición de los objetos (ajuste 2026-12-05, [ADR 0004](../adr/0004-escena-anclada-por-la-base.md)):** `x` es el borde izquierdo e `y` la **base** del objeto, donde apoya (no su borde de arriba). Un objeto con `y = 100` queda apoyado en el borde de abajo de la escena. La fachada provisoria va en `y = 100` y su puerta en `y = 90` (el suelo del dibujo).
- Links de objetos: solo internos (empiezan con `/`, `next/link`). Sin links externos en v1: cualquier otro texto se ignora y el objeto se dibuja sin link. Los contactos viven en Ajustes → Sitio (más adelante, una página "Sobre el artista").
- Nombre accesible de un objeto con link: `media.alt` del estado → `visual.name`.
- Orden del DOM (y del Tab): capas por `depth` y dentro por `x` (izquierda a derecha).

## Caché

Componente de página cacheado (`'use cache'` + `cacheLife('max')` + `cacheTag`, ver `public-shared.md`). Etiquetas: `entrance`, `site`, `visual:{id}` de cada objeto dibujado, `media:{id}` de cada medio (compactadas si hacen falta). El layout agrega `theme`.

## 404

Nunca: la entrada siempre responde 200 (con o sin escena).

## Metadata

- `title`: `site.title` (sin plantilla). `description`: `site.seo.description`.
- OG: `site.seo.image` (versión `detail`, contenida en 1200×630) o tarjeta con el título sobre `--color-wall`.

## Rendimiento

- Primera capa visible con `priority` (la de mayor `depth` de fondo); el resto `lazy`.
- JS: solo la isla `Scene` (paneo y pista en celular).

## Criterios de aceptación

| ID             | Criterio                                                                                                                                                                                       | Test                                                                          |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| AC-entrance-01 | `loadEntrance` devuelve las capas en orden de `depth` con sus objetos y estados resueltos; salta objetos archivados                                                                            | `tests/int/queries-entrance.int.spec.ts`                                      |
| AC-entrance-02 | Las etiquetas incluyen `entrance`, `site` y `visual:{id}` / `media:{id}` de lo dibujado                                                                                                        | `src/lib/page-tags.test.ts`                                                   |
| AC-entrance-03 | Con el global vacío, la página muestra el título del sitio y un link a `/museo`                                                                                                                | `tests/e2e/entrance.e2e.spec.ts`                                              |
| AC-entrance-04 | Un objeto con `link: '/museo'` es un `<a href="/museo">` con nombre accesible; uno con link inválido no es link                                                                                | `src/components/museum/Scene/Scene.test.tsx`                                  |
| AC-entrance-05 | ADR 0005 (reemplaza a D-01): en escritorio, mover el mouse no desplaza ninguna capa (tampoco con movimiento reducido); `Scene` no escribe `--mx/--my/--sx`                                     | `tests/e2e/desktop.e2e.spec.ts`, `src/components/museum/Scene/Scene.test.tsx` |
| AC-entrance-06 | D-02: a 390×844 la escena tiene el alto de la pantalla, scroll horizontal y ningún scroll vertical; la puerta es alcanzable paneando                                                           | `tests/e2e/mobile.e2e.spec.ts`                                                |
| AC-entrance-07 | Clic (o Enter) en la puerta lleva a `/museo`                                                                                                                                                   | `tests/e2e/visitor.e2e.spec.ts`                                               |
| AC-entrance-08 | Hay exactamente un `<h1>` con el título del sitio                                                                                                                                              | `tests/e2e/a11y.e2e.spec.ts`                                                  |
| AC-entrance-09 | La pista "deslizá →" aparece solo en la primera visita en celular (`localStorage`); en la segunda no                                                                                           | `tests/e2e/mobile.e2e.spec.ts`                                                |
| AC-entrance-10 | Un link externo (`https://…`) en un objeto se ignora: se dibuja sin link                                                                                                                       | `src/components/museum/Scene/Scene.test.tsx`                                  |
| AC-entrance-11 | Ajuste 2026-12-05: el seed escribe la fachada con base `y = 100` y la puerta del museo parada en el suelo de la fachada (`y = 90`), y repara solo los valores que escribió la versión anterior | `tests/int/seed.int.spec.ts`                                                  |
| AC-entrance-12 | Ajuste 2026-12-05: `y` es la BASE del objeto: el wrapper lleva `top: y%` y el CSS lo sube su propio alto (`translateY(-100%)`); vale igual para las puertas de la sala                         | `src/components/museum/Scene/Scene.test.tsx`                                  |
| AC-entrance-13 | ADR 0005: la puerta del museo crece a 1,2× con hover o foco desde su base (`--door-hover-scale`); con movimiento reducido no                                                                   | `tests/e2e/desktop.e2e.spec.ts`                                               |
| AC-entrance-14 | ADR 0005: la puerta del museo lleva foco de pared (`::before`) y sombra de contacto (`::after`) con los tokens de luz                                                                          | `tests/e2e/desktop.e2e.spec.ts`                                               |

## Fuera de alcance

- Bichito y sus escondites (Fase 5). Edición de la escena (Fase 3/5, F-14).
- Links externos y redes en la escena (v1). Animación de "abrir la puerta" más allá de la View Transition por defecto.

## Decisiones del dueño

0. **Escenas fijas (2026-12-05, [ADR 0005](../adr/0005-escenas-fijas.md)):** sin parallax; las puertas crecen 1,2× al hover/foco; puertas de esquinas rectas. Reemplaza lo que D-01 decía del parallax.
1. **Links externos:** ninguno en la escena de entrada en v1; los contactos viven en Ajustes → Sitio y, más adelante, una página "Sobre el artista".
2. **Pista "deslizá →":** sí, solo la primera visita (recordada en `localStorage`).
3. **Caché:** Cache Components a nivel de página (`public-shared.md`).
