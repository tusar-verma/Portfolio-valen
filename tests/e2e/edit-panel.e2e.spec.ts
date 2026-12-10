/**
 * El panel del estante (spec `edit-mode.md`, "ShelfPanel"; P3.T4): tipo de estante (AC-edit-31),
 * cartela, obras visibles y orden de una serie (AC-edit-32, D-14), quitar estante (F-06) y los
 * links al admin en pestaña nueva. Solo escritorio (D-15). Usuario y sala propios
 * (`editPanelUser`, `e2e-edicion-panel`).
 */

import { expect, test, type Page } from '@playwright/test'

import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import { login } from '../helpers/login'
import { cleanupTestUser, editPanelUser, seedTestUser } from '../helpers/seedUser'

const SLUG = 'e2e-edicion-panel'
let room: EditRoom

const shelf = (page: Page, id: number) => page.locator(`[data-edit-shelf="${id}"]`)
const panel = (page: Page) => page.locator('[data-shelf-panel]')

test.describe('edit mode · panel del estante', () => {
  test.beforeAll(async () => {
    await seedTestUser(editPanelUser)
    room = await seedEditRoom(SLUG, 'E2E Panel en edición', { textRight: 3 })
  })

  test.afterAll(async () => {
    await cleanupEditRoom(SLUG)
    await cleanupTestUser(editPanelUser)
  })

  test.beforeEach(async ({ page }) => {
    await login({ page, user: editPanelUser })
    await page.goto(`/editar/entrar?a=${encodeURIComponent(`/area/${SLUG}`)}`)
    await expect(page).toHaveURL(new RegExp(`/area/${SLUG}$`))
    await expect(page.locator('[data-grid-editor]')).toBeVisible()
  })

  test('AC-edit-31: choosing a shelf type redraws the shelf live; admin links open a new tab', async ({
    page,
  }) => {
    await shelf(page, room.shelves.work).click()
    await expect(panel(page)).toHaveAttribute('aria-label', `Estante «${room.titles.work}»`)
    const source = shelf(page, room.shelves.work).locator('[data-shelf-source]')
    await expect(source).toHaveAttribute('data-shelf-source', 'code')
    // el primero de los objetos `shelf` del mundo de prueba (después de "Por defecto del área")
    const type = panel(page).getByRole('combobox', { name: 'Tipo de estante' })
    await expect(type.locator('option')).not.toHaveCount(1)
    await type.selectOption({ index: 1 })
    await expect(source).toHaveAttribute('data-shelf-source', 'drawn')
    for (const name of ['Editar ficha completa', 'Editar el texto en el admin']) {
      await expect(panel(page).getByRole('link', { name })).toHaveAttribute('target', '_blank')
    }
  })

  test('label placement: from the right to below the shelf', async ({ page }) => {
    const target = shelf(page, room.shelves.draftWork)
    await target.click()
    const text = page.locator(`[data-text-for="${room.shelves.draftWork}"]`)
    const shelfBox = (await target.boundingBox())!
    expect((await text.boundingBox())!.x).toBeGreaterThanOrEqual(shelfBox.x + shelfBox.width - 2)
    await panel(page).getByLabel('Ubicación').selectOption('below')
    await expect
      .poll(async () => (await text.boundingBox())!.y)
      .toBeGreaterThanOrEqual(shelfBox.y + shelfBox.height - 2)
  })

  test('AC-edit-32 D-14: visible works and their order change the series preview', async ({
    page,
  }) => {
    const series = shelf(page, room.shelves.series)
    await series.click()
    const items = series.locator('[data-shelf-item]')
    await expect(items).toHaveCount(2)
    const first = await items.first().getAttribute('data-shelf-item')
    const visible = panel(page).getByLabel('Obras visibles')
    await visible.fill('1')
    await visible.press('Enter')
    await expect(items).toHaveCount(1)
    await expect(series).toContainText('ver toda la serie (2)')
    await panel(page)
      .getByRole('button', { name: /^Bajar «/ })
      .first()
      .click()
    await expect(items.first()).not.toHaveAttribute('data-shelf-item', first!)
  })

  test('F-06: "Quitar estante" takes it out of the room and can be undone', async ({ page }) => {
    await shelf(page, room.shelves.work).click()
    await panel(page).getByRole('button', { name: 'Quitar estante' }).click()
    await expect(shelf(page, room.shelves.work)).toHaveCount(0)
    await expect(panel(page)).toHaveCount(0)
    await page.getByRole('button', { name: 'Deshacer' }).click()
    await expect(shelf(page, room.shelves.work)).toBeVisible()
  })

  test('AC-edit-34 D-16: a narrow shelf with its text below: the text ends in "…" on whole lines, padding intact', async ({
    page,
  }) => {
    const target = shelf(page, room.shelves.draftWork)
    await target.click()
    await panel(page).getByLabel('Ubicación').selectOption('below')
    const cell = page.locator(`[data-text-for="${room.shelves.draftWork}"]`)
    // 2 filas debajo del estante → 3 renglones
    await expect(cell).toHaveCSS('--text-lines', '3')

    const check = async (box: ReturnType<Page['locator']>) => {
      const aside = box.locator('aside')
      await expect(aside).toHaveCSS('-webkit-line-clamp', '3')
      const [c, a] = [(await box.boundingBox())!, (await aside.boundingBox())!]
      const pad = await box.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom))
      // la cartela (con su relleno de abajo) entra entera en la caja
      expect(a.y + a.height).toBeLessThanOrEqual(c.y + c.height - pad + 1)
      // y lo cortado es un renglón entero: alto = relleno + 3 renglones
      const metrics = await aside.evaluate((el) => {
        const cs = getComputedStyle(el)
        return {
          line: parseFloat(cs.lineHeight),
          pad: parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom),
        }
      })
      expect(Math.abs(a.height - (metrics.pad + 3 * metrics.line))).toBeLessThan(1.5)
    }
    await check(cell)
    // no entra: el estante lo avisa
    await expect(target.getByText('Texto recortado')).toBeVisible()

    // más angosto: la caja NO crece (sigue en 2 filas, 3 renglones)
    const height = (await cell.boundingBox())!.height
    const min = Number(
      /(\d+) columnas/.exec((await panel(page).locator('[data-min-width]').textContent())!)![1],
    )
    await target.focus()
    for (let w = 6; w > min; w--) await page.keyboard.press('Shift+ArrowLeft')
    await expect(target).toHaveAttribute('aria-label', new RegExp(`${min} × 4`))
    expect(Math.abs((await cell.boundingBox())!.height - height)).toBeLessThan(1)
    await check(cell)
    // (la obra está en borrador: el visitante no la ve; la paridad pública la cubre ShelfGrid.test)
  })
})
