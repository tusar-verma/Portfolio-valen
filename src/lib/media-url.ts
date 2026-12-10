/**
 * URL pública de un archivo de medios en R2 (A-20, A-22'): `generateFileURL` de storage-s3 en
 * `payload.config.ts`. Módulo sin imports para poder probarlo sin Payload.
 *
 * Cada segmento va con `encodeURIComponent` (lo mismo que hace el `generateURL` propio de storage-s3
 * 3.94): un espacio sin codificar rompe el `srcset` (separa la URL del descriptor) y un `#` o un `?`
 * cortan la clave (fragmento o consulta) → 404.
 */
export function mediaFileURL(
  base: string,
  { filename, prefix }: { filename: string; prefix?: string | null },
): string {
  const segments = [...(prefix ? prefix.split('/') : []), filename]
    .filter((segment) => segment.length > 0)
    .map(encodeURIComponent)
  return `${base}/${segments.join('/')}`
}

/**
 * Campos que el `afterRead` de storage-s3 necesita para armar cada URL (`prefix` + `_objectKey` =
 * carpeta del objeto; `filename` = la URL principal). `Media.forceSelect` los agrega a todo `select`
 * (I3, revisión de subidas): sin ellos la URL sale sin la carpeta (404 en R2) o se lee la columna
 * `url` guardada (vieja si cambia `NEXT_PUBLIC_MEDIA_URL`).
 */
export const MEDIA_URL_FIELDS = { prefix: true, _objectKey: true, filename: true } as const
