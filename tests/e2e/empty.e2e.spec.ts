/**
 * Estados vacíos y apagados (AC-entrance-03, AC-hall-08, AC-storage-03). Corre EN SERIE: vacía la
 * escena de la entrada, deshabilita las áreas y apaga el depósito por la API autenticada (con la
 * revalidación real) y lo restaura al terminar.
 */
import { expect, test } from '@playwright/test'

import { adminApi, eventually, type AdminApi } from '../helpers/e2e-api'
import { WORLD } from '../helpers/world-slugs'

let admin: AdminApi
test.beforeAll(async ({ baseURL }) => {
  admin = await adminApi(baseURL!)
})
test.afterAll(async () => {
  await admin.dispose()
})

test.describe('empty states', () => {
  test('AC-entrance-03: with an empty entrance the page shows the site title and a link to /museo', async ({
    page,
  }) => {
    const before = await admin.get<{ scene: unknown }>('/api/globals/entrance?depth=0')
    try {
      await admin.post('/api/globals/entrance', { scene: { aspect: '16/9', layers: [] } })
      await eventually(page, '/', (html) => html.includes('Entrar al museo'), 'entrada vacía')
      await page.goto('/')
      await expect(page.getByRole('heading', { level: 1, name: WORLD.siteTitle })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Entrar al museo' })).toHaveAttribute(
        'href',
        '/museo',
      )
      await expect(page.locator('[data-scene]')).toHaveCount(0)
    } finally {
      await admin.post('/api/globals/entrance', { scene: before.scene })
      await eventually(page, '/', (html) => !html.includes('Entrar al museo'), 'entrada restaurada')
    }
  })

  test('AC-hall-08 / AC-storage-03: with no active areas and no storage the hall says it is being built and /deposito is 404', async ({
    page,
  }) => {
    const areas = await admin.get<{ docs: Array<{ id: number }> }>(
      '/api/areas?where[status][equals]=active&limit=50&depth=0',
    )
    const ids = areas.docs.map((a) => a.id)
    expect(ids.length).toBeGreaterThanOrEqual(2)
    try {
      for (const id of ids) await admin.patch(`/api/areas/${id}`, { status: 'disabled' })
      await admin.post('/api/globals/storage', { enabled: false })
      await eventually(
        page,
        '/museo',
        (html) => html.includes('El museo se está armando'),
        'sala principal vacía',
      )
      await page.goto('/museo')
      await expect(page.getByText('El museo se está armando. Volvé pronto.')).toBeVisible()
      await expect(page.locator('a[href^="/area/"]')).toHaveCount(0)
      await expect(page.getByRole('link', { name: 'Volver a la entrada' })).toHaveAttribute(
        'href',
        '/',
      )
      // depósito apagado: 404
      await eventually(page, '/deposito', (_html, status) => status === 404, 'depósito apagado')
    } finally {
      for (const id of ids) await admin.patch(`/api/areas/${id}`, { status: 'active' })
      await admin.post('/api/globals/storage', { enabled: true })
      await eventually(
        page,
        '/museo',
        (html) => !html.includes('El museo se está armando'),
        'sala principal restaurada',
      )
      await eventually(page, '/deposito', (_html, status) => status === 200, 'depósito restaurado')
    }
  })

  test('AC-area-01: a disabled area gives 404 and enabling it brings the room back', async ({
    page,
  }) => {
    const pintura = (
      await admin.get<{ docs: Array<{ id: number }> }>(
        `/api/areas?where[slug][equals]=${WORLD.areas.pintura}&limit=1&depth=0`,
      )
    ).docs[0].id
    const url = `/area/${WORLD.areas.pintura}`
    try {
      await admin.patch(`/api/areas/${pintura}`, { status: 'disabled' })
      await eventually(page, url, (_h, status) => status === 404, 'área deshabilitada')
    } finally {
      await admin.patch(`/api/areas/${pintura}`, { status: 'active' })
      await eventually(page, url, (_h, status) => status === 200, 'área restaurada')
    }
  })
})
