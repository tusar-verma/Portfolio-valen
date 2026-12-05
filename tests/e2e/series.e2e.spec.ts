/** Página de la serie: links con `?serie=`, portada y "← volver" con `?desde=` (spec `page-series.md`). */
import { expect, test } from '@playwright/test'

import { settled } from '../helpers/e2e-api'
import { WORLD } from '../helpers/world-slugs'

const { series, works, areas } = WORLD

test.describe('series page', () => {
  test('AC-series-04: every work links to /obra/{slug}?serie={series} in the series order', async ({
    page,
  }) => {
    await page.goto(`/serie/${series.colors}`)
    const hrefs = await page
      .locator('main ul li a')
      .evaluateAll((els) => els.map((e) => e.getAttribute('href')))
    expect(hrefs).toEqual(
      [works.paisaje, works.estudio, works.retrato].map(
        (slug) => `/obra/${slug}?serie=${series.colors}`,
      ),
    )
    await expect(page.locator('[data-series-count]')).toHaveText('3 obras')
  })

  test('AC-series-09: with a cover the page shows it as header; without one there is no image header', async ({
    page,
  }) => {
    await page.goto(`/serie/${series.colors}`)
    await expect(page.locator('[data-series-cover] img')).toBeVisible()
    await page.goto(`/serie/${series.noCover}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Serie sin portada' })).toBeVisible()
    await expect(page.locator('[data-series-cover]')).toHaveCount(0)
  })

  test('AC-series-11: the cover is shown whole (contain, no crop), capped in height', async ({
    page,
  }) => {
    // ajuste aprobado por el dueño 2026-12-05: antes era un banner recortado (object-fit: cover)
    await page.goto(`/serie/${series.colors}`)
    const img = page.locator('[data-series-cover] img')
    await expect(img).toBeVisible()
    const info = await img.evaluate((el: HTMLImageElement) => {
      const style = getComputedStyle(el)
      const box = el.getBoundingClientRect()
      return {
        fit: style.objectFit,
        // sin recorte: la caja conserva la proporción natural de la imagen
        ratioBox: box.width / box.height,
        ratioNatural: el.naturalWidth / el.naturalHeight,
        height: box.height,
        viewport: window.innerHeight,
      }
    })
    expect(info.fit).toBe('contain')
    expect(info.ratioBox).toBeCloseTo(info.ratioNatural, 1)
    expect(info.height).toBeLessThanOrEqual(info.viewport * 0.6 + 1)
  })

  test('AC-series-10: "← volver" goes to the room of ?desde= when that area is active', async ({
    page,
  }) => {
    await page.goto(`/serie/${series.colors}?desde=${areas.pintura}`)
    const back = page.getByRole('link', { name: '← Volver a Pintura' })
    await expect(back).toBeVisible()
    await expect(back).toHaveAttribute('href', `/area/${areas.pintura}`)
    // el "← Volver" por defecto queda oculto (lo reemplaza)
    await expect(page.getByRole('link', { name: '← Volver', exact: true })).toBeHidden()
  })

  test('AC-series-10: without ?desde=, or with an inactive or unknown area, it goes to /museo', async ({
    page,
  }) => {
    for (const query of ['', `?desde=${areas.closed}`, '?desde=no-existe']) {
      await page.goto(`/serie/${series.colors}${query}`)
      await settled(page)
      const back = page.getByRole('link', { name: '← Volver', exact: true })
      await expect(back, query).toBeVisible()
      await expect(back, query).toHaveAttribute('href', '/museo')
      await expect(page.locator('li[data-override-back]'), query).toHaveCount(0)
    }
  })
})
