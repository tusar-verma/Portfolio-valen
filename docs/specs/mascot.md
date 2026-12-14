# Spec: el bichito (`mascot`)

> Tarea(s): P5.T1 (spec), P5.T7 (escondites, F-14), P5.T8 (bichito) · Estado: **implementada** (P5.T8 y P5.T7, 2026-12-14; ver [`mascot.md`](../implementation/mascot.md))
> IDs cubiertos: D-07, D-08, D-09, D-10, D-11, D-05, D-15, F-14, A-50 · Decisión: [ADR-0006](../adr/0006-sala-principal-3d-webgl.md) (escondites del museo 3D)
> Relacionadas: `museum-graph.md` (escondites en el grafo), `museum-view.md` (cómo se ve en 3D), `plan-editor.md` (capa "Bichito"), `edit-mode.md` (escondites de las salas), `page-entrance.md`, `page-area.md`, `public-shared.md` (movimiento reducido)

## Comportamiento

El bichito es una mascota dibujada por la artista que **se asoma al azar** desde un escondite, **semi-escondido**, con un globo de texto que invita a clickear cosas ("¡¡clickeameee!!") y, si el visitante quiere, un sonido (D-07).

- **Dónde aparece:** en la **entrada**, en cada **sala de área** y en el **museo 3D**. Nunca en las páginas de obra, serie o depósito.
- **Cuándo:** cada `minDelay`–`maxDelay` segundos (al azar), con probabilidad `chance`, se asoma en un escondite **que el visitante está viendo en ese momento** (D-08). Si no hay ninguno a la vista, espera a la próxima vez.
- **Cómo se asoma:** desde el lado del escondite (izquierda, derecha o abajo): sale de a poco, con el estado `peek` del dibujo. Muestra una frase al azar en su globo (D-10) y se queda unos 6 s. Después vuelve a esconderse solo.
- **Al tocarlo o hacerle clic:** huye (estado `flee`) y no vuelve a aparecer por al menos 2 × `minDelay` (D-09). No navega a ningún lado: es decoración.
- **Sin repetir:** no usa dos veces seguidas el mismo escondite ni la misma frase (si hay más de uno o una).
- **Se apaga en estos casos:**
  - con `mascot.enabled` falso;
  - en una escena con `mascotEnabled` falso (entrada, sala principal o cada área, D-10);
  - en modo edición, salvo en la vista previa del editor de escondites;
  - con la pestaña oculta (el reloj se pausa).

### Sonido (D-11)

- Suena **solo después de la primera interacción** del visitante con la página: clic, toque o tecla. Antes de eso, el bichito aparece igual, con su globo y sin sonido.
- **Botón de silencio:** está siempre visible mientras haya bichito en la página, en la esquina de `MuseumNav`. Alterna entre "Silenciar al bichito" y "Activar sonido del bichito". Se recuerda en `localStorage` (`museo:bichito-silencio`) y vale para todo el sitio.
- **Qué sonido:** cada aparición reproduce uno al azar de `mascot.sounds`, si hay. Si no hay sonidos cargados, el botón no se muestra.

### Movimiento reducido (D-05)

- El bichito no se desliza: aparece y se va con un fundido de 150 ms.
- Su dibujo usa el póster (primer cuadro) del estado.
- El globo y el sonido no cambian.

### Accesibilidad

El bichito es **decoración**: `aria-hidden`, fuera del orden del Tab, y su globo no se anuncia. No esconde información ni lleva a ningún lado, así que no hace falta llegar a él con teclado. El botón de silencio sí es un `<button>` real, con nombre y `aria-pressed`.

## Escondites

### En escenas 2D (entrada y salas de áreas)

Siguen siendo los de hoy: `mascotSpots: [{ x%, y%, side }]` en `entrance` y en cada área. El punto es **dónde se apoya el borde por el que se asoma**.

- **Escondite visible:** el que tiene su punto dentro del área visible de la escena. En el celular, el paneo deja parte afuera. Se mide con `IntersectionObserver` sobre un marcador de 1 px en cada escondite.
- **Tamaño:** el bichito mide `mascot.size` (% del ancho de la escena, 4–20, por defecto 8).

### En el museo 3D

Los escondites del museo viven **en el grafo** (`museum-graph.md`, campo nuevo `mascotSpots`). El campo `hall.mascotSpots` deja de usarse y se borra con `hallPlacement` al cerrar la fase.

```ts
interface MuseumMascotSpot {
  id: string
  at: WallSpot // museum-graph.md: en una pared de tramo o de cruce
  height: number // u desde el piso hasta el punto de apoyo (0–500)
  side: 'left' | 'right' | 'bottom' // desde dónde sale, visto de frente a la pared
}
```

- **Regla MG-16 (error):** el escondite está en una pared que existe (no en escaleras) y no queda **dentro** de una puerta. Sí puede estar al borde de una puerta o de un cuadro: asomarse desde atrás de un marco es la gracia.
- **Cómo se dibuja:** el bichito **no** es una textura del 3D. Es un elemento HTML encima del lienzo, ubicado proyectando el punto 3D a la pantalla en cada cuadro en que la cámara se mueve. Así:
  - su dibujo animado (WebP o APNG) se ve **animado** aunque el 3D muestre pósters (`museum-view.md`);
  - el globo es texto real;
  - el clic es un clic normal;
  - no suma texturas ni llamadas de dibujo.
- **Tamaño en 3D:** el de un objeto de 160 u de ancho a esa distancia, con un mínimo de 48 px y un máximo de 30 % del ancho de la pantalla.
- **Escondite visible en 3D:** el punto debe cumplir todo esto:
  - está dentro del cuadro de la cámara;
  - a menos de 1800 u;
  - la pared mira hacia el visitante (ángulo < 75°);
  - un rayo desde la cámara llega sin chocar otra pared antes. Ese rayo se lanza contra las mallas de paredes que ya existen, solo al evaluar (no en cada cuadro).
  - Si el visitante se mueve y el escondite deja de cumplir esto mientras el bichito está asomado, se esconde antes de tiempo.

## Planificador (`src/domain/mascot.ts`, P5.T8, TDD)

Es puro, con el azar (`rng`) y el reloj (`now`) inyectados. Lo usan los tres lugares: entrada, salas y museo.

```ts
interface MascotConfig {
  minDelay: number
  maxDelay: number
  chance: number
  phrases: string[]
  showMs: number
  fleeCooldownFactor: number
}
type MascotState =
  | { kind: 'waiting'; until: number; lastSpot?: string; lastPhrase?: number }
  | { kind: 'showing'; spot: string; phrase: number; until: number }
  | { kind: 'fleeing'; until: number; lastSpot: string; lastPhrase: number }
function nextMascotState(
  state: MascotState,
  event: MascotEvent,
  cfg: MascotConfig,
  rng: () => number,
): MascotState
type MascotEvent =
  | { type: 'tick'; now: number; visibleSpots: string[] }
  | { type: 'click'; now: number }
  | { type: 'spotHidden'; now: number; spot: string }
```

- **`waiting` → `showing`:** cuando `now ≥ until`, si sale `chance` y hay escondites visibles (sin repetir el último si hay otro). Si no, vuelve a `waiting` con una espera nueva.
- **`showing` → `waiting`:** al terminar `showMs` (6000).
- **`showing` → `fleeing`:** con `click`. La espera siguiente es de al menos `minDelay × fleeCooldownFactor` (2).
- **`showing` → `waiting` antes de tiempo:** con `spotHidden` de su escondite.
- **Configuración inválida** (`minDelay > maxDelay`, `chance` fuera de 0–1, sin frases): se corrige al cargar, con los valores por defecto del global. Nunca se cuelga.

El componente `Mascot` (`src/components/museum/Mascot/`) solo conecta el planificador con el reloj (`setTimeout`, nunca un bucle por cuadro), la lista de escondites visibles y el dibujo.

## Editor de escondites (F-14, P5.T7)

- **Salas de áreas:** el modo edición (`edit-mode.md`) suma la herramienta **"Escondites"** en la barra. Con ella:
  - los estantes quedan quietos;
  - los escondites se ven como marcadores con una flecha que indica el lado;
  - clic en un lugar vacío agrega uno; se arrastra para moverlo; Supr lo borra; el panel elige el lado;
  - con flechas se mueve 1 %, y con Shift, 5 %.
  - **Guardado:** se guarda con `saveAreaLayout`, que suma `mascotSpots` a su entrada (esquema estricto, máximo 12 por sala) y mueve `layoutVersion` como cualquier cambio de la sala. **"Probar"** hace asomar al bichito en el escondite seleccionado.
- **Museo 3D:** el editor de plano (`plan-editor.md`) suma la capa **"Bichito"**:
  - los escondites se agregan arrastrando "Escondite" de la biblioteca a una pared, igual que una decoración;
  - el inspector tiene la altura, el lado y "Probar", que lleva la cámara de la vista 3D frente al escondite y lo hace asomar;
  - se guardan con `saveMuseumGraph` (máximo 40).
- **Entrada:** el editor de la escena de entrada (`entrance-editor.md`, P5.T10) suma la misma herramienta "Escondites" que las salas y los guarda con `saveEntranceScene` (máximo 12).

## Datos

- **Global `mascot`:** se agregan:
  - `size` (4–20 % del ancho de la escena; por defecto 8);
  - `sounds: [{ file → audio }]`, hasta 5.
  - Lo que ya existe queda igual: `visual`, `phrases`, `minDelay`, `maxDelay`, `chance` y `enabled`.
- **Colección nueva `audio`** (P5.T8, resuelve la deuda UP-M6):
  - archivo subido a R2 por el mismo plugin de almacenamiento que `media`;
  - solo `audio/mpeg` y `audio/wav`, hasta 2 MB;
  - sin procesamiento de imágenes; `read: anyone`.
  - Se borra el campo muerto `VisualObjects.audio`, con su migración.
- **Estados del dibujo del bichito:** el objeto visual `mascot` usa `idle`, `peek` y `flee`. Si falta `peek`, usa `idle`; si falta `flee`, se esconde como al terminar, sin dibujo aparte. Esto avisa en el admin pero no bloquea.
- **Caché:** las páginas con bichito suman la etiqueta `mascot`, y `visual:{id}` del objeto visual del bichito.

## Criterios de aceptación

| ID        | Criterio (verificable)                                                                                                                                                          | Test                                                                                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-mas-01 | D-08: con `rng` y reloj fijos, el planificador espera entre `minDelay` y `maxDelay`, y se asoma solo si sale `chance` y hay escondites visibles; sin visibles, espera de nuevo. | `src/domain/mascot.test.ts`                                                                                                                                                              |
| AC-mas-02 | D-10: no repite escondite ni frase dos veces seguidas cuando hay alternativa; con uno solo, lo repite.                                                                          | `mascot.test.ts`                                                                                                                                                                         |
| AC-mas-03 | D-09: un clic mientras se muestra pasa a `fleeing`; la próxima aparición es después de `minDelay × 2` como mínimo.                                                              | `mascot.test.ts`                                                                                                                                                                         |
| AC-mas-04 | `spotHidden` de su escondite lo esconde antes de tiempo; una configuración inválida se corrige y no lanza.                                                                      | `mascot.test.ts`                                                                                                                                                                         |
| AC-mas-05 | D-11: con temporizadores simulados, el sonido no suena antes de la primera interacción y suena después; con silencio activo no suena; el silencio persiste al recargar.         | `src/components/museum/Mascot/Mascot.test.tsx`                                                                                                                                           |
| AC-mas-06 | D-10: con `mascotEnabled` falso en un área, o con `mascot.enabled` falso, no se monta; en modo edición tampoco, salvo "Probar".                                                 | `Mascot.test.tsx`                                                                                                                                                                        |
| AC-mas-07 | 2D: en el celular, un escondite fuera del área visible por el paneo no se elige; al desplazar la escena hasta él, sí.                                                           | `tests/e2e/mascot.e2e.spec.ts` (mobile)                                                                                                                                                  |
| AC-mas-08 | 3D: un escondite detrás de una pared (el rayo choca) o de espaldas no se elige; uno de frente a 1000 u, sí; al alejarse a más de 1800 u mientras está asomado, se esconde.      | `src/components/museum/MuseumView/mascot-visibility.test.ts` + `tests/e2e/mascot.e2e.spec.ts`                                                                                            |
| AC-mas-09 | Clic en el bichito: huye y no navega (la URL no cambia).                                                                                                                        | `tests/e2e/mascot.e2e.spec.ts`                                                                                                                                                           |
| AC-mas-10 | D-05: con `prefers-reduced-motion`, aparece con fundido (sin desplazamiento) y con el póster del estado.                                                                        | `Mascot.test.tsx`                                                                                                                                                                        |
| AC-mas-11 | F-14 (salas): agregar, mover, cambiar de lado y borrar escondites, guardar → el área los tiene; más de 12 → `INVALID_INPUT`; guardar escondites sube `layoutVersion`.           | `tests/int/layout-save.int.spec.ts` + `src/components/editor/SpotsLayer/SpotsLayer.test.tsx`                                                                                             |
| AC-mas-12 | F-14 (museo): MG-16, con un escondite dentro de una puerta o en una escalera → error; al borde de la puerta → válido; se guardan con `saveMuseumGraph`.                         | `src/domain/museum/fixtures.test.ts` + `tests/int/save-museum-graph.int.spec.ts` + `src/components/editor/museum/reducer.test.ts` + `src/components/editor/museum/MuseumEditor.test.tsx` |
| AC-mas-13 | La colección `audio` acepta MP3 y WAV de hasta 2 MB y rechaza otros tipos o tamaños; `VisualObjects.audio` ya no existe.                                                        | `tests/int/audio.int.spec.ts`                                                                                                                                                            |
| AC-mas-14 | El bichito no recibe foco con Tab y es `aria-hidden`; el botón de silencio es un `<button>` con `aria-pressed`.                                                                 | `Mascot.test.tsx`                                                                                                                                                                        |
| AC-mas-15 | El bichito en 3D no agrega llamadas de dibujo (`drawCalls` igual con y sin bichito) y no dibuja cuadros mientras la cámara está quieta.                                         | `tests/e2e/museum-3d.e2e.spec.ts`                                                                                                                                                        |

## Fuera de alcance

- **Que se mueva por el museo:** caminar por los pasillos o seguir al visitante.
- **Más de un bichito a la vez, o uno distinto por sala.**
- **Frases que dependan de la sala:** por ejemplo "¡mirá las esculturas!". Se puede agregar después con frases por escena.

## Decisiones del dueño (2026-12-12)

Aceptadas todas. Sobre la 4: el editor de la escena de entrada **se agrega a la Fase 5** (P5.T10, spec `entrance-editor.md`), con sus escondites.

### Propuestas originales

1. **En el museo 3D, el bichito es HTML encima del 3D** y no una textura. Así se ve animado, su globo es texto real y no suma peso al 3D. La contra es que no lo tapa algo que pase por delante, pero solo se asoma desde escondites visibles y se esconde si deja de verse.
2. **Colección nueva `audio`** para los sonidos, en lugar de aceptar audio en `media`. Así `media` sigue siendo solo de imágenes, con su procesamiento. Se borra el campo muerto `VisualObjects.audio`.
3. **El bichito es decoración para lectores de pantalla y teclado** (`aria-hidden`, sin foco). El botón de silencio sí es accesible.
4. **Escondites de la entrada en el admin.** El editor de escenas 2D sobre el sitio, que en el plan original era P5.T2 (`saveEntranceScene`), quedó afuera al rearmar la fase con ADR-0006. ¿Lo agregamos a la Fase 5, lo pasamos a la Fase 6 o alcanza con el admin?
5. **Tiempos:** 6 s asomado, y después de huir, al menos el doble de la espera mínima antes de volver.
