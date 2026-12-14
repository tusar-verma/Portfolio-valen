/** `/museo`: el plano 2D del servidor (spec `museum-view.md` → "Plano alternativo", P5.T5). */
import { expect, test } from '@playwright/test'

import { WORLD } from '../helpers/world-slugs'

const { areas } = WORLD

test.describe('museum plan without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('AC-mv-01: R-14 R-16 one <a href> per visible door (map and list); nothing of closed areas', async ({
    page,
  }) => {
    await page.goto('/museo')
    const plan = page.locator('[data-museum-plan]')
    await expect(plan.getByRole('heading', { name: 'Plano del museo' })).toBeVisible()
    for (const [name, href] of [
      ['Pintura', `/area/${areas.pintura}`],
      ['Dibujo', `/area/${areas.dibujo}`],
      ['Depósito', '/deposito'],
    ]) {
      const links = plan.getByRole('link', { name, exact: true })
      await expect(links).toHaveCount(2)
      await expect(links.first()).toHaveAttribute('href', href)
    }
    await expect(page.locator(`a[href="/area/${areas.closed}"]`)).toHaveCount(0)
    await expect(page.getByText('Salas de este piso')).toBeVisible()
  })

  test('the nav offers a way out of the museum', async ({ page }) => {
    await page.goto('/museo')
    await expect(page.getByRole('link', { name: 'Salir del museo' })).toHaveAttribute('href', '/')
  })
})

test.describe('museum plan without WebGL', () => {
  test('AC-mv-11: without WebGL the plan shows with a notice and no console errors', async ({
    page,
  }) => {
    const errors: string[] = []
    page.on('console', (m) => {
      if (m.type() === 'error' && !m.text().includes('favicon')) errors.push(m.text())
    })
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext
      // @ts-expect-error -- se reemplaza a propósito: sin WebGL
      HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
        if (type === 'webgl2' || type === 'webgl') return null
        return orig.call(this, type, ...rest)
      }
    })
    await page.goto('/museo')
    await expect(
      page.getByText('Tu navegador no puede mostrar el recorrido 3D: usá el plano.'),
    ).toBeVisible()
    await expect(
      page.locator('[data-museum-plan]').getByRole('link', { name: 'Pintura' }).first(),
    ).toBeVisible()
    await expect(page.locator('[data-museum-view]')).toHaveCount(0)
    expect(errors).toEqual([])
  })
})
