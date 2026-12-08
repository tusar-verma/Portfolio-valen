/**
 * Entrar y salir del modo edición (A-41', A-50; spec `edit-mode.md`, AC-edit-01 y AC-edit-03).
 * Solo escritorio (D-15). Usa su propio usuario (`editUser`) para no pisarse con `admin.e2e`.
 */

import { expect, test, type BrowserContext, type Page } from '@playwright/test'

import { login } from '../helpers/login'
import { cleanupTestUser, editUser, seedTestUser } from '../helpers/seedUser'
import { WORLD } from '../helpers/world-slugs'

const DRAFT_COOKIE = '__prerender_bypass'
const areaPath = `/area/${WORLD.areas.pintura}`

async function draftCookie(context: BrowserContext) {
  return (await context.cookies()).find((c) => c.name === DRAFT_COOKIE && c.value !== '')
}

/** Envía el formulario de "Salir" como lo hará la barra de edición (POST, campo `a`). */
async function submitExit(page: Page, returnPath: string) {
  await page.evaluate((a) => {
    const form = document.createElement('form')
    form.method = 'post'
    form.action = '/editar/salir'
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = 'a'
    input.value = a
    form.append(input)
    document.body.append(form)
    form.submit()
  }, returnPath)
}

test.describe('edit mode · entrar y salir', () => {
  test.beforeAll(async () => {
    await seedTestUser(editUser)
  })

  test.afterAll(async () => {
    await cleanupTestUser(editUser)
  })

  test('AC-edit-01: without a session, /editar/entrar sets nothing and redirects to the admin login with the way back', async ({
    page,
    context,
  }) => {
    const res = await page.request.get(`/editar/entrar?a=${encodeURIComponent(areaPath)}`, {
      maxRedirects: 0,
    })
    expect(res.status()).toBe(307)
    const location = new URL(res.headers()['location'] ?? '', 'http://x')
    expect(location.pathname).toBe('/admin/login')
    expect(location.searchParams.get('redirect')).toBe(
      `/editar/entrar?a=${encodeURIComponent(areaPath)}`,
    )
    expect(res.headers()['set-cookie'] ?? '').not.toContain(DRAFT_COOKIE)

    await page.goto(`/editar/entrar?a=${encodeURIComponent(areaPath)}`)
    await expect(page).toHaveURL(/\/admin\/login\?redirect=/)
    expect(await draftCookie(context)).toBeUndefined()
  })

  test('AC-edit-02: an outside return path is not followed (open redirect)', async ({ page }) => {
    const res = await page.request.get('/editar/entrar?a=https://evil.example/', {
      maxRedirects: 0,
    })
    const location = new URL(res.headers()['location'] ?? '', 'http://x')
    expect(location.pathname).toBe('/admin/login')
    expect(location.searchParams.get('redirect')).toBe('/editar/entrar?a=%2Fmuseo')
  })

  test.describe('with a session', () => {
    test.beforeEach(async ({ page }) => {
      await login({ page, user: editUser })
    })

    test('AC-edit-01: /editar/entrar enables Draft Mode and redirects to the page', async ({
      page,
      context,
    }) => {
      const res = await page.request.get(`/editar/entrar?a=${encodeURIComponent(areaPath)}`, {
        maxRedirects: 0,
      })
      expect(res.status()).toBe(307)
      expect(res.headers()['location']).toBe(areaPath)
      expect(res.headers()['set-cookie'] ?? '').toContain(DRAFT_COOKIE)

      await context.clearCookies({ name: DRAFT_COOKIE })
      await page.goto(`/editar/entrar?a=${encodeURIComponent(areaPath)}`)
      await expect(page).toHaveURL(new RegExp(`${areaPath}$`))
      expect(await draftCookie(context)).toBeDefined()
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    })

    test('AC-edit-03: GET /editar/salir does not disable Draft Mode', async ({ page, context }) => {
      await page.goto('/editar/entrar?a=%2Fmuseo')
      expect(await draftCookie(context)).toBeDefined()

      const res = await page.request.get('/editar/salir', { maxRedirects: 0 })
      expect(res.status()).toBe(405)
      expect(await draftCookie(context)).toBeDefined()
    })

    test('AC-edit-03: POST /editar/salir disables Draft Mode and goes back to the cacheable public page', async ({
      page,
      context,
    }) => {
      await page.goto(`/editar/entrar?a=${encodeURIComponent(areaPath)}`)
      expect(await draftCookie(context)).toBeDefined()

      const exitResponse = page.waitForResponse(
        (r) => new URL(r.url()).pathname === areaPath && r.request().method() === 'GET',
      )
      await submitExit(page, areaPath)
      await expect(page).toHaveURL(new RegExp(`${areaPath}$`))
      expect(await draftCookie(context)).toBeUndefined()

      // Sin Draft Mode, la página vuelve a salir de la caché (no `private, no-store`).
      const cacheControl = (await exitResponse).headers()['cache-control'] ?? ''
      expect(cacheControl).not.toContain('no-store')
      expect(cacheControl).not.toContain('private')
    })

    test('AC-edit-03: POST /editar/salir answers 303 to a safe path', async ({ page }) => {
      const res = await page.request.post('/editar/salir', {
        form: { a: '//evil.example' },
        maxRedirects: 0,
      })
      expect(res.status()).toBe(303)
      expect(res.headers()['location']).toBe('/museo')
    })
  })

  test('AC-edit-01: logging in from the redirect lands in edit mode on the page', async ({
    page,
    context,
  }) => {
    await page.goto(`/editar/entrar?a=${encodeURIComponent(areaPath)}`)
    await expect(page).toHaveURL(/\/admin\/login/)
    await page.fill('#field-email', editUser.email)
    await page.fill('#field-password', editUser.password)
    await page.click('button[type="submit"]')
    await expect(page).toHaveURL(new RegExp(`${areaPath}$`))
    expect(await draftCookie(context)).toBeDefined()
  })
})
