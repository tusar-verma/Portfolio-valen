# Implementación: tema visual (P2.T1, P2.T3, P2.T5)

> Spec: `docs/specs/theme.md` (IDs V-01, V-04, V-06, D-04, D-05, A-15, A-15', A-45). Criterios `AC-theme-NN`.

**Idea:** todo lo que no dibuja el artista sale de **tokens CSS**. El artista elige en Ajustes → **Tema** un preset (Clásico, Nocturno, Bordó) o uno **personalizado**; al guardar, el sitio cambia en la visita siguiente, sin deploy.

## Archivos

| Archivo                                                  | Responsabilidad                                                                                                                                                                                                   |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/domain/theme.ts`                                    | **Puro, 100 % cobertura.** Tokens, `PRESETS`, `FONTS`, `contrastRatio`, `checkThemeContrast`, `assertThemeContrast` (`THEME_CONTRAST`), `resolveTheme`, `themeToCssVars`                                          |
| `src/styles/themes.css`                                  | Un bloque por preset (Clásico también es `:root`). Test de paridad con `PRESETS` (AC-theme-07). Al final, un 2.º bloque por preset con la **luz** (`--shadow-strength`, `--spot-strength`, `--vignette-strength`) |
| `src/styles/tokens.css`                                  | Tokens fijos (movimiento, espaciado, foco, **luz y volumen**: sombras, bisel, foco, viñeta, zócalo, inclinación), `.ctx-wall` / `.ctx-plaque`, `:focus-visible` con `--ctx-link`, regla global `[data-tilt]`      |
| `src/globals/Theme.ts`                                   | Global `theme`: `preset`, grupo `custom` (`basePreset`, `colors.*`, fuentes, `contrastReport`)                                                                                                                    |
| `src/hooks/theme/validateTheme.ts`                       | `beforeChange`: contraste del personalizado; `mergeThemeDoc` junta lo entrante con lo guardado (updates parciales por API)                                                                                        |
| `src/components/admin/ColorField/ColorField.tsx`         | Campo de admin: `<input type="color">` + hex sincronizados, muestras, error "Usá un color como #1f3340", "(del preset)" si está vacío                                                                             |
| `src/components/admin/ContrastReport/ContrastReport.tsx` | Campo `ui`: tabla de ratios en vivo + botón "Cargar los colores del preset base" (confirma si ya hay valores)                                                                                                     |
| `src/components/admin/lib/theme-form.ts`                 | Puente puro entre el estado del formulario y `resolveTheme`                                                                                                                                                       |
| `src/server/theme.ts`                                    | `getTheme()` cacheada: `'use cache'` + `cacheLife('max')` + `cacheTag('theme')`                                                                                                                                   |
| `src/app/(frontend)/layout.tsx`                          | Fuentes con `next/font/google`, `<html data-theme=… style=…>`, `generateViewport` (`themeColor` = pared)                                                                                                          |
| `src/migrations/*_theme_global`                          | Tabla `theme` y 4 enums                                                                                                                                                                                           |

## Cómo fluye

1. El admin guarda el global. `validateTheme` (antes de escribir): con `personalizado` resuelve los colores (vacío o inválido hereda del preset base) y corre `assertThemeContrast`. Un par ilegible lanza `DomainError('THEME_CONTRAST')`, que `withDomainErrors` convierte en 400 con el mensaje en español ("Contraste insuficiente: texto de cartela sobre cartela 3,1:1 (mínimo 4,5:1)").
2. Los hex se validan además por campo (`^#[0-9a-fA-F]{6}$`).
3. `afterChange: revalidateGlobal('theme')` emite la etiqueta `theme` (después del commit, ver `cache.md`).
4. El layout llama a `getTheme()`. Con preset: `data-theme="nocturno"` y nada inline (lo pinta `themes.css`). Con `personalizado`: `data-theme="personalizado"` y las 14 variables inline (12 colores + 2 fuentes) más `color-scheme`. Solo pasan hex válidos y claves de la lista cerrada (`themeToCssVars`).
5. Si la lectura falla, el layout usa Clásico y cachea ese resultado solo unos segundos (`cacheLife('seconds')`); el éxito se cachea con `max`.

## Avisos (no bloquean)

`frame / wall` < 3:1 es solo aviso. Se muestra en **dos lugares**: en vivo en el informe de contraste del admin (fila "marco sobre pared", "Aviso: el marco se pierde contra la pared") y, al guardar, en el log del servidor `[theme] warnings=frame-wall`. Payload no tiene un canal de avisos al guardar, así que el informe en vivo es el canal para la artista.

## Fuentes

Lista cerrada en `FONTS` (`domain/theme.ts`) y una llamada a `next/font/google` por fuente en el layout. Cada una expone `--font-<clave>`; el tema asigna `--font-display` / `--font-text` con un fallback del sistema. Solo Cormorant Garamond e Inter tienen `preload: true`.

## Agregar un preset

Una entrada en `PRESETS`, un bloque en `themes.css` y una opción (sale sola de `PRESET_KEYS` en el select). Los tests de paridad y de contraste fallan si el CSS diverge o el preset es ilegible.

## Trampas

- **Luz y volumen:** (1) un `outline` de enfoque propio del `<img>` no existe (el foco es del `<a>`), por eso el `outline` del marco por código no choca con `:focus-visible`; (2) las máscaras (`mask-image`) del foco del estante difuminan el borde superior, si no el degradé termina en una línea dura; (3) el `drop-shadow` sobre fondos grandes cuesta GPU: solo va en lo dibujado, nunca en el fondo de sala.
- **`beforeChange` global corre antes que la validación de campos.** Por eso `resolveTheme` tolera hex inválidos (heredan) y es la validación del campo la que los rechaza.
- **Updates parciales por API:** `data` trae solo lo enviado; `mergeThemeDoc` lo junta con `originalDoc` antes de calcular el contraste.
- **Rutas del importMap:** los componentes se referencian como `'/components/admin/ColorField/ColorField#ColorField'` (relativo a `baseDir` = `src`; cada componente vive en su carpeta desde 2026-12-05). Tras agregar uno, `pnpm generate:importmap`.
- **`color-scheme` inline:** el tema personalizado lo calcula por luminancia de la pared y lo pone en el `style` de `<html>`.
- **`useEffect` + `setState` rompe el lint** (`react-hooks/set-state-in-effect`): `ColorField` sincroniza el texto con el valor ajustando el estado durante el render.
- **`getTheme` vive en `src/server/theme.ts`** (la spec decía `queries/theme.ts` con `loadTheme`; no se tocó esa carpeta). Puede moverse sin cambiar el contrato.

## Luz y volumen (ajuste aprobado 2026-12-05)

Spec: sección "Luz y volumen" de `docs/specs/theme.md`. Cómo está hecho:

- **Una luz, todo derivado.** `--light-x/-y` (-1, -1) → `--shadow-dx/-dy` (= -luz × alcance). Los colores salen de los 12 tokens con `color-mix`, así que el tema **personalizado** los hereda sin pickers nuevos (sombra desde `--color-floor`, foco desde `--color-spot` + `--color-wall-accent`, bisel desde `--color-frame`). Lo único que no sigue al dueño en el personalizado son las intensidades (heredan las de Clásico).
- **Intensidades por preset en un 2.º bloque de `themes.css`.** El test de paridad exige que el primer bloque de cada preset tenga solo los 12 colores + 2 fuentes + `color-scheme` (cuenta las declaraciones) y toma el primer bloque que coincide, por eso la luz va en un bloque aparte, al final del archivo.
- **`box-shadow` vs `filter`.** Cajas por código (marco, estante, cartela, puerta genérica) usan `--shadow-frame` / `--shadow-plaque` (listas de `box-shadow`); lo dibujado (PNG/WebP con transparencia) usa `--filter-cast` (`drop-shadow`), que sigue el contorno real. Un `filter` por hover (brillo de V-06) debe **repetir** `var(--filter-cast)` delante, si no pisa la sombra.
- **Inclinación sin convertir nada en cliente.** Los componentes de servidor solo agregan `data-tilt` al link (`WorkLink`, `SeriesPage`, miniaturas). `TiltController` (una isla de cliente, montada en `(frontend)/layout.tsx`) escucha `pointermove` en el documento, mide la posición dentro de la `<img>` y escribe `data-tilt-active` + `--tilt-px/-py` en el `[data-tilt]`; el CSS global de `tokens.css` hace `perspective() rotateX() rotateY() translateZ()` sobre la `<img>` hija. Sin `data-tilt-active` no hay transform (la imagen vuelve con la transición; no hay un transform ocioso que cree un contexto de apilamiento).
- **Marco por código con filo interno.** Un `box-shadow` `inset` en una `<img>` queda debajo de la imagen, no se ve; el "hueco" se dibuja con `outline` de offset negativo (igual al borde), que se pinta encima.

## Tests

| Archivo                                                        | Cubre                                                                           |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `src/domain/theme.test.ts`                                     | AC-theme-01..07 (incluye paridad con `themes.css`), AC-theme-15 (luz y volumen) |
| `src/components/museum/TiltController/TiltController.test.tsx` | AC-theme-16 (inclinación con puntero fino, sin movimiento reducido)             |
| `tests/e2e/volume.e2e.spec.ts`                                 | AC-theme-17 (hover inclina; movimiento reducido no; sombra abajo-derecha)       |
| `src/components/admin/ColorField/ColorField.test.tsx`          | AC-theme-10                                                                     |
| `src/components/admin/lib/theme-form.test.ts`                  | Puente formulario → dominio                                                     |
| `tests/int/theme.int.spec.ts`                                  | AC-theme-08, acceso (lectura pública, edición con sesión)                       |

Pendientes de otras tareas: AC-theme-09 (`cache-tags.test.ts`), AC-theme-11..13 (e2e) y AC-theme-14 (`no-literals.test.ts`, cuando existan los componentes del museo).
