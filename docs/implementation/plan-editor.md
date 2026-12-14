# Implementación: editor de plano del museo

> Tarea: P5.T6 · Spec: [`plan-editor.md`](../specs/plan-editor.md) · ADR: [0006](../adr/0006-sala-principal-3d-webgl.md)
> Patrones reusados: [`layout-save.md`](layout-save.md) (CAS + transacción), [`editor.md`](editor.md) (guarda, borrador local, teclado).

## Archivos

| Archivo                                                | Qué hace                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/server/museum/save-input.ts`                      | `parseMuseumInput(raw)`: sobre estricto `{ expectedVersion, graph }`, forma de `parseMuseumShape` **sin claves de más** (compara con lo que deja pasar zod tras un viaje por JSON, que además convierte `Infinity`/`NaN` en `null`) y topes `LIMITS`. Lanza `ActionError('INVALID_INPUT')`. |
| `src/server/museum/save-museum-graph.ts`               | `saveMuseumGraphCore`: transacción propia → CAS de `hall.layout_version` → `loadMuseumContext` + `validateMuseum` (errores → `MUSEUM_INVALID` con los `issues`) → `updateGlobal('hall', { museum })` con `req` → commit. `runSaveMuseumGraph` = parse + core. Nunca lanza.                  |
| `src/server/actions/museum.ts`                         | Acción `saveMuseumGraph`: `requireEditor` primero (A-50), core, y `updateTag('hall')` solo si guardó algo nuevo.                                                                                                                                                                            |
| `src/server/museum/edit-state.ts`                      | `loadMuseumEditState`: el museo del editor (o el provisorio, `generated`), versión, áreas no archivadas con slug, depósito y biblioteca de objetos visuales (puertas, decoraciones, cuadros, acabados) aunque el museo todavía no los use.                                                  |
| `src/components/editor/museum/reducer.ts`              | Reducer puro con historial (`domain/history.ts`). Un gesto = una entrada; `select` no. Gestos: cruces, tramos, cortar, escaleras, pisos, entrada, puertas, decoraciones, acabados, descartar, reemplazar, deshacer/rehacer. `forSave` cuenta las decoraciones sueltas.                      |
| `src/components/editor/museum/plan-geometry.ts`        | Geometría del plano sin React: dónde dibujar cada cosa, y al revés, la pared, el piso, el cruce o la lengüeta más cercana a un punto (proyección sobre segmentos). `nudgeSpot` para las flechas.                                                                                            |
| `src/components/editor/museum/draft.ts`                | Borrador local `edit:museum:v{n}` (leer, escribir, borrar, purgar los de otras versiones). Nunca lanza.                                                                                                                                                                                     |
| `src/components/editor/museum/PlanCanvas.tsx`          | El SVG del piso: huellas de `planOf`, piso de abajo tenue, lengüetas, puertas y decoraciones de la capa, marcas de problemas. Arrastres con pointer events; soltar desde la biblioteca con drag and drop (`DRAG_MIME`).                                                                     |
| `src/components/editor/museum/Sidebar.tsx`             | Biblioteca (con botones además del arrastre), Problemas (clic → selecciona) y Lista (árbol accesible).                                                                                                                                                                                      |
| `src/components/editor/museum/Inspector.tsx`           | Inspector por selección (campos numéricos), diálogos "Agregar a la pared…" (`PlaceDialog`) y "Unir" (`ConnectDialog`).                                                                                                                                                                      |
| `src/components/editor/museum/MuseumEditor.tsx`        | La pantalla: barra, tres columnas, validación en vivo, guardar (con confirmación si se descartan decoraciones), conflicto, borrador, teclado, vista previa 3D.                                                                                                                              |
| `src/components/admin/MuseumSummary/MuseumSummary.tsx` | Campo `ui` de la ficha de la Sala principal (AC-pe-16): resumen del museo (`museumSummary` de `domain/museum/names.ts`, leído del formulario con `useFormFields`) y "Editar en el museo" → `/editar/entrar?a=/museo`. El JSON `museum` queda de solo lectura.                               |
| `src/components/editor/museum/MuseumEditorEntry.tsx`   | Barra de `/museo` en modo edición con "Editar el museo" y Salir; D-15. El editor abierto queda en la URL (`?editor=plano`).                                                                                                                                                                 |

## Flujo

1. `/museo` con Draft Mode y sesión → `EditableMuseum` carga `loadMuseum` (para el museo de fondo) y `loadMuseumEditState`, y dibuja `LazyMuseumEditor` (de `EditorEntry`, `dynamic` sin SSR: el visitante no baja nada del editor).
2. La barra del layout (`EditStatusBar`) no se dibuja en `/museo` (como en las salas): la pone la página.
3. "Editar el museo" (≥ 1024 px) abre `MuseumEditor` encima, en pantalla entera.
4. Cada gesto despacha al reducer; `validateMuseum(graph, ctx)` corre en un `useMemo` (el plano despacha al soltar, no durante el arrastre).
5. Guardar → `saveMuseumGraph({ expectedVersion, graph })`:
   - `ok` → nueva versión, `markSaved` (lo suelto deja de contar), borra el borrador, `router.refresh()`;
   - `CONFLICT` → diálogo "Recargar el museo" (borra el borrador y recarga sin pasar por la guarda);
   - otro error → `role="alert"` en la barra.

## Dónde se aplica cada regla

| Regla    | Dónde                                                                                                                                                                                                                        |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A-50     | `saveMuseumGraph` llama a `requireEditor` antes que nada (AC-pe-06).                                                                                                                                                         |
| A-44'    | CAS `UPDATE hall SET layout_version = … WHERE COALESCE(layout_version,0) = $expected` en la transacción; si no matchea, `alreadySaved` (mismo grafo, comparado sin importar el orden de las claves) o `CONFLICT` (AC-pe-07). |
| MG-xx    | `validateMuseum` en el cliente (marca y bloquea Guardar) y otra vez en el servidor con el contexto de la base (AC-pe-05, AC-pe-08).                                                                                          |
| MG-01/02 | El reducer no deja salir de la grilla (`snap`) ni unir un lado ocupado (`connect` devuelve el mismo estado).                                                                                                                 |
| A-15'    | `updateTag('hall')` después del commit; el hook de `hall` no sube la versión otra vez (`context.museumSave`) ni valida de nuevo (`museumTrusted`).                                                                           |

## Depurar

- Logs: `[saveMuseumGraph] ok version=… nodes=… edges=… fixtures=… ms=…`, `conflict expected=… current=…`, `already-saved`, `error code=…`.
- **"Guardar" deshabilitado sin motivo visible:** mirar Problemas; un error de una pieza en otro piso se ve al cambiar de piso. El botón dice cuántos hay.
- **El 3D no aparece:** la vista previa solo se monta sin errores y con WebGL2; se rearma 700 ms después del último cambio (`key` = revisión).
- **Borrador que no se ofrece:** la clave lleva la versión; tras guardar en otra pestaña la versión cambia y el borrador viejo se borra con aviso.

## Trampas

- `hall.museum` es `jsonb`: Postgres reordena las claves. Para "¿es el mismo grafo?" se usa `sameJson` (`save-input.ts`), no `JSON.stringify`.
- La fila del global `hall` no existe hasta el primer guardado: `ensureHallRow` la crea antes del CAS (fuera de la transacción).
- Las rectas de `edgePath` tienen solo dos puntos: buscar "el punto más cercano" entre las muestras falla. `plan-geometry.ts` proyecta sobre cada segmento.
- El E2E (`tests/e2e/plan-editor.e2e.spec.ts`) corre en el proyecto serie `serial-plan`: guarda el museo que leen los demás specs, y al final lo vuelve a `null` (provisorio).
- **Vista 3D ↔ plano (AC-pe-17):** seleccionar en el plano mueve la cámara (prop `focus` de `MuseumView`); un clic en una puerta o decoración de la vista la selecciona (prop `onPick`: el renderer se crea con `pickDecor` y también señala decoraciones). Con `onPick`, "entrar" —el clic o el botón "Entrar a…"— selecciona en vez de navegar: `router.push` se saltearía la guarda de cambios sin guardar, que solo frena links.
- **La vista 3D mide `100dvh`** (en `/museo` ocupa la pantalla). Dentro de la caja de la vista previa (18rem, `overflow: hidden`) eso dejaba lo que mira la cámara fuera de la parte visible: `MuseumEditor.module.css` la ajusta a su caja (`.preview :global([data-museum-view])`).
- Los botones de caminar de la vista ("Avanzar", "Entrar a…") quedan encima de lo que mira la cámara; el E2E de AC-pe-17 manda el clic directo al lienzo.

## Pendiente

- Arrastrar la manija de una curva (`bend` se cambia en el inspector).
