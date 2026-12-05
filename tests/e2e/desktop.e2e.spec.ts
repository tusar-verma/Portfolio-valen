/** Solo escritorio: escenas fijas (ADR 0005), puertas que crecen al hover y la grilla de 24 columnas de la sala (A-07'). */
import { expect, test, type Locator, type Page } from '@playwright/test'

import { WORLD } from '../helpers/world-slugs'

const { areas } = WORLD

/** `transform` computado de TODAS las capas de la escena. */
async function allLayerTransforms(page: Page) {
  return page.$$eval('[data-depth]', (els) => els.map((el) => getComputedStyle(el).transform))
}

/** Escala X de la matriz computada del elemento (1 si no hay transform). */
async function scaleOf(loc: Locator) {
  return loc.evaluate((el) => {
    const t = getComputedStyle(el).transform
    return t === 'none' ? 1 : new DOMMatrix(t).a
  })
}

test.describe('desktop', () => {
  test('AC-entrance-05 / AC-hall-13: ADR 0005 the layers do not move with the mouse (entrance and hall)', async ({
    page,
  }) => {
    for (const url of ['/', '/museo']) {
      await page.goto(url)
      await expect(page.locator('[data-scene]')).toBeVisible()
      const box = (await page.locator('[data-scene]').boundingBox())!
      await page.mouse.move(box.x + 20, box.y + 20)
      const before = await allLayerTransforms(page)
      await page.mouse.move(box.x + box.width - 20, box.y + box.height / 2, { steps: 8 })
      await page.waitForTimeout(500)
      const after = await allLayerTransforms(page)
      expect(after.length, url).toBeGreaterThan(0)
      expect(after, url).toEqual(before)
      for (const t of after) expect(t).toBe('none')
    }
  })

  test('AC-hall-14: a hall door scales to ~1.2 on hover from its base and goes back on leave', async ({
    page,
  }) => {
    await page.goto('/museo')
    const door = page.getByRole('link', { name: 'Pintura', exact: true })
    const art = door.locator('[data-door-stage] > *').first()
    expect(await scaleOf(art)).toBeCloseTo(1, 2)
    await door.hover()
    await expect.poll(() => scaleOf(art)).toBeCloseTo(1.2, 2)
    // origen abajo al centro: la base de la puerta no se mueve al crecer
    const origin = await art.evaluate((el) => {
      const [ox, oy] = getComputedStyle(el).transformOrigin.split(' ').map(parseFloat)
      return { ox, oy, w: (el as HTMLElement).offsetWidth, h: (el as HTMLElement).offsetHeight }
    })
    expect(origin.ox).toBeCloseTo(origin.w / 2, 0)
    expect(origin.oy).toBeCloseTo(origin.h, 0)
    await page.mouse.move(2, 2)
    await expect.poll(() => scaleOf(art)).toBeCloseTo(1, 2)
  })

  test('AC-hall-14: a hall door also scales with keyboard focus', async ({ page }) => {
    await page.goto('/museo')
    const door = page.getByRole('link', { name: 'Pintura', exact: true })
    await page.keyboard.press('Tab') // tras una tecla, el foco programático es :focus-visible
    await door.focus()
    const art = door.locator('[data-door-stage] > *').first()
    await expect.poll(() => scaleOf(art)).toBeCloseTo(1.2, 2)
  })

  test('AC-hall-16 / AC-entrance-14: doors have a wall spot and a floor contact shadow', async ({
    page,
  }) => {
    const pseudo = (loc: Locator, which: '::before' | '::after') =>
      loc.evaluate((el, w) => getComputedStyle(el, w).backgroundImage, which)
    await page.goto('/museo')
    const door = page.getByRole('link', { name: 'Pintura', exact: true })
    expect(await pseudo(door, '::before')).toContain('radial-gradient')
    expect(await pseudo(door.locator('[data-door-stage]'), '::after')).toContain('radial-gradient')
    await page.goto('/')
    const entrance = page.locator('[data-scene] a[href="/museo"]')
    expect(await pseudo(entrance, '::before')).toContain('radial-gradient')
    expect(await pseudo(entrance, '::after')).toContain('radial-gradient')
  })

  test('AC-entrance-13: the entrance door scales on hover', async ({ page }) => {
    await page.goto('/')
    const link = page.locator('[data-scene] a[href="/museo"]')
    const art = link.locator('> *').first()
    await link.hover()
    await expect.poll(() => scaleOf(art)).toBeCloseTo(1.2, 2)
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

  test('AC-hall-14: with reduced motion the door does not scale on hover (D-05) and keeps its focus ring', async ({
    page,
  }) => {
    await page.goto('/museo')
    const door = page.getByRole('link', { name: 'Pintura', exact: true })
    const art = door.locator('[data-door-stage] > *').first()
    await door.hover()
    await page.waitForTimeout(300)
    expect(await scaleOf(art)).toBeCloseTo(1, 2)
    await page.keyboard.press('Tab')
    await door.focus()
    expect(await door.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid')
  })

  test('AC-entrance-05: with reduced motion the layers do not move (D-05)', async ({ page }) => {
    await page.goto('/')
    const box = (await page.locator('[data-scene]').boundingBox())!
    await page.mouse.move(box.x + 20, box.y + 20)
    await page.mouse.move(box.x + box.width - 20, box.y + box.height - 20, { steps: 8 })
    await page.waitForTimeout(500)
    for (const t of await allLayerTransforms(page)) expect(t).toBe('none')
  })
})
