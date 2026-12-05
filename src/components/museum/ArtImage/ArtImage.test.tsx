import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ArtImage } from './ArtImage'
import { media } from '../lib/test-fixtures'

afterEach(cleanup)

const img = (container: HTMLElement) => container.querySelector('img') as HTMLImageElement

describe('ArtImage', () => {
  it('AC-pub-05: srcset uses the Payload sizes (400w, 800w, 1600w) and never the original', () => {
    const m = media(1)
    const { container } = render(<ArtImage media={m} fallbackAlt="Obra" sizes="50vw" />)
    const srcset = img(container).getAttribute('srcset')!
    expect(srcset).toBe(
      `${m.sizes.thumb!.url} 400w, ${m.sizes.shelf!.url} 800w, ${m.sizes.detail!.url} 1600w`,
    )
    expect(srcset).not.toContain(m.url!)
    expect(img(container).getAttribute('src')).toBe(m.sizes.shelf!.url)
    expect(img(container).getAttribute('sizes')).toBe('50vw')
  })

  it('AC-pub-05: only the sizes that exist go in the srcset', () => {
    const m = media(2, { sizes: { thumb: media(2).sizes.thumb } })
    const { container } = render(<ArtImage media={m} fallbackAlt="Obra" sizes="50vw" />)
    expect(img(container).getAttribute('srcset')).toBe(`${m.sizes.thumb!.url} 400w`)
  })

  it('AC-pub-05: maxSize shelf keeps detail out of the room (page-area)', () => {
    const m = media(3)
    const { container } = render(
      <ArtImage media={m} fallbackAlt="Obra" sizes="50vw" maxSize="shelf" />,
    )
    expect(img(container).getAttribute('srcset')).not.toContain('1600w')
  })

  it('AC-pub-05: without sizes the original is used only if it is ≤ 1600 px wide', () => {
    const small = media(4, { sizes: {}, width: 1200, height: 900 })
    const { container } = render(<ArtImage media={small} fallbackAlt="Obra" sizes="50vw" />)
    expect(img(container).getAttribute('src')).toBe(small.url)
    expect(img(container).hasAttribute('srcset')).toBe(false)
  })

  it('AC-pub-05: a huge original without sizes is not downloaded (renders nothing, logs)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const huge = media(5, { sizes: {}, width: 6000, height: 4000 })
    const { container } = render(<ArtImage media={huge} fallbackAlt="Obra" sizes="50vw" />)
    expect(container.innerHTML).toBe('')
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('[ArtImage] skip media=5'))
    warn.mockRestore()
  })

  it('AC-pub-05 / A-25: alt falls back to the work title when the medium has none', () => {
    const { container } = render(
      <ArtImage media={media(6, { alt: null })} fallbackAlt="Mi obra" sizes="50vw" />,
    )
    expect(img(container).alt).toBe('Mi obra')
    const own = render(
      <ArtImage media={media(7, { alt: 'Óleo azul' })} fallbackAlt="Mi obra" sizes="1vw" />,
    )
    expect(own.container.querySelector('img')!.alt).toBe('Óleo azul')
  })

  it('AC-pub-05: priority is eager + fetchpriority high; otherwise lazy', () => {
    const eager = render(<ArtImage media={media(8)} fallbackAlt="x" sizes="1vw" priority />)
    expect(img(eager.container).getAttribute('loading')).toBe('eager')
    expect(img(eager.container).getAttribute('fetchpriority')).toBe('high')
    const lazy = render(<ArtImage media={media(9)} fallbackAlt="x" sizes="1vw" />)
    expect(lazy.container.querySelector('img')!.getAttribute('loading')).toBe('lazy')
    expect(lazy.container.querySelector('img')!.hasAttribute('fetchpriority')).toBe(false)
  })

  it('AC-pub-05: width and height are set so the page does not jump', () => {
    const { container } = render(<ArtImage media={media(10)} fallbackAlt="x" sizes="1vw" />)
    expect(img(container).getAttribute('width')).toBe('2400')
    expect(img(container).getAttribute('height')).toBe('1800')
  })

  it('A-22: the code frame is only drawn when asked (no drawn frame)', () => {
    const framed = render(<ArtImage media={media(11)} fallbackAlt="x" sizes="1vw" frame="code" />)
    expect(img(framed.container).dataset.frame).toBe('code')
    const bare = render(<ArtImage media={media(12)} fallbackAlt="x" sizes="1vw" />)
    expect(bare.container.querySelector('img')!.dataset.frame).toBe('none')
  })

  it('AC-pub-18 / D-05: an animated medium with a poster is a <picture> with a reduced-motion source', () => {
    const m = media(13, {
      poster: { url: '/api/media/file/m13-poster.webp', width: 400, height: 300 },
    })
    const { container } = render(<ArtImage media={m} fallbackAlt="x" sizes="1vw" />)
    const source = container.querySelector('picture > source')!
    expect(source.getAttribute('media')).toBe('(prefers-reduced-motion: reduce)')
    expect(source.getAttribute('srcset')).toBe('/api/media/file/m13-poster.webp')
    expect(container.querySelector('picture > img')).not.toBeNull()
  })

  it('decorative images have an empty alt and are hidden from assistive technology', () => {
    const { container } = render(
      <ArtImage media={media(14)} fallbackAlt="x" sizes="1vw" decorative />,
    )
    expect(img(container).alt).toBe('')
    expect(img(container).getAttribute('aria-hidden')).toBe('true')
  })
})
