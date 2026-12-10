/**
 * Accesibilidad de los flujos de contenido (P4.T6; spec `content-flows.md`, AC-flow-43 y
 * "Accesibilidad"): axe sin violaciones serias con cada diálogo abierto y en modo ubicar; `Esc`
 * cierra y el foco vuelve a quien lo abrió; F-03 completo con el teclado. Escritorio (D-15), EN SERIE
 * (proyecto `serial-flow`: ubicar sube la versión del área y su hook invalida el hall).
 * Usuario `flowA11yUser` y una sala propia (deshabilitada: nada de esto lo ve el visitante).
 */

import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'

import { uid } from '../helpers/e2e-api'
import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import {
  banner,
  bar,
  deleteShelf,
  dialog,
  enterRoom,
  live,
  onShelf,
  selectedShelf,
} from '../helpers/flow'
import { login } from '../helpers/login'
import { cleanupTestUser, flowA11yUser, seedTestUser } from '../helpers/seedUser'

let room: EditRoom

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze()
  return results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)
}

/** Abre con `opener` (clic), pasa axe con `target` a la vista, `Esc` cierra y el foco vuelve. */
async function checkDialog(page: Page, name: string, opener: Locator, target: Locator) {
  await opener.focus()
  await page.keyboard.press('Enter')
  await expect(target).toBeVisible()
  expect(await seriousViolations(page), name).toEqual([])
  await page.keyboard.press('Escape')
  await expect(target).toHaveCount(0)
  await expect(opener, `${name}: el foco vuelve`).toBeFocused()
}

test.describe('flujos · accesibilidad (AC-flow-43)', () => {
  test.beforeAll(async () => {
    await seedTestUser(flowA11yUser)
  })

  test.beforeEach(async () => {
    room = await seedEditRoom(`e2e-flow-a11y-${uid()}`, 'E2E Sala accesible')
    // una obra sin ubicar para la bandeja y el modo ubicar
    await deleteShelf(room.shelves.work)
  })

  test.afterEach(async () => {
    await cleanupEditRoom(room.slug)
  })

  test.afterAll(async () => {
    await cleanupTestUser(flowA11yUser)
  })

  test('AC-flow-43: axe passes with each dialog open; Esc closes and focus returns to the opener', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await login({ page, user: flowA11yUser })
    await enterRoom(page, room.slug)
    const add = bar(page).getByRole('button', { name: 'Agregar…' })

    // menú de "+ acá" (vía "Agregar…")
    await checkDialog(page, 'menú', add, dialog(page, 'add-menu'))

    // WorkQuickForm y SeriesQuickForm (desde el menú; Esc cierra todo y vuelve a "Agregar…")
    for (const [option, marker] of [
      ['Obra nueva', 'work-quick-form'],
      ['Serie nueva', 'series-quick-form'],
    ] as const) {
      await add.focus()
      await page.keyboard.press('Enter')
      await dialog(page, 'add-menu').getByRole('button', { name: option }).click()
      const form = dialog(page, marker)
      await expect(form).toBeVisible()
      expect(await seriousViolations(page), option).toEqual([])
      await page.keyboard.press('Escape')
      await expect(form).toHaveCount(0)
    }

    // bandeja "Sin ubicar"
    const tray = bar(page).getByRole('button', { name: /^Sin ubicar/ })
    // la obra sin estante + las series publicadas sin estante en esta sala (todas las del mundo)
    await expect(tray).toHaveText(/^Sin ubicar \(\d+\)$/)
    await checkDialog(page, 'bandeja', tray, dialog(page, 'unplaced-tray'))

    // ArchiveDialog y "Obras de la serie…" desde el panel
    await onShelf(page, room.shelves.draftWork)
    const panel = page.locator(`[data-shelf-panel="${room.shelves.draftWork}"]`)
    await checkDialog(
      page,
      'archivar',
      panel.getByRole('button', { name: 'Archivar obra…' }),
      dialog(page, 'archive-dialog'),
    )
    await onShelf(page, room.shelves.series)
    const seriesPanel = page.locator(`[data-shelf-panel="${room.shelves.series}"]`)
    await checkDialog(
      page,
      'obras de la serie',
      seriesPanel.getByRole('button', { name: 'Obras de la serie…' }),
      dialog(page, 'series-works-editor'),
    )

    // "Tenés cambios sin guardar…" (decisión 12)
    await onShelf(page, room.shelves.series, 'ArrowDown', 'Escape')
    await checkDialog(page, 'cambios sin guardar', add, dialog(page, 'dirty-gate'))
  })

  test('AC-flow-43 F-03: placing mode passes axe and is done with the keyboard only (tray → Ubicar → Primer lugar libre)', async ({
    page,
  }) => {
    await login({ page, user: flowA11yUser })
    await enterRoom(page, room.slug)
    await bar(page)
      .getByRole('button', { name: /^Sin ubicar/ })
      .focus()
    await page.keyboard.press('Enter')
    const tray = dialog(page, 'unplaced-tray')
    const ubicar = tray.getByRole('button', { name: `Ubicar «${room.titles.work}»` })
    await expect(ubicar).toBeVisible()
    // con el teclado hasta el botón
    for (let i = 0; i < 20; i++) {
      if (await ubicar.evaluate((el) => el === document.activeElement)) break
      await page.keyboard.press('Tab')
    }
    await expect(ubicar).toBeFocused()
    await page.keyboard.press('Enter')

    await expect(banner(page)).toContainText(`Elegí dónde va «${room.titles.work}»`)
    expect(await seriousViolations(page), 'modo ubicar').toEqual([])
    // Esc sale sin escribir nada
    await page.keyboard.press('Escape')
    await expect(banner(page)).toHaveCount(0)

    await bar(page)
      .getByRole('button', { name: /^Sin ubicar/ })
      .focus()
    await page.keyboard.press('Enter')
    await tray.getByRole('button', { name: `Ubicar «${room.titles.work}»` }).focus()
    await page.keyboard.press('Enter')
    await banner(page).getByRole('button', { name: 'Primer lugar libre' }).focus()
    await page.keyboard.press('Enter')
    await expect(live(page)).toContainText(`Ubicaste «${room.titles.work}».`)
    await expect(selectedShelf(page)).toHaveAttribute('aria-label', new RegExp(room.titles.work))
  })
})
