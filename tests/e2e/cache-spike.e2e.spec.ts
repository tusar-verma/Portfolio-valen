import { test, expect, type Page } from '@playwright/test'
import { getPayload } from 'payload'
import config from '../../src/payload.config.js'

// AC-pub-17 (parte local) · spike P2.T0: guardar en el admin invalida la página cacheada con
// `'use cache'` + `cacheTag` (Cache Components). Pasa por el servidor en marcha (REST), porque la
// invalidación vive en su proceso.
const spikeUser = { name: 'Spike', email: 'spike-cache@payloadcms.com', password: 'test' }
const names = { before: 'E2E Spike Cache Sala', after: 'E2E Spike Cache Sala EDITADA' }
const SLUG = 'e2e-spike-cache-sala'

function assertTestDatabase(): void {
  if (!/\/[^/?]*_test(\?|$)/.test(process.env.DATABASE_URL ?? '')) {
    throw new Error('e2e: DATABASE_URL no apunta a una base de pruebas (*_test). Se cancela.')
  }
}

async function cleanup() {
  assertTestDatabase()
  const payload = await getPayload({ config })
  await payload.delete({
    collection: 'areas',
    where: { or: [{ name: { in: Object.values(names) } }, { slug: { equals: SLUG } }] },
  })
  await payload.delete({ collection: 'users', where: { email: { equals: spikeUser.email } } })
}

/** Recarga hasta que la página muestre el contenido de la sala (la primera visita puede dar el cascarón). */
async function readArea(page: Page, timeoutMs = 15_000) {
  const started = Date.now()
  for (;;) {
    await page.goto(`/prueba-cache/${SLUG}`)
    const name = page.getByTestId('area-name')
    if (await name.isVisible().catch(() => false)) {
      return {
        name: await name.innerText(),
        renderedAt: await page.getByTestId('rendered-at').innerText(),
      }
    }
    if (Date.now() - started > timeoutMs) throw new Error('la sala no apareció')
    await page.waitForTimeout(250)
  }
}

test.describe('Cache Components: invalidación por etiqueta', () => {
  let areaId: number

  test.beforeAll(async () => {
    await cleanup()
    const payload = await getPayload({ config })
    await payload.create({ collection: 'users', data: spikeUser })
    const area = await payload.create({
      collection: 'areas',
      data: { name: names.before, slug: SLUG, status: 'active' },
    })
    areaId = area.id
  })

  test.afterAll(cleanup)

  test('AC-pub-17: editing the area in the admin API refreshes the cached page', async ({
    page,
    request,
  }) => {
    const first = await readArea(page)
    expect(first.name).toBe(names.before)

    // Segunda visita: cacheada, misma marca de tiempo
    const second = await readArea(page)
    expect(second.renderedAt).toBe(first.renderedAt)

    const login = await request.post('/api/users/login', {
      data: { email: spikeUser.email, password: spikeUser.password },
    })
    expect(login.ok()).toBeTruthy()
    const { token } = await login.json()
    const patch = await request.patch(`/api/areas/${areaId}`, {
      headers: { Authorization: `JWT ${token}` },
      data: { name: names.after },
    })
    expect(patch.ok()).toBeTruthy()
    const savedAt = Date.now()

    let seen: { name: string; renderedAt: string } | undefined
    while (Date.now() - savedAt < 10_000) {
      await page.goto(`/prueba-cache/${SLUG}`)
      const name = page.getByTestId('area-name')
      if ((await name.isVisible().catch(() => false)) && (await name.innerText()) === names.after) {
        seen = { name: names.after, renderedAt: await page.getByTestId('rendered-at').innerText() }
        break
      }
      await page.waitForTimeout(200)
    }
    console.log(`[cache-spike] invalidation_visible_ms=${Date.now() - savedAt}`)
    expect(seen, 'el nombre nuevo debe verse en ≤ 10 s').toBeDefined()
    expect(seen!.renderedAt).not.toBe(first.renderedAt)
  })
})
