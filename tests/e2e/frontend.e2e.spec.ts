import { expect, test } from '@playwright/test'

test.describe('Frontend (placeholder, replaced in P2.T6)', () => {
  test('home page renders', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('h1')).toHaveText('Museo en construcción')
  })
})
