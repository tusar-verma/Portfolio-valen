/**
 * AC-mv-19 (spec `museum-view.md`): control de regresión de fluidez. Con la CPU frenada 4× (CDP de
 * Chromium) y el nivel bajo forzado (`?prueba&nivel=bajo`), cada cuadro dibuja un cambio de vista
 * (darse vuelta, instantáneo en modo prueba) y la mediana de los intervalos entre cuadros tiene que
 * dar ≥ 30 fps. No reemplaza la prueba en un celular real.
 */
import { expect, test } from '@playwright/test'

test('AC-mv-19: with the CPU slowed 4× the low tier keeps a median of at least 30 fps while moving', async ({
  page,
  browserName,
  isMobile,
}) => {
  test.skip(browserName !== 'chromium' || isMobile, 'CDP de Chromium; alcanza con escritorio')
  await page.goto('/museo?prueba&nivel=bajo')
  await page.waitForFunction(
    () => (window as unknown as { __museum?: { ready: boolean } }).__museum?.ready,
  )
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  try {
    const result = await page.evaluate(
      () =>
        new Promise<{ median: number; frames: number; samples: number }>((resolve) => {
          const museum = (window as unknown as { __museum: { frames: number; tier: string } })
            .__museum
          const start = museum.frames
          const intervals: number[] = []
          let last = 0
          let n = 0
          const step = (t: number) => {
            if (last) intervals.push(t - last)
            last = t
            // un cambio de vista por cuadro: darse vuelta (instantáneo en modo prueba)
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
            if (++n < 90) requestAnimationFrame(step)
            else {
              const sorted = [...intervals].sort((a, b) => a - b)
              const mid = sorted[Math.floor(sorted.length / 2)]!
              resolve({ median: 1000 / mid, frames: museum.frames - start, samples: sorted.length })
            }
          }
          requestAnimationFrame(step)
        }),
    )
    // se dibujó de verdad (no cuadros vacíos)
    expect(result.frames).toBeGreaterThan(result.samples / 2)
    expect(result.median, `${result.median.toFixed(1)} fps`).toBeGreaterThanOrEqual(30)
  } finally {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
  }
})
