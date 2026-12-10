# Implementación: sesión de la editora y entrar/salir del modo edición

> Spec: `docs/specs/edit-mode.md` ("Entrar y salir"), `docs/specs/layout-save.md` (`UNAUTHORIZED`, AC-save-02) · Tareas: P3.T2

Al modo edición **se entra solo desde el admin** (A-41'). El modo edición es **Draft Mode** de Next activado después de validar la sesión de Payload; la cookie de Draft Mode no es una credencial, así que cada render en modo edición y cada acción vuelven a validar la sesión (A-50).

## Archivos

| Archivo                                             | Responsabilidad                                                                                                                                        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/server/auth.ts`                                | `editorFromHeaders(payload, headers)` (base, sin Next), `getEditor()` (usuario o `null`), `requireEditor(action)`                                      |
| `src/server/errors.ts`                              | `ActionError` con códigos de acción: `UNAUTHORIZED`, `INVALID_INPUT`, `NOT_FOUND`, `INTERNAL` (los usa `saveAreaLayout`)                               |
| `src/lib/edit-path.ts`                              | Puro: `safeReturnPath` (sin redirecciones abiertas), `editEnterHref`, `loginRedirectHref`                                                              |
| `src/app/(frontend)/editar/ubicar/route.ts`         | `GET /editar/ubicar?obra=…`: misma sesión que `entrar`; activa Draft Mode y redirige a la sala en modo ubicar ([`content-flows.md`](content-flows.md)) |
| `src/app/(frontend)/editar/entrar/route.ts`         | `GET`: valida la sesión, activa Draft Mode y redirige (307); sin sesión, al login del admin                                                            |
| `src/app/(frontend)/editar/salir/route.ts`          | `POST` (solo): desactiva Draft Mode y redirige (303) a la página del formulario                                                                        |
| `src/components/admin/EditInMuseum/`                | `EditAreaInMuseum` (ficha del área) y `EditMuseumNavLink` (navegación del admin)                                                                       |
| `src/components/admin/PlaceInMuseum/`               | `PlaceInMuseum` (ficha de la obra: ubicar/restaurar + ver en el museo; enchufado en `src/collections/Works.ts`)                                        |
| `src/collections/Areas.ts`, `src/payload.config.ts` | Enchufan los botones: `admin.components.edit.beforeDocumentControls` y `admin.components.afterNavLinks`                                                |
| `src/app/(payload)/admin/importMap.js`              | Regenerado con `pnpm generate:importmap`                                                                                                               |

## Flujo de datos

**Entrar** (botón "Editar en el museo" del admin → `GET /editar/entrar?a=/area/pintura`):

1. `safeReturnPath(a)`: solo rutas relativas del museo. Si no, `/museo`.
2. `editorFromHeaders(payload, request.headers)` → `payload.auth({ headers })`. Lee la cookie `payload-token` (o `Authorization: JWT …`). Cualquier error cuenta como "sin sesión".
3. **Sin sesión:** 307 a `/admin/login?redirect=/editar/entrar?a=…` sin tocar cookies. Payload, al iniciar sesión, vuelve a `redirect`, que entra de nuevo. Log `[edit] enter-denied path=…`.
4. **Con sesión:** `(await draftMode()).enable()` (cookie `__prerender_bypass`, httpOnly, dura la sesión del navegador) y 307 a la ruta. Log `[edit] enter user=<id> path=…`.
5. Con la cookie, Next re-ejecuta todo `'use cache'` sin guardarlo y responde `Cache-Control: private, no-cache, no-store…` (la vista del editor viene en P3.T3/T4).

**Salir** (`<form method="post" action="/editar/salir">` con el campo `a`; lo dibuja la `EditBar` de P3.T3):

1. `(await draftMode()).disable()` sin pedir sesión (salir siempre se puede).
2. 303 a `safeReturnPath(a)`: el navegador pide la página con `GET` y vuelve a salir de la caché pública. Log `[edit] exit path=…`.

**Acciones del servidor** (P3.T5 en adelante): primera línea `const user = await requireEditor('saveAreaLayout')`. Sin sesión lanza `ActionError('UNAUTHORIZED')` y loguea `[auth] unauthorized action=saveAreaLayout`; la acción lo devuelve como `{ ok: false, code: 'UNAUTHORIZED', message }`.

## Dónde se aplica cada regla

| ID         | Dónde (archivo:función)                                    | Test                                                                |
| ---------- | ---------------------------------------------------------- | ------------------------------------------------------------------- |
| A-41'      | `editar/entrar/route.ts:GET`, `editar/salir/route.ts:POST` | `tests/e2e/edit-enter.e2e.spec.ts` (AC-edit-01, AC-edit-03)         |
| A-41'      | `EditInMuseum.tsx` (botones del admin)                     | `EditInMuseum.test.tsx`, `tests/e2e/admin.e2e.spec.ts` (AC-edit-04) |
| A-50       | `auth.ts:editorFromHeaders`, `requireEditor`               | `tests/int/auth.int.spec.ts` (AC-save-02)                           |
| AC-edit-02 | `edit-path.ts:safeReturnPath`                              | `src/lib/edit-path.test.ts`, `edit-enter.e2e` (open redirect)       |

## Cómo depurar

- Logs: `[edit] enter user=… path=…`, `[edit] enter-denied path=…`, `[edit] exit path=…`, `[auth] unauthorized action=…`.
- ¿Estoy en modo edición? DevTools → Cookies → `__prerender_bypass`. Para salir a mano: borrar esa cookie.
- `/editar/entrar` manda siempre al login aunque haya sesión: la cookie `payload-token` es de otro dominio/puerto (por ejemplo, admin abierto en `127.0.0.1` y sitio en `localhost`), o el token venció (2 h por defecto).

## Trampas encontradas

- **No `next/link` para entrar ni salir.** El prefetch de un `<Link>` a `/editar/entrar` ejecutaría la ruta (que toca cookies); el de salir borraría la cookie antes del clic. Por eso son `<a>` y `<form method="post">`.
- **Redirecciones relativas.** Las rutas devuelven `new Response(null, { status, headers: { Location: '/ruta' } })` (relativa, válida en HTTP) en lugar de `NextResponse.redirect`, que exige una URL absoluta (y detrás de un proxy `request.url` puede no ser el host público). Next suma por su cuenta las cookies de `draftMode()` a la respuesta que devuelve el handler.
- **Cache Components:** un `GET` que no lee el pedido se prerenderiza. `entrar` lee `request.url` en la primera línea, así es siempre dinámico.
- **`/\x` y `%61dmin`.** Los navegadores convierten `/\evil.com` en `//evil.com`; `safeReturnPath` rechaza barras invertidas y valida la ruta ya decodificada y normalizada por `URL`.
- **El slug del botón es el guardado:** `useDocumentInfo().data` es el documento guardado (Payload lo actualiza al guardar); el formulario en curso no lo cambia.
- **Usuarios de los e2e:** `edit-enter.e2e` usa su propio usuario (`editUser`); si compartiera `testUser` con `admin.e2e`, el `afterAll` de uno borraría el usuario con la sesión del otro abierta.
- **Avisos "Unexpected cache miss after cache warming phase" con Draft Mode** (Next 16.4.6, `next start`). Al navegar en modo edición, el servidor loguea ese aviso (`console.warn`) para `/area/[slug]`, `/museo`, `/obra/[slug]`, `/serie/[slug]`. Sale del prefetch en tiempo de ejecución (`partialPrefetching`, fase `prerender-runtime` en `use-cache-wrapper.js`): con Draft Mode, `'use cache'` no guarda nada, así que la fase de "calentamiento" no llena la caché y la fase final no encuentra la entrada. Next deja un hueco dinámico. La página se ve bien y los visitantes no lo ven (sin la cookie no pasa). No es un bug de las claves de caché. P3.T3 lo investigó a fondo: no hay forma de apagarlo por página con `partialPrefetching`; queda como inofensivo ([`editor.md`](editor.md#avisos-unexpected-cache-miss-after-cache-warming-phase-investigado)).

## Pendiente (otras tareas de la Fase 3)

- ~~La rama de edición en `/area/[slug]`, `loadAreaEditState`/`projectShelf` y la `EditBar` con "Salir" y "Tu sesión venció"~~: hechas en P3.T3 ([`editor.md`](editor.md)).
- `draft.e2e` (AC-pub-19 / AC-edit-08): P3.T6.
