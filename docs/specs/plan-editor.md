# Spec: editor de plano del museo (`plan-editor`)

> Tarea(s): P5.T1 (spec), P5.T6 (editor), P5.T3 (datos: categoría `surface`, campo `hall.museum`) · Estado: **implementada** (2026-12-14; desvíos en [implementación](../implementation/plan-editor.md#pendiente))
> IDs cubiertos: F-10, F-13, A-31, A-40, A-41, A-41', A-42, A-44', A-50, D-15, R-14, R-15, R-18 · Decisión: [ADR-0006](../adr/0006-sala-principal-3d-webgl.md)
> Relacionadas: `museum-graph.md` (modelo, reglas MG-xx, lo que se calcula), `museum-view.md` (el visor que se reusa como vista previa), `edit-mode.md` (patrones del editor de salas: barra, historial, borrador local, guarda), `layout-save.md` (patrón de guardado con compare-and-swap)

## Comportamiento

La artista arma el museo entero **sin código**, en el sitio real, con los dibujos que ve el público (A-43). En el editor de plano:

- **Forma:** agrega pisos, cruces y tramos (rectos, curvos y escaleras), y los mueve, une, corta y borra.
- **Contenido:** cuelga las puertas de las áreas y la del depósito, ubica decoraciones en paredes, piso y techo, y elige acabados.
- **Al lado:** ve el resultado en 3D mientras edita.
- **Antes de guardar:** el editor le dice qué está mal y dónde (reglas MG-xx). Después guarda todo junto o nada, y puede deshacer, rehacer y descartar.

### Entrar y salir

Igual que el editor de salas (A-41'), se entra desde el admin con **"Editar en el museo"** → `/editar/entrar?a=/museo`. La ficha del global `hall` suma ese botón. En `/museo` con sesión aparece la barra de edición (`EditBar`) con el botón **"Editar el museo"**, que abre el editor en la misma página.

- **Solo en pantallas ≥ 1024 px (D-15).** En pantallas más chicas: "Editá desde una computadora".
- **"Salir"** pasa por la guarda de cambios sin guardar, como en `edit-mode.md`.

### Pantalla

```
┌ EditBar: Museo · Deshacer · Rehacer · Guardar · Descartar · Ver como visitante · Abrir en el admin · Salir ┐
├──────────────┬──────────────────────────────────────────┬────────────────────┤
│ Biblioteca   │  Plano (vista desde arriba)              │  Vista 3D          │
│  Piezas      │  [Primer piso][Planta baja][Subsuelo][+] │  (MuseumView en    │
│  Puertas     │  capa: Paredes · Piso · Techo            │   modo vista previa│
│  Decoraciones│                                          │   sigue la         │
│  Acabados    │   grilla de 100 u, zoom y desplazamiento │   selección)       │
│              │                                          ├────────────────────┤
│ Problemas (3)│                                          │  Inspector de lo   │
│ Lista        │                                          │  seleccionado      │
└──────────────┴──────────────────────────────────────────┴────────────────────┘
```

- **Plano:** un SVG por piso. Se ve cada pieza con su huella de 720 u. El piso de abajo aparece tenue debajo, para alinear escaleras.
  - **Zoom:** con la rueda del mouse, o con `+`/`−`.
  - **Desplazamiento:** arrastrando el fondo o con la barra espaciadora apretada.
  - **"Encuadrar"** ajusta la vista al piso entero.
- **Capa** (Paredes, Piso o Techo): elige qué decoraciones se ven y se pueden tocar en el plano. Las puertas están siempre en la capa Paredes.
- **Vista 3D:** usa el mismo `MuseumView` del público, con lo que se está editando (sin guardar), en modo vista previa:
  - la cámara va a lo que se selecciona en el plano;
  - un clic en una puerta o decoración en 3D la selecciona en el plano;
  - "Recorrer desde acá" deja caminar con los controles del visitante.
  - Se puede agrandar a pantalla completa ("Ver como visitante").
- **Lista:** un árbol con todo el museo (pisos → cruces y tramos → lo que tienen). Se maneja con teclado y es la alternativa accesible al plano (ver "Teclado y accesibilidad").

### Piezas (forma del museo)

| Gesto                                                                                    | Resultado                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Arrastrar "Cruce" de la biblioteca al plano                                              | Cruce nuevo en ese piso, en el punto de la grilla más cercano                                                                                                                                                                   |
| Arrastrar un cruce                                                                       | Lo mueve, con ajuste a la grilla de 100. Sus tramos lo siguen: los rectos que dejan de estar alineados pasan a **curva** y avisan ("El pasillo pasó a curva")                                                                   |
| Arrastrar desde la **lengüeta** de un lado libre de un cruce hasta el lado libre de otro | Une los dos: **recto** si están alineados y se miran, **curva** si no                                                                                                                                                           |
| Soltar la lengüeta en un lugar vacío                                                     | Crea un cruce ahí y lo une                                                                                                                                                                                                      |
| Arrastrar la **manija** del medio de una curva                                           | Cambia qué tan abierta es (`bend` 0,3–1)                                                                                                                                                                                        |
| "Escalera ↑" o "Escalera ↓" en el inspector de un cruce, eligiendo un lado libre         | Crea un cruce en el piso de arriba o de abajo, a 1500 u en esa dirección (recorrido válido), unido con una escalera. Si ese piso no existe, lo crea. El cruce nuevo solo se mueve a lo largo de la escalera mientras siga unido |
| "Cortar" en un tramo recto o curvo                                                       | Pone un cruce en el medio (lo divide en dos tramos). Así se agrega un cruce en T a un pasillo existente                                                                                                                         |
| Supr sobre un tramo                                                                      | Lo borra. Lo que tenía colgado va a **"Sin ubicar"**                                                                                                                                                                            |
| Supr sobre un cruce                                                                      | Lo borra con sus tramos. Lo que tenían colgado va a "Sin ubicar". Si era la entrada, se pide elegir otra antes de guardar (MG-07)                                                                                               |
| Pestaña "+" de pisos                                                                     | "Agregar piso arriba" o "Agregar piso abajo" (−2…3). Un piso se renombra en el inspector y solo se borra si está vacío                                                                                                          |

- **Recto ↔ curva:** el inspector de un tramo permite cambiar entre recto y curva cuando el resultado es válido. Ahí también se le pone nombre.
- **Entrada:** el inspector de un cruce tiene "Es la entrada" y hacia dónde mira el visitante al llegar. En el plano, la entrada lleva un marcador.

### Puertas, decoraciones y acabados

- **Biblioteca → Puertas:**
  - **Contenido:** una tarjeta por área sin puerta en el museo, con su estado (`active`, `disabled`; las `archived` no aparecen), más el depósito.
  - **Avisos:** las áreas `active` sin puerta llevan aviso (MG-10).
  - **Colgar una puerta:** se arrastra la tarjeta a una pared del plano, en la capa Paredes. Las paredes válidas se resaltan al arrastrar y la puerta se ajusta a lo largo de la pared. Si cae donde no entra o pisa a otra, queda marcada en rojo, con el problema en la lista.
- **Biblioteca → Decoraciones:** los objetos visuales `decoration` y `frame`, con su dibujo y un buscador. Se arrastran al plano según la capa:
  - **Paredes:** a una pared (`mount: wall`).
  - **Piso:** al piso. El inspector elige si va **parada** o **apoyada**.
  - **Techo:** al techo. El inspector elige si va **colgada** o **pegada**.
  - El tamaño inicial sale del dibujo, con un ancho por defecto de 150 u.
- **Inspector de una puerta o decoración:** con campos numéricos que reemplazan al arrastre:
  - posición (`along`/`offset` o `dx`/`dz`), ancho y rotación;
  - altura de la base (pared) y cuánto cuelga (techo);
  - el dibujo (otro objeto visual de la misma categoría);
  - "Quitar": una puerta vuelve a la biblioteca y una decoración se borra (se puede deshacer).
  - Sobre el plano: arrastrar mueve; las flechas mueven 10 u, y con Shift, 50 u.
- **Acabados:**
  - **De todo el museo:** con nada seleccionado, el inspector muestra los acabados del museo (pared, piso, techo y alfombra).
  - **De una pieza:** con un cruce o tramo seleccionado, "Acabados de esta pieza" tiene, por cada superficie, "Como el museo" o un acabado propio.
  - **Biblioteca → Acabados:** lista los objetos visuales `surface` por tipo. Arrastrar uno sobre una pieza del plano se lo asigna.
- **"Sin ubicar":** una bandeja en la biblioteca con lo que quedó suelto al borrar piezas. Se vuelve a colgar arrastrando. Al guardar:
  - las puertas sueltas siguen apareciendo en la biblioteca, porque son de su área;
  - las decoraciones sueltas se descartan, con aviso antes de guardar.

### Problemas (validación en vivo)

- **Cuándo se valida:** `validateMuseum` corre con cada cambio, después de soltar el gesto y no en cada píxel.
- **Cómo se muestra:** cada problema se marca sobre el plano (borde rojo para errores, ámbar para avisos) y aparece en **Problemas**, con su texto en español. Un clic en la lista selecciona la pieza y centra el plano.
- **Estados intermedios:** se permiten estados inválidos mientras se edita. Por ejemplo, dos pasillos que se cruzan mientras se arrastra un cruce. Lo que no se puede hacer es **Guardar con errores**: el botón queda deshabilitado con "Hay 3 problemas para resolver". Los avisos no bloquean.
- **Lo que no se puede ni producir:** lo que rompe la forma de los datos se impide desde el gesto. Por ejemplo, salir de la grilla o poner dos tramos en un mismo lado (MG-01, MG-02).

### Historial, borrador y guarda (como `edit-mode.md`)

- **Historial:** con `src/domain/history.ts`, una entrada por gesto (al soltar, o por botón), hasta 100. Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z y Ctrl+Y.
- **"Descartar"** vuelve a lo guardado, como un paso que se puede deshacer.
- **"Volver al museo inicial":** reemplaza todo por `seedMuseum(áreas)`, con confirmación. También se puede deshacer.
- **Borrador local:** se guarda en `localStorage` con la clave `edit:museum:v{layoutVersion}`, con un retardo de ~500 ms. Al volver con la misma versión: "Tenés cambios sin guardar de {hora}. Recuperar · Descartar". Los borradores de otra versión se borran con aviso.
- **Guarda de cambios sin guardar:** links internos, `beforeunload` y "Salir", con el mismo diálogo (`Guardar y seguir` · `Salir sin guardar` · `Cancelar`).

### Teclado y accesibilidad

Todo lo que se hace arrastrando tiene alternativa sin arrastre (WCAG 2.5.7):

| Tecla                         | Acción                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------- |
| Tab / Shift+Tab               | recorre la **Lista** (y el plano sigue la selección)                             |
| Enter / Espacio               | selecciona                                                                       |
| Flechas                       | mueve el cruce 100 u, o la puerta o decoración 10 u (Shift: 50 u)                |
| Supr / Retroceso              | borra lo seleccionado                                                            |
| C                             | "Cortar" el tramo seleccionado                                                   |
| U                             | "Unir": con un cruce seleccionado, pide el lado y el cruce destino en un diálogo |
| Ctrl/Cmd+Z · Shift+Z · Ctrl+Y | deshacer · rehacer · rehacer                                                     |
| Ctrl/Cmd+S                    | guardar                                                                          |
| Esc                           | deselecciona o cancela el gesto en curso                                         |

- **Inspector:** tiene campos numéricos para todo (posición, ancho, `bend`, alturas, rotación).
- **"Agregar a la pared…":** el inspector de una puerta suelta tiene este botón, que abre un diálogo para elegir tramo, lado y posición. Lo mismo para las decoraciones.
- **Anuncios:** la región viva anuncia cada cambio ("Cruce movido a x 1200, z −2600", "Pasillo unido entre Cruce y Fondo") y cada problema nuevo.
- **Movimiento reducido (D-05):** sin animaciones del editor. La vista 3D salta en lugar de volar a la selección.

## Guardar: `saveMuseumGraph`

Es el mismo patrón que `saveAreaLayout` (`layout-save.md`), sobre el global `hall`. La acción va en `src/server/actions/museum.ts` y la lógica en `src/server/museum/save-museum-graph.ts` (`saveMuseumGraphCore`), que se prueba con la Local API.

```ts
interface SaveMuseumGraphInput {
  expectedVersion: number // hall.layoutVersion con la que se cargó o guardó
  graph: MuseumGraph // museum-graph.md
}
type SaveMuseumGraphResult =
  | {
      ok: true
      layoutVersion: number
      alreadySaved: boolean
      state: MuseumEditState
      warnings: MuseumIssue[]
    }
  | { ok: false; code: SaveMuseumErrorCode; message: string; details?: Record<string, unknown> }
type SaveMuseumErrorCode =
  'UNAUTHORIZED' | 'INVALID_INPUT' | 'CONFLICT' | 'MUSEUM_INVALID' | 'INTERNAL'
```

```
saveMuseumGraph(input)
  1. user = await requireEditor()                          // A-50: primero
  2. parsed = parseMuseumInput(input)                      // zod estricto + topes → INVALID_INPUT
  3. result = await saveMuseumGraphCore({ payload, user, input: parsed })
  4. if (result.ok && !result.alreadySaved) updateTag('hall')   // después del commit
  5. return result

saveMuseumGraphCore
  a. req + initTransaction (context: museumSave, disableRevalidate)
  b. CAS sobre la fila del global hall (SQL en la conexión de la transacción):
       UPDATE hall SET layout_version = layout_version + 1 WHERE layout_version = $expected RETURNING …
     0 filas → camino de CONFLICT (igual que layout-save: si lo guardado ya es igual → alreadySaved)
  c. ctx = áreas (id, status), storage.enabled y los objetos visuales referidos (category, surface.kind), con req
  d. issues = validateMuseum(graph, ctx); errores → DomainError('MUSEUM_INVALID', { issues })
  e. payload.updateGlobal('hall', { museum: graph }, req, context.museumSave)   // el hook del campo no revalida dos veces
  f. commitTransaction; state = loadMuseumEditState(); ok con warnings
  catch → killTransaction → código del DomainError o INTERNAL
```

- **Lo que se guarda:** el grafo **entero** reemplaza `hall.museum`. No hay diff por pieza, porque el documento es chico (hasta 60 cruces, 80 tramos y 250 cosas).
- **`CONFLICT`:** "El museo cambió mientras lo editabas (otra pestaña o el admin). Recargá para ver la versión actual". Ofrece `Recargar` y `Copiar mis cambios`, que guarda el JSON en el portapapeles como respaldo.
- **Qué mueve `hall.layoutVersion` además de esta acción:**
  - borrar un área (`hardDeleteArea`), que saca su puerta (AC-mg-16);
  - guardar `hall.museum` por la Local API.
  - **No lo mueven:** cambiar el estado de un área ni editar un objeto visual. No cambian el grafo; la visibilidad y los dibujos se resuelven al leer.
- **Admin:** el campo `museum` es de solo lectura en el admin, con un resumen ("3 pisos, 8 cruces, 7 tramos, 9 puertas, 14 decoraciones") y el botón "Editar en el museo". No se edita el JSON a mano (decisión 1 de `museum-graph.md`).
- **Logs:**
  - éxito: `[saveMuseumGraph] ok version=8 nodes=8 edges=7 fixtures=23 ms=41`
  - conflicto: `[saveMuseumGraph] conflict expected=7 current=9`
  - museo inválido: `[saveMuseumGraph] error code=MUSEUM_INVALID issues=2`
  - sin sesión: `[auth] unauthorized action=saveMuseumGraph`

## Datos del editor

`loadMuseumEditState()` va en `src/server/museum/edit-state.ts`, sin caché (draft mode, como `loadAreaEditState`). Devuelve:

- `museum` (o `seedMuseum` si está vacío, marcado como "sin guardar") y `layoutVersion`;
- **todas** las áreas no archivadas (`id`, `name`, `slug`, `status`, `door`) y el depósito;
- los objetos visuales `door`, `decoration`, `frame` y `surface` no archivados para la biblioteca (`id`, `name`, `category`, `surface`, miniatura y tamaños).

**Datos nuevos (P5.T3):**

- categoría `surface` en `visual-objects`, con un grupo `surface { kind: wall | floor | ceiling | runner, repeat: número de u }`;
- campo `hall.museum` (JSON, con `validate` que llama al dominio, AC-mg-17);
- la migración correspondiente;
- R-18: el panel de usos de un objeto visual cuenta también sus usos en `hall.museum` (acabados, decoraciones y puertas), y archivarlo o borrarlo avisa igual que hoy.

## Reglas aplicadas

- **A-50:** la acción llama primero a `requireEditor()`.
- **A-44':** compare-and-swap sobre `hall.layoutVersion`.
- **A-42:** se guarda todo o nada.
- **MG-01…MG-15** (`museum-graph.md`): se validan en vivo en el cliente y de nuevo en el servidor antes de escribir. El servidor es el que manda.
- **R-14/R-16:** las puertas de áreas no activas se cuelgan igual, se ven marcadas en el editor y el visitante no las ve.
- **R-15:** borrar un área saca su puerta.
- **R-18:** cuenta los usos en el museo.
- **D-15:** el editor solo funciona en pantallas ≥ 1024 px.

## Criterios de aceptación

| ID       | Criterio (verificable)                                                                                                                                                                                          | Test                                                                                               |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| AC-pe-01 | El reducer del editor es puro: agregar, mover, unir, cortar y borrar cruces y tramos, colgar y mover puertas y decoraciones, y asignar acabados dan el grafo esperado; cada gesto es una entrada del historial. | `src/components/editor/museum/reducer.test.ts`                                                     |
| AC-pe-02 | Mover un cruce que deja un pasillo recto desalineado lo pasa a curva; unir dos cruces alineados que se miran crea un recto, y si no, una curva.                                                                 | `reducer.test.ts`                                                                                  |
| AC-pe-03 | "Escalera ↑" desde un cruce de planta baja crea el primer piso si no existe, un cruce a 1500 u y una escalera válida (MG-05).                                                                                   | `reducer.test.ts`                                                                                  |
| AC-pe-04 | Borrar un tramo con una puerta y un cuadro los manda a "Sin ubicar"; guardar descarta el cuadro (con aviso) y la puerta vuelve a la biblioteca.                                                                 | `reducer.test.ts` + `tests/e2e/plan-editor.e2e.spec.ts`                                            |
| AC-pe-05 | Con errores de `validateMuseum`, Guardar está deshabilitado y Problemas los lista; con solo avisos, se puede guardar.                                                                                           | `src/components/editor/museum/MuseumEditor.test.tsx`                                               |
| AC-pe-06 | A-50: `saveMuseumGraph` sin sesión → `UNAUTHORIZED` sin leer nada.                                                                                                                                              | `tests/int/save-museum-graph.int.spec.ts` + `src/server/actions/museum.test.ts`                    |
| AC-pe-07 | A-44': con `expectedVersion` vieja y un grafo distinto → `CONFLICT` sin escribir; con el mismo grafo ya guardado → `alreadySaved`.                                                                              | `save-museum-graph.int.spec.ts`                                                                    |
| AC-pe-08 | Un grafo con un error MG (por ejemplo, superposición) → `MUSEUM_INVALID` con sus `issues`, y `hall` queda igual (rollback del CAS).                                                                             | `save-museum-graph.int.spec.ts`                                                                    |
| AC-pe-09 | Una forma inválida (clave de más, número no finito, más de 60 cruces) → `INVALID_INPUT`.                                                                                                                        | `save-museum-graph.int.spec.ts` + `src/server/museum/save-input.test.ts`                           |
| AC-pe-10 | Guardar con éxito sube `layoutVersion`, invalida `/museo` (`updateTag('hall')`), y el visitante siguiente ve la puerta nueva.                                                                                   | `save-museum-graph.int.spec.ts` + `plan-editor.e2e.spec.ts`                                        |
| AC-pe-11 | E2E: entrar desde el admin, agregar un cruce, unirlo, colgar la puerta de un área, guardar y salir → como visitante, "Llevame a" esa área llega a su puerta.                                                    | `tests/e2e/plan-editor.e2e.spec.ts`                                                                |
| AC-pe-12 | E2E: dos pestañas editan el museo; la segunda en guardar recibe el diálogo de conflicto.                                                                                                                        | `plan-editor.e2e.spec.ts` + `MuseumEditor.test.tsx`                                                |
| AC-pe-13 | Todo gesto del plano se puede hacer solo con teclado (Lista, flechas, "Unir", "Agregar a la pared…") y la región viva lo anuncia.                                                                               | `MuseumEditor.test.tsx` + `plan-editor.e2e.spec.ts`                                                |
| AC-pe-14 | Borrador local: con cambios, recargar ofrece "Recuperar"; un borrador de otra versión se descarta con aviso.                                                                                                    | `plan-editor.e2e.spec.ts` + `src/components/editor/museum/draft.test.ts` + `MuseumEditor.test.tsx` |
| AC-pe-15 | D-15: a 900 px de ancho, `/museo` en modo edición muestra "Editá desde una computadora" y no abre el editor.                                                                                                    | `plan-editor.e2e.spec.ts`                                                                          |
| AC-pe-16 | En el admin, `hall.museum` es de solo lectura, con resumen y botón "Editar en el museo"; R-18 lista los usos de un objeto visual en el museo.                                                                   | `tests/int/visual-usage-museum.int.spec.ts` + `tests/e2e/admin.e2e.spec.ts`                        |
| AC-pe-17 | Seleccionar una puerta en el plano lleva la cámara de la vista 3D frente a ella; un clic en una decoración en 3D la selecciona en el plano.                                                                     | `plan-editor.e2e.spec.ts`                                                                          |

## Fuera de alcance

- **Más de una cosa a la vez:** selección múltiple, mover grupos y copiar y pegar piezas.
- **Arrastrar dentro de la vista 3D:** ahí solo se selecciona y se recorre. Se ubica en el plano, o con flechas y campos.
- **Medidas por pieza:** ancho o alto distintos por pieza (`museum-graph.md`).
- **Dos personas a la vez:** edición simultánea en vivo. Hay compare-and-swap y aviso de conflicto.
- **Plantillas de museo:** solo existe "Volver al museo inicial".
- **El bichito:** sus escondites en el museo son de `mascot.md` (P5.T7).

## Decisiones a confirmar con el dueño

1. **Se puede pasar por estados inválidos mientras se edita** (por ejemplo, arrastrando un cruce por encima de otro pasillo), pero **no se puede guardar con errores**. El editor de salas, en cambio, rechaza cada movimiento inválido. Acá eso sería muy incómodo, porque armar un museo pasa por estados intermedios.
2. **Las escaleras se crean desde un cruce** ("Escalera ↑/↓"). El cruce del otro piso se crea solo a 1500 u y después se acomoda.
3. **Se ubica en el plano**; la vista 3D sirve para ver, seleccionar y recorrer. Arrastrar dentro del 3D queda para después.
4. **Lo colgado en una pieza que se borra va a "Sin ubicar"** en vez de perderse. Al guardar, las decoraciones sueltas se descartan (con aviso) y las puertas vuelven a la biblioteca.
5. **El campo del museo es de solo lectura en el admin**: se edita solo desde el editor.
