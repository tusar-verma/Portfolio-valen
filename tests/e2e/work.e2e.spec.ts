/** Detalle de obra: `?serie=` inválido, galería (D-13), miniaturas y pantalla completa (spec `page-work.md`). */
import { expect, test } from '@playwright/test'

import { settled } from '../helpers/e2e-api'
import { WORLD } from '../helpers/world-slugs'

const { works, series } = WORLD

test.describe('work page', () => {
  test('AC-work-05: an invalid ?serie= renders the same page, 200, without arrows', async ({
    page,
  }) => {
    for (const query of [
      '?serie=no-existe',
      `?serie=${series.draft}`, // no publicada
      `?serie=${series.noCover}`, // la obra no está en esa serie
    ]) {
      const res = await page.goto(`/obra/${works.paisaje}${query}`)
      expect(res!.status(), query).toBe(200)
      await expect(page.getByRole('heading', { level: 1, name: 'Paisaje en calma' })).toBeVisible()
      await settled(page)
      await expect(page.locator('[data-series-arrows]'), query).toHaveCount(0)
      await expect(page.locator('li[data-override-back]'), query).toHaveCount(0)
    }
    const plain = await page.goto(`/obra/${works.paisaje}`)
    expect(plain!.status()).toBe(200)
    await expect(page.locator('[data-series-arrows]')).toHaveCount(0)
  })

  test('AC-work-06: the gallery lists principal → detail → process, whatever the load order', async ({
    page,
  }) => {
    await page.goto(`/obra/${works.gallery}`)
    const thumbs = page.getByRole('list', { name: 'Imágenes de la obra' }).getByRole('link')
    await expect(thumbs).toHaveCount(3)
    const captions: string[] = []
    for (let i = 0; i < 3; i++) {
      await thumbs.nth(i).click()
      const figure = page.locator(`figure[data-image="${i + 1}"]`)
      await expect(figure).toBeVisible()
      captions.push((await figure.locator('figcaption span').first().innerText()).trim())
    }
    expect(captions).toEqual(['Vista general', 'Detalle de la esquina', 'Boceto del proceso'])
  })

  test('AC-work-12: a thumbnail swaps the big image without reloading', async ({ page }) => {
    await page.goto(`/obra/${works.gallery}`)
    await page.evaluate(() => ((window as unknown as { __marker: number }).__marker = 1))
    const thumbs = page.getByRole('list', { name: 'Imágenes de la obra' }).getByRole('link')
    await expect(page.locator('figure[data-image="1"]')).toBeVisible()
    await thumbs.nth(1).click()
    await expect(page.locator('figure[data-image="2"]')).toBeVisible()
    await expect(page.locator('figure[data-image="1"]')).toHaveCount(0)
    expect(page.url()).not.toContain('#')
    expect(await page.evaluate(() => (window as unknown as { __marker?: number }).__marker)).toBe(1)
    await expect(thumbs.nth(1)).toHaveAttribute('aria-current', 'true')
  })

  test('AC-work-13: the big image opens full screen with the detail size; Esc closes and returns focus', async ({
    page,
  }) => {
    await page.goto(`/obra/${works.gallery}`)
    const open = page.locator('a[data-full]')
    await open.focus()
    await page.keyboard.press('Enter')
    const dialog = page.locator('dialog[open]')
    await expect(dialog).toBeVisible()
    // un tamaño de Payload (`-{ancho}x{alto}.webp`), nunca el original
    await expect(dialog.locator('img')).toHaveAttribute('src', /-\d+x\d+\.webp$/)
    // contenida: no se recorta
    expect(await dialog.locator('img').evaluate((el) => getComputedStyle(el).objectFit)).toBe(
      'contain',
    )
    await page.keyboard.press('Escape')
    await expect(page.locator('dialog[open]')).toHaveCount(0)
    await expect(open).toBeFocused()
  })

  test('AC-work-14: the work shows technique, dimensions and date but no tags', async ({
    page,
  }) => {
    await page.goto(`/obra/${works.gallery}`)
    await expect(page.getByText('Mixta')).toBeVisible()
    await expect(page.getByText('80 × 60 cm')).toBeVisible()
    await expect(page.getByText('mayo de 2022')).toBeVisible()
    await expect(page.getByText(/etiquetas?/i)).toHaveCount(0)
  })

  test('A-25: every image has a non-empty alt', async ({ page }) => {
    await page.goto(`/obra/${works.gallery}`)
    const alts = await page
      .locator('figure img')
      .evaluateAll((els) => els.map((e) => e.getAttribute('alt')))
    expect(alts.length).toBeGreaterThan(0)
    expect(alts.every((a) => !!a && a.length > 0)).toBe(true)
  })
})

test.describe('work page without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('AC-work-12: without JS the thumbnails are #imagen-n links to every image', async ({
    page,
  }) => {
    await page.goto(`/obra/${works.gallery}`)
    const thumbs = page.getByRole('list', { name: 'Imágenes de la obra' }).getByRole('link')
    await expect(thumbs).toHaveCount(3)
    for (let i = 0; i < 3; i++) {
      await expect(thumbs.nth(i)).toHaveAttribute('href', `#imagen-${i + 1}`)
      await expect(page.locator(`#imagen-${i + 1}`)).toBeAttached()
    }
    // la grande es un link al archivo `detail`
    await expect(page.locator('a[data-full]').first()).toHaveAttribute('href', /-\d+x\d+\.webp$/)
  })
})
