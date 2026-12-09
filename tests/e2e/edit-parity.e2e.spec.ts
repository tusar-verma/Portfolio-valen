/**
 * Paridad entre el modo edición y la sala pública (A-43, A-07', D-16, D-18; AC-edit-24 y la parte
 * de paridad de AC-edit-34). Solo escritorio (D-15); usuario propio (`editParityUser`).
 *
 * Decisión: se comparan CAJAS (getBoundingClientRect relativo a la grilla) de cada estante y cada
 * cartela, con ±1 px, y NO capturas de píxeles. Las cajas dicen lo que importa (cada estante y
 * cada obra cae en el mismo lugar) y no dependen del antialiasing de fuentes de cada sistema
 * operativo; una línea base de píxeles de Windows fallaría en el CI de Linux. La parte "≤ 1 % de
 * píxeles" del criterio se cubre con la comparación de cajas de las OBRAS y de las cartelas (lo
 * que cambia píxeles es que algo se mueva) más la clase de recorte de la cartela (AC-edit-34).
 *
 * El estante de serie es un carrusel (P3.T7, `shelf-carousel.md`, AC-car-08): se compara en su
 * posición inicial y después de avanzar una página en los dos lados.
 */

import { expect, test, type Browser, type Page } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { writeOpts } from '../../scripts/seed/seed-lib'
import { uid } from '../helpers/e2e-api'
import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import { login } from '../helpers/login'
import { cleanupTestUser, editParityUser, seedTestUser } from '../helpers/seedUser'

let room: EditRoom
const roomPath = () => `/area/${room.slug}`

interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** Cajas (relativas a la grilla) de cada estante, cartela y obra, por selector. */
async function measure(page: Page): Promise<Record<string, Box>> {
  return page.evaluate(() => {
    const grid = document.querySelector<HTMLElement>('main [data-columns="24"]')!
    const origin = grid.getBoundingClientRect()
    const out: Record<string, Box> = {}
    const put = (key: string, el: Element | null) => {
      if (!el) return
      const r = el.getBoundingClientRect()
      out[key] = { x: r.x - origin.x, y: r.y - origin.y, w: r.width, h: r.height }
    }
    for (const group of grid.querySelectorAll('[data-shelf-id]')) {
      const id = group.getAttribute('data-shelf-id')!
      put(`shelf ${id}`, group.querySelector('[data-kind]'))
      // obras (imágenes) de cada estante: lo que de verdad pinta píxeles
      group.querySelectorAll('img').forEach((img, i) => put(`shelf ${id} img ${i}`, img))
    }
    for (const text of grid.querySelectorAll('[data-text-for]')) {
      const id = text.getAttribute('data-text-for')!
      put(`text ${id}`, text)
      put(`text ${id} aside`, text.querySelector('aside'))
    }
    return out
  })
}

async function publicBoxes(browser: Browser, width: number): Promise<Record<string, Box>> {
  const context = await browser.newContext({ viewport: { width, height: 900 } })
  try {
    const page = await context.newPage()
    await page.goto(roomPath())
    await expect(page.locator(`[data-shelf-id="${room.shelves.series}"]`)).toBeVisible()
    await imagesLoaded(page)
    return await measure(page)
  } finally {
    await context.close()
  }
}

/** Espera a que el desplazamiento del carrusel deje de cambiar. */
async function settleScroll(page: Page) {
  let last = -1
  await expect
    .poll(async () => {
      const now = await page.evaluate(
        () => document.querySelector<HTMLElement>('[aria-roledescription="carrusel"]')!.scrollLeft,
      )
      const settled = now === last
      last = now
      return settled
    })
    .toBe(true)
}

/** Cajas de la sala pública después de avanzar una página en el carrusel (movimiento reducido). */
async function publicAfterNext(browser: Browser, width: number): Promise<Record<string, Box>> {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    reducedMotion: 'reduce',
  })
  try {
    const page = await context.newPage()
    await page.goto(roomPath())
    await imagesLoaded(page)
    await page.getByRole('button', { name: 'Obras siguientes' }).click()
    await expect(page.getByRole('button', { name: 'Obras anteriores' })).toBeEnabled()
    await settleScroll(page)
    return await measure(page)
  } finally {
    await context.close()
  }
}

test.describe('edit mode · paridad con la sala pública', () => {
  test.beforeAll(async () => {
    await seedTestUser(editParityUser)
  })

  test.beforeEach(async () => {
    room = await seedEditRoom(`e2e-edicion-paridad-${uid()}`, 'E2E Sala paridad', {
      status: 'active',
      textRight: 3,
      // más obras de las que entran a lo ancho: el estante de serie es un carrusel (AC-car-08)
      seriesExtraWorks: 8,
    })
    // todo publicado: el visitante ve lo mismo que la editora (si no, faltarían estantes)
    const payload = await getPayload({ config })
    for (const title of [room.titles.draftWork, room.titles.draftInSeries]) {
      const found = await payload.find({
        collection: 'works',
        where: { title: { equals: title } },
        limit: 1,
        depth: 0,
      })
      await payload.update({
        collection: 'works',
        id: found.docs[0]!.id,
        data: { status: 'published' },
        ...writeOpts(),
      })
    }
  })

  test.afterEach(async () => {
    await cleanupEditRoom(room.slug)
  })

  test.afterAll(async () => {
    await cleanupTestUser(editParityUser)
  })

  for (const width of [1280, 1440]) {
    test(`AC-edit-24 AC-edit-34: at ${width}px with no selection, shelf, text and work boxes match the public room (±1 px)`, async ({
      page,
      browser,
    }) => {
      const pub = await publicBoxes(browser, width)

      await page.setViewportSize({ width, height: 900 })
      await login({ page, user: editParityUser })
      await page.goto(`/editar/entrar?a=${encodeURIComponent(roomPath())}`)
      await expect(page.locator('[data-grid-editor]')).toBeVisible()
      await expect(page.locator(`[data-edit-shelf="${room.shelves.series}"]`)).toBeVisible()
      // sin selección (A-43): nada seleccionado ni panel abierto
      await expect(page.locator('[data-shelf-panel]')).toHaveCount(0)
      await imagesLoaded(page)
      const edit = await measure(page)

      // todo lo del visitante existe en edición, con la misma cantidad de cajas
      const keys = Object.keys(pub)
      expect(keys.length).toBeGreaterThanOrEqual(8)
      expect(Object.keys(edit).sort()).toEqual(keys.sort())
      for (const key of keys) {
        for (const side of ['x', 'y', 'w', 'h'] as const) {
          expect(
            Math.abs(edit[key]![side] - pub[key]![side]),
            `${key}.${side} edit=${edit[key]![side]} public=${pub[key]![side]}`,
          ).toBeLessThanOrEqual(1)
        }
      }

      // AC-car-08: los dos arrancan sin desplazar, con "anteriores" deshabilitada
      const prevArrow = (p: Page) => p.getByRole('button', { name: 'Obras anteriores' })
      const nextArrow = (p: Page) => p.getByRole('button', { name: 'Obras siguientes' })
      await expect(prevArrow(page)).toBeDisabled()

      // AC-car-08: avanzar una página en edición y en público deja las obras en las mismas cajas
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await nextArrow(page).click()
      const pubAfter = await publicAfterNext(browser, width)
      await expect(prevArrow(page)).toBeEnabled()
      await settleScroll(page)
      const editAfter = await measure(page)
      for (const key of Object.keys(pubAfter)) {
        for (const side of ['x', 'y', 'w', 'h'] as const) {
          expect(
            Math.abs(editAfter[key]![side] - pubAfter[key]![side]),
            `tras avanzar: ${key}.${side} edit=${editAfter[key]![side]} public=${pubAfter[key]![side]}`,
          ).toBeLessThanOrEqual(1)
        }
      }

      // AC-edit-34: la cartela cortada ("…") se dibuja igual en los dos (mismas líneas, misma caja)
      const clamp = (p: Page) =>
        p
          .locator(`[data-text-for="${room.shelves.draftWork}"] aside`)
          .evaluate((el) => getComputedStyle(el).getPropertyValue('-webkit-line-clamp'))
      const editClamp = await clamp(page)
      expect(editClamp).not.toBe('none')
      const visitor = await browser.newContext({ viewport: { width, height: 900 } })
      const vPage = await visitor.newPage()
      await vPage.goto(roomPath())
      expect(await clamp(vPage)).toBe(editClamp)
      await visitor.close()
    })
  }
})

/** Espera a que todas las imágenes de la grilla tengan su tamaño (sin `networkidle`: la edición no se calla). */
async function imagesLoaded(page: Page) {
  await page.waitForFunction(() =>
    [...document.querySelectorAll('main [data-columns="24"] img')].every(
      (img) => (img as HTMLImageElement).complete,
    ),
  )
}
