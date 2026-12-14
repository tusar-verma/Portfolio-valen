/**
 * Planificador del bichito (spec `mascot.md`, P5.T8): cuándo y dónde se asoma, qué frase dice y
 * cuánto tarda en volver después de huir. Puro: el azar (`rng`, en [0, 1)) y la hora (`now`, en ms)
 * entran como argumentos. Lo usan la entrada, las salas y el museo 3D; el componente `Mascot` solo
 * lo conecta con `setTimeout`, los escondites visibles y el dibujo.
 */

export interface MascotConfig {
  /** s */
  minDelay: number
  /** s */
  maxDelay: number
  /** 0–1 */
  chance: number
  phrases: string[]
  /** Cuánto se queda asomado (ms). */
  showMs: number
  /** Después de huir, la espera se multiplica por esto (D-09). */
  fleeCooldownFactor: number
}

export const DEFAULT_MASCOT: MascotConfig = {
  minDelay: 20,
  maxDelay: 60,
  chance: 0.5,
  phrases: ['¡¡clickeameee!!'],
  showMs: 6000,
  fleeCooldownFactor: 2,
}

export type MascotState =
  | { kind: 'waiting'; until: number; lastSpot?: string; lastPhrase?: number }
  | { kind: 'showing'; spot: string; phrase: number; until: number }
  | { kind: 'fleeing'; until: number; lastSpot: string; lastPhrase: number }

export type MascotEvent =
  | { type: 'tick'; now: number; visibleSpots: readonly string[] }
  | { type: 'click'; now: number }
  | { type: 'spotHidden'; now: number; spot: string }

type Rng = () => number

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * AC-mas-04: lo que venga del global, corregido. Valores faltantes o rotos → los de por defecto;
 * esperas negativas → 0; `minDelay > maxDelay` → se invierten; `chance` se recorta a 0–1; frases
 * vacías se descartan (sin ninguna, la de por defecto). Nunca lanza.
 */
export function normalizeMascotConfig(raw: {
  minDelay?: number | null
  maxDelay?: number | null
  chance?: number | null
  phrases?: readonly (string | null | undefined)[] | null
}): MascotConfig {
  let min = finite(raw.minDelay) ? Math.max(0, raw.minDelay) : DEFAULT_MASCOT.minDelay
  let max = finite(raw.maxDelay) ? Math.max(0, raw.maxDelay) : DEFAULT_MASCOT.maxDelay
  if (min > max) [min, max] = [max, min]
  const chance = finite(raw.chance) ? Math.min(1, Math.max(0, raw.chance)) : DEFAULT_MASCOT.chance
  const phrases = (raw.phrases ?? [])
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter((p) => p.length > 0)
  return {
    ...DEFAULT_MASCOT,
    minDelay: min,
    maxDelay: max,
    chance,
    phrases: phrases.length > 0 ? phrases : DEFAULT_MASCOT.phrases,
  }
}

/** D-08: una espera al azar entre `minDelay` y `maxDelay` (ms). */
const delayMs = (cfg: MascotConfig, rng: Rng, factor = 1) =>
  (cfg.minDelay + rng() * (cfg.maxDelay - cfg.minDelay)) * factor * 1000

const pick = <T>(items: readonly T[], rng: Rng): T =>
  items[Math.min(items.length - 1, Math.floor(rng() * items.length))]

/** D-10: sin repetir el anterior si hay alternativa. */
function pickOther<T>(items: readonly T[], last: T | undefined, rng: Rng): T {
  const others = items.filter((i) => i !== last)
  return pick(others.length > 0 ? others : items, rng)
}

function waiting(until: number, lastSpot?: string, lastPhrase?: number): MascotState {
  const s: MascotState = { kind: 'waiting', until }
  if (lastSpot !== undefined) s.lastSpot = lastSpot
  if (lastPhrase !== undefined) s.lastPhrase = lastPhrase
  return s
}

export function initialMascotState(now: number, cfg: MascotConfig, rng: Rng): MascotState {
  return waiting(now + delayMs(cfg, rng))
}

export function nextMascotState(
  state: MascotState,
  event: MascotEvent,
  cfg: MascotConfig,
  rng: Rng,
): MascotState {
  const { now } = event
  switch (state.kind) {
    case 'waiting':
      if (event.type !== 'tick' || now < state.until) return state
      return tryPeek(state, now, event.visibleSpots, cfg, rng)

    case 'fleeing':
      if (event.type !== 'tick' || now < state.until) return state
      // terminó la espera larga: se comporta como una espera cumplida
      return tryPeek(
        waiting(state.until, state.lastSpot, state.lastPhrase) as Extract<
          MascotState,
          { kind: 'waiting' }
        >,
        now,
        event.visibleSpots,
        cfg,
        rng,
      )

    case 'showing':
      if (event.type === 'click') {
        // D-09: huye y tarda al menos el doble en volver
        return {
          kind: 'fleeing',
          until: now + delayMs(cfg, rng, cfg.fleeCooldownFactor),
          lastSpot: state.spot,
          lastPhrase: state.phrase,
        }
      }
      if (event.type === 'spotHidden') {
        if (event.spot !== state.spot) return state
        return waiting(now + delayMs(cfg, rng), state.spot, state.phrase)
      }
      if (now < state.until) return state
      return waiting(now + delayMs(cfg, rng), state.spot, state.phrase)
  }
}

function tryPeek(
  state: Extract<MascotState, { kind: 'waiting' }>,
  now: number,
  visible: readonly string[],
  cfg: MascotConfig,
  rng: Rng,
): MascotState {
  // sin escondites a la vista no se gasta la tirada: espera de nuevo (D-08)
  if (visible.length === 0)
    return waiting(now + delayMs(cfg, rng), state.lastSpot, state.lastPhrase)
  if (rng() >= cfg.chance) {
    return waiting(now + delayMs(cfg, rng), state.lastSpot, state.lastPhrase)
  }
  const spot = pickOther(visible, state.lastSpot, rng)
  const phrase = pickOther(
    cfg.phrases.map((_, i) => i),
    state.lastPhrase,
    rng,
  )
  return { kind: 'showing', spot, phrase, until: now + cfg.showMs }
}
