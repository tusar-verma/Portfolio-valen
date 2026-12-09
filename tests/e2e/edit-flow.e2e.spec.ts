/**
 * Guardar el layout de una sala (P3.T5; spec `edit-mode.md` "Al guardar", `layout-save.md`).
 * AC-edit-40 (la sala pública cambia en la PRIMERA visita, `updateTag`), AC-edit-33 (F-06 / R-11) y
 * que lo guardado sobrevive a recargar. Solo escritorio (D-15); usuario propio (`editFlowUser`) y una
 * sala ACTIVA por test (slug único: la caché pública de un test no se cruza con la del otro).
 */

import { devices, expect, test, type Page } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { findUnplacedWorks } from '../../src/server/queries/unplaced'
import { uid } from '../helpers/e2e-api'
import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import { login } from '../helpers/login'
import { cleanupTestUser, editFlowUser, seedTestUser } from '../helpers/seedUser'

let room: EditRoom
const roomPath = () => `/area/${room.slug}`

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Modo edición' })
const live = (page: Page) => page.locator('[data-edit-bar] [aria-live="polite"]')
const editShelf = (page: Page, id: number) => page.locator(`[data-edit-shelf="${id}"]`)
/** La celda pública de un estante (su `--grid-row` dice la fila, D-16). */
const publicCell = (page: Page, id: number) => page.locator(`[data-shelf-id="${id}"] [data-kind]`)

async function enter(page: Page) {
  await page.goto(`/editar/entrar?a=${encodeURIComponent(roomPath())}`)
  await expect(page).toHaveURL(new RegExp(`${roomPath()}$`))
  // el estante de la serie no se quita en ningún test
  await expect(editShelf(page, room.shelves.series)).toBeVisible()
}

/** Selecciona un estante con el teclado y aprieta `keys`. */
async function onShelf(page: Page, id: number, ...keys: string[]) {
  await editShelf(page, id).focus()
  await page.keyboard.press('Enter')
  for (const key of keys) await page.keyboard.press(key)
}

test.describe('edit mode · guardar (P3.T5)', () => {
  test.beforeAll(async () => {
    await seedTestUser(editFlowUser)
  })

  test.beforeEach(async () => {
    room = await seedEditRoom(`e2e-edicion-guardado-${uid()}`, 'E2E Sala guardado', {
      status: 'active',
    })
  })

  test.afterEach(async () => {
    await cleanupEditRoom(room.slug)
  })

  test.afterAll(async () => {
    await cleanupTestUser(editFlowUser)
  })

  test('AC-edit-40: edit → Guardar → the public room shows the change on the first visit; it survives a reload and Salir', async ({
    page,
    browser,
  }) => {
    // un visitante ya vio la sala: la versión vieja está en la caché pública
    const visitorContext = await browser.newContext()
    const visitor = await visitorContext.newPage()
    await visitor.goto(roomPath())
    await expect(publicCell(visitor, room.shelves.work)).toHaveAttribute(
      'style',
      /--grid-row:\s*1 \/ span 4/,
    )

    await login({ page, user: editFlowUser })
    await enter(page)
    await onShelf(page, room.shelves.work, 'ArrowDown')
    await expect(bar(page).getByText('Cambios sin guardar')).toBeVisible()
    const save = bar(page).getByRole('button', { name: 'Guardar' })
    await expect(save).toBeEnabled()
    await save.click()
    await expect(live(page)).toContainText('Guardado.')
    await expect(bar(page).getByText('Cambios sin guardar')).toHaveCount(0)
    await expect(bar(page).getByRole('button', { name: 'Guardar' })).toBeDisabled()

    // A-15' / AC-edit-40: el visitante ve la sala nueva en la primera visita (`updateTag`)
    await visitor.reload()
    await expect(publicCell(visitor, room.shelves.work)).toHaveAttribute(
      'style',
      /--grid-row:\s*2 \/ span 4/,
    )

    // lo guardado sobrevive a recargar (sin preguntar: ya no hay cambios) y no deja borrador
    await page.reload()
    await expect(editShelf(page, room.shelves.work)).toHaveAttribute('aria-label', /fila 2,/)
    await expect(bar(page).getByText('Cambios sin guardar')).toHaveCount(0)
    expect(
      await page.evaluate(
        (prefix) => Object.keys(localStorage).filter((k) => k.startsWith(prefix)),
        `edit:area:${room.areaId}:`,
      ),
    ).toEqual([])

    // "Salir" vuelve a la sala pública, ya con el cambio
    await bar(page).getByRole('button', { name: 'Salir' }).click()
    await expect(page).toHaveURL(new RegExp(`${roomPath()}$`))
    await expect(page.getByRole('toolbar', { name: 'Modo edición' })).toHaveCount(0)
    await expect(publicCell(page, room.shelves.work)).toHaveAttribute(
      'style',
      /--grid-row:\s*2 \/ span 4/,
    )

    // D-15: el celular dibuja la sala guardada (columna de estantes)
    const phone = await browser.newContext({ ...devices['Pixel 7'] })
    const mobile = await phone.newPage()
    await mobile.goto(roomPath())
    await expect(publicCell(mobile, room.shelves.work)).toBeVisible()
    await expect(publicCell(mobile, room.shelves.series)).toBeVisible()
    await phone.close()
    await visitorContext.close()
  })

  test('AC-edit-33: F-06 R-11 removing a shelf and saving leaves the work published and unplaced', async ({
    page,
    browser,
  }) => {
    await login({ page, user: editFlowUser })
    await enter(page)
    await onShelf(page, room.shelves.work, 'Delete')
    await expect(live(page)).toContainText(
      `Al guardar, «${room.titles.work}» queda sin ubicar (sigue publicada).`,
    )
    await expect(editShelf(page, room.shelves.work)).toHaveCount(0)
    await page.keyboard.press('Control+s')
    await expect(live(page)).toContainText(`Guardado. «${room.titles.work}» quedó sin ubicar.`)
    const adminLink = live(page).getByRole('link', {
      name: `Abrir «${room.titles.work}» en el admin`,
    })
    await expect(adminLink).toHaveAttribute('href', /^\/admin\/collections\/works\/\d+$/)
    await expect(adminLink).toHaveAttribute('target', '_blank')

    // la obra sigue publicada, sin estante: "sin ubicar" (lo que ve el admin y P4 ofrece ubicar)
    const payload = await getPayload({ config })
    const works = await payload.find({
      collection: 'works',
      where: { title: { equals: room.titles.work } },
      depth: 0,
      limit: 1,
    })
    const work = works.docs[0]!
    expect(work.status).toBe('published')
    expect(await findUnplacedWorks(payload)).toContain(work.id)

    // el admin abre su ficha (sigue ahí, publicada)
    await page.goto(`/admin/collections/works/${work.id}`)
    await expect(page.locator('#field-title')).toHaveValue(room.titles.work)

    // al recargar el editor, el estante ya no está; el visitante tampoco lo ve
    await enter(page)
    await expect(editShelf(page, room.shelves.work)).toHaveCount(0)
    const visitorContext = await browser.newContext()
    const visitor = await visitorContext.newPage()
    await visitor.goto(roomPath())
    await expect(publicCell(visitor, room.shelves.series)).toBeVisible()
    await expect(publicCell(visitor, room.shelves.work)).toHaveCount(0)
    await visitorContext.close()
  })
})
