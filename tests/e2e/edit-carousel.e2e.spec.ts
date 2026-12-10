/**
 * Obras de un estante de serie en carrusel, en el modo edición (spec `shelf-carousel.md`,
 * "Largo automático", AC-car-10…13; D-17/D-18 precisadas el 2026-12-09; "Carrusel controlado",
 * AC-car-14…16, precisadas el 2026-12-10).
 *
 * Bug del dueño (2026-12-09, sala `pruebas`): mover UNA obra de un carrusel traía TODAS las obras
 * de la serie a la página visible. El área de las obras era la caja visible del estante, así que
 * las obras desplazadas fuera de la vista "estaban afuera" y el reacomodo (`FIT_ITEMS`) las corría.
 * Ahora el área a lo ancho es la **pista** del carrusel: lo que miden las obras una al lado de la
 * otra, más lo que se haya corrido alguna más allá del final.
 *
 * Sala propia y publicada (`active`), con una serie de 10 obras en un estante de 12 columnas y un
 * estante de obra pegado a su derecha (para ver que las obras fuera de la vista no "pisan" nada).
 * Otra sala, con una serie de 2 obras que entran, para el carrusel que crea la artista (AC-car-16).
 * Usuario propio (`editCarouselUser`). Solo escritorio (D-15).
 */

import { expect, test, type Locator, type Page } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import {
  AUTO_SCROLL_DELAY,
  AUTO_SCROLL_EDGE,
  AUTO_SCROLL_MAX_SPEED,
} from '../../src/domain/work-placement'
import { writeOpts } from '../../scripts/seed/seed-lib'

import { uid } from '../helpers/e2e-api'
import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import { login } from '../helpers/login'
import { cleanupTestUser, editCarouselUser, seedTestUser } from '../helpers/seedUser'

let room: EditRoom
/** AC-car-16: sala con un estante de serie cuyas obras entran (2 obras en 12 columnas). */
let fits: EditRoom

interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

const editShelf = (page: Page, id = room.shelves.series) =>
  page.locator(`[data-edit-shelf="${id}"]`)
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

/** AC-car-15: lo que sobra de la pista después de la obra más lejana (px; 0 = sin cola vacía). */
const emptyTail = (row: Locator) =>
  row.evaluate((ul) => {
    const o = ul.getBoundingClientRect()
    const ends = [...ul.querySelectorAll<HTMLElement>('[data-shelf-item]')].map(
      (li) => li.getBoundingClientRect().right - o.left + ul.scrollLeft,
    )
    return ul.scrollWidth - Math.max(ul.clientWidth, ...ends)
  })

interface AutoScrollRecord {
  /** `[performance.now(), scrollLeft]` de cada desplazamiento de la fila. */
  scrolls: [number, number][]
  /** Cuándo el puntero entró a la franja del borde derecho y cuándo salió. */
  enter: number | null
  leave: number | null
}

/** AC-car-14: registra, en la página, los desplazamientos de la fila y el paso por la franja. */
async function recordAutoScroll(row: Locator, zoneStart: number) {
  await row.evaluate((ul, zone) => {
    const rec: AutoScrollRecord = { scrolls: [], enter: null, leave: null }
    ;(window as unknown as { __auto: AutoScrollRecord }).__auto = rec
    ul.addEventListener('scroll', () => rec.scrolls.push([performance.now(), ul.scrollLeft]), {
      passive: true,
    })
    window.addEventListener(
      'pointermove',
      (e) => {
        const inside = e.clientX >= zone
        if (inside && rec.enter === null) rec.enter = performance.now()
        if (!inside && rec.enter !== null && rec.leave === null) rec.leave = performance.now()
      },
      { capture: true, passive: true },
    )
  }, zoneStart)
}

const autoScrollRecord = (page: Page) =>
  page.evaluate(() => (window as unknown as { __auto: AutoScrollRecord }).__auto)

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

/**
 * Elige el estante de serie y espera a que las manijas estén medidas. `carousel: false`: el
 * estante cuyas obras entran (sin flechas).
 */
async function selectSeries(page: Page, id = room.shelves.series, carousel = true) {
  const shelf = editShelf(page, id)
  await shelf.click({ position: { x: 4, y: 4 } })
  await expect(shelf).toHaveAttribute('data-selected', '')
  if (carousel) await expect(next(page)).toBeVisible()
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

  test('AC-car-14 AC-car-15: auto-scroll waits a moment, moves slowly (capped px/s), stops when the pointer leaves the edge, and leaves no empty tail', async ({
    page,
  }) => {
    const { row } = await selectSeries(page)
    await pageThrough(page, row)
    const start = await metrics(row)
    const { handle } = await visibleWork(page, row, 'last')
    const box = await rect(row)
    await recordAutoScroll(row, box.right - AUTO_SCROLL_EDGE)
    const h = (await handle.boundingBox())!
    const from = { x: h.x + h.width / 2, y: h.y + h.height / 2 }
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    // más allá del borde derecho (velocidad tope) y se sostiene ~1,5 s
    await page.mouse.move(box.right + 20, from.y, { steps: 10 })
    for (let i = 0; i < 15; i++) {
      await page.waitForTimeout(100)
      await page.mouse.move(box.right + 20 + (i % 2), from.y)
    }
    // de vuelta al medio de la fila: frena en el acto
    await page.mouse.move((box.left + box.right) / 2, from.y, { steps: 5 })
    await page.waitForTimeout(400)
    const grown = await metrics(row)
    // al soltar, la fila puede acomodarse (AC-car-15: sin cola vacía); eso no es desplazamiento
    // automático, así que lo que se mira termina acá
    const released = await page.evaluate(() => performance.now())
    await page.mouse.up()

    const rec = await autoScrollRecord(page)
    const dragging = rec.scrolls.filter(([t]) => t <= released)
    expect(rec.enter).not.toBeNull()
    expect(rec.leave).not.toBeNull()
    const moving = rec.scrolls.filter(([t]) => t >= rec.enter! && t <= rec.leave!)
    expect(moving.length).toBeGreaterThan(5)
    // AC-car-14: arranca recién después del retardo
    expect(moving[0]![0] - rec.enter!).toBeGreaterThanOrEqual(AUTO_SCROLL_DELAY - 50)
    // AC-car-14: lento y parejo, nunca más que el tope (holgura de un cuadro largo)
    const [t0, s0] = moving[0]!
    const [t1, s1] = moving[moving.length - 1]!
    const speed = ((s1 - s0) / (t1 - t0)) * 1000
    expect(speed).toBeGreaterThan(0)
    expect(speed).toBeLessThanOrEqual(AUTO_SCROLL_MAX_SPEED * 1.15)
    // en total, como mucho el tope por el tiempo en la franja (antes: 20 px por cuadro, ~1 200 px/s)
    const held = (rec.leave! - rec.enter! - AUTO_SCROLL_DELAY) / 1000
    expect(grown.sl - start.sl).toBeLessThanOrEqual(AUTO_SCROLL_MAX_SPEED * 1.15 * held + 5)
    // AC-car-14: salir de la franja lo frena (después de salir, ningún desplazamiento más)
    expect(dragging.filter(([t]) => t > rec.leave! + 50)).toEqual([])
    // AC-car-15: mientras se arrastraba, traer la obra al medio no corrió la fila
    expect(Math.abs(grown.sl - dragging[dragging.length - 1]![1])).toBeLessThanOrEqual(1)
    // AC-car-15: al soltar, la pista termina en la obra más lejana (sin cola vacía)
    await steady(() => metrics(row))
    expect(await emptyTail(row)).toBeLessThanOrEqual(1)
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

/**
 * AC-car-16 (dueño, 2026-12-10): el carrusel lo puede crear la artista. En un estante de serie cuyas
 * obras entran, llevar una obra más allá del borde derecho (teclado o arrastre) alarga la pista y
 * aparece el carrusel, igual en el público; traerla adentro lo saca. Un estante de obra nunca.
 */
test.describe('edit mode · carrusel creado por la artista', () => {
  test.beforeAll(async () => {
    await seedTestUser(editCarouselUser)
    fits = await seedEditRoom(
      `e2e-edicion-carrusel-artista-${uid()}`,
      'E2E Sala carrusel artista',
      {
        status: 'active',
        // obra chica en un estante de obra de 6 columnas: con lugar para correrla
        workShelf: { grid: { x: 12, y: 0, w: 6, h: 4 }, scale: 0.5 },
      },
    )
    // las dos obras de la serie publicadas: la visitante ve la misma pista que la editora
    const payload = await getPayload({ config })
    const found = await payload.find({
      collection: 'works',
      where: { title: { equals: fits.titles.draftInSeries } },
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
    await cleanupEditRoom(fits.slug)
    await cleanupTestUser(editCarouselUser)
  })

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await login({ page, user: editCarouselUser })
    await page.goto(`/editar/entrar?a=${encodeURIComponent(`/area/${fits.slug}`)}`)
    await expect(page).toHaveURL(new RegExp(`/area/${fits.slug}$`))
    await expect(page.locator('[data-grid-editor]')).toBeVisible()
  })

  const save = async (page: Page) => {
    await page
      .getByRole('toolbar', { name: 'Modo edición' })
      .getByRole('button', { name: 'Guardar' })
      .click()
    await expect(page.locator('[data-edit-bar] [aria-live="polite"]')).toContainText('Guardado.')
  }

  test('AC-car-16 AC-car-08: the arrow keys push a work past the edge of a shelf whose works fit (carousel, same in public) and back (no carousel)', async ({
    page,
    browser,
  }) => {
    const { shelf, row } = await selectSeries(page, fits.shelves.series, false)
    const start = await metrics(row)
    expect(start.sw).toBeLessThanOrEqual(start.cw + 1)
    await expect(page.locator('[data-carousel-control]')).toHaveCount(0)
    const before = await transforms(row)
    const { id, handle } = await visibleWork(page, row, 'last')
    await handle.focus()
    // de a una fila hasta que la pista pasa bien el borde
    for (let i = 0; i < 40 && (await metrics(row)).sw <= start.cw + 100; i++) {
      await page.keyboard.press('Shift+ArrowRight')
    }
    const pushed = await steady(() => metrics(row))
    expect(pushed.sw).toBeGreaterThan(start.cw + 100)
    // la fila siguió a la obra y aparecieron las flechas del carrusel
    await expect(prev(page)).toBeEnabled()
    await expect(row.locator(`[data-shelf-item="${id}"]`)).toBeInViewport({ ratio: 0.9 })
    // el panel lo dice (la fila es más larga que el estante)
    await expect(page.locator('[data-carousel-note]')).toBeVisible()
    const after = await transforms(row)
    for (const key of Object.keys(before)) {
      if (key !== id) expect(after[key], `obra ${key}`).toBe(before[key])
    }
    await expectArrowsClear(page, shelf)
    const editTrack = await steady(() => trackLayout(row))
    await save(page)

    // AC-car-08: el público dibuja el mismo carrusel (misma pista, flechas)
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      reducedMotion: 'reduce',
    })
    try {
      const pub = await context.newPage()
      await pub.goto(`/area/${fits.slug}`)
      await imagesLoaded(pub)
      const pubShelf = pub.locator(`[data-shelf-id="${fits.shelves.series}"]`)
      const pubRow = rowOf(pubShelf)
      await expect(next(pub)).toBeEnabled()
      await expect(pubRow).toHaveAttribute('aria-roledescription', 'carrusel')
      await expectArrowsClear(pub, pubShelf)
      const pubTrack = await steady(() => trackLayout(pubRow))
      expect(Math.abs(pubTrack.width - editTrack.width)).toBeLessThanOrEqual(1)
      for (const key of Object.keys(editTrack.items)) {
        expect(
          Math.abs(pubTrack.items[key]!.x - editTrack.items[key]!.x),
          `obra ${key}`,
        ).toBeLessThanOrEqual(1)
      }
      await pageThrough(pub, pubRow)
      await expect(pubRow.locator(`[data-shelf-item="${id}"]`)).toBeInViewport({ ratio: 0.9 })
    } finally {
      await context.close()
    }

    // de vuelta adentro: sin carrusel (ni flechas ni barra), en el editor y en el público
    await handle.focus()
    for (let i = 0; i < 40 && (await metrics(row)).sw > start.cw + 1; i++) {
      await page.keyboard.press('Shift+ArrowLeft')
    }
    const back = await steady(() => metrics(row))
    expect(back.sw).toBeLessThanOrEqual(back.cw + 1)
    await expect(page.locator('[data-carousel-control]')).toHaveCount(0)
    await expect(page.locator('[data-carousel-note]')).toHaveCount(0)
    await save(page)
    const again = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    try {
      const pub = await again.newPage()
      await pub.goto(`/area/${fits.slug}`)
      await imagesLoaded(pub)
      const m = await metrics(rowOf(pub.locator(`[data-shelf-id="${fits.shelves.series}"]`)))
      expect(m.sw).toBeLessThanOrEqual(m.cw + 1)
      await expect(pub.locator('[data-carousel-control]')).toHaveCount(0)
    } finally {
      await again.close()
    }
  })

  test('AC-car-16 AC-car-14: dragging a work against the right edge of a shelf whose works fit creates the carousel (slowly, after a moment)', async ({
    page,
  }) => {
    const { row } = await selectSeries(page, fits.shelves.series, false)
    const start = await metrics(row)
    expect(start.sw).toBeLessThanOrEqual(start.cw + 1)
    const { item, handle } = await visibleWork(page, row, 'last')
    const box = await rect(row)
    const h = (await handle.boundingBox())!
    const from = { x: h.x + h.width / 2, y: h.y + h.height / 2 }
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(box.right - 10, from.y, { steps: 20 })
    // sostenido en la franja del borde: la fila se desplaza sola y la pista crece con la obra
    await expect
      .poll(async () => {
        await page.mouse.move(box.right - 10 + Math.random(), from.y)
        return (await metrics(row)).sl
      })
      .toBeGreaterThan(60)
    await page.mouse.up()
    const end = await steady(() => metrics(row))
    expect(end.sw).toBeGreaterThan(start.cw + 60)
    // la obra quedó al final de la pista, a la vista, y hay carrusel (flechas)
    const placed = await rect(item)
    // (holgura de redondeo: las cajas llegan con fracciones de px)
    expect(placed.right).toBeLessThanOrEqual(box.right + 1.5)
    await expect(prev(page)).toBeEnabled()
    await expect(next(page)).toBeDisabled()
    expect(await emptyTail(row)).toBeLessThanOrEqual(1)
  })

  test('AC-car-16: a work shelf never becomes a carousel (the arrow keys stop at its right edge)', async ({
    page,
  }) => {
    const shelf = editShelf(page, fits.shelves.work)
    await shelf.click({ position: { x: 4, y: 4 } })
    await expect(shelf).toHaveAttribute('data-selected', '')
    await imagesLoaded(page)
    const handle = page.locator('[data-adjust-work]').first()
    await handle.focus()
    for (let i = 0; i < 30; i++) await page.keyboard.press('Shift+ArrowRight')
    const item = shelf.locator('[data-shelf-item]').first()
    const [w, s] = [await steady(() => rect(item)), await rect(shelf)]
    expect(w.right).toBeLessThanOrEqual(s.right + 1)
    expect(w.right).toBeGreaterThan(s.right - 2)
    await expect(page.locator('[data-carousel-control]')).toHaveCount(0)
  })
})
