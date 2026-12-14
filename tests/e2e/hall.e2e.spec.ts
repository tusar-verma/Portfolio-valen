/**
 * Sala principal con el museo 3D (spec `museum-view.md`; `page-hall.md` quedó reemplazada): las
 * puertas siguen siendo links reales, en el plano, aunque el 3D esté encima.
 */
import { expect, test } from '@playwright/test'

import { WORLD } from '../helpers/world-slugs'

const { areas } = WORLD

test.describe('hall', () => {
  test('AC-mv-01: R-14 each door is an <a href> in the plan, even with the 3D on top', async ({
    page,
  }) => {
    await page.goto('/museo')
    const plan = page.locator('[data-museum-plan]')
    for (const [name, href] of [
      ['Pintura', `/area/${areas.pintura}`],
      ['Dibujo', `/area/${areas.dibujo}`],
      ['Depósito', '/deposito'],
    ]) {
      await expect(plan.getByRole('link', { name, exact: true }).first()).toHaveAttribute(
        'href',
        href,
      )
    }
  })

  test('WCAG 2.4.7: a focused plan link is visible even while the 3D is on top', async ({
    page,
  }) => {
    await page.goto('/museo?prueba')
    await expect(page.locator('[data-museum-mode="3d"]')).toBeVisible()
    const link = page.locator('[data-museum-plan]').getByRole('link', { name: 'Pintura' }).first()
    await link.focus()
    await expect(link).toBeInViewport()
    const box = (await link.boundingBox())!
    expect(box.width).toBeGreaterThan(10)
  })

  test('the nav offers a way out of the museum', async ({ page }) => {
    await page.goto('/museo')
    await expect(page.getByRole('link', { name: 'Salir del museo' })).toHaveAttribute('href', '/')
  })
})
