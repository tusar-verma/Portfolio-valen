/**
 * F-01 punta a punta (P4.T6; spec `content-flows.md`, AC-flow-37, AC-flow-25, AC-flow-24 y la parte
 * de teclado de AC-flow-43): "+ acá" → Obra nueva → foto subida de verdad (modo `server`, sin R2) →
 * Crear. Solo escritorio (D-15); usuario propio (`flowCreateUser`) y una sala ACTIVA por test (la
 * caché pública de un test no se cruza con la del otro).
 *
 * Corre EN SERIE (proyecto `serial-flow`, después de los públicos): sus salas ACTIVAS y las
 * acciones de contenido invalidan el hall, cuyas puertas cuentan `hall.e2e` y `visibility.e2e`.
 */

import { expect, test } from '@playwright/test'

import { uid } from '../helpers/e2e-api'
import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import {
  bar,
  clickCell,
  cleanupUploads,
  dialog,
  editShelf,
  enterRoom,
  live,
  onShelf,
  photo,
  publicCell,
  selectedShelf,
  upload,
  workByTitle,
} from '../helpers/flow'
import { login } from '../helpers/login'
import { cleanupTestUser, flowCreateUser, seedTestUser } from '../helpers/seedUser'

let room: EditRoom
let prefix: string
const roomPath = () => `/area/${room.slug}`

test.describe('flujos · crear obra (F-01)', () => {
  test.beforeAll(async () => {
    await seedTestUser(flowCreateUser)
  })

  test.beforeEach(async () => {
    prefix = `e2e-flow-crear-${uid()}`
    room = await seedEditRoom(prefix, 'E2E Sala crear', { status: 'active' })
  })

  test.afterEach(async () => {
    await cleanupEditRoom(room.slug)
    await cleanupUploads(prefix)
  })

  test.afterAll(async () => {
    await cleanupTestUser(flowCreateUser)
  })

  test('AC-flow-37 R-01 AC-flow-24: "+ acá" → Obra nueva with an uploaded photo → the shelf is where it was chosen, selected, Deshacer off; it survives a reload; the visitor sees it on the first visit and the work has its page', async ({
    page,
    browser,
  }) => {
    // un visitante ya vio la sala: la versión vieja queda en la caché pública
    const visitorContext = await browser.newContext()
    const visitor = await visitorContext.newPage()
    await visitor.goto(roomPath())
    await expect(publicCell(visitor, room.shelves.work)).toBeVisible()

    await login({ page, user: flowCreateUser })
    await enterRoom(page, room.slug)
    // una celda libre debajo de la serie (filas 8–11 + su cartela); el fantasma se centra en el
    // puntero: columna 1, fila 15
    await clickCell(page, 3, 16)
    const menu = dialog(page, 'add-menu')
    await expect(menu).toBeVisible()
    await menu.getByRole('button', { name: 'Obra nueva' }).click()

    const form = dialog(page, 'work-quick-form')
    await expect(form).toBeVisible()
    const create = form.getByRole('button', { name: 'Crear', exact: true })
    await expect(create).toBeDisabled()
    await expect(form.locator('[data-blockers]')).toContainText('Falta el título')
    const title = `${room.name} · nueva ${uid()}`
    await form.getByLabel('Título').fill(title)
    await upload(form, [photo(prefix)])
    await form.getByLabel('Técnica').fill('Acrílico')
    await expect(create).toBeEnabled()
    await create.click()

    await expect(form).toHaveCount(0)
    await expect(live(page)).toContainText(`Creaste «${title}»`)
    const shelf = selectedShelf(page)
    await expect(shelf).toHaveAttribute('aria-label', new RegExp(`«${title}», columna 1, fila 15,`))
    const shelfId = Number(await shelf.getAttribute('data-edit-shelf'))
    // decisión 13: no se deshace una creación (el historial arranca de nuevo)
    await expect(bar(page).getByRole('button', { name: 'Deshacer' })).toBeDisabled()
    await expect(bar(page).getByText('Cambios sin guardar')).toHaveCount(0)

    // está en la base: publicada, del área de la sala (R-03), con la foto
    const work = await workByTitle(title)
    expect(work).toMatchObject({ status: 'published', area: room.areaId, technique: 'Acrílico' })
    expect(work?.images).toHaveLength(1)

    // recargar: sigue ahí
    await page.reload()
    await expect(editShelf(page, shelfId)).toHaveAttribute('aria-label', /columna 1, fila 15,/)

    // A-15': el visitante la ve en la PRIMERA visita (`updateTag`) y la obra tiene su página
    await visitor.reload()
    await expect(publicCell(visitor, shelfId)).toBeVisible()
    const res = await visitor.goto(`/obra/${work!.slug}`)
    expect(res?.status()).toBe(200)
    await expect(visitor.getByRole('heading', { level: 1, name: title })).toBeVisible()

    // al salir del modo edición, la sala pública ya la tiene
    await bar(page).getByRole('button', { name: 'Salir' }).click()
    await expect(page).toHaveURL(new RegExp(`${roomPath()}$`))
    await expect(publicCell(page, shelfId)).toBeVisible()
    await visitorContext.close()
  })

  test('AC-flow-25 AC-flow-43: with unsaved changes, "Agregar…" asks "Guardar y seguir"; it saves and then F-01 is done with the keyboard', async ({
    page,
  }) => {
    await login({ page, user: flowCreateUser })
    await enterRoom(page, room.slug)
    await onShelf(page, room.shelves.work, 'ArrowDown', 'Escape')
    await expect(bar(page).getByText('Cambios sin guardar')).toBeVisible()

    // "Agregar…" con el teclado
    await bar(page).getByRole('button', { name: 'Agregar…' }).focus()
    await page.keyboard.press('Enter')
    const gate = dialog(page, 'dirty-gate')
    await expect(gate).toContainText('Tenés cambios sin guardar en la sala.')
    await expect(gate.getByRole('button', { name: 'Guardar y seguir' })).toBeFocused()
    await page.keyboard.press('Enter')

    // guardó y recién entonces abrió el menú (foco en "Obra nueva")
    const menu = dialog(page, 'add-menu')
    await expect(menu.getByRole('button', { name: 'Obra nueva' })).toBeFocused()
    await expect(bar(page).getByText('Cambios sin guardar')).toHaveCount(0)
    await expect(editShelf(page, room.shelves.work)).toHaveAttribute('aria-label', /fila 2,/)
    await page.keyboard.press('Enter')

    const form = dialog(page, 'work-quick-form')
    await expect(form.getByLabel('Título')).toBeFocused()
    const title = `${room.name} · teclado ${uid()}`
    await page.keyboard.type(title)
    // elegir el archivo abre el diálogo del sistema: acá se carga directo en el campo
    await upload(form, [photo(prefix)])
    await form.getByLabel('Título').focus()
    await page.keyboard.press('Enter') // envía el formulario
    await expect(live(page)).toContainText(`Creaste «${title}»`)
    await expect(selectedShelf(page)).toHaveAttribute('aria-label', new RegExp(`«${title}»`))
    // lo guardado antes sigue (la sala nueva es el punto de partida)
    await expect(editShelf(page, room.shelves.work)).toHaveAttribute('aria-label', /fila 2,/)
  })
})
