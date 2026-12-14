/**
 * Cambios en vivo (admin → sitio): lo que se guarda por la API autenticada de Payload invalida las
 * etiquetas de caché y las páginas lo muestran en la visita siguiente (AC-hall-06, AC-area-12,
 * AC-work-11, AC-series-06/07, AC-storage-06). Corre EN SERIE, con contenido nuevo por test (slugs
 * con sufijo) para no depender del mundo ni pisarlo.
 */
import { expect, test } from '@playwright/test'

import { adminApi, eventually, mediaId, uid, type AdminApi } from '../helpers/e2e-api'
import { WORLD } from '../helpers/world-slugs'

let admin: AdminApi
let art: number
let pintura: number

test.beforeAll(async ({ baseURL }) => {
  admin = await adminApi(baseURL!)
  art = await mediaId(admin, 'artwork-2.webp')
  pintura = (
    await admin.get<{ docs: Array<{ id: number }> }>(
      `/api/areas?where[slug][equals]=${WORLD.areas.pintura}&limit=1&depth=0`,
    )
  ).docs[0].id
})
test.afterAll(async () => {
  await admin.dispose()
})

type Doc = { doc: { id: number; slug: string } }

const newWork = async (title: string, extra: Record<string, unknown> = {}) =>
  (
    await admin.post<Doc>('/api/works', {
      title,
      area: pintura,
      status: 'published',
      images: [{ media: art, role: 'principal' }],
      ...extra,
    })
  ).doc

test.describe('live changes', () => {
  test('AC-work-11 / AC-storage-06: archiving a work gives 404 on its page; "show in storage" puts it in /deposito; restoring brings it back', async ({
    page,
  }) => {
    const title = `Obra viva ${uid()}`
    const work = await newWork(title)
    const url = `/obra/${work.slug}`
    await eventually(page, url, (h, s) => s === 200 && h.includes(title), 'obra publicada')

    await admin.patch(`/api/works/${work.id}`, { status: 'archived', showInStorage: true })
    await eventually(page, url, (_h, s) => s === 404, 'obra archivada → 404')
    await eventually(page, '/deposito', (h) => h.includes(title), 'archivada en el depósito')

    await admin.patch(`/api/works/${work.id}`, { status: 'published', showInStorage: false })
    await eventually(page, url, (h, s) => s === 200 && h.includes(title), 'obra restaurada')
    await eventually(page, '/deposito', (h) => !h.includes(title), 'restaurada sale del depósito')
  })

  test('AC-series-06 / AC-series-07: removing a work leaves the series page; editing a title shows on it', async ({
    page,
  }) => {
    const tag = uid()
    const a = await newWork(`Serie viva A ${tag}`)
    const b = await newWork(`Serie viva B ${tag}`)
    const series = (
      await admin.post<Doc>('/api/series', {
        title: `Serie viva ${tag}`,
        status: 'published',
        works: [a.id, b.id],
      })
    ).doc
    const url = `/serie/${series.slug}`
    await eventually(
      page,
      url,
      (h, s) => s === 200 && h.includes(`Serie viva A ${tag}`) && h.includes(`Serie viva B ${tag}`),
      'serie con dos obras',
    )

    // AC-series-07: editar el título de una obra de la serie
    await admin.patch(`/api/works/${a.id}`, { title: `Serie viva A editada ${tag}` })
    await eventually(page, url, (h) => h.includes(`A editada ${tag}`), 'título editado')

    // AC-series-06: quitar una obra de la serie
    await admin.patch(`/api/series/${series.id}`, { works: [b.id] })
    await eventually(page, url, (h) => !h.includes(`A editada ${tag}`), 'obra quitada de la serie')
  })

  test('AC-hall-06: enabling an area adds its door to /museo and disabling it removes it', async ({
    page,
  }) => {
    const name = `Sala viva ${uid()}`
    const area = (await admin.post<Doc>('/api/areas', { name })).doc // nace deshabilitada (F-10)
    await admin.patch(`/api/areas/${area.id}`, { status: 'active' })
    await eventually(
      page,
      '/museo',
      (h) => h.includes(`/area/${area.slug}`),
      'puerta de la sala nueva',
    )
    await page.goto('/museo')
    await expect(page.getByRole('link', { name, exact: true }).first()).toBeAttached()

    await admin.patch(`/api/areas/${area.id}`, { status: 'disabled' })
    await eventually(page, '/museo', (h) => !h.includes(`/area/${area.slug}`), 'puerta quitada')
  })

  test('AC-area-12: changing the grid of a shelf moves it on the next visit', async ({ page }) => {
    const tag = uid()
    const area = (await admin.post<Doc>('/api/areas', { name: `Sala grilla ${tag}` })).doc
    await admin.patch(`/api/areas/${area.id}`, { status: 'active' })
    const work = await newWork(`Obra grilla ${tag}`, { area: area.id })
    const shelf = (
      await admin.post<Doc>('/api/shelves', {
        area: area.id,
        kind: 'work',
        work: work.id,
        grid: { x: 0, y: 0, w: 8, h: 4 },
      })
    ).doc
    const url = `/area/${area.slug}`
    const column = async () => {
      await page.goto(url)
      const grid = page.locator('[data-columns="24"]')
      const g = (await grid.boundingBox())!
      const b = (await grid.locator('[data-kind]').first().boundingBox())!
      return Math.round(((b.x - g.x) / g.width) * 24)
    }
    await page.setViewportSize({ width: 1280, height: 800 })
    await expect.poll(column, { timeout: 30_000 }).toBe(0)
    await admin.patch(`/api/shelves/${shelf.id}`, { grid: { x: 12, y: 0, w: 8, h: 4 } })
    await expect.poll(column, { timeout: 30_000, intervals: [500, 1000] }).toBe(12)
  })
})
