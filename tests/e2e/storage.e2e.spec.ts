/** Depósito: no enlaza a las obras archivadas y las abre en un visor (spec `page-storage.md`). */
import { expect, test } from '@playwright/test'

import { WORLD } from '../helpers/world-slugs'

const { titles } = WORLD

test.describe('storage', () => {
  test('AC-storage-04: no work of the storage is a link to /obra/…', async ({ page }) => {
    await page.goto('/deposito')
    await expect(page.getByRole('heading', { level: 1, name: 'Depósito' })).toBeVisible()
    await expect(page.locator('main a[href^="/obra/"]')).toHaveCount(0)
    // solo la archivada marcada para mostrar
    await expect(page.locator('[data-storage-work]')).toHaveCount(1)
    await expect(page.getByText(titles.archivedShown)).toBeVisible()
    await expect(page.getByText(titles.archivedHidden)).toHaveCount(0)
  })

  test('AC-storage-07: a click opens the viewer with the big image and plaque; Esc closes; no description', async ({
    page,
  }) => {
    await page.goto('/deposito')
    await page.locator('[data-storage-work] a').click()
    const dialog = page.locator('dialog[open]')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('img')).toHaveAttribute('src', /-\d+x\d+\.webp$/)
    await expect(dialog.getByText(titles.archivedShown)).toBeVisible()
    await expect(dialog.getByText('2019 · Grabado')).toBeVisible()
    expect(await page.content()).not.toContain('Descripción privada')
    await page.keyboard.press('Escape')
    await expect(page.locator('dialog[open]')).toHaveCount(0)
  })

  test('AC-storage-08: /deposito answers with robots noindex', async ({ page }) => {
    await page.goto('/deposito')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  })
})

test.describe('storage without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('AC-storage-07: without JS each work is an #obra-n link to its big image', async ({
    page,
  }) => {
    await page.goto('/deposito')
    await expect(page.locator('[data-storage-work] a')).toHaveAttribute('href', '#obra-1')
    await expect(page.locator('#obra-1 img')).toHaveAttribute('src', /-\d+x\d+\.webp$/)
  })
})
