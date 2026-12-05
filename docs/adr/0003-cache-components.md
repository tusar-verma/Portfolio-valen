# ADR-0003: Cache Components con etiquetas (`'use cache'` + `cacheTag`)

- Fecha: 2026-12-04 · Estado: aceptada (pendiente de confirmar en un preview de Vercel, AC-pub-17)
- Afecta: A-15, A-15' (docs/design.md §13); `docs/specs/public-shared.md`

## Contexto

Las páginas públicas (Fase 2) se cachean y se invalidan por etiquetas desde los hooks de Payload. Next 16.4.6 reemplaza `unstable_cache` por Cache Components (`'use cache'`). Había que comprobar que el admin de Payload 3.94.2 funciona con el flag y que guardar en el admin invalida la página pública (spike P2.T0).

## Decisión

- `next.config.ts`: `cacheComponents: true` y `partialPrefetching: true`.
- Cada página tiene un componente `'use cache'` con `cacheLife('max')` y `cacheTag(...)` calculado **después** de leer los datos; `loadX` no usa `'use cache'`. `await params` dentro de `<Suspense>`; `generateStaticParams` devuelve los slugs (placeholder `__vacio__` si no hay).
- `revalidateTags` envía `revalidateTag(tag, 'max')` **dentro de `after()`**, tras esperar el commit. Un `revalidateTag` desde un temporizador suelto (el diseño anterior) se perdía: Next aplica las etiquetas pendientes al terminar el handler.

## Alternativas consideradas

- `unstable_cache` en dos pasadas (plan B): se mantiene como respaldo si en Vercel el admin o la invalidación fallan.
- `updateTag`: solo en acciones del servidor, no sirve para hooks.

## Consecuencias

- El admin funciona con el flag (e2e verdes); en consola hay un error ruidoso de `new Date()` en prerender del admin, sin efecto.
- Invalidación local verificada (~0,5 s); falta confirmarla en Vercel (ISR en CDN).
- La ruta `/prueba-cache/[slug]` es temporal y se borra tras verificar en Vercel.

## Verificación en Vercel (2026-12-04)

El dueño probó el spike en el preview de `fase-2/museo`:

1. Área nueva → nace deshabilitada (F-10) → la página da 404 (R-16, esperado).
2. Al activarla: la primera visita aún sirve el 404 cacheado y la siguiente muestra el área (stale-while-revalidate de `revalidateTag(tag, 'max')`).
3. Recargas sucesivas: la hora de render no cambia (sale de la caché, sin consultar la base).
4. Cambiar el nombre en el admin: tras 1–2 recargas aparece el nombre nuevo con otra hora.
5. El admin funciona con Cache Components.

Resultado: **decisión confirmada**; no hace falta el plan B. La página temporal y su e2e se borraron.
