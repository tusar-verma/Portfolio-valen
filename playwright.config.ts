import { defineConfig, devices } from '@playwright/test'
import 'dotenv/config'

const PORT = 3000
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`

// Q-01: one desktop and one mobile project (mobile checks D-02 pan / D-03 one column).
export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['github']] : 'html',
  use: { baseURL, trace: 'on-first-retry' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: 'chromium' } },
    // Admin/edit mode is desktop-only (D-15); also avoids parallel seeding races.
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testIgnore: /admin\.e2e/ },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        // CI runs against a production build; locally reuse `pnpm dev` if it is running.
        command: process.env.CI ? 'pnpm build && pnpm start' : 'pnpm dev',
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 300_000,
      },
})
