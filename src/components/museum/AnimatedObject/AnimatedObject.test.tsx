import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { AnimatedObject } from './AnimatedObject'
import { media, visual } from '../lib/test-fixtures'

afterEach(cleanup)

const imgs = (c: HTMLElement) => [...c.querySelectorAll('img')]

describe('AnimatedObject', () => {
  it('AC-pub-06 / V-04: a missing state falls back to idle', () => {
    const idle = media(1)
    const v = visual(1, [
      { name: 'idle', media: idle },
      { name: 'peek', media: media(2) },
    ])
    const { container } = render(<AnimatedObject visual={v} state="flee" sizes="10vw" />)
    expect(imgs(container)).toHaveLength(1)
    expect(imgs(container)[0].getAttribute('src')).toBe(idle.sizes.shelf!.url)
    expect(container.firstElementChild!.getAttribute('data-state')).toBe('idle')
  })

  it('AC-pub-06 / V-04: with no idle either, the first state is shown', () => {
    const first = media(3)
    const v = visual(2, [
      { name: 'peek', media: first },
      { name: 'flee', media: media(4) },
    ])
    const { container } = render(<AnimatedObject visual={v} sizes="10vw" />)
    expect(imgs(container)[0].getAttribute('src')).toBe(first.sizes.shelf!.url)
  })

  it('AC-pub-06 / V-04: the requested state wins when it exists', () => {
    const peek = media(6)
    const v = visual(3, [{ name: 'idle' }, { name: 'peek', media: peek }])
    const { container } = render(<AnimatedObject visual={v} state="peek" sizes="10vw" />)
    expect(imgs(container)[0].getAttribute('src')).toBe(peek.sizes.shelf!.url)
  })

  it('AC-pub-06: with a drawn hover state both images are stacked (no JS, CSS swaps them)', () => {
    const v = visual(4, [{ name: 'idle' }, { name: 'hover' }])
    const { container } = render(<AnimatedObject visual={v} sizes="10vw" />)
    expect(imgs(container)).toHaveLength(2)
    expect(container.firstElementChild!.getAttribute('data-hint')).toBe('drawn')
    // la imagen de hover es decorativa: no duplica el nombre
    expect(imgs(container)[1].getAttribute('aria-hidden')).toBe('true')
  })

  it('AC-pub-06 / V-06: without a hover state the hint is the code one (glow, no sway)', () => {
    const v = visual(5, [{ name: 'idle' }])
    const { container } = render(<AnimatedObject visual={v} sizes="10vw" />)
    expect(imgs(container)).toHaveLength(1)
    expect(container.firstElementChild!.getAttribute('data-hint')).toBe('code')
  })

  it('AC-pub-06: asking for hover itself never stacks it on top of itself', () => {
    const v = visual(6, [{ name: 'idle' }, { name: 'hover' }])
    const { container } = render(<AnimatedObject visual={v} state="hover" sizes="10vw" />)
    expect(imgs(container)).toHaveLength(1)
  })

  it('names the image: media alt → visual name; decorative hides it', () => {
    const named = render(
      <AnimatedObject
        visual={visual(7, [{ name: 'idle', media: media(7, { alt: null }) }])}
        sizes="1vw"
      />,
    )
    expect(imgs(named.container)[0].alt).toBe('Visual 7')
    const decor = render(<AnimatedObject visual={visual(8)} sizes="1vw" decorative />)
    expect(imgs(decor.container)[0].alt).toBe('')
    expect(imgs(decor.container)[0].getAttribute('aria-hidden')).toBe('true')
  })

  it('AC-pub-18: an animated state carries its poster for reduced motion', () => {
    const animated = media(9, { poster: { url: '/p.webp', width: 10, height: 10 } })
    const { container } = render(
      <AnimatedObject visual={visual(9, [{ name: 'idle', media: animated }])} sizes="1vw" />,
    )
    expect(container.querySelector('source')!.getAttribute('srcset')).toBe('/p.webp')
  })

  it('renders nothing for a visual with no states', () => {
    const { container } = render(<AnimatedObject visual={visual(10, [])} sizes="1vw" />)
    expect(container.innerHTML).toBe('')
  })
})
