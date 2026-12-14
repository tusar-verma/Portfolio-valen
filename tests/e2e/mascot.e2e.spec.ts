/**
 * El bichito (spec `mascot.md`, P5.T8). En el mundo de prueba se asoma enseguida (0,5–1 s, siempre)
 * desde un escondite de la entrada, y en el museo provisorio desde uno del pasillo de entrada.
 */
import { expect, test, type Page } from '@playwright/test'

import { WORLD } from '../helpers/world-slugs'

const shown = (page: Page) => page.locator('[data-mascot-shown]')

test.describe('mascot', () => {
  // En el celular la escena arranca centrada y el escondite del mundo (x 88 %) queda fuera de la
  // vista: esos casos son de escritorio; el celular lo cubre AC-mas-07 (paneo hasta el escondite).
  test.beforeEach(({ isMobile }, testInfo) => {
    if (isMobile && !testInfo.title.startsWith('AC-mas-07')) testInfo.skip()
  })

  test('AC-mas-09: D-07 it peeks with its phrase; a click makes it flee and does not navigate', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(shown(page)).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText(WORLD.mascotPhrase)).toBeVisible()
    await page.locator('[data-mascot-shown] img').click()
    await expect(page.locator('[data-mascot] [data-state="flee"]')).toHaveCount(1)
    await expect(page).toHaveURL(/\/$/)
    // D-09: después de huir tarda al menos el doble de la espera mínima
    await expect(page.locator('[data-mascot] [data-state="peek"]')).toHaveCount(0)
  })

  test('AC-mas-14: it is decoration: aria-hidden and out of the Tab order', async ({ page }) => {
    await page.goto('/')
    await expect(shown(page)).toBeVisible({ timeout: 10_000 })
    await expect(page.locator('[data-mascot]')).toHaveAttribute('aria-hidden', 'true')
    expect(
      await page.locator('[data-mascot] a, [data-mascot] button, [data-mascot] [tabindex]').count(),
    ).toBe(0)
  })

  test('AC-mas-08 AC-mas-15: in 3D it peeks from a visible spot, as HTML: no extra draw calls nor frames', async ({
    page,
  }) => {
    await page.goto('/museo?prueba')
    await page.waitForFunction(
      () => (window as unknown as { __museum?: { ready: boolean } }).__museum?.ready,
    )
    const calls = () =>
      page.evaluate(
        () => (window as unknown as { __museum: { drawCalls: number; frames: number } }).__museum,
      )
    // El museo provisorio se arma con las áreas activas, y otros specs en paralelo crean áreas: la
    // cantidad de pasos hasta ver el escondite del pasillo de entrada varía. Se avanza de a un paso
    // hasta que se asome (a lo sumo 6).
    for (let i = 0; i < 6; i++) {
      if (await shown(page).isVisible()) break
      const before = await page.evaluate(
        () => (window as unknown as { __museum: { pos: { s: number } } }).__museum.pos.s,
      )
      await page.keyboard.press('ArrowUp')
      const moved = await expect
        .poll(
          () =>
            page.evaluate(
              () => (window as unknown as { __museum: { pos: { s: number } } }).__museum.pos.s,
            ),
          { timeout: 3000 },
        )
        .not.toBe(before)
        .then(() => true)
        .catch(() => false)
      if (!moved) break // fin del pasillo
      // se asoma 0,5–1 s después de quedar a la vista
      await shown(page)
        .waitFor({ state: 'visible', timeout: 2500 })
        .catch(() => {})
    }
    await expect(shown(page)).toBeVisible({ timeout: 10_000 })
    const a = await calls()
    await page.waitForTimeout(800)
    const b = await calls()
    expect(b.frames).toBe(a.frames)
    expect(b.drawCalls).toBe(a.drawCalls)
    // al darse vuelta deja de verse y se esconde
    await page.keyboard.press('ArrowDown')
    await expect(shown(page)).toHaveCount(0)
  })

  test('AC-mas-07: on a phone, a spot left out of view by the pan is not used; panning to it, it is', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'el paneo es del celular (D-02)')
    await page.goto('/')
    // la escena arranca centrada; el escondite del mundo (x 88 %) queda fuera de la vista
    await page.waitForTimeout(2500)
    await expect(shown(page)).toHaveCount(0)
    await page.locator('[data-scene]').evaluate((el) => {
      el.scrollLeft = el.scrollWidth
    })
    await expect(shown(page)).toBeVisible({ timeout: 10_000 })
  })
})
