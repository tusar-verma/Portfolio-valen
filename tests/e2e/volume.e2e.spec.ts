/**
 * "2D con volumen y luz" (ajuste aprobado 2026-12-05, spec `theme.md`): una luz fija, sombras
 * coherentes e inclinación de las obras hacia el cursor (V-06) con puntero fino y sin movimiento
 * reducido (D-05). Solo lectura: no cambia datos.
 */
import { expect, test } from '@playwright/test'

import { settled } from '../helpers/e2e-api'
import { WORLD } from '../helpers/world-slugs'

const { works, areas } = WORLD
const AREA = `/area/${areas.pintura}`

test.describe('volume and light', () => {
  test.skip(({ isMobile }) => isMobile, 'el hover es de puntero fino (escritorio)')

  test('V-06: hovering a work tilts its image toward the cursor and releases on leave', async ({
    page,
  }) => {
    await page.goto(AREA)
    await settled(page)
    const link = page.locator(`a[data-work="${works.paisaje}"]`).first()
    const img = link.locator('img')
    const box = (await img.boundingBox())!
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2)
    await expect(link).toHaveAttribute('data-tilt-active', '')
    await expect
      .poll(() => img.evaluate((el) => getComputedStyle(el).transform))
      .toMatch(/^matrix3d/)
    // sigue siendo un link real y el foco visible no se tocó
    expect(await link.evaluate((el) => el.tagName)).toBe('A')
    await page.mouse.move(2, 2)
    await expect(link).not.toHaveAttribute('data-tilt-active', '')
    await expect.poll(() => img.evaluate((el) => getComputedStyle(el).transform)).toBe('none')
  })

  test('D-05 / V-06: with reduced motion hovering applies no transform (light and shadows stay)', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({ baseURL, reducedMotion: 'reduce' })
    const page = await context.newPage()
    await page.goto(AREA)
    await settled(page)
    const link = page.locator(`a[data-work="${works.paisaje}"]`).first()
    const img = link.locator('img')
    const box = (await img.boundingBox())!
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.2)
    await page.waitForTimeout(400)
    await expect(link).not.toHaveAttribute('data-tilt-active', '')
    expect(await img.evaluate((el) => getComputedStyle(el).transform)).toBe('none')
    // la sombra proyectada del marco por código sigue ahí
    expect(await img.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe('none')
    await context.close()
  })

  test('V-06: the series page works tilt too', async ({ page }) => {
    await page.goto(`/serie/${WORLD.series.colors}`)
    await settled(page)
    const link = page.locator('li[data-work] a').first()
    await link.scrollIntoViewIfNeeded() // la primera obra queda bajo la cabecera
    const box = (await link.locator('img').boundingBox())!
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.8)
    await expect(link).toHaveAttribute('data-tilt-active', '')
  })

  test('AC-theme-15: the code frame casts a shadow toward the bottom-right (positive offsets)', async ({
    page,
  }) => {
    await page.goto(AREA)
    await settled(page)
    const shadow = await page
      .locator(`a[data-work="${works.paisaje}"] img`)
      .first()
      .evaluate((el) => getComputedStyle(el).boxShadow)
    // computed: "color Xpx Ypx blur spread, …": el primer desplazamiento va a la derecha y abajo
    const m = /(-?\d+(?:\.\d+)?)px (-?\d+(?:\.\d+)?)px/.exec(shadow)!
    expect(Number(m[1])).toBeGreaterThan(0)
    expect(Number(m[2])).toBeGreaterThan(0)
  })
})
