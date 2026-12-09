/**
 * Obras de un estante de serie en carrusel, en el modo edición (spec `shelf-carousel.md`,
 * "Largo automático", AC-car-10…13; D-17/D-18 precisadas el 2026-12-09).
 *
 * Bug del dueño (2026-12-09, sala `pruebas`): mover UNA obra de un carrusel traía TODAS las obras
 * de la serie a la página visible. El área de las obras era la caja visible del estante, así que
 * las obras desplazadas fuera de la vista "estaban afuera" y el reacomodo (`FIT_ITEMS`) las corría.
 * Ahora el área a lo ancho es la **pista** del carrusel: lo que miden las obras una al lado de la
 * otra, más lo que se haya corrido alguna más allá del final.
 *
 * Sala propia y publicada (`active`), con una serie de 10 obras en un estante de 12 columnas y un
 * estante de obra pegado a su derecha (para ver que las obras fuera de la vista no "pisan" nada).
 * Usuario propio (`editCarouselUser`). Solo escritorio (D-15).
 */

import { expect, test, type Locator, type Page } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { writeOpts } from '../../scripts/seed/seed-lib'

import { uid } from '../helpers/e2e-api'
import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import { login } from '../helpers/login'
import { cleanupTestUser, editCarouselUser, seedTestUser } from '../helpers/seedUser'

let room: EditRoom

interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

const editShelf = (page: Page) => page.locator(`[data-edit-shelf="${room.shelves.series}"]`)
const rowOf = (scope: Locator) => scope.locator('[data-shelf-source] > ul')
const next = (page: Page) => page.getByRole('button', { name: 'Obras siguientes' })
const prev = (page: Page) => page.getByRole('button', { name: 'Obras anteriores' })

async function rect(locator: Locator): Promise<Rect> {
  const b = (await locator.boundingBox())!
  return { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height }
}

/** El `transform` guardado de cada obra de la fila (su corrimiento, A-11), por id. */
const transforms = (row: Locator) =>
  row.evaluate((ul) =>
    Object.fromEntries(
      [...ul.querySelectorAll<HTMLElement>('[data-shelf-item]')].map((li) => [
        li.dataset.shelfItem!,
        li.style.transform,
      ]),
    ),
  )

/**
 * Posición de cada obra en la pista (px desde el principio de la fila, sin importar cuánto se
 * desplazó) y el largo de la pista: lo que tiene que coincidir entre edición y público.
 */
const trackLayout = (row: Locator) =>
  row.evaluate((ul) => {
    const o = ul.getBoundingClientRect()
    const items = Object.fromEntries(
      [...ul.querySelectorAll<HTMLElement>('[data-shelf-item]')].map((li) => {
        const r = li.getBoundingClientRect()
        return [li.dataset.shelfItem!, { x: r.left - o.left + ul.scrollLeft, y: r.top - o.top }]
      }),
    )
    return { width: ul.scrollWidth, items }
  })

const metrics = (row: Locator) =>
  row.evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth, sl: e.scrollLeft }))

/** Espera a que algo medido deje de cambiar y lo devuelve. */
async function steady<T>(read: () => Promise<T>): Promise<T> {
  let last = ''
  let value!: T
  await expect
    .poll(async () => {
      value = await read()
      const now = JSON.stringify(value)
      const same = now === last
      last = now
      return same
    })
    .toBe(true)
  return value
}

/** Elige el estante de serie y espera a que las manijas estén medidas. */
async function selectSeries(page: Page) {
  const shelf = editShelf(page)
  await shelf.click({ position: { x: 4, y: 4 } })
  await expect(shelf).toHaveAttribute('data-selected', '')
  await expect(next(page)).toBeVisible()
  await imagesLoaded(page)
  return { shelf, row: rowOf(shelf) }
}

/** La manija de una obra que se ve entera en la página visible de la fila (`index`: cuál). */
async function visibleWork(page: Page, row: Locator, pick: 'first' | 'last' = 'first') {
  const box = await rect(row)
  const ids = await row.evaluate((ul) =>
    [...ul.querySelectorAll<HTMLElement>('[data-shelf-item]')].map((li) => {
      const r = li.getBoundingClientRect()
      return { id: li.dataset.shelfItem!, left: r.left, right: r.right }
    }),
  )
  const seen = ids.filter((i) => i.left >= box.left - 1 && i.right <= box.right + 1)
  expect(seen.length).toBeGreaterThan(0)
  const id = (pick === 'first' ? seen[0] : seen[seen.length - 1])!.id
  const handle = page.locator(`[data-adjust-work="${id}"]`)
  const item = row.locator(`[data-shelf-item="${id}"]`)
  // la manija cubre la obra (medida después del último desplazamiento)
  await expect
    .poll(async () => {
      const [h, w] = [await handle.boundingBox(), await item.boundingBox()]
      return !!h && !!w && Math.abs(h.x - w.x) < 2 && Math.abs(h.width - w.width) < 3
    })
    .toBe(true)
  return { id, handle, item }
}

async function drag(page: Page, handle: Locator, by: { x: number; y: number }) {
  const b = (await handle.boundingBox())!
  const from = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 20 })
  await page.mouse.up()
}

/** Avanza con la flecha hasta que se deshabilita (o `pages` veces). */
async function pageThrough(p: Page, row: Locator, pages = 99) {
  for (let i = 0; i < pages && (await next(p).isEnabled()); i++) {
    await next(p).click()
    await steady(() => metrics(row))
  }
}

async function imagesLoaded(page: Page) {
  // las obras fuera de la página visible cargan en diferido (AC-car-09): acá se piden todas
  await page.evaluate(() =>
    document
      .querySelectorAll<HTMLImageElement>('[data-shelf-item] img')
      .forEach((img) => (img.loading = 'eager')),
  )
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLImageElement>('[data-shelf-item] img')].every(
          (img) => img.complete && img.naturalWidth > 0,
        ),
      ),
    )
    .toBe(true)
}

/** AC-car-12: ninguna flecha pisa una obra (ni su área). */
async function expectArrowsClear(p: Page, scope: Locator) {
  const arrows = await p.locator('[data-carousel-control]').evaluateAll((els) =>
    els
      .filter((e) => (e as HTMLElement).offsetParent !== null)
      .map((e) => {
        const r = e.getBoundingClientRect()
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, h: r.height }
      }),
  )
  expect(arrows).toHaveLength(2)
  for (const a of arrows) expect(a.h).toBeGreaterThanOrEqual(24)
  const works = await scope.locator('[data-shelf-item]').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect()
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
    }),
  )
  for (const a of arrows) {
    for (const w of works) {
      const hit = a.left < w.right && w.left < a.right && a.top < w.bottom && w.top < a.bottom
      expect(hit, `flecha ${JSON.stringify(a)} pisa obra ${JSON.stringify(w)}`).toBe(false)
    }
  }
  // y tampoco el área de las obras: quedan a la altura de la tabla, debajo de la línea de apoyo
  // (el borde de abajo del contenido de la fila, sin la barra ni el relleno de abajo)
  const support = await scope.locator('[data-shelf-source] > ul').evaluate((ul) => {
    const e = ul as HTMLElement
    const pad = parseFloat(getComputedStyle(e).paddingBottom) || 0
    return e.getBoundingClientRect().bottom - (e.offsetHeight - e.clientHeight) - pad
  })
  for (const a of arrows) expect(a.top).toBeGreaterThanOrEqual(support - 1)
}

test.describe('edit mode · obras de un carrusel (largo automático)', () => {
  test.beforeAll(async () => {
    await seedTestUser(editCarouselUser)
    room = await seedEditRoom(`e2e-edicion-carrusel-${uid()}`, 'E2E Sala carrusel edición', {
      status: 'active',
      seriesExtraWorks: 8,
      // pegado a la derecha del estante de serie (columnas 13-18, mismas filas)
      workShelf: { grid: { x: 12, y: 8, w: 6, h: 4 }, scale: 1 },
    })
    // toda la serie publicada: la visitante ve las mismas obras que la editora (misma pista)
    const payload = await getPayload({ config })
    const found = await payload.find({
      collection: 'works',
      where: { title: { equals: room.titles.draftInSeries } },
      limit: 1,
      depth: 0,
    })
    await payload.update({
      collection: 'works',
      id: found.docs[0]!.id,
      data: { status: 'published' },
      ...writeOpts(),
    })
  })

  test.afterAll(async () => {
    await cleanupEditRoom(room.slug)
    await cleanupTestUser(editCarouselUser)
  })

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await login({ page, user: editCarouselUser })
    await page.goto(`/editar/entrar?a=${encodeURIComponent(`/area/${room.slug}`)}`)
    await expect(page).toHaveURL(new RegExp(`/area/${room.slug}$`))
    await expect(page.locator('[data-grid-editor]')).toBeVisible()
  })

  test('AC-car-10: moving one work on the first page moves only that work (the others keep their offsets)', async ({
    page,
  }) => {
    const { shelf, row } = await selectSeries(page)
    const m = await metrics(row)
    expect(m.sw).toBeGreaterThan(m.cw)
    // AC-car-13: las obras fuera de la vista no "pisan" el estante de al lado
    await expect(shelf).not.toHaveAttribute('data-overhang', '')
    const before = await transforms(row)
    const { id, item, handle } = await visibleWork(page, row)
    const was = await rect(item)
    await drag(page, handle, { x: 30, y: -10 })
    const now = await steady(() => rect(item))
    expect(Math.abs(now.left - (was.left + 30))).toBeLessThanOrEqual(2)
    const after = await steady(() => transforms(row))
    for (const key of Object.keys(before)) {
      if (key === id) expect(after[key]).not.toBe(before[key])
      else expect(after[key], `obra ${key}`).toBe(before[key])
    }
    expect((await metrics(row)).sl).toBe(0)
    await expect(shelf).not.toHaveAttribute('data-overhang', '')
  })

  test('AC-car-10: on the second page, moving one work keeps the scroll and every other work', async ({
    page,
  }) => {
    const { row } = await selectSeries(page)
    await pageThrough(page, row, 1)
    const scrolled = (await metrics(row)).sl
    expect(scrolled).toBeGreaterThan(0)
    const before = await transforms(row)
    const { id, item, handle } = await visibleWork(page, row, 'last')
    const was = await rect(item)
    await drag(page, handle, { x: -40, y: -10 })
    const now = await steady(() => rect(item))
    expect(Math.abs(now.left - (was.left - 40))).toBeLessThanOrEqual(2)
    const after = await steady(() => transforms(row))
    for (const key of Object.keys(before)) {
      if (key === id) expect(after[key]).not.toBe(before[key])
      else expect(after[key], `obra ${key}`).toBe(before[key])
    }
    // el carrusel no volvió al principio ni saltó
    expect(Math.abs((await metrics(row)).sl - scrolled)).toBeLessThanOrEqual(1)
    // con el teclado, igual: un paso mueve solo esa obra
    await expect(handle).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    const keyed = await steady(() => transforms(row))
    for (const key of Object.keys(before)) {
      if (key !== id) expect(keyed[key], `obra ${key}`).toBe(before[key])
    }
    expect(keyed[id]).not.toBe(after[id])
  })

  test('AC-car-11 AC-car-08: dragging past the end extends the track (auto-scroll); saved, the public room draws the same track', async ({
    page,
    browser,
  }) => {
    const { row } = await selectSeries(page)
    await pageThrough(page, row)
    await expect(next(page)).toBeDisabled()
    const start = await metrics(row)
    const before = await transforms(row)
    const { id, item, handle } = await visibleWork(page, row, 'last')
    const box = await rect(row)
    const h = (await handle.boundingBox())!
    const from = { x: h.x + h.width / 2, y: h.y + h.height / 2 }
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    // contra el borde derecho de la fila y un poco más: el carrusel avanza solo mientras se sostiene
    await page.mouse.move(box.right + 20, from.y, { steps: 20 })
    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(60)
      await page.mouse.move(box.right + 20 + (i % 2), from.y)
    }
    await expect.poll(async () => (await metrics(row)).sl).toBeGreaterThan(start.sl + 50)
    await page.mouse.up()
    const end = await steady(() => metrics(row))
    // la pista creció y la obra quedó al final, a la vista
    expect(end.sw).toBeGreaterThan(start.sw + 50)
    const placed = await rect(item)
    expect(placed.right).toBeLessThanOrEqual(box.right + 1)
    expect(placed.right).toBeGreaterThan(box.right - 40)
    const after = await transforms(row)
    for (const key of Object.keys(before)) {
      if (key !== id) expect(after[key], `obra ${key}`).toBe(before[key])
    }
    // AC-car-12: las flechas no pisan ninguna obra (ni al final de la pista)
    await expectArrowsClear(page, editShelf(page))

    const editTrack = await steady(() => trackLayout(row))
    await page
      .getByRole('toolbar', { name: 'Modo edición' })
      .getByRole('button', { name: 'Guardar' })
      .click()
    await expect(page.locator('[data-edit-bar] [aria-live="polite"]')).toContainText('Guardado.')

    // AC-car-08: la sala pública dibuja la misma pista (mismo largo, cada obra en el mismo lugar)
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      reducedMotion: 'reduce',
    })
    try {
      const pub = await context.newPage()
      await pub.goto(`/area/${room.slug}`)
      await imagesLoaded(pub)
      const pubShelf = pub.locator(`[data-shelf-id="${room.shelves.series}"]`)
      const pubRow = rowOf(pubShelf)
      await expect(next(pub)).toBeVisible()
      await expectArrowsClear(pub, pubShelf)
      const pubTrack = await steady(() => trackLayout(pubRow))
      expect(Math.abs(pubTrack.width - editTrack.width)).toBeLessThanOrEqual(1)
      for (const key of Object.keys(editTrack.items)) {
        expect(
          Math.abs(pubTrack.items[key]!.x - editTrack.items[key]!.x),
          `obra ${key}`,
        ).toBeLessThanOrEqual(1)
        expect(
          Math.abs(pubTrack.items[key]!.y - editTrack.items[key]!.y),
          `obra ${key}`,
        ).toBeLessThanOrEqual(1)
      }
      // hasta el final con las flechas: la obra corrida se ve
      await pageThrough(pub, pubRow)
      await expect(pubRow.locator(`[data-shelf-item="${id}"]`)).toBeInViewport({ ratio: 0.9 })
      await expectArrowsClear(pub, pubShelf)
      await expect(prev(pub)).toBeEnabled()
    } finally {
      await context.close()
    }

    // y traerla de vuelta acorta la pista
    await page.reload()
    await expect(page.locator('[data-grid-editor]')).toBeVisible()
    const again = await selectSeries(page)
    await pageThrough(page, again.row)
    const long = await metrics(again.row)
    const back = await visibleWork(page, again.row, 'last')
    expect(back.id).toBe(id)
    await drag(page, back.handle, { x: -300, y: 0 })
    const short = await steady(() => metrics(again.row))
    expect(short.sw).toBeLessThan(long.sw)
  })

  test('AC-car-12: the arrows sit on the plank, never over the works, at the start too', async ({
    page,
  }) => {
    await selectSeries(page)
    await expectArrowsClear(page, editShelf(page))
  })
})
