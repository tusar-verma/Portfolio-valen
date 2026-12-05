/**
 * Tema (AC-theme-11, AC-theme-12): elegir un preset o un tema personalizado en el admin cambia el
 * sitio en la visita siguiente, sin deploy. Corre EN SERIE (cambia el global) y deja Clásico.
 * El guardado va por la API autenticada de Payload: dispara los mismos hooks y la misma revalidación
 * que el formulario del admin.
 */
import { expect, test } from '@playwright/test'

import { adminApi, gotoWithTheme, type AdminApi } from '../helpers/e2e-api'

let admin: AdminApi
test.beforeAll(async ({ baseURL }) => {
  admin = await adminApi(baseURL!)
})
test.afterAll(async () => {
  await admin.post('/api/globals/theme', { preset: 'clasico' })
  await admin.dispose()
})

test.describe('theme', () => {
  test('AC-theme-11: choosing Nocturno puts data-theme="nocturno" on the home in the next visit', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'clasico')
    await admin.post('/api/globals/theme', { preset: 'nocturno' })
    await gotoWithTheme(page, '/', 'nocturno')
    // y el fondo computado es la pared de Nocturno
    expect(await page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
      'rgb(31, 51, 64)', // #1f3340
    )
  })

  test('AC-theme-12: with "personalizado" <html> carries the inline variables and the body background is the chosen wall', async ({
    page,
  }) => {
    await admin.post('/api/globals/theme', {
      preset: 'personalizado',
      custom: {
        basePreset: 'clasico',
        colors: { wall: '#fbf7ef', wallInk: '#2b2119', frame: '#f3ede3' },
      },
    })
    await gotoWithTheme(page, '/', 'personalizado')
    expect(await page.locator('html').getAttribute('style')).toContain('--color-wall:#fbf7ef')
    expect(await page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
      'rgb(251, 247, 239)',
    )
  })
})
