# Implementación: visor 3D y plano de la sala principal (`/museo`)

> Tareas: P5.T4 (visor 3D), P5.T5 (plano alternativo) · Spec: [`museum-view.md`](../specs/museum-view.md) · ADR: [0006](../adr/0006-sala-principal-3d-webgl.md)
> Reemplaza lo que [`pages.md`](pages.md) contaba de la sala principal 2D (`loadHall`, `SceneStage`, `DoorLink`). Esas piezas siguen en el repo hasta cerrar la Fase 5 (la entrada todavía usa `Scene`).

## Archivos

| Archivo                                            | Qué hace                                                                                                                                                                                                         |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/server/queries/museum.ts`                     | `loadMuseum(payload, args, viewer)` → `MuseumData`: grafo guardado (o `seedMuseum` si está vacío o roto, `generated: true`), contexto, objetos visuales con tamaños, links de las puertas, avisos (solo editor). |
| `src/app/(frontend)/museo/page.tsx`                | Página: rama cacheada (visitante) y rama de edición (Draft Mode + sesión, sin caché). Dibuja `MuseumStage` con `MuseumPlan` adentro.                                                                             |
| `src/components/museum/MuseumPlan/`                | Plano 2D del servidor (HTML + SVG, sin JS): pisos, puertas como `<a href>` en el mapa y en la lista "Salas de este piso", escaleras como `#piso-n`, avisos del editor. `plan-data.ts` es la parte pura.          |
| `src/components/museum/MuseumView/MuseumStage.tsx` | Decide 3D o plano: WebGL2, `prefers-reduced-motion`, la elección del visitante, falla del 3D. Carga el visor con `dynamic(..., { ssr: false })`. El plano siempre está en la página.                             |
| `src/components/museum/MuseumView/MuseumView.tsx`  | El visor: caminante, cámara, teclado/mouse/táctil, barra, panel "Plano y Llevame a…", "Entrar a …", `window.__museum` (modo prueba).                                                                             |
| `src/components/museum/MuseumView/renderer.ts`     | three.js directo (sin fiber): mallas de `museumGeometry` agrupadas por acabado, piezas de `placeFixtures`, carteles, niebla, cuadros solo a pedido, `pick` para las puertas.                                     |
| `src/components/museum/MuseumView/walker.ts`       | Caminante puro sobre los rieles: avanzar, darse vuelta, elegir salida, seguir una ruta, detenerse en cruces y finales.                                                                                           |
| `src/components/museum/MuseumView/ui.ts`           | Lógica pura de la barra: "Estás en", salidas de un cruce con su texto de cartel, las 2 puertas más cercanas, hacia dónde mirar.                                                                                  |
| `src/components/museum/MuseumView/quality.ts`      | Niveles alto/medio/bajo y la decisión por fps medidos (nunca sube solo).                                                                                                                                         |
| `src/components/museum/MuseumView/canvas-art.ts`   | Dibujos provisorios por `<canvas>` (paredes, piso, puerta genérica, cartelas, carteles) con los colores del tema.                                                                                                |

## Flujo de datos

1. `/museo` → `loadMuseum` (cacheado con `hallPageTags`: hall, áreas, storage, objetos visuales y medios usados).
2. El servidor dibuja `MuseumPlan`. Sin JS, sin WebGL o con movimiento reducido, eso es lo que se ve.
3. En el cliente, `MuseumStage` lee el entorno con `useSyncExternalStore` (en el servidor y al hidratar vale `null`: plano). Con WebGL2 y sin movimiento reducido monta `MuseumView`.
4. `MuseumView` elige dónde arrancar:
   - `?desde=<slug>` → frente a esa puerta (`routeTo` desde la entrada);
   - atrás o recargar → la posición guardada en `sessionStorage` (`museo:pos`);
   - si no, la entrada.
5. Cada cuadro, `beforeFrame` avanza el caminante, suaviza la cámara y devuelve si hace falta otro cuadro. Quieto, no se dibuja nada.
6. Clic en una puerta (o "Entrar a …") → acercamiento de 350 ms → `router.push(href)`. Antes se guarda la posición, así atrás vuelve frente a la puerta. El link "← Sala principal" de las salas y del depósito lleva `?desde=`.

## Dónde se aplica cada regla

- **R-14/R-16** (solo puertas visibles): `loadMuseum` filtra las áreas activas y las piezas visibles para el visitante. El editor ve todas; las invisibles se marcan "no publicado" en el plano y se ven translúcidas en 3D.
- **D-04** (pista de clickeable): una puerta apuntada crece 1,06× y su cartela se resalta; el cursor pasa a mano.
- **D-05** (movimiento reducido): primero el plano. En 3D no hay desplazamiento: avanzar es un salto con fundido y no hay mirada con el mouse.
- **WCAG 2.4.7**: con el 3D encima, el plano está oculto a la vista pero no a los lectores. Si Tab llega a uno de sus links, el plano se muestra encima mientras tenga el foco (`.srOnly:focus-within`).

## Cómo depurar

- `?prueba` (solo fuera de producción, con sesión de editor, o con `MUSEUM_TEST_MODE=1` en el build de E2E): animaciones instantáneas y `window.__museum` con `pos`, `level`, `drawCalls`, `textureBytes`, `frames`, `tier` y `ready`.
- `?fps` muestra un contador. `?nivel=alto|medio|bajo` fija el nivel de calidad.
- `[museum] fallback=plan` en la consola: el 3D falló (contexto perdido o error al crear el renderer) y se volvió al plano.
- Pantalla vacía de un color: probablemente la cámara está dentro de una pared. Mirar `__museum.pos` y la geometría de ese tramo con `museumGeometry`.

## Desvíos respecto de la spec (pendientes)

- Todavía **sin atlas de texturas** ni liberar memoria de los pisos lejanos: cada acabado es una textura suelta, y los pisos se cargan todos (primero el inicial).
- **Sin recuperación del contexto WebGL** perdido: se vuelve al plano.
- `onReady` se dispara con la geometría lista, antes de que lleguen las texturas. Las piezas dibujadas aparecen con un fundido al cargar.
- **Tests de AC-mv-14/15/16/19** (2026-12-14):
  - AC-mv-14 (`budget.e2e`): el fragmento 3D se reconoce por un texto de los shaders de three.js (`gl_Position`), que sobrevive a la minificación; solo `/museo` lo pide y pesa ≤ 200 KB comprimido.
  - AC-mv-15 va en `plan-editor.e2e` (proyecto `serial-plan`, con sesión): el museo provisorio solo tiene puertas de salas activas, así que el test pasa una puerta del museo guardado a la sala cerrada.
  - AC-mv-16 (`tests/int/revalidate-museum.int.spec.ts`): activar un área manda `hall`; cambiar el dibujo de una puerta manda su `visual:{id}` (o `visual`), que la página lleva.
  - AC-mv-19 (`museum-perf.e2e`): con `?prueba` el movimiento es instantáneo, así que cada ArrowDown (darse vuelta) dibuja un cuadro; se mide la mediana de los intervalos de `requestAnimationFrame` con la CPU frenada 4× por CDP.

## Trampas encontradas

- **El SVG del plano es `role="group"`, no `img`**: tiene links adentro (puertas, escaleras) y axe marca `nested-interactive` si es una imagen. Los links del SVG dan `tagName` `a` en minúsculas, y usan el anillo de foco global del tema (AC-theme-13; antes tenían `outline: none`).
- **El museo provisorio depende de las áreas activas**: otros specs E2E en paralelo crean áreas activas (`admin.e2e`), así que en `/museo` sin museo guardado varía la cantidad de puertas y el recorrido. Los E2E no cuentan totales: buscan las puertas del mundo, y el del bichito avanza hasta ver el escondite.

- **Reglas de React del lint**:
  - no hacer `setState` dentro de un efecto: el entorno se lee con `useSyncExternalStore`;
  - no leer refs durante el render: el caminante inicial sale de `useState(() => startWalker(...))`, y "estás acá" del panel viaja en el estado `ui`.
- **`forward` reemplaza la distancia que falta, no la suma.** Dos ↑ antes de que corra un cuadro valen un solo paso. Los E2E esperan a que cambie `pos` antes de apretar otra vez.
- **Contraste:** el texto sobre fondos `--color-plaque` usa `--color-plaque-ink`, no `--color-wall-ink`.
- **E2E:** el build de producción no habilita `?prueba` salvo con `MUSEUM_TEST_MODE=1` (lo pone `playwright.config.ts`).
- **Varios links por área:** el plano tiene dos links por área (mapa y lista). En los E2E hay que usar `.first()`. Con el 3D encima, se activan con el teclado (`press('Enter')`), no con clic.
