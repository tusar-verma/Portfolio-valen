/**
 * Ubicar y entradas desde fuera de la sala (P4.T6; spec `content-flows.md`): F-06 → F-03
 * (AC-flow-40), `/editar/ubicar` (AC-flow-34), D-15 (AC-flow-36), la barra de la página de la obra
 * (AC-flow-35, con `Archivar…`) y los botones del admin (AC-flow-33). Solo escritorio; usuario
 * `flowPlaceUser` y una sala ACTIVA por test.
 *
 * Corre EN SERIE (proyecto `serial-flow`, después de los públicos): sus salas ACTIVAS y las
 * acciones de contenido invalidan el hall, cuyas puertas cuentan `hall.e2e` y `visibility.e2e`.
 */

import { expect, test, type Page } from '@playwright/test'

import { uid } from '../helpers/e2e-api'
import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import {
  banner,
  bar,
  clickCell,
  deleteShelf,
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
import { cleanupTestUser, flowPlaceUser, seedTestUser } from '../helpers/seedUser'

let room: EditRoom
const roomPath = () => `/area/${room.slug}`

async function signIn(page: Page) {
  await login({ page, user: flowPlaceUser })
}

test.describe('flujos · ubicar y entradas (F-03, F-06, P4.T5)', () => {
  test.beforeAll(async () => {
    await seedTestUser(flowPlaceUser)
  })

  test.beforeEach(async () => {
    room = await seedEditRoom(`e2e-flow-ubicar-${uid()}`, 'E2E Sala ubicar', { status: 'active' })
  })

  test.afterEach(async () => {
    await cleanupEditRoom(room.slug)
  })

  test.afterAll(async () => {
    await cleanupTestUser(flowPlaceUser)
  })

  test('AC-flow-40 F-06 → F-03: remove a shelf and save → "Ubicar de nuevo" → click a free spot → the visitor sees it again', async ({
    page,
    browser,
  }) => {
    await signIn(page)
    await enterRoom(page, room.slug)
    await onShelf(page, room.shelves.work, 'Delete')
    await page.keyboard.press('Control+s')
    await expect(live(page)).toContainText(`«${room.titles.work}» quedó sin ubicar.`)
    await live(page).getByRole('button', { name: 'Ubicar de nuevo' }).click()

    await expect(banner(page)).toContainText(`Elegí dónde va «${room.titles.work}»`)
    // mientras dura el modo ubicar no se edita el layout
    await expect(bar(page).getByRole('button', { name: 'Agregar…' })).toBeDisabled()
    await clickCell(page, 3, 16) // el fantasma se centra: columna 1, fila 15
    await expect(live(page)).toContainText(`Ubicaste «${room.titles.work}».`)
    await expect(banner(page)).toHaveCount(0)
    const shelf = selectedShelf(page)
    await expect(shelf).toHaveAttribute('aria-label', /columna 1, fila 15,/)
    const shelfId = Number(await shelf.getAttribute('data-edit-shelf'))

    const visitorContext = await browser.newContext()
    const visitor = await visitorContext.newPage()
    await visitor.goto(roomPath())
    await expect(publicCell(visitor, shelfId)).toBeVisible()
    await visitorContext.close()
  })

  test('AC-flow-34: without a session /editar/ubicar goes to the login and comes back in placing mode (parameter removed); invalid work → /museo; R-04 an already placed work is selected', async ({
    page,
  }) => {
    const work = (await workByTitle(room.titles.work))!
    await deleteShelf(room.shelves.work)

    await page.goto(`/editar/ubicar?obra=${work.id}`)
    await expect(page).toHaveURL(/\/admin\/login\?redirect=/)
    await page.fill('#field-email', flowPlaceUser.email)
    await page.fill('#field-password', flowPlaceUser.password)
    await page.click('button[type="submit"]')
    await expect(page).toHaveURL(new RegExp(`${roomPath()}$`))
    await expect(banner(page)).toContainText(`Elegí dónde va «${room.titles.work}»`)
    // recargar no repite la entrada: el parámetro ya no está
    expect(new URL(page.url()).search).toBe('')
    await banner(page).getByRole('button', { name: 'Cancelar' }).click()
    await expect(banner(page)).toHaveCount(0)

    // obra que no existe (con sesión) → /museo
    await page.goto('/editar/ubicar?obra=999999')
    await expect(page).toHaveURL(/\/museo$/)

    // R-04: la obra que ya tiene estante → la sala con ese estante elegido, sin modo ubicar
    const placed = (await workByTitle(room.titles.draftWork))!
    await page.goto(`/editar/ubicar?obra=${placed.id}`)
    await expect(page).toHaveURL(new RegExp(`${roomPath()}$`))
    await expect(editShelf(page, room.shelves.draftWork)).toHaveAttribute('data-selected', '')
    await expect(live(page)).toContainText(`«${room.titles.draftWork}» ya está en esta sala.`)
    await expect(banner(page)).toHaveCount(0)
  })

  test('AC-flow-36 D-15: at 1023 px /editar/ubicar keeps ?ubicar= and says "Editá desde una computadora"; at 1024 px placing mode appears', async ({
    page,
  }) => {
    const work = (await workByTitle(room.titles.work))!
    await deleteShelf(room.shelves.work)
    await signIn(page)
    await page.setViewportSize({ width: 1023, height: 800 })
    await page.goto(`/editar/ubicar?obra=${work.id}`)
    await expect(page).toHaveURL(new RegExp(`${roomPath()}\\?ubicar=obra:${work.id}$`))
    await expect(page.locator('[data-edit-bar]')).toContainText('Editá desde una computadora')
    await expect(page.getByRole('button', { name: 'Agregar…' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Sin ubicar/ })).toHaveCount(0)
    await expect(banner(page)).toHaveCount(0)

    await page.setViewportSize({ width: 1024, height: 800 })
    await expect(banner(page)).toContainText(`Elegí dónde va «${room.titles.work}»`)
    await expect(page).toHaveURL(new RegExp(`${roomPath()}$`))
  })

  test('AC-flow-35 F-07: the work page in edit mode offers "Ver en su sala" and "Archivar…" (opens the dialog in its room); the visitor gets no bar', async ({
    page,
    browser,
  }) => {
    const work = (await workByTitle(room.titles.work))!
    await signIn(page)
    await enterRoom(page, room.slug)
    await page.goto(`/obra/${work.slug}`)
    const actions = page.getByRole('toolbar', { name: 'Acciones de la obra' })
    await expect(actions.getByRole('link', { name: 'Ver en su sala' })).toHaveAttribute(
      'href',
      `/editar/ubicar?obra=${work.id}`,
    )
    await actions.getByRole('link', { name: 'Archivar…' }).click()

    await expect(page).toHaveURL(new RegExp(`${roomPath()}$`))
    const archive = dialog(page, 'archive-dialog')
    await expect(archive).toContainText(`Archivar «${room.titles.work}»`)
    await expect(archive.getByRole('button', { name: 'Cancelar' })).toBeFocused()
    await expect(editShelf(page, room.shelves.work)).toHaveAttribute('data-selected', '')
    await page.keyboard.press('Escape')
    await expect(archive).toHaveCount(0)
    // nada se archivó
    expect((await workByTitle(room.titles.work))?.status).toBe('published')

    // "Ver en su sala" con estante: la sala con su estante elegido (R-04)
    await page.goto(`/obra/${work.slug}`)
    await actions.getByRole('link', { name: 'Ver en su sala' }).click()
    await expect(page).toHaveURL(new RegExp(`${roomPath()}$`))
    await expect(editShelf(page, room.shelves.work)).toHaveAttribute('data-selected', '')

    // el visitante: la misma página sin la barra
    const visitorContext = await browser.newContext()
    const visitor = await visitorContext.newPage()
    await visitor.goto(`/obra/${work.slug}`)
    await expect(visitor.getByRole('heading', { level: 1, name: room.titles.work })).toBeVisible()
    await expect(visitor.locator('[data-work-edit]')).toHaveCount(0)
    await visitorContext.close()
  })

  test('AC-flow-33 R-16: the admin work view offers "Ubicar en su sala" + "Ver en el museo" (published) and no "Ver en el museo" for a draft', async ({
    page,
  }) => {
    const work = (await workByTitle(room.titles.work))!
    const draft = (await workByTitle(room.titles.draftWork))!
    await signIn(page)
    await page.goto(`/admin/collections/works/${work.id}`)
    await expect(page.getByRole('link', { name: 'Ubicar en su sala' })).toHaveAttribute(
      'href',
      `/editar/ubicar?obra=${work.id}`,
    )
    await expect(page.getByRole('link', { name: 'Ver en el museo' })).toHaveAttribute(
      'href',
      `/obra/${work.slug}`,
    )
    await expect(page.getByRole('link', { name: 'Restaurar y ubicar' })).toHaveCount(0)

    await page.goto(`/admin/collections/works/${draft.id}`)
    await expect(page.getByRole('link', { name: 'Ubicar en su sala' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Ver en el museo' })).toHaveCount(0)
    // "Ubicar en su sala" del borrador: su sala, con su estante elegido
    await page.getByRole('link', { name: 'Ubicar en su sala' }).click()
    await expect(page).toHaveURL(new RegExp(`${roomPath()}$`))
    await expect(editShelf(page, room.shelves.draftWork)).toHaveAttribute('data-selected', '')
  })
})
