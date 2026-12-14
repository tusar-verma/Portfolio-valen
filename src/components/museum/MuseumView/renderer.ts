/**
 * El lienzo del museo 3D (museum-view.md → "Dibujo", P5.T4): three.js directo, sin fiber
 * (ADR-0006). Convierte `museumGeometry` del dominio en mallas (una por material), pone las puertas
 * y decoraciones como planos que se pueden apuntar y los carteles de los cruces. Dibuja **solo
 * cuando algo cambia**: un único `requestAnimationFrame` que se pide con `invalidate()` y sigue
 * mientras `beforeFrame` diga que hay movimiento.
 *
 * Solo importa de `three` lo que usa (el build deja afuera el resto).
 */

import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  ClampToEdgeWrapping,
  Color,
  DoubleSide,
  Fog,
  FrontSide,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'

import { HALF_WIDTH, levelY, SIDE_VEC, WALL_HEIGHT } from '@/domain/museum/constants'
import { museumGeometry, type FixturePlacement, type Quad } from '@/domain/museum/geometry'
import { signsAt } from '@/domain/museum/signs'
import type { MuseumContext, MuseumGraph, SurfaceKind, Vec3 } from '@/domain/museum/types'
import type { MuseumImage, MuseumVisual } from '@/server/queries/museum'

import {
  genericDoor,
  plaque,
  PROVISIONAL_REPEAT,
  provisionalSurface,
  signBoard,
  type ThemeColors,
} from './canvas-art'
import { FOG_START, TIERS, type Tier } from './quality'
import type { DoorLinkView } from './ui'

export interface CameraPose {
  /** Ojo (u). */
  p: Vec3
  yaw: number
  pitch: number
}

export interface RendererInput {
  canvas: HTMLCanvasElement
  graph: MuseumGraph
  ctx: MuseumContext
  visuals: MuseumVisual[]
  doors: DoorLinkView[]
  theme: ThemeColors
  tier: Tier
  /** Piso donde se arranca: sus texturas se piden primero. */
  startLevel: number
  /** Cada cuadro: avanzar el movimiento. Devuelve la pose y si hay que seguir dibujando. */
  beforeFrame: (dtMs: number) => { pose: CameraPose; more: boolean }
  /** Duración de cada cuadro dibujado (para medir la fluidez). */
  onFrame?: (ms: number) => void
  onContextLost?: () => void
  /** Editor de plano (AC-pe-17): las decoraciones también se pueden señalar (`pick`). */
  pickDecor?: boolean
}

export interface RendererStats {
  drawCalls: number
  textureBytes: number
  frames: number
}

export interface SpotProjection {
  camera: Vec3
  ndc: { x: number; y: number; z: number }
  /** px desde la esquina de arriba a la izquierda del lienzo */
  px: [number, number]
  dist: number
  occluded: boolean
  /** rad */
  vfov: number
  width: number
  height: number
}

export interface MuseumRenderer {
  invalidate(): void
  resize(width: number, height: number): void
  /** Puerta (o, con `pickDecor`, decoración) bajo el punto (coordenadas normalizadas −1…1). */
  pick(x: number, y: number): string | null
  setHover(fixture: string | null): void
  /** Niebla, densidad de píxeles y texturas (el antialias necesita un lienzo nuevo). */
  setTier(tier: Tier): void
  stats(): RendererStats
  /** Se detiene del todo (pestaña oculta, plano a la vista). */
  setPaused(paused: boolean): void
  /**
   * Bichito (mascot.md): dónde cae un punto en pantalla y si una pared lo tapa. Lanza un rayo: se
   * llama al evaluar los escondites, no en cada cuadro.
   */
  probe(point: Vec3): SpotProjection
  dispose(): void
}

const SURFACE_OF: Record<Quad['role'], SurfaceKind> = {
  wall: 'wall',
  stairWall: 'wall',
  lintel: 'wall',
  floor: 'floor',
  tread: 'floor',
  riser: 'floor',
  ceiling: 'ceiling',
  runner: 'runner',
}

/** Los escalones de frente, un poco más oscuros: dan volumen sin luces calculadas. */
const SHADE: Partial<Record<Quad['role'], number>> = { riser: 0.82, lintel: 0.92 }

const EYE = 250

/** La imagen más chica que alcanza `want` de ancho (o la más grande que haya). */
export function pickSize(image: MuseumImage, want: number) {
  return image.sizes.find((s) => s.width >= want) ?? image.sizes[image.sizes.length - 1]
}

export function createMuseumRenderer(input: RendererInput): MuseumRenderer {
  const { canvas, graph, ctx, theme } = input
  let tier = input.tier
  let settings = TIERS[tier]
  const renderer = new WebGLRenderer({
    canvas,
    antialias: settings.antialias,
    powerPreference: 'low-power',
  })
  renderer.outputColorSpace = SRGBColorSpace
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, settings.pixelRatio))

  const scene = new Scene()
  const bg = new Color(theme.wall)
  scene.background = bg
  scene.fog = new Fog(bg, FOG_START, settings.fogEnd)
  const camera = new PerspectiveCamera(70, 1, 10, settings.fogEnd + 500)
  camera.rotation.order = 'YXZ'

  const geometry = museumGeometry(graph, ctx)
  const visualById = new Map(input.visuals.map((v) => [v.id, v]))
  const disposables: Array<{ dispose(): void }> = []
  let textureBytes = 0

  // ── texturas
  const loader = new TextureLoader()
  loader.setCrossOrigin('anonymous')
  const queue: Array<{ level: number; run: () => void }> = []

  function prepare(t: Texture, repeat: boolean) {
    t.colorSpace = SRGBColorSpace
    t.wrapS = t.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping
    t.minFilter = LinearMipmapLinearFilter
    t.anisotropy = Math.min(settings.anisotropy, renderer.capabilities.getMaxAnisotropy())
    disposables.push(t)
    return t
  }

  function fromCanvas(c: HTMLCanvasElement, repeat = false) {
    textureBytes += c.width * c.height * 4 * 1.33
    return prepare(new CanvasTexture(c), repeat)
  }

  /** Pide una imagen y la pone en el material cuando llega (sin bloquear el primer cuadro). */
  function loadInto(
    material: MeshBasicMaterial,
    image: MuseumImage,
    want: number,
    level: number,
    repeat: boolean,
  ) {
    queue.push({
      level,
      run: () => {
        const size = pickSize(image, Math.min(want, settings.textureSize))
        loader.load(size.url, (t) => {
          if (disposed) return t.dispose()
          textureBytes += size.width * size.height * 4 * 1.33
          material.map?.dispose()
          material.map = prepare(t, repeat)
          material.color.set(0xffffff)
          material.needsUpdate = true
          invalidate()
        })
      },
    })
  }

  // ── superficies: una malla por (superficie, acabado, sombra)
  /** Para el rayo del bichito (paredes que pueden tapar un escondite). */
  const walls: Mesh[] = []
  const groups = new Map<string, Quad[]>()
  for (const q of geometry.quads) {
    const key = `${SURFACE_OF[q.role]}|${q.finish ?? 'p'}|${SHADE[q.role] ?? 1}`
    const list = groups.get(key)
    if (list) list.push(q)
    else groups.set(key, [q])
  }
  const provisional = new Map<SurfaceKind, Texture>()
  const provisionalTexture = (kind: SurfaceKind) => {
    let t = provisional.get(kind)
    if (!t) {
      t = fromCanvas(provisionalSurface(kind, theme), true)
      provisional.set(kind, t)
    }
    return t
  }

  for (const [key, quads] of groups) {
    const [kind, finishKey, shadeKey] = key.split('|') as [SurfaceKind, string, string]
    const finish = finishKey === 'p' ? null : Number(finishKey)
    const visual = finish === null ? undefined : visualById.get(finish)
    const repeat = visual?.surface?.repeat ?? PROVISIONAL_REPEAT[kind]
    // las paredes usan el dibujo en todo su alto (museum-graph.md → acabados)
    const vScale = kind === 'wall' ? WALL_HEIGHT : repeat
    const pos = new Float32Array(quads.length * 4 * 3)
    const uv = new Float32Array(quads.length * 4 * 2)
    const index = new Uint32Array(quads.length * 6)
    quads.forEach((q, i) => {
      q.v.forEach((v, k) => pos.set(v, (i * 4 + k) * 3))
      q.uv.forEach((t, k) => uv.set([t[0] / repeat, t[1] / vScale], (i * 4 + k) * 2))
      const b = i * 4
      index.set([b, b + 1, b + 2, b, b + 2, b + 3], i * 6)
    })
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(pos, 3))
    geo.setAttribute('uv', new BufferAttribute(uv, 2))
    geo.setIndex(new BufferAttribute(index, 1))
    const shade = Number(shadeKey)
    const material = new MeshBasicMaterial({
      map: provisionalTexture(kind),
      side: FrontSide,
      color: new Color(shade, shade, shade),
    })
    disposables.push(geo, material)
    const mesh = new Mesh(geo, material)
    scene.add(mesh)
    if (kind === 'wall') walls.push(mesh)
    if (visual?.idle) {
      const level = Math.min(...quads.map((q) => q.level))
      loadInto(material, visual.idle, 1024, level, true)
      if (shade !== 1) material.color.setScalar(shade)
    }
  }

  // ── puertas y decoraciones
  const doorLinks = new Map(input.doors.map((d) => [d.fixture, d]))
  const pickable: Mesh[] = []
  const doorGroups = new Map<string, { group: Group; plaque: MeshBasicMaterial; name: string }>()

  function planeAt(f: FixturePlacement, material: MeshBasicMaterial) {
    const geo = new PlaneGeometry(f.width, f.height)
    // origen en el centro de la base: así crece "desde la base" (D-04)
    geo.translate(0, f.height / 2, 0)
    disposables.push(geo, material)
    const mesh = new Mesh(geo, material)
    const group = new Group()
    group.add(mesh)
    group.position.set(f.anchor[0], f.anchor[1], f.anchor[2])
    const [nx, ny, nz] = f.normal
    if (f.mount === 'floorFlat' || f.mount === 'ceilingFlat') {
      // apoyado o pegado: el plano queda horizontal, con el borde de arriba hacia `forward`
      // (el ancla es el centro del dibujo; el dominio ya lo separó 2 u del piso o del techo)
      const fwd = f.forward ?? [0, -1]
      const up = ny > 0
      group.rotation.order = 'YXZ'
      // acostado, el borde de arriba queda hacia −z (piso) o +z (techo); el giro lo lleva a `forward`
      group.rotation.x = up ? -Math.PI / 2 : Math.PI / 2
      group.rotation.y = up ? Math.atan2(-fwd[0], -fwd[1]) : Math.atan2(fwd[0], fwd[1])
      mesh.position.y = -f.height / 2
    } else {
      group.rotation.y = Math.atan2(nx, nz)
    }
    scene.add(group)
    return { group, mesh }
  }

  for (const f of geometry.fixtures) {
    const link = f.kind === 'door' ? doorLinks.get(f.id) : undefined
    if (f.kind === 'door' && !link) continue // puertas invisibles para el visitante (no llegan)
    const visual = f.visual === null ? undefined : visualById.get(f.visual)
    const standing = f.mount === 'floor' || f.mount === 'ceiling'
    const material = new MeshBasicMaterial({
      transparent: true,
      alphaTest: 0.02,
      side: standing ? DoubleSide : FrontSide,
    })
    if (visual?.idle) {
      material.color.set(theme.wall)
      material.opacity = 0
      // invisible hasta que llega su imagen (fadeIn)
      loadInto(material, visual.idle, 512, f.level, false)
    } else if (f.kind === 'door') {
      material.map = fromCanvas(genericDoor(link!.name, theme))
    } else {
      continue
    }
    const { group, mesh } = planeAt(f, material)
    if (f.kind !== 'door' && input.pickDecor) {
      // AC-pe-17: en la vista previa del editor, un clic en la decoración la selecciona
      mesh.userData.fixture = f.id
      pickable.push(mesh)
    }
    if (f.kind === 'door') {
      mesh.userData.fixture = f.id
      pickable.push(mesh)
      // cartela con el nombre, sobre la puerta
      const pm = new MeshBasicMaterial({ map: fromCanvas(plaque(link!.name, theme)) })
      const pg = new PlaneGeometry(Math.max(f.width, 180), Math.max(f.width, 180) * (96 / 512))
      pg.translate(0, f.height + 30, 1)
      disposables.push(pm, pg)
      const plaqueMesh = new Mesh(pg, pm)
      plaqueMesh.userData.fixture = f.id
      pickable.push(plaqueMesh)
      group.add(plaqueMesh)
      if (!link!.visible) {
        // modo edición: puerta que el visitante no ve (MG-11), marcada "no publicado"
        material.opacity = 0.45
        material.transparent = true
      }
      doorGroups.set(f.id, { group, plaque: pm, name: link!.name })
    }
  }

  // la opacidad de las puertas y decoraciones dibujadas vuelve a 1 cuando llega su imagen
  const fadeIn = (m: MeshBasicMaterial) => {
    if (m.map && m.opacity === 0) m.opacity = 1
  }

  // ── carteles de los cruces (cuelgan del techo del lado por el que se llega)
  for (const n of graph.nodes) {
    for (const sign of signsAt(graph, ctx, n.id)) {
      const lines = sign.lines.map((l) => {
        const names = l.names.length ? `${l.names.join(' · ')}${l.more ? ' · y más' : ''}` : ''
        const floors = l.floors.map((x) => `${x.dir === 'up' ? '↑' : '↓'} ${x.name}`).join(' ')
        return `${l.arrow} ${[names, floors].filter(Boolean).join('  ')}`.trim()
      })
      const board = signBoard(lines, theme)
      const w = 440
      const h = (w * board.height) / board.width
      const geo = new PlaneGeometry(w, h)
      const mat = new MeshBasicMaterial({ map: fromCanvas(board), side: DoubleSide })
      disposables.push(geo, mat)
      const mesh = new Mesh(geo, mat)
      const d = SIDE_VEC[sign.from]
      const out = HALF_WIDTH - 140
      mesh.position.set(
        n.x + d[0] * out,
        levelY(n.level) + WALL_HEIGHT - 40 - h / 2,
        n.z + d[1] * out,
      )
      mesh.rotation.y = Math.atan2(d[0], d[1])
      scene.add(mesh)
    }
  }

  // ── cola de texturas: primero el piso de arranque, el resto cuando el navegador está libre
  queue.sort((a, b) => Math.abs(a.level - input.startLevel) - Math.abs(b.level - input.startLevel))
  const idle =
    typeof window.requestIdleCallback === 'function'
      ? (fn: () => void) => window.requestIdleCallback(fn)
      : (fn: () => void) => window.setTimeout(fn, 200)
  for (const job of queue) {
    if (job.level === input.startLevel) job.run()
    else idle(() => !disposed && job.run())
  }

  // ── bucle: un cuadro solo cuando hace falta
  let raf = 0
  let last = 0
  let frames = 0
  let paused = false
  let disposed = false
  let lastCalls = 0

  function frame(now: number) {
    raf = 0
    if (disposed || paused) return
    const dt = last ? Math.min(now - last, 100) : 16
    const { pose, more } = input.beforeFrame(dt)
    camera.position.set(pose.p[0], pose.p[1] + EYE, pose.p[2])
    camera.rotation.y = pose.yaw
    camera.rotation.x = pose.pitch
    for (const m of scene.children) {
      const mat = (m as Mesh).material as MeshBasicMaterial | undefined
      if (mat) fadeIn(mat)
      else for (const c of m.children) fadeIn((c as Mesh).material as MeshBasicMaterial)
    }
    const t0 = performance.now()
    renderer.render(scene, camera)
    lastCalls = renderer.info.render.calls
    frames++
    input.onFrame?.(last ? now - last : performance.now() - t0)
    last = more ? now : 0
    if (more) raf = requestAnimationFrame(frame)
  }

  function invalidate() {
    if (!raf && !disposed && !paused) raf = requestAnimationFrame(frame)
  }

  const onLost = (e: Event) => {
    e.preventDefault()
    input.onContextLost?.()
  }
  canvas.addEventListener('webglcontextlost', onLost)

  const raycaster = new Raycaster()
  const ndc = new Vector2()
  const size = new Vector2()
  let hovered: string | null = null

  return {
    invalidate,
    resize(width, height) {
      renderer.setSize(width, height, false)
      const aspect = width / Math.max(height, 1)
      camera.aspect = aspect
      // apaisado: ~81° de campo horizontal; vertical: hasta 80° de campo vertical
      const hfov = (81 * Math.PI) / 180
      const vfov = 2 * Math.atan(Math.tan(hfov / 2) / aspect)
      camera.fov = Math.min((vfov * 180) / Math.PI, 80)
      camera.updateProjectionMatrix()
      invalidate()
    },
    probe(point) {
      const p = new Vector3(point[0], point[1], point[2])
      const from = camera.position.clone()
      const dir = p.clone().sub(from)
      const dist = dir.length()
      const n = p.clone().project(camera)
      // el rayo tiene que chocar las paredes de cualquier lado (de atrás también)
      const sides = walls.map((w) => (w.material as MeshBasicMaterial).side)
      walls.forEach((w) => ((w.material as MeshBasicMaterial).side = DoubleSide))
      raycaster.set(from, dir.normalize())
      raycaster.far = Math.max(0, dist - 30)
      const occluded = raycaster.intersectObjects(walls, false).length > 0
      raycaster.far = Infinity
      walls.forEach((w, i) => ((w.material as MeshBasicMaterial).side = sides[i]))
      renderer.getSize(size)
      return {
        camera: [from.x, from.y, from.z],
        ndc: { x: n.x, y: n.y, z: n.z },
        px: [((n.x + 1) / 2) * size.x, ((1 - n.y) / 2) * size.y],
        dist,
        occluded,
        vfov: (camera.fov * Math.PI) / 180,
        width: size.x,
        height: size.y,
      }
    },
    pick(x, y) {
      ndc.set(x, y)
      raycaster.setFromCamera(ndc, camera)
      const hit = raycaster.intersectObjects(pickable, false)[0]
      return (hit?.object.userData.fixture as string | undefined) ?? null
    },
    setHover(fixture) {
      if (fixture === hovered) return
      for (const id of [hovered, fixture]) {
        const d = id ? doorGroups.get(id) : undefined
        if (!d) continue
        const on = id === fixture
        d.group.scale.setScalar(on ? 1.06 : 1)
        d.plaque.map?.dispose()
        d.plaque.map = fromCanvas(plaque(d.name, theme, on))
        d.plaque.needsUpdate = true
      }
      hovered = fixture
      invalidate()
    },
    setTier(next) {
      tier = next
      settings = TIERS[tier]
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, settings.pixelRatio))
      ;(scene.fog as Fog).far = settings.fogEnd
      camera.far = settings.fogEnd + 500
      camera.updateProjectionMatrix()
      invalidate()
    },
    stats: () => ({ drawCalls: lastCalls, textureBytes: Math.round(textureBytes), frames }),
    setPaused(p) {
      paused = p
      if (!p) invalidate()
      else if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
    },
    dispose() {
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      canvas.removeEventListener('webglcontextlost', onLost)
      for (const d of disposables) d.dispose()
      renderer.dispose()
    },
  }
}
