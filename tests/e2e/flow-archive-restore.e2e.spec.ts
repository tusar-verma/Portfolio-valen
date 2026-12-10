/**
 * Archivar y restaurar (P4.T6; spec `content-flows.md`, F-07 / F-08, AC-flow-41, decisiones 10 y
 * 11). Corre EN SERIE (proyecto `serial-flow`): archivar con depósito cambia `/deposito`, que
 * `storage.e2e` cuenta. Usuario `flowArchiveUser` y una sala ACTIVA por test; al
 * terminar, `cleanupEditRoom` borra las obras (el depósito vuelve a ser el del mundo).
 */

import { expect, test, type Page } from '@playwright/test'

import { eventually, uid } from '../helpers/e2e-api'
import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import {
  banner,
  bar,
  dialog,
  editShelf,
  enterRoom,
  live,
  onShelf,
  publicCell,
  selectedShelf,
  workByTitle,
} from '../helpers/flow'
import { login } from '../helpers/login'
import { cleanupTestUser, flowArchiveUser, seedTestUser } from '../helpers/seedUser'

let room: EditRoom
const roomPath = () => `/area/${room.slug}`

/**
 * Archiva la obra publicada de la sala desde el panel de su estante `shelfId` (cambia al
 * restaurarla: es un estante nuevo), con la elección del depósito.
 */
async function archiveWork(page: Page, storage: boolean, shelfId = room.shelves.work) {
  await onShelf(page, shelfId)
  const panel = page.locator(`[data-shelf-panel="${shelfId}"]`)
  await panel.getByRole('button', { name: 'Archivar obra…' }).click()
  const archive = dialog(page, 'archive-dialog')
  await expect(archive.getByRole('button', { name: 'Cancelar' })).toBeFocused()
  const submit = archive.getByRole('button', { name: 'Archivar', exact: true })
  // decisión 10: la elección es obligatoria
  await expect(submit).toBeDisabled()
  await archive.getByLabel(storage ? 'Mostrarla en el depósito' : 'No mostrarla').check()
  await submit.click()
  await expect(archive).toHaveCount(0)
  await expect(live(page)).toContainText(`Archivaste «${room.titles.work}»: salió de la sala.`)
  await expect(editShelf(page, shelfId)).toHaveCount(0)
}

/** ¿El depósito público lista el título? (`updateTag('storage')`: primera visita). */
const inStorage = (html: string) => html.includes(room.titles.work)

test.describe('flujos · archivar y restaurar (F-07, F-08)', () => {
  test.beforeAll(async () => {
    await seedTestUser(flowArchiveUser)
  })

  test.beforeEach(async () => {
    room = await seedEditRoom(`e2e-flow-archivo-${uid()}`, `E2E Archivo ${uid()}`, {
      status: 'active',
    })
  })

  test.afterEach(async () => {
    await cleanupEditRoom(room.slug)
  })

  test.afterAll(async () => {
    await cleanupTestUser(flowArchiveUser)
  })

  test('AC-flow-41 R-12: archive with storage → out of the room and in /deposito; "Deshacer archivado" puts it back in the same place; "Restaurar" from /deposito → placing mode → back in the room and out of /deposito', async ({
    page,
    browser,
  }) => {
    const visitorContext = await browser.newContext()
    const visitor = await visitorContext.newPage()

    await login({ page, user: flowArchiveUser })
    await enterRoom(page, room.slug)
    await archiveWork(page, true)
    const work = (await workByTitle(room.titles.work))!
    expect(work).toMatchObject({ status: 'archived', showInStorage: true })
    await eventually(visitor, '/deposito', (html) => inStorage(html), 'depósito con la obra')
    await visitor.goto(roomPath())
    await expect(publicCell(visitor, room.shelves.series)).toBeVisible()
    await expect(publicCell(visitor, room.shelves.work)).toHaveCount(0)

    // decisión 11: "Deshacer archivado" → el mismo lugar
    await live(page).getByRole('button', { name: 'Deshacer archivado' }).click()
    await expect(live(page)).toContainText(`Restauraste «${room.titles.work}».`)
    await expect(selectedShelf(page)).toHaveAttribute(
      'aria-label',
      new RegExp(`«${room.titles.work}», columna 13, fila 1, 6 × 4`),
    )
    const restoredShelf = Number(await selectedShelf(page).getAttribute('data-edit-shelf'))
    expect((await workByTitle(room.titles.work))?.status).toBe('published')
    await eventually(visitor, '/deposito', (html) => !inStorage(html), 'depósito sin la obra')

    // otra vez al depósito, y se restaura desde ahí (modo edición)
    await page.keyboard.press('Escape')
    await archiveWork(page, true, restoredShelf)
    await page.goto('/deposito')
    await page
      .getByRole('toolbar', { name: 'Restaurar obras del depósito' })
      .getByRole('link', { name: `Restaurar «${room.titles.work}»` })
      .click()
    await expect(page).toHaveURL(new RegExp(`${roomPath()}$`))
    await expect(banner(page)).toContainText(`Restaurar «${room.titles.work}»: elegí dónde vuelve`)
    await banner(page).getByRole('button', { name: 'Primer lugar libre' }).click()
    await expect(live(page)).toContainText(`Restauraste «${room.titles.work}».`)
    const shelfId = Number(await selectedShelf(page).getAttribute('data-edit-shelf'))
    expect((await workByTitle(room.titles.work))?.status).toBe('published')

    await eventually(visitor, '/deposito', (html) => !inStorage(html), 'depósito sin la obra')
    await visitor.goto(roomPath())
    await expect(publicCell(visitor, shelfId)).toBeVisible()
    await visitorContext.close()
  })

  test('AC-flow-41 R-16: archive without storage → not in /deposito; the admin offers "Restaurar y ubicar" (no "Ver en el museo") → "Restaurar sin ubicar" leaves it published in "Sin ubicar"', async ({
    page,
  }) => {
    await login({ page, user: flowArchiveUser })
    await enterRoom(page, room.slug)
    await archiveWork(page, false)
    const work = (await workByTitle(room.titles.work))!
    expect(work).toMatchObject({ status: 'archived', showInStorage: false })
    const storage = await page.request.get('/deposito')
    expect(await storage.text()).not.toContain(room.titles.work)

    await page.goto(`/admin/collections/works/${work.id}`)
    await expect(page.getByRole('link', { name: 'Ver en el museo' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Ubicar en su sala' })).toHaveCount(0)
    await page.getByRole('link', { name: 'Restaurar y ubicar' }).click()

    await expect(page).toHaveURL(new RegExp(`${roomPath()}$`))
    await expect(banner(page)).toContainText(`Restaurar «${room.titles.work}»`)
    await banner(page).getByRole('button', { name: 'Restaurar sin ubicar' }).click()
    await expect(live(page)).toContainText(
      `Restauraste «${room.titles.work}». Quedó sin ubicar: está en "Sin ubicar".`,
    )
    expect((await workByTitle(room.titles.work))?.status).toBe('published')
    await bar(page)
      .getByRole('button', { name: /^Sin ubicar/ })
      .click()
    await expect(
      dialog(page, 'unplaced-tray').locator(`[data-unplaced-work="${work.id}"]`),
    ).toBeVisible()
  })
})
