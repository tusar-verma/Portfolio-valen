/**
 * Ayudas de los e2e de los flujos de contenido (P4.T6, `flow-*.e2e`; spec `content-flows.md`).
 * Lo que se lee o se escribe por debajo usa la Local API, solo contra una base `*_test`.
 * Las fotos se suben de verdad (modo `server`: sin R2, disco local) con un nombre propio de cada
 * spec, así `cleanupUploads` borra lo que subió (los `media` sin usar; `guardMediaDelete` los deja).
 */

import { expect, type Locator, type Page } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { writeOpts } from '../../scripts/seed/seed-lib'
import { TINY_PNG } from './factory'
import { assertTestDatabase } from './world'

export const bar = (page: Page) => page.getByRole('toolbar', { name: 'Modo edición' })
/** Mensajes del editor (`aria-live="polite"`): creaste, ubicaste, guardado… */
export const live = (page: Page) => page.locator('[data-edit-bar] [aria-live="polite"]')
/** Errores del editor (`role="alert"`): el aviso de conflicto, por ejemplo. */
export const alertBox = (page: Page) => page.locator('[data-edit-bar] [role="alert"]').first()
export const editShelf = (page: Page, id: number) => page.locator(`[data-edit-shelf="${id}"]`)
export const selectedShelf = (page: Page) => page.locator('[data-edit-shelf][data-selected]')
export const banner = (page: Page) => page.locator('[data-placing-banner]')
export const dialog = (page: Page, marker: string) => page.locator(`dialog[data-${marker}]`)
/** La celda pública de un estante (sala del visitante). */
export const publicCell = (page: Page, id: number) =>
  page.locator(`[data-shelf-id="${id}"] [data-kind]`)

/** Entra al modo edición en la sala `slug` (con la sesión ya iniciada). */
export async function enterRoom(page: Page, slug: string): Promise<void> {
  await page.goto(`/editar/entrar?a=${encodeURIComponent(`/area/${slug}`)}`)
  await expect(page).toHaveURL(new RegExp(`/area/${slug}$`))
  await expect(bar(page).getByRole('button', { name: /^Sin ubicar/ })).toBeEnabled()
}

/** Selecciona un estante con el teclado y aprieta `keys` (como los e2e de la Fase 3). */
export async function onShelf(page: Page, id: number, ...keys: string[]): Promise<void> {
  await editShelf(page, id).focus()
  await page.keyboard.press('Enter')
  for (const key of keys) await page.keyboard.press(key)
}

/**
 * Clic en la celda (`col`, `row`) de la grilla del editor (desde 0): "+ acá" o el lugar del modo
 * ubicar. El fantasma se CENTRA en el puntero (`ghostAt`): un estante de 6 × 4 queda en
 * `x = col - 3`, `y = row - 2` (sin salirse de la grilla). La grilla mide 24 columnas de `ancho / 24` y filas de `ancho / 32` (`rowHeightFor`).
 */
export async function clickCell(page: Page, col: number, row: number): Promise<void> {
  const canvas = page.locator('[data-grid-editor] > div').first()
  await canvas.scrollIntoViewIfNeeded()
  const box = await canvas.boundingBox()
  if (!box) throw new Error('flow: la grilla del editor no está a la vista')
  const x = (col + 0.5) * (box.width / 24)
  const y = (row + 0.5) * (box.width / 32)
  // el fantasma sigue al puntero: primero se mueve, después el clic
  await canvas.hover({ position: { x, y } })
  await canvas.click({ position: { x, y } })
}

/** Un archivo de imagen para subir, con un nombre propio (lo borra `cleanupUploads`). */
export function photo(prefix: string, n = 1) {
  return { name: `${prefix}-${n}.png`, mimeType: 'image/png', buffer: TINY_PNG }
}

/** Sube `files` al campo de fotos de `scope` y espera a que terminen (estado `done`). */
export async function upload(
  scope: Locator,
  files: Array<ReturnType<typeof photo>>,
): Promise<void> {
  await scope.locator('input[type="file"]').first().setInputFiles(files)
  for (const f of files) {
    await expect(scope.locator(`[data-photo="${f.name}"]`)).toHaveAttribute('data-status', 'done', {
      timeout: 30_000,
    })
  }
}

async function local() {
  assertTestDatabase()
  return getPayload({ config })
}

/** Una obra por título (Local API, sin acceso: ve todo). */
export async function workByTitle(title: string) {
  const payload = await local()
  const res = await payload.find({
    collection: 'works',
    where: { title: { equals: title } },
    limit: 1,
    depth: 0,
  })
  return res.docs[0] ?? null
}

export async function seriesByTitle(title: string) {
  const payload = await local()
  const res = await payload.find({
    collection: 'series',
    where: { title: { equals: title } },
    limit: 1,
    depth: 0,
  })
  return res.docs[0] ?? null
}

/** Quita un estante por debajo (la obra queda sin ubicar, R-11). */
export async function deleteShelf(id: number): Promise<void> {
  const payload = await local()
  await payload.delete({ collection: 'shelves', id, ...writeOpts() })
}

/** Borra los `media` que subió el spec (por el prefijo del nombre). */
export async function cleanupUploads(prefix: string): Promise<void> {
  const payload = await local()
  await payload.delete({
    collection: 'media',
    where: { filename: { like: prefix } },
    ...writeOpts(),
  })
}

/** Las series que creó el spec por título (no tienen área: `cleanupEditRoom` no las ve todas). */
export async function cleanupSeries(prefix: string): Promise<void> {
  const payload = await local()
  const ids = (
    await payload.find({
      collection: 'series',
      where: { title: { like: prefix } },
      pagination: false,
      depth: 0,
    })
  ).docs.map((s) => s.id)
  if (ids.length === 0) return
  await payload.delete({ collection: 'shelves', where: { series: { in: ids } }, ...writeOpts() })
  await payload.delete({ collection: 'series', where: { id: { in: ids } }, ...writeOpts() })
}
