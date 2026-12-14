/**
 * Editor de plano del museo (spec `plan-editor.md`; P5.T6). En serie (`serial-plan`): guarda el
 * museo entero, que leen los demás specs. Al terminar, el museo vuelve a ser el provisorio
 * (`hall.museum = null`).
 */

import { expect, test, type Page } from '@playwright/test'

import { adminApi, type AdminApi } from '../helpers/e2e-api'
import { login } from '../helpers/login'
import { cleanupTestUser, editPlanUser, seedTestUser } from '../helpers/seedUser'
import { WORLD } from '../helpers/world-slugs'

let admin: AdminApi

const editorRegion = (page: Page) => page.getByRole('region', { name: 'Editor del museo' })
const saveButton = (page: Page) => editorRegion(page).locator('[data-save]')

async function openEditor(page: Page) {
  await login({ page, user: editPlanUser })
  await page.goto(`/editar/entrar?a=${encodeURIComponent('/museo')}`)
  await expect(page).toHaveURL(/\/museo$/)
  await page.getByRole('button', { name: 'Editar el museo' }).click()
  await expect(editorRegion(page)).toBeVisible()
}

test.beforeAll(async ({ baseURL }) => {
  await seedTestUser(editPlanUser)
  admin = await adminApi(baseURL!)
})

test.afterAll(async () => {
  // el museo vuelve a ser el provisorio
  await admin.post('/api/globals/hall', { museum: null })
  await admin.dispose()
  await cleanupTestUser(editPlanUser)
})

test('AC-pe-15 D-15: at 900 px /museo in edit mode says "Editá desde una computadora" and does not open the editor', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 800 })
  await login({ page, user: editPlanUser })
  await page.goto(`/editar/entrar?a=${encodeURIComponent('/museo')}`)
  await expect(page.locator('[data-museum-bar]')).toContainText('Editá desde una computadora')
  await expect(page.getByRole('button', { name: 'Editar el museo' })).toHaveCount(0)
})

test('AC-pe-11: remove a door, hang it again from the library on another wall, save → the visitor sees it there', async ({
  page,
  browser,
}) => {
  const before = await admin.get<{ layoutVersion?: number }>('/api/globals/hall?depth=0')
  await openEditor(page)
  const region = editorRegion(page)

  // la puerta de Pintura, desde la Lista (teclado: AC-pe-13)
  const door = region.locator('[data-tree-fixture]').filter({ hasText: 'Pintura' }).first()
  await door.click()
  await region.getByRole('button', { name: 'Quitar (vuelve a la biblioteca)' }).click()
  await expect(region.getByText('Quitado')).toBeVisible()

  // vuelve a la biblioteca: "Agregar a la pared…"
  await region.locator(`[data-library-door="${WORLD.areas.pintura}"] button`).click()
  const dialog = page.locator('[data-place-dialog]')
  await expect(dialog).toBeVisible()
  const options = await dialog.locator('select').first().locator('option').allTextContents()
  // la primera pared donde entra sin problemas
  let placed = false
  for (const label of options) {
    if (!(await dialog.isVisible())) {
      await region.locator(`[data-library-door="${WORLD.areas.pintura}"] button`).click()
    }
    await dialog.locator('select').first().selectOption({ label })
    await dialog.getByRole('button', { name: 'Ubicar' }).click()
    if (await saveButton(page).isEnabled()) {
      placed = true
      break
    }
    await region.getByRole('button', { name: 'Deshacer' }).click()
  }
  expect(placed, 'alguna pared libre para la puerta').toBe(true)

  await saveButton(page).click()
  await expect(region.locator('[data-editor-live]')).toContainText('Guardado')

  const after = await admin.get<{
    layoutVersion?: number
    museum?: { fixtures: Array<{ kind: string; target?: { area?: number } }> }
  }>('/api/globals/hall?depth=0')
  expect(after.layoutVersion).toBe((before.layoutVersion ?? 0) + 1)
  expect(after.museum?.fixtures.some((f) => f.kind === 'door')).toBe(true)

  // como visitante (sin la cookie de edición), la sala sigue en el plano del museo
  const visitor = await browser.newPage()
  await visitor.goto('/museo')
  await expect(visitor.locator(`a[href="/area/${WORLD.areas.pintura}"]`).first()).toBeAttached()
  await visitor.close()
})

test('AC-pe-14: with unsaved changes, reloading reopens the editor and offers "Recuperar"', async ({
  page,
}) => {
  await openEditor(page)
  const region = editorRegion(page)
  await region.locator('[data-library="node"]').click()
  await expect(region.getByText(/Cruce agregado/)).toBeVisible()
  // el borrador se escribe ~500 ms después
  await page.waitForTimeout(800)
  page.once('dialog', (d) => void d.accept())
  await page.reload()
  await expect(editorRegion(page)).toBeVisible()
  const offer = editorRegion(page).locator('[data-draft-offer]')
  await expect(offer).toBeVisible()
  await offer.getByRole('button', { name: 'Recuperar' }).click()
  await expect(saveButton(page)).toBeVisible()
  await expect(editorRegion(page)).toHaveAttribute('data-dirty', 'true')
})

test("AC-pe-12: A-44' two tabs edit the museum; the second one to save gets the conflict dialog", async ({
  page,
  context,
}) => {
  await openEditor(page)
  // la otra pestaña (misma sesión y Draft Mode): el editor abierto queda en la URL
  const second = await context.newPage()
  await second.goto('/museo?editor=plano')
  await expect(editorRegion(second)).toBeVisible()

  const renameFirstHall = async (p: Page, name: string) => {
    const region = editorRegion(p)
    await region.locator('[data-tree-edge]').first().click()
    const input = region.locator('[data-inspector="edge"]').getByLabel('Nombre')
    await input.fill(name)
    await input.press('Enter')
    await expect(saveButton(p)).toBeEnabled()
    await saveButton(p).click()
  }

  await renameFirstHall(page, 'Pasillo de la primera pestaña')
  await expect(editorRegion(page).locator('[data-editor-live]')).toContainText('Guardado')
  await renameFirstHall(second, 'Pasillo de la segunda pestaña')
  await expect(second.locator('[data-museum-conflict]')).toBeVisible()
  await second.close()
})

test('AC-mv-15: in edit mode the plan of /museo marks the door of a closed room as "no publicado"', async ({
  page,
  browser,
}) => {
  // el museo provisorio solo tiene puertas de salas activas: una puerta del museo guardado (por
  // los tests de arriba) pasa a llevar a la sala cerrada
  const hall = await admin.get<{
    museum: { fixtures: Array<{ kind: string; target?: Record<string, unknown> }> } | null
  }>('/api/globals/hall?depth=0')
  const closed = await admin.get<{ docs: Array<{ id: number }> }>(
    `/api/areas?where[slug][equals]=${WORLD.areas.closed}&depth=0`,
  )
  expect(hall.museum, 'los tests de arriba guardan el museo').toBeTruthy()
  const museum = structuredClone(hall.museum!)
  const door = museum.fixtures.find((x) => x.kind === 'door' && x.target && 'area' in x.target)!
  door.target = { area: closed.docs[0]!.id }
  await admin.post('/api/globals/hall', { museum })

  await login({ page, user: editPlanUser })
  await page.goto(`/editar/entrar?a=${encodeURIComponent('/museo')}`)
  await expect(page).toHaveURL(/\/museo$/)
  const plan = page.locator('[data-museum-plan]')
  await expect(plan).toBeAttached()
  await expect(plan.getByText('no publicado').first()).toBeAttached()
  // el visitante no la ve
  const visitor = await browser.newPage()
  await visitor.goto('/museo')
  await expect(visitor.locator('[data-museum-plan]')).toBeAttached()
  await expect(visitor.locator('[data-museum-plan]').getByText('no publicado')).toHaveCount(0)
  await expect(visitor.locator(`a[href="/area/${WORLD.areas.closed}"]`)).toHaveCount(0)
  await visitor.close()
})

test('AC-pe-17: selecting a door in the plan aims the 3D preview at it; a click there selects it back', async ({
  page,
}) => {
  // movimiento reducido: la cámara salta sin animación
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openEditor(page)
  const region = editorRegion(page)
  const door = region.locator('[data-tree-fixture]').filter({ hasText: 'Pintura' }).first()
  await door.click()
  await expect(region.locator('[data-inspector="door"]')).toBeVisible()
  const canvas = page.locator('[data-editor-preview] [data-museum-view][data-ready="true"] canvas')
  await expect(canvas).toBeVisible({ timeout: 15_000 })
  await page.keyboard.press('Escape')
  await expect(region.locator('[data-inspector="door"]')).toHaveCount(0)
  // la puerta quedó en el centro de la vista; los botones de caminar la tapan, así que el clic va
  // directo al lienzo (los mismos eventos de puntero que escucha la vista)
  await canvas.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }
    const opts = { ...at, bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true }
    el.dispatchEvent(new PointerEvent('pointerdown', opts))
    el.dispatchEvent(new PointerEvent('pointerup', opts))
  })
  await expect(region.locator('[data-inspector="door"]')).toBeVisible()
})
