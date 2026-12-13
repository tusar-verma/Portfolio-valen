# Portfolio-museo — Documento de diseño

> Estado: **aprobado** · Fecha: 2026-12-03 · Plan de implementación: `docs/plan.md`
> Cambios posteriores a la revisión: ver §13.
> Este documento dice **qué** se construye y **por qué**. El **cómo**, paso a paso, va en el plan de implementación.

## 0. Cómo leer este documento

- Cada decisión tiene un ID estable: `D-xx` (producto), `A-xx` (arquitectura), `V-xx` (visual/animación). Las reglas de negocio verificables son `R-xx`. Los tests, commits y el código citan estos IDs (`// R-03`) para poder rastrear el porqué de algo al depurar.
- Cada decisión indica **Decidido por**: _usuario_ (lo pidió explícitamente) o _propuesta_ (llamada del diseñador, se puede revisar).
- "Él" / "el artista" = la persona dueña del portfolio, único editor. "Visitante" = público.
- Si el código y este documento se contradicen, el documento manda hasta que se actualice con una decisión nueva.

---

## 1. Intención

### 1.1 Qué es

Un portfolio artístico con forma de **museo interactivo**. Muestra obras de distintas disciplinas (dibujo, pintura, cerámica, escultura, …). Todo lo visual (puertas, estantes, fondos, el bichito) lo dibuja y anima el artista. El sitio arranca con dibujos provisorios que él reemplaza con el tiempo.

### 1.2 Por qué

- Para el artista: mostrar su obra con una identidad propia, no como una plantilla de galería, y poder hacerlo crecer **sin depender de un programador**.
- Para el desarrollador: aprender páginas animadas e interactivas, un CMS, autenticación para edición, y cómo hacer un sitio editable sin código, con herramientas valoradas en el mercado.

### 1.3 Objetivos

- **G-1.** Navegación de museo: entrada → sala principal con puertas → sala de un área con estantes → página de obra o serie.
- **G-2.** Todo objeto con el que se puede interactuar **se nota que es clickeable**.
- **G-3.** El artista crea, edita, reordena, archiva y borra áreas, obras, series, estantes y objetos visuales **sin tocar código**.
- **G-4.** El artista cambia cualquier dibujo o animación subiendo un archivo nuevo.
- **G-5.** Las herramientas son open source o gratuitas, con hosting de costo $0 en el uso esperado.
- **G-6.** El proyecto se termina: cada fase deja algo usable.

### 1.4 No-objetivos (v1)

- Recorrido 3D real (Three.js / React Three Fiber). Se puede sumar más adelante como "sala especial" (§11).
- Varios editores, roles o colaboración en tiempo real. Hay **un solo editor**.
- Venta, carrito o pagos.
- Más de un idioma. El sitio va en español; la estructura no debe impedir agregar idiomas después.
- Comentarios o cuentas de visitantes.

### 1.5 Anti-objetivos (sería un fracaso aunque "funcione")

- Que agregar un área, cambiar un estante o reemplazar una animación **requiera un deploy o tocar código**.
- Que un clic equivocado en el editor **destruya obra** sin confirmación explícita.
- Que la página tarde o pese tanto que el visitante se vaya antes de ver las obras (las imágenes enormes son el riesgo principal).
- Que en el celular el museo sea inusable o se reemplace por una lista genérica.
- Que lo que el artista ve mientras edita difiera de lo que ve el visitante.

---

## 2. Glosario (lenguaje del dominio)

| Término                    | Significado                                                                                                                                           | Nombre en código                  |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| **Área**                   | Disciplina artística. Es a la vez **sala** y **puerta**: los tres nombres son el mismo concepto. Se crea, deshabilita, archiva y borra dinámicamente. | `Area` / `areas`                  |
| **Sala principal**         | Escena con las puertas de todas las áreas activas.                                                                                                    | global `hall`                     |
| **Entrada**                | Landing: la fachada del museo. Un clic lleva a la sala principal.                                                                                     | global `entrance`                 |
| **Obra**                   | Pieza individual: ficha con datos + una o más imágenes. Pertenece a **una** área.                                                                     | `Work` / `works`                  |
| **Serie**                  | Grupo ordenado de obras, que pueden ser de distintas áreas.                                                                                           | `Series` / `series`               |
| **Estante**                | Lugar en la grilla de una sala. Contiene **una obra** (estante de obra) o **una serie** (estante de serie).                                           | `Shelf` / `shelves`               |
| **Texto del estante**      | Texto descriptivo pegado al estante.                                                                                                                  | `Shelf.text`                      |
| **Depósito**               | Vista pública opcional de obras archivadas.                                                                                                           | global `storage`                  |
| **Objeto visual**          | Cualquier cosa dibujada por el artista (puerta, tipo de estante, fondo, bichito, decoración), con sus **estados**.                                    | `VisualObject` / `visual-objects` |
| **Estado visual**          | Variante de un objeto visual: `idle` (reposo), `hover`, `active` (clic), y para el bichito `peek`, `flee`.                                            | `VisualObject.states[]`           |
| **Medio**                  | Archivo subido (imagen, animación, audio).                                                                                                            | `Media` / `media`                 |
| **Bichito**                | Mascota que se asoma en escondites al azar e invita a clickear.                                                                                       | global `mascot`                   |
| **Modo edición**           | Capa de edición sobre el sitio real, visible solo con la sesión iniciada.                                                                             | `EditMode`                        |
| **Publicar**               | Pasar de borrador a visible. Para obras y series implica ubicar un estante (R-01).                                                                    | —                                 |
| **Archivar**               | Borrado suave: deja de exhibirse, es recuperable.                                                                                                     | `status = 'archived'`             |
| **Borrar definitivamente** | Borrado duro, irreversible.                                                                                                                           | `hardDelete`                      |

---

## 3. Experiencia pública

### 3.1 Rutas

| Ruta                        | Página                       | Notas                                                                                                                 |
| --------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `/`                         | Entrada                      | Escena con parallax. Clic en la puerta del museo → `/museo` con transición.                                           |
| `/museo`                    | Sala principal               | Puertas de las áreas activas, en las posiciones que eligió el artista. Más la puerta del Depósito si está habilitado. |
| `/area/[slug]`              | Sala de un área              | Scroll vertical. Grilla de estantes con sus textos y el fondo del área.                                               |
| `/obra/[slug]`              | Detalle de obra              | Galería grande, datos, descripción, "Parte de las series: …".                                                         |
| `/obra/[slug]?serie=[slug]` | Detalle en contexto de serie | Igual, más flechas anterior/siguiente dentro de esa serie (D-12).                                                     |
| `/serie/[slug]`             | Página de serie              | Descripción y todas sus obras con links.                                                                              |
| `/deposito`                 | Depósito                     | Solo si está habilitado. Grilla automática de obras archivadas con `showInStorage = true`.                            |
| `/admin`                    | Panel de Payload             | Fichas, biblioteca, ajustes. Requiere sesión.                                                                         |

### 3.2 Comportamiento por pantalla

- **D-01 (usuario).** La entrada y la sala principal son **escenas**: un lienzo de proporción fija (16:9 por defecto) con capas en parallax y objetos posicionados en %.
- **D-02 (usuario).** En el celular, las escenas **se recorren con paneo horizontal**: la escena mantiene su proporción con la altura de la pantalla y se desliza con el dedo. Nunca se reemplaza por una lista.
- **D-03 (propuesta).** En el celular, la sala de un área pasa a **una columna en orden de lectura**: estante → su texto → siguiente estante. El orden sale de la grilla de escritorio (de arriba a abajo y de izquierda a derecha).
- **D-04 (usuario).** Todo objeto clickeable tiene una **pista visual**: cursor de mano, un leve balanceo o brillo al pasar el mouse (o el estado `hover` dibujado si existe), y foco visible con teclado.
- **D-05 (propuesta).** Con `prefers-reduced-motion`, el parallax y los balanceos se desactivan o se reducen, y las animaciones dibujadas muestran su primer cuadro. Es accesibilidad, no se negocia.
- **D-06 (propuesta).** Las transiciones entre páginas usan la View Transitions API del navegador cuando está disponible (por ejemplo, la puerta se abre y aparece la sala). Si el navegador no la soporta, la navegación es normal.

### 3.3 Bichito

- **D-07 (usuario).** Aparece al azar, semi-escondido, e incita a clickear objetos. Tiene globo de texto (por ejemplo "¡¡clickeameee!!") y audio opcional.
- **D-08 (propuesta).** El artista marca **escondites** en cada escena (entrada, sala principal, cada área): posición + tipo de asomada (desde la izquierda, la derecha o abajo). En cada visita, cada `minDelay` a `maxDelay` segundos y con probabilidad `chance`, se asoma en un escondite al azar del viewport visible.
- **D-09 (usuario).** **Al clickearlo, se esconde o huye** (estado `flee`). Es decoración: no navega a ningún lado.
- **D-10 (propuesta).** Varias frases que se alternan al azar. Se puede activar o desactivar por escena.
- **D-11 (técnico, no negociable).** El audio **solo suena después de la primera interacción del visitante** con la página (política de autoplay de los navegadores). El globo de texto aparece siempre. Hay un botón global de silencio, recordado en `localStorage`.

### 3.4 Obras y series en las páginas de detalle

- **D-12 (propuesta).** En la página de una obra, las flechas anterior/siguiente siguen la serie **desde la que se llegó** (`?serie=`). Sin ese parámetro no hay flechas, solo links a sus series.
- **D-14 (usuario).** Un estante de serie muestra **como máximo N obras, elegidas y ordenadas por el artista** (`Shelf.maxVisible` + orden de `Shelf.items`). Si la serie tiene más, se muestra el link "ver toda la serie (N)" a `/serie/[slug]`.
- **D-13 (propuesta).** La galería de una obra ordena sus imágenes por rol: `principal` → `detalle` → `proceso` → `ambiente`, y dentro de cada rol por el orden manual.

---

## 4. Reglas del dominio (invariantes verificables)

Cada regla tiene tests de dominio (unitarios) y se valida en el servidor (hooks de Payload o acciones del servidor). La UI puede impedirlas antes, pero **el servidor es la fuente de verdad**.

| ID       | Regla                                                                                                                                                                                                                                                                                    | Decidido por                     |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| **R-01** | Publicar una obra suelta o una serie implica ubicar un estante. El flujo de creación pide la ubicación.                                                                                                                                                                                  | usuario                          |
| **R-02** | Un **estante de obra** contiene exactamente **una** obra.                                                                                                                                                                                                                                | usuario                          |
| **R-03** | Un estante de obra solo puede estar en la sala del **área de esa obra**.                                                                                                                                                                                                                 | usuario                          |
| **R-04** | Una obra tiene **como mucho un** estante individual (no se repite en su sala).                                                                                                                                                                                                           | propuesta                        |
| **R-05** | Un **estante de serie** contiene una serie y puede estar en **cualquier** área.                                                                                                                                                                                                          | usuario                          |
| **R-06** | Una serie puede tener estantes en **varias** áreas, como mucho uno por área.                                                                                                                                                                                                             | usuario + propuesta (1 por área) |
| **R-07** | Una obra puede pertenecer a **muchas** series. Cada serie tiene su propio orden de obras.                                                                                                                                                                                                | usuario                          |
| **R-08** | Una serie puede mezclar obras de **distintas** áreas.                                                                                                                                                                                                                                    | usuario                          |
| **R-09** | Una obra puede existir solo dentro de series, sin estante individual, y recibir uno más tarde ("agregar a su sala").                                                                                                                                                                     | usuario                          |
| **R-10** | Agregar o quitar obras de una serie se puede en cualquier momento. Quitar no archiva ni borra la obra. Todos los estantes de esa serie reflejan el cambio.                                                                                                                               | usuario                          |
| **R-11** | Quitar un estante **nunca borra** su contenido. La obra queda publicada sin estante (si está en alguna serie sigue visible ahí). Para que no "desaparezca" sin aviso, el admin lista las **obras publicadas sin estante**.                                                               | usuario + propuesta              |
| **R-12** | **Archivar** una obra: se quitan su estante individual y su presencia en las series exhibidas (las series la ocultan, sin perder la membresía). Pasa al depósito; aparece en `/deposito` solo si `showInStorage = true`. Al restaurarla vuelve a sus series y se pide ubicar su estante. | usuario + propuesta              |
| **R-13** | **Borrar definitivamente** una obra exige confirmación escrita (tipear el título). La saca de todas las series y borra sus medios **solo si ninguna otra obra u objeto visual los usa**.                                                                                                 | usuario + propuesta              |
| **R-14** | Áreas: `active` (puerta visible) · `disabled` (puerta oculta, sala inaccesible, todo intacto) · `archived` (como `disabled` y oculta en la vista normal del admin; restaurable).                                                                                                         | usuario                          |
| **R-15** | Borrar definitivamente un área exige que **ninguna obra** (en cualquier estado) la tenga como área. El admin ofrece mover las obras a otra área o borrarlas en bloque. Sus estantes de serie se eliminan; las series no.                                                                 | propuesta                        |
| **R-16** | Las páginas públicas solo muestran contenido `published` de áreas `active`. Lo demás devuelve 404 para el visitante, y en modo edición se ve con una marca de "no publicado". **Excepción: R-17.**                                                                                       | propuesta                        |
| **R-17** | Una obra en una serie cuya área está `disabled` o `archived` se sigue mostrando dentro de la serie (la serie es transversal), **y su página de detalle se muestra** (no da 404), sin link a la sala de esa área.                                                                         | usuario                          |
| **R-18** | Borrar o archivar un objeto visual que está en uso (puerta, estante, fondo) está bloqueado: el admin lista dónde se usa.                                                                                                                                                                 | propuesta                        |

---

## 5. Modelo de contenido (Payload)

**A-10 (propuesta).** Los estantes son **una colección propia** (`shelves`), no un JSON dentro del área. Razones:

- integridad referencial con relaciones reales;
- índices únicos para R-04 y R-06;
- consultas tipo "¿dónde está ubicada esta obra?";
- limpieza en cascada en los hooks.

La posición en la grilla es un campo del estante.

```ts
// Notación resumida; los tipos finales los genera Payload (payload-types.ts)

Media (upload)            // A-20: archivos en R2
  file, kind: 'image'|'animation'|'audio', alt (obligatorio si es imagen), credit?
  sizes: thumb(400w) · shelf(900w) · detail(2000w) · og(1200x630)   // WebP, generados al subir
  focalPoint                                                        // recortes que no cortan la obra

VisualObject              // dibujos del artista: puertas, tipos de estante, fondos, bichito, decoración
  name, category: 'door'|'shelf'|'background'|'mascot'|'decoration'|'frame'
  states: [{ name: 'idle'|'hover'|'active'|'peek'|'flee'|..., media → Media, loop: bool }]
  // solo si category = 'shelf' (V-07): three parts
  shelfParts?: { left → Media, middle → Media (repeats), right → Media, supportLineY: % }
  // solo si category = 'background' (V-08)
  backgroundMode?: 'repeat-y' | 'cover' | 'layers'
  layers?: [{ media → Media, depth: number }]
  audio? → Media           // ej. voz del bichito

Area
  name, slug (único), status: 'active'|'disabled'|'archived'
  door: → VisualObject (category=door)
  hallPlacement: { x%, y%, width%, z, layer }        // posición en la sala principal
  background → VisualObject (category=background)
  defaultShelfType → VisualObject (category=shelf)
  mascotSpots: [{ x%, y%, side: 'left'|'right'|'bottom' }]
  mascotEnabled: bool
  layoutVersion: int                                 // A-44: control de concurrencia del layout
  intro?: richText                                   // texto opcional arriba de la sala

Work (Obra)
  title, slug (único), area → Area (obligatorio)
  status: 'draft'|'published'|'archived', showInStorage: bool
  images: [{ media → Media, role: 'principal'|'detalle'|'proceso'|'ambiente', caption? }]  (≥1 para publicar)
  date: { year, month?, circa: bool }, technique, materials?, dimensions?
  shortDescription (texto por defecto del estante; descriptor corto, D-16), description: richText
  showAbstract: bool                                 // D-16: mostrar shortDescription como resumen en la ficha
  tags → Tag[]
  series: join(Series.works)                         // calculado, solo lectura (R-07)

Series
  title, slug (único), status: 'draft'|'published'|'archived'
  works → Work[] (hasMany, ORDENADO: el orden del array es el orden de la serie)
  description: richText, cover? → Media, shortDescription

Shelf (Estante)
  area → Area
  kind: 'work'|'series'
  work? → Work   (si kind = work)      series? → Series   (si kind = series)
  grid: { x, y, w, h }                               // unidades de grilla (A-31)
  maxVisible?: number                                // D-14: solo estantes de serie
  shelfType? → VisualObject (category=shelf; vacío = el defaultShelfType del área)
  items: [{ work → Work, scale: 0.2–3, offsetX%, offsetY% }]   // tamaño propio de cada obra (D-18) y corrimiento; orden del estante (D-14)
  text: { mode: 'auto'|'custom', custom?: richText, anchor: 'left'|'right'|'below'|'free', span?: number, freeGrid?: {x,y,w,h} }
  // índices únicos: (work) WHERE kind='work'  [R-04]  ·  (area, series) WHERE kind='series'  [R-06]

Tag
  name, slug

Users (auth)
  email, password, role: 'admin'                     // un solo usuario en v1

Globals:
  entrance  { scene: Scene, enterTarget: '/museo' }
  hall      { background → VisualObject, layers…, mascotSpots…, aspect, layoutVersion: int }
  mascot    { visual → VisualObject(category=mascot), phrases[], minDelay, maxDelay, chance, enabled }
  storage   { enabled, door → VisualObject, hallPlacement }
  site      { title, about richText, contact, social links, seo defaults,
              limits { maxShelvesPerArea, maxItemsPerShelf } }   // Fase 3: límites configurables (layout-save.md)

Scene (tipo de campo compartido para entrance/hall)
  aspect: '16/9' | …, layers: [{ depth, objects: [{ visual → VisualObject, x%, y%, width%, z, link? }] }]
```

**A-11 (propuesta).** `Shelf.items` solo guarda el ajuste visual (escala/offset). **Qué** obras hay sale de `work` (estante de obra) o de `series.works` (estante de serie). Así R-10 se cumple solo: agregar una obra a la serie la hace aparecer en todos sus estantes con escala 1 y offset 0. Las entradas de `items` que ya no corresponden se ignoran al renderizar y se limpian al guardar.

**A-11 precisado por D-18 (2026-12-08).** `scale` ya no es "cuánto se agranda la obra dentro de su estante": es el **tamaño propio de la obra en la sala**. Alto de la obra = `scale × 2,8 filas` de la sala, **marco incluido** (`WORK_BASE_ROWS`, desde el 2026-12-09; antes 3,25 sin el marco; la fila es `--row-unit` = ancho de la sala / 32, 40 px a 1280 px), con el ancho que dé la proporción de su imagen. Una obra sin item (o recién agregada a la serie) usa `scale = 1` (2,8 filas, 112 px a 1280 px). El tamaño **no depende del estante**: agrandar o achicar el estante no cambia sus obras. `offsetX/offsetY` siguen en % de la caja de la propia obra; desde el 2026-12-09 su límite es el **área de las obras** del estante (caja hasta la línea de apoyo, D-18), no ±100 %. En un estante de serie, el orden de `items` es el orden del estante (D-14).

**A-12 (propuesta).** Los slugs se generan del título y son editables. Cambiar un slug no rompe links internos porque las relaciones usan IDs. Las URLs externas viejas no se redirigen en v1 (§11).

---

## 6. Escenas y grilla de estantes

### 6.1 Escenas (entrada, sala principal)

- **A-30 (usuario + propuesta).** Una escena es **datos**: proporción + capas con `depth` + objetos con posición y ancho en % del lienzo. El mismo componente `<Scene>` la renderiza en público y en modo edición.
- Las puertas de la sala principal no se guardan en `hall`: salen de las `Area` activas (`hallPlacement`) más el depósito si está habilitado. Agregar un área agrega su puerta. Si un área nueva no tiene posición, se coloca en un hueco libre por defecto y el artista la acomoda.
- Parallax: con el mouse en escritorio (la capa se desplaza `depth × desplazamiento del puntero`), con el paneo en el celular.

### 6.2 Grilla de una sala

- **A-31 (propuesta).** Grilla de **24 columnas** en escritorio, con filas de altura fija (`rowUnit`, por ejemplo 40 px a 1280 px de ancho; escala con el ancho). La sala crece hacia abajo sin límite.
- Los estantes se arrastran y redimensionan con imán a la grilla (**react-grid-layout**). Los estantes de serie pueden ser tan grandes como haga falta.
- El texto del estante con `anchor: left|right|below` ocupa celdas junto al estante y se mueve con él. Con `free`, tiene su propia caja en la grilla.
- Dentro del estante, cada obra se apoya sobre la **línea de apoyo** del tipo de estante (V-07), con su **tamaño propio** (D-18: `scale × 2,8` filas de alto con su marco, no depende del estante) y desplazada según `items`. Si es más alta que el estante, sobresale hacia arriba.
- En el celular (`< 768px`) se usa una columna (D-03).

---

## 7. Edición

### 7.1 Dos superficies (A-40, usuario: opción B)

1. **Modo edición sobre el sitio real.** Para todo lo **espacial**: acomodar puertas, estantes, obras sobre estantes y textos, crear obras y series _en un lugar_, quitar estantes, marcar escondites del bichito.
2. **Panel de Payload (`/admin`).** Para todo lo **de fichas**: datos completos de obras y series, biblioteca de medios, objetos visuales, áreas (estado, nombre), bichito, ajustes del sitio, depósito, borrados definitivos.

Las dos se enlazan: en modo edición, cada estante tiene "editar ficha completa" (abre `/admin/collections/works/:id`), y cada ficha en el admin tiene "ver en el museo".

### 7.2 Modo edición: comportamiento

- **D-15 (usuario).** El modo edición funciona **solo en pantallas ≥1024 px**. En pantallas más chicas, la barra dice "editá desde una computadora".
- **A-41.** Se activa solo con sesión válida de Payload (cookie compartida, mismo dominio). Barra superior: `Editar sala` · `Guardar` · `Descartar` · `Deshacer/Rehacer` · `Ver como visitante`.
- **A-42 (propuesta).** **Guardado explícito**, no automático. Los cambios de layout se acumulan en el cliente (con historial de deshacer) y "Guardar" los manda en **una sola transacción** (`saveAreaLayout(areaId, shelves[])`). Si falla, no se guarda nada y se muestra el error. Salir con cambios sin guardar pide confirmación.
- **A-43.** El renderizador es **el mismo** que el público. El modo edición solo agrega manijas, contornos y botones "+".
- **A-44 (propuesta).** Conflictos: hay un solo editor, así que gana el último guardado. Para cubrir dos pestañas abiertas, cada guardado envía el `layoutVersion` que tenía el área (o `Hall.layoutVersion`) al cargar, y se aplica con compare-and-swap; si cambió, se avisa y se ofrece recargar.

### 7.3 Flujos (casos de uso)

| ID       | Flujo                                      | Pasos                                                                                                                                                                                                                                                                             |
| -------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **F-01** | Crear obra                                 | En una sala, modo edición → `+ acá` (en un estante vacío o "estante nuevo aquí") → formulario rápido: título, imágenes (subida múltiple), fecha, técnica, descripción corta → se crea `Work(published)` + `Shelf(kind=work)` en esa posición. "Más datos" abre la ficha completa. |
| **F-02** | Crear serie                                | `+ acá` → "Serie" → elegir obras publicadas (buscador) y/o subir obras nuevas (cada una con su área) → título y descripción → `Series(published)` + `Shelf(kind=series)`.                                                                                                         |
| **F-03** | Agregar obra a su sala (R-09)              | Desde la ficha o desde la serie: "agregar a su sala" → abre la sala de su área en modo edición para elegir el lugar.                                                                                                                                                              |
| **F-04** | Agregar o quitar obras de una serie (R-10) | En la ficha de la serie (admin) o en el estante de serie (modo edición): lista ordenable con agregar (existente o nueva) y quitar.                                                                                                                                                |
| **F-05** | Colocar una serie en otra sala (R-06)      | En la sala destino: `+ acá` → "Serie existente" → elegir.                                                                                                                                                                                                                         |
| **F-06** | Quitar estante (R-11)                      | Modo edición → quitar → la obra o serie queda sin estante (aparece en "sin ubicar").                                                                                                                                                                                              |
| **F-07** | Archivar obra (R-12)                       | Ficha → Archivar → elegir si se muestra en el depósito.                                                                                                                                                                                                                           |
| **F-08** | Restaurar obra                             | Depósito o admin → Restaurar → elegir ubicación (F-03).                                                                                                                                                                                                                           |
| **F-09** | Borrar definitivamente (R-13, R-15)        | Admin → zona de peligro → confirmación escrita.                                                                                                                                                                                                                                   |
| **F-10** | Crear área                                 | Admin → nueva área (nombre, puerta, fondo, tipo de estante por defecto) → nace `disabled` → se acomoda la puerta en la sala principal (modo edición) → activar.                                                                                                                   |
| **F-11** | Reemplazar un dibujo o animación           | Admin → objeto visual → cambiar el medio de un estado. Todos los usos se actualizan.                                                                                                                                                                                              |
| **F-12** | Agregar tipo de estante o fondo nuevo      | Admin → nuevo objeto visual (categoría `shelf`/`background`) → aparece en los selectores del editor.                                                                                                                                                                              |
| **F-13** | Acomodar la sala principal                 | `/museo` en modo edición → arrastrar puertas (y la del depósito).                                                                                                                                                                                                                 |
| **F-14** | Escondites del bichito                     | En cualquier escena, modo edición → "escondites" → clic para agregar o quitar puntos.                                                                                                                                                                                             |

### 7.4 Extensibilidad

- **A-45.** Hay dos niveles:
  - **Apariencia nueva, sin código:** un objeto visual nuevo (tipo de estante, fondo, puerta, marco, decoración) se sube y aparece en los selectores.
  - **Comportamiento nuevo, con código:** un tipo de bloque nuevo (estante giratorio, vitrina, sala 3D) se agrega con un **registro de bloques**: `blockRegistry.register({ kind, Renderer, EditorControls, schema })`. El editor y el renderizador iteran el registro, así que no se tocan.
- `kind` de `Shelf` es la clave del registro. v1 registra `work` y `series`.

---

## 8. Arquitectura

### 8.1 Stack

| ID   | Pieza             | Elección                                                                                        | Por qué                                                                                           | Descartado                                                                      |
| ---- | ----------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| A-01 | Framework         | **Next.js** (App Router, versión estable actual)                                                | Líder del mercado, el desarrollador ya lo conoce, Payload corre adentro                           | SvelteKit/Astro (menos mercado)                                                 |
| A-02 | CMS               | **Payload CMS 3.x** dentro de la app Next                                                       | Open source, TypeScript, código primero, admin extensible con React. Aprender CMS es un objetivo. | Strapi (otro proceso), Sanity (backend propietario), CMS a mano (no enseña CMS) |
| A-03 | Base de datos     | **PostgreSQL** en **Neon** (prod) · Docker Postgres (local y tests)                             | SQL real, plan gratis que no pausa el proyecto como Supabase                                      | Supabase (pausa a la semana), Mongo                                             |
| A-04 | Archivos          | **Cloudflare R2** con `@payloadcms/storage-s3` (API S3) · disco local en desarrollo             | 10 GB gratis, **sin costo de salida**, API S3 estándar                                            | Supabase Storage (1 GB), Vercel Blob                                            |
| A-05 | Hosting           | **Vercel** (Hobby)                                                                              | Mejor soporte de Next.js, previews por PR                                                         | Netlify, Cloudflare                                                             |
| A-06 | Animación UI      | **Motion** (`motion/react`) + CSS                                                               | MIT, declarativo, arrastre, gestos, scroll                                                        | GSAP (licencia no OSI), animar a mano                                           |
| A-07 | Grilla del editor | **react-grid-layout**                                                                           | Arrastrar y redimensionar con imán, breakpoints, React nativo                                     | gridstack.js (no es React), Puck (apila bloques)                                |
| A-08 | Auth              | **Auth de Payload** (colección `users`, cookie HTTP-only)                                       | Integrada, con bloqueo por intentos fallidos. El sitio la valida del lado del servidor.           | Auth.js separado (duplica la sesión)                                            |
| A-09 | Tests             | **Vitest** (dominio y componentes) · **Playwright** (E2E) · Postgres en Docker para integración | Estándar del ecosistema                                                                           | Jest                                                                            |

### 8.2 Componentes

```
                 ┌──────────────────────── Next.js app (Vercel) ────────────────────────┐
 Visitante ─────►│ (frontend)  /  /museo  /area/[slug]  /obra/[slug]  /serie/[slug]     │
                 │   Server Components → Payload Local API (lectura, sin HTTP)           │
                 │   <Scene> <ShelfGrid> <AnimatedObject> <Mascot>  (client islands)     │
 Artista ───────►│   + EditMode (solo con sesión) → Server Actions → Payload Local API   │
 (logueado)      │ (payload)   /admin  /api/*   ← panel de Payload + REST/GraphQL        │
                 └───────────────┬───────────────────────────────┬──────────────────────┘
                                 │                               │
                          PostgreSQL (Neon)              Cloudflare R2 (medios)
                                                         ◄── subida directa del navegador
                                                             (URL firmada, A-21)
```

### 8.3 Lectura y caché

- **A-15 (propuesta).** Las páginas públicas son **estáticas con revalidación por demanda**: se generan una vez, y los hooks `afterChange`/`afterDelete` de Payload llaman a `revalidateTag()` con etiquetas como `area:{id}`, `work:{id}`, `series:{id}`, `hall`, `mascot`, `visual:{id}`. Resultado: el visitante casi nunca consulta la base de datos.
- Mapa de invalidación (a mantener en `src/lib/cache-tags.ts`):
  - Work → su área, sus series, las áreas con estantes de esas series.
  - Series → las áreas donde está y sus obras.
  - VisualObject → todo lo que lo usa (por simplicidad en v1: `revalidateTag('visual')` global).
  - Area → `hall` y el área.

### 8.4 Subida de archivos

- **A-20.** Los medios viven en R2 y se sirven desde su dominio público o uno propio (CDN de Cloudflare).
- **A-21.** **Problema:** Vercel limita el cuerpo de una petición a ~4,5 MB, y las fotos de obra pesan más. **Solución:** **subida directa del navegador a R2** con URL firmada. El adaptador de Payload tiene opción de subida del lado del cliente; hay que **verificarlo en la Fase 0 (spike S-1)**. Si no alcanza, se implementa a mano: acción del servidor que firma → `PUT` a R2 → registro en `media`.
- **A-22.** **Generar tamaños** (`thumb`, `shelf`, `detail`, `og`, en WebP). Con subida directa, el servidor de Payload no ve el archivo. Alternativas a decidir en el spike S-1:
  - (a) redimensionar en el navegador antes de subir (cada tamaño se sube por separado);
  - (b) una función que lee el original de R2 y genera los tamaños con `sharp`;
  - (c) Cloudflare Image Transformations (verificar el plan gratis).
  - Preferencia: (a) por simple y gratis.
- **A-23.** Las animaciones (WebP animado/GIF; APNG no, ver A-23') **no se redimensionan** (se perderían cuadros). Se suben listas al tamaño final. Límite de peso con aviso: 3 MB por estado.
- **A-24.** Hay un **script de carga masiva** (`pnpm seed:import <carpeta>`) que importa una carpeta con estructura `area/obra/*.jpg` + `obra.yml` (metadatos) usando la Local API. Sirve para la carga inicial y para los datos de prueba.

### 8.5 Seguridad

- **A-50.**
  - Acceso de Payload: lectura pública solo de lo `published` de áreas `active` (R-16); todo lo demás requiere `admin`.
  - Toda acción del servidor del modo edición vuelve a verificar la sesión (`payload.auth({ headers })`). **Nunca se confía en que la UI estaba oculta.**
  - Las URLs firmadas de subida son cortas (≤ 5 min) y restringidas a tipo y tamaño.
  - Payload bloquea el login tras N intentos fallidos.
  - Secretos solo en variables de entorno (`.env` en `.gitignore`); `.env.example` documenta cuáles existen.

### 8.6 Estructura del repo (propuesta)

```
src/
  app/(frontend)/          rutas públicas + EditMode
  app/(payload)/           admin y API de Payload (generado)
  payload.config.ts
  collections/             Media, VisualObjects, Areas, Works, Series, Shelves, Tags, Users
  globals/                 Entrance, Hall, Mascot, Storage, Site
  domain/                  reglas puras R-xx (sin Payload ni React) → 100 % testeadas
  server/                  acciones del servidor (saveAreaLayout, createWorkAt…) + hooks
  components/museum/       Scene, ShelfGrid, Shelf, AnimatedObject, Mascot, DoorLink
  components/editor/       EditBar, GridEditor, SceneEditor, QuickForms, blockRegistry
  lib/                     cache-tags, upload, r2, images
scripts/                   seed, import, cleanup-orphans
docs/
  specs/                   QUÉ: una spec por funcionalidad, con criterios de aceptación (R-xx, F-xx)
  implementation/          CÓMO: notas técnicas por módulo
  adr/                     registros de decisiones nuevas o cambiadas
  artist-guide.md          guía para el artista (§9.5)
tests/ (e2e/, integration/)  · unit tests junto al código (*.test.ts)
```

---

## 9. Visual y animación

### 9.1 Técnicas de render

- **V-01 (usuario).** **Parallax 2D + falso 3D con CSS**, orquestados con Motion. Todo objeto es un elemento HTML: los links son links reales, accesibles e indexables.
- **V-02.** **Sin Three.js ni React Three Fiber en v1.** Razones: el artista dibuja en 2D, una escena 3D es difícil de editar sin código, y pesa en el celular. Queda abierto como bloque futuro del registro (A-45).
- **V-03.** Falso 3D para gestos: la puerta se abre girando sobre su bisagra (`rotateY` con `perspective`), los cuadros se inclinan levemente siguiendo el mouse.

### 9.2 Objetos visuales y estados

- **V-04.** Todo lo dibujado es un `VisualObject` con estados. `<AnimatedObject>` muestra el medio del estado actual, y si un estado no existe usa `idle`. Un objeto puede ser 100 % estático (solo `idle` con un PNG) y animarse después: **cambiar de estático a animado no requiere código**.
- **V-05.** Formatos aceptados por estado:

| Formato          | Uso                                      | Notas                                                                          |
| ---------------- | ---------------------------------------- | ------------------------------------------------------------------------------ |
| PNG / WebP       | Estático                                 | Con transparencia                                                              |
| **WebP animado** | **Animación (recomendado)**              | Transparencia en todos los navegadores. Se muestra con `<img>`.                |
| GIF              | Animación                                | Aceptado, pero sin transparencia suave y más pesado                            |
| WebM             | Animación **sin** transparencia          | ⚠️ Safari no muestra la transparencia de WebM: no usar para objetos recortados |
| Sprite sheet     | (futuro) Animación controlada por cuadro | Si hace falta sincronizar con interacción                                      |
| `.riv` (Rive)    | (futuro) Interactividad compleja         | Se agrega como formato nuevo del registro                                      |

- **V-06.** Pistas de "clickeable" (D-04) por código cuando no hay estado `hover` dibujado: balanceo de ±2°, escala de 1.03 y sombra o brillo suave.

### 9.3 Estantes y fondos

- **V-07.** **Tipo de estante en 3 partes**: punta izquierda + tramo central **repetible** + punta derecha, más la **línea de apoyo** (altura en % donde se paran las obras). Se renderiza con CSS (`border-image` o tres elementos), así que se agranda sin deformarse.
- **V-08.** **Fondos**: `repeat-y` (un tile que se repite hacia abajo en salas largas), `cover` (una imagen) o `layers` (capas con profundidad para parallax).

### 9.4 Dibujos provisorios

- **V-09.** Hasta que el artista dibuje, se usan **assets provisorios** con licencia libre (CC0, por ejemplo de Kenney u OpenGameArt) o formas simples dibujadas en SVG. Se cargan con el seed (A-24). Todos se reemplazan con F-11.

### 9.5 Guía para el artista (se copia a `docs/artist-guide.md`)

**Herramienta recomendada: Krita** (gratis, open source; Windows/Mac/Linux). Equivalentes válidos: Procreate y Procreate Dreams (iPad), Clip Studio Paint.

**Dibujo estático (puerta, decoración, obra provisoria):**

1. Lienzo de al menos **2× el tamaño en que se verá** (por ejemplo, una puerta que se verá de 300 px de ancho → lienzo de 600 px o más). Así se ve nítido en pantallas retina.
2. **Fondo transparente**: borrar o ocultar la capa de fondo.
3. Perfil de color **sRGB**.
4. Exportar como **PNG** (o WebP). Recortar el espacio vacío alrededor del dibujo.
5. Subir en el admin → Objetos visuales → estado `idle`.

**Animación cuadro a cuadro en Krita:**

1. Espacio de trabajo **Animation**. Ajustar **FPS a 12** (8 a 12 da un look dibujado y archivos livianos).
2. Dibujar el cuadro 1. En la línea de tiempo, crear un cuadro nuevo (o "duplicar cuadro" para modificar el anterior).
3. Activar **papel cebolla** (onion skin) para ver el cuadro anterior en transparencia.
4. Para un **loop**, el último cuadro debe empalmar con el primero.
5. Mantener la animación **corta**: 8 a 24 cuadros para estados de reposo o hover.
6. **Exportar**: `Archivo → Renderizar animación` → formato **WebP animado**, con transparencia (APNG no sirve: el sitio lo toma como imagen fija, A-23'). Si el formato no aparece, exportar **secuencia de PNG** y convertirla (el plan incluye un script `pnpm convert:frames <carpeta>` que arma el WebP animado).
7. Peso objetivo: **< 1 MB** por estado (límite con aviso: 3 MB).
8. Subir en el admin → objeto visual → elegir el estado (`idle`, `hover`, …).

**Estados de cada objeto:**

- **Puerta:** `idle` (quieta o respirando), `hover` (brilla o se entreabre). El giro al abrirse lo hace el código (V-03), salvo que suba un `active`.
- **Bichito:** `peek` (se asoma), `idle` (espera, parpadea), `flee` (huye; sin loop), más audio opcional (MP3/OGG corto, < 200 KB).
- **Tipo de estante:** tres PNG (punta izquierda, tramo central, punta derecha). El tramo central debe **empalmar consigo mismo** de izquierda a derecha. Indicar en el admin la línea de apoyo.
- **Fondo repetible:** el borde de abajo debe empalmar con el de arriba.

**Capas para parallax (entrada y sala principal):** dibujar fondo, plano medio y primer plano en **archivos separados**, cada uno con transparencia, del mismo tamaño de lienzo (por ejemplo 3840×2160). En el editor se asigna una profundidad a cada capa.

**Fotos de obras (pinturas, cerámicas):** JPG o PNG del tamaño original. El sistema genera las versiones livianas. Para cerámicas y esculturas, varias fotos con rol `principal`, `detalle`, `ambiente`. Marcar el punto focal al subir.

---

## 10. Calidad: tests y documentación

- **Q-01. Pirámide de tests.**
  - **Dominio** (`src/domain`): cada regla R-xx tiene tests unitarios con Vitest. Es la base y la más barata.
  - **Integración:** hooks, acceso y acciones del servidor contra Postgres en Docker, usando la Local API de Payload (crear obra + estante, archivar, borrar en cascada, invalidación de caché).
  - **Componentes:** `<AnimatedObject>` (fallback de estados), `<ShelfGrid>` (orden en el celular), `<Mascot>` (audio después de la interacción, con temporizadores simulados).
  - **E2E** con Playwright, uno por flujo crítico: navegación del visitante entrada→museo→área→obra→serie; login→modo edición→F-01→publicar→visible como visitante; F-06; F-07; prueba visual del celular (paneo y una columna).
- **Q-02. TDD** en dominio y acciones del servidor (test rojo → implementación → verde). La UI visual se valida con E2E y revisión humana.
- **Q-03. Documentación.**
  - `docs/specs/<feature>.md`: **QUÉ**. Comportamiento, reglas citadas (R-xx), criterios de aceptación como lista verificable. Se escribe antes de implementar.
  - `docs/implementation/<module>.md`: **CÓMO**. Archivos, flujo de datos, decisiones locales, trampas encontradas, cómo depurar. Se escribe al terminar el módulo.
  - `docs/adr/NNNN-titulo.md`: toda decisión nueva o cambio de una decisión de este documento.
  - `CLAUDE.md` / `AGENTS.md` en la raíz: comandos, convenciones y mapa del repo para agentes.
- **Q-04. Integración continua** (GitHub Actions): lint, verificación de tipos, unit, integración (con servicio Postgres) y E2E contra el preview de Vercel.
- **Q-05. Depuración humana.**
  - Logs con contexto (`[saveAreaLayout] area=… shelves=…`).
  - Errores de dominio con código (`R-03_VIOLATION: work X area Y ≠ shelf area Z`).
  - `/admin` muestra "obras sin ubicar", "medios sin usar" y "objetos visuales sin usar".

---

## 11. Futuro (fuera de v1, el diseño no lo impide)

- Sala 3D o visor 3D de cerámicas escaneadas (bloque nuevo, R3F).
- Animaciones Rive (formato nuevo en V-05).
- Varios idiomas (localización de Payload).
- Redirecciones al cambiar slugs.
- Estadísticas de visitas (Plausible o Umami, open source).
- Dominio propio.
- Más ideas aprobadas, con notas técnicas: `docs/todo.md`.

## 12. Preguntas abiertas y spikes

- **S-1 (spike, Fase 0).** Subida directa a R2 con el adaptador de Payload y generación de tamaños (A-21/A-22): confirmar el enfoque.
- **S-2 (spike, Fase 0).** Payload `join` sobre una relación `hasMany` ordenada (Work.series ← Series.works) en Postgres: confirmar que funciona; si no, calcular con una consulta.
- **S-3 (spike).** View Transitions con el App Router en la versión de Next elegida.

---

## 13. Cambios tras la revisión (2026-12-03)

Un revisor independiente verificó la documentación actual (Context7 y npm) y el dueño respondió las preguntas abiertas. Este registro **prevalece** sobre lo anterior donde haya diferencia.

**Respuestas del dueño**

- R-17 confirmado: la obra de un área deshabilitada se ve desde la serie, sin link a su sala.
- D-14: estante de serie con máximo N obras elegidas + "ver toda la serie (N)".
- D-15: edición solo en pantallas ≥1024 px.
- A-05 confirmado: uso no comercial, Vercel Hobby.
- Supuestos: medios en `r2.dev` hasta el lanzamiento (un subdominio propio de medios bloquea el lanzamiento); se guardan los originales, con aviso por encima de 25 MB.
- **D-16 (usuario, 2026-12-08).** La cartela junto al estante es un **descriptor corto**: el detalle completo está en la ficha de la obra. Por eso la grilla de la sala tiene **filas de alto fijo** (también en público): si el texto no entra en su caja, se corta con "…" en su último renglón entero (renglones de media fila: `2h − 1` en una caja de `h` filas; la caja no crece) y el modo edición avisa. Opcional: la ficha de la obra puede mostrar ese mismo descriptor como **resumen**, con la casilla `Work.showAbstract` (Fase 3, P3.T8). Specs: `edit-mode.md`, `page-work.md`.
- **D-17 (usuario, 2026-12-08; reescrita el mismo día por D-18).** Un estante de serie pasa a **carrusel** cuando sus obras **no entran a lo ancho del estante** (desplazamiento lateral nativo + flechas que avanzan una página visible). `maxVisible` (D-14) sigue decidiendo qué obras van; el carrusel solo aparece si esas obras, con su tamaño propio (D-18), desbordan el estante. La rueda del mouse no lo mueve, funciona sin JS y en el celular no cambia nada. **Qué cambió y por qué:** la primera versión fijaba "como mucho K = 6 obras a la vez" (`site.limits.shelfMaxWorks`) y repartía el ancho del estante entre K; con D-18 cada obra tiene su propio tamaño, así que un número fijo ya no dice si entran o no (seis obras chicas entran en un estante angosto, tres grandes no). El campo `shelfMaxWorks` se elimina (nunca llegó a existir en el código); el tope por estante, si se quiere, es `maxVisible`. El desborde se resuelve **solo con CSS** (`overflow-x: auto`; el `scroll-snap` del principio se sacó el 2026-12-09, "largo automático"), sin medir en el servidor; las flechas aparecen cuando `scrollWidth > clientWidth`. Spec: `shelf-carousel.md` (P3.T7).
- **D-17/D-18 precisados: "largo automático" (dueño, 2026-12-09, tras probar P3.T7 en la sala `pruebas`).** En un estante de serie cuyas obras **no entran a lo ancho** (carrusel), el **área de las obras a lo ancho es la pista del carrusel**, no la caja visible del estante. La pista arranca en el borde izquierdo de la fila (ningún corrimiento la hace empezar antes) y mide lo que ocupan las obras una al lado de la otra; la artista puede poner cualquier obra en cualquier lugar de la pista. **Llevar una obra más allá del final alarga la pista** (mientras se arrastra cerca del borde, el carrusel avanza solo) y traerla de vuelta la acorta; con las flechas del teclado (¼ de fila) vale lo mismo. **Mover una obra nunca mueve ni cambia el corrimiento guardado de las otras**, y el desplazamiento del carrusel se conserva al editar. Arriba y abajo, el área sigue siendo la de D-18 (borde de arriba del estante → línea de apoyo). Si las obras entran (sin carrusel), nada cambia: el área es la caja del estante. El público dibuja la misma pista: el `translate` de una obra estira el desplazamiento de la fila, sin JS ni medidas del servidor. **Qué cambió y por qué:** el área era la caja visible; las obras desplazadas fuera de la vista "quedaban afuera" y el reacomodo traía **todas** las obras de la serie a la página visible al mover una sola (bug). Con la pista libre se **saca el encaje** (`scroll-snap`) de la fila en escritorio: las obras ya no tienen lugares fijos y el encaje movía el desplazamiento al cambiar una obra. **Flechas (mismo día):** van a la altura de la tabla del estante, en sus puntas (debajo de la línea de apoyo), nunca encima del área de las obras; con "ver toda la serie (N)" las dos van a la izquierda. La barra de desplazamiento es fina y con colores del tema. Spec: `shelf-carousel.md` (AC-car-10…13).
- **D-17/D-18 precisados: "carrusel controlado" y carrusel creado por la artista (dueño, 2026-12-10, tras probar el largo automático).** Cambia D-17 ("carrusel solo si las obras no entran"): **hay carrusel cuando la pista de un estante de serie es más larga que su fila visible**, sea porque las obras no entran o porque **la artista corrió una obra más allá del borde derecho** (con arrastre o con las flechas del teclado), con el tamaño de estante que quiera; traerla adentro saca el carrusel. Por eso, en un estante de serie, el área de las obras a lo ancho es **siempre** la pista (no solo cuando no entran). **Solo estantes de serie** (decisión del dueño): un estante de obra nunca es carrusel; su obra sigue dentro de la caja del estante. El borde izquierdo sigue siendo el principio de la pista y arriba/abajo no cambian. El público no cambia de mecanismo (el `translate` estira la fila y las flechas aparecen cuando `scrollWidth > clientWidth`); celular igual. **Desplazamiento automático controlado:** el del 2026-12-09 (hasta 20 px por cuadro apenas el puntero tocaba el borde) era demasiado rápido en las dos direcciones y dejaba mucho espacio vacío sin control. Ahora va en **px por segundo** (igual a 60 o 120 Hz), **arranca después de 300 ms** con el puntero en la franja de 48 px de un borde, la velocidad **sube con la profundidad** (rampa cuadrática de 40 a 320 px/s, tope con el puntero en el borde o más afuera) y se frena en el acto al salir de la franja. **Crecimiento controlado:** mientras se arrastra, la obra no sale de la fila visible, así que la pista solo crece hasta donde está la obra (nunca queda una cola vacía más allá); la pista no se achica por debajo de lo visible mientras dura el arrastre (traer de vuelta la última obra ya no arrastra toda la fila a la velocidad del puntero) y al soltar mide hasta la obra más lejana. **Qué cambió y por qué:** el dueño probó el largo automático: el arrastre contra el borde era incontrolable y quería libertad para armar el carrusel aunque las obras entren. Spec: `shelf-carousel.md` (AC-car-11 reescrito, AC-car-14…16).
- **D-18, decisiones del dueño (2026-12-09, respuestas a las preguntas abiertas de P3.T4).**
  1. **El área de las obras termina arriba en el borde de la caja del estante:** las obras no flotan por encima del estante (en el hueco hasta el estante de arriba). Una obra más alta que el área se apoya en la línea y sobresale (aviso "Obra encimada").
  2. **A escala 1, una obra entra justa en el área de un estante de 4 filas con la tabla por código, marco incluido.** `WORK_BASE_ROWS` = `DEFAULT_SHELF_ROWS × (1 − SHELF_TRACK_SHARE × (100 − CODE_SUPPORT_LINE_Y) / 100)` = 4 × (1 − 0,3) = **2,8 filas** (112 px a 1280 px; de 0,56 a 8,4 filas con la escala). Antes: 3,25 filas sin el marco (≈ 3,65 filas visibles), que sobresalían de ese estante. Con un estante dibujado de línea de apoyo más baja (el del seed: `supportLineY` 40, área de 3,28 filas) queda medio renglón de aire arriba.
  3. **El marco por código de las obras del estante es proporcional a la fila y va adentro de su caja** (`border-box`, 0,2 filas por lado = 8 px a 1280 px, como antes). Todo lo de la obra escala con la sala, así que el corrimiento en % de la propia obra (A-11, sin cambios) cae en el mismo lugar a cualquier ancho de pantalla, en público y en edición. Las cuentas de ancho mínimo ya no suman un margen fijo de marco (`workColumns` = (imagen + marco) × 24/32).
     Qué cambia a la vista: las obras del seed (escala 1) se ven ≈ 23 % más bajas (de ≈ 146 px a 112 px a 1280 px) y ya no sobresalen de sus estantes de 4 filas. Specs: `edit-mode.md` (AC-edit-39), `domain-rules.md` (AC-dom-66/68/69), `page-area.md`.
- **D-18 precisado otra vez (2026-12-09, tras probar P3.T4).** Cada estante tiene un **área de las obras**: su caja a lo ancho, desde su borde de arriba hasta la **línea de apoyo**. Las obras se mueven libremente adentro y **cada píxel queda adentro** (no pisan la tabla del estante; pueden apoyarse en ella o flotar arriba). Se quedan donde se las suelta. El corrimiento se sigue guardando en % de la propia obra (A-11), pero su límite ya no es ±100 % sino el área. Una obra **más alta** que el área se apoya en la línea y sobresale por arriba como antes (aviso "Obra encimada", no bloquea). Qué cambió: antes el corrimiento podía bajar la obra dentro de la tabla (hasta +100 %) y una obra chica no podía alejarse del centro más de su propio ancho. Spec: `edit-mode.md` (AC-edit-39), `domain-rules.md` (AC-dom-69).
- **D-18 precisado (2026-12-08, tras probarlo):** un estante **no puede ser más angosto que su obra más ancha** (en una serie basta una obra; si no entran todas, es el carrusel). Achicarlo por debajo, o agrandar una obra que ya no entraría, se rechaza con el motivo (`SHELF_TOO_NARROW`); no cuenta el corrimiento horizontal. El dibujo del estante mide exactamente su celda.
- **D-18 (usuario, 2026-12-08).** **El tamaño de una obra no depende de su estante.** Antes cada obra ocupaba una fracción del estante y crecía o se achicaba con él; ahora tiene su propio tamaño en la sala, que elige la artista (`items.scale`), y lo conserva en cualquier estante. Unidad: la **fila de la sala** (`--row-unit` = ancho de la sala / 32), así escala con la pantalla igual que la grilla: alto = `scale × 3,25` filas (`WORK_BASE_ROWS`), ancho según la proporción de la imagen; `scale` sigue en 0,2–3 (de 0,65 a 9,75 filas). _(Valores de esta versión; desde el 2026-12-09, 2,8 filas con el marco incluido: ver abajo.)_ Sin item: `scale = 1`. En el celular (D-03) la unidad es el alto de la celda del estante / sus filas, o sea la misma proporción obra/estante que en escritorio. **Una obra más alta que su estante se apoya en la línea del estante y sobresale hacia arriba**, como en un estante real; el modo edición avisa (sin bloquear) cuando pisa otro estante o una cartela. **Datos:** no hay migración; `scale` conserva su valor y su rango y 3,25 filas es lo que mide hoy una obra en un estante de 4 filas (el alto por defecto) con el estante provisorio, así que el seed se ve igual; en estantes de otro alto la obra cambia de tamaño y se ajusta con el `ItemAdjuster`. Specs: `edit-mode.md`, `page-area.md`, `shelf-carousel.md`.
- **Fase 4, decisiones del dueño (2026-12-09, `docs/specs/content-flows.md`).** El dueño aprobó las 15 recomendaciones de la spec de flujos de contenido. Las que precisan este diseño: (1) **tope duro de 60 MB por foto** (además del aviso de 25 MB de arriba): lo exigen el cliente y el servidor (`upload.limits.fileSize`, así la URL firmada de R2 y el multipart lo cumplen; margen de memoria de sharp en Vercel); (2) los botones mínimos del admin "Ubicar en su sala" / "Restaurar y ubicar" + "Ver en el museo" en la ficha de la obra **se adelantan de P6.T4 a P4.T5**; (3) **restaurar no vuelve sola a su lugar**: la artista elige dónde (modo ubicar, "Primer lugar libre" o "Restaurar sin ubicar"); solo "Deshacer archivado", justo después de archivar, la devuelve al mismo lugar (sin campo nuevo; "recordar el lugar" queda en `docs/todo.md`); (4) archivar desde el editor pide **elegir sí o no** al depósito (sin valor por defecto); (5) los flujos con la sala con cambios sin guardar ofrecen **"Guardar y seguir"**; crear o ubicar no se deshace con "Deshacer" (se quita el estante). El orden de una serie y el de cada uno de sus estantes siguen separados (D-14).
- Fase 3 (2026-12-08): los límites del editor no se escriben en el código: viven en el global `site` (grupo `limits`: estantes por sala e items por estante), con valores por defecto y rangos en `src/lib/limits.ts` (`layout-save.md`). En un estante de serie, `Shelf.items` guarda el **orden del estante** (D-14); las obras nuevas de la serie se agregan al final (cambian AC-dom-13/16/18).

**Decisiones técnicas** (cada una con su ADR en `docs/adr/`)

| ID    | Decisión                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A-01' | **Next 16.x** (≥16.4.5, <17), **Node 26 LTS** (Payload exige `>=26.13.1`; se pasó de 24 a 26, ver ADR-0001).                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| A-02' | **Payload 3.94.x fijado exacto**, todos los `@payloadcms/*` en la misma versión. v4 sigue en beta: **al consultar documentación (Context7), pedir la versión 3.x**, porque la rama principal ya describe v4.                                                                                                                                                                                                                                                                                                                                            |
| A-07' | El sitio público renderiza la grilla con **CSS Grid** (servidor, sin JS). **react-grid-layout 2.4.x solo en modo edición**, envolviendo los mismos `<Shelf>` (`useContainerWidth`, `noCompactor` + `preventCollision`). Un E2E de capturas verifica la paridad.                                                                                                                                                                                                                                                                                         |
| A-10' | R-04 / R-06 con índices únicos simples `unique(work)` y `unique(area, series)` (los NULL son distintos en Postgres). `CHECK` kind↔FK en una migración manual.                                                                                                                                                                                                                                                                                                                                                                                           |
| A-13  | R-01 lo garantizan los flujos de creación (obra/serie + estante en una sola transacción), no la base de datos.                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| A-14  | Cambiar `Work.area` borra su estante propio en la misma transacción, con aviso.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| A-15' | Next 16: `updateTag` en las acciones del servidor, `revalidateTag(tag, 'max')` en los hooks; etiquetas enviadas después del commit; los scripts usan `context.disableRevalidate`.                                                                                                                                                                                                                                                                                                                                                                       |
| A-22' | Tamaños de imagen generados **en el servidor con sharp (Payload)** aunque se use `clientUploads` (a confirmar en S-1). Sin optimización de imágenes de Next: `<ArtImage>` arma el `srcset` desde los tamaños de Payload.                                                                                                                                                                                                                                                                                                                                |
| A-41' | Modo edición = `draftMode()` activado tras `payload.auth`. Works y Areas sin borrado por defecto: el borrado definitivo solo existe en las acciones de zona de peligro.                                                                                                                                                                                                                                                                                                                                                                                 |
| A-44' | `Area.layoutVersion` / `Hall.layoutVersion` (entero) con compare-and-swap.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| A-51  | **Cuentas de administración recuperables y editables de forma segura.** Dos usuarios admin (artista y desarrollador): cada uno puede restablecer al otro. Cambio de email y contraseña desde la cuenta propia (`/admin/account`). "Olvidé mi contraseña" por mail (adaptador de email de Payload). Bloqueo tras 5 intentos fallidos, 15 min. Último recurso: script `pnpm admin:reset-password <email>`, que necesita las credenciales de la base. El registro público está cerrado: solo un admin crea usuarios. Login con Google: ver `docs/todo.md`. |
| A-21' | **S-1 cerrado (ADR-0002):** `clientUploads` de storage-s3 sube directo del navegador a R2 y el servidor descarga el original para generar `thumb`/`shelf`/`detail` en WebP. Probado en Vercel (preview) con una foto de 28 MB y un WebP animado. `alwaysInsertFields` deja el esquema igual con y sin R2. Sin tamaño `og` (la imagen para redes se genera en la Fase 2).                                                                                                                                                                                |
| A-23' | Animaciones en **WebP animado** (o GIF): Payload conserva cuadros, delay y loop al redimensionar. **APNG no**: se procesa como PNG estático. Solo se aceptan imágenes raster (sin SVG).                                                                                                                                                                                                                                                                                                                                                                 |
| A-25  | `Media.alt` es **opcional**; si falta, `<ArtImage>` usa el título de la obra. Los formularios propios (Fase 4) piden los campos obligatorios antes de habilitar Guardar.                                                                                                                                                                                                                                                                                                                                                                                |
| A-05' | Vercel (funciones) y Neon en la **misma región: Brasil** (São Paulo).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| D-02' | Paneo en el celular con `overflow-x` nativo + `useScroll({ container, axis: 'x' })`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| —     | Admin en español. Publicar una serie exige al menos una obra. `Work.series` es un join con `defaultLimit: 0` (por defecto Payload devuelve 10).                                                                                                                                                                                                                                                                                                                                                                                                         |

**Spikes actualizados**

- **S-1:** ✅ cerrado (ADR-0002, A-21').
- **S-2:** pasa a ser un test de integración en la Fase 1.
- **S-3:** View Transitions con React `<ViewTransition>` + `<Link transitionTypes>` (Next 16 no necesita configuración).

**Fase 5: reglas del museo 3D (2026-12-12, [ADR-0006](adr/0006-sala-principal-3d-webgl.md))**

La sala principal pasa a ser un museo de piezas (`docs/specs/museum-graph.md`). Sus reglas se escribieron como `MG-01…MG-16` en la spec y se suben acá al tener tests (P5.T2). Las aplica `validateMuseum` (`src/domain/museum/`) en el editor y otra vez en el servidor antes de guardar.

| ID       | Regla (detalle en `museum-graph.md`)                                                                                 | Clase | Origen    |
| -------- | -------------------------------------------------------------------------------------------------------------------- | ----- | --------- |
| **R-19** | MG-01: formato del museo (ids, referencias, grilla de 100, pisos declarados, topes).                                 | error | propuesta |
| **R-20** | MG-02: a lo sumo un tramo por lado de cruce; un tramo no une un cruce consigo mismo.                                 | error | propuesta |
| **R-21** | MG-03: pasillo recto entre cruces del mismo piso, alineados y que se miran, de 200 o más.                            | error | propuesta |
| **R-22** | MG-04: curva del mismo piso, radio ≥ 360, largo ≥ 200, apertura 0,3–1.                                               | error | propuesta |
| **R-23** | MG-05: escalera recta entre pisos vecinos, con recorrido ≥ 1100.                                                     | error | propuesta |
| **R-24** | MG-06: las piezas de un mismo piso no se superponen (una escalera ocupa sus dos pisos).                              | error | propuesta |
| **R-25** | MG-07: desde la entrada se llega a todos los cruces; la entrada mira a un lado con tramo.                            | error | propuesta |
| **R-26** | MG-08: puertas y decoraciones de pared en paredes que existen, enteras y sin pisarse; nada hasta 40 sobre el dintel. | error | propuesta |
| **R-27** | MG-09: a lo sumo una puerta por área y una del depósito, hacia un área que exista.                                   | error | usuario   |
| **R-28** | MG-10: un área activa sin puerta en el museo.                                                                        | aviso | usuario   |
| **R-29** | MG-11: la puerta de un área no activa (o del depósito apagado) se guarda pero el visitante no la ve (R-14, R-16).    | aviso | usuario   |
| **R-30** | MG-12: un cruce sin salida y sin nada colgado.                                                                       | aviso | propuesta |
| **R-31** | MG-13: decoraciones de piso dentro de su pieza, no en escaleras; las paradas no invaden el paso ni chocan.           | error | usuario   |
| **R-32** | MG-14: decoraciones de techo dentro de su pieza; las colgadas dejan 320 de altura libre y no chocan.                 | error | usuario   |
| **R-33** | MG-15: cada acabado es un objeto visual `surface` del tipo de su superficie (si no está, se usa el provisorio).      | error | usuario   |
| **R-34** | MG-16: escondites del bichito en paredes que existen, dentro de su alto y no dentro de una puerta.                   | error | usuario   |
