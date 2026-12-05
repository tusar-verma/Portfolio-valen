/** Sala principal: puertas reales con su nombre siempre visible (spec `page-hall.md`). */
import { expect, test } from '@playwright/test'

import { WORLD } from '../helpers/world-slugs'

const { areas } = WORLD

test.describe('hall', () => {
  test('AC-hall-05: each door is an <a href> with the area name as its accessible name', async ({
    page,
  }) => {
    await page.goto('/museo')
    for (const [name, href] of [
      ['Pintura', `/area/${areas.pintura}`],
      ['Dibujo', `/area/${areas.dibujo}`],
      ['Depósito', '/deposito'],
    ]) {
      const door = page.getByRole('link', { name, exact: true })
      await expect(door).toHaveAttribute('href', href)
    }
  })

  test('AC-hall-10: the name plaque of every door is visible without hover or focus', async ({
    page,
  }) => {
    await page.goto('/museo')
    const names = page.locator('[data-door-name]')
    await expect(names).toHaveCount(3)
    for (let i = 0; i < 3; i++) await expect(names.nth(i)).toBeVisible()
  })

  test('AC-hall-05: the nav offers a way out of the museum', async ({ page }) => {
    await page.goto('/museo')
    await expect(page.getByRole('link', { name: 'Salir del museo' })).toHaveAttribute('href', '/')
  })
})
