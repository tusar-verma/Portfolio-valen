/**
 * Conflicto con las acciones de contenido (P4.T6; AC-flow-42, A-44', spec `content-flows.md`,
 * "Conflictos"): dos pestañas de la misma sesión en la misma sala. Corre EN SERIE (proyecto
 * `serial-flow`): una acción de contenido sube `layoutVersion` del área y su hook invalida el hall,
 * que `hall.e2e` / `visibility.e2e` cuentan. Usuario `flowConflictUser` y una sala por test.
 */

import { expect, test, type Page } from '@playwright/test'

import { uid } from '../helpers/e2e-api'
import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import {
  alertBox,
  bar,
  cleanupUploads,
  dialog,
  editShelf,
  enterRoom,
  live,
  onShelf,
  photo,
  upload,
} from '../helpers/flow'
import { login } from '../helpers/login'
import { cleanupTestUser, flowConflictUser, seedTestUser } from '../helpers/seedUser'

let room: EditRoom

const conflictDialog = (page: Page) => page.locator('[data-conflict-dialog]')
const enter = (page: Page) => enterRoom(page, room.slug)

test.describe("flujos · conflicto (A-44')", () => {
  test.beforeAll(async () => {
    await seedTestUser(flowConflictUser)
  })

  test.beforeEach(async () => {
    room = await seedEditRoom(`e2e-flow-conflicto-${uid()}`, 'E2E Sala conflicto contenido')
  })

  test.afterEach(async () => {
    await cleanupEditRoom(room.slug)
    await cleanupUploads(room.slug)
  })

  test.afterAll(async () => {
    await cleanupTestUser(flowConflictUser)
  })

  test("AC-flow-42 A-44': a content action in another tab → Guardar with unsaved changes gets CONFLICT", async ({
    page,
  }) => {
    await login({ page, user: flowConflictUser })
    await enter(page)
    const second = await page.context().newPage()
    await enter(second)
    // la primera tiene cambios sin guardar
    await onShelf(page, room.shelves.work, 'ArrowDown')
    await expect(bar(page).getByText('Cambios sin guardar')).toBeVisible()
    // la segunda crea una obra (acción de contenido: sube la versión de la sala)
    await bar(second).getByRole('button', { name: 'Agregar…' }).click()
    await dialog(second, 'add-menu').getByRole('button', { name: 'Obra nueva' }).click()
    const form = dialog(second, 'work-quick-form')
    await form.getByLabel('Título').fill(`${room.name} · otra pestaña`)
    await upload(form, [photo(room.slug)])
    await form.getByRole('button', { name: 'Crear', exact: true }).click()
    await expect(live(second)).toContainText('Creaste «')
    // la primera guarda: CONFLICT
    await bar(page).getByRole('button', { name: 'Guardar' }).click()
    await expect(conflictDialog(page)).toBeVisible()
  })

  test("AC-flow-42 A-44': a content action with the old room version reloads the room and warns, keeping what was typed", async ({
    page,
  }) => {
    await login({ page, user: flowConflictUser })
    await enter(page)
    const second = await page.context().newPage()
    await enter(second)
    // la primera abre "Obra nueva" y escribe
    await bar(page).getByRole('button', { name: 'Agregar…' }).click()
    await dialog(page, 'add-menu').getByRole('button', { name: 'Obra nueva' }).click()
    const form = dialog(page, 'work-quick-form')
    const title = `${room.name} · conflicto`
    await form.getByLabel('Título').fill(title)
    await upload(form, [photo(room.slug)])
    // mientras tanto la segunda guarda un cambio de layout
    await onShelf(second, room.shelves.work, 'ArrowDown')
    await bar(second).getByRole('button', { name: 'Guardar' }).click()
    await expect(live(second)).toContainText('Guardado.')
    // la primera crea con la versión vieja → aviso, la sala se recarga, el formulario se cierra
    await form.getByRole('button', { name: 'Crear', exact: true }).click()
    await expect(alertBox(page)).toContainText(
      `La sala cambió desde que la abriste; la recargamos. Revisá si «${title}» ya está`,
    )
    await expect(form).toHaveCount(0)
    await expect(editShelf(page, room.shelves.work)).toHaveAttribute('aria-label', /fila 2,/)
    // lo escrito (con la foto ya subida) sigue ahí para reintentar
    await bar(page).getByRole('button', { name: 'Agregar…' }).click()
    await dialog(page, 'add-menu').getByRole('button', { name: 'Obra nueva' }).click()
    await expect(form.getByLabel('Título')).toHaveValue(title)
    await expect(form.locator(`[data-photo="${photo(room.slug).name}"]`)).toHaveAttribute(
      'data-status',
      'done',
    )
    await form.getByRole('button', { name: 'Crear', exact: true }).click()
    await expect(live(page)).toContainText(`Creaste «${title}»`)
  })
})
