/**
 * La grilla editable con el mouse (spec `edit-mode.md`, "GridEditor"; P3.T4): arrastrar y
 * redimensionar estantes (AC-edit-20/21), la cartela anclada acompaña (AC-edit-22), un suelto
 * inválido vuelve atrás con el motivo (AC-dom-09) y redimensionar no cambia las obras (AC-edit-35,
 * D-18). Solo escritorio (D-15). Usuario y sala propios (`editGridUser`, `e2e-edicion-grilla`).
 */

import { expect, test, type Locator, type Page } from '@playwright/test'

import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import { login } from '../helpers/login'
import { cleanupTestUser, editGridUser, seedTestUser } from '../helpers/seedUser'

const SLUG = 'e2e-edicion-grilla'
let room: EditRoom

const shelf = (page: Page, id: number) => page.locator(`[data-edit-shelf="${id}"]`)
const gridItem = (page: Page, id: number) =>
  page.locator(`[data-grid-editor] [data-shelf-id="${id}"]`)

/** Ancho de columna y alto de fila de la grilla dibujada (24 columnas; fila = ancho/32). */
async function cell(page: Page) {
  const box = (await page.locator('[data-grid-editor]').boundingBox())!
  return { col: box.width / 24, row: box.width / 32 }
}

/** Arrastre con el mouse en pasos (react-grid-layout necesita varios `mousemove`). */
async function drag(page: Page, from: Locator, dx: number, dy: number) {
  const box = (await from.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 8 })
  await page.mouse.move(x + dx, y + dy, { steps: 8 })
  await page.mouse.up()
}

test.describe('edit mode · grilla con el mouse', () => {
  test.beforeAll(async () => {
    await seedTestUser(editGridUser)
    // la obra en borrador tiene cartela a la derecha (6..12) para probar choques
    room = await seedEditRoom(SLUG, 'E2E Grilla en edición', { textRight: 6 })
  })

  test.afterAll(async () => {
    await cleanupEditRoom(SLUG)
    await cleanupTestUser(editGridUser)
  })

  test.beforeEach(async ({ page }) => {
    await login({ page, user: editGridUser })
    await page.goto(`/editar/entrar?a=${encodeURIComponent(`/area/${SLUG}`)}`)
    await expect(page).toHaveURL(new RegExp(`/area/${SLUG}$`))
    await expect(page.locator('[data-grid-editor]')).toBeVisible()
  })

  test('AC-edit-20 AC-edit-21: dragging a shelf with the mouse moves it (one undo step)', async ({
    page,
  }) => {
    const { row } = await cell(page)
    await drag(page, shelf(page, room.shelves.work), 0, row * 12)
    await expect(shelf(page, room.shelves.work)).toHaveAttribute(
      'aria-label',
      /columna 13, fila 13, 6 × 4/,
    )
    await page.getByRole('button', { name: 'Deshacer' }).click()
    await expect(shelf(page, room.shelves.work)).toHaveAttribute(
      'aria-label',
      /columna 13, fila 1, 6 × 4/,
    )
  })

  test('AC-edit-22: the anchored text moves with its shelf', async ({ page }) => {
    const { row } = await cell(page)
    const text = page.locator(`[data-text-for="${room.shelves.draftWork}"]`)
    const before = (await text.boundingBox())!
    await drag(page, shelf(page, room.shelves.draftWork), 0, row * 12)
    await expect(shelf(page, room.shelves.draftWork)).toHaveAttribute(
      'aria-label',
      /columna 1, fila 13, 6 × 4/,
    )
    const after = (await text.boundingBox())!
    expect(Math.round((after.y - before.y) / row)).toBe(12)
    expect(Math.round(after.x - before.x)).toBe(0)
  })

  test('AC-edit-21 AC-dom-09: a drop where it steps on a text goes back and says why', async ({
    page,
  }) => {
    const { col } = await cell(page)
    // el estante de la obra publicada (x = 12) sobre la cartela del borrador (6..12)
    await drag(page, shelf(page, room.shelves.work), -col * 3, 0)
    await expect(page.getByRole('alert').filter({ hasText: 'pisa' })).toBeVisible()
    await expect(shelf(page, room.shelves.work)).toHaveAttribute(
      'aria-label',
      /columna 13, fila 1, 6 × 4/,
    )
    // react-grid-layout volvió a dibujarlo en su lugar
    const x = (await gridItem(page, room.shelves.work).boundingBox())!.x
    const origin = (await page.locator('[data-grid-editor]').boundingBox())!.x
    expect(Math.round((x - origin) / col)).toBe(12)
  })

  test('AC-edit-20 AC-edit-35 D-18: resizing with the handle changes the shelf, not its work', async ({
    page,
  }) => {
    const { col, row } = await cell(page)
    const target = shelf(page, room.shelves.work)
    await target.click()
    const work = target.locator('[data-shelf-item]')
    await expect.poll(async () => (await work.boundingBox())?.height ?? 0).toBeGreaterThan(40)
    const height = (await work.boundingBox())!.height
    const handle = gridItem(page, room.shelves.work).locator('.react-resizable-handle-se')
    await expect(handle).toBeVisible()
    await drag(page, handle, col * 3, row * 2)
    await expect(target).toHaveAttribute('aria-label', /columna 13, fila 1, 9 × 6/)
    const after = (await work.boundingBox())!.height
    expect(Math.abs(after - height)).toBeLessThan(1)
  })

  test('AC-edit-37 AC-edit-38 D-18: a work shelf cannot shrink below its work; the drawn shelf stays in its cell', async ({
    page,
  }) => {
    const { col } = await cell(page)
    const target = shelf(page, room.shelves.work)
    await target.click()
    const panel = page.locator('[data-shelf-panel]')
    // estante dibujado (puntas de imagen): el que se salía de la caja
    await panel.getByRole('combobox', { name: 'Tipo de estante' }).selectOption({ index: 1 })
    await expect(target.locator('[data-shelf-source]')).toHaveAttribute(
      'data-shelf-source',
      'drawn',
    )
    const min = Number(
      /(\d+) columnas/.exec((await panel.locator('[data-min-width]').textContent())!)![1],
    )
    expect(min).toBeGreaterThan(1)
    expect(min).toBeLessThan(6)
    // achicar desde el borde derecho todo lo posible: se frena en el mínimo
    const handle = gridItem(page, room.shelves.work).locator('.react-resizable-handle-e')
    await drag(page, handle, -col * 5.5, 0)
    await expect(target).toHaveAttribute('aria-label', new RegExp(`fila 1, ${min} × 4`))
    // con el teclado tampoco: Shift+← avisa y no cambia
    await target.focus()
    await page.keyboard.press('Shift+ArrowLeft')
    await expect(page.getByRole('alert').filter({ hasText: 'necesita al menos' })).toBeVisible()
    await expect(target).toHaveAttribute('aria-label', new RegExp(`fila 1, ${min} × 4`))

    // la caja contiene lo que dibuja: la pista del estante mide la celda y la obra no se sale
    const inside = async (scope: ReturnType<Page['locator']>) => {
      const box = (await scope.boundingBox())!
      await expect
        .poll(async () => (await scope.locator('[data-shelf-item] img').boundingBox())?.width ?? 0)
        .toBeGreaterThan(20)
      const track = (await scope.locator('[data-part="track"]').boundingBox())!
      const work = (await scope.locator('[data-shelf-item]').boundingBox())!
      expect(Math.abs(track.width - box.width)).toBeLessThan(1.5)
      expect(Math.abs(track.x - box.x)).toBeLessThan(1.5)
      expect(work.x).toBeGreaterThanOrEqual(box.x - 1)
      expect(work.x + work.width).toBeLessThanOrEqual(box.x + box.width + 1)
    }
    // (es el mismo `ShelfFrame` que la sala pública; la sala de prueba está deshabilitada, así que
    // "Ver como visitante" no dibuja estantes: el CSS público lo cubre `ShelfFrame.test`)
    await inside(target.locator('[data-shelf-source]'))
  })
})
