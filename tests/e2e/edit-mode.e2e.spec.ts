/**
 * La sala en modo edición (spec `edit-mode.md`; P3.T3): rama de edición de `/area/[slug]` (R-16,
 * A-50), badges y "Ver como visitante" (AC-edit-15), D-15 (AC-edit-14), barra de las demás páginas
 * (decisión 7) y axe sobre la sala en edición (AC-edit-43, parte de P3.T3).
 * Solo escritorio (D-15). Usuario y sala propios (`editModeUser`, `e2e-edicion-sala`).
 */

import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import { login } from '../helpers/login'
import { cleanupTestUser, editModeUser, seedTestUser } from '../helpers/seedUser'
import { WORLD } from '../helpers/world-slugs'

const SLUG = 'e2e-edicion-sala'
let room: EditRoom

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Modo edición' })
const shelf = (page: Page, id: number) => page.locator(`[data-edit-shelf="${id}"]`)

async function enter(page: Page, path: string) {
  await page.goto(`/editar/entrar?a=${encodeURIComponent(path)}`)
  await expect(page).toHaveURL(new RegExp(`${path}$`))
}

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze()
  return results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)
}

test.describe('edit mode · sala', () => {
  test.beforeAll(async () => {
    await seedTestUser(editModeUser)
    room = await seedEditRoom(SLUG, 'E2E Sala en edición')
  })

  test.afterAll(async () => {
    await cleanupEditRoom(SLUG)
    await cleanupTestUser(editModeUser)
  })

  test('AC-edit-05 R-16: a disabled room is a 404 for visitors and shows the banner in edit mode', async ({
    page,
  }) => {
    const visitor = await page.goto(`/area/${SLUG}`)
    expect(visitor?.status()).toBe(404)

    await login({ page, user: editModeUser })
    await enter(page, `/area/${SLUG}`)
    await expect(page.getByRole('heading', { level: 1, name: room.name })).toBeVisible()
    await expect(
      page.getByText('Esta sala no está abierta al público (deshabilitada).'),
    ).toBeVisible()
    await expect(bar(page).getByText('Sala deshabilitada')).toBeVisible()
  })

  test.describe('with a session', () => {
    test.beforeEach(async ({ page }) => {
      await login({ page, user: editModeUser })
      await enter(page, `/area/${SLUG}`)
      await expect(shelf(page, room.shelves.work)).toBeVisible()
    })

    test('AC-edit-15 R-16: badges on the draft work shelf and on the draft work inside the series', async ({
      page,
    }) => {
      await expect(shelf(page, room.shelves.draftWork).locator('[data-status-badge]')).toHaveText(
        'Borrador',
      )
      await expect(shelf(page, room.shelves.work).locator('[data-status-badge]')).toHaveCount(0)
      const series = shelf(page, room.shelves.series)
      await expect(series.locator('[data-status-badge]')).toHaveText('Borrador')
      await expect(series).toHaveAttribute(
        'aria-label',
        /obras no publicadas: «.*borrador en serie»/,
      )
    })

    test('AC-edit-15: "Ver como visitante" hides badges, banner and handles, and comes back', async ({
      page,
    }) => {
      const toggle = bar(page).getByRole('button', { name: 'Ver como visitante' })
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('main [data-status-badge]')).toHaveCount(0)
      await expect(page.locator('[data-area-banner]')).toHaveCount(0)
      await expect(page.locator('[data-edit-shelf]')).toHaveCount(0)
      await toggle.click()
      await expect(shelf(page, room.shelves.draftWork).locator('[data-status-badge]')).toHaveText(
        'Borrador',
      )
    })

    test('AC-edit-25: a click on a shelf selects it and does not navigate', async ({ page }) => {
      const target = shelf(page, room.shelves.work)
      await target.click()
      await expect(target).toHaveAttribute('aria-current', 'true')
      await expect(page).toHaveURL(new RegExp(`/area/${SLUG}$`))
    })

    test('AC-edit-23: the keyboard selects and moves a shelf; the live region announces it', async ({
      page,
    }) => {
      const target = shelf(page, room.shelves.draftWork)
      await target.focus()
      await page.keyboard.press('Enter')
      await expect(target).toHaveAttribute('aria-current', 'true')
      await page.keyboard.press('ArrowDown')
      await expect(target).toHaveAttribute('aria-label', /columna 1, fila 2, 6 × 4/)
      await expect(page.locator('[aria-live="polite"]')).toContainText('fila 2')
      await expect(bar(page).getByText('Cambios sin guardar')).toBeVisible()
      await page.keyboard.press('Control+z')
      await expect(bar(page).getByText('Cambios sin guardar')).toHaveCount(0)
    })

    test('AC-edit-14 D-15: at 1023 px there is no editor; at 1024 px it is back with the unsaved changes', async ({
      page,
    }) => {
      const target = shelf(page, room.shelves.draftWork)
      await target.focus()
      await page.keyboard.press('Enter')
      await page.keyboard.press('ArrowDown')
      await expect(bar(page).getByText('Cambios sin guardar')).toBeVisible()

      await page.setViewportSize({ width: 1023, height: 800 })
      await expect(bar(page).getByText('Editá desde una computadora')).toBeVisible()
      await expect(page.locator('[data-edit-shelf]')).toHaveCount(0)
      await expect(bar(page).getByRole('button', { name: 'Guardar' })).toHaveCount(0)
      await expect(bar(page).getByRole('button', { name: 'Salir' })).toBeVisible()

      await page.setViewportSize({ width: 1024, height: 800 })
      await expect(page.locator('[data-edit-shelf]').first()).toBeVisible()
      await expect(bar(page).getByText('Cambios sin guardar')).toBeVisible()
      await expect(shelf(page, room.shelves.draftWork)).toHaveAttribute('aria-label', /fila 2/)
    })

    test('AC-edit-43: axe finds no serious violations, without and with a selected shelf', async ({
      page,
    }) => {
      expect(await seriousViolations(page)).toEqual([])
      await shelf(page, room.shelves.series).click()
      expect(await seriousViolations(page)).toEqual([])
    })

    test('decision 7: other pages show the navigation-only bar; Salir leaves edit mode', async ({
      page,
      context,
    }) => {
      await page.goto('/deposito')
      await expect(bar(page).getByText('Esta página todavía no se edita acá.')).toBeVisible()
      await bar(page).getByRole('button', { name: 'Salir' }).click()
      await expect(page).toHaveURL(/\/deposito$/)
      await expect(bar(page)).toHaveCount(0)
      const cookies = await context.cookies()
      expect(cookies.find((c) => c.name === '__prerender_bypass' && c.value)).toBeUndefined()
    })
  })

  test('AC-edit-06 A-50: with the Draft Mode cookie but no session, the public room and "Tu sesión venció"', async ({
    page,
    context,
  }) => {
    const path = `/area/${WORLD.areas.pintura}`
    await login({ page, user: editModeUser })
    await enter(page, path)
    await expect(page.locator('[data-edit-shelf]').first()).toBeVisible()

    await context.clearCookies({ name: 'payload-token' })
    await page.reload()
    await expect(bar(page).getByText('Tu sesión venció')).toBeVisible()
    await expect(page.locator('[data-edit-shelf]')).toHaveCount(0)
    await expect(page.locator('main [data-shelf-id]').first()).toBeVisible()
    await expect(bar(page).getByRole('button', { name: 'Salir' })).toBeVisible()
  })
})
