# ADR-0002: Subidas directas a R2 y tamaños generados en el servidor (cierra S-1)

- Fecha: 2026-12-04 · Estado: aceptada
- Afecta: A-21', A-22', A-23', A-25 (docs/design.md §13)

## Contexto

Vercel limita el cuerpo de una petición a ~4,5 MB y las fotos de obra pesan más. Hacía falta confirmar, sobre R2 real y en Vercel, que el adaptador `@payloadcms/storage-s3` 3.94.2 con `clientUploads` sube directo desde el navegador y que igual se generan los tamaños de imagen (spike S-1).

## Decisión

- `s3Storage` con `clientUploads: true`, `disablePayloadAccessControl: true` (se sirve desde la URL pública del bucket), `forcePathStyle`, checksum `WHEN_REQUIRED` y **`alwaysInsertFields: true`**.
- `media` genera `thumb` (400), `shelf` (800) y `detail` (1600) en WebP q82, `withoutEnlargement`. Sin tamaño `og`.
- Solo tipos raster: JPEG, PNG, WebP, GIF, AVIF (sin SVG, que admite scripts).
- `sharp.cache(false)` en `payload.config.ts`.
- `alt` opcional (A-25).

## Evidencia

- Código de Payload 3.94.2 (`getFileContentRequirement`): con `imageSizes` y almacenamiento externo, el servidor descarga el original completo del bucket antes de generar los tamaños.
- Local (Windows) y preview de Vercel (Neon `preview` + `museo-media-dev`):
  - JPEG 6000×4000 de 28 MB → original intacto + 400×267, 800×533, 1600×1067. El usuario midió unos 4–6 s por subida en Vercel.
  - WebP animado de 24 cuadros, 600×600 → todos los tamaños conservan los 24 cuadros, el delay y el loop; no se agranda.

## Problemas encontrados y solución

| Problema                                                  | Causa                                                                                | Solución                                                                                        |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `PUT` a R2 falla ("Failed to fetch")                      | Payload envía `If-None-Match: *` y el CORS no lo permitía; un origen con barra final | CORS con `content-type` + `if-none-match`, orígenes sin `/` final (`docs/setup/environment.md`) |
| Columnas `prefix`/`_objectkey` ausentes en producción     | El plugin solo agrega sus campos si está habilitado, y la migración se generó sin R2 | `alwaysInsertFields: true` + migración `media_sizes_storage_fields`                             |
| `EBUSY` / `UNKNOWN open` en archivos temporales (Windows) | La caché de sharp mantiene abiertos los archivos                                     | `sharp.cache(false)`                                                                            |
| Miniatura del admin con error 500                         | `adminThumbnail: 'thumb'` arma una URL local                                         | `adminThumbnail` como función que devuelve `sizes.thumb.url`                                    |
| Tamaño `og` de un animado: 1200×15120                     | sharp apila los cuadros al pasar a JPEG                                              | Se quita `og`; la imagen para redes se genera en la Fase 2 (`opengraph-image`)                  |

## Alternativas consideradas

- Redimensionar en el navegador (A-22 a): no hizo falta para que funcione; queda como optimización de velocidad (`docs/todo.md`).
- Subida manual con URL firmada propia: innecesaria, el adaptador ya lo resuelve.

## Consecuencias

- Las animaciones del artista se exportan como **WebP animado**, no APNG (actualizar la guía del artista, §9.5).
- Cada imagen grande tarda unos segundos en guardarse: hace falta un indicador de progreso (P4.T2; en el admin, `docs/todo.md`).
- Agregar un tamaño de imagen = nueva migración. Los tamaños viejos no se regeneran solos (script futuro si hace falta).

## Nota (2026-12-10): el lado cliente propio de P4.T2 y la revisión de subidas

- **Por qué P4.T2 reimplementa el cliente** (`src/lib/upload.ts`) en vez de usar el de storage-s3: `createClientUploadHandler` / `S3ClientUploadHandler` es un provider de React **solo para el admin** (se registra con `useUploadHandlers` dentro del formulario de Payload); el modo edición no monta ese formulario. Se replicó el mismo protocolo (URL firmada → `PUT` → `POST /api/media` con `clientUploadContext` y el recibo firmado), verificado en `node_modules`. Riesgo: los tests usan dobles y nada avisa si Payload cambia el protocolo → contrato pendiente (`docs/todo.md`, UP-M7) y lista "Al actualizar Payload" en `docs/implementation/content-flows.md`.
- **Revisión de subidas** (sin cambiar la decisión): el cliente sube con un nombre único (slug ASCII + sufijo al azar) porque Payload deduplica el nombre al firmar y otra vez al crear (dos subidas en paralelo del mismo nombre divergían → original 404); `generateFileURL` codifica cada segmento de la ruta; `Media.forceSelect` trae siempre `prefix`, `_objectKey` y `filename`; el servidor rechaza > 60 MB también en la Local API y en el `POST` de `clientUploads`; en Vercel las `S3_*` son obligatorias. Detalle en `docs/implementation/content-flows.md`, "Revisión de subidas".
- **Sin comprobar todavía:** que R2 exija el `Content-Length` firmado (UP-M3 en `docs/todo.md`).
