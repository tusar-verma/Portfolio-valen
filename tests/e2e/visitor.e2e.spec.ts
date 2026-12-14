/**
 * El visitante recorre el museo: entrada → sala principal → área → obra → serie → depósito (desktop
 * y celular), y las flechas de la serie de punta a punta (D-12).
 */
import { expect, test } from '@playwright/test'

import { WORLD } from '../helpers/world-slugs'

const { works, series, areas } = WORLD

test.describe('visitor walk', () => {
  test('AC-entrance-07: clicking the museum door on the entrance leads to /museo', async ({
    page,
  }) => {
    await page.goto('/')
    await page.getByRole('link', { name: 'Puerta provisoria' }).click()
    await expect(page).toHaveURL(/\/museo$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Sala principal' })).toBeAttached()
  })

  test('AC-entrance-07: Enter on the focused door also goes to /museo', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('link', { name: 'Puerta provisoria' }).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/museo$/)
  })

  test('visitor: hall → area → work → series → storage, all through real links', async ({
    page,
  }) => {
    await page.goto('/museo')
    // con el 3D encima, el plano sigue ahí para el teclado y los lectores de pantalla
    await page.getByRole('link', { name: 'Pintura', exact: true }).first().press('Enter')
    await expect(page).toHaveURL(new RegExp(`/area/${areas.pintura}$`))
    await expect(page.getByRole('heading', { level: 1, name: 'Pintura' })).toBeVisible()

    await page.locator(`a[data-work="${works.paisaje}"]:visible`).first().click()
    await expect(page).toHaveURL(new RegExp(`/obra/${works.paisaje}$`))
    await expect(page.getByRole('heading', { level: 1, name: 'Paisaje en calma' })).toBeVisible()

    await page.getByRole('link', { name: 'Estudios de color' }).first().click()
    await expect(page).toHaveURL(new RegExp(`/serie/${series.colors}$`))
    await expect(page.getByRole('heading', { level: 1, name: 'Estudios de color' })).toBeVisible()

    await page.goto('/museo')
    await page.getByRole('link', { name: 'Depósito', exact: true }).first().press('Enter')
    await expect(page).toHaveURL(/\/deposito$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Depósito' })).toBeVisible()
  })

  test('visitor: a work reached from a series keeps ?serie= and "← volver" goes to the series', async ({
    page,
  }) => {
    await page.goto(`/serie/${series.colors}`)
    await page.locator(`li[data-work="${works.paisaje}"] a`).click()
    await expect(page).toHaveURL(new RegExp(`/obra/${works.paisaje}\\?serie=${series.colors}$`))
    const back = page.getByRole('link', { name: '← Estudios de color' })
    await expect(back).toBeVisible()
    await expect(back).toHaveAttribute('href', `/serie/${series.colors}`)
  })

  test('AC-work-07: the arrows are real links that walk the series from first to last', async ({
    page,
  }) => {
    const order = [works.paisaje, works.estudio, works.retrato] // orden de `series.works`
    await page.goto(`/obra/${order[0]}?serie=${series.colors}`)
    // primera: sin flecha anterior
    await expect(page.locator('[data-arrow="next"]:visible')).toHaveAttribute(
      'href',
      `/obra/${order[1]}?serie=${series.colors}`,
    )
    await expect(page.locator('[data-arrow="prev"]')).toHaveCount(0)

    for (let i = 1; i < order.length; i++) {
      await page.locator('[data-arrow="next"]:visible').click()
      await expect(page).toHaveURL(new RegExp(`/obra/${order[i]}\\?serie=${series.colors}$`))
      await expect(page.locator('[data-series-arrows]:visible')).toHaveCount(1)
    }
    // última: sin flecha siguiente, con anterior
    await expect(page.locator('[data-arrow="next"]:visible')).toHaveCount(0)
    await expect(page.locator('[data-arrow="prev"]:visible')).toHaveAttribute(
      'href',
      `/obra/${order[1]}?serie=${series.colors}`,
    )
  })
})
