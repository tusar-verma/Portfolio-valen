/** Helper de Playwright: inicia sesión en `/admin/login`. */

import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'

export interface LoginOptions {
  page: Page
  user: {
    email: string
    password: string
  }
}

/**
 * Logs the user into the admin panel via the login page.
 */
export async function login({ page, user }: LoginOptions): Promise<void> {
  // URLs relativas: usan el `baseURL` de Playwright (puerto de `E2E_PORT`)
  await page.goto('/admin/login')

  await page.fill('#field-email', user.email)
  await page.fill('#field-password', user.password)
  await page.click('button[type="submit"]')

  await page.waitForURL('**/admin')

  // Panel en espa�ol: el grupo "Museo" aparece en el tablero
  await expect(page.getByRole('heading', { name: 'Museo', exact: true })).toBeVisible()
}
