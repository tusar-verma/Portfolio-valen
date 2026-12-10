/**
 * Presupuesto de la sala (spec `page-area.md`, Rendimiento): < 1,5 MB en la primera carga con los
 * placeholders del seed, y lo que está fuera del viewport carga diferido.
 */
import { expect, test } from '@playwright/test'

import { WORLD } from '../helpers/world-slugs'

const BUDGET = 1.5 * 1024 * 1024

test.describe('area budget', () => {
  test('AC-area-11: the first load of the test room transfers less than 1.5 MB', async ({
    page,
    viewport,
  }) => {
    let bytes = 0
    const pending: Promise<void>[] = []
    page.on('requestfinished', (request) => {
      pending.push(
        request.sizes().then((s) => {
          bytes += s.responseBodySize + s.responseHeadersSize
        }),
      )
    })
    await page.goto(`/area/${WORLD.areas.pintura}`, { waitUntil: 'networkidle' })
    await Promise.all(pending)
    expect(bytes, `${viewport?.width}px: ${(bytes / 1024).toFixed(0)} KiB`).toBeLessThan(BUDGET)
  })

  test('AC-area-13: only priority images are eager; the rest of the room loads lazily', async ({
    page,
  }) => {
    await page.goto(`/area/${WORLD.areas.pintura}`)
    const loading = await page
      .locator('main img[data-frame]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('loading')))
    expect(loading.length).toBeGreaterThan(2)
    // priorityCount = 2 estantes con imagen eager (page-area, Rendimiento)
    expect(loading.filter((l) => l === 'eager').length).toBeLessThanOrEqual(2)
    expect(loading.filter((l) => l === 'lazy').length).toBeGreaterThan(0)
  })

  test('AC-edit-07: visitors do not download editor code (JS or CSS)', async ({ page }) => {
    const bodies: Promise<string>[] = []
    page.on('response', (response) => {
      const type = response.request().resourceType()
      if (type === 'script' || type === 'stylesheet') bodies.push(response.text().catch(() => ''))
    })
    await page.goto(`/area/${WORLD.areas.pintura}`, { waitUntil: 'networkidle' })
    const all = (await Promise.all(bodies)).join(' ')
    expect(all.length).toBeGreaterThan(0)
    // textos que solo existen en el editor (EditBar, UnsavedGuard)
    for (const marker of [
      'data-unsaved-dialog',
      'Editá desde una computadora',
      'Ver como visitante',
    ]) {
      expect(all.includes(marker), marker).toBe(false)
    }
  })
})
