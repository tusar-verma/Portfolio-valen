/**
 * Series en el lugar (P4.T6; spec `content-flows.md`): F-02 + F-05 (AC-flow-38) y F-04
 * (AC-flow-39). Dos salas ACTIVAS propias por test (dos áreas: R-08 mezcla obras de cualquier área,
 * R-05 la serie se ubica en cualquier sala). Solo escritorio (D-15); usuario `flowSeriesUser`.
 *
 * Corre EN SERIE (proyecto `serial-flow`, después de los públicos): sus salas ACTIVAS y las
 * acciones de contenido invalidan el hall, cuyas puertas cuentan `hall.e2e` y `visibility.e2e`.
 */

import { expect, test, type Page } from '@playwright/test'

import { uid } from '../helpers/e2e-api'
import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import {
  bar,
  clickCell,
  cleanupSeries,
  cleanupUploads,
  dialog,
  enterRoom,
  live,
  onShelf,
  photo,
  publicCell,
  selectedShelf,
  seriesByTitle,
  upload,
  workByTitle,
} from '../helpers/flow'
import { login } from '../helpers/login'
import { cleanupTestUser, flowSeriesUser, seedTestUser } from '../helpers/seedUser'

let roomA: EditRoom
let roomB: EditRoom
let prefix: string

/** Busca `q` en el combobox de `scope` y elige el resultado `title`. */
async function pickFromSearch(
  page: Page,
  scope: ReturnType<typeof dialog>,
  q: string,
  title: string,
) {
  const box = scope.getByRole('combobox', { name: 'Buscar obra…' })
  await box.fill(q)
  const option = scope.getByRole('option', { name: new RegExp(title) })
  await expect(option).toBeVisible()
  await option.click()
}

test.describe('flujos · series (F-02, F-04, F-05)', () => {
  test.beforeAll(async () => {
    await seedTestUser(flowSeriesUser)
  })

  test.beforeEach(async () => {
    prefix = `e2e-flow-series-${uid()}`
    roomA = await seedEditRoom(`${prefix}-a`, `E2E Series A ${prefix.slice(-6)}`, {
      status: 'active',
    })
    roomB = await seedEditRoom(`${prefix}-b`, `E2E Series B ${prefix.slice(-6)}`, {
      status: 'active',
    })
  })

  test.afterEach(async () => {
    await cleanupSeries(prefix)
    await cleanupEditRoom(roomA.slug)
    await cleanupEditRoom(roomB.slug)
    await cleanupUploads(prefix)
  })

  test.afterAll(async () => {
    await cleanupTestUser(flowSeriesUser)
  })

  test('AC-flow-38 R-08 R-09 R-05: a series with a work of another area and a new one → the visitor sees it; placed in another room it shows in both; the new work has no own shelf and is in "Sin ubicar" of its area', async ({
    page,
    browser,
  }) => {
    await login({ page, user: flowSeriesUser })
    await enterRoom(page, roomA.slug)
    await clickCell(page, 6, 16)
    await dialog(page, 'add-menu').getByRole('button', { name: 'Serie nueva' }).click()

    const form = dialog(page, 'series-quick-form')
    await expect(form).toBeVisible()
    const title = `${prefix} serie`
    await form
      .getByLabel(/^Título/)
      .first()
      .fill(title)
    // R-08: una obra de OTRA área (la sala B)
    await pickFromSearch(page, form, roomB.titles.work, roomB.titles.work)
    // decisión 7: una obra nueva, con su área por defecto (la de esta sala)
    await form.getByRole('button', { name: 'Obra nueva' }).click()
    const fresh = form.locator('[data-new-work]')
    const newTitle = `${prefix} obra nueva`
    await fresh.getByLabel('Título de la obra nueva').fill(newTitle)
    await upload(fresh, [photo(prefix)])
    // ordenar sin arrastre: la nueva primero (WCAG 2.5.7)
    await form.getByRole('button', { name: `Subir «${newTitle}»` }).click()
    await expect(form.locator('[data-order-announce]')).toContainText(
      `«${newTitle}» ahora es la 1 de 2.`,
    )
    await form.getByRole('button', { name: 'Crear', exact: true }).click()

    await expect(form).toHaveCount(0)
    await expect(live(page)).toContainText(`Creaste la serie «${title}»`)
    const shelfA = Number(await selectedShelf(page).getAttribute('data-edit-shelf'))

    // en la base: la serie publicada con ese orden; la obra nueva del área A sin estante (R-09)
    const series = await seriesByTitle(title)
    const created = await workByTitle(newTitle)
    const other = await workByTitle(roomB.titles.work)
    expect(series?.status).toBe('published')
    expect(series?.works).toEqual([created!.id, other!.id])
    expect(created).toMatchObject({ status: 'published', area: roomA.areaId })

    // R-11 / AC-flow-38: la obra nueva está en "Sin ubicar" de su sala
    await bar(page)
      .getByRole('button', { name: /^Sin ubicar/ })
      .click()
    const tray = dialog(page, 'unplaced-tray')
    await expect(tray.locator(`[data-unplaced-work="${created!.id}"]`)).toContainText(
      `también en «${title}»`,
    )
    await page.keyboard.press('Escape')
    await expect(tray).toHaveCount(0)

    // F-05: ubicarla en la sala B ("Serie que ya existe")
    await enterRoom(page, roomB.slug)
    await bar(page).getByRole('button', { name: 'Agregar…' }).click()
    await dialog(page, 'add-menu').getByRole('button', { name: 'Serie que ya existe' }).click()
    const picker = dialog(page, 'unplaced-tray')
    await picker.getByRole('button', { name: `Ubicar «${title}»` }).click()
    await expect(live(page)).toContainText(`Ubicaste «${title}»`)
    const shelfB = Number(await selectedShelf(page).getAttribute('data-edit-shelf'))

    // el visitante la ve en las dos salas (primera visita)
    const visitorContext = await browser.newContext()
    const visitor = await visitorContext.newPage()
    await visitor.goto(`/area/${roomA.slug}`)
    await expect(publicCell(visitor, shelfA)).toBeVisible()
    await visitor.goto(`/area/${roomB.slug}`)
    await expect(publicCell(visitor, shelfB)).toBeVisible()
    // y su página lista las dos obras en el orden de la serie
    await visitor.goto(`/serie/${series!.slug}`)
    await expect(visitor.getByText(newTitle).first()).toBeVisible()
    await expect(visitor.getByText(roomB.titles.work).first()).toBeVisible()
    await visitorContext.close()
  })

  test('AC-flow-39 R-10 D-14: "Obras de la serie…" adds, removes and reorders (keyboard) → the series page and the shelves change; the removed work stays published', async ({
    page,
    browser,
  }) => {
    const seriesTitle = roomA.titles.series
    const removedTitle = `${roomA.name} · publicada en serie`
    const before = await seriesByTitle(seriesTitle)
    const visitorContext = await browser.newContext()
    const visitor = await visitorContext.newPage()
    await visitor.goto(`/serie/${before!.slug}`)
    await expect(visitor.getByText(removedTitle).first()).toBeVisible()

    await login({ page, user: flowSeriesUser })
    await enterRoom(page, roomA.slug)
    await onShelf(page, roomA.shelves.series)
    const panel = page.locator(`[data-shelf-panel="${roomA.shelves.series}"]`)
    await panel.getByRole('button', { name: 'Obras de la serie…' }).click()

    const editor = dialog(page, 'series-works-editor')
    await expect(editor.locator('[data-series-order-note]')).toContainText(
      'Este es el orden de la serie',
    )
    // agregar: la obra publicada de la sala (con estante propio, no importa)
    await pickFromSearch(page, editor, roomA.titles.work, roomA.titles.work)
    // quitar: sale de la serie, no se archiva (R-10)
    await editor.getByRole('button', { name: `Quitar «${removedTitle}» de la serie` }).click()
    // ordenar con el teclado: la agregada (última) sube al principio
    const up = editor.getByRole('button', { name: `Subir «${roomA.titles.work}»` })
    await up.focus()
    await page.keyboard.press('Enter')
    await expect(editor.locator('[data-order-announce]')).toContainText(
      `«${roomA.titles.work}» ahora es la 1 de 2.`,
    )
    await editor.getByRole('button', { name: 'Guardar la serie' }).click()
    await expect(editor).toHaveCount(0)
    await expect(live(page)).toContainText(`Guardaste las obras de la serie «${seriesTitle}»`)

    const work = await workByTitle(roomA.titles.work)
    const removed = await workByTitle(removedTitle)
    const draftInSeries = await workByTitle(roomA.titles.draftInSeries)
    const after = await seriesByTitle(seriesTitle)
    expect(after?.works).toEqual([work!.id, draftInSeries!.id])
    expect(removed?.status).toBe('published')

    // el visitante: la página de la serie y el estante de la sala, en la primera visita
    await visitor.reload()
    await expect(visitor.getByText(roomA.titles.work).first()).toBeVisible()
    await expect(visitor.getByText(removedTitle)).toHaveCount(0)
    await visitor.goto(`/area/${roomA.slug}`)
    const shelf = visitor.locator(`[data-shelf-id="${roomA.shelves.series}"]`)
    await expect(shelf).toBeVisible()
    await expect(shelf.locator(`a[href^="/obra/${work!.slug}?"]`).first()).toBeAttached()
    await expect(shelf.locator(`a[href^="/obra/${removed!.slug}?"]`)).toHaveCount(0)
    await visitorContext.close()
  })
})
