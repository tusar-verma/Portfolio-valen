import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MascotData } from '@/server/queries/mascot'

import { installMemoryStorage } from '@/components/editor/lib/test-render'

import { Mascot, MUTE_KEY } from './Mascot'

const data = (over: Partial<MascotData> = {}): MascotData => ({
  config: {
    minDelay: 10,
    maxDelay: 10,
    chance: 1,
    phrases: ['¡¡clickeameee!!'],
    showMs: 6000,
    fleeCooldownFactor: 2,
  },
  size: 8,
  images: {
    idle: { url: '/idle.webp', poster: '/idle-poster.webp' },
    peek: { url: '/peek.webp', poster: '/peek-poster.webp' },
    flee: { url: '/flee.webp', poster: null },
  },
  sounds: ['/chirrido.mp3'],
  ...over,
})
const spots = [{ id: 'a', x: 20, y: 80, side: 'bottom' as const }]

let clock = 0
const now = () => clock
const rng = () => 0
const play = vi.fn(() => Promise.resolve())

function advance(ms: number) {
  clock += ms
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  clock = 0
  play.mockClear()
  installMemoryStorage()
  vi.stubGlobal(
    'Audio',
    vi.fn(function (this: { play: typeof play }) {
      this.play = play
    }),
  )
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const shown = (c: HTMLElement) => c.querySelector('[data-mascot-shown]')

describe('Mascot', () => {
  it('AC-mas-01: peeks after the wait with its phrase, and hides after showMs', () => {
    const { container } = render(<Mascot mascot={data()} spots={spots} rng={rng} now={now} />)
    expect(shown(container)).toBeNull()
    advance(10_000)
    expect(shown(container)?.getAttribute('data-mascot-shown')).toBe('a')
    expect(screen.getByText('¡¡clickeameee!!')).toBeTruthy()
    expect(container.querySelector('img')!.getAttribute('src')).toBe('/peek.webp')
    advance(6000)
    expect(shown(container)).toBeNull()
  })

  it('AC-mas-05: D-11 no sound before the first interaction; after it, yes', () => {
    render(<Mascot mascot={data()} spots={spots} rng={rng} now={now} />)
    advance(10_000)
    expect(play).not.toHaveBeenCalled()
    advance(6000) // se esconde
    fireEvent.pointerDown(window)
    advance(10_000)
    expect(play).toHaveBeenCalledTimes(1)
  })

  it('AC-mas-05: D-11 muted, it never sounds; the mute survives a reload', () => {
    const { unmount } = render(<Mascot mascot={data()} spots={spots} rng={rng} now={now} />)
    const button = screen.getByRole('button', { name: 'Silenciar al bichito' })
    expect(button.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(button)
    expect(localStorage.getItem(MUTE_KEY)).toBe('1')
    unmount()
    render(<Mascot mascot={data()} spots={spots} rng={rng} now={now} />)
    const again = screen.getByRole('button', { name: 'Activar sonido del bichito' })
    expect(again.getAttribute('aria-pressed')).toBe('true')
    fireEvent.keyDown(window, { key: 'a' })
    advance(10_000)
    expect(play).not.toHaveBeenCalled()
  })

  it('AC-mas-05: without sounds there is no mute button', () => {
    render(<Mascot mascot={data({ sounds: [] })} spots={spots} rng={rng} now={now} />)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('AC-mas-03: D-09 a click makes it flee (flee drawing) and it stays away ≥ minDelay × 2', () => {
    const { container } = render(<Mascot mascot={data()} spots={spots} rng={rng} now={now} />)
    advance(10_000)
    fireEvent.click(container.querySelector('img')!)
    expect(container.querySelector('[data-state="flee"] img')!.getAttribute('src')).toBe(
      '/flee.webp',
    )
    advance(700)
    expect(shown(container)).toBeNull()
    advance(18_000) // 10 s × 2 desde el clic: todavía no
    expect(shown(container)).toBeNull()
    advance(1300)
    expect(shown(container)).not.toBeNull()
  })

  it('AC-mas-10: D-05 with reduced motion it uses the poster and fades', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    )
    const { container } = render(<Mascot mascot={data()} spots={spots} rng={rng} now={now} />)
    advance(10_000)
    expect(container.querySelector('img')!.getAttribute('src')).toBe('/peek-poster.webp')
    expect(shown(container)!.getAttribute('data-reduced')).toBe('true')
  })

  it('AC-mas-14: the mascot is aria-hidden and not focusable', () => {
    const { container } = render(<Mascot mascot={data()} spots={spots} rng={rng} now={now} />)
    advance(10_000)
    const layer = container.querySelector('[data-mascot]')!
    expect(layer.getAttribute('aria-hidden')).toBe('true')
    expect(layer.querySelectorAll('a, button, [tabindex]')).toHaveLength(0)
  })

  it('D-08: with the tab hidden the clock pauses', () => {
    const { container } = render(<Mascot mascot={data()} spots={spots} rng={rng} now={now} />)
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    advance(20_000)
    expect(shown(container)).toBeNull()
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    advance(0)
    expect(shown(container)).not.toBeNull()
  })
})
