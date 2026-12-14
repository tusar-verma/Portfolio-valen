/**
 * `/museo`: el recorrido 3D (spec `museum-view.md`, P5.T4). Usa el modo prueba (`?prueba`):
 * `window.__museum` y animaciones instantáneas. El mundo de prueba no guarda museo, así que se ve el
 * provisorio (`seedMuseum`): la entrada, un cruce en T, un pasillo al oeste y uno curvo.
 */
import { expect, test, type Page } from '@playwright/test'

import { WORLD } from '../helpers/world-slugs'

const { areas } = WORLD

interface Probe {
  pos: { edge: string; s: number; dir: number }
  level: number
  drawCalls: number
  textureBytes: number
  frames: number
  tier: string
  ready: boolean
}

const probe = (page: Page) =>
  page.evaluate(() => {
    const m = (window as unknown as { __museum: Probe }).__museum
    return {
      pos: m.pos,
      level: m.level,
      drawCalls: m.drawCalls,
      textureBytes: m.textureBytes,
      frames: m.frames,
      tier: m.tier,
      ready: m.ready,
    }
  })

async function open(page: Page, query = '') {
  await page.goto(`/museo?prueba${query}`)
  await page.waitForFunction(() => (window as unknown as { __museum?: Probe }).__museum?.ready)
  await expect(page.locator('[data-museum-mode="3d"]')).toBeVisible()
  await expect(page.locator('[data-museum-where]')).not.toBeEmpty()
}

test.describe('museum 3D', () => {
  test('AC-mv-04: the 3D gets ready and starts at the entry, looking at entry.facing', async ({
    page,
  }) => {
    await open(page)
    const p = await probe(page)
    expect(p.pos).toEqual({ edge: 'entrada', s: 0, dir: 1 })
    await expect(page.locator('[data-museum-where]')).toHaveText('Planta baja · Entrada')
    // el plano sigue en la página, oculto a la vista
    await expect(page.locator('[data-museum-plan]')).toHaveCount(1)
  })

  test('AC-mv-05: ↑ walks the edge, ↓ turns around, a crossing asks which way; ← chooses', async ({
    page,
  }) => {
    await open(page)
    await page.keyboard.press('ArrowUp')
    await expect.poll(async () => (await probe(page)).pos.s).toBe(450)
    await page.keyboard.press('ArrowDown')
    await expect.poll(async () => (await probe(page)).pos.dir).toBe(-1)
    await page.keyboard.press('ArrowDown')
    // paso a paso hasta el cruce en T: ahí se detiene (otro ↑ seguiría derecho)
    const choices = page.locator('[data-museum-choices] button')
    for (let i = 0; i < 10 && (await choices.count()) === 0; i++) {
      const before = (await probe(page)).pos.s
      await page.keyboard.press('ArrowUp')
      // cada paso termina en el cuadro siguiente: esperarlo antes de apretar otra vez
      await expect.poll(async () => (await probe(page)).pos.s).not.toBe(before)
    }
    expect((await probe(page)).pos.edge).toBe('entrada')
    await expect(choices).toHaveCount(2)
    await expect(choices.first()).toHaveText(/^←/)
    await expect(choices.nth(1)).toHaveText(/^↑/)
    await page.keyboard.press('ArrowLeft')
    await expect.poll(async () => (await probe(page)).pos.edge).toBe('pasillo-oeste')
  })

  test('AC-mv-06 AC-mv-07: "Llevame a…" stops in front of the door; "Entrar a" goes in and back returns there', async ({
    page,
  }) => {
    await open(page)
    await page.getByRole('button', { name: 'Plano y Llevame a…' }).click()
    const target = page.locator('[data-museum-panel] button', { hasText: 'Dibujo' })
    await target.click()
    const enter = page.getByRole('button', { name: 'Entrar a Dibujo' })
    await expect(enter).toBeVisible()
    const stop = (await probe(page)).pos
    await enter.click()
    await expect(page).toHaveURL(new RegExp(`/area/${areas.dibujo}$`))
    await page.goBack()
    await page.waitForFunction(() => (window as unknown as { __museum?: Probe }).__museum?.ready)
    await expect.poll(async () => (await probe(page)).pos).toEqual(stop)
    await expect(page.getByRole('button', { name: 'Entrar a Dibujo' })).toBeVisible()
  })

  test('AC-mv-08: ?desde=<slug> starts in front of its door; an unknown slug, at the entry', async ({
    page,
  }) => {
    await open(page, `&desde=${areas.pintura}`)
    await expect(page.getByRole('button', { name: 'Entrar a Pintura' })).toBeVisible()
    await open(page, '&desde=no-existe')
    expect((await probe(page)).pos).toEqual({ edge: 'entrada', s: 0, dir: 1 })
    // el link de vuelta de una sala lleva ahí
    await page.goto(`/area/${areas.pintura}`)
    await expect(page.getByRole('link', { name: '← Sala principal' })).toHaveAttribute(
      'href',
      `/museo?desde=${areas.pintura}`,
    )
  })

  test('AC-mv-09: clicking the door in front of you enters its room', async ({ page }) => {
    await open(page, `&desde=${areas.pintura}`)
    const canvas = page.locator('[data-museum-view] canvas')
    const box = (await canvas.boundingBox())!
    // parado frente a la puerta, mirándola: está en el centro de la vista, a la altura del ojo
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.6)
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.6)
    await expect(page).toHaveURL(new RegExp(`/area/${areas.pintura}$`))
  })

  test('AC-mv-13: draw calls within budget; textures within 64 MB in the low tier', async ({
    page,
  }) => {
    await open(page)
    await page.keyboard.press('ArrowUp')
    await expect.poll(async () => (await probe(page)).drawCalls).toBeGreaterThan(0)
    expect((await probe(page)).drawCalls).toBeLessThanOrEqual(40)
    await open(page, '&nivel=bajo')
    const low = await probe(page)
    expect(low.tier).toBe('low')
    expect(low.textureBytes).toBeLessThanOrEqual(64 * 1024 * 1024)
  })

  test('AC-mv-17: standing still draws no frames; with the plan shown neither', async ({
    page,
  }) => {
    await open(page)
    await page.keyboard.press('ArrowUp')
    await page.waitForTimeout(1000)
    const a = (await probe(page)).frames
    await page.waitForTimeout(1000)
    expect((await probe(page)).frames).toBe(a)
    await page.getByRole('button', { name: 'Ver plano' }).click()
    await expect(page.locator('[data-museum-mode="plan"]')).toBeVisible()
    await page.keyboard.press('ArrowUp')
    await page.waitForTimeout(500)
    expect((await probe(page)).frames).toBe(a)
    await page.getByRole('button', { name: 'Volver al recorrido' }).click()
    await expect(page.locator('[data-museum-mode="3d"]')).toBeVisible()
  })
})

test.describe('museum 3D with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('AC-mv-10: D-05 the plan comes first; "Recorrer en 3D" opens it and ▲ jumps', async ({
    page,
  }) => {
    await page.goto('/museo?prueba')
    await expect(page.locator('[data-museum-mode="plan"]')).toBeVisible()
    await page.getByRole('button', { name: 'Recorrer en 3D' }).click()
    await page.waitForFunction(() => (window as unknown as { __museum?: Probe }).__museum?.ready)
    await page.getByRole('button', { name: '▲ Avanzar' }).click()
    // salta con un fundido, sin recorrer el camino
    await expect.poll(async () => (await probe(page)).pos.s).toBe(450)
  })
})
