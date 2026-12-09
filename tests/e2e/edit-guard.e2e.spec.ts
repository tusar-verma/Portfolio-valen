/**
 * Guarda de cambios sin guardar y borrador local (spec `edit-mode.md`; AC-edit-13, AC-edit-16).
 * Solo escritorio (D-15). Usuario y sala propios (`editGuardUser`, `e2e-edicion-guarda`).
 */

import { expect, test, type Page } from '@playwright/test'

import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import { login } from '../helpers/login'
import { cleanupTestUser, editGuardUser, seedTestUser } from '../helpers/seedUser'

const SLUG = 'e2e-edicion-guarda'
const ROOM = `/area/${SLUG}`
let room: EditRoom

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Modo edición' })
const dialog = (page: Page) => page.locator('[data-unsaved-dialog]')
const draftKey = () => `edit:area:${room.areaId}`

async function enter(page: Page) {
  await page.goto(`/editar/entrar?a=${encodeURIComponent(ROOM)}`)
  await expect(page).toHaveURL(new RegExp(`${ROOM}$`))
  await expect(page.locator('[data-edit-shelf]').first()).toBeVisible()
}

/** Un cambio sin guardar con el teclado: baja el estante de la obra publicada una fila. */
async function makeChange(page: Page) {
  const target = page.locator(`[data-edit-shelf="${room.shelves.work}"]`)
  await target.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowDown')
  await expect(bar(page).getByText('Cambios sin guardar')).toBeVisible()
}

/** Claves del borrador local de esta sala. */
async function draftKeys(page: Page) {
  return page.evaluate(
    (prefix) => Object.keys(localStorage).filter((k) => k.startsWith(prefix)),
    draftKey(),
  )
}

test.describe('edit mode · guarda y borrador', () => {
  test.beforeAll(async () => {
    await seedTestUser(editGuardUser)
    room = await seedEditRoom(SLUG, 'E2E Sala guarda')
  })

  test.afterAll(async () => {
    await cleanupEditRoom(SLUG)
    await cleanupTestUser(editGuardUser)
  })

  test.beforeEach(async ({ page }) => {
    await login({ page, user: editGuardUser })
    await enter(page)
  })

  test('AC-edit-13: without changes an internal link navigates right away', async ({ page }) => {
    await page
      .getByRole('navigation', { name: 'Recorrido' })
      .getByRole('link', { name: 'Museo' })
      .click()
    await expect(page).toHaveURL(/\/museo$/)
    await expect(dialog(page)).not.toBeVisible()
  })

  test('AC-edit-13: with changes an internal link opens the dialog; Cancelar stays', async ({
    page,
  }) => {
    await makeChange(page)
    await page
      .getByRole('navigation', { name: 'Recorrido' })
      .getByRole('link', { name: 'Museo' })
      .click()
    await expect(dialog(page)).toBeVisible()
    await expect(dialog(page)).toContainText('Tenés cambios sin guardar. ¿Salir igual?')
    await expect(dialog(page).getByRole('button', { name: 'Cancelar' })).toBeFocused()
    await dialog(page).getByRole('button', { name: 'Cancelar' }).click()
    await expect(dialog(page)).not.toBeVisible()
    await expect(page).toHaveURL(new RegExp(`${ROOM}$`))
    await expect(bar(page).getByText('Cambios sin guardar')).toBeVisible()

    // confirmado, navega
    await page
      .getByRole('navigation', { name: 'Recorrido' })
      .getByRole('link', { name: 'Museo' })
      .click()
    await dialog(page).getByRole('button', { name: 'Salir sin guardar' }).click()
    await expect(page).toHaveURL(/\/museo$/)
  })

  test('AC-edit-13: with changes, closing the tab triggers beforeunload', async ({ page }) => {
    await makeChange(page)
    const asked = page.waitForEvent('dialog')
    await page.close({ runBeforeUnload: true })
    const beforeUnload = await asked
    expect(beforeUnload.type()).toBe('beforeunload')
    await beforeUnload.accept()
  })

  test('AC-edit-13: with changes "Salir" asks before leaving edit mode', async ({
    page,
    context,
  }) => {
    await makeChange(page)
    await bar(page).getByRole('button', { name: 'Salir' }).click()
    await expect(dialog(page)).toBeVisible()
    // ya confirmó: el navegador no vuelve a preguntar (beforeunload)
    let browserAsked = false
    page.on('dialog', (d) => {
      browserAsked = true
      void d.accept()
    })
    await dialog(page).getByRole('button', { name: 'Salir sin guardar' }).click()
    // la sala está deshabilitada: fuera del modo edición es un 404, pero ya sin la cookie
    await expect(page).toHaveURL(new RegExp(`${ROOM}$`))
    await expect
      .poll(async () =>
        (await context.cookies()).find((c) => c.name === '__prerender_bypass' && c.value),
      )
      .toBeUndefined()
    expect(browserAsked).toBe(false)
  })

  test('AC-edit-16: an unsaved change survives in localStorage and is offered back on return', async ({
    page,
    context,
  }) => {
    await makeChange(page)
    await expect.poll(() => draftKeys(page)).toHaveLength(1)
    expect((await draftKeys(page))[0]).toMatch(new RegExp(`^${draftKey()}:v\\d+$`))

    // otra pestaña (mismo navegador): se ofrece recuperar
    const other = await context.newPage()
    await other.goto(ROOM)
    const offer = other.getByRole('group', { name: 'Borrador local' })
    await expect(offer).toContainText('Tenés cambios sin guardar de')
    await offer.getByRole('button', { name: 'Recuperar' }).click()
    await expect(bar(other).getByText('Cambios sin guardar')).toBeVisible()
    await expect(other.locator(`[data-edit-shelf="${room.shelves.work}"]`)).toHaveAttribute(
      'aria-label',
      /fila 2/,
    )
  })

  test('AC-edit-16: drafts of another version are dropped with a notice', async ({ page }) => {
    await page.evaluate((key) => {
      localStorage.setItem(`${key}:v999`, JSON.stringify({ savedAt: 1, layout: [] }))
    }, draftKey())
    await page.reload()
    await expect(page.getByText('Había cambios sin guardar sobre una versión vieja')).toBeVisible()
    expect(await draftKeys(page)).toEqual([])
  })
})
