/** Puertas de la sala principal (A-30, D-01): ubicación automática de las que no tienen posición. Función pura. */

/**
 * Línea de base (%) donde apoyan las puertas sin ubicar (ajuste 2026-12-05, ADR 0004): `y` es la
 * BASE de la puerta. El piso del fondo provisorio empieza en ~83 % del alto; 90 % deja las puertas
 * paradas sobre el piso, todas en la misma línea.
 */
export const HALL_STRIP_Y = 90
/** Ancho (%) de una puerta sin ancho cargado. */
export const HALL_DOOR_WIDTH = 12
/** Alto nominal (%) de una puerta (hacia arriba desde su base); solo decide si dos puertas se pisan. */
export const HALL_DOOR_HEIGHT = 30
/** Separación mínima (%) entre puertas y margen izquierdo de la franja. */
export const HALL_DOOR_GAP = 2

export interface DoorInput {
  /** Identificador estable para correlacionar la entrada con la salida. */
  key: string
  name: string
  x?: number | null
  y?: number | null
  width?: number | null
  z?: number | null
  /** Profundidad (`depth`) de la capa de la escena donde va; vacío o inexistente → 0. */
  layer?: number | null
}

export interface PlacedDoor {
  key: string
  name: string
  x: number
  y: number
  width: number
  z: number
  /** `depth` de la capa que existe en la escena (0 si la pedida no existe). */
  layer: number
  /** `true` si la posición la calculó el sistema (A-30). `y` siempre es la base de la puerta. */
  auto: boolean
}

interface Box {
  x: number
  y: number
  w: number
}

function hits(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.w + HALL_DOOR_GAP &&
    b.x < a.x + a.w + HALL_DOOR_GAP &&
    a.y < b.y + HALL_DOOR_HEIGHT &&
    b.y < a.y + HALL_DOOR_HEIGHT
  )
}

/**
 * A-30 / AC-hall-03 / AC-hall-09: respeta las posiciones cargadas (`x` e `y`, la BASE de la puerta);
 * las demás se reparten en la franja libre sobre el piso (base y = 90 %, ancho 12 %), de izquierda
 * a derecha por nombre, sin pisar a ninguna otra y todas en la misma línea de base. Si la franja
 * se llena, sube una fila de puerta. `layerDepths` son los `depth` de las
 * capas de la escena; una capa pedida que no existe cae a la de depth 0.
 * Devuelve las puertas en el mismo orden de entrada.
 */
export function placeDoors(doors: DoorInput[], layerDepths: number[] = [0]): PlacedDoor[] {
  const layerOf = (layer?: number | null) =>
    layer !== null && layer !== undefined && layerDepths.includes(layer) ? layer : 0

  const result = new Map<string, PlacedDoor>()
  const taken: Box[] = []
  const pending: DoorInput[] = []

  for (const d of doors) {
    if (d.x !== null && d.x !== undefined && d.y !== null && d.y !== undefined) {
      const width = d.width ?? HALL_DOOR_WIDTH
      result.set(d.key, {
        key: d.key,
        name: d.name,
        x: d.x,
        y: d.y,
        width,
        z: d.z ?? 0,
        layer: layerOf(d.layer),
        auto: false,
      })
      taken.push({ x: d.x, y: d.y, w: width })
    } else {
      pending.push(d)
    }
  }

  // Bases de cada fila: la del piso y, si se llena, una puerta más arriba (y otra más)
  const rows = [HALL_STRIP_Y, HALL_STRIP_Y - HALL_DOOR_HEIGHT, HALL_STRIP_Y - 2 * HALL_DOOR_HEIGHT]
  const byName = [...pending].sort((a, b) => a.name.localeCompare(b.name, 'es'))
  for (const d of byName) {
    const width = d.width ?? HALL_DOOR_WIDTH
    let spot: Box | null = null
    for (const y of rows) {
      let x = HALL_DOOR_GAP
      while (x + width <= 100) {
        const candidate = { x, y, w: width }
        const blocker = taken.find((t) => hits(candidate, t))
        if (!blocker) {
          spot = candidate
          break
        }
        // saltar al borde derecho del bloqueo
        x = Math.max(x + 1, blocker.x + blocker.w + HALL_DOOR_GAP)
      }
      if (spot) break
    }
    // Sin lugar en ninguna fila: se apila sobre el borde izquierdo de la franja (siempre se muestra).
    spot ??= { x: HALL_DOOR_GAP, y: HALL_STRIP_Y, w: width }
    taken.push(spot)
    result.set(d.key, {
      key: d.key,
      name: d.name,
      x: spot.x,
      y: spot.y,
      width,
      z: d.z ?? 0,
      layer: layerOf(d.layer),
      auto: true,
    })
  }

  return doors.map((d) => result.get(d.key) as PlacedDoor)
}
