# Portfolio-museo — guía para agentes

Portfolio artístico con forma de museo interactivo. **Next.js 16 + Payload CMS 3.94 (dentro de la app) + Postgres + Cloudflare R2**, deploy en Vercel.

- **Qué y por qué:** `docs/design.md` (IDs estables D-/A-/V-/R-/F-/Q-; §13 prevalece sobre el resto).
- **Entornos y variables (local / preview / production):** `docs/setup/environment.md`.
- **Plan por fases:** `docs/plan.md` (tareas `P<fase>.T<n>`).
- **Specs (QUÉ, antes de codear):** `docs/specs/` · **Implementación (CÓMO, al terminar):** `docs/implementation/` · **Decisiones nuevas:** `docs/adr/`.

## Comandos

| Comando                                       | Qué hace                                                                                         |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `pnpm db:up` / `pnpm db:test:up`              | Postgres local (:5434 dev, :5433 test, tmpfs)                                                    |
| `pnpm dev`                                    | App en http://localhost:3000 (admin en `/admin`)                                                 |
| `pnpm seed`                                   | Datos de ejemplo: provisorios + sala "Pruebas" (preview: `docs/setup/environment.md` §5)         |
| `pnpm lint` · `pnpm typecheck`                | Calidad estática                                                                                 |
| `pnpm test:unit`                              | Dominio y lib (`src/**/*.test.ts`), sin DB                                                       |
| `pnpm test:comp`                              | Componentes (`src/**/*.test.tsx`, jsdom)                                                         |
| `pnpm test:int`                               | Payload Local API contra `pg-test` (usa `test.env`)                                              |
| `pnpm test:e2e`                               | Playwright (desktop + mobile)                                                                    |
| `pnpm trace [--strict] [--id R-03]`           | Qué specs/tests cubren cada ID del diseño                                                        |
| `pnpm generate:types`                         | Regenera `src/payload-types.ts` tras cambiar colecciones                                         |
| `pnpm generate:importmap`                     | **Obligatorio** tras agregar componentes custom al admin                                         |
| `pnpm admin:reset-password <email>`           | Último recurso: nueva contraseña por consola + desbloquea ([guía](docs/setup/admin-accounts.md)) |
| `pnpm migrate:create <name>` / `pnpm migrate` | Migraciones (producción/Neon)                                                                    |
| `pnpm vercel-build`                           | Lo que corre Vercel: `migrate:prod` (URL sin pooling) + `build`                                  |

Requiere **Node ≥ 26.13.1** (`.nvmrc`; con fnm: `fnm use`) y Docker Desktop.

### Correr tests mientras se trabaja (obligatorio para agentes)

La suite completa (sobre todo E2E) tarda mucho. **Mientras se itera, correr solo lo afectado; la suite completa, una sola vez al final**, antes de reportar.

| Comando                                     | Cuándo                                                                                                                     |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test:unit <archivo o carpeta>`        | Un test puntual (también `test:comp` / `test:int`; filtro por nombre con `-t "AC-edit"`)                                   |
| `pnpm test:related <src/...> --project <p>` | Los tests que importan los archivos tocados (`unit`, `comp` o `int`)                                                       |
| `pnpm test:changed`                         | Vitest de todo lo afectado por los cambios sin commitear (todos los proyectos; int usa DB)                                 |
| `pnpm test:e2e <spec> --project=desktop`    | Un spec E2E puntual, solo escritorio (los de `a11y`/`theme`/`empty`/`live` van en su proyecto `serial-*`, con `--no-deps`) |
| `pnpm test:e2e:changed`                     | Solo los specs E2E modificados (no sigue dependencias del código de la app)                                                |
| `pnpm test:e2e:failed`                      | Volver a correr solo los E2E que fallaron la última vez                                                                    |

Al final: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` (sanidad). Si algo falla, iterar con `test:e2e:failed` y repetir la suite completa una vez más.

## Mapa del repo

```
src/app/(frontend)/   rutas públicas + modo edición
src/app/(payload)/    admin y API de Payload (generado, no editar salvo importMap y el opt-out de caché)
src/payload.config.ts configuración de Payload
src/collections/      colecciones · src/globals/ globals · src/access/ reglas de acceso · src/hooks/
src/domain/           reglas de negocio PURAS (sin Payload/React) — TDD, 100% cobertura
src/server/           acciones del servidor, consultas, auth (requireEditor)
src/components/       museum/ (renderizadores) · editor/ (modo edición)
src/lib/              utilidades (env, cache-tags, upload…)
scripts/              CLI: trace, seed, import, convert, cleanup
tests/int/ tests/e2e/ tests/helpers/
```

## Convenciones (obligatorias)

1. **Spec antes de código:** `docs/specs/<feature>.md` con criterios `AC-<feature>-NN` que citan IDs y nombran su test.
2. **Tests nombran el ID:** `it('R-03: rejects work shelf in foreign area')`. Código que aplica una regla lleva un comentario `// R-03`.
3. **TDD** en `src/domain`, hooks y acciones del servidor: test rojo → implementación → verde.
4. **Errores de dominio** con código: `new DomainError('R-03_VIOLATION', { … })`. **Logs** `[action] key=value`.
5. **Transacciones:** toda llamada anidada a la Local API dentro de un hook/acción pasa `req`. Si no, se sale de la transacción.
6. **Toda acción del servidor** llama primero a `requireEditor()` (A-50). Nunca confiar en que la UI estaba oculta.
7. **Documentación al día:** toda tarea actualiza su doc en `docs/implementation/` **en el mismo commit** que el código (mapa en `docs/implementation/README.md`). Una tarea sin su doc no está terminada. Si cambia una decisión del diseño: ADR nuevo.
8. Commits pequeños, mensaje con el ID de tarea: `P1.T2: domain shelves rules (R-02..R-06)`.
9. **Git: pedir confirmación al dueño antes de cualquier comando git que escriba** (commit, push, merge, rebase, reset, checkout/switch de rama, tag, stash, cambios de remotos). Más todavía si reescribe historia. Los de solo lectura (`status`, `log`, `diff`, `show`, `fetch`) no necesitan permiso.

## Trampas conocidas

- **Docs de Payload:** la rama principal ya describe **v4 (beta)**. Al consultar Context7 u otra fuente, **pedir la versión 3.x**. Todas las `@payloadcms/*` deben tener la misma versión exacta.
- **Nunca** hacer schema push contra Neon: en producción solo `pnpm migrate`. En local/test Payload hace push automático.
- **Tras cambiar colecciones/campos:** `pnpm migrate:create <nombre>` y commitear `src/migrations/`. CI (`migrations`) falla si hay drift.
- Con `S3_*` cargadas falta `NEXT_PUBLIC_MEDIA_URL` → `env.ts` corta el arranque. Sin R2: dejar las cuatro `S3_*` vacías (disco local).
- **`pnpm dev` colgado / "Jest worker encountered 2 child process exceptions":** en dev Payload hace _schema push_. Si un cambio borra columnas con datos, se queda esperando una confirmación interactiva que nadie ve. Mirar la consola de `pnpm dev`. Arreglo: confirmar ahí, o vaciar las filas afectadas / recrear la base local (`docker compose rm -sfv pg-dev` + borrar el volumen + `pnpm db:up`). También pasa si quedó otro `next dev` vivo en :3000 (cerrarlo).
- **Admin con Cache Components:** `src/app/(payload)/` `layout.tsx`, `page.tsx` y `not-found.tsx` llevan `await connection()` (y `instant = false` en layout y página). Sin eso, el overlay de dev muestra "Blocking Route" (`new Date()` con sesión iniciada, `generateMetadata`). Reaplicarlo si Payload regenera esos archivos ([detalle](docs/implementation/cache.md)).
- Next 16: `revalidateTag(tag, 'max')` exige segundo argumento; `updateTag` solo en acciones del servidor.
- Payload `join` devuelve 10 docs por defecto → `defaultLimit: 0`.
- Vercel limita el body a ~4,5 MB → subidas directas a R2 (`clientUploads`).
- WebM con transparencia no funciona en Safari → animaciones en WebP animado/APNG.
- Windows: usar `path.join` en scripts; `.gitattributes` fuerza LF.
