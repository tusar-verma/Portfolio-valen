/**
 * Draft Mode (A-41', A-50; AC-edit-08 y AC-pub-19). Con la cookie de Draft Mode y sesión la sala se
 * dibuja en vivo (sin caché, con el contenido sin publicar y su badge); el visitante, o la cookie
 * sin sesión, ven la sala pública cacheada sin nada de más. Solo escritorio; usuario propio
 * (`editDraftUser`) y sala activa propia por test (la caché pública de uno no se cruza con la de
 * otro).
 */

import { expect, test, type Page } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { writeOpts } from '../../scripts/seed/seed-lib'
import { uid } from '../helpers/e2e-api'
import { cleanupEditRoom, seedEditRoom, type EditRoom } from '../helpers/edit-room'
import { login } from '../helpers/login'
import { cleanupTestUser, editDraftUser, seedTestUser } from '../helpers/seedUser'

let room: EditRoom
const roomPath = () => `/area/${room.slug}`
const heading = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true })

async function enter(page: Page) {
  await page.goto(`/editar/entrar?a=${encodeURIComponent(roomPath())}`)
  await expect(page).toHaveURL(new RegExp(`${roomPath()}$`))
  await expect(page.locator('[data-grid-editor]')).toBeVisible()
}

test.describe('draft mode', () => {
  test.beforeAll(async () => {
    await seedTestUser(editDraftUser)
  })

  test.beforeEach(async () => {
    room = await seedEditRoom(`e2e-borrador-${uid()}`, 'E2E Sala borrador', { status: 'active' })
  })

  test.afterEach(async () => {
    await cleanupEditRoom(room.slug)
  })

  test.afterAll(async () => {
    await cleanupTestUser(editDraftUser)
  })

  test('AC-edit-08 AC-pub-19: Draft Mode renders live (no-store); a change without revalidation shows only in edit mode', async ({
    page,
    browser,
  }) => {
    // el visitante ya vio la sala: queda en la caché pública
    const visitorContext = await browser.newContext()
    const visitor = await visitorContext.newPage()
    await visitor.goto(roomPath())
    await expect(heading(visitor, room.name)).toBeVisible()

    // un cambio por la Local API SIN invalidar (`disableRevalidate`)
    const renamed = `${room.name} (renombrada)`
    const payload = await getPayload({ config })
    await payload.update({
      collection: 'areas',
      id: room.areaId,
      data: { name: renamed },
      ...writeOpts(),
    })

    await login({ page, user: editDraftUser })
    const res = await page.goto(`/editar/entrar?a=${encodeURIComponent(roomPath())}`)
    // Draft Mode: sin caché compartida
    expect(res?.headers()['cache-control'] ?? '').toMatch(/no-store/)
    expect(res?.headers()['cache-control'] ?? '').toMatch(/private|no-cache/)
    await expect(page.locator('[data-grid-editor]')).toBeVisible()
    await expect(heading(page, renamed)).toBeVisible()

    // la otra sesión (visitante) sigue con la versión cacheada, y la respuesta es cacheable
    await visitor.reload()
    await expect(heading(visitor, room.name)).toBeVisible()
    await expect(heading(visitor, renamed)).toHaveCount(0)
    const visitorRes = await visitor.request.get(roomPath())
    expect(visitorRes.headers()['cache-control'] ?? '').not.toMatch(/no-store/)
    await visitorContext.close()
  })

  test('AC-pub-19 R-16: a draft work is shown (with its badge) only to the editor in edit mode; visitors and a cookie without session see nothing extra', async ({
    page,
    browser,
    context,
  }) => {
    const draftShelf = `[data-shelf-id="${room.shelves.draftWork}"]`

    // visitante: la obra en borrador no aparece
    const visitorContext = await browser.newContext()
    const visitor = await visitorContext.newPage()
    await visitor.goto(roomPath())
    await expect(visitor.locator(`[data-shelf-id="${room.shelves.series}"]`)).toBeVisible()
    await expect(visitor.locator(draftShelf)).toHaveCount(0)
    await expect(visitor.locator('[data-status-badge]')).toHaveCount(0)
    await visitorContext.close()

    // editora en modo edición: la ve, con el badge "Borrador"
    await login({ page, user: editDraftUser })
    await enter(page)
    const shelf = page.locator(`[data-edit-shelf="${room.shelves.draftWork}"]`)
    await expect(shelf).toBeVisible()
    await expect(shelf.locator('[data-status-badge]', { hasText: 'Borrador' })).toBeVisible()

    // A-50: la cookie de Draft Mode sin sesión de Payload no suma nada
    await context.clearCookies({ name: 'payload-token' })
    await page.reload()
    await expect(page.getByText('Tu sesión venció')).toBeVisible()
    await expect(page.locator('[data-edit-shelf]')).toHaveCount(0)
    await expect(page.locator(draftShelf)).toHaveCount(0)
    await expect(page.locator('[data-status-badge]')).toHaveCount(0)
  })
})
