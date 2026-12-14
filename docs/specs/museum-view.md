# Spec: recorrer el museo (`museum-view`)

> Tarea(s): P5.T1 (spec), P5.T4 (visor 3D), P5.T5 (plano alternativo) · Estado: **implementada** (P5.T4/T5, 2026-12-13; pendientes en [`museum-view.md`](../implementation/museum-view.md#desvíos-respecto-de-la-spec-pendientes))
> IDs cubiertos: D-04, D-05, D-06, R-14, R-16, A-30, V-04, V-08 · Decisión: [ADR-0006](../adr/0006-sala-principal-3d-webgl.md)
> Relacionadas: `museum-graph.md` (el modelo y lo que se calcula), `plan-editor.md`, `mascot.md`, `public-shared.md` (caché, movimiento, accesibilidad), `theme.md`
> Reemplaza a `page-hall.md` cuando esté implementada.

## Comportamiento

### Qué ve el visitante en `/museo`

La página tiene dos vistas del mismo museo:

- **Recorrido 3D.** Es la vista principal. El visitante camina por pasillos, curvas y escaleras en primera persona.
- **Plano.** Muestra los pisos desde arriba, con cada puerta como link común. Siempre está en la página: el servidor lo dibuja como HTML y SVG y funciona sin JavaScript. Es lo que leen los buscadores y los lectores de pantalla.

Qué vista aparece primero:

| Situación                                     | Se muestra                                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Navegador con WebGL                           | El plano mientras carga; el 3D aparece encima cuando el piso donde arranca está listo             |
| Sin WebGL, o el 3D falló o perdió el contexto | El plano, con una línea: "Tu navegador no puede mostrar el recorrido 3D: usá el plano"            |
| `prefers-reduced-motion`                      | El plano, con el botón "Recorrer en 3D" (los movimientos de cámara pasan a ser cortes, ver abajo) |
| Cualquier momento                             | El botón "Ver plano" / "Volver al recorrido" alterna entre las dos                                |

### Dónde aparece

- **Al entrar desde la entrada (`/`):** en el cruce `entry` del museo, mirando hacia `entry.facing`.
- **Al volver de una sala** (link "Volver al museo" de la página del área, o atrás del navegador): parado frente a la puerta de esa sala, a 420 u, mirándola.
  - El link es `/museo?desde=<slug-del-área>` (`?desde=deposito` para el depósito): cambia el link de vuelta "← Museo" que `MuseumNav` ya pone en `/area/[slug]` y `/deposito`.
  - El botón atrás usa la última posición guardada en `sessionStorage` (`museo:pos`).
  - Si el área ya no tiene puerta visible, aparece en `entry`.

### Cómo se mueve

Siempre sobre rieles (`museum-graph.md`), sin chocar ni atravesar paredes.

| Acción                     | Escritorio                                    | Celular                                 |
| -------------------------- | --------------------------------------------- | --------------------------------------- |
| Avanzar unos pasos (450 u) | "▲ Avanzar", flecha ↑                         | "▲ Avanzar", o arrastrar hacia arriba   |
| Darse vuelta               | "↻ Darse vuelta", flecha ↓                    | "↻ Darse vuelta"                        |
| Caminar a gusto            | arrastrar hacia arriba o abajo                | arrastrar hacia arriba o abajo          |
| Elegir camino en un cruce  | botones naranjas, flechas ← →                 | botones naranjas                        |
| Mirar alrededor (poco)     | mover el mouse sobre la vista                 | arrastrar de costado (vuelve al soltar) |
| Entrar a una sala          | clic en la puerta, o "Entrar a …" en la barra | tocar la puerta, o "Entrar a …"         |

- **Velocidad:** el recorrido avanza a 1100 u/s y los giros se suavizan.
- **Al llegar al final de un tramo**, sigue derecho si hay una salida de frente o si es la única. Si hay varias, se detiene y pide elegir.
- **En un final sin salida** dice "Fin del pasillo: date vuelta para seguir".
- **Cualquier gesto o botón corta** un "Llevame a…" en curso.

### La guía (para no perderse)

- **"Estás en":** siempre visible. Muestra el piso ("Primer piso", o "En la escalera") y el lugar ("Pasillo de entrada", "Cruce").
- **Carteles en 3D** en cada cruce con 3 o más tramos, colgados del techo del lado por el que se llega (`signsAt`).
- **Panel "Plano y Llevame a…":**
  - **Escritorio (≥ 900 px):** columna al costado.
  - **Celular:** hoja que sube desde abajo, con el botón arriba a la derecha.
  - **Contenido:** pestañas por piso; plano del piso con "estás acá" (flecha que gira con la mirada); puertas con su nombre y escaleras con "↑/↓ piso".
  - **"Llevame a…":** las puertas visibles agrupadas por piso. Al elegir una, el visitante camina solo por la ruta más corta y se detiene frente a la puerta. En celular, la hoja se cierra.
- **Cerca de puertas:** cuando hay puertas visibles a menos de 900 u, la barra suma "Entrar a <nombre>" para las 2 más cercanas. Así se puede entrar con teclado o lector de pantalla sin apuntar en 3D.

### Puertas y decoraciones

- **Puertas:**
  - **Al apuntar una puerta** (mouse encima, o dedo apoyado más de 300 ms sin arrastrar): se agranda a 1,06× desde la base, la cartela con el nombre queda resaltada y el cursor pasa a mano (D-04). Si el objeto visual tiene estado `hover`, se usa ese dibujo.
  - **Al entrar:** la cámara se acerca a la puerta en 350 ms y navega a `/area/<slug>` (o `/deposito`), con View Transition si hay soporte (D-06). Con movimiento reducido navega directo.
- **Decoraciones** (pared, piso y techo, `museum-graph.md`): son dibujos planos sobre planos. Las paradas en el piso se ven de los dos lados. Las de pared y las apoyadas, solo de frente. Las colgadas del techo giran apenas hacia el visitante, para que nunca se vean de canto.
- **Dibujos animados (V-04):** en v1 el 3D muestra **el primer cuadro** (el `poster`, como con movimiento reducido). Las animaciones dentro del 3D quedan para después ("Fuera de alcance").

### Movimiento reducido (D-05)

Si el visitante eligió "Recorrer en 3D" con `prefers-reduced-motion`:

- Avanzar y doblar son **saltos** al punto siguiente, con un fundido de 150 ms, sin desplazamiento.
- "Llevame a…" salta a la puerta.
- Mirar alrededor con el mouse está apagado.
- No hay acercamiento al entrar a una sala.

### Museo vacío

- **Sin museo guardado** (`hall.museum` vacío): se usa `seedMuseum(áreas)` al vuelo, sin guardarlo, así siempre hay museo.
- **Sin áreas activas ni depósito:** el recorrido se ve igual y una cartela en `entry` dice "El museo se está armando. Volvé pronto.", con un link a la entrada (como hoy).

### Modo edición

Con sesión (draft mode, A-41'):

- **Puertas no visibles para el visitante** (MG-11): se ven, con la marca "no publicado" (la misma de `edit-mode.md` y `public-shared.md`).
- **Plano:** muestra los avisos de `validateMuseum` (área activa sin puerta, etc.).
- **"Editar el museo"** abre el editor de plano (`plan-editor.md`), solo en pantallas ≥ 1024 px (D-15).

## Dibujo (P5.T4)

- **Componente:** `MuseumView` (`src/components/museum/MuseumView/`), solo de cliente. Se carga con `next/dynamic` sin SSR y no bloquea la primera pintura. Adentro usa **three.js directo** (sin `@react-three/fiber`), en versión exacta (ADR-0001; antes de escribir código, consultar la documentación actual). La escena sale entera de datos del dominio, así que una capa de componentes React por encima no aporta y suma peso y trabajo por cuadro. React maneja solo la interfaz (barra, panel); el lienzo lo maneja un módulo `museum-renderer.ts` con `mount`/`update`/`dispose`. Importa de `three` solo lo que usa, para que el build deje afuera el resto.
- **Geometría:** sale de `museumGeometry` (dominio). Se arma **una malla por material** (acabado o rol): decenas de llamadas de dibujo, no cientos. Cada puerta y cada decoración es su propio plano, para poder apuntarla. Nada se recalcula al caminar: solo se mueve la cámara.
- **Texturas:** se piden según el uso:
  - acabados de hasta 1024 px;
  - puertas y decoraciones al tamaño de Payload más cercano a su tamaño máximo en pantalla.
  - Llevan mipmaps y filtro anisotrópico.
  - **Orden de carga:** primero las del piso donde arranca; las de otros pisos, cuando el navegador está libre o al acercarse a una escalera.
- **Luz:** sin luces calculadas (materiales planos), como en la demo: el volumen está en los dibujos. Hay niebla hacia el color de fondo del tema (`--color-wall`) a partir de 2200 u, para dar profundidad y ocultar el fin del dibujo (9000 u).
- **Cámara:**
  - Ojo a 250 u del piso.
  - Campo de visión: horizontal de ~81° en pantallas apaisadas; en pantallas verticales, vertical de hasta 80°.
  - Al subir una escalera mira un poco hacia arriba; al bajar, hacia abajo.
- **Eficiencia (pensada para celulares de gama baja):**
  - **Dibujar solo cuando algo cambia:** caminar, girar, mirar, una textura que terminó de cargar o un cambio de tamaño. Quieto, no se dibuja ningún cuadro, así no gasta batería ni calienta el teléfono. Con la pestaña oculta o el plano a la vista, se detiene del todo.
  - **Calidad en tres niveles**, elegidos solos. Se arranca en **medio** (alto en computadoras); en los primeros 3 s de movimiento se mide, y si va lento baja un nivel. Nunca sube sola en la misma visita.

    | Nivel | Densidad de píxeles | Texturas (lado máx.) | Anisotropía | Fin de la niebla | Antialias |
    | ----- | ------------------- | -------------------- | ----------- | ---------------- | --------- |
    | Alto  | hasta 2             | 1024                 | 4           | 9000             | sí        |
    | Medio | hasta 1,5           | 512                  | 2           | 7000             | no        |
    | Bajo  | 1                   | 256                  | 1           | 5000             | no        |

  - **Bajar de nivel** (pasar de alto a medio recrea el lienzo, porque el antialias se fija al crearlo; se hace en un momento quieto y sin perder la posición): si la mediana de 2 s cae bajo 45 fps, se baja un nivel. Si en **bajo** sigue bajo 25 fps, aparece una sugerencia (no se fuerza): "Tu dispositivo va lento: probá el plano".
  - **Memoria:** las texturas de un piso lejano (a más de un piso de distancia y sin escalera cerca) se liberan, y se vuelven a pedir al acercarse. Tope de memoria de texturas: 64 MB en el nivel bajo (`renderer.info.memory` y su suma por tamaño).
  - **Menos texturas sueltas:** puertas y decoraciones de un mismo piso se juntan en **atlas** (una imagen con varias), armados en el cliente al cargar. Así son pocas texturas y pocas llamadas de dibujo, y cada puerta sigue siendo su propio plano para poder apuntarla.
  - **Sin trabajo por cuadro en React:** la posición de la cámara vive en el módulo del lienzo. React se actualiza solo cuando cambia algo de la interfaz (piso, lugar, salidas, puertas cercanas), no 60 veces por segundo.
  - Si al medir no alcanza: texturas comprimidas para la GPU (KTX2/Basis), que necesitan un paso extra al subir los dibujos. Se decide con números, en un ADR.
- **Contexto WebGL perdido:** se muestra el plano. Si el contexto vuelve, se reconstruye la escena sin perder la posición.

## Plano alternativo (P5.T5)

- **Componente:** `MuseumPlan`, del servidor, en `src/components/museum/MuseumPlan/`. Dibuja `planOf(level)` de cada piso:
  - un SVG por piso, en pestañas hechas con links `#piso-<n>`, que funcionan sin JS;
  - cada puerta es un `<a href>` con su nombre;
  - las escaleras dicen a qué piso llevan;
  - debajo, una lista "Salas de este piso" con los mismos links, en orden de recorrido desde la entrada.
- **Orden del Tab:** pisos de arriba hacia abajo, y en cada piso, la lista.
- **Accesibilidad:** mientras el 3D está visible, el plano queda oculto a la vista pero no a los lectores de pantalla. El lienzo 3D es `aria-hidden` y su interfaz (barra, panel, "Entrar a …") son botones y links reales.

## Datos

`getMuseum()` → `loadMuseum` en `src/server/queries/museum.ts`, que reemplaza a `loadHall`:

- `findGlobal('hall', depth: 0)`: `museum`, `background` (para el color de la niebla y del plano) y `layoutVersion` (para el editor).
- `find('areas', where status = active)`, igual que hoy: `id`, `name`, `slug` y `door` (con estados).
- `findGlobal('storage')`: `enabled` y `door`.
- **Objetos visuales que usa el museo** (acabados, puertas, decoraciones), en una sola consulta `where id in […]`: solo `category`, `surface` y los tamaños de sus medios.
- **Resultado:** el grafo, más `visibleFixtures` (sin las puertas invisibles, R-14/R-16), más un mapa `visualId → { urls por tamaño, poster, hover }`. El cliente calcula la geometría con las mismas funciones del dominio; el servidor solo calcula el plano.

**Caché:** igual que la sala de hoy. Página cacheada con las etiquetas `hall`, `areas`, `storage`, `site`, `theme`, `visual:{id}` y `media:{id}`, compactadas con `compactTags` (`public-shared.md`).

**404:** nunca.

**Metadata:** la de `page-hall.md` (título "Sala principal").

## Rendimiento (presupuesto)

**Dispositivos de referencia:** la meta es que ande en la mayoría de los celulares en uso, no solo en los nuevos.

- **Gama baja Android:** un modelo de ~2020–2021 con 3–4 GB de RAM y GPU del tipo Adreno 610 o Mali-G52; por ejemplo, Galaxy A12/A13 o Moto G de esos años.
- **iPhone viejo con soporte:** iPhone 8 o SE (2.ª generación).
- **Gama media-alta:** el S25 del dueño, y una computadora.

| Qué                                             | Meta                                                                                                                        | Cómo se mide                                                          |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Primera pintura de `/museo` (plano, sin el 3D)  | dentro del presupuesto de la sala (< 1,5 MB, P2.T6)                                                                         | E2E de peso existente                                                 |
| JS del 3D (three.js + `MuseumView`), comprimido | ≤ 200 KB, en un fragmento aparte que solo pide `/museo`                                                                     | tamaño del fragmento en el build (CI)                                 |
| Texturas del piso de arranque                   | ≤ 1,5 MB en el nivel medio; ≤ 0,6 MB en el bajo                                                                             | E2E de peso con el seed                                               |
| Fluidez caminando                               | gama baja: ≥ 30 fps de mediana (nivel bajo); gama media-alta y computadora: ≥ 55 fps; ningún cuadro > 50 ms salvo al cargar | prueba manual en dispositivos + E2E con la CPU frenada 4× (ver abajo) |
| Llamadas de dibujo por cuadro                   | ≤ 40 con el seed                                                                                                            | `window.__museum` en modo prueba (E2E)                                |
| Memoria de texturas                             | ≤ 64 MB en el nivel bajo                                                                                                    | `window.__museum` en modo prueba (E2E)                                |
| Quieto                                          | 0 cuadros dibujados después de 1 s sin moverse                                                                              | `window.__museum.frames` (E2E)                                        |

Si una meta no se cumple al implementar, se documenta en el ADR con la medida real y la decisión. No se ajusta en silencio.

## Modo prueba (para tests)

Con `?prueba` (solo fuera de producción, o con sesión):

- se expone `window.__museum`, con la posición `{ edge, s, dir }`, el piso, `drawCalls`, `textureBytes`, `frames` (cuadros dibujados), `tier` (nivel de calidad) y un `ready`;
- `?nivel=bajo|medio|alto` fija el nivel de calidad (sin bajarlo solo), para probar cada uno;
- las animaciones de cámara son instantáneas.

Con `?fps`, además, el contador de cuadros queda a la vista.

## Criterios de aceptación

| ID       | Criterio (verificable)                                                                                                                                                                      | Test                                                                     |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| AC-mv-01 | Sin JavaScript, `/museo` muestra el plano con un `<a href>` por puerta visible (las áreas activas y el depósito habilitado) y nada de áreas `disabled`/`archived` (R-14/R-16).              | `tests/e2e/museum-plan.e2e.spec.ts`                                      |
| AC-mv-02 | `loadMuseum` como visitante devuelve solo puertas visibles y los objetos visuales que usan; como editor, también las invisibles, marcadas.                                                  | `tests/int/queries-museum.int.spec.ts`                                   |
| AC-mv-03 | Con `hall.museum` vacío, `/museo` muestra un museo generado con `seedMuseum` y una puerta por área activa.                                                                                  | `tests/int/queries-museum.int.spec.ts`                                   |
| AC-mv-04 | Con WebGL (Chromium del E2E), el 3D queda `ready` y arranca en `entry`, mirando a `entry.facing`.                                                                                           | `tests/e2e/museum-3d.e2e.spec.ts`                                        |
| AC-mv-05 | ↑ avanza sobre el tramo, ↓ invierte el sentido y en un cruce con varias salidas se detiene y muestra un botón por salida con su texto de cartel; ← → eligen.                                | `tests/e2e/museum-3d.e2e.spec.ts`                                        |
| AC-mv-06 | "Llevame a" una puerta de otro piso termina en ese piso, a 420 u de la puerta, y "Estás en" muestra el piso nuevo; tocar un botón durante el camino lo corta.                               | `tests/e2e/museum-3d.e2e.spec.ts`                                        |
| AC-mv-07 | "Entrar a <área>" aparece cerca de su puerta y lleva a `/area/<slug>`; el botón atrás vuelve a `/museo` frente a esa puerta.                                                                | `tests/e2e/museum-3d.e2e.spec.ts`                                        |
| AC-mv-08 | `/museo?desde=<slug>` arranca frente a la puerta de esa área; con un slug sin puerta visible, en `entry`.                                                                                   | `tests/e2e/museum-3d.e2e.spec.ts`                                        |
| AC-mv-09 | Clic en una puerta en 3D navega a su sala; apuntarla la resalta (D-04).                                                                                                                     | `tests/e2e/museum-3d.e2e.spec.ts`                                        |
| AC-mv-10 | Con `prefers-reduced-motion`, se muestra primero el plano; "Recorrer en 3D" abre el 3D y avanzar salta sin desplazamiento (D-05).                                                           | `tests/e2e/museum-3d.e2e.spec.ts` (`reducedMotion`)                      |
| AC-mv-11 | Sin WebGL (contexto bloqueado en la prueba), se ve el plano con el aviso y sin errores en consola.                                                                                          | `tests/e2e/museum-plan.e2e.spec.ts`                                      |
| AC-mv-12 | La lógica de la barra (salidas, "Entrar a …" de las 2 puertas más cercanas, texto de "Estás en") es pura y se prueba sin 3D.                                                                | `src/components/museum/MuseumView/walker.test.ts`                        |
| AC-mv-13 | Con el seed, en el recorrido de prueba: `drawCalls` ≤ 40, y con `?nivel=bajo`, `textureBytes` ≤ 64 MB.                                                                                      | `tests/e2e/museum-3d.e2e.spec.ts`                                        |
| AC-mv-14 | El fragmento JS del 3D no lo pide ninguna página salvo `/museo` y pesa ≤ 200 KB comprimido.                                                                                                 | `tests/e2e/budget.e2e.spec.ts` + paso de CI                              |
| AC-mv-17 | Quieto 1 s después de moverse, `frames` no aumenta; con la pestaña oculta tampoco.                                                                                                          | `tests/e2e/museum-3d.e2e.spec.ts`                                        |
| AC-mv-18 | La elección de nivel es pura: con medianas de 60, 40 y 20 fps decide quedarse, bajar un nivel y (en bajo) sugerir el plano; nunca sube sola.                                                | `src/components/museum/MuseumView/quality.test.ts`                       |
| AC-mv-19 | Con la CPU frenada 4× (Chromium del E2E, `?nivel=bajo`), avanzar por el recorrido de prueba da una mediana ≥ 30 fps. Es un control de regresión, no reemplaza la prueba en un celular real. | `tests/e2e/museum-perf.e2e.spec.ts`                                      |
| AC-mv-15 | En modo edición, una puerta de área deshabilitada se ve con la marca "no publicado" y el plano lista los avisos de `validateMuseum`.                                                        | `tests/e2e/plan-editor.e2e.spec.ts` (con sesión) + `MuseumPlan.test.tsx` |
| AC-mv-16 | Cambiar una puerta o un acabado en el editor (o activar un área) invalida `/museo`: la visita siguiente lo muestra.                                                                         | `tests/int/revalidate-museum.int.spec.ts`                                |

La prueba de fluidez en celulares reales es manual, en cada versión de preview de la fase. El dueño la hace en su S25, y en al menos un celular de gama baja de la lista (propio, prestado o de un servicio de prueba en dispositivos reales). Los resultados se anotan en `docs/implementation/museum.md`.

## Fuera de alcance

- **Animación de dibujos dentro del 3D:** WebP animado como textura, con `ImageDecoder` donde exista y póster donde no. Está anotado en `docs/todo.md`.
- **Paseo libre:** moverse sin rieles o con joystick.
- **Gráficos:** luces y sombras calculadas, reflejos, sonido ambiente.
- **El bichito** (`mascot.md`) y **el editor** (`plan-editor.md`).
- **La entrada y las salas de estantes:** no cambian.

## Decisiones del dueño (2026-12-11)

Aceptadas la 1 a la 4. La 5 se reemplazó: el dueño pidió que ande en **la mayor cantidad de celulares posible**, no solo en gama media-alta como el S25. De ahí salen los dispositivos de referencia, los niveles de calidad, dibujar solo cuando algo cambia, three.js sin fiber y metas más exigentes (200 KB, 40 llamadas de dibujo, ≥ 30 fps en gama baja).

### Propuestas originales

1. **El 3D aparece solo**, sobre el plano, cuando termina de cargar (no hay que apretar "Entrar"). La excepción es "reducir movimiento": ahí arranca en el plano.
2. **Volver de una sala te deja frente a su puerta** (`?desde=` y `sessionStorage`).
3. **"Entrar a …" en la barra** cerca de las puertas, además de tocar la puerta en 3D (accesibilidad y teclado).
4. **En v1, los dibujos animados se ven quietos en el 3D** (primer cuadro). Animarlos dentro del 3D queda para después.
5. **Presupuesto:** 300 KB de JS para el 3D y ≥ 50 fps en un celular tipo S25.
