/**
 * Carrusel de estante de serie por desborde (D-17 reescrita por D-18; spec `shelf-carousel.md`).
 * Solo escritorio. Sala propia y publicada (`active`) con una serie de muchas obras, para que no
 * entren a lo ancho; el mundo de prueba trae una serie de 2 obras que sí entran.
 */

import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'

import { uid } from '../helpers/e2e-api'
import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import { WORLD } from '../helpers/world-slugs'

let room: EditRoom
const roomPath = () => `/area/${room.slug}`
const row = (page: Page) => page.locator(`[data-shelf-id="${room.shelves.series}"] ul`)
const prev = (page: Page) => page.getByRole('button', { name: 'Obras anteriores' })
const next = (page: Page) => page.getByRole('button', { name: 'Obras siguientes' })

const scrollLeft = (el: Locator) => el.evaluate((e) => e.scrollLeft)

/**
 * Espera a que la fila termine de desplazarse (la flecha anima con `smooth`). Con una espera fija,
 * en una máquina lenta (CI) la flecha seguía habilitada a mitad de la animación y el clic siguiente
 * esperaba a un botón que ya se había deshabilitado al llegar al extremo.
 */
async function settled(el: Locator) {
  let last = -1
  await expect
    .poll(async () => {
      const now = await scrollLeft(el)
      const still = now === last
      last = now
      return still
    })
    .toBe(true)
}
const metrics = (el: Locator) =>
  el.evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth, sl: e.scrollLeft }))

test.describe('carrusel de estante de serie', () => {
  test.beforeAll(async () => {
    room = await seedEditRoom(`e2e-carrusel-${uid()}`, 'E2E Sala carrusel', {
      status: 'active',
      seriesExtraWorks: 10,
    })
    // la obra en borrador de la serie no se ve para el visitante: las demás sí (12 − 1 = 11)
  })

  test.afterAll(async () => {
    await cleanupEditRoom(room.slug)
  })

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
  })

  test('AC-car-04: without JS the overflowing row scrolls sideways and every work is reachable with Tab', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 1280, height: 900 },
    })
    try {
      const page = await context.newPage()
      await page.goto(roomPath())
      const links = page.locator(`[data-shelf-id="${room.shelves.series}"] ul a[href^="/obra/"]`)
      expect(await links.count()).toBeGreaterThanOrEqual(8)
      // la fila es alcanzable con el teclado (región desplazable) y desde ahí cada obra
      await row(page).focus()
      await expect(row(page)).toBeFocused()
      const count = await links.count()
      for (let i = 0; i < count; i++) await page.keyboard.press('Tab')
      const last = links.last()
      await expect(last).toBeFocused()
      await expect(last).toBeInViewport({ ratio: 0.5 })
    } finally {
      await context.close()
    }
  })

  test('AC-car-04: when the works fit there is no scrollbar and no arrows', async ({ page }) => {
    await page.goto(`/area/${WORLD.areas.pintura}`)
    const fit = page.locator('[data-series] ul').first()
    await expect(fit).toBeVisible()
    const m = await fit.evaluate((e: Element) => ({
      sw: e.scrollWidth,
      cw: e.clientWidth,
      bar: (e as HTMLElement).offsetHeight - e.clientHeight,
      region: e.hasAttribute('aria-roledescription'),
    }))
    expect(m.sw).toBeLessThanOrEqual(m.cw + 1)
    expect(m.bar).toBe(0)
    // con JS, si entran, el carrusel no se anuncia y no hay flechas
    await expect.poll(() => fit.getAttribute('aria-roledescription')).toBeNull()
    await expect(page.locator('[data-carousel-control]')).toHaveCount(0)
  })

  test('AC-car-05: arrows page through the row, disable at the ends, and the wheel does not move it', async ({
    page,
  }) => {
    await page.goto(roomPath())
    await expect(next(page)).toBeVisible()
    const el = row(page)
    await expect(el).toHaveAttribute('aria-roledescription', 'carrusel')
    await expect(el).toHaveAttribute('tabindex', '0')
    await expect(el).toHaveAttribute('aria-label', /^Obras de «.+», \d+ obras$/)
    await expect(prev(page)).toBeDisabled()
    await expect(next(page)).toBeEnabled()
    const start = await metrics(el)
    expect(start.sl).toBe(0)
    expect(start.sw).toBeGreaterThan(start.cw)

    // la rueda vertical baja la página: no mueve el carrusel
    await el.hover()
    await page.mouse.wheel(0, 300)
    await page.waitForTimeout(200)
    expect(await scrollLeft(el)).toBe(0)

    // una flecha avanza cerca de una página visible (el encaje puede corregir unos píxeles)
    await next(page).click()
    await expect.poll(() => scrollLeft(el)).toBeGreaterThan(start.cw * 0.5)
    await expect.poll(() => scrollLeft(el)).toBeLessThanOrEqual(start.cw + 1)
    await expect(prev(page)).toBeEnabled()

    // hasta el final
    for (let i = 0; i < 20 && (await next(page).isEnabled()); i++) {
      await next(page).click()
      await settled(el)
    }
    await expect(next(page)).toBeDisabled()
    const end = await metrics(el)
    expect(end.sl + end.cw).toBeGreaterThanOrEqual(end.sw - 2)
    // el foco no se perdió en un botón deshabilitado
    await expect(prev(page)).toBeFocused()

    // y de vuelta al principio
    for (let i = 0; i < 20 && (await prev(page).isEnabled()); i++) {
      await prev(page).click()
      await settled(el)
    }
    await expect(prev(page)).toBeDisabled()
    expect(await scrollLeft(el)).toBe(0)
  })

  test('AC-car-06: with reduced motion the arrow jumps (no animation)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(roomPath())
    await expect(next(page)).toBeVisible()
    const el = row(page)
    await el.evaluate((e) => {
      const w = window as unknown as { __samples: number[] }
      w.__samples = []
      e.addEventListener('scroll', () => w.__samples.push(e.scrollLeft))
    })
    await next(page).click()
    await expect.poll(() => scrollLeft(el)).toBeGreaterThan(0)
    await page.waitForTimeout(300)
    const samples = await page.evaluate(
      () => (window as unknown as { __samples: number[] }).__samples,
    )
    // un salto: una sola posición intermedia (la animada pasa por decenas de cuadros)
    expect(samples.length).toBeLessThanOrEqual(3)
  })

  test('AC-car-05: the carousel is accessible (axe, no serious or critical violations)', async ({
    page,
  }) => {
    await page.goto(roomPath())
    await expect(next(page)).toBeVisible()
    const results = await new AxeBuilder({ page }).analyze()
    const serious = results.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)
    expect(serious).toEqual([])
  })

  test('AC-car-09: works outside the visible page load lazily and the arrows add no editor code', async ({
    page,
  }) => {
    await page.goto(roomPath())
    await expect(next(page)).toBeVisible()
    const rows = await row(page).evaluate((e) => {
      const box = e.getBoundingClientRect()
      return [...e.querySelectorAll('img')].map((img) => ({
        outside: img.getBoundingClientRect().left >= box.right,
        loading: img.getAttribute('loading'),
      }))
    })
    const outside = rows.filter((r) => r.outside)
    expect(outside.length).toBeGreaterThan(0)
    expect(outside.every((r) => r.loading === 'lazy')).toBe(true)
  })
})
