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

  test("AC-edit-04: A-41' a saved area shows 'Editar en el museo' with its saved slug", async () => {
    await page.goto('/admin/collections/areas')
    await page.getByRole('link', { name: e2eAreas.active, exact: true }).click()
    await expect(page).toHaveURL(/\/admin\/collections\/areas\/\d+/)

    const button = page.getByRole('link', { name: 'Editar en el museo', exact: true }).last()
    await expect(button).toBeVisible()
    const href = await button.getAttribute('href')
    const slug = await page.locator('#field-slug').inputValue()
    expect(href).toBe(`/editar/entrar?a=${encodeURIComponent(`/area/${slug}`)}`)

    // Tipear otro slug no cambia el link: usa el guardado.
    await page.locator('#field-slug').fill(`${slug}-sin-guardar`)
    expect(await button.getAttribute('href')).toBe(href)
  })

  test('AC-edit-04: a new (unsaved) area has no edit button; the nav has the general link', async () => {
    await page.goto('/admin/collections/areas/create')
    await expect(page.locator('#field-name')).toBeVisible()
    // El único "Editar en el museo" de la pantalla es el de la navegación, a la sala principal.
    const links = page.getByRole('link', { name: 'Editar en el museo', exact: true })
    await expect(links).toHaveCount(1)
    expect(await links.first().getAttribute('href')).toBe('/editar/entrar?a=%2Fmuseo')
    // Es un <a> común: sin target (misma pestaña).
    expect(await links.first().getAttribute('target')).toBeNull()
  })

  test('AC-pe-16: the main room shows a summary of the 3D museum and "Editar en el museo"; the JSON is read-only', async () => {
    await page.goto('/admin/globals/hall')
    const summary = page.locator('[data-museum-summary]')
    await expect(summary).toBeVisible()
    await expect(summary).toContainText(/\d+ pisos?, \d+ cruces?|Todavía no se guardó/)
    const button = summary.getByRole('link', { name: 'Editar en el museo', exact: true })
    expect(await button.getAttribute('href')).toBe('/editar/entrar?a=%2Fmuseo')
    // el campo del grafo no se edita a mano (decisión 1 de museum-graph.md)
    await expect(page.locator('#field-museum')).toHaveCount(1)
    await expect(
      page
        .locator(
          '#field-museum .read-only, #field-museum[aria-readonly="true"], .field-type.json.read-only',
        )
        .first(),
    ).toBeAttached()
  })
})
