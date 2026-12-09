/**
 * Ajuste de cada obra (spec `edit-mode.md`, "ItemAdjuster"; A-11, D-18; P3.T4): arrastrarla con el
 * mouse y con las flechas (AC-edit-30; el arrastre preciso y el área de las obras en
 * `edit-item-drag.e2e`, AC-edit-39), su tamaño propio desde el panel y el aviso de obra que pisa
 * otro estante (AC-edit-36), que no bloquea. Solo escritorio (D-15). Usuario y sala propios
 * (`editItemUser`, `e2e-edicion-obra`).
 */

import { expect, test, type Page } from '@playwright/test'

import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import { login } from '../helpers/login'
import { cleanupTestUser, editItemUser, seedTestUser } from '../helpers/seedUser'

const SLUG = 'e2e-edicion-obra'
let room: EditRoom

const shelf = (page: Page, id: number) => page.locator(`[data-edit-shelf="${id}"]`)
const panel = (page: Page) => page.locator('[data-shelf-panel]')

test.describe('edit mode · ajuste de obras', () => {
  test.beforeAll(async () => {
    await seedTestUser(editItemUser)
    room = await seedEditRoom(SLUG, 'E2E Obras en edición')
  })

  test.afterAll(async () => {
    await cleanupEditRoom(SLUG)
    await cleanupTestUser(editItemUser)
  })

  test.beforeEach(async ({ page }) => {
    await login({ page, user: editItemUser })
    await page.goto(`/editar/entrar?a=${encodeURIComponent(`/area/${SLUG}`)}`)
    await expect(page).toHaveURL(new RegExp(`/area/${SLUG}$`))
    await expect(page.locator('[data-grid-editor]')).toBeVisible()
  })

  test('AC-edit-30: dragging the work handle offsets the work (not the shelf); arrows too', async ({
    page,
  }) => {
    const target = shelf(page, room.shelves.work)
    await target.click()
    const handle = page.locator('[data-adjust-work]').first()
    const item = target.locator('[data-shelf-item]')
    // la manija se mide sobre la obra: esperar a que cargue la imagen y la manija la cubra
    await expect
      .poll(async () => {
        const [h, w] = [await handle.boundingBox(), await item.boundingBox()]
        if (!h || !w || w.width < 40) return false
        // la manija cubre lo que se ve de la obra: su caja y el marco que sobresale por arriba
        return (
          Math.abs(h.x - w.x) < 2 &&
          Math.abs(h.y + h.height - (w.y + w.height)) < 2 &&
          Math.abs(h.width - w.width) < 3 &&
          h.y <= w.y + 1
        )
      })
      .toBe(true)
    const box = (await handle.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2, { steps: 10 })
    await page.mouse.up()
    await expect(item).toHaveCSS('transform', /matrix\(1, 0, 0, 1, [1-9]/)
    await expect(target).toHaveAttribute('aria-label', /columna 13, fila 1, 6 × 4/)
    // con el teclado: la manija enfocada, flecha = ¼ de fila (AC-edit-39)
    await handle.focus()
    const dragged = await item.evaluate((el) => el.style.transform)
    await page.keyboard.press('ArrowLeft')
    await expect.poll(() => item.evaluate((el) => el.style.transform)).not.toBe(dragged)
    const moved = await item.evaluate((el) => el.style.transform)
    expect(moved).toMatch(/^translate\(\d+(\.\d+)?%, 0%\)$/)
    // D-18 (2026-12-09): a escala 1 la obra (2,8 filas con marco) mide justo el área de un estante de
    // 4 filas con tabla por código: apoyada, la flecha arriba no tiene lugar (a lo sumo redondeo)
    const before = (await item.boundingBox())!
    await page.keyboard.press('ArrowUp')
    await expect(handle).toBeFocused()
    expect(Math.abs((await item.boundingBox())!.y - before.y)).toBeLessThanOrEqual(1)
    const areaBox = (await target.locator('[data-placement-area]').boundingBox())!
    expect(Math.abs(before.height - areaBox.height)).toBeLessThanOrEqual(1)
    await expect(target).toHaveAttribute('aria-label', /columna 13, fila 1, 6 × 4/)
  })

  test('AC-edit-30 AC-edit-36 D-18: a bigger work sticks out over another shelf: warned, not blocked', async ({
    page,
  }) => {
    const series = shelf(page, room.shelves.series)
    await series.click()
    const first = series.locator('[data-shelf-item]').first()
    await expect.poll(async () => (await first.boundingBox())?.height ?? 0).toBeGreaterThan(40)
    const height = (await first.boundingBox())!.height
    const slider = panel(page).locator('input[type="range"]').first()
    await slider.focus()
    await page.keyboard.press('End')
    await expect(slider).toHaveValue('3')
    // 3 × 2,8 = 8,4 filas: sale por arriba y pisa el estante de la fila 1
    const bigger = (await first.boundingBox())!.height
    expect(bigger / height).toBeGreaterThan(2.9)
    await expect(panel(page).locator('[data-overlap-warning]').first()).toContainText('pisa')
    await expect(series).toHaveAttribute('data-overhang', '')
    await expect(page.getByRole('button', { name: 'Deshacer' })).toBeEnabled()
    await panel(page).getByRole('button', { name: 'Restablecer' }).first().click()
    await expect(panel(page).locator('[data-overlap-warning]')).toHaveCount(0)
  })
})
