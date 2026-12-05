/** Imagen para redes de una obra (AC-pub-16): JPEG 1200×630 con la obra entera sobre la pared. */
import { expect, test } from '@playwright/test'
import sharp from 'sharp'

import { WORLD } from '../helpers/world-slugs'

test.describe('opengraph-image', () => {
  test('AC-pub-16: the work page advertises a JPEG of 1200×630 with the whole artwork on the wall color', async ({
    page,
  }) => {
    await page.goto(`/obra/${WORLD.works.gallery}`)
    const og = await page.locator('meta[property="og:image"]').getAttribute('content')
    expect(og).toContain('/obra/obra-con-galeria/opengraph-image')
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200')
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630')

    const res = await page.request.get(new URL(og!).pathname + new URL(og!).search)
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toBe('image/jpeg')
    const body = await res.body()
    expect([body[0], body[1]]).toEqual([0xff, 0xd8]) // marca JPEG

    const meta = await sharp(body).metadata()
    expect(meta).toMatchObject({ format: 'jpeg', width: 1200, height: 630 })

    // La obra de la semilla es vertical: contenida, deja franjas de pared a los lados y no se recorta.
    const { data, info } = await sharp(body).raw().toBuffer({ resolveWithObject: true })
    const px = (x: number, y: number) =>
      [0, 1, 2].map((c) => data[(y * info.width + x) * info.channels + c])
    const wall = [0xef, 0xe6, 0xd6] // --color-wall de Clásico
    for (const [x, y] of [
      [3, 3],
      [1196, 3],
      [3, 626],
      [1196, 626],
      [30, 315],
    ]) {
      px(x, y).forEach((v, c) => expect(Math.abs(v - wall[c]), `pixel ${x},${y}`).toBeLessThan(8))
    }
    // y la obra está en el centro (no es el color de la pared)
    const center = px(600, 315)
    expect(center.some((v, c) => Math.abs(v - wall[c]) > 12)).toBe(true)
  })

  test('AC-pub-16: an unknown work has no image (404)', async ({ page }) => {
    await expect
      .poll(async () => (await page.request.get('/obra/no-existe/opengraph-image')).status(), {
        timeout: 20_000,
      })
      .toBe(404)
  })
})
