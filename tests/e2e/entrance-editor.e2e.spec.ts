/**
 * Editor de la escena de la entrada (spec `entrance-editor.md`; P5.T10). En serie
 * (`serial-entrance`): guarda la escena de `/`, que leen los demás specs. Al terminar, la entrada
 * vuelve a lo que tenía.
 */

import { expect, test, type Page } from '@playwright/test'

import { adminApi, type AdminApi } from '../helpers/e2e-api'
import { login } from '../helpers/login'
import { cleanupTestUser, editEntranceUser, seedTestUser } from '../helpers/seedUser'
import { WORLD } from '../helpers/world-slugs'

let admin: AdminApi
let original: Record<string, unknown>

const region = (page: Page) => page.getByRole('region', { name: 'Editor de la entrada' })
const saveButton = (page: Page) => region(page).locator('[data-save]')
const inspector = (page: Page) => region(page).locator('[data-inspector="object"]')

async function openEditor(page: Page) {
  await login({ page, user: editEntranceUser })
  await page.goto(`/editar/entrar?a=${encodeURIComponent('/')}`)
  await expect(region(page)).toBeVisible()
}

/** La puerta del museo, desde el panel de capas (la lista accesible). */
async function selectDoor(page: Page) {
  await region(page).locator('[data-entrance-item]').filter({ hasText: '→ /' }).first().click()
  await expect(inspector(page)).toBeVisible()
}

async function setNumber(page: Page, label: string, value: string) {
  const input = inspector(page).getByLabel(label)
  await input.fill(value)
  await input.press('Enter')
}

test.beforeAll(async ({ baseURL }) => {
  await seedTestUser(editEntranceUser)
  admin = await adminApi(baseURL!)
  original = await admin.get<Record<string, unknown>>('/api/globals/entrance?depth=0')
})

test.afterAll(async () => {
  // la entrada vuelve a lo que tenía (sin ids de filas: Payload los rehace)
  const strip = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(strip)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.entries(v as Record<string, unknown>)
              .filter(([k]) => k !== 'id')
              .map(([k, x]) => [k, strip(x)]),
          )
        : v
  await admin.post('/api/globals/entrance', {
    scene: strip(original.scene),
    mascotSpots: strip(original.mascotSpots),
    mascotEnabled: original.mascotEnabled,
  })
  await admin.dispose()
  await cleanupTestUser(editEntranceUser)
})

test('AC-ee-13 D-15: at 900 px / in edit mode says "Editá desde una computadora" and does not open the editor', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 800 })
  await login({ page, user: editEntranceUser })
  await page.goto(`/editar/entrar?a=${encodeURIComponent('/')}`)
  await expect(page.locator('[data-entrance-bar]')).toContainText('Editá desde una computadora')
  await expect(region(page)).toHaveCount(0)
})

test('AC-ee-11: clicks on the scene do not navigate; "Ver como visitante" hides panels and handles', async ({
  page,
}) => {
  await openEditor(page)
  // el lienzo decide qué se tocó (los objetos no reciben el puntero): clic en el centro del objeto
  const door = region(page).locator('[data-entrance-object]').last()
  const box = (await door.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(region(page).locator('[data-inspector="object"]')).toBeVisible()
  await expect(region(page).locator('[data-resize-handle]')).toHaveCount(1)
  await expect(page).toHaveURL(/\/$/)
  await region(page).getByRole('button', { name: 'Ver como visitante' }).click()
  await expect(region(page).locator('[data-layers-panel]')).toHaveCount(0)
  await expect(region(page).locator('[data-resize-handle]')).toHaveCount(0)
  await expect(region(page).locator('[data-entrance-canvas] a')).toHaveCount(0)
})

test('AC-ee-09 AC-ee-10 AC-ee-08: move and enlarge the museum door, link it to a room, save → the visitor sees it', async ({
  page,
  browser,
}) => {
  await openEditor(page)
  await selectDoor(page)

  // AC-ee-10: un link externo es un error: Guardar se deshabilita y el panel lo lista
  await inspector(page).locator('[data-link-select]').selectOption('__other__')
  const text = inspector(page).locator('[data-link-text]')
  await text.fill('https://otro.sitio')
  await text.press('Enter')
  await expect(region(page).locator('[data-issue="ES-03"]')).toBeVisible()
  await expect(saveButton(page)).toBeDisabled()

  // corregirlo lo habilita: lleva a una sala
  await inspector(page).locator('[data-link-select]').selectOption(`/area/${WORLD.areas.pintura}`)
  await expect(region(page).locator('[data-issue="ES-03"]')).toHaveCount(0)
  await setNumber(page, 'X (%)', '20')
  await setNumber(page, 'Ancho (%)', '18')
  await expect(region(page).locator('[data-editor-live]')).toContainText('x 20 %')
  await expect(saveButton(page)).toBeEnabled()
  await saveButton(page).click()
  await expect(region(page).locator('[data-editor-live]')).toContainText('Guardado')

  // el visitante (otra sesión, sin modo edición) ve la puerta en su lugar nuevo, con su link
  const visitor = await browser.newContext()
  const p = await visitor.newPage()
  await p.goto('/')
  const link = p.locator(`a[href="/area/${WORLD.areas.pintura}"]`).first()
  await expect(link).toBeVisible()
  const style = await link.locator('xpath=..').getAttribute('style')
  expect(style).toMatch(/left:\s*20%/)
  expect(style).toMatch(/width:\s*18%/)
  await visitor.close()
})

test('AC-ee-13: reloading with changes offers to recover the local draft', async ({ page }) => {
  await openEditor(page)
  await region(page).getByLabel('Bichito en la entrada').click()
  await expect(region(page)).toHaveAttribute('data-dirty', '')
  // el borrador se escribe con ~500 ms de retardo
  await page.waitForTimeout(900)
  page.on('dialog', (d) => void d.accept())
  await page.reload()
  const offer = region(page).locator('[data-draft-offer]')
  await expect(offer).toBeVisible()
  await offer.getByRole('button', { name: 'Recuperar' }).click()
  await expect(region(page)).toHaveAttribute('data-dirty', '')
  await region(page).getByRole('button', { name: 'Descartar' }).first().click()
  await expect(region(page)).not.toHaveAttribute('data-dirty', '')
})

test('AC-ee-14: hiding spots added at the entrance are saved', async ({ page }) => {
  const before = await admin.get<{ mascotSpots?: unknown[] }>('/api/globals/entrance?depth=0')
  await openEditor(page)
  await region(page)
    .getByRole('button', { name: /^Escondites/ })
    .click()
  const canvas = region(page).locator('[data-entrance-canvas=""]')
  const box = (await canvas.boundingBox())!
  await page.mouse.click(box.x + box.width * 0.1, box.y + box.height * 0.2)
  await expect(region(page).locator('[data-entrance-spot]')).toHaveCount(
    (before.mascotSpots?.length ?? 0) + 1,
  )
  await region(page).locator('[data-inspector="spot"] select').selectOption('right')
  await saveButton(page).click()
  await expect(region(page).locator('[data-editor-live]')).toContainText('Guardado')
  const after = await admin.get<{ mascotSpots?: Array<{ side: string }> }>(
    '/api/globals/entrance?depth=0',
  )
  expect(after.mascotSpots).toHaveLength((before.mascotSpots?.length ?? 0) + 1)
  expect(after.mascotSpots!.at(-1)!.side).toBe('right')
})
