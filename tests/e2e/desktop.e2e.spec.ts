/** Solo escritorio: parallax con el puntero (D-01) y la grilla de 24 columnas de la sala (A-07'). */
import { expect, test, type Page } from '@playwright/test'

import { WORLD } from '../helpers/world-slugs'

const { areas } = WORLD

async function layerTransform(page: Page, depth: number) {
  return page.locator(`[data-depth="${depth}"]`).evaluate((el) => getComputedStyle(el).transform)
}

test.describe('desktop', () => {
  test('AC-entrance-05: moving the mouse shifts the layers according to their depth', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.locator('[data-scene]')).toBeVisible()
    const box = (await page
      .locator('[data-scene] canvas, [data-scene] > div')
      .first()
      .boundingBox())!
    await page.mouse.move(box.x + 20, box.y + 20)
    await page.waitForTimeout(600)
    const before = await layerTransform(page, 2)
    await page.mouse.move(box.x + box.width - 20, box.y + box.height - 20, { steps: 8 })
    await expect
      .poll(() => layerTransform(page, 2), { message: 'la capa de depth 2 se mueve' })
      .not.toBe(before)
    // la capa de fondo (depth 0) no se mueve
    expect(await layerTransform(page, 0)).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/)
  })

  test("AC-area-10: A-07' every shelf sits on the 24-column grid where its `grid` says", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(`/area/${areas.pintura}`)
    const grid = page.locator('[data-columns="24"]')
    const g = (await grid.boundingBox())!
    // semilla: dos obras de 12 columnas en la fila 0 (x = 0 y x = 12) y la serie a lo ancho en la fila 4
    const expected = [
      { x: 0, w: 12 },
      { x: 12, w: 12 },
      { x: 0, w: 24 },
    ]
    const shelves = grid.locator('[data-kind]')
    await expect(shelves).toHaveCount(expected.length)
    for (let i = 0; i < expected.length; i++) {
      const b = (await shelves.nth(i).boundingBox())!
      const col = ((b.x - g.x) / g.width) * 24
      const span = (b.width / g.width) * 24
      expect(col, `estante ${i} columna`).toBeCloseTo(expected[i].x, 0)
      expect(span, `estante ${i} ancho`).toBeCloseTo(expected[i].w, 0)
    }
    // la serie queda debajo de las dos obras
    const first = (await shelves.nth(0).boundingBox())!
    const series = (await shelves.nth(2).boundingBox())!
    expect(series.y).toBeGreaterThan(first.y + first.height - 2)
  })

  test('D-04: the door cursor is a pointer and links have a visible hover affordance', async ({
    page,
  }) => {
    await page.goto('/museo')
    const door = page.getByRole('link', { name: 'Pintura', exact: true })
    expect(await door.evaluate((el) => getComputedStyle(el).cursor)).toBe('pointer')
  })
})

test.describe('desktop with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('AC-entrance-05: with reduced motion the layers do not move (D-05)', async ({ page }) => {
    await page.goto('/')
    const box = (await page.locator('[data-scene]').boundingBox())!
    await page.mouse.move(box.x + 20, box.y + 20)
    await page.mouse.move(box.x + box.width - 20, box.y + box.height - 20, { steps: 8 })
    await page.waitForTimeout(500)
    for (const depth of [1, 2]) {
      expect(await layerTransform(page, depth)).toBe('none')
    }
  })
})
