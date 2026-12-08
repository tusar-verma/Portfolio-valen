# Implementación: páginas públicas (P2.T4–T6)

Rutas del museo en `src/app/(frontend)/`. Spec: `docs/specs/` (AC-entrance, AC-pub, AC-work, AC-theme).

## Rutas y qué es cada una (`pnpm build`)

| Ruta                           | Build | Por qué                                                                        |
| ------------------------------ | ----- | ------------------------------------------------------------------------------ |
| `/`, `/museo`, `/deposito`     | ○     | Todo cacheado con `'use cache'` + etiquetas; sin datos de la petición          |
| `/area/[slug]`                 | ◐     | Shell estático; `await params` dentro de `<Suspense>`; contenido cacheado      |
| `/obra/[slug]`                 | ◐     | Igual; `?serie=` se lee solo en slots (`SerieBackSlot`, `SerieArrowsSlot`)     |
| `/serie/[slug]`                | ◐     | Igual; `?desde=` se lee solo en `BackSlot`                                     |
| `/obra/[slug]/opengraph-image` | ●     | JPEG 1200x630 compuesto con sharp (`src/server/og.ts`), cacheado               |
| `generateStaticParams`         | —     | Devuelve el placeholder `__vacio__` (Cache Components exige al menos un param) |

## Patrón de caché por página

- Los loaders devuelven `{ data, tags }`; `cacheTag(...tags)` se llama después de leer.
- `notFound()` queda fuera del scope cacheado. Un 404 cacheado también lleva sus etiquetas.
- Slots dinámicos (`searchParams`) se pasan como props/children a componentes cacheados sin leerse dentro (pass-through).
- `generateMetadata` usa helpers cacheados `getXMeta(slug)` con las mismas etiquetas. Título: `%s · {site.title}`.
- `layout.tsx`: `lang="es"`, `MotionProvider`, `ViewTransitionBoundary`.

## Detalles

- Escena (entrada y `/museo`): `y` de cada objeto y puerta es su **base** (ADR 0004); `SceneStage` los sube con `translateY(-100%)`.
- Entrada: `SceneStage`; si ningún objeto tiene link, un aviso con "Entrar al museo".
- `/museo`: puertas en `extras`; vacío: "El museo se está armando. Volvé pronto.".
- Obra: `WorkGallery` (cliente, `<dialog>`); sin JS las demás imágenes van en `<noscript>`. AC-work-14: nunca muestra tags.
- Serie: la portada se ve **entera** (`object-fit: contain`, `max-height: 60dvh`, centrada sobre `--color-wall`); antes era un banner recortado (ajuste 2026-12-05).
- Depósito: `StorageViewer` (cliente) con fallback `<noscript>` (`#obra-n`); `noindex`.
- OG (AC-pub-16): arte contenido sobre el color de pared; el texto elige tinta con `colorSchemeFor`.
- Draft Mode no rompe las páginas (AC-pub-19).
- `not-found.tsx` temático: "Esta sala no existe o está cerrada".

## Trampas

- **Soft 404 en la primera visita** a un slug no listado: con partialPrefetching/ISR se sirve el shell (200); el 404 real llega desde la segunda visita. Los e2e usan `expect.poll`.
- **Slots en streaming necesitan JS:** sin JS el contenido streameado no reemplaza el fallback, así que queda el link "volver" por defecto y no aparecen flechas de serie.
- Next 16 mantiene páginas visitadas ocultas en el DOM (Activity): en e2e usar `:visible`.
- Imágenes de estante: `.item { height: 100% }` (con `max-height` desbordaban y tapaban otros estantes).
- Objetos de escena: la imagen debe llenar el ancho `%` del objeto (`.art { width: 100% }`).
- `typecheck` corre `next typegen` antes de `tsc` (tipos `PageProps<'/ruta'>`).

## Pendiente

- AC-pub-19 `draft.e2e`: la ruta `/editar/entrar` ya existe (P3.T2, [`auth.md`](auth.md)); el e2e va en P3.T6 (AC-edit-08).
- AC-pub-15/17: contra un preview de Vercel.
- OG solo para `/obra`.
