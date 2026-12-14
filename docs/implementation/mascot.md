# Implementación: el bichito (P5.T8)

> Spec: [`mascot.md`](../specs/mascot.md) · IDs: D-07..D-11, D-05, F-14 · Tareas: P5.T8 (bichito), P5.T7 (editor de escondites del museo, las salas y la entrada).

## Archivos

| Archivo                                                       | Qué hace                                                                                                                                                                                        |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/domain/mascot.ts`                                        | Planificador puro (`nextMascotState`, `initialMascotState`, `normalizeMascotConfig`), con el azar y la hora inyectados. 100 % de cobertura.                                                     |
| `src/server/queries/mascot.ts`                                | `loadMascot(payload, place)`: global `mascot` + escondites de la entrada o de un área (`place`), o solo el global para el museo 3D. `data: null` si está apagado o le falta el dibujo.          |
| `src/components/museum/Mascot/Mascot.tsx`                     | Cliente: conecta el planificador con un `setTimeout` (pausado con la pestaña oculta), los escondites visibles, el dibujo (`peek`/`flee`, póster con movimiento reducido), el globo y el sonido. |
| `src/components/museum/Mascot/MascotSlot.tsx`                 | Servidor, con su propia caché (`mascot`, `entrance` o `area:{id}`, el objeto visual y sus medios). Lo montan la entrada (`SceneStage` → capa `mascot` de `Scene`) y las salas (`AreaRoom`).     |
| `src/components/museum/MuseumView/mascot-visibility.ts`       | 3D: ¿se ve un escondite? Tiene que estar en cuadro, a menos de 1800 u, con la pared de frente (< 75°) y sin otra pared en el medio. Además, el tamaño en px.                                    |
| `src/collections/Audio.ts` · `src/hooks/audio/assertAudio.ts` | Colección `audio`: MP3 y WAV de hasta 2 MB (se valida también en el servidor), en el mismo almacenamiento que `media`, con el prefijo `audio`.                                                  |
| `src/globals/Mascot.ts`                                       | Suma `size` (4–20 %) y `sounds` (hasta 5, `audio`).                                                                                                                                             |
| `src/migrations/20261213_141804_mascot_audio.ts`              | Tablas `audio` y `mascot_sounds`, columna `mascot.size`; borra `visual_objects.audio_id` (deuda UP-M6).                                                                                         |

## Flujo

- **2D (entrada y salas):**
  1. `MascotSlot` lee el global y los escondites.
  2. `Mascot` pone un marcador de 1 px por escondite y los observa con `IntersectionObserver`. Así, en el celular, solo cuentan los escondites que el paneo deja a la vista.
  3. Un temporizador avisa al planificador en el momento en que vence la espera (`until`), no antes.
  4. Al asomarse, suena un sonido si ya hubo una interacción (`pointerdown` o `keydown`) y no está en silencio.
- **3D:**
  1. `/museo` carga `loadMascot({ kind: 'museum' })`, solo para el visitante.
  2. `MuseumView` toma los escondites del grafo (`wallAnchor` + altura).
  3. Mientras se camina, los esconde. Con la cámara quieta, después de dibujar el cuadro, proyecta cada escondite con `renderer.probe`, que lanza un rayo contra las paredes de los dos lados.
  4. Le pasa a `Mascot` qué escondites se ven (`visible`) y su posición en px (`positions`). Un escondite que deja de verse dispara `spotHidden`.
- **Silencio:** `localStorage` `museo:bichito-silencio`, para todo el sitio. El botón solo aparece si hay sonidos cargados.

## Desvíos respecto de la spec

- **El botón de silencio** es fijo, abajo a la derecha de la pantalla, y no está en la esquina de `MuseumNav`. Así funciona igual en la entrada, que no tiene navegación.
- **En 3D, el bichito no se reubica mientras se camina:** se esconde y se vuelve a evaluar al detenerse. Esto cumple "se esconde si deja de verse" sin proyectar en cada cuadro.
- **Los escondites de las escenas 2D** tienen un id por posición en la lista (`e0`, `e1`…). Alcanza para no repetir el último escondite.
- **"Probar"** (P5.T7) en el museo lleva la cámara de la vista previa frente al escondite (`focus` de `MuseumView`), pero no hace asomar al bichito; en las salas todavía no está.
- **Los escondites de las salas** no entran en el historial de deshacer ni en el borrador local: tienen su propio estado en `EditModeProvider` (`spots`). Cuentan como "cambios sin guardar", "Descartar" los vuelve a lo guardado y viajan con `saveAreaLayout` solo si cambiaron.
- **En el celular**, los casos de `mascot.e2e` que esperan al bichito sin panear son de escritorio (el escondite del mundo, x 88 %, queda fuera de la vista centrada); el celular lo cubre AC-mas-07, que panea hasta el escondite.

## Editor de escondites (P5.T7, F-14)

| Dónde    | Archivos                                                                                                                                                                                                                                                                          | Cómo se guarda                                                                                                                                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Museo 3D | capa **Bichito** del editor de plano: `src/components/editor/museum/` (acciones `addSpot`/`moveSpot`/`updateSpot`/`removeSpot` del reducer, marcadores en `PlanCanvas`, "+ Escondite del bichito" en la biblioteca, inspector con altura, lado, "Mover a otra pared…" y "Probar") | `saveMuseumGraph` (MG-16 lo valida `validateMuseum`; hasta 40)                                                                                   |
| Entrada  | herramienta **Escondites** del editor de la entrada (`src/components/editor/entrance/`), en el historial con el resto de la escena; interruptor "Bichito en la entrada"                                                                                                           | `saveEntranceScene` (todo junto; hasta 12, ES-01)                                                                                                |
| Salas    | herramienta **Escondites** de la barra (`EditBar`) + capa `src/components/editor/SpotsLayer/` dentro de la escena (`AreaRoom` prop `mascot`): clic agrega, arrastre mueve, flechas 1 % (Shift 5 %), Supr borra, panel con el lado. Los estantes quedan quietos (`locked`).        | `saveAreaLayout` con la clave opcional `mascotSpots` (estricta, hasta 12); sin la clave no se tocan. Sube `layoutVersion` como cualquier cambio. |

## Cómo depurar

- En el mundo de E2E se asoma a los 0,5–1 s con probabilidad 1 (`tests/helpers/world.ts`).
- En el sitio, para probar: en `/admin` → Ajustes → Bichito, poner espera mínima 1, máxima 2 y probabilidad 1. La entrada del seed trae dos escondites.
- `[data-mascot-shown="<id>"]` marca el escondite donde está asomado; `data-state` es `peek` o `flee`.

## Trampas

- **`pnpm dev` puede quedarse colgado** en la base local: el schema push borra `visual_objects.audio_id`, y si esa columna tiene datos, espera una confirmación en la consola. Confirmar ahí (ver CLAUDE.md, "Trampas conocidas").
- **En los tests de componente**, `window.localStorage` no existe con el Node de este proyecto. Usar `installMemoryStorage()` y `cleanup()` entre pruebas.
- **El bichito es HTML encima del lienzo:** no suma llamadas de dibujo ni cuadros (AC-mas-15).
