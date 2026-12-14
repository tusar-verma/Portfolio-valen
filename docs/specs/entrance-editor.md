# Spec: editor de la escena de entrada (`entrance-editor`)

> Tarea(s): P5.T1 (spec), P5.T10 (editor), P5.T7 (escondites de la entrada) · Estado: **implementada** (2026-12-14, ver [`entrance-editor.md`](../implementation/entrance-editor.md))
> IDs cubiertos: F-13 (para la entrada), F-14, A-30, A-40, A-41, A-41', A-42, A-43, A-44', A-50, D-01, D-15, D-05 · ADR: [0004](../adr/0004-escena-anclada-por-la-base.md) (base), [0005](../adr/0005-escenas-fijas.md) (escena fija)
> Relacionadas: `page-entrance.md` (cómo se ve), `edit-mode.md` (barra, historial, borrador local, guarda), `layout-save.md` (patrón de guardado), `mascot.md` (escondites)

## Comportamiento

La artista acomoda la **fachada del museo** (`/`) sobre el sitio real, con los mismos dibujos y el mismo `<Scene>` que ve el visitante (A-30, A-43). Puede hacer esto:

- **Objetos:** moverlos y cambiarles el tamaño (posición y ancho en % del lienzo, anclados por la base, ADR-0004), agregarlos desde la biblioteca de objetos visuales, duplicarlos, quitarlos y cambiarles el dibujo.
- **Orden y capas:** pasar un objeto de capa, traerlo adelante o llevarlo atrás dentro de su capa, y agregar, quitar o reordenar capas.
- **Links:** elegir a dónde lleva cada objeto (la puerta del museo, como mínimo).
- **Proporción y margen:** elegir la proporción de la escena (16:9, 4:3, 3:2 o 1:1) y el **margen** que los objetos pueden pasar más allá del borde (ver "Límites de la escena").
- **Bichito:** marcar sus escondites y prenderlo o apagarlo en la entrada (`mascot.md`).
- **Edición:** deshacer, rehacer, guardar todo junto o nada, y descartar.

### Entrar y salir

- **Desde el admin:** en la ficha del global `entrance`, el botón **"Editar en el museo"** lleva a `/editar/entrar?a=/`, como en las áreas (A-41'). Es un `<a href>` sin prefetch.
- **Al entrar:** `/` muestra la barra de edición (`EditBar`: `Modo edición · Entrada` · Deshacer · Rehacer · Guardar · Descartar · Ver como visitante · Vista celular · Abrir en el admin · Salir).
- **Pantallas chicas (D-15):** por debajo de 1024 px, "Editá desde una computadora".
- **"Salir":** pasa por la guarda de cambios sin guardar.

### Pantalla

- **Lienzo:** la escena se dibuja con `<Scene>` al ancho disponible, con su proporción. Encima va una capa de edición con contornos y manijas. Los links de la escena **no navegan** en el editor: se interceptan en captura, como en las salas.
- **Panel de capas** (izquierda):
  - las capas de adelante hacia atrás, cada una con sus objetos en orden de `z`;
  - es la lista accesible de todo lo que hay;
  - "Agregar capa" y "Quitar capa" (solo si está vacía);
  - las flechas ↑/↓ del panel cambian la profundidad;
  - un ojo oculta una capa **solo en el editor**, para poder tocar lo que está detrás.
- **Inspector** (derecha), con lo seleccionado:
  - X, Y de la base y ancho (%, con decimales);
  - capa;
  - "Traer adelante" y "Llevar atrás";
  - dibujo: otro objeto visual, con buscador;
  - link;
  - "Duplicar" y "Quitar".
- **Biblioteca:** los objetos visuales no archivados de las categorías `door`, `decoration`, `frame` y `background`, con miniatura y buscador. Al arrastrar uno al lienzo, se agrega en la capa seleccionada, con un ancho del 12 % y la base donde se suelta.
- **"Vista celular":** muestra la escena como la ve un celular (al alto de una pantalla de 390 × 844, con el paneo), en un marco al costado. Sirve para revisar qué queda a la vista al entrar y que la puerta no quede cortada. Se puede editar en las dos vistas a la vez.

### Gestos

| Gesto                                  | Resultado                                                                   |
| -------------------------------------- | --------------------------------------------------------------------------- |
| Clic en un objeto                      | Lo selecciona (el de más adelante bajo el puntero; Alt+clic, el de atrás)   |
| Arrastrar un objeto                    | Lo mueve (x, y de la base)                                                  |
| Arrastrar la manija de una esquina     | Cambia el ancho; el alto sigue la proporción del dibujo; la base queda fija |
| Arrastrar el fondo vacío               | Deselecciona                                                                |
| Flechas · Shift+flechas                | Mueve 0,5 % · 2 %                                                           |
| Alt+← / Alt+→                          | Achica / agranda el ancho 0,5 %                                             |
| `[` / `]`                              | Llevar atrás / traer adelante dentro de la capa                             |
| Ctrl/Cmd+D · Supr                      | Duplicar · quitar                                                           |
| Ctrl/Cmd+Z · Shift+Z · Ctrl+Y · Ctrl+S | Deshacer · rehacer · rehacer · guardar                                      |
| Esc                                    | Deselecciona, o cancela el gesto en curso                                   |

**Guías:**

- **Al arrastrar:** el objeto se pega a los bordes y al centro de la escena, y a la base de otros objetos (por ejemplo, el suelo de la fachada). Hay guías de 0,5 %; con Shift apretado no se pega.
- **Todo sin arrastrar:** cada gesto tiene alternativa con teclado o con los campos del inspector (WCAG 2.5.7). La región viva anuncia cada cambio ("Puerta del museo: x 42 %, base 90 %").

### Links

El inspector ofrece un selector con estas opciones:

- **Sin link.**
- **Entrar al museo** (`/museo`).
- **Una sala:** cada área activa, `/area/<slug>`.
- **El depósito** (`/deposito`), si está habilitado.
- **"Otra dirección del sitio…":** un campo de texto que acepta solo caminos internos que empiezan con `/`, como hoy (`page-entrance.md`).

Un link a un área que después se deshabilita no se borra: el visitante ve el objeto sin link, porque esa página da 404 (R-16). El editor lo marca con un aviso.

### Escondites del bichito

La herramienta **"Escondites"** de la barra es la misma que en las salas (`mascot.md`):

- los objetos quedan quietos;
- clic en un lugar vacío agrega un escondite;
- se arrastra para moverlo; Supr lo borra; el inspector elige el lado;
- "Probar" hace asomar al bichito;
- hay un interruptor "Bichito en la entrada" (`mascotEnabled`).

### Límites de la escena

Los objetos **no pueden salirse** de la escena (decisión del dueño, 2026-12-12):

- **Al arrastrar o redimensionar**, el objeto se frena contra el borde: no se puede soltar afuera. Lo mismo con flechas y con los campos del inspector, que recortan el valor al límite.
- **Margen configurable:** `scene.bleed` (0–20 % del ancho de la escena, por defecto 0) deja que los objetos pasen ese tanto más allá de cada borde, por ejemplo para cortar un árbol en el costado. Se cambia en el panel de la escena (con nada seleccionado) o en el admin. El editor muestra el borde real y, si hay margen, una línea punteada con el límite.
- **Al achicar el margen**, los objetos que quedan afuera se marcan con ES-02 (no se mueven solos) y "Meter adentro" los corre lo justo hasta el límite.
- **Lo que se dibuja fuera del borde** de la escena no se ve para el visitante: `<Scene>` recorta en su borde (como hoy).

### Problemas

`validateEntranceScene` (`src/domain/scene.ts`, pura, TDD) corre con cada cambio. Igual que en el editor de plano, se puede pasar por estados con errores mientras se edita, pero **no se puede guardar con errores**.

| Regla     | Qué exige                                                                                                                     | Clase |
| --------- | ----------------------------------------------------------------------------------------------------------------------------- | ----- |
| **ES-01** | Forma: proporción conocida, números finitos, ancho 1–100 %, hasta 8 capas, 60 objetos y 12 escondites.                        | error |
| **ES-02** | Cada objeto queda **entero dentro** de la escena más su margen (`scene.bleed`, ver "Límites de la escena").                   | error |
| **ES-03** | Los links son internos (`/…`), sin espacios ni protocolo.                                                                     | error |
| **ES-04** | Cada objeto visual existe y no está archivado (R-18).                                                                         | error |
| **ES-05** | Ningún objeto lleva a `/museo`: los visitantes no tienen cómo entrar. Se muestra la cartela de respaldo (`page-entrance.md`). | aviso |
| **ES-06** | Un link a un área no activa, o al depósito deshabilitado (el objeto se verá sin link).                                        | aviso |
| **ES-07** | Un objeto con link queda fuera del área que se ve al entrar en el celular (Vista celular).                                    | aviso |

## Guardar: `saveEntranceScene`

Es el mismo patrón que `saveAreaLayout` y `saveMuseumGraph`. La acción va en `src/server/actions/entrance.ts` y la lógica en `src/server/entrance/save-entrance-scene.ts`.

```ts
interface SaveEntranceSceneInput {
  expectedVersion: number
  scene: {
    aspect: '16/9' | '4/3' | '3/2' | '1/1'
    bleed: number // 0–20, margen fuera del borde
    layers: {
      depth: number
      objects: {
        visual: number
        x: number
        y: number
        width: number
        z: number
        link: string | null
      }[]
    }[]
  }
  mascotSpots: { x: number; y: number; side: 'left' | 'right' | 'bottom' }[]
  mascotEnabled: boolean
}
type SaveEntranceResult =
  | {
      ok: true
      layoutVersion: number
      alreadySaved: boolean
      state: EntranceEditState
      warnings: SceneIssue[]
    }
  | {
      ok: false
      code: 'UNAUTHORIZED' | 'INVALID_INPUT' | 'CONFLICT' | 'SCENE_INVALID' | 'INTERNAL'
      message: string
      details?: Record<string, unknown>
    }
```

Los pasos:

1. `requireEditor()` primero (A-50).
2. Validación de forma con zod estricto, más los topes.
3. Transacción, con el compare-and-swap **sobre un `layoutVersion` nuevo en `entrance`**: un campo entero de solo lectura en el admin, más su migración (P5.T10).
4. Se leen las áreas, el depósito y los objetos visuales referidos, con `req`.
5. `validateEntranceScene`; si hay errores, `SCENE_INVALID` con sus `issues`.
6. `updateGlobal('entrance', …, req)`.
7. Commit y, después, `updateTag('entrance')`.

**Conflicto:** con la misma escena ya guardada → `alreadySaved`; con otra → `CONFLICT`.

**Logs:**

- `[saveEntranceScene] ok version=3 layers=3 objects=11 ms=22`
- `[saveEntranceScene] conflict expected=2 current=4`

**El admin también mueve la versión.** La entrada se sigue pudiendo editar en el admin. Un hook `beforeChange` de `entrance` incrementa `layoutVersion` cuando cambian `scene`, `mascotSpots` o `mascotEnabled` y el cambio **no** viene de la acción (`context.entranceSave !== true`). Así, un cambio en el admin con el editor abierto da conflicto en vez de pisarse (igual que `bumpLayoutVersion` en los estantes).

## Datos del editor

`loadEntranceEditState()`, sin caché (draft mode). Trae:

- la escena con sus objetos visuales (estados y medios), `mascotSpots`, `mascotEnabled` y `layoutVersion`;
- para el selector de links: las áreas no archivadas (`id`, `name`, `slug`, `status`) y `storage.enabled`;
- la biblioteca: objetos visuales de las categorías permitidas, no archivados.

**Historial y borrador:** con `src/domain/history.ts`, una entrada por gesto, hasta 100. Borrador local en `edit:entrance:v{layoutVersion}`. La guarda de cambios sin guardar es la misma de `edit-mode.md`.

**La escena de la sala principal (`hall.scene`)** deja de usarse con el museo 3D (ADR-0006). Se borra junto con `hallPlacement` al cerrar la fase. Este editor es solo para la entrada.

## Criterios de aceptación

| ID       | Criterio (verificable)                                                                                                                                                                                   | Test                                                                                                |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| AC-ee-01 | `validateEntranceScene`: ES-01 a ES-04 dan errores con su referencia; con `bleed = 0`, un objeto que toca el borde es válido y uno que se pasa 0,1 % no; con `bleed = 5`, uno que se pasa 4 % es válido. | `src/domain/scene.test.ts`                                                                          |
| AC-ee-02 | ES-05/06/07 son avisos: sin link a `/museo`, link a un área deshabilitada, y link fuera de lo visible en el celular (con la proporción y un alto de 844 px).                                             | `scene.test.ts`                                                                                     |
| AC-ee-03 | El reducer: mover, redimensionar con la base fija, cambiar de capa, traer adelante y llevar atrás, duplicar, quitar, agregar y quitar capas y escondites; cada gesto es una entrada del historial.       | `src/components/editor/entrance/reducer.test.ts`                                                    |
| AC-ee-04 | Al arrastrar, el objeto se pega al centro y a la base de otro objeto dentro de 0,5 %; con Shift, no.                                                                                                     | `src/domain/scene.test.ts`                                                                          |
| AC-ee-05 | A-50: `saveEntranceScene` sin sesión → `UNAUTHORIZED` sin leer nada.                                                                                                                                     | `src/server/actions/entrance.test.ts`                                                               |
| AC-ee-06 | A-44': versión vieja con otra escena → `CONFLICT`; con la misma escena → `alreadySaved`; guardar desde el admin sube `layoutVersion`, y guardar solo la descripción de otro global no.                   | `save-entrance-scene.int.spec.ts`                                                                   |
| AC-ee-07 | Con errores → `SCENE_INVALID` y `entrance` queda igual (rollback); una clave de más o un número no finito → `INVALID_INPUT`.                                                                             | `save-entrance-scene.int.spec.ts`                                                                   |
| AC-ee-08 | Guardar invalida `/` (`updateTag('entrance')`): el visitante siguiente ve la escena nueva.                                                                                                               | `save-entrance-scene.int.spec.ts` + `tests/e2e/entrance-editor.e2e.spec.ts`                         |
| AC-ee-09 | E2E: entrar desde el admin, mover la puerta del museo, agrandarla, cambiar su link a una sala, guardar y salir → como visitante, la puerta está en su lugar nuevo y lleva a esa sala.                    | `tests/e2e/entrance-editor.e2e.spec.ts` + `src/components/admin/EditInMuseum/EditInMuseum.test.tsx` |
| AC-ee-10 | E2E: con Guardar deshabilitado por un error, el panel lo lista; corregirlo lo habilita.                                                                                                                  | `entrance-editor.e2e.spec.ts` + `EntranceEditor.test.tsx`                                           |
| AC-ee-11 | Los clics en links de la escena no navegan dentro del editor; "Ver como visitante" muestra la escena sin manijas y con los cambios sin guardar.                                                          | `entrance-editor.e2e.spec.ts`                                                                       |
| AC-ee-12 | Todo se puede hacer con teclado (panel de capas, flechas, inspector) y la región viva lo anuncia.                                                                                                        | `src/components/editor/entrance/EntranceEditor.test.tsx`                                            |
| AC-ee-13 | Borrador local: recargar con cambios ofrece "Recuperar"; D-15: a 900 px no abre el editor.                                                                                                               | `entrance-editor.e2e.spec.ts`                                                                       |
| AC-ee-14 | F-14: escondites agregados en la entrada se guardan (hasta 12) y el bichito se asoma en ellos con "Probar".                                                                                              | `entrance-editor.e2e.spec.ts`                                                                       |
| AC-ee-15 | Límites: arrastrar, redimensionar, flechas y campos nunca dejan un objeto fuera de la escena más su margen; achicar el margen marca los que quedan afuera y "Meter adentro" los corre al límite.         | `src/components/editor/entrance/reducer.test.ts` + `entrance-editor.e2e.spec.ts`                    |

## Fuera de alcance

- **Más de una cosa a la vez:** selección múltiple y alinear o distribuir varios objetos.
- **Volver al parallax:** ADR-0005 sigue valiendo (escena fija).
- **Links externos** (redes, contacto): siguen fuera de v1 (`page-entrance.md`).
- **Editar los dibujos:** se cambian en el admin (F-11).

## Decisiones del dueño (2026-12-12)

Aceptadas la 2 a la 5. La 1 cambia: los objetos **no pueden salirse** de la escena; un **margen configurable** (`scene.bleed`, por defecto 0) permite pasarse un poco del borde cuando hace falta. Ver "Límites de la escena".

### Propuestas originales

1. **Los objetos pueden sobresalir** del lienzo mientras una parte quede adentro (por ejemplo, un árbol cortado en el borde).
2. **Links con selector:** museo, salas, depósito, o "otra dirección del sitio" (solo internas, como hoy).
3. **"Vista celular" al costado**, editable, con un aviso si un objeto con link queda fuera de lo que se ve al entrar en el celular.
4. **La entrada se sigue pudiendo editar en el admin.** Eso mueve la versión, así que un cambio en el admin con el editor abierto da conflicto en vez de pisarse.
5. **La biblioteca ofrece puertas, decoraciones, marcos y fondos.** Los estantes y el bichito no se ponen en la entrada.
