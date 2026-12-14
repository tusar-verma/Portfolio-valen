import { describe, expect, it } from 'vitest'

import {
  DEFAULT_MASCOT,
  initialMascotState,
  nextMascotState,
  normalizeMascotConfig,
  type MascotConfig,
  type MascotState,
} from './mascot'

/** Azar fijo: devuelve los valores en orden, en ronda. */
const seq = (...values: number[]) => {
  let i = 0
  return () => values[i++ % values.length]
}

const cfg: MascotConfig = {
  minDelay: 10,
  maxDelay: 30,
  chance: 0.5,
  phrases: ['¡hola!', '¡clickeameee!', '¡acá!'],
  showMs: 6000,
  fleeCooldownFactor: 2,
}

describe('mascot scheduler', () => {
  it('AC-mas-01: D-08 the first wait is between minDelay and maxDelay', () => {
    expect(initialMascotState(0, cfg, seq(0))).toEqual({ kind: 'waiting', until: 10_000 })
    expect(initialMascotState(1000, cfg, seq(0.5))).toEqual({ kind: 'waiting', until: 21_000 })
    expect(initialMascotState(0, cfg, seq(0.999999)).until).toBeLessThanOrEqual(30_000)
  })

  it('AC-mas-01: D-08 before `until` a tick changes nothing', () => {
    const s: MascotState = { kind: 'waiting', until: 10_000 }
    expect(nextMascotState(s, { type: 'tick', now: 9999, visibleSpots: ['a'] }, cfg, seq(0))).toBe(
      s,
    )
  })

  it('AC-mas-01: D-08 peeks when the chance hits and a spot is visible', () => {
    const s: MascotState = { kind: 'waiting', until: 10_000 }
    // chance (0.1 < 0.5) → escondite 0 → frase 1
    const next = nextMascotState(
      s,
      { type: 'tick', now: 10_000, visibleSpots: ['a', 'b'] },
      cfg,
      seq(0.1, 0, 0.4),
    )
    expect(next).toEqual({ kind: 'showing', spot: 'a', phrase: 1, until: 16_000 })
  })

  it('AC-mas-01: D-08 a missed chance waits again', () => {
    const s: MascotState = { kind: 'waiting', until: 10_000, lastSpot: 'a', lastPhrase: 2 }
    const next = nextMascotState(
      s,
      { type: 'tick', now: 10_000, visibleSpots: ['a'] },
      cfg,
      seq(0.9, 0),
    )
    expect(next).toEqual({ kind: 'waiting', until: 20_000, lastSpot: 'a', lastPhrase: 2 })
  })

  it('AC-mas-01: D-08 no visible spot waits again without spending the chance', () => {
    const s: MascotState = { kind: 'waiting', until: 10_000 }
    const next = nextMascotState(s, { type: 'tick', now: 12_000, visibleSpots: [] }, cfg, seq(0))
    expect(next).toEqual({ kind: 'waiting', until: 22_000 })
  })

  it('AC-mas-02: D-10 does not repeat the last spot nor the last phrase when there is another', () => {
    const s: MascotState = { kind: 'waiting', until: 0, lastSpot: 'a', lastPhrase: 0 }
    // el azar apunta a 'a' y a la frase 0: se saltean
    const next = nextMascotState(
      s,
      { type: 'tick', now: 0, visibleSpots: ['a', 'b'] },
      cfg,
      seq(0, 0, 0),
    )
    expect(next).toMatchObject({ kind: 'showing', spot: 'b', phrase: 1 })
  })

  it('AC-mas-02: with a single spot and a single phrase it repeats them', () => {
    const one = { ...cfg, phrases: ['¡hola!'] }
    const s: MascotState = { kind: 'waiting', until: 0, lastSpot: 'a', lastPhrase: 0 }
    const next = nextMascotState(s, { type: 'tick', now: 0, visibleSpots: ['a'] }, one, seq(0))
    expect(next).toMatchObject({ kind: 'showing', spot: 'a', phrase: 0 })
  })

  it('AC-mas-01: after showMs it hides and waits, remembering spot and phrase', () => {
    const s: MascotState = { kind: 'showing', spot: 'a', phrase: 1, until: 16_000 }
    expect(
      nextMascotState(s, { type: 'tick', now: 15_999, visibleSpots: ['a'] }, cfg, seq(0)),
    ).toBe(s)
    expect(
      nextMascotState(s, { type: 'tick', now: 16_000, visibleSpots: ['a'] }, cfg, seq(0)),
    ).toEqual({ kind: 'waiting', until: 26_000, lastSpot: 'a', lastPhrase: 1 })
  })

  it('AC-mas-03: D-09 a click while showing flees; the next peek is ≥ minDelay × 2 away', () => {
    const s: MascotState = { kind: 'showing', spot: 'a', phrase: 1, until: 16_000 }
    const fled = nextMascotState(s, { type: 'click', now: 12_000 }, cfg, seq(0))
    expect(fled).toEqual({ kind: 'fleeing', until: 32_000, lastSpot: 'a', lastPhrase: 1 })
    // con el azar al máximo, tampoco supera maxDelay × 2
    const far = nextMascotState(s, { type: 'click', now: 12_000 }, cfg, seq(0.999999))
    expect(far.until).toBeLessThanOrEqual(12_000 + 60_000)
    // mientras huye, nada lo hace volver antes
    expect(
      nextMascotState(fled, { type: 'tick', now: 31_999, visibleSpots: ['a'] }, cfg, seq(0)),
    ).toBe(fled)
    // al terminar, vuelve a esperar (y se asoma según el azar)
    expect(
      nextMascotState(
        fled,
        { type: 'tick', now: 32_000, visibleSpots: ['b'] },
        cfg,
        seq(0.1, 0, 0),
      ),
    ).toMatchObject({ kind: 'showing', spot: 'b' })
  })

  it('AC-mas-03: a click while waiting or fleeing does nothing', () => {
    const w: MascotState = { kind: 'waiting', until: 10 }
    expect(nextMascotState(w, { type: 'click', now: 0 }, cfg, seq(0))).toBe(w)
    const f: MascotState = { kind: 'fleeing', until: 10, lastSpot: 'a', lastPhrase: 0 }
    expect(nextMascotState(f, { type: 'click', now: 0 }, cfg, seq(0))).toBe(f)
  })

  it('AC-mas-04: spotHidden of its own spot hides it early; of another spot, nothing', () => {
    const s: MascotState = { kind: 'showing', spot: 'a', phrase: 0, until: 16_000 }
    expect(nextMascotState(s, { type: 'spotHidden', now: 11_000, spot: 'a' }, cfg, seq(0))).toEqual(
      { kind: 'waiting', until: 21_000, lastSpot: 'a', lastPhrase: 0 },
    )
    expect(nextMascotState(s, { type: 'spotHidden', now: 11_000, spot: 'b' }, cfg, seq(0))).toBe(s)
    const w: MascotState = { kind: 'waiting', until: 10 }
    expect(nextMascotState(w, { type: 'spotHidden', now: 0, spot: 'a' }, cfg, seq(0))).toBe(w)
  })

  it('AC-mas-04: an invalid config is fixed with the defaults and never throws', () => {
    expect(normalizeMascotConfig({ minDelay: 50, maxDelay: 10, chance: 3, phrases: [] })).toEqual({
      ...DEFAULT_MASCOT,
      minDelay: 10,
      maxDelay: 50,
      chance: 1,
    })
    expect(
      normalizeMascotConfig({ minDelay: -5, chance: Number.NaN, phrases: ['  ', null, 'hola'] }),
    ).toMatchObject({ minDelay: 0, chance: DEFAULT_MASCOT.chance, phrases: ['hola'] })
    expect(normalizeMascotConfig({})).toEqual(DEFAULT_MASCOT)
    expect(normalizeMascotConfig({ minDelay: null, maxDelay: null, chance: null })).toEqual(
      DEFAULT_MASCOT,
    )
    // sin frases: una espera igual funciona
    const s = initialMascotState(0, normalizeMascotConfig({ phrases: [] }), seq(0))
    expect(s.kind).toBe('waiting')
  })
})
