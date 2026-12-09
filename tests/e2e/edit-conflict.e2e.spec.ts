/**
 * Conflicto entre dos pestañas (P3.T5; AC-edit-41, A-44', decisión 6 de `edit-mode.md`).
 * Las dos pestañas editan la misma sala; guarda la primera; la segunda recibe el diálogo
 * "Recargar la sala" / "Cancelar" y, al recargar, trae lo de la primera. Solo escritorio (D-15);
 * usuario propio (`editConflictUser`) y una sala por test.
 */

import { expect, test, type Page } from '@playwright/test'

import { uid } from '../helpers/e2e-api'
import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import { login } from '../helpers/login'
import { cleanupTestUser, editConflictUser, seedTestUser } from '../helpers/seedUser'

let room: EditRoom
const roomPath = () => `/area/${room.slug}`

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Modo edición' })
const live = (page: Page) => page.locator('[data-edit-bar] [aria-live="polite"]')
const editShelf = (page: Page, id: number) => page.locator(`[data-edit-shelf="${id}"]`)
const conflictDialog = (page: Page) => page.locator('[data-conflict-dialog]')

async function enter(page: Page) {
  await page.goto(`/editar/entrar?a=${encodeURIComponent(roomPath())}`)
  await expect(page).toHaveURL(new RegExp(`${roomPath()}$`))
  await expect(editShelf(page, room.shelves.work)).toBeVisible()
}

async function onShelf(page: Page, id: number, ...keys: string[]) {
  await editShelf(page, id).focus()
  await page.keyboard.press('Enter')
  for (const key of keys) await page.keyboard.press(key)
}

/** Dos pestañas de la misma sesión en la misma sala; la primera guarda un cambio. */
async function firstTabSaves(page: Page): Promise<Page> {
  await login({ page, user: editConflictUser })
  await enter(page)
  const second = await page.context().newPage()
  await enter(second)
  await onShelf(page, room.shelves.work, 'ArrowDown')
  await bar(page).getByRole('button', { name: 'Guardar' }).click()
  await expect(live(page)).toContainText('Guardado.')
  // la segunda pestaña cambia otra cosa y guarda: la sala ya no es la que abrió
  await onShelf(second, room.shelves.draftWork, 'ArrowDown')
  await bar(second).getByRole('button', { name: 'Guardar' }).click()
  await expect(conflictDialog(second)).toBeVisible()
  await expect(conflictDialog(second)).toContainText(
    'Esta sala cambió en otra pestaña o en el admin desde que la abriste.',
  )
  await expect(conflictDialog(second).getByRole('button', { name: 'Cancelar' })).toBeFocused()
  return second
}

test.describe("edit mode · conflicto (A-44')", () => {
  test.beforeAll(async () => {
    await seedTestUser(editConflictUser)
  })

  test.beforeEach(async () => {
    room = await seedEditRoom(`e2e-edicion-conflicto-${uid()}`, 'E2E Sala conflicto')
  })

  test.afterEach(async () => {
    await cleanupEditRoom(room.slug)
  })

  test.afterAll(async () => {
    await cleanupTestUser(editConflictUser)
  })

  test('AC-edit-41: the second tab gets the dialog; "Recargar la sala" brings the first tab\'s change', async ({
    page,
  }) => {
    const second = await firstTabSaves(page)
    await conflictDialog(second).getByRole('button', { name: 'Recargar la sala' }).click()
    // recarga sin el diálogo del navegador y sin el aviso de borrador viejo
    await expect(editShelf(second, room.shelves.work)).toHaveAttribute('aria-label', /fila 2,/)
    await expect(editShelf(second, room.shelves.draftWork)).toHaveAttribute('aria-label', /fila 1,/)
    await expect(bar(second).getByText('Cambios sin guardar')).toHaveCount(0)
    await expect(conflictDialog(second)).not.toBeVisible()
    await expect(live(second)).not.toContainText('versión vieja')
    // y ahora sí puede guardar sobre la versión nueva
    await onShelf(second, room.shelves.draftWork, 'ArrowDown')
    await bar(second).getByRole('button', { name: 'Guardar' }).click()
    await expect(live(second)).toContainText('Guardado.')
  })

  test("AC-edit-41: Cancelar keeps the changes, blocks Guardar and leaves a 'Recargar la sala' in the bar", async ({
    page,
  }) => {
    const second = await firstTabSaves(page)
    await conflictDialog(second).getByRole('button', { name: 'Cancelar' }).click()
    await expect(conflictDialog(second)).not.toBeVisible()
    await expect(bar(second).getByText('Cambios sin guardar')).toBeVisible()
    await expect(editShelf(second, room.shelves.draftWork)).toHaveAttribute('aria-label', /fila 2,/)
    await expect(bar(second).getByRole('button', { name: 'Guardar' })).toBeDisabled()
    const note = second.locator('[data-conflict-note]')
    await expect(note).toBeVisible()
    await note.getByRole('button', { name: 'Recargar la sala' }).click()
    await expect(editShelf(second, room.shelves.work)).toHaveAttribute('aria-label', /fila 2,/)
    await expect(editShelf(second, room.shelves.draftWork)).toHaveAttribute('aria-label', /fila 1,/)
    await expect(bar(second).getByText('Cambios sin guardar')).toHaveCount(0)
  })
})
