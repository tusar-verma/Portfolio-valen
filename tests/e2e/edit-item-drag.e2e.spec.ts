/**
 * Arrastre preciso de una obra dentro de su estante (spec `edit-mode.md`, "ItemAdjuster"; A-11,
 * D-18, AC-edit-39). La obra queda donde se suelta (±2 px), nunca sale del área de las obras
 * (`[data-placement-area]`: la caja del estante, de su borde de arriba a la línea de apoyo) y la
 * obra elegida se marca con borde punteado. Estante ancho (24 columnas) con una obra chica (escala
 * 0,4): con el límite viejo (±100 % de la propia obra) no se podía alejar del centro.
 * Soltar fuera de la caja, de la grilla o de la ventana deja la obra en el punto más cercano del área
 * (bug del dueño, 2026-12-09). Usuario y salas propios (`editDragUser`, `e2e-edicion-arrastre` y
 * `-angosto`). Solo escritorio (D-15).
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

  test('AC-edit-39 D-18: a work placed at a corner at 1280 px stays at that corner at 1024 and 1440 px', async ({
    page,
    context,
  }) => {
    const { handle, item } = await selectWide(page)
    await drag(page, handle, { x: 2000, y: -600 })
    await settled(item)
    const bounds = await area(page, room.shelves.work)
    const box = await rect(item)
    expect(Math.abs(box.right - bounds.right)).toBeLessThanOrEqual(1)
    expect(Math.abs(box.top - bounds.top)).toBeLessThanOrEqual(1)
    // el cambio queda en el borrador local (todavía no se guarda): otra pestaña lo recupera
    await expect
      .poll(() =>
        page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('edit:area:'))),
      )
      .toHaveLength(1)
    for (const width of [1024, 1440]) {
      const other = await context.newPage()
      await other.setViewportSize({ width, height: 900 })
      await other.goto(`/area/${SLUG}`)
      const offer = other.getByRole('group', { name: 'Borrador local' })
      await offer.getByRole('button', { name: 'Recuperar' }).click()
      const target = shelf(other, room.shelves.work)
      await target.click({ position: { x: 4, y: 4 } })
      const moved = target.locator('[data-shelf-item]')
      // D-18: el marco escala con la fila y va adentro de la caja → el % cae en el mismo lugar
      await expect
        .poll(
          async () => {
            const [b, a] = [await rect(moved), await area(other, room.shelves.work)]
            return Math.abs(b.right - a.right) <= 1 && Math.abs(b.top - a.top) <= 1
          },
          { message: `corner at ${width} px` },
        )
        .toBe(true)
      const b = await rect(moved)
      expectInside(b, await area(other, room.shelves.work))
      expectInside(await rect(moved.locator('img').first()), await area(other, room.shelves.work))
      await other.close()
    }
  })

  for (const release of [
    { name: 'outside the shelf box, in the grid (right and above)', at: 'grid' },
    { name: 'outside the grid (over the page top)', at: 'page' },
    { name: 'outside the window', at: 'window' },
  ] as const) {
    test(`AC-edit-39: released ${release.name}, the work ends at the nearest point inside the area`, async ({
      page,
    }) => {
      const { target, handle, item } = await selectWide(page)
      const shelfBox = await rect(target)
      const viewport = page.viewportSize()!
      const b = (await handle.boundingBox())!
      const from = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
      const to =
        release.at === 'grid'
          ? { x: shelfBox.right - 4, y: shelfBox.top - 80 }
          : release.at === 'page'
            ? { x: shelfBox.right - 4, y: 4 }
            : { x: viewport.width + 150, y: shelfBox.top - 40 }
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      // primero contra el borde derecho y arriba del área, después afuera de todo
      await page.mouse.move(shelfBox.right + 60, shelfBox.top - 20, { steps: 15 })
      await page.mouse.move(to.x, to.y, { steps: 10 })
      await page.mouse.up()
      // sin otra interacción: la obra queda adentro, pegada arriba a la derecha
      await expect
        .poll(
          async () => {
            const [box, bounds] = [await seen(item), await area(page, room.shelves.work)]
            return (
              Math.abs(box.right - bounds.right) <= 1 &&
              Math.abs(box.top - bounds.top) <= 1 &&
              box.left >= bounds.left - 1 &&
              box.bottom <= bounds.bottom + 1
            )
          },
          { timeout: 2000 },
        )
        .toBe(true)
      // sin translate de arrastre colgado, y el estante sigue elegido
      expect(await item.evaluate((el) => el.style.translate)).toBe('')
      await expect(target).toHaveAttribute('data-selected', '')
      // un solo paso de historial: deshacer la vuelve al centro
      await page.getByRole('button', { name: 'Deshacer' }).click()
      await expect(page.getByRole('button', { name: 'Deshacer' })).toBeDisabled()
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

/**
 * Estante angosto (6 columnas) en el medio de la grilla: al soltar a la derecha de la caja, el
 * puntero queda sobre celdas vacías de la grilla (caso del dueño, 2026-12-09).
 */
test.describe('edit mode · soltar afuera de un estante angosto', () => {
  const NARROW = 'e2e-edicion-arrastre-angosto'
  let narrow: EditRoom

  test.beforeAll(async () => {
    await seedTestUser(editDragUser)
    narrow = await seedEditRoom(NARROW, 'E2E Arrastre angosto', {
      workShelf: { grid: { x: 6, y: 16, w: 6, h: 4 }, scale: 0.4 },
    })
  })

  test.afterAll(async () => {
    await cleanupEditRoom(NARROW)
    await cleanupTestUser(editDragUser)
  })

  for (const release of [
    { name: 'on the empty grid to the right, at mid-height', dx: 150, dy: 0 },
    { name: 'on the empty grid to the right and above', dx: 200, dy: -120 },
    { name: 'outside the grid, below the room', dx: 150, dy: 400 },
  ] as const) {
    test(`AC-edit-39: released ${release.name}, the work ends inside the area`, async ({
      page,
    }) => {
      await login({ page, user: editDragUser })
      await page.goto(`/editar/entrar?a=${encodeURIComponent(`/area/${NARROW}`)}`)
      await expect(page.locator('[data-grid-editor]')).toBeVisible()
      const target = shelf(page, narrow.shelves.work)
      await target.click({ position: { x: 4, y: 4 } })
      const handle = target.locator('[data-adjust-work]')
      const item = target.locator('[data-shelf-item]')
      await expect(handle).toBeVisible()
      const shelfBox = await rect(target)
      const b = (await handle.boundingBox())!
      const from = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(shelfBox.right + release.dx, from.y + release.dy, { steps: 20 })
      await page.mouse.up()
      // sin otra interacción: queda contra el borde derecho del área, sin translate colgado
      await expect
        .poll(
          async () => {
            const [box, bounds] = [await seen(item), await area(page, narrow.shelves.work)]
            return (
              Math.abs(box.right - bounds.right) <= 1 &&
              box.left >= bounds.left - 1 &&
              box.top >= bounds.top - 1 &&
              box.bottom <= bounds.bottom + 1
            )
          },
          { timeout: 2000 },
        )
        .toBe(true)
      expect(await item.evaluate((el) => el.style.translate)).toBe('')
      // el clic con que termina el arrastre (sobre la grilla) no deselecciona el estante
      await expect(target).toHaveAttribute('data-selected', '')
      await expect(handle).toBeVisible()
      // un solo paso de historial
      await page.getByRole('button', { name: 'Deshacer' }).click()
      await expect(page.getByRole('button', { name: 'Deshacer' })).toBeDisabled()
    })
  }
})
