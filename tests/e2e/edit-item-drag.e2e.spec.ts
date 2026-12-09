/**
 * Arrastre preciso de una obra dentro de su estante (spec `edit-mode.md`, "ItemAdjuster"; A-11,
 * D-18, AC-edit-39). La obra queda donde se suelta (±2 px), nunca sale del área de las obras
 * (`[data-placement-area]`: la caja del estante, de su borde de arriba a la línea de apoyo) y la
 * obra elegida se marca con borde punteado. Estante ancho (24 columnas) con una obra chica (escala
 * 0,4): con el límite viejo (±100 % de la propia obra) no se podía alejar del centro.
 * Usuario y sala propios (`editDragUser`, `e2e-edicion-arrastre`). Solo escritorio (D-15).
 */

import { expect, test, type Locator, type Page } from '@playwright/test'

import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import { login } from '../helpers/login'
import { cleanupTestUser, editDragUser, seedTestUser } from '../helpers/seedUser'

const SLUG = 'e2e-edicion-arrastre'
let room: EditRoom

interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

const shelf = (page: Page, id: number) => page.locator(`[data-edit-shelf="${id}"]`)

async function rect(locator: Locator): Promise<Rect> {
  const b = (await locator.boundingBox())!
  return { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height }
}

/** Lo que se ve de una obra: su caja y su imagen (el marco por código sobresale por arriba). */
async function seen(item: Locator): Promise<Rect> {
  const [a, b] = [await rect(item), await rect(item.locator('img').first())]
  return {
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right),
    bottom: Math.max(a.bottom, b.bottom),
  }
}

/** El área de las obras dibujada por el editor (AC-edit-39). */
const area = (page: Page, id: number) => rect(shelf(page, id).locator('[data-placement-area]'))

/** Elige el estante y espera a que la manija cubra la obra (la imagen cargada). */
async function selectWide(page: Page) {
  const target = shelf(page, room.shelves.work)
  await target.click({ position: { x: 4, y: 4 } })
  const handle = page.locator(`[data-adjust-work]`).first()
  const item = target.locator('[data-shelf-item]')
  await expect
    .poll(async () => {
      const [h, w] = [await handle.boundingBox(), await item.boundingBox()]
      if (!h || !w || w.width < 10) return false
      // la manija cubre lo que se ve de la obra: su caja y el marco que sobresale por arriba
      return (
        Math.abs(h.x - w.x) < 2 &&
        Math.abs(h.y + h.height - (w.y + w.height)) < 2 &&
        Math.abs(h.width - w.width) < 3 &&
        h.y <= w.y + 1
      )
    })
    .toBe(true)
  return { target, handle, item }
}

/** Arrastra la manija `by` px (con pasos, como una mano) y suelta. */
async function drag(page: Page, handle: Locator, by: { x: number; y: number }) {
  const b = (await handle.boundingBox())!
  const from = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 20 })
  await page.mouse.up()
}

/** Espera a que la caja de la obra quede quieta (el historial ya la guardó). */
async function settled(item: Locator): Promise<Rect> {
  let last = ''
  await expect
    .poll(async () => {
      const now = JSON.stringify(await rect(item))
      const same = now === last
      last = now
      return same
    })
    .toBe(true)
  return rect(item)
}

function expectInside(box: Rect, bounds: Rect) {
  expect(box.left).toBeGreaterThanOrEqual(bounds.left - 1)
  expect(box.top).toBeGreaterThanOrEqual(bounds.top - 1)
  expect(box.right).toBeLessThanOrEqual(bounds.right + 1)
  expect(box.bottom).toBeLessThanOrEqual(bounds.bottom + 1)
}

test.describe('edit mode · arrastre preciso de obras', () => {
  test.beforeAll(async () => {
    await seedTestUser(editDragUser)
    room = await seedEditRoom(SLUG, 'E2E Arrastre de obras', {
      workShelf: { grid: { x: 0, y: 16, w: 24, h: 4 }, scale: 0.4 },
    })
  })

  test.afterAll(async () => {
    await cleanupEditRoom(SLUG)
    await cleanupTestUser(editDragUser)
  })

  test.beforeEach(async ({ page }) => {
    await login({ page, user: editDragUser })
    await page.goto(`/editar/entrar?a=${encodeURIComponent(`/area/${SLUG}`)}`)
    await expect(page).toHaveURL(new RegExp(`/area/${SLUG}$`))
    await expect(page.locator('[data-grid-editor]')).toBeVisible()
  })

  test('AC-edit-39 A-11: a small work stays exactly where it is dropped, far from the center', async ({
    page,
  }) => {
    const { handle, item } = await selectWide(page)
    const before = await rect(item)
    await drag(page, handle, { x: -400, y: -30 })
    const after = await settled(item)
    expect(Math.abs(after.left - (before.left - 400))).toBeLessThanOrEqual(2)
    expect(Math.abs(after.top - (before.top - 30))).toBeLessThanOrEqual(2)
    // otra vez, hacia el otro lado: no vuelve a donde estaba
    await drag(page, handle, { x: 650, y: 10 })
    const again = await settled(item)
    expect(Math.abs(again.left - (after.left + 650))).toBeLessThanOrEqual(2)
    expect(Math.abs(again.top - (after.top + 10))).toBeLessThanOrEqual(2)
    await expect(page.getByRole('button', { name: 'Deshacer' })).toBeEnabled()
  })

  for (const corner of [
    { name: 'top-left', x: -1, y: -1 },
    { name: 'top-right', x: 1, y: -1 },
    { name: 'bottom-left', x: -1, y: 1 },
    { name: 'bottom-right', x: 1, y: 1 },
  ]) {
    test(`AC-edit-39 D-18: dragged past the ${corner.name} corner, the work stops on the edge of the placement area`, async ({
      page,
    }) => {
      const { target, handle, item } = await selectWide(page)
      const bounds = await area(page, room.shelves.work)
      const shelfBox = await rect(target)
      // el área: la caja del estante a lo ancho, de su borde de arriba a la línea de apoyo
      expect(Math.abs(bounds.left - shelfBox.left)).toBeLessThanOrEqual(1)
      expect(Math.abs(bounds.right - shelfBox.right)).toBeLessThanOrEqual(1)
      expect(Math.abs(bounds.top - shelfBox.top)).toBeLessThanOrEqual(1)
      expect(bounds.bottom).toBeLessThan(shelfBox.bottom)
      await drag(page, handle, { x: corner.x * 2000, y: corner.y * 600 })
      await settled(item)
      // se vuelve a medir: arrastrar hacia afuera de la ventana puede desplazar la página
      const after = await area(page, room.shelves.work)
      expect(after.bottom - after.top).toBeCloseTo(bounds.bottom - bounds.top, 0)
      // cada píxel de la obra: su caja y la imagen con el marco que sobresale por arriba
      const box = await seen(item)
      expectInside(box, after)
      if (corner.x < 0) expect(Math.abs(box.left - after.left)).toBeLessThanOrEqual(2)
      else expect(Math.abs(box.right - after.right)).toBeLessThanOrEqual(2)
      if (corner.y < 0) expect(Math.abs(box.top - after.top)).toBeLessThanOrEqual(2)
      else expect(Math.abs(box.bottom - after.bottom)).toBeLessThanOrEqual(2)
      // las flechas tampoco la sacan (la manija sigue enfocada después de soltar)
      await expect(handle).toBeFocused()
      await page.keyboard.press(corner.x < 0 ? 'Shift+ArrowLeft' : 'Shift+ArrowRight')
      await page.keyboard.press(corner.y < 0 ? 'Shift+ArrowUp' : 'Shift+ArrowDown')
      await settled(item)
      expectInside(await seen(item), await area(page, room.shelves.work))
      // y el estante no se movió
      await expect(target).toHaveAttribute('aria-label', /columna 1, fila 17, 24 × 4/)
    })
  }

  test('AC-edit-39: the work being moved shows a dashed border; the shelf keeps its own box', async ({
    page,
  }) => {
    const series = shelf(page, room.shelves.series)
    await series.click({ position: { x: 4, y: 4 } })
    const handles = series.locator('[data-adjust-work]')
    await expect(handles).toHaveCount(2)
    await expect(series.locator('[data-placement-area]')).toBeVisible()
    // nada elegido todavía: ninguna obra punteada
    await expect(handles.nth(0)).not.toHaveCSS('border-top-style', 'dashed')
    await handles.nth(0).click()
    await expect(handles.nth(0)).toBeFocused()
    await expect(handles.nth(0)).toHaveCSS('border-top-style', 'dashed')
    await expect(handles.nth(1)).not.toHaveCSS('border-top-style', 'dashed')
    // con el teclado: Tab pasa a la otra obra y la marca a ella
    await page.keyboard.press('Tab')
    await expect(handles.nth(1)).toBeFocused()
    await expect(handles.nth(1)).toHaveCSS('border-top-style', 'dashed')
    await expect(handles.nth(0)).not.toHaveCSS('border-top-style', 'dashed')
    // el estante sigue elegido (su caja, aparte del área de las obras)
    await expect(series).toHaveAttribute('data-selected', '')
  })
})
