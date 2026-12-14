/**
 * La escena de la entrada (spec `entrance-editor.md`, "Problemas" y "Límites de la escena"; P5.T10).
 * Pura: sin Payload ni React. La usan el editor (con cada cambio) y `saveEntranceScene` (en el
 * servidor, con lo que hay en la base).
 *
 * Coordenadas (A-30, ADR 0004): `x` es el borde izquierdo y `width` el ancho, en % del ANCHO de la
 * escena; `y` es la BASE del objeto, en % del ALTO. El alto de un objeto sale de su dibujo:
 * `alto% = width × (ancho/alto de la escena) ÷ (ancho/alto del dibujo)`.
 * El margen `bleed` está en % del ancho; en vertical equivale a `bleed × proporción`.
 */

export const SCENE_ASPECTS = ['16/9', '4/3', '3/2', '1/1'] as const
export type SceneAspect = (typeof SCENE_ASPECTS)[number]

/** ES-01 y "Límites de la escena". */
export const SCENE_LIMITS = {
  layers: 8,
  objects: 60,
  spots: 12,
  maxBleed: 20,
  minWidth: 1,
  maxWidth: 100,
} as const

/** Vista celular (ES-07): una pantalla de 390 × 844 con la escena al alto de la pantalla. */
export const PHONE = { width: 390, height: 844 } as const

export interface EntranceObject {
  visual: number
  x: number
  y: number
  width: number
  z: number
  link: string | null
}

export interface EntranceLayer {
  depth: number
  objects: EntranceObject[]
}

export interface EntranceScene {
  aspect: SceneAspect
  bleed: number
  layers: EntranceLayer[]
}

export interface EntranceSpot {
  x: number
  y: number
  side: 'left' | 'right' | 'bottom'
}

export interface EntranceDoc {
  scene: EntranceScene
  mascotSpots: EntranceSpot[]
  mascotEnabled: boolean
}

/** Lo que la validación necesita de la base. */
export interface SceneContext {
  /** Por id: estado y proporción del dibujo (ancho/alto del `idle`; `null` si no se sabe). */
  visuals: Map<number, { status: 'active' | 'archived'; ratio: number | null }>
  /** Por slug. */
  areas: Map<string, { status: string }>
  storageEnabled: boolean
}

export type SceneRule = 'ES-01' | 'ES-02' | 'ES-03' | 'ES-04' | 'ES-05' | 'ES-06' | 'ES-07'

export interface SceneRef {
  layer: number
  object: number
}

export interface SceneIssue {
  rule: SceneRule
  level: 'error' | 'warning'
  /** El objeto (índices de capa y de objeto); sin `ref`, es de la escena. */
  ref?: SceneRef
  message: string
}

const EPS = 1e-6
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

/** Ancho ÷ alto de la escena (`'16/9'` → 1,78). */
export function aspectRatio(aspect: string): number {
  const [w, h] = aspect.split('/').map(Number)
  return w && h ? w / h : 16 / 9
}

export interface SceneBounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

/** El rectángulo donde tiene que quedar entero cada objeto: la escena más su margen. */
export function sceneBounds(scene: Pick<EntranceScene, 'aspect' | 'bleed'>): SceneBounds {
  const b = Math.min(SCENE_LIMITS.maxBleed, Math.max(0, scene.bleed || 0))
  const v = b * aspectRatio(scene.aspect)
  return { minX: -b, maxX: 100 + b, minY: -v, maxY: 100 + v }
}

/** Alto del objeto en % del alto de la escena; `null` sin la proporción del dibujo. */
export function objectHeight(width: number, aspect: string, ratio: number | null): number | null {
  if (!ratio || !(ratio > 0)) return null
  return (width * aspectRatio(aspect)) / ratio
}

export interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

export function objectBox(
  o: Pick<EntranceObject, 'x' | 'y' | 'width'>,
  aspect: string,
  ratio: number | null,
): Box {
  const h = objectHeight(o.width, aspect, ratio) ?? 0
  return { left: o.x, right: o.x + o.width, top: o.y - h, bottom: o.y }
}

/** ES-02: el objeto entero dentro de la escena más su margen. */
export function isInside(box: Box, bounds: SceneBounds): boolean {
  return (
    box.left >= bounds.minX - EPS &&
    box.right <= bounds.maxX + EPS &&
    box.top >= bounds.minY - EPS &&
    box.bottom <= bounds.maxY + EPS
  )
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const round = (v: number) => Math.round(v * 100) / 100 + 0 // sin -0

/**
 * Lo frena contra el borde (arrastre, flechas, campos): el ancho no pasa del que entra y la
 * posición queda adentro. Redondea a centésimas.
 */
export function clampObject<T extends Pick<EntranceObject, 'x' | 'y' | 'width'>>(
  o: T,
  scene: Pick<EntranceScene, 'aspect' | 'bleed'>,
  ratio: number | null,
): T {
  const bounds = sceneBounds(scene)
  let width = clamp(
    o.width,
    SCENE_LIMITS.minWidth,
    Math.min(SCENE_LIMITS.maxWidth, bounds.maxX - bounds.minX),
  )
  // el alto tampoco puede pasar del lienzo
  const h0 = objectHeight(width, scene.aspect, ratio)
  if (h0 !== null && h0 > bounds.maxY - bounds.minY) {
    width = Math.max(SCENE_LIMITS.minWidth, (width * (bounds.maxY - bounds.minY)) / h0)
  }
  const h = objectHeight(width, scene.aspect, ratio) ?? 0
  const x = clamp(o.x, bounds.minX, bounds.maxX - width)
  const y = clamp(o.y, bounds.minY + h, bounds.maxY)
  return { ...o, x: round(x), y: round(y), width: round(width) }
}

/** ES-03: camino interno (`/…`), sin `//host`, espacios, `\` ni protocolo. */
export function isInternalLink(link: string): boolean {
  return /^\/(?!\/)[^\s\\]*$/.test(link)
}

/** Parte visible de la escena (en % del ancho) al entrar desde un celular: centrada (Scene.tsx). */
export function phoneVisibleRange(aspect: string): { from: number; to: number } {
  const sceneWidth = PHONE.height * aspectRatio(aspect)
  if (sceneWidth <= PHONE.width) return { from: 0, to: 100 }
  const half = ((PHONE.width / sceneWidth) * 100) / 2
  return { from: 50 - half, to: 50 + half }
}

export const hasSceneErrors = (issues: SceneIssue[]) => issues.some((i) => i.level === 'error')

/** ES-01…ES-07 (spec `entrance-editor.md`, "Problemas"). */
export function validateEntranceScene(doc: EntranceDoc, ctx: SceneContext): SceneIssue[] {
  const issues: SceneIssue[] = []
  const { scene } = doc
  const err = (rule: SceneRule, message: string, ref?: SceneRef) =>
    issues.push({ rule, level: 'error', message, ...(ref ? { ref } : {}) })
  const warn = (rule: SceneRule, message: string, ref?: SceneRef) =>
    issues.push({ rule, level: 'warning', message, ...(ref ? { ref } : {}) })

  // ES-01: forma
  if (!SCENE_ASPECTS.includes(scene.aspect))
    err('ES-01', `Proporción desconocida: ${scene.aspect}.`)
  if (!finite(scene.bleed) || scene.bleed < 0 || scene.bleed > SCENE_LIMITS.maxBleed)
    err('ES-01', `El margen va de 0 a ${SCENE_LIMITS.maxBleed} %.`)
  if (scene.layers.length > SCENE_LIMITS.layers)
    err('ES-01', `Hay ${scene.layers.length} capas; el máximo es ${SCENE_LIMITS.layers}.`)
  const total = scene.layers.reduce((n, l) => n + l.objects.length, 0)
  if (total > SCENE_LIMITS.objects)
    err('ES-01', `Hay ${total} objetos; el máximo es ${SCENE_LIMITS.objects}.`)
  if (doc.mascotSpots.length > SCENE_LIMITS.spots)
    err('ES-01', `Hay ${doc.mascotSpots.length} escondites; el máximo es ${SCENE_LIMITS.spots}.`)
  for (const s of doc.mascotSpots) {
    if (![s.x, s.y].every((v) => finite(v) && v >= 0 && v <= 100)) {
      err('ES-01', 'Un escondite quedó fuera de la escena.')
      break
    }
  }

  const bounds = sceneBounds(scene)
  const phone = phoneVisibleRange(scene.aspect)
  let toMuseum = false

  scene.layers.forEach((layer, li) => {
    if (!finite(layer.depth)) err('ES-01', `La capa ${li + 1} tiene una profundidad inválida.`)
    layer.objects.forEach((o, oi) => {
      const ref = { layer: li, object: oi }
      const label = `Objeto ${oi + 1} de la capa ${li + 1}`
      if (![o.x, o.y, o.width, o.z].every(finite)) {
        err('ES-01', `${label}: tiene números inválidos.`, ref)
        return
      }
      if (o.width < SCENE_LIMITS.minWidth || o.width > SCENE_LIMITS.maxWidth)
        err('ES-01', `${label}: el ancho va de 1 a 100 %.`, ref)

      // ES-04: R-18
      const visual = ctx.visuals.get(o.visual)
      if (!visual) err('ES-04', `${label}: su dibujo ya no existe.`, ref)
      else if (visual.status === 'archived')
        err('ES-04', `${label}: su dibujo está archivado.`, ref)

      // ES-02
      const box = objectBox(o, scene.aspect, visual?.ratio ?? null)
      if (!isInside(box, bounds)) err('ES-02', `${label}: queda fuera de la escena.`, ref)

      if (o.link === null || o.link === '') return
      // ES-03
      if (!isInternalLink(o.link)) {
        err(
          'ES-03',
          `${label}: el link tiene que ser una dirección del sitio que empiece con "/".`,
          ref,
        )
        return
      }
      if (o.link === '/museo') toMuseum = true
      // ES-06
      const area = /^\/area\/([^/?#]+)/.exec(o.link)
      if (area) {
        const found = ctx.areas.get(decodeURIComponent(area[1]!))
        if (!found || found.status !== 'active')
          warn('ES-06', `${label}: lleva a una sala que no está abierta; se verá sin link.`, ref)
      }
      if (/^\/deposito(\/|$|\?)/.test(o.link) && !ctx.storageEnabled)
        warn('ES-06', `${label}: lleva al depósito, que está apagado; se verá sin link.`, ref)
      // ES-07
      if (box.left < phone.from - EPS || box.right > phone.to + EPS)
        warn('ES-07', `${label}: en el celular, al entrar, queda cortado o fuera de la vista.`, ref)
    })
  })

  // ES-05
  if (!toMuseum)
    warn(
      'ES-05',
      'Ningún objeto lleva al museo: los visitantes verán la cartela "Entrar al museo".',
    )
  return issues
}

export interface SnapTarget {
  /** Centros (x) y bases (y) contra los que se pega. */
  xs: number[]
  ys: number[]
}

/** Distancia de pegado (%, AC-ee-04). */
export const SNAP = 0.5

/** Centro y bordes de la escena + centros y bases de los demás objetos. */
export function snapTargets(others: Box[]): SnapTarget {
  return {
    xs: [50, ...others.map((b) => (b.left + b.right) / 2)],
    ys: [100, ...others.map((b) => b.bottom)],
  }
}

/**
 * AC-ee-04: al arrastrar, el centro del objeto se pega a un centro (o al centro de la escena), sus
 * bordes a los de la escena y su base a otra base, dentro de 0,5 %. Con Shift (`off`), no.
 */
export function snapMove(
  o: Pick<EntranceObject, 'x' | 'y' | 'width'>,
  targets: SnapTarget,
  off = false,
): { x: number; y: number; guides: { x?: number; y?: number } } {
  if (off) return { x: o.x, y: o.y, guides: {} }
  let x = o.x
  let y = o.y
  const guides: { x?: number; y?: number } = {}
  const center = o.x + o.width / 2
  let best = SNAP + EPS
  for (const t of targets.xs) {
    const d = Math.abs(center - t)
    if (d < best) {
      best = d
      x = t - o.width / 2
      guides.x = t
    }
  }
  for (const edge of [0, 100]) {
    const d = Math.min(Math.abs(o.x - edge), Math.abs(o.x + o.width - edge))
    if (d < best) {
      best = d
      x = Math.abs(o.x - edge) <= Math.abs(o.x + o.width - edge) ? edge : edge - o.width
      guides.x = edge
    }
  }
  let bestY = SNAP + EPS
  for (const t of targets.ys) {
    const d = Math.abs(o.y - t)
    if (d < bestY) {
      bestY = d
      y = t
      guides.y = t
    }
  }
  return { x, y, guides }
}
