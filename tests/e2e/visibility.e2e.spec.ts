/**
 * Visibilidad (R-12, R-14, R-16, R-17): lo que el visitante NO ve da el mismo 404 con el tema, y lo
 * que sí ve (obra de sala cerrada dentro de una serie) funciona sin link a la sala.
 * Un 404 de una URL que no estaba en `generateStaticParams` responde el cascarón (200) la PRIMERA
 * vez y el 404 real después: se sondea hasta que quede estable.
 */
import { expect, test, type Page } from '@playwright/test'

import { WORLD } from '../helpers/world-slugs'

const { areas, works, series } = WORLD

async function expectThemed404(page: Page, url: string) {
  await expect
    .poll(async () => (await page.request.get(url)).status(), { message: url, timeout: 20_000 })
    .toBe(404)
  await page.goto(url)
  await expect(
    page.getByRole('heading', { level: 1, name: 'Esta sala no existe o está cerrada' }),
  ).toBeVisible()
  // la página del tema: <html data-theme> y el link de vuelta al museo
  await expect(page.locator('html')).toHaveAttribute('data-theme', /.+/)
  await expect(page.getByRole('link', { name: 'Volver al museo' })).toHaveAttribute(
    'href',
    '/museo',
  )
}

test.describe('visibility', () => {
  test('AC-area-08: a disabled area and an unknown area give the same themed 404', async ({
    page,
  }) => {
    await expectThemed404(page, `/area/${areas.closed}`)
    await expectThemed404(page, '/area/no-existe')
  })

  test('R-16: draft, orphan-in-closed-area and archived works give 404', async ({ page }) => {
    for (const slug of [works.draft, works.orphan, works.archivedShown, works.archivedHidden]) {
      await expectThemed404(page, `/obra/${slug}`)
    }
  })

  test('AC-series-08: a draft series gives 404', async ({ page }) => {
    await expectThemed404(page, `/serie/${series.draft}`)
  })

  test('AC-work-08: with an active area the work links to its room', async ({ page }) => {
    await page.goto(`/obra/${works.paisaje}`)
    await expect(page.getByRole('link', { name: 'Ver su sala' })).toHaveAttribute(
      'href',
      `/area/${areas.pintura}`,
    )
    await expect(page.getByRole('link', { name: '← Pintura' })).toBeVisible()
  })

  test('R-17 / AC-work-08: a work of a closed area is reachable from a published series, without room link', async ({
    page,
  }) => {
    await page.goto(`/serie/${series.withClosed}`)
    await page.locator(`li[data-work="${works.closedInSeries}"] a`).click()
    await expect(page).toHaveURL(new RegExp(`/obra/${works.closedInSeries}`))
    await expect(
      page.getByRole('heading', { level: 1, name: 'Obra de sala cerrada' }),
    ).toBeVisible()
    await expect(page.getByRole('link', { name: 'Ver su sala' })).toHaveCount(0)
    // sin sala a la que volver: "← Museo" por defecto y la serie por `?serie=`
    await expect(page.getByRole('link', { name: '← Serie con obra de sala cerrada' })).toBeVisible()
    // y la misma obra por URL directa también se ve (está en una serie publicada)
    const direct = await page.request.get(`/obra/${works.closedInSeries}`)
    expect(direct.status()).toBe(200)
    expect(await direct.text()).not.toContain('Ver su sala')
  })

  test('R-12 / R-14: the hall has no door for the closed area and the room hides archived works', async ({
    page,
  }) => {
    await page.goto('/museo')
    // las dos áreas activas del mundo, cada una en el mapa y en la lista del plano (sin contar el
    // total: otros specs en paralelo crean áreas activas, y el museo provisorio las suma)
    for (const slug of [areas.pintura, areas.dibujo])
      await expect(page.locator(`a[href="/area/${slug}"]`)).toHaveCount(2)
    await expect(page.locator(`a[href="/area/${areas.closed}"]`)).toHaveCount(0)
    await page.goto(`/area/${areas.pintura}`)
    await expect(page.locator(`a[href="/obra/${works.archivedShown}"]`)).toHaveCount(0)
    await expect(page.locator(`a[href="/obra/${works.draft}"]`)).toHaveCount(0)
  })
})
