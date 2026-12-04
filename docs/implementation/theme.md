# Implementación: tema visual (P2.T1, P2.T3, P2.T5)

> Spec: `docs/specs/theme.md` (IDs V-01, V-04, V-06, D-04, D-05, A-15, A-15', A-45). Criterios `AC-theme-NN`.

**Idea:** todo lo que no dibuja el artista sale de **tokens CSS**. El artista elige en Ajustes → **Tema** un preset (Clásico, Nocturno, Bordó) o uno **personalizado**; al guardar, el sitio cambia en la visita siguiente, sin deploy.

## Archivos

| Archivo                                   | Responsabilidad                                                                                                                                                          |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/domain/theme.ts`                     | **Puro, 100 % cobertura.** Tokens, `PRESETS`, `FONTS`, `contrastRatio`, `checkThemeContrast`, `assertThemeContrast` (`THEME_CONTRAST`), `resolveTheme`, `themeToCssVars` |
| `src/styles/themes.css`                   | Un bloque por preset (Clásico también es `:root`). Test de paridad con `PRESETS` (AC-theme-07)                                                                           |
| `src/styles/tokens.css`                   | Tokens fijos (movimiento, espaciado, sombras, foco), `.ctx-wall` / `.ctx-plaque`, `:focus-visible` con `--ctx-link`                                                      |
| `src/globals/Theme.ts`                    | Global `theme`: `preset`, grupo `custom` (`basePreset`, `colors.*`, fuentes, `contrastReport`)                                                                           |
| `src/hooks/theme/validateTheme.ts`        | `beforeChange`: contraste del personalizado; `mergeThemeDoc` junta lo entrante con lo guardado (updates parciales por API)                                               |
| `src/components/admin/ColorField.tsx`     | Campo de admin: `<input type="color">` + hex sincronizados, muestras, error "Usá un color como #1f3340", "(del preset)" si está vacío                                    |
| `src/components/admin/ContrastReport.tsx` | Campo `ui`: tabla de ratios en vivo + botón "Cargar los colores del preset base" (confirma si ya hay valores)                                                            |
| `src/components/admin/theme-form.ts`      | Puente puro entre el estado del formulario y `resolveTheme`                                                                                                              |
| `src/server/theme.ts`                     | `getTheme()` cacheada: `'use cache'` + `cacheLife('max')` + `cacheTag('theme')`                                                                                          |
| `src/app/(frontend)/layout.tsx`           | Fuentes con `next/font/google`, `<html data-theme=… style=…>`, `generateViewport` (`themeColor` = pared)                                                                 |
| `src/migrations/*_theme_global`           | Tabla `theme` y 4 enums                                                                                                                                                  |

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

- **`beforeChange` global corre antes que la validación de campos.** Por eso `resolveTheme` tolera hex inválidos (heredan) y es la validación del campo la que los rechaza.
- **Updates parciales por API:** `data` trae solo lo enviado; `mergeThemeDoc` lo junta con `originalDoc` antes de calcular el contraste.
- **Rutas del importMap:** los componentes se referencian como `'/components/admin/ColorField#ColorField'` (relativo a `baseDir` = `src`). Tras agregar uno, `pnpm generate:importmap`.
- **`color-scheme` inline:** el tema personalizado lo calcula por luminancia de la pared y lo pone en el `style` de `<html>`.
- **`useEffect` + `setState` rompe el lint** (`react-hooks/set-state-in-effect`): `ColorField` sincroniza el texto con el valor ajustando el estado durante el render.
- **`getTheme` vive en `src/server/theme.ts`** (la spec decía `queries/theme.ts` con `loadTheme`; no se tocó esa carpeta). Puede moverse sin cambiar el contrato.

## Tests

| Archivo                                    | Cubre                                                     |
| ------------------------------------------ | --------------------------------------------------------- |
| `src/domain/theme.test.ts`                 | AC-theme-01..07 (incluye paridad con `themes.css`)        |
| `src/components/admin/ColorField.test.tsx` | AC-theme-10                                               |
| `src/components/admin/theme-form.test.ts`  | Puente formulario → dominio                               |
| `tests/int/theme.int.spec.ts`              | AC-theme-08, acceso (lectura pública, edición con sesión) |

Pendientes de otras tareas: AC-theme-09 (`cache-tags.test.ts`), AC-theme-11..13 (e2e) y AC-theme-14 (`no-literals.test.ts`, cuando existan los componentes del museo).
