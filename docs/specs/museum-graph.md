# Spec: el museo como grafo de piezas (`museum-graph`)

> Tarea(s): P5.T1 (spec), P5.T2 (dominio), P5.T3 (datos) · Estado: **dominio y datos hechos** (P5.T2, P5.T3; 2026-12-13)
> IDs cubiertos: F-10, F-13, R-14, R-15, R-16, A-44', A-50 · Decisión: [ADR-0006](../adr/0006-sala-principal-3d-webgl.md)
> Relacionadas: `museum-view.md` (cómo se dibuja y se recorre), `plan-editor.md` (cómo lo arma la artista), `mascot.md`

## Comportamiento

La sala principal es un **museo hecho con piezas**:

- **Cruces:** lugares cuadrados donde se puede doblar.
- **Tramos:** unen dos cruces.
  - **Pasillo recto:** une dos cruces alineados.
  - **Curva:** une dos cruces cualquiera del mismo piso con un pasillo curvo.
  - **Escalera:** une dos cruces de pisos vecinos.
- **Pisos:** el museo tiene uno o más.
- **Acabados:** cómo se ven las superficies (empapelado o pintura de las paredes, baldosas o madera del piso, el techo y la alfombra de los pasillos). Hay unos para todo el museo, y cada cruce o tramo puede cambiarlos.
- **Puertas y decoraciones:** las puertas de las áreas y la del depósito, más decoraciones en **paredes** (cuadros, apliques, carteles propios), en el **piso** (plantas o esculturas paradas; alfombras o mosaicos apoyados) y en el **techo** (lámparas, móviles o banderines colgando; rosetones o pinturas pegados).

La artista arma todo eso en el editor de plano. Esta spec define:

- qué forma puede tener el museo y qué se guarda;
- qué cuenta como "museo válido";
- qué se calcula a partir de él: paredes y pisos, carteles, rutas y el avance del visitante.

No dice cómo se dibuja (`museum-view.md`) ni cómo se edita (`plan-editor.md`).

Toda la lógica vive en `src/domain/museum/`: funciones puras, sin Payload, React ni three.js, con TDD y 100 % de cobertura. El visor y el editor solo consumen lo que estas funciones calculan.

## Medidas (fijas en v1)

Las coordenadas están en **unidades del museo** (u). Una puerta mide 150 u de ancho, del orden de los centímetros.

| Medida                                | Valor | Nota                                             |
| ------------------------------------- | ----- | ------------------------------------------------ |
| Ancho de pasillo y lado de cruce      | 720   | los cruces son cuadrados del ancho del pasillo   |
| Alto de pared                         | 500   |                                                  |
| Distancia entre pisos                 | 750   | piso `n` está 750·n más arriba que el piso 0     |
| Grilla de los cruces                  | 100   | `x` y `z` de un cruce son múltiplos de 100       |
| Largo mínimo de un tramo              | 200   | de lado a lado de los cruces                     |
| Recorrido mínimo de una escalera      | 1100  | pendiente de ~34° como máximo                    |
| Radio mínimo de una curva (al centro) | 360   | menos que eso y la pared de adentro se pliega    |
| Pisos permitidos                      | −2…3  | hasta 6 pisos                                    |
| Topes                                 | —     | 60 cruces, 80 tramos, 250 puertas y decoraciones |

Además, para las decoraciones:

| Medida                                          | Valor | Nota                                               |
| ----------------------------------------------- | ----- | -------------------------------------------------- |
| Franja de paso (piso)                           | ±150  | desde el centro del pasillo; nada parado la invade |
| Altura libre bajo lo colgado del techo          | 320   | el ojo del visitante está a 250                    |
| Separación mínima entre decoraciones que chocan | 20    |                                                    |

Las medidas van en `src/domain/museum/constants.ts`. Los topes siguen el patrón de `src/lib/limits.ts` (valores por defecto y rango); si hace falta, más adelante pueden pasar a `site.limits`.

## Modelo

Se guarda **como un solo documento** en el global `hall`: el campo nuevo `museum` (JSON), validado por el dominio. El campo `layoutVersion`, que ya existe, se sigue usando (compare-and-swap, A-44').

Por qué JSON y no tablas de Payload:

- el editor guarda el museo entero de una vez;
- las reglas cruzan todo el grafo;
- el tamaño está acotado (topes).

```ts
interface MuseumGraph {
  schema: 1 // versión del formato, para migrar en el futuro
  floors: { level: number; name: string }[] // ej. { level: 0, name: 'Planta baja' }
  nodes: MuseumNode[]
  edges: MuseumEdge[]
  finishes: Finishes // acabados de todo el museo
  fixtures: Fixture[] // puertas y decoraciones
  mascotSpots: MuseumMascotSpot[] // escondites del bichito (mascot.md), hasta 40
  entry: { node: string; facing: Side } // dónde aparece el visitante al entrar desde /
}
type Side = 'N' | 'E' | 'S' | 'W' // N = −z, E = +x, S = +z, W = −x (vista desde arriba)
interface MuseumNode {
  id: string // estable (nanoid), no cambia al mover
  x: number // centro del cuadrado; múltiplo de 100
  z: number
  level: number
  name?: string // "Cruce de las esculturas"; si falta, se nombra solo ("Cruce", "Fondo")
  finishes?: Partial<Finishes> // cambia los acabados solo en este cruce
}
interface MuseumEdge {
  id: string
  kind: 'hall' | 'curve' | 'stairs'
  a: { node: string; side: Side }
  b: { node: string; side: Side }
  name?: string // "Pasillo de entrada"; si falta, se nombra solo
  bend?: number // solo curvas: qué tan abierta es (0,3–1; 0,552 ≈ cuarto de círculo). Por defecto 0,552.
  finishes?: Partial<Finishes> // cambia los acabados solo en este tramo (en una escalera, `floor` va en los escalones)
}
// Cada valor es un objeto visual de categoría `surface` (ver abajo). Vacío = el acabado provisorio.
interface Finishes {
  wall?: number
  floor?: number
  ceiling?: number
  runner?: number | null // alfombra que sigue el centro de pasillos y escaleras; null = sin alfombra
}
type Fixture = Door | Decor
interface Door {
  id: string
  kind: 'door'
  target: { area: number } | { storage: true }
  visual?: number // si falta, la puerta del área (Area.door) o del depósito
  at: WallSpot
  width?: number // u; por defecto 150. El alto sale de la proporción del dibujo.
}
interface Decor {
  id: string
  kind: 'decor'
  visual: number // objeto visual de categoría `decoration` o `frame`
  mount: 'wall' | 'floor' | 'floorFlat' | 'ceiling' | 'ceilingFlat'
  at: WallSpot | FloorSpot // WallSpot si mount = 'wall'; FloorSpot en los demás
  width: number // u. El alto (o el largo, si está apoyado) sale de la proporción del dibujo.
  base?: number // mount 'wall': altura de la base desde el piso (0–500)
  drop?: number // mount 'ceiling': cuánto cuelga desde el techo hasta la base del dibujo
  rotation?: number // grados: 'floorFlat' y 'ceilingFlat' giran sobre sí; 'floor' y 'ceiling' giran hacia dónde miran
}
type WallSpot =
  | { edge: string; along: number; side: 'L' | 'R' } // along 0–1 a lo largo del tramo, de a hacia b
  | { node: string; side: Side } // pared de un cruce que no tiene tramo en ese lado (centrada; `shift` opcional en u)
type FloorSpot =
  | { edge: string; along: number; offset: number } // offset: u desde el centro del pasillo (− izquierda, + derecha)
  | { node: string; dx: number; dz: number } // u desde el centro del cruce
```

**Acabados y decoraciones en los objetos visuales:**

- **Categoría nueva `surface` (acabado).** Lleva su tipo (`wall`, `floor`, `ceiling` o `runner`) y su **tamaño de repetición** en u (por ejemplo, un panel de pared cada 240, una baldosa de 120). El dibujo se repite en coordenadas del museo, así el patrón sigue de una pieza a la otra sin saltos. Una pared usa el dibujo en todo su alto (500); la alfombra lo repite a lo largo y le da el ancho de su dibujo.
- **Decoraciones:** son las `decoration` y `frame` de siempre. Pueden tener estados `idle`/`hover` y animación (V-04): cómo se muestran lo dice `museum-view.md`.
- **Las luces del techo** son decoraciones `ceilingFlat` como cualquier otra; el museo provisorio trae algunas.

`hallPlacement` (áreas y depósito, D-01) deja de leerse cuando el visor 3D esté en producción. Se borra con su migración una vez cerrada la Fase 5, para poder volver atrás mientras tanto.

## Reglas (validación)

`validateMuseum(graph, ctx)` devuelve **todos** los problemas, cada uno con código y referencia (`{ code, ref: { node | edge | fixture } }`), así el editor los marca en el plano. Hay dos clases:

- **Errores:** impiden guardar. La acción del servidor responde `DomainError('MUSEUM_INVALID', { issues })`.
- **Avisos:** se guarda igual y el editor los muestra.

`ctx` trae las áreas con su estado y si el depósito está habilitado.

Los códigos `MG-xx` son de esta spec. Con sus tests (P5.T2, 2026-12-12) se subieron a `docs/design.md` §13: **MG-01…MG-16 = R-19…R-34**, en el mismo orden. Los tests y el código citan los dos.

| Regla     | Qué exige                                                                                                                                                                                                                                                                                                                                                                                      | Clase |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| **MG-01** | Formato: `schema` conocido, ids únicos, referencias que existen, números finitos, `x`/`z` múltiplos de 100, `level` dentro de los pisos declarados, topes respetados.                                                                                                                                                                                                                          | error |
| **MG-02** | Cada lado de un cruce tiene **a lo sumo un tramo**. Un tramo no une un cruce consigo mismo.                                                                                                                                                                                                                                                                                                    | error |
| **MG-03** | **Pasillo recto:** mismo piso; los lados son opuestos y se miran (`a` E ↔ `b` W con `a.x < b.x`, etc.); los cruces están alineados en el otro eje; largo ≥ 200.                                                                                                                                                                                                                                | error |
| **MG-04** | **Curva:** mismo piso; radio de curvatura ≥ 360 en todo el recorrido (muestreado); largo ≥ 200; `bend` en 0,3–1.                                                                                                                                                                                                                                                                               | error |
| **MG-05** | **Escalera:** recta como MG-03 en planta, entre pisos que difieren en exactamente 1, con recorrido ≥ 1100.                                                                                                                                                                                                                                                                                     | error |
| **MG-06** | **Sin superposición en un mismo piso:** las huellas (cuadrados de cruces y franjas de 720 de los tramos) no se tocan salvo en el lado donde un tramo llega a su cruce. Una escalera ocupa su huella en **los dos** pisos que une.                                                                                                                                                              | error |
| **MG-07** | **Todo conectado:** desde `entry` se llega a todos los cruces. `entry.facing` es un lado con tramo.                                                                                                                                                                                                                                                                                            | error |
| **MG-08** | **Paredes:** puertas y decoraciones de pared van en paredes que existen: tramos rectos o curvos (no escaleras) o lados de cruce sin tramo. Caben enteras en su pared (a lo largo y entre 0 y 500 de alto). No se pisan entre sí: dos cosas en la misma pared chocan si se superponen a lo largo **y** en altura (separación ≥ 20). Una puerta no lleva nada encima hasta 40 u sobre su dintel. | error |
| **MG-09** | **A lo sumo una puerta por área** y a lo sumo una del depósito. Una puerta apunta a un área que existe.                                                                                                                                                                                                                                                                                        | error |
| **MG-10** | Un área `active` **sin puerta** en el museo (los visitantes no pueden llegar).                                                                                                                                                                                                                                                                                                                 | aviso |
| **MG-11** | Una puerta de un área `disabled`/`archived`, o del depósito deshabilitado: se guarda, pero **el visitante no la ve** (R-14, R-16). En modo edición se ve marcada.                                                                                                                                                                                                                              | aviso |
| **MG-12** | Un cruce con un solo tramo y sin nada colgado (un pasillo sin salida y vacío).                                                                                                                                                                                                                                                                                                                 | aviso |
| **MG-13** | **Piso:** las decoraciones van dentro del piso de su pieza (no en escaleras). Las **paradas** (`floor`) no invaden la franja de paso (±150 del centro; en un cruce, las franjas hacia cada lado con tramo) ni chocan entre sí. Las **apoyadas** (`floorFlat`) pueden ir en cualquier parte del piso y superponerse: se apilan en el orden de la lista.                                         | error |
| **MG-14** | **Techo:** las decoraciones van dentro del techo de su pieza (en una escalera, en su techo plano). Las **colgadas** (`ceiling`) dejan al menos 320 de altura libre y no chocan entre sí; las **pegadas** (`ceilingFlat`) pueden superponerse.                                                                                                                                                  | error |
| **MG-15** | **Acabados:** cada acabado apunta a un objeto visual `surface` del tipo que corresponde (`wall` en paredes, etc.). Si el objeto se archiva o borra, se usa el acabado provisorio (R-18 avisa de sus usos).                                                                                                                                                                                     | error |
| **MG-16** | **Escondites del bichito** (`mascot.md`): en una pared que existe (no en escaleras), dentro de su alto, y no dentro de una puerta (al borde, sí).                                                                                                                                                                                                                                              | error |

**Borrar un área** (R-15, `hardDeleteArea`): en la misma transacción (pasando `req`) se quita su puerta del museo y se incrementa `hall.layoutVersion`. La lectura pública, igual, ignora puertas cuyo destino no existe.

## Lo que se calcula (para el visor, el editor y el bichito)

Todo es puro y determinista. El mismo grafo da siempre el mismo resultado.

- **Recorrido de cada tramo (`edgePath`):** una polilínea 3D por el centro.
  - Recto y escalera: un segmento.
  - Curva: una bezier cúbica que sale y llega perpendicular a los lados, con manijas `bend × distancia`, muestreada.
  - Trae el largo acumulado de cada punto.
- **Geometría (`museumGeometry`):** cuadriláteros con su rol (`wall`, `floor`, `ceiling`, `riser`, `tread`, `stairWall`, `lintel`, `light`) y el tipo de pieza.
  - Las paredes de los lados de un cruce sin tramo se cierran.
  - La escalera lleva techo plano a la altura del piso de arriba, paredes recortadas en diagonal y un dintel en el extremo bajo (como en la demo).
  - Cada cuadrilátero lleva su acabado (el del cruce o tramo, o el del museo) y sus coordenadas de textura en u, para que el patrón no se corte entre piezas.
  - La alfombra sigue el centro de pasillos, curvas, cruces y escalones.
  - Ubica cada puerta y decoración: punto de apoyo, hacia dónde mira, tamaño y piso.
- **Carteles (`signsAt(node)`):** por cada lado por el que se llega a un cruce con 3 o más tramos, una línea por cada otra salida. Cada línea lleva:
  - una flecha relativa (↑ ← →);
  - hasta 2 destinos y "y más";
  - "Sube al…"/"Baja al…" si hay una escalera en ese camino.
  - Los destinos son las puertas **visibles** que se alcanzan sin volver a pasar por ese cruce.
- **Rutas (`routeTo(from, fixture)`):** la más corta (Dijkstra sobre el largo de los tramos) entre una posición y una puerta, cambiando de piso por las escaleras.
  - Termina 420 u antes de la puerta, del lado por el que se llega, mirándola en diagonal.
  - Si no hay camino, devuelve `null`; por MG-07 no debería pasar.
- **Avance sobre rieles:** una posición es `{ edge, s, dir }` (distancia desde `a` y sentido).
  - `step(pos, ds)` avanza sin salirse del tramo.
  - `exitsAt(pos, heading)` devuelve las salidas de un cruce ordenadas y con su flecha relativa.
  - `heading(pos)` y `slope(pos)` dan hacia dónde mira el visitante y si sube o baja.
- **Plano (`planOf(level)`):** las huellas, las puertas con su nombre y las escaleras con "↑/↓ piso", en coordenadas de planta. Lo usan el plano del visor, la alternativa 2D y el editor.
- **Nombres por defecto:** se usan cuando un cruce o un tramo no tiene `name`.
  - Cruces: "Cruce", "Esquina" o "Fondo", según cuántos tramos tengan.
  - Tramos: "Pasillo", "Pasillo curvo" o "Escalera al primer piso".
- **Museo provisorio (`seedMuseum(areas)`):** arma un museo válido con una puerta por área activa y la del depósito. Es una T con un pasillo curvo y, si hay más de 6 áreas, un primer piso. Lo usan `pnpm seed` y "Volver al museo inicial" del editor.

## Criterios de aceptación

| ID       | Criterio (verificable)                                                                                                                                                                                                                     | Test                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| AC-mg-01 | Dado el museo de la demo F (3 pisos, curva, 2 escaleras), `validateMuseum` no devuelve errores.                                                                                                                                            | `src/domain/museum/validate.test.ts`       |
| AC-mg-02 | MG-01: ids repetidos, referencias rotas, `x` no múltiplo de 100 o piso no declarado → un error por cada problema, con su referencia.                                                                                                       | `validate.test.ts`                         |
| AC-mg-03 | MG-02: dos tramos en el mismo lado de un cruce → error en ese lado.                                                                                                                                                                        | `validate.test.ts`                         |
| AC-mg-04 | MG-03/05: pasillo recto entre cruces desalineados, lados que no se miran o de pisos distintos → error; escalera con recorrido 1000 o entre pisos 0 y 2 → error.                                                                            | `validate.test.ts`                         |
| AC-mg-05 | MG-04: una curva entre cruces a 300 u → error de radio; con `bend` 0,552 entre cruces en L a 2000 u → válida.                                                                                                                              | `validate.test.ts`                         |
| AC-mg-06 | MG-06: dos pasillos que se cruzan en un mismo piso → error en ambos; los mismos en pisos distintos → válido; un pasillo debajo de una escalera, en su piso bajo → error.                                                                   | `overlap.test.ts`                          |
| AC-mg-07 | MG-07: un cruce suelto → error; `entry.facing` hacia un lado sin tramo → error.                                                                                                                                                            | `validate.test.ts`                         |
| AC-mg-08 | MG-08: una puerta en una escalera, que no entra en su pared o que pisa otra → error.                                                                                                                                                       | `fixtures.test.ts`                         |
| AC-mg-09 | MG-09/10/11: dos puertas a la misma área → error; área activa sin puerta → aviso; puerta de área deshabilitada → aviso y `visibleFixtures` no la incluye.                                                                                  | `fixtures.test.ts`                         |
| AC-mg-10 | `edgePath` de una curva sale perpendicular al lado `a` y llega perpendicular al lado `b`; su largo es mayor que la distancia recta.                                                                                                        | `path.test.ts`                             |
| AC-mg-11 | `museumGeometry` cierra con pared todo lado de cruce sin tramo y no deja huecos entre una pared de tramo y la de su cruce (los vértices coinciden).                                                                                        | `geometry.test.ts`                         |
| AC-mg-12 | `signsAt` en el cruce en T de la demo, llegando desde la entrada: "← Escultura · Bocetos" y "↑ Grabado · Animación · y más". No lista puertas invisibles (MG-11).                                                                          | `signs.test.ts`                            |
| AC-mg-13 | `routeTo` desde la entrada hasta una puerta del primer piso pasa por la escalera que sube y termina a 420 u de la puerta, mirándola.                                                                                                       | `route.test.ts`                            |
| AC-mg-14 | `step` no se pasa del final del tramo; `exitsAt` en un cruce devuelve ↑/←/→ según hacia dónde se mira.                                                                                                                                     | `rails.test.ts`                            |
| AC-mg-15 | `seedMuseum` con 0, 3 y 10 áreas da museos válidos con una puerta por área activa (y el depósito si está habilitado).                                                                                                                      | `seed.test.ts`                             |
| AC-mg-16 | R-15: borrar un área quita su puerta de `hall.museum` y sube `layoutVersion` en la misma transacción; si algo falla, no cambia nada.                                                                                                       | `tests/int/museum-area-delete.int.spec.ts` |
| AC-mg-17 | El campo `hall.museum` rechaza (validación de Payload, que llama al dominio) un museo con errores aunque se guarde desde el admin o la Local API.                                                                                          | `tests/int/museum-field.int.spec.ts`       |
| AC-mg-18 | MG-08: un cuadro sobre una cartela de la misma pared, sin superponerse en altura → válido; superpuesto → error; algo a 20 u sobre el dintel de una puerta → error.                                                                         | `fixtures.test.ts`                         |
| AC-mg-19 | MG-13: una planta parada a 100 u del centro de un pasillo → error; a 250 → válida; una alfombra apoyada en el centro de un cruce → válida; una planta en una escalera → error.                                                             | `fixtures.test.ts`                         |
| AC-mg-20 | MG-14: una lámpara que cuelga hasta 300 u del piso → error; hasta 340 → válida; dos rosetones pegados superpuestos → válido.                                                                                                               | `fixtures.test.ts`                         |
| AC-mg-21 | MG-15 y acabados: un tramo con `finishes.wall` propio usa ese acabado y el resto, el del museo; un acabado de tipo `floor` puesto en `wall` → error; las coordenadas de textura de dos paredes seguidas continúan (sin salto en la unión). | `geometry.test.ts`                         |

## Precisiones de P5.T2 (2026-12-12)

Lo que la implementación del dominio (`src/domain/museum/`, ver `docs/implementation/museum-domain.md`) tuvo que fijar:

- **Curvas:** las manijas miden `bend × max(|dx|, |dz|)` entre los puntos medios de los lados. Con 0,552 y una L simétrica es un cuarto de círculo. Se muestrean 24 tramos.
- **Formato primero:** si hay errores de MG-01, `validateMuseum` devuelve solo esos. Las demás reglas necesitan referencias que existan.
- **Superposición (MG-06):** tocarse vale; chocan las piezas que se meten más de 1 u una en la otra.
- **Tamaños:** el alto de una puerta es su ancho por la proporción de su dibujo (el propio, el de su área o el del depósito; sin dibujo, 2). El de una decoración, igual (sin dibujo, 1). Una decoración de pared sin `base` apoya en el piso.
- **Piso y techo:** lo parado y lo colgado ocupa un círculo del ancho del dibujo; lo apoyado y lo pegado, el rectángulo del dibujo girado por `rotation`. Una decoración colgada sin `drop` toca el techo con su borde de arriba, y el dibujo tiene que entrar debajo del techo.
- **Escaleras:** escalones de 18 u de alto como máximo; el techo es plano a la altura del techo del piso de arriba, y el dintel cierra entre el techo del cruce de abajo y ese techo.
- **Rieles:** van de centro a centro de los cruces. Una puerta en la pared de un cruce se alcanza parando sobre el tramo por el que se llega, 60 u antes del centro (420 de la pared).
- **Carteles:** los destinos salen en orden de recorrido a lo ancho (por cantidad de tramos); en cada tramo, en el orden en que se pasan.
- **Texturas:** el patrón sigue sin saltos entre paredes que están en la misma línea. En una curva sigue a lo largo de la pared, y puede saltar en la unión con la pieza siguiente.
- **MG-12:** no avisa en la entrada ni en un cruce sin salida cuyo único tramo tiene algo colgado.
- **Museo provisorio:** en planta baja entran 6 áreas y el depósito; el primer piso suma pasillos de 8 puertas en fila, con una puerta al fondo.

## Precisiones de P5.T3 (2026-12-13)

- **Validación del campo:** primero la forma (zod en `src/server/museum/shape.ts`: tipos, sin reglas) y después `validateMuseum`. El error lista hasta 3 problemas con su regla y su pieza ("… (MG-01, cruce X)") y cuántos más hay. Los avisos no bloquean.
- **Un museo que no cambió no se vuelve a validar.** Así, guardar otro campo de la sala (el fondo, el bichito) no queda bloqueado por algo que cambió afuera del museo.
- **`layoutVersion`:** todo cambio de `museum` la sube (también desde el admin), salvo que quien escribe ya la haya subido (`saveMuseumGraph`, con `context.museumSave`).
- **R-15:** el `beforeDelete` de áreas quita su puerta. Ese guardado no se valida (quitar una puerta no rompe nada).
- **R-18:** un objeto visual usado como puerta, decoración o acabado del museo no se borra ni se archiva; el aviso dice dónde ("Museo 3D (decoración "cuadro")").
- **Proporción de un dibujo:** alto / ancho del medio de su estado `idle` (o del primero).
- **Seed:** `pnpm seed` arma el museo provisorio al final, solo si `hall.museum` está vacío, con las áreas activas en orden de creación.

## Fuera de alcance

- **Ángulos:** cruces con más de 4 lados o lados en diagonal. Los tramos curvos ya permiten cualquier dirección entre cruces.
- **Piezas que no son de v1:** salas abiertas (un espacio grande sin pasillos), rampas, ascensores y escaleras curvas o de caracol. Son piezas nuevas en el futuro.
- **Medidas por pieza:** pasillos de distinto ancho o alto.
- **Lo que ve cada uno:** cómo se dibuja, la cámara y la guía en pantalla (`museum-view.md`); la interfaz del editor y la acción de guardado (`plan-editor.md`); los escondites del bichito (`mascot.md`).

## Decisiones del dueño (2026-12-11)

Aceptadas las cuatro de abajo. Además pidió **decoraciones en piso, paredes y techo**: se agregaron los acabados por pieza y las decoraciones `wall`, `floor`, `floorFlat`, `ceiling` y `ceilingFlat` (MG-13…MG-15, AC-mg-18…21).

### Propuestas originales

1. **JSON en `hall.museum`**, validado por el dominio, en vez de colecciones de Payload para cruces y tramos. Lo recomiendo: el museo se guarda entero y las reglas cruzan todo. La contra es que en el admin no se edita a mano (solo desde el editor).
2. **Cruces con 4 lados cardinales y grilla de 100.** Lo recomiendo: simplifica el editor y la validación, y las curvas ya dan formas libres. La contra es que no hay cruces en diagonal.
3. **Medidas fijas en v1** (ancho 720, alto 500, entre pisos 750).
4. **Área activa sin puerta = aviso**, no error. La artista puede activar un área antes de colgar su puerta, pero los visitantes no llegan hasta que la cuelgue.
