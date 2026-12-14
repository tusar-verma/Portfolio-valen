/** Solo celular (390×844): paneo de las escenas (D-02) y una columna en las salas (D-03). */
import { expect, test } from '@playwright/test'

import { WORLD } from '../helpers/world-slugs'

const { areas } = WORLD

test.use({ viewport: { width: 390, height: 844 } })

test.describe('mobile', () => {
  test('AC-entrance-06: the scene is as tall as the screen, pans sideways and the page does not scroll vertically', async ({
    page,
  }) => {
    await page.goto('/')
    const scene = page.locator('[data-scene]')
    await expect(scene).toBeVisible()
    const m = await scene.evaluate((el) => ({
      height: el.getBoundingClientRect().height,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      docScroll: document.documentElement.scrollHeight,
      inner: window.innerHeight,
    }))
    expect(Math.round(m.height)).toBe(m.inner)
    expect(m.scrollWidth).toBeGreaterThan(m.clientWidth)
    expect(m.docScroll).toBeLessThanOrEqual(m.inner)
    // la puerta es alcanzable paneando
    const door = page.getByRole('link', { name: 'Puerta provisoria' })
    await scene.evaluate((el) => (el.scrollLeft = 0))
    await door.scrollIntoViewIfNeeded()
    await expect(door).toBeInViewport()
  })

  test('AC-entrance-09: the "deslizá →" hint shows on the first visit only', async ({ page }) => {
    await page.goto('/')
    const hint = page.locator('[data-swipe-hint]')
    await expect(hint).toBeVisible()
    // el primer paneo la despide y la recuerda. Hay que esperar a que hidrate (el contenedor pasa a
    // ser un grupo enfocable) y a que se asiente el scroll inicial, que no cuenta como paneo: con
    // carga, un paneo demasiado temprano no se escucha, así que se reintenta
    await expect(page.locator('[data-scene][role="group"]')).toBeVisible()
    await expect(async () => {
      await page.locator('[data-scene]').evaluate((el) => el.scrollBy({ left: 60 }))
      await expect(hint).toHaveCount(0, { timeout: 500 })
    }).toPass()
    await page.reload()
    // el contenedor se vuelve enfocable al hidratar: recién ahí "sin pista" es una afirmación válida
    await expect(page.locator('[data-scene][role="group"]')).toBeVisible()
    await expect(page.locator('[data-swipe-hint]')).toHaveCount(0)
  })

  test('AC-mv-04: the 3D museum fits the phone screen and its bar is reachable', async ({
    page,
  }) => {
    await page.goto('/museo')
    await expect(page.locator('[data-museum-mode="3d"]')).toBeVisible()
    await expect(page.getByRole('button', { name: '▲ Avanzar' })).toBeInViewport()
    const docScroll = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(docScroll).toBeLessThanOrEqual(390)
  })

  test('AC-area-09: D-03 one column, and the visual order is shelf → text → next shelf (reading order)', async ({
    page,
  }) => {
    await page.goto(`/area/${areas.pintura}`)
    const grid = page.locator('[data-columns="24"]')
    const g = (await grid.boundingBox())!
    const cells = grid.locator('[data-kind], [data-text-for]')
    const n = await cells.count()
    expect(n).toBeGreaterThanOrEqual(3)
    const tops: number[] = []
    for (let i = 0; i < n; i++) {
      const b = (await cells.nth(i).boundingBox())!
      // una sola columna: cada celda ocupa todo el ancho de la grilla
      expect(b.x, `celda ${i} x`).toBeCloseTo(g.x, 0)
      expect(b.width, `celda ${i} ancho`).toBeCloseTo(g.width, 0)
      tops.push(b.y)
    }
    // el orden del DOM coincide con el orden visual (de arriba hacia abajo)
    expect(tops).toEqual([...tops].sort((a, b) => a - b))
  })

  test('AC-area-15 AC-car-07: the works of a series shelf scroll sideways inside it and the page has no horizontal scroll', async ({
    page,
  }) => {
    await page.goto(`/area/${areas.pintura}`)
    const doc = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
    }))
    expect(doc.sw).toBeLessThanOrEqual(doc.cw)
    // D-18: las obras tienen su tamaño propio; la fila se desplaza de costado cuando no entran.
    // El mundo trae 2 obras que entran: se agrandan (como haría `scale`) para forzar el desborde.
    const scrolls = await page.locator('[data-series] [data-mode="scroll"]').evaluate((root) => {
      const row = [...root.querySelectorAll<HTMLElement>('*')].find(
        (el) => getComputedStyle(el).overflowX === 'auto',
      )
      if (!row) return 'sin fila desplazable'
      for (const li of row.querySelectorAll<HTMLElement>('[data-shelf-item]')) {
        li.style.setProperty('--work-rows', '9.75')
      }
      return row.scrollWidth > row.clientWidth + 1 ? 'desborda' : 'no desborda'
    })
    expect(scrolls).toBe('desborda')
    // AC-car-07 (D-03): en celular no hay flechas del carrusel (se desliza con el dedo)
    await page.waitForTimeout(300)
    for (const arrow of await page.locator('[data-carousel-control]').all()) {
      await expect(arrow).toBeHidden()
    }
    const after = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
    }))
    expect(after.sw).toBeLessThanOrEqual(after.cw)
  })
})
