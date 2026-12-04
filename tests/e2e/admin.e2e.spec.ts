import { test, expect, Page } from '@playwright/test'
import { login } from '../helpers/login'
import { cleanupAreas, e2eAreas, seedAreas } from '../helpers/seedAreas'
import { seedTestUser, cleanupTestUser, testUser } from '../helpers/seedUser'

// AC-cm-11: el admin está en español y agrupa las colecciones (Museo, Biblioteca, Ajustes, Sistema).
test.describe('Admin Panel', () => {
  let page: Page

  test.beforeAll(async ({ browser }, testInfo) => {
    await seedTestUser()
    await seedAreas()

    const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL })
    page = await context.newPage()

    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    await cleanupAreas()
    await cleanupTestUser()
  })

  test('AC-cm-11: the dashboard is in Spanish and shows the four groups', async () => {
    await page.goto('/admin')
    for (const group of ['Museo', 'Biblioteca', 'Ajustes', 'Sistema']) {
      await expect(page.getByRole('heading', { name: group, exact: true })).toBeVisible()
    }
    // Colecciones con etiqueta en español dentro de sus grupos
    for (const label of ['Áreas', 'Obras']) {
      await expect(page.getByRole('link', { name: new RegExp(`^${label}`) }).first()).toBeVisible()
    }
  })

  test('AC-cm-11: can open the Obras list', async () => {
    await page.goto('/admin')
    // La tarjeta del tablero y el menú lateral enlazan igual; se usa el enlace de la tarjeta.
    await page.getByRole('link', { name: /Mostrar todos los elementos de Obras/ }).click()
    await expect(page).toHaveURL(/\/admin\/collections\/works/)
    await expect(page.getByRole('heading', { name: 'Obras', level: 1 })).toBeVisible()
  })

  test('AC-cm-12: R-14 the areas list hides archived areas unless filtered by Estado', async () => {
    await page.goto('/admin/collections/areas')
    await expect(page.getByText(e2eAreas.active)).toBeVisible()
    await expect(page.getByText(e2eAreas.archived)).toHaveCount(0)

    // Filtrar por Estado = Archivada las vuelve alcanzables
    await page.goto('/admin/collections/areas?where[status][equals]=archived')
    await expect(page.getByText(e2eAreas.archived)).toBeVisible()
    await expect(page.getByText(e2eAreas.active)).toHaveCount(0)
  })
})
