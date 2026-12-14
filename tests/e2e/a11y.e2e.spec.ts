/**
 * Accesibilidad del museo público (AC-pub-11/12/13, AC-entrance-08, AC-theme-13). Corre EN SERIE
 * (cambia el tema global para recorrer los tres presets) y deja el tema en Clásico.
 */
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

import { adminApi, gotoWithTheme, settled, type AdminApi } from '../helpers/e2e-api'
import { WORLD } from '../helpers/world-slugs'

const { works, series, siteTitle } = WORLD

const PAGES = [
  { name: 'entrada', url: '/' },
  { name: 'sala principal', url: '/museo' },
  { name: 'área', url: `/area/${WORLD.areas.pintura}` },
  { name: 'obra', url: `/obra/${works.gallery}` },
  { name: 'serie', url: `/serie/${series.colors}` },
  { name: 'depósito', url: '/deposito' },
]

let admin: AdminApi
test.beforeAll(async ({ baseURL }) => {
  admin = await adminApi(baseURL!)
})
test.afterAll(async () => {
  await admin.post('/api/globals/theme', { preset: 'clasico' })
  await admin.dispose()
})

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze()
  return results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)
}

test.describe('axe', () => {
  for (const preset of ['clasico', 'nocturno', 'bordo']) {
    test(`AC-pub-13: no serious or critical violations on the six pages with the ${preset} preset`, async ({
      page,
    }) => {
      test.setTimeout(180_000)
      await admin.post('/api/globals/theme', { preset })
      for (const p of PAGES) {
        await gotoWithTheme(page, p.url, preset)
        await settled(page)
        expect(await seriousViolations(page), `${p.name} (${preset})`).toEqual([])
      }
    })
  }

  test('AC-pub-13: the work page with arrows and the series back link are accessible too', async ({
    page,
  }) => {
    await admin.post('/api/globals/theme', { preset: 'clasico' })
    await gotoWithTheme(page, '/', 'clasico')
    await page.goto(`/obra/${works.paisaje}?serie=${series.colors}`)
    await expect(page.locator('[data-series-arrows]')).toBeVisible()
    expect(await seriousViolations(page)).toEqual([])
  })
})

test.describe('semantics and keyboard', () => {
  test('AC-entrance-08: the entrance has exactly one <h1> with the site title', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(siteTitle)
  })

  test('AC-pub-12: every page has a main landmark with id contenido and one h1', async ({
    page,
  }) => {
    for (const p of PAGES) {
      await page.goto(p.url)
      await expect(page.locator('main#contenido'), p.name).toHaveCount(1)
      await expect(page.getByRole('heading', { level: 1 }), p.name).toHaveCount(1)
    }
  })

  test('AC-pub-12 / AC-theme-13: Tab reaches every link in order with a visible focus ring in --ctx-link', async ({
    page,
  }) => {
    await page.goto('/museo')
    const links = await page.locator('a[href]').count()
    expect(links).toBeGreaterThanOrEqual(6) // salto, Museo, volver, 3 puertas (en el plano)
    const seen: string[] = []
    // además de los links, Tab pasa por los botones del recorrido 3D (museum-view.md)
    for (let i = 0; i < links + 30 && seen.length < links; i++) {
      await page.keyboard.press('Tab')
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement
        const style = getComputedStyle(el)
        const probe = document.createElement('span')
        probe.style.color = 'var(--ctx-link)'
        el.appendChild(probe)
        const link = getComputedStyle(probe).color
        probe.remove()
        return {
          href: el.getAttribute('href'),
          // los links del plano SVG de /museo dan `tagName` en minúsculas
          tag: el.tagName.toUpperCase(),
          outlineStyle: style.outlineStyle,
          outlineWidth: parseFloat(style.outlineWidth),
          outlineColor: style.outlineColor,
          link,
        }
      })
      expect(['A', 'BUTTON']).toContain(info.tag)
      expect(info.outlineStyle).toBe('solid')
      expect(info.outlineWidth).toBeGreaterThanOrEqual(3)
      if (info.tag !== 'A') continue
      expect(info.outlineColor).toBe(info.link)
      seen.push(info.href!)
    }
    expect(seen).toContain('#contenido')
    expect(seen).toContain('/deposito')
    expect(seen).toContain(`/area/${WORLD.areas.pintura}`)
  })

  test('AC-theme-13 / AC-pub-11: with reduced motion the motion variables are 0 and the animation shows its poster', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({ baseURL, reducedMotion: 'reduce' })
    const page = await context.newPage()
    await page.goto('/')
    const vars = await page.evaluate(() => {
      const s = getComputedStyle(document.documentElement)
      return ['--door-hover-scale', '--dur-fast', '--dur-base', '--scroll-gain'].map((v) =>
        parseFloat(s.getPropertyValue(v)),
      )
    })
    expect(vars).toEqual([1, 0, 0, 0])
    // las escenas están fijas siempre (ADR 0005)
    expect(
      await page.locator('[data-depth="2"]').evaluate((el) => getComputedStyle(el).transform),
    ).toBe('none')
    // el animado dibujado muestra el cuadro fijo (poster), no el archivo animado
    const art = page.locator(`[data-visual] picture img`).first()
    await expect(art).toBeAttached()
    await expect
      .poll(() => art.evaluate((img: HTMLImageElement) => img.currentSrc))
      .toMatch(/-poster[^/]*$/)
    await context.close()
  })

  test('AC-pub-11: without reduced motion the animation is the animated file itself', async ({
    page,
  }) => {
    await page.goto('/')
    const art = page.locator(`[data-visual] picture img`).first()
    await expect(art).toBeAttached()
    expect(await art.evaluate((img: HTMLImageElement) => img.currentSrc)).not.toMatch(/-poster/)
  })
})

test.describe('without JavaScript', () => {
  test('AC-pub-12: the museum can be walked with JavaScript turned off', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({ baseURL, javaScriptEnabled: false })
    const page = await context.newPage()
    await page.goto('/')
    await page.locator('a[href="/museo"]').first().click()
    await expect(page).toHaveURL(/\/museo$/)
    await page.locator(`a[href="/area/${WORLD.areas.pintura}"]`).first().click()
    await expect(page).toHaveURL(new RegExp(`/area/${WORLD.areas.pintura}$`))
    await page.locator(`a[data-work="${works.paisaje}"]`).first().click()
    await expect(page).toHaveURL(new RegExp(`/obra/${works.paisaje}$`))
    await page.getByRole('link', { name: 'Estudios de color' }).first().click()
    await expect(page).toHaveURL(new RegExp(`/serie/${series.colors}$`))
    await page.locator('li[data-work] a').first().click()
    await expect(page).toHaveURL(/\/obra\//)
    await page.goto('/museo')
    await page.locator('a[href="/deposito"]').first().click()
    await expect(page).toHaveURL(/\/deposito$/)
    // nada clickeable que no sea un link real
    expect(await page.locator('main [onclick], main [role="button"]').count()).toBe(0)
    await context.close()
  })
})
