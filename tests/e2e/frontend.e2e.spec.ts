import { expect, test } from '@playwright/test'

// Hasta la Fase 2 (P2.T4) la entrada es una página provisoria; este test se reemplaza entonces.
test.describe('Frontend (placeholder, replaced in P2.T6)', () => {
  test('home page renders the placeholder and links to the admin', async ({ page }) => {
    await page.goto('/')
    await expect(
      page.getByRole('heading', { level: 1, name: 'Museo en construcción' }),
    ).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Entrar al panel de administración' }),
    ).toHaveAttribute('href', '/admin')
  })
})
