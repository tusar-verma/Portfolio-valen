# Implementación: tests

> Spec: `docs/design.md` §10 (Q-01…Q-05) · Tareas: P1.T1–P1.T8 (cada una con sus tests)

## Las 4 capas

| Capa     | Qué cubre                                                                                      | Dónde viven                                                   | Comando                             | Necesita                                                                 |
| -------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------ |
| **unit** | Dominio, `src/lib/`, `src/server/revalidate.ts`, hooks de caché, `scripts/*-lib` puros         | `src/**/*.test.ts` y `scripts/**/*.test.ts` (junto al código) | `pnpm test:unit`                    | nada                                                                     |
| **comp** | Componentes React (jsdom)                                                                      | `src/**/*.test.tsx`                                           | `pnpm test:comp`                    | nada. **Hoy no hay ninguno** (`--passWithNoTests`; llegan con la Fase 2) |
| **int**  | Payload Local API contra Postgres real: hooks, acceso, migraciones aplicadas por push, scripts | `tests/int/*.int.spec.ts`                                     | `pnpm db:test:up` y `pnpm test:int` | `pg-test` en :5433                                                       |
| **e2e**  | Navegador (Playwright), escritorio y celular                                                   | `tests/e2e/*.e2e.spec.ts`                                     | `pnpm test:e2e`                     | `pg-test` migrada; Playwright levanta la app (build + start)             |

`pnpm test` corre unit + comp + int. La configuración está en `vitest.config.mts` (tres _projects_: `unit`, `comp`, `int`) y `playwright.config.ts`.

Qué va en cada capa: una regla pura → **unit** (rápido, sin base). Un hook, el acceso o algo que toca varias tablas → **int**. Algo que solo se ve en el navegador → **e2e**.

### Nombres

Los tests **nombran el ID** de lo que verifican, y el código que aplica la regla lleva un comentario `// R-03`:

```ts
it('AC-dom-02: R-03 a work shelf in a different area than the work is rejected', …)
```

El criterio `AC-<feature>-NN` viene de la spec (`docs/specs/`). Eso es lo que lee `pnpm trace`.

## La base de pruebas

- Postgres de prueba: servicio `pg-test` de `docker-compose.yml`, puerto **5433**, en **tmpfs** (se pierde al apagar; siempre arranca limpio). `pnpm db:test:up` lo levanta.
- `vitest.setup.ts` (solo proyecto `int`) carga **`test.env`** con `override: true`: la URL apunta a `127.0.0.1:5433/museo_test` y el `PAYLOAD_SECRET` es de prueba. Así los tests **nunca** tocan la base de desarrollo.
- Las `S3_*`, `NEXT_PUBLIC_MEDIA_URL` y `SMTP_*` están **vacías en `test.env`** (y pisan al `.env`) → los medios van a disco, no a R2, y no se manda ningún mail. Antes no estaban y, con el `.env` real cargado por Payload, los tests de medios habrían usado R2.
- **Esquema por push, no por migraciones.** En test, Payload hace _schema push_ contra la base vacía. Por eso un test de integración **no** detecta una migración rota o faltante: eso lo cubre el job `migrations` de CI (ver abajo). El `CHECK shelves_kind_check` es una migración manual: **no existe** en la base de los tests de integración. `AC-dom-06` agrega una copia temporal del `CHECK` (`shelves_kind_check_test`), prueba que la base rechaza el estante incoherente y la borra; el `CHECK` real lo prueba el job `migrations` de CI con `psql`.
- Los archivos subidos en los tests van a una **carpeta temporal**: `vitest.setup.ts` fija `MEDIA_DIR = <tmp>/museo-test-media` y `Media.ts` lo usa como `staticDir`. Así no se llena `media/` del repo ni Payload renombra archivos por colisión.
- `fileParallelism: false`: los archivos de integración corren **de a uno**, porque comparten una sola base. Timeouts: 60 s por test, 120 s por hook (el primer `getPayload` genera el esquema).

## Helpers (`tests/helpers/`)

| Archivo                              | Para qué                                                                                                                                                                                                                                                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reset.ts` → `resetContent(payload)` | `TRUNCATE … RESTART IDENTITY CASCADE` de shelves, series, works, areas, visual_objects, tags, media. **No** toca `users`. Usalo en `beforeEach`                                                                                                                                                                     |
| `factory.ts` → `factory(payload)`    | Atajos: `area()`, `work()`, `series()`, `visual()`, `media()` (sube un PNG de 1×1, `TINY_PNG`), `workShelf()`, `seriesShelf()`, `create()`                                                                                                                                                                          |
| `factory.ts` → `seedAdmin(payload)`  | Crea `admin@test.dev` y lo devuelve con `collection: 'users'`, para pasarlo como `user` con `overrideAccess: false`                                                                                                                                                                                                 |
| `seedUser.ts`                        | e2e: `seedTestUser()` / `cleanupTestUser()` (usuario `dev@payloadcms.com`). Se niega a correr si `DATABASE_URL` no termina en `_test`                                                                                                                                                                               |
| `seedAreas.ts`                       | e2e: `seedAreas()` / `cleanupAreas()` (una área activa y una archivada, R-14)                                                                                                                                                                                                                                       |
| `login.ts`                           | e2e: `login({ page, user })` por `/admin/login` (URLs relativas al `baseURL`)                                                                                                                                                                                                                                       |
| `flow.ts`                            | e2e de los flujos de contenido (P4.T6): `enterRoom`, `clickCell(col, row)` (clic en una celda de la grilla del editor: "+ acá" / modo ubicar), `upload` (sube de verdad, modo `server`), `photo(prefix)`, `workByTitle`/`seriesByTitle`/`deleteShelf` (Local API), `cleanupUploads(prefix)`/`cleanupSeries(prefix)` |

## Fixtures

`tests/fixtures/import/` es una carpeta de ejemplo para `seed:import` (áreas `pintura` y `dibujo`, obras `mar-azul` y `boceto-uno` con PNG y `obra.yml`). Los tests de `import.int.spec.ts` la usan; los casos con errores arman yml inválidos en una carpeta temporal.

## Qué cubre cada archivo de integración

| Archivo                                  | Cubre                                                                                                                                           |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `health.int.spec.ts`                     | Conecta con Postgres                                                                                                                            |
| `shelves.int.spec.ts`                    | R-02..R-06, A-31, labels, R-11, el `CHECK` de la base                                                                                           |
| `series.int.spec.ts`                     | R-08, R-10, publicar serie, borrar serie y sus estantes                                                                                         |
| `works.int.spec.ts`                      | Publicar con imagen, R-09, R-12, A-14, **rollback** (`AC-dom-30`)                                                                               |
| `access.int.spec.ts`                     | R-16, R-17, admin lee todo, visitante no escribe                                                                                                |
| `content-model.int.spec.ts`              | Slugs, áreas nacen `disabled`, `filterOptions`, join de 12 series (S-2), unique, sin borrado                                                    |
| `visual-objects.int.spec.ts`             | R-18: borrar y archivar con usos                                                                                                                |
| `media.int.spec.ts`                      | `MEDIA_IN_USE`, tope de 60 MB en el servidor (`MEDIA_TOO_LARGE`, AC-flow-45)                                                                    |
| `media-r2-urls.int.spec.ts`              | Config con R2 activo y credenciales falsas: URLs codificadas en la carpeta `_objectKey`, `forceSelect`, endpoint de la URL firmada (AC-flow-44) |
| `users.int.spec.ts`                      | Bloqueo, reset por token, sin registro público, script                                                                                          |
| `seed.int.spec.ts`, `import.int.spec.ts` | Idempotencia y errores de los scripts                                                                                                           |

## Cobertura

- Objetivo: **100 %** en `src/domain/**` y `src/lib/**` (configurado en `vitest.config.mts`, motor v8; `src/domain/types.ts` excluido porque solo tiene tipos).
- Medirla: `pnpm exec vitest run --project unit --coverage`. El reporte queda en `coverage/`.
- El código inalcanzable se marca con `/* c8 ignore next N */` y un motivo (hoy solo en `findFreeSpot`).
- Los hooks no cuentan en ese porcentaje: se verifican con los tests de integración.

## CI (`.github/workflows/ci.yml`)

Corre en cada pull request y en pushes a `main`.

| Job          | Qué verifica                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check`      | `pnpm lint`, `pnpm typecheck`, `test:unit`, `test:comp` y `pnpm trace --strict` (desde P4.T6: falla si un ID del diseño no tiene spec o test)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `int`        | Postgres 17 como servicio (:5432); un `sed` cambia `127.0.0.1:5433` por `localhost:5432` en `test.env`; corre `pnpm test:int`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `e2e`        | Depende de `check`. Instala Chromium (los navegadores salen de la caché `~/.cache/ms-playwright` por lockfile; las librerías del sistema se instalan siempre), restaura la caché del build de Turbopack (`.next-e2e/cache`, clave por lockfile + código, con `restore-keys` a la última del mismo lockfile), aplica `pnpm migrate`, corre `pnpm test:e2e` (con `CI=true`: 2 workers, 2 reintentos; Playwright hace `pnpm build && pnpm start`); sube el reporte si falla. `playwright.config.ts` carga `test.env` **sin pisar** lo ya definido (las `DATABASE_URL` :5432 del workflow mandan), así que no hace falta el `sed` |
| `migrations` | Aplica las migraciones sobre una base vacía, genera una migración `drift-check` y falla si el esquema de las colecciones no coincide con `src/migrations/`; además comprueba con `psql` que el `CHECK shelves_kind_check` rechaza un estante incoherente                                                                                                                                                                                                                                                                                                                                                                      |

## De un ID a su test

```bash
pnpm trace --id R-03      # specs y tests que mencionan R-03
pnpm trace                # todos los IDs del diseño
pnpm trace --strict       # falla si una R-xx no tiene test o una F-xx no tiene spec
```

Desde P4.T3 (2026-12-09) `pnpm trace --strict` **pasa** (`gaps=0`): R-01 tiene su test (`tests/int/content-create.int.spec.ts`) y F-01…F-09 su spec (`content-flows.md`). Desde P4.T6 el job `check` de CI corre `pnpm trace --strict`.

`scripts/trace.ts` busca los IDs (`R-03`, `A-15'`…) en `docs/specs/*.md` y en los `*.test.ts(x)` y `*.spec.ts`. La definición de qué IDs existen sale de `docs/design.md`.

## e2e (Playwright)

- **Siempre contra la base de pruebas.** `playwright.config.ts` carga `test.env` antes de arrancar: en local lo aplica **con override** (nada del `.env` cuenta); en CI (`CI=true`) solo completa las variables que **no** estén definidas, porque el workflow ya fija `DATABASE_URL` en `localhost:5432`. El servidor de la app y los workers (que ejecutan `seedUser.ts`, `getPayload`) heredan ese entorno, así que el servidor y los seeds ven la misma base. Además `seedUser.ts` se niega a correr si la base no termina en `_test`.
- **Servidor:** `pnpm build && pnpm start --port $PORT` tanto en CI como en local (mismo camino que Vercel), en `.next-e2e`. `reuseExistingServer: false`: un servidor ya corriendo usaría la base del `.env`.
- **Esquema:** en producción/`start` no hay _push_: aplicá las migraciones antes (`pnpm migrate` con las variables de `test.env`; CI lo hace con sus variables).
- **Puerto:** `E2E_PORT` (3000 por defecto); `E2E_BASE_URL` apunta a un servidor ya levantado (sin `webServer`). Los tests usan URLs relativas.
- **Local, paso a paso** (PowerShell/bash con Node del `.nvmrc`):

  ```bash
  docker compose rm -sfv pg-test && pnpm db:test:up   # base limpia
  # migrar contra pg-test (valores de test.env; S3 vacías para el CLI):
  DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/museo_test \
    DATABASE_URL_UNPOOLED=$DATABASE_URL PAYLOAD_SECRET=<el de test.env> \
    S3_BUCKET= S3_ENDPOINT= S3_ACCESS_KEY_ID= S3_SECRET_ACCESS_KEY= pnpm migrate
  E2E_PORT=3100 pnpm test:e2e                         # 3100 si tu `pnpm dev` ocupa el 3000
  ```

- **Qué prueban hoy:** `admin.e2e.spec.ts` (desktop): login con el usuario de prueba; el tablero en español con los grupos Museo, Biblioteca, Ajustes y Sistema (`AC-cm-11`); abrir la lista de Obras; y que el listado de áreas oculta las archivadas salvo filtrando por Estado (`AC-cm-12`, R-14). `frontend.e2e.spec.ts` (desktop y móvil): la entrada provisoria (h1 "Museo en construcción" y el enlace al admin); se reemplaza en la Fase 2.

## Cómo agregar un test nuevo

1. **Spec primero:** agregá el criterio `AC-<feature>-NN` en `docs/specs/<feature>.md` citando el ID.
2. **Elegí la capa** (ver arriba). Una regla pura va en `src/domain/<módulo>.test.ts`.
3. **Unit:** `it('R-xx: …')`, test rojo, después la función, verde.
4. **Integración** (`tests/int/<tema>.int.spec.ts`), esqueleto:

   ```ts
   import { getPayload, type Payload } from 'payload'
   import config from '@/payload.config'
   import { factory } from '../helpers/factory'
   import { resetContent } from '../helpers/reset'
   import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

   let payload: Payload
   let f: ReturnType<typeof factory>

   describe('mi tema', () => {
     beforeAll(async () => {
       payload = await getPayload({ config: await config })
       f = factory(payload)
     })
     afterAll(async () => {
       await resetContent(payload)
       await payload?.destroy()
     })
     beforeEach(() => resetContent(payload))

     it('AC-dom-NN: R-xx lo que debe pasar', async () => {
       const a = await f.area()
       await expect(f.work('X', a.id, { status: 'published' })).rejects.toMatchObject({
         status: 400,
         data: { code: 'WORK_PUBLISH_NO_IMAGES' },
       })
     })
   })
   ```

5. **Acceso de visitante:** usá `overrideAccess: false` (sin `user`) para el visitante, y `user: admin` (de `seedAdmin`) para el admin. Sin `overrideAccess: false` la Local API **ignora** el acceso.
6. Pasá `req` si tu test llama a la Local API desde un hook simulado (misma regla que en el código).
7. Verificá: `pnpm test:unit`, `pnpm db:test:up && pnpm test:int`, `pnpm trace --id <ID>`.

## Cómo depurar

- **`pnpm test:int` no conecta:** ¿levantaste `pnpm db:test:up`? ¿Docker Desktop está corriendo?
- **Un test pasa solo y falla con los demás:** falta `resetContent` en `beforeEach`.
- **Timeout en el primer test:** el primer `getPayload` crea el esquema; el timeout de hook es de 120 s.
- **e2e local:** ver la sección siguiente. Si el :3000 está ocupado por tu `pnpm dev`, usá `E2E_PORT=3100 pnpm test:e2e`.

## Trampas encontradas

- **`pnpm test:int` vacía la base de pruebas** (`resetPublic`/`resetContent` truncan `media`, obras, áreas…), que es la misma que usan los e2e: después de correr int, el "mundo" de los e2e ya no está (`edit-room: falta el medio artwork-1.webp`). Con un servidor e2e levantado a mano (`E2E_BASE_URL`), volver a sembrar (`pnpm exec tsx tests/helpers/seed-world-cli.ts`) o reiniciarlo; `pnpm test:e2e` sin `E2E_BASE_URL` siembra solo (P4.T6).

- **La caché de Next no se entera de lo que siembra el proceso de los e2e** (P4.T6, CI del PR #5). La API local de Payload corre en el worker de Playwright: sus `revalidateTag` invalidan la caché de ese proceso, no la del servidor. Si el servidor ya tenía guardada una página para un slug (en CI, un **404 de `/obra/…`** con `x-nextjs-cache: HIT`), la sigue sirviendo aunque la obra se cree después. Con títulos fijos (`E2E Sala ubicar · obra publicada`), cada reintento recreaba la obra con el mismo slug y fallaba igual (AC-flow-35, tres intentos). Arreglo: `seedEditRoom` les da a obras y serie un slug con sufijo aleatorio por siembra (los títulos no cambian), como `live.e2e` (contenido nuevo, slugs nuevos). Regla: **todo contenido que un e2e siembre por la API local y después mire como visitante necesita un slug nuevo en cada corrida**; si hay que cambiar algo ya visto por el visitante, hacerlo desde la app (acción del servidor o REST), que sí invalida.
- **Tests de componente con muchos eventos y el límite de 5 s** (CI del PR #6). Los dos AC-car-16 de `ItemAdjuster.test.tsx` disparan 80 teclas y cada una re-renderiza el editor entero: ~1,4 s en local, pero en el job `check` (con los demás archivos en paralelo) uno pasó los 5 s por defecto. Llevan `{ timeout: 20_000 }`. Si un test nuevo repite cientos de eventos sobre el editor, darle su propio límite.
- **`test.env` y `NODE_OPTIONS`:** `playwright.config.ts` copia todo `test.env` salvo `NODE_OPTIONS`; `pnpm test:e2e` lo usa para cargar `tsx` en los workers y pisarlo los rompe.
- **`next build` reescribe `tsconfig.json`** (agrega `.next-e2e/types/**` y lo reformatea). Ya están esos `include` en el archivo; si `prettier --check` se queja de `tsconfig.json` tras un build, volvé al formato compacto original.
- **`distDir` aparte:** los e2e compilan en `.next-e2e` (`NEXT_DIST_DIR`, ver `next.config.ts`) para no pisar el `.next` de un `pnpm dev` abierto.
- **`next build` y `start` toman `.env` por su cuenta:** si algo falta en `test.env` (p. ej. una `S3_*`), el servidor de los e2e la tomaría del `.env`. Por eso las `S3_*`/`SMTP_*` están vacías en `test.env`.
- **`vitest.setup.ts` solo aplica a `int`:** los unit no cargan `test.env`.
- **Mockear `payload.delete` con `vi.spyOn`** (como `AC-dom-30`) funciona porque los hooks llaman a `req.payload.delete`; llamá `vi.restoreAllMocks()` en `afterEach`.

## e2e de las páginas públicas (P2.T6)

- Specs: `visitor`, `work`, `series`, `storage`, `visibility`, `hall`, `budget`, `og`, `a11y` (axe en 3 presets + sin JS), `theme` (AC-theme-11..13), `empty`, `live`; `desktop`/`mobile` son específicos por proyecto.
- El "mundo" se siembra antes del build (`tests/helpers/seed-world-cli.ts` = `seedPlaceholders` + casos de visibilidad; `tests/helpers/world.ts`). La invalidación de caché no ocurre desde la Local API fuera de Next.
- Los tests que mutan datos compartidos corren encadenados: `serial-a11y` -> `serial-theme` -> `serial-empty` -> `serial-live` -> `serial-flow` (P4.T6: `flow-create-work|series|place|archive-restore`; sus salas activas aparecen como puertas del hall y archivar con depósito cambia `/deposito`) (dependen de `desktop` y `mobile`) y usan la REST API autenticada (`tests/helpers/e2e-api.ts`; globals con `POST /api/globals/<slug>`), que dispara revalidación real; sondean con `eventually`.
- Total: 97 tests (desktop + mobile + seriales).
