/**
 * Ayudas de los e2e públicos: cliente autenticado de la API de Payload (los cambios pasan por el
 * servidor de Next, así las etiquetas de caché se invalidan de verdad) y sondeos que esperan a que la
 * página regenere (Next sirve la versión vieja una visita y regenera en segundo plano).
 */

import { expect, request, type APIRequestContext, type Page } from '@playwright/test'

import { WORLD } from './world-slugs'

export interface AdminApi {
  api: APIRequestContext
  get<T = Record<string, unknown>>(path: string): Promise<T>
  post<T = Record<string, unknown>>(path: string, data: unknown): Promise<T>
  patch<T = Record<string, unknown>>(path: string, data: unknown): Promise<T>
  dispose(): Promise<void>
}

/** Inicia sesión con la cuenta del mundo y devuelve un cliente con el token (JWT). */
export async function adminApi(baseURL: string): Promise<AdminApi> {
  const anon = await request.newContext({ baseURL })
  const login = await anon.post('/api/users/login', { data: WORLD.admin })
  expect(login.ok(), 'login del admin e2e').toBe(true)
  const { token } = (await login.json()) as { token: string }
  await anon.dispose()
  const api = await request.newContext({
    baseURL,
    extraHTTPHeaders: { Authorization: `JWT ${token}` },
  })
  async function check<T>(res: Awaited<ReturnType<APIRequestContext['get']>>, what: string) {
    if (!res.ok()) throw new Error(`${what} → ${res.status()} ${await res.text()}`)
    return (await res.json()) as T
  }
  return {
    api,
    get: async (path) => check(await api.get(path), `GET ${path}`),
    post: async (path, data) => check(await api.post(path, { data }), `POST ${path}`),
    patch: async (path, data) => check(await api.patch(path, { data }), `PATCH ${path}`),
    dispose: () => api.dispose(),
  }
}

/** Id de un medio de los dibujos provisorios (por su marca en `credit`). */
export async function mediaId(admin: AdminApi, file: string): Promise<number> {
  const res = await admin.get<{ docs: Array<{ id: number }> }>(
    `/api/media?where[credit][equals]=${encodeURIComponent(`Provisorio V-09 · ${file}`)}&limit=1&depth=0`,
  )
  return res.docs[0].id
}

/** Un sufijo corto para slugs que no choquen entre corridas ni entre proyectos. */
export const uid = () => Math.random().toString(36).slice(2, 8)

/**
 * Espera a que `url` cumpla `check(html, status)`. Cada intento es un GET (sin navegador): Next sirve
 * la versión cacheada y, si estaba vencida, regenera para el pedido siguiente.
 */
export async function eventually(
  page: Page,
  url: string,
  check: (html: string, status: number) => boolean,
  message = url,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const res = await page.request.get(url)
        return check(await res.text(), res.status())
      },
      { message, timeout: 30_000, intervals: [300, 500, 1000] },
    )
    .toBe(true)
}

/** Navega a `url` hasta que `<html data-theme>` sea `preset` (el tema se regenera en dos visitas). */
export async function gotoWithTheme(page: Page, url: string, preset: string): Promise<void> {
  await expect
    .poll(
      async () => {
        await page.goto(url)
        return page.locator('html').getAttribute('data-theme')
      },
      { message: `${url} con tema ${preset}`, timeout: 30_000, intervals: [300, 500, 1000] },
    )
    .toBe(preset)
}

/**
 * Espera a que terminen de llegar las ranuras en streaming de la página (`?serie=`, `?desde=`):
 * React deja un `<template id="B:n">` / `<div id="S:n">` por cada frontera pendiente y los quita al
 * completarla. Sin esto, "no hay flechas" podría ser solo "todavía no llegaron".
 */
export async function settled(page: Page): Promise<void> {
  await page.waitForLoadState('load')
  await page.waitForFunction(
    () => !document.querySelector('template[id^="B:"], div[id^="S:"]'),
    undefined,
    { timeout: 15_000 },
  )
}
