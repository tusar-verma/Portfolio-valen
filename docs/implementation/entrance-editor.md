# Implementación: editor de la escena de la entrada

> Tarea: P5.T10 (y los escondites de la entrada de P5.T7) · Spec: [`entrance-editor.md`](../specs/entrance-editor.md) · ADR: [0004](../adr/0004-escena-anclada-por-la-base.md), [0005](../adr/0005-escenas-fijas.md)
> Patrones reusados: [`plan-editor.md`](plan-editor.md) (CAS + transacción, borrador, pantalla entera), [`editor.md`](editor.md) (guarda, teclado).

## Archivos

| Archivo                                                  | Qué hace                                                                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/domain/scene.ts`                                    | Puro (100 % de cobertura): `validateEntranceScene` (ES-01…07), `sceneBounds` (escena + margen), `objectHeight`/`objectBox` (alto según la proporción del dibujo), `clampObject` (frena contra el borde), `snapMove`/`snapTargets` (guías de 0,5 %), `phoneVisibleRange` (lo que se ve al entrar en un celular de 390 × 844, centrado como `Scene.tsx`). |
| `src/fields/scene.ts`                                    | Campo `scene.bleed` (0–20, por defecto 0). `x` e `y` aceptan −20…120 y −40…140: con margen pueden pasar de 0–100 (el límite real lo controla ES-02).                                                                                                                                                                                                    |
| `src/globals/Entrance.ts`                                | `layoutVersion` (solo lectura), el hook `bumpEntranceVersion` y el botón "Editar en el museo" (`beforeDocumentControls` de `admin.components.elements`).                                                                                                                                                                                                |
| `src/hooks/entrance/entrance.ts`                         | `bumpEntranceVersion`: un cambio de `scene`, `mascotSpots` o `mascotEnabled` que no viene de la acción (`context.entranceSave`) sube la versión. Compara sin los `id` de filas ni relaciones pobladas (`sameEntranceValue`).                                                                                                                            |
| `src/migrations/20261214_031354_entrance_editor.ts`      | Columnas `entrance.scene_bleed`, `entrance.layout_version` y `hall.scene_bleed`.                                                                                                                                                                                                                                                                        |
| `src/server/entrance/save-input.ts`                      | Zod estricto (`parseEntranceInput`) y la forma sola de la escena (`parseEntranceDoc`, la usa el borrador local).                                                                                                                                                                                                                                        |
| `src/server/entrance/context.ts`                         | `loadSceneContext(payload, doc, req?)`: estado y proporción del `idle` de cada dibujo, áreas por slug, depósito.                                                                                                                                                                                                                                        |
| `src/server/entrance/edit-state.ts`                      | `loadEntranceEditState`: escena (`toEntranceDoc`), versión, áreas no archivadas, depósito, biblioteca (`door`, `decoration`, `frame`, `background`), dibujos resueltos y proporciones, problemas.                                                                                                                                                       |
| `src/server/entrance/save-entrance-scene.ts`             | `saveEntranceSceneCore`: transacción → CAS de `entrance.layout_version` → contexto con `req` + `validateEntranceScene` (errores → `SCENE_INVALID` con `issues`) → `updateGlobal('entrance')` con escena, escondites e interruptor → commit. Nunca lanza.                                                                                                |
| `src/server/actions/entrance.ts`                         | Acción `saveEntranceScene`: `requireEditor` primero, core, `updateTag('entrance')` solo si guardó algo nuevo.                                                                                                                                                                                                                                           |
| `src/components/editor/entrance/reducer.ts`              | Reducer puro con historial: mover, redimensionar (base y borde izquierdo fijos), link, dibujo, capa, adelante/atrás, duplicar, quitar, agregar, capas, proporción, margen, "Meter adentro", escondites, interruptor, descartar, deshacer/rehacer.                                                                                                       |
| `src/components/editor/entrance/SceneCanvas.tsx`         | El lienzo: dibuja con `AnimatedObject` (como el visitante), busca el objeto bajo el puntero por geometría (Alt: el de atrás), arrastre con guías, manija de tamaño, escondites, soltar desde la biblioteca. `readOnly` para "Ver como visitante" y la vista celular.                                                                                    |
| `src/components/editor/entrance/EntranceEditor.tsx`      | La pantalla: barra, capas, problemas, biblioteca, inspector, teclado, región viva, guardar, conflicto, borrador, vista celular.                                                                                                                                                                                                                         |
| `src/components/editor/entrance/EntranceEditorEntry.tsx` | D-15: por debajo de 1024 px, la barra con "Editá desde una computadora".                                                                                                                                                                                                                                                                                |
| `src/components/editor/entrance/draft.ts`                | Borrador local `edit:entrance:v{n}`.                                                                                                                                                                                                                                                                                                                    |
| `src/app/(frontend)/page.tsx`                            | Rama de Draft Mode: `EditableEntrance` (sin caché) con `LazyEntranceEditor` encima de la entrada.                                                                                                                                                                                                                                                       |

## Flujo

1. Admin → Ajustes → Entrada → **Editar en el museo** → `/editar/entrar?a=/` → `/` en Draft Mode.
2. `EditableEntrance` carga `loadEntranceEditState` y dibuja el editor en pantalla entera (la barra del layout no se dibuja en `/`).
3. Cada gesto despacha al reducer; `validateEntranceScene` corre en un `useMemo` con el contexto del estado (dibujos, áreas, depósito). El arrastre despacha al soltar.
4. Guardar → `saveEntranceScene({ expectedVersion, scene, mascotSpots, mascotEnabled })`:
   - `ok` → `markSaved` con lo que devolvió el servidor, versión nueva, borra el borrador;
   - `CONFLICT` → diálogo "Recargar la entrada";
   - `SCENE_INVALID` / `INVALID_INPUT` / `INTERNAL` → mensaje en la región de alerta.
5. El visitante siguiente ve la escena nueva (`updateTag('entrance')`).

## Dónde se aplica cada regla

| Regla                    | Dónde                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------- |
| ES-01 (forma, topes)     | `save-input.ts` (zod estricto, `INVALID_INPUT`) y `validateEntranceScene`           |
| ES-02 (adentro + margen) | `validateEntranceScene`; el editor frena con `clampObject` (reducer)                |
| ES-03…07                 | `validateEntranceScene` (cliente y servidor)                                        |
| A-44'                    | CAS en `save-entrance-scene.ts`; el admin sube la versión con `bumpEntranceVersion` |
| A-50                     | `requireEditor` en la acción; la página solo arma el editor con sesión              |
| AC-ee-11                 | Los objetos del lienzo no son links                                                 |

## Desvíos respecto de la spec

- **La vista celular** solo muestra (no se edita ahí); muestra la escena al alto de 390 × 844, a la mitad, centrada como al entrar.
- **El buscador del dibujo** del inspector es un selector con la biblioteca; el buscador está en la biblioteca.
- **"Probar"** en los escondites de la entrada no está: se prueba saliendo del editor (con `/admin` → Bichito en espera mínima y probabilidad 1).
- **El arrastre** usa el puntero sobre todo el lienzo (no cada objeto); el teclado y los campos cubren lo mismo (WCAG 2.5.7).
- **AC-ee-04** se prueba en `src/domain/scene.test.ts` (no hay `snap.test.ts`: el pegado es del dominio).

## Cómo depurar

- Logs: `[saveEntranceScene] ok version=… layers=… objects=… ms=…`, `conflict expected=… current=…`, `error code=…`; `[entrance] version-bump version=…` cuando el admin cambia la escena.
- Guardar deshabilitado: el panel **Problemas** dice cuál; los objetos con error tienen contorno punteado. Con objetos afuera, "Meter adentro" en el panel de la escena (nada seleccionado).

## Trampas

- **`y` es la base** (ADR 0004). Una escena vieja cargada con `y` como borde de arriba queda "fuera de la escena" (ES-02): "Meter adentro" la arregla. El mundo de E2E se pasó a base (`tests/helpers/world.ts`).
- El alto de un objeto depende de la proporción del `idle`; sin medidas en el medio, ES-02 solo controla el ancho y la base.
- La fila del global se crea si falta antes del CAS (`ensureEntranceRow`), fuera de la transacción.
- **Aviso conocido en `/`** (build de producción, sin arreglar): después de una visita en Draft Mode a un `/` viejo, el servidor puede loguear `Route "/": Next.js encountered uncached or runtime data during prerendering … Error revalidating the page in the background`. Aparece en la regeneración en segundo plano (probablemente `generateMetadata` → `getSiteMeta` corriendo con la cookie de Draft Mode). El visitante igual ve lo nuevo (lo comprueban los E2E). No se reprodujo con `revalidateTag` desde el admin seguido de una visita común. Pariente de los avisos "Unexpected cache miss" de [`editor.md`](editor.md#avisos-unexpected-cache-miss-after-cache-warming-phase-investigado).
