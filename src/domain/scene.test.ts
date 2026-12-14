import { describe, expect, it } from 'vitest'

import {
  aspectRatio,
  clampObject,
  hasSceneErrors,
  isInternalLink,
  objectBox,
  objectHeight,
  phoneVisibleRange,
  sceneBounds,
  snapMove,
  snapTargets,
  validateEntranceScene,
  type EntranceDoc,
  type EntranceObject,
  type SceneContext,
} from './scene'

const obj = (over: Partial<EntranceObject> = {}): EntranceObject => ({
  visual: 1,
  x: 40,
  y: 90,
  width: 20,
  z: 0,
  link: '/museo',
  ...over,
})

const doc = (objects: EntranceObject[], over: Partial<EntranceDoc['scene']> = {}): EntranceDoc => ({
  scene: { aspect: '16/9', bleed: 0, layers: [{ depth: 0, objects }], ...over },
  mascotSpots: [],
  mascotEnabled: true,
})

const ctx = (over: Partial<SceneContext> = {}): SceneContext => ({
  // dibujo cuadrado: alto% = ancho × 16/9
  visuals: new Map([
    [1, { status: 'active', ratio: 1 }],
    [2, { status: 'archived', ratio: 1 }],
  ]),
  areas: new Map([
    ['pintura', { status: 'active' }],
    ['cerrada', { status: 'disabled' }],
  ]),
  storageEnabled: false,
  ...over,
})

const rules = (d: EntranceDoc, c = ctx()) => validateEntranceScene(d, c).map((i) => i.rule)

describe('scene geometry', () => {
  it('aspect, height, bounds and box', () => {
    expect(aspectRatio('4/3')).toBeCloseTo(4 / 3)
    expect(aspectRatio('raro')).toBeCloseTo(16 / 9)
    expect(objectHeight(9, '16/9', 1)).toBeCloseTo(16)
    expect(objectHeight(9, '16/9', null)).toBeNull()
    expect(sceneBounds({ aspect: '1/1', bleed: 5 })).toEqual({
      minX: -5,
      maxX: 105,
      minY: -5,
      maxY: 105,
    })
    expect(sceneBounds({ aspect: '1/1', bleed: 99 }).maxX).toBe(120)
    expect(objectBox({ x: 10, y: 50, width: 9 }, '16/9', 1)).toMatchObject({
      left: 10,
      right: 19,
      bottom: 50,
    })
  })

  it('AC-ee-15: clampObject keeps the object inside the scene plus its bleed', () => {
    const scene = { aspect: '1/1' as const, bleed: 0 }
    expect(clampObject({ x: 95, y: 50, width: 10 }, scene, 1)).toMatchObject({ x: 90, y: 50 })
    expect(clampObject({ x: -3, y: 5, width: 10 }, scene, 1)).toMatchObject({ x: 0, y: 10 })
    expect(clampObject({ x: -3, y: 5, width: 10 }, { ...scene, bleed: 5 }, 1)).toMatchObject({
      x: -3,
      y: 5,
    })
    // ancho de más: entra justo
    expect(clampObject({ x: 0, y: 100, width: 150 }, scene, 1)).toMatchObject({ width: 100, x: 0 })
    // muy alto (dibujo angosto): el ancho baja para que el alto entre
    const tall = clampObject({ x: 0, y: 100, width: 50 }, scene, 0.25)
    expect(objectHeight(tall.width, '1/1', 0.25)).toBeCloseTo(100)
    // sin proporción conocida: solo horizontal y base
    expect(clampObject({ x: 0, y: 130, width: 10 }, scene, null)).toMatchObject({ y: 100 })
    expect(clampObject({ x: 0, y: 50, width: 0 }, scene, 1).width).toBe(1)
  })

  it('internal links and phone range', () => {
    expect(isInternalLink('/area/pintura')).toBe(true)
    expect(isInternalLink('//evil.com')).toBe(false)
    expect(isInternalLink('https://x')).toBe(false)
    expect(isInternalLink('/a b')).toBe(false)
    expect(isInternalLink('/a\\b')).toBe(false)
    const r = phoneVisibleRange('16/9')
    expect(r.from).toBeGreaterThan(30)
    expect(r.to).toBeLessThan(70)
    expect(phoneVisibleRange('1/1').from).toBeGreaterThan(20)
    expect(phoneVisibleRange('1/3')).toEqual({ from: 0, to: 100 })
  })
})

describe('validateEntranceScene', () => {
  it('a valid scene has no issues', () => {
    expect(validateEntranceScene(doc([obj()]), ctx())).toEqual([])
  })

  it('AC-ee-01: ES-01 to ES-04 are errors with their ref', () => {
    const issues = validateEntranceScene(
      doc([obj({ visual: 2 }), obj({ visual: 9, link: 'https://x' }), obj({ width: 0.5 })]),
      ctx(),
    )
    expect(hasSceneErrors(issues)).toBe(true)
    expect(issues.find((i) => i.rule === 'ES-04' && i.ref?.object === 0)).toBeTruthy()
    expect(issues.find((i) => i.rule === 'ES-04' && i.ref?.object === 1)).toBeTruthy()
    expect(issues.find((i) => i.rule === 'ES-03' && i.ref?.object === 1)).toBeTruthy()
    expect(issues.find((i) => i.rule === 'ES-01' && i.ref?.object === 2)).toBeTruthy()
    expect(rules(doc([obj({ x: Number.NaN })]))).toContain('ES-01')
    expect(rules(doc([obj()], { aspect: '2/1' as never }))).toContain('ES-01')
    expect(rules(doc([obj()], { bleed: 30 }))).toContain('ES-01')
    const many = doc([obj()])
    many.scene.layers = Array.from({ length: 9 }, (_, i) => ({ depth: i, objects: [] }))
    expect(rules(many)).toContain('ES-01')
    expect(rules(doc(Array.from({ length: 61 }, () => obj())))).toContain('ES-01')
    const spots = doc([obj()])
    spots.mascotSpots = Array.from({ length: 13 }, () => ({ x: 1, y: 1, side: 'left' as const }))
    expect(rules(spots)).toContain('ES-01')
    const bad = doc([obj()])
    bad.mascotSpots = [{ x: 120, y: 1, side: 'left' }]
    expect(rules(bad)).toContain('ES-01')
    const depth = doc([obj()])
    depth.scene.layers[0]!.depth = Number.NaN
    expect(rules(depth)).toContain('ES-01')
  })

  it('AC-ee-01: ES-02 with bleed 0 an object touching the edge is valid, 0.1 % over is not; bleed 5 allows 4 %', () => {
    expect(rules(doc([obj({ x: 80, width: 20 })]))).not.toContain('ES-02')
    expect(rules(doc([obj({ x: 80.1, width: 20 })]))).toContain('ES-02')
    expect(rules(doc([obj({ x: 84, width: 20 })], { bleed: 5 }))).not.toContain('ES-02')
    expect(rules(doc([obj({ y: 101 })]))).toContain('ES-02')
  })

  it('AC-ee-02: ES-05/06/07 are warnings', () => {
    const issues = validateEntranceScene(
      doc([
        obj({ link: '/area/cerrada' }),
        obj({ link: '/area/nada' }),
        obj({ link: '/deposito' }),
        obj({ x: 0, link: '/area/pintura' }),
        obj({ link: null }),
      ]),
      ctx(),
    )
    expect(hasSceneErrors(issues)).toBe(false)
    expect(issues.filter((i) => i.rule === 'ES-06')).toHaveLength(3)
    expect(issues.find((i) => i.rule === 'ES-05')).toBeTruthy()
    expect(issues.find((i) => i.rule === 'ES-07' && i.ref?.object === 3)).toBeTruthy()
    expect(rules(doc([obj({ link: '/deposito' })]), ctx({ storageEnabled: true }))).not.toContain(
      'ES-06',
    )
  })
})

describe('snapMove', () => {
  it('AC-ee-04: centre and base snap within 0.5 %; Shift does not', () => {
    const others = [objectBox({ x: 20, y: 80, width: 10 }, '16/9', 1)]
    const t = snapTargets(others)
    expect(snapMove({ x: 20.3, y: 80.4, width: 10 }, t)).toMatchObject({ x: 20, y: 80 })
    expect(snapMove({ x: 20.3, y: 80.4, width: 10 }, t, true)).toMatchObject({ x: 20.3, y: 80.4 })
    expect(snapMove({ x: 44.8, y: 60, width: 10 }, t)).toMatchObject({ x: 45, y: 60 })
    expect(snapMove({ x: 0.3, y: 60, width: 10 }, t).x).toBe(0)
    expect(snapMove({ x: 89.6, y: 60, width: 10 }, t).x).toBe(90)
    expect(snapMove({ x: 60, y: 99.7, width: 10 }, t).y).toBe(100)
  })
})
