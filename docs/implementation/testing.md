# Implementación: tests

> Spec: `docs/design.md` §10 (Q-01…Q-05) · Tareas: P1.T1–P1.T8 (cada una con sus tests)

## Las 4 capas

| Capa     | Qué cubre                                                                                      | Dónde viven                                                   | Comando                             | Necesita                                                                 |
| -------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------ |
| **unit** | Dominio, `src/lib/`, `src/server/revalidate.ts`, hooks de caché, `scripts/*-lib` puros         | `src/**/*.test.ts` y `scripts/**/*.test.ts` (junto al código) | `pnpm test:unit`                    | nada                                                                     |
| **comp** | Componentes React (jsdom)                                                                      | `src/**/*.test.tsx`                                           | `pnpm test:comp`                    | nada. **Hoy no hay ninguno** (`--passWithNoTests`; llegan con la Fase 2) |
| **int**  | Payload Local API contra Postgres real: hooks, acceso, migraciones aplicadas por push, scripts | `tests/int/*.int.spec.ts`                                     | `pnpm db:test:up` y `pnpm test:int` | `pg-test` en :5433                                                       |
| **e2e**  | Navegador (Playwright), escritorio y celular                                                   | `tests/e2e/*.e2e.spec.ts`                                     | `pnpm test:e2e`                     | la app corriendo (la levanta Playwright) y una base                      |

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
- Las `S3_*` están vacías en `test.env` → los medios van a disco, no a R2.
- **Esquema por push, no por migraciones.** En test, Payload hace _schema push_ contra la base vacía. Por eso un test de integración **no** detecta una migración rota o faltante: eso lo cubre el job `migrations` de CI (ver abajo). El `CHECK shelves_kind_check` es una migración manual: **no existe** en la base de los tests de integración. `AC-dom-06` agrega una copia temporal del `CHECK` (`shelves_kind_check_test`), prueba que la base rechaza el estante incoherente y la borra; el `CHECK` real lo prueba el job `migrations` de CI con `psql`.
- Los archivos subidos en los tests van a una **carpeta temporal**: `vitest.setup.ts` fija `MEDIA_DIR = <tmp>/museo-test-media` y `Media.ts` lo usa como `staticDir`. Así no se llena `media/` del repo ni Payload renombra archivos por colisión.
- `fileParallelism: false`: los archivos de integración corren **de a uno**, porque comparten una sola base. Timeouts: 60 s por test, 120 s por hook (el primer `getPayload` genera el esquema).

## Helpers (`tests/helpers/`)

| Archivo                              | Para qué                                                                                                                                        |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `reset.ts` → `resetContent(payload)` | `TRUNCATE … RESTART IDENTITY CASCADE` de shelves, series, works, areas, visual_objects, tags, media. **No** toca `users`. Usalo en `beforeEach` |
| `factory.ts` → `factory(payload)`    | Atajos: `area()`, `work()`, `series()`, `visual()`, `media()` (sube un PNG de 1×1, `TINY_PNG`), `workShelf()`, `seriesShelf()`, `create()`      |
| `factory.ts` → `seedAdmin(payload)`  | Crea `admin@test.dev` y lo devuelve con `collection: 'users'`, para pasarlo como `user` con `overrideAccess: false`                             |
| `seedUser.ts`                        | e2e: `seedTestUser()` / `cleanupTestUser()` (usuario `dev@payloadcms.com`)                                                                      |
| `login.ts`                           | e2e: `login({ page, user })` por la pantalla `/admin/login`                                                                                     |

## Fixtures

`tests/fixtures/import/` es una carpeta de ejemplo para `seed:import` (áreas `pintura` y `dibujo`, obras `mar-azul` y `boceto-uno` con PNG y `obra.yml`). Los tests de `import.int.spec.ts` la usan; los casos con errores arman yml inválidos en una carpeta temporal.

## Qué cubre cada archivo de integración

| Archivo                                  | Cubre                                                                                        |
| ---------------------------------------- | -------------------------------------------------------------------------------------------- |
| `health.int.spec.ts`                     | Conecta con Postgres                                                                         |
| `shelves.int.spec.ts`                    | R-02..R-06, A-31, labels, R-11, el `CHECK` de la base                                        |
| `series.int.spec.ts`                     | R-08, R-10, publicar serie, borrar serie y sus estantes                                      |
| `works.int.spec.ts`                      | Publicar con imagen, R-09, R-12, A-14, **rollback** (`AC-dom-30`)                            |
| `access.int.spec.ts`                     | R-16, R-17, admin lee todo, visitante no escribe                                             |
| `content-model.int.spec.ts`              | Slugs, áreas nacen `disabled`, `filterOptions`, join de 12 series (S-2), unique, sin borrado |
| `visual-objects.int.spec.ts`             | R-18: borrar y archivar con usos                                                             |
| `media.int.spec.ts`                      | `MEDIA_IN_USE`                                                                               |
| `users.int.spec.ts`                      | Bloqueo, reset por token, sin registro público, script                                       |
| `seed.int.spec.ts`, `import.int.spec.ts` | Idempotencia y errores de los scripts                                                        |

## Cobertura

- Objetivo: **100 %** en `src/domain/**` y `src/lib/**` (configurado en `vitest.config.mts`, motor v8; `src/domain/types.ts` excluido porque solo tiene tipos).
- Medirla: `pnpm exec vitest run --project unit --coverage`. El reporte queda en `coverage/`.
- El código inalcanzable se marca con `/* c8 ignore next N */` y un motivo (hoy solo en `findFreeSpot`).
- Los hooks no cuentan en ese porcentaje: se verifican con los tests de integración.

## CI (`.github/workflows/ci.yml`)

Corre en cada pull request y en pushes a `main`.

| Job          | Qué verifica                                                                                                                                                                                                                                             |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `check`      | `pnpm lint`, `pnpm typecheck`, `test:unit`, `test:comp` y `pnpm trace` (informativo: todavía no es `--strict`)                                                                                                                                           |
| `int`        | Postgres 17 como servicio (:5432); un `sed` cambia `127.0.0.1:5433` por `localhost:5432` en `test.env`; corre `pnpm test:int`                                                                                                                            |
| `e2e`        | Depende de `check`. Instala Chromium, aplica `pnpm migrate`, corre `pnpm test:e2e` contra `pnpm build && pnpm start` (con `CI=true`); sube el reporte si falla                                                                                           |
| `migrations` | Aplica las migraciones sobre una base vacía, genera una migración `drift-check` y falla si el esquema de las colecciones no coincide con `src/migrations/`; además comprueba con `psql` que el `CHECK shelves_kind_check` rechaza un estante incoherente |

## De un ID a su test

```bash
pnpm trace --id R-03      # specs y tests que mencionan R-03
pnpm trace                # todos los IDs del diseño
pnpm trace --strict       # falla si una R-xx no tiene test o una F-xx no tiene spec
```

`scripts/trace.ts` busca los IDs (`R-03`, `A-15'`…) en `docs/specs/*.md` y en los `*.test.ts(x)` y `*.spec.ts`. La definición de qué IDs existen sale de `docs/design.md`.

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
- **e2e local:** Playwright reutiliza `pnpm dev` si ya está corriendo (`reuseExistingServer`).

## Trampas encontradas

- **Los e2e tocan la base del `.env`.** `seedUser.ts` usa `getPayload` con el entorno del proceso; en local eso es la base de **desarrollo** (borra y recrea `dev@payloadcms.com`). Los de integración, en cambio, usan `test.env`.
- **Los e2e actuales son de la plantilla.** `admin.e2e.spec.ts` busca el título `Dashboard` y `Users` en inglés (el admin hoy está en español) y `frontend.e2e.spec.ts` espera el h1 provisorio "Museo en construcción". `AC-cm-11` (admin en español con las colecciones agrupadas) está **sin test real**; ver el resumen de pendientes del README.
- **`vitest.setup.ts` solo aplica a `int`:** los unit no cargan `test.env`.
- **Mockear `payload.delete` con `vi.spyOn`** (como `AC-dom-30`) funciona porque los hooks llaman a `req.payload.delete`; llamá `vi.restoreAllMocks()` en `afterEach`.
