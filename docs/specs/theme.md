# Spec: tema visual (tokens, presets y tema personalizado)

> Tarea(s): P2.T1, P2.T3, P2.T5 · Estado: **aprobada** (2026-12-04)
> IDs cubiertos: V-01, V-04, V-06, D-04, D-05, A-15, A-15', A-45
> Relacionadas: `docs/specs/public-shared.md` (dónde se aplica), `docs/implementation/cache.md` (etiquetas)

## Comportamiento

La interfaz que **no** dibuja el artista (fondos lisos, cartelas, marcos por código, navegación, foco) es una continuación del ambiente del museo: pared, piso, marco, cartela y luz de spot. Todo sale de **tokens CSS**. Los componentes nunca escriben un color, una fuente ni una sombra a mano.

El artista elige el tema en el admin (Ajustes → **Tema**): uno de tres presets o uno **personalizado** con selectores de color. Al guardar, todo el sitio cambia en la visita siguiente, sin deploy.

Lo dibujado (paredes, estantes, puertas, marcos dibujados, bichito) sigue saliendo de `visual-objects` y se reemplaza sin código (F-11). El tema solo pinta lo que no tiene dibujo, y los dibujos se apoyan encima.

## Tokens

### Color (los 12 que el tema personalizado puede cambiar)

Dos **contextos** con tokens separados: **pared** (fondo general) y **cartela** (fichas y textos de estante). El acento de la pared no sirve sobre una cartela clara: el dorado sobre crema de la demo daba 1,5:1.

| Token                      | Qué es                                        | Dónde se usa                                                  |
| -------------------------- | --------------------------------------------- | ------------------------------------------------------------- |
| `--color-wall`             | Pared                                         | Fondo de página y de salas sin fondo dibujado                 |
| `--color-wall-ink`         | Texto sobre pared                             | Títulos de sala, descripción de obra/serie, intro del área    |
| `--color-wall-ink-muted`   | Texto secundario sobre pared                  | Fechas, técnica, epígrafes, contadores                        |
| `--color-wall-accent`      | Acento decorativo (latón, oro)                | Títulos grandes, filetes, ornamentos, brillo del hover (V-06) |
| `--color-wall-link`        | Links y foco sobre pared                      | Links de texto, "ver toda la serie", anillo de foco           |
| `--color-floor`            | Piso / zócalo                                 | Franja inferior de escenas y salas, pie de página             |
| `--color-frame`            | Marco por código                              | Borde de `ArtImage` cuando no hay marco dibujado              |
| `--color-plaque`           | Fondo de cartela                              | Textos de estante, ficha de obra, carteles de puerta          |
| `--color-plaque-ink`       | Texto sobre cartela                           | Título y datos dentro de la cartela                           |
| `--color-plaque-ink-muted` | Texto secundario sobre cartela                | Año, técnica, "parte de las series"                           |
| `--color-plaque-accent`    | Links, foco y acento sobre cartela            | Links dentro de la cartela, anillo de foco en la cartela      |
| `--color-spot`             | Color de la luz de spot (se usa con opacidad) | Degradé radial sobre estantes y escenas; brillo de hover      |

**Contexto activo.** Los componentes no leen `--color-wall-*` ni `--color-plaque-*` directo: leen `--ctx-bg`, `--ctx-ink`, `--ctx-muted`, `--ctx-accent`, `--ctx-link`. Las clases `.ctx-wall` y `.ctx-plaque` los mapean. Así el mismo `<Plaque>` o link funciona en los dos fondos, y el foco usa el link del contexto (≥ 4,5:1, más de lo que pide WCAG 1.4.11).

### Fijos (no los cambia el tema personalizado)

- Fuentes: `--font-display`, `--font-text` (el tema elige de la lista cerrada, abajo).
- Movimiento (V-06): `--sway-deg: 2deg`, `--hover-scale: 1.03`, `--dur-fast: 150ms`, `--dur-base: 300ms`. Con `prefers-reduced-motion: reduce` valen `0deg`, `1`, `0ms` (D-05).
- Espaciado (`--space-1…6`), radio de cartela, sombras (`--shadow-frame`, `--shadow-plaque`, derivadas de `--color-floor` con `color-mix`), `--focus-width: 3px`.
- `color-scheme`: `light` o `dark`, según la luminancia de `--color-wall` (scrollbars y controles nativos).

## Presets

Valores dados por el dueño en **negrita**; el resto, derivados. Los tres presets se llaman Clásico, Nocturno y Bordó (decidido). Ratios WCAG calculados con la fórmula de luminancia relativa.

| Token              | Clásico (default)      | Nocturno             | Bordó                  |
| ------------------ | ---------------------- | -------------------- | ---------------------- |
| `wall`             | **#efe6d6** marfil     | **#1f3340** petróleo | **#5a1e2a** vino       |
| `wall-ink`         | **#2b2119**            | **#efe7d8**          | **#f4e9dc**            |
| `wall-ink-muted`   | #5c4a3a                | #c2c9cc              | #e0c9bf                |
| `wall-accent`      | **#9a6b2f** latón      | **#d1ad6d**          | **#e3c27f**            |
| `wall-link`        | #7f5522                | #d1ad6d              | #e3c27f                |
| `floor`            | **#7a5a3e** nogal      | **#2a1f19**          | **#2b1a14**            |
| `frame`            | **#5b4330**            | **#b08d57** oro      | **#c2a066** oro        |
| `plaque`           | #faf6ee                | #efe7d8              | **#f7efe2**            |
| `plaque-ink`       | #2b2119                | #1f2a30              | **#3a1520**            |
| `plaque-ink-muted` | #5c4a3a                | #4a5560              | #6b3a44                |
| `plaque-accent`    | #7f5522                | #7a5a1f              | #8a2a3a                |
| `spot`             | #fff4dc                | #f3d9a0              | #ffe2b0                |
| Fuente display     | **Cormorant Garamond** | **Fraunces**         | **Cormorant Garamond** |
| Fuente texto       | **Inter**              | Inter (decidido)     | Inter (decidido)       |

Contraste de los pares que se validan:

| Par                             | Mínimo | Clásico | Nocturno | Bordó |
| ------------------------------- | ------ | ------- | -------- | ----- |
| `wall-ink` / `wall`             | 4,5    | 12,71   | 10,64    | 10,60 |
| `wall-ink-muted` / `wall`       | 4,5    | 6,80    | 7,80     | 8,03  |
| `wall-link` / `wall`            | 4,5    | 5,26    | 6,17     | 7,43  |
| `wall-accent` / `wall` (grande) | 3      | 3,75    | 6,17     | 7,43  |
| `plaque-ink` / `plaque`         | 4,5    | 14,60   | 11,93    | 14,07 |
| `plaque-ink-muted` / `plaque`   | 4,5    | 7,81    | 6,19     | 7,95  |
| `plaque-accent` / `plaque`      | 4,5    | 6,04    | 5,16     | 7,44  |
| `frame` / `wall` (aviso)        | 3      | 7,40    | 4,23     | 5,15  |

Por qué Clásico tiene `wall-link` distinto de `wall-accent`: el latón #9a6b2f da 3,75:1 sobre marfil. Sirve para títulos grandes y ornamentos, no para links de texto chico. Como referencia del problema que resuelven los tokens de cartela: el acento de pared sobre la cartela da 1,72 (Nocturno) y 1,50 (Bordó).

## Global `theme` (Ajustes → "Tema")

- `preset`: select `clasico` · `nocturno` · `bordo` · `personalizado`. Default `clasico`.
- `custom` (grupo, visible solo si `preset = personalizado`):
  - `basePreset`: select de los tres presets, default `clasico`. Todo color o fuente **vacío** hereda del preset base.
  - `colors`: los 12 tokens de arriba, campos de texto con el componente `ColorField`. Validación: `^#[0-9a-fA-F]{6}$` (sin alfa, sin nombres CSS).
  - `fontDisplay`, `fontText`: select de la lista cerrada (vacío = el del preset base).
  - `contrastReport`: campo `ui` que muestra en vivo cada par, su ratio y si pasa.
- Acceso: lectura pública, edición con sesión. Hooks: `beforeChange` con el chequeo de contraste; `afterChange: revalidateGlobal('theme')`.
- Requiere (aprobado): `'theme'` en `GlobalName` de `src/lib/cache-tags.ts`, migración nueva y `pnpm generate:importmap`.

### Componente de admin `ColorField`

`src/components/admin/ColorField.tsx` (cliente, `useField` de `@payloadcms/ui`): un `<input type="color">` y un campo de texto hex **sincronizados**, con una muestra del color sobre la pared y sobre la cartela. Hex inválido: borde de error y mensaje "Usá un color como #1f3340". Vacío: muestra el valor heredado del preset base, atenuado, con "(del preset)".

Botón **"Cargar los colores del preset base"** (en el `contrastReport`): copia los 12 valores del preset base a los campos, para arrancar a editar desde ahí. Pide confirmación si ya hay valores cargados.

### Reglas de contraste (al guardar)

Funciones puras en `src/domain/theme.ts`; el mismo cálculo corre en vivo en el admin y en el servidor.

- **Error, no deja guardar** (texto: si falla, alguien no puede leer): los seis pares de texto ≥ 4,5:1 y `wall-accent / wall` ≥ 3:1 (solo se usa en títulos grandes: ≥ 24 px, o ≥ 18,66 px en negrita). Decidido por el dueño. Mensaje: `DomainError('THEME_CONTRAST', { pairs })` → "Contraste insuficiente: texto de cartela sobre cartela 3,1:1 (mínimo 4,5:1)".
- **Aviso, deja guardar** (decorativo): `frame / wall` < 3:1 ("el marco se pierde contra la pared"). Se ve en el `contrastReport`; no bloquea (decidido).
- Solo se valida con `preset = personalizado`. Los presets están probados por test.

## Fuentes (lista cerrada)

| Clave         | Fuente             | Uso     |
| ------------- | ------------------ | ------- |
| `cormorant`   | Cormorant Garamond | display |
| `fraunces`    | Fraunces           | display |
| `playfair`    | Playfair Display   | display |
| `inter`       | Inter              | texto   |
| `source-sans` | Source Sans 3      | texto   |
| `lora`        | Lora               | texto   |

Se cargan con `next/font/google` (se descargan en el build y se sirven desde el propio sitio: ningún pedido a Google en runtime). Cada fuente expone una variable (`--font-cormorant`…) en `<html>`, con `display: 'swap'` y `preload: false` salvo las dos del preset por defecto. El tema solo asigna `--font-display: var(--font-fraunces)`. El navegador descarga solo las fuentes que se usan. La lista es la propuesta, aprobada tal cual; Lora (serif) es aceptable para textos largos. Agregar una fuente = una entrada en la lista + una llamada a `next/font` (con código, a propósito: es lista cerrada).

## Cómo se aplica

1. `src/app/(frontend)/layout.tsx` resuelve el tema con un componente cacheado (`'use cache'` + `cacheLife('max')` + `cacheTag('theme')`, ver `public-shared.md`) que llama a `loadTheme` → `resolveTheme(global)`. Guardar el global emite `theme` y se regenera el cascarón de todas las páginas.
2. `<html lang="es" data-theme="nocturno" class="{variables de fuentes}">`.
3. Presets: sus valores viven en `src/styles/themes.css` como bloques `[data-theme='nocturno'] { --color-wall: … }`. Clásico también es `:root` (si el global falla o está vacío, el sitio se ve con Clásico, nunca sin estilo).
4. Personalizado: `data-theme="personalizado"` + `style` en `<html>` con las 12 variables y las 2 de fuente, armadas por `themeToCssVars()`. Solo pasan hex válidos y claves de la lista cerrada: nada de texto libre llega al CSS (sin inyección).
5. `generateViewport` pone `themeColor` = `wall` (barra del navegador en el celular).

**Extensibilidad:** agregar un preset = un bloque en `themes.css` + una entrada en `PRESETS` (`src/domain/theme.ts`) + una opción en el select. Un test de paridad compara `themes.css` con `PRESETS` y corre el chequeo de contraste sobre cada preset, así que no se puede agregar uno ilegible.

## Criterios de aceptación

| ID          | Criterio                                                                                                                                 | Test                                        |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| AC-theme-01 | `contrastRatio('#2b2119', '#efe6d6')` ≈ 12,71; es simétrica y da 21 para negro/blanco                                                    | `src/domain/theme.test.ts`                  |
| AC-theme-02 | Los tres presets pasan todos los pares de error; Clásico, Nocturno y Bordó dan los ratios de la tabla (±0,01)                            | `src/domain/theme.test.ts`                  |
| AC-theme-03 | `checkThemeContrast` devuelve error si un par de texto < 4,5 o `wall-accent` < 3, y solo aviso si `frame / wall` < 3                     | `src/domain/theme.test.ts`                  |
| AC-theme-04 | `resolveTheme`: un color vacío o inválido hereda del preset base; una fuente fuera de la lista también; sin global → Clásico             | `src/domain/theme.test.ts`                  |
| AC-theme-05 | `themeToCssVars` solo emite claves conocidas con hex válidos (un valor `red;}body{…` no pasa)                                            | `src/domain/theme.test.ts`                  |
| AC-theme-06 | `color-scheme` es `dark` para Nocturno y Bordó, `light` para Clásico                                                                     | `src/domain/theme.test.ts`                  |
| AC-theme-07 | Paridad: cada bloque de `themes.css` tiene exactamente los valores de `PRESETS`                                                          | `src/domain/theme.test.ts`                  |
| AC-theme-08 | Guardar el global con `personalizado` y un par de texto ilegible falla con `THEME_CONTRAST` (400, mensaje en español); con aviso, guarda | `tests/int/theme.int.spec.ts`               |
| AC-theme-09 | Guardar el global emite la etiqueta `theme`                                                                                              | `src/lib/cache-tags.test.ts`                |
| AC-theme-10 | `ColorField`: el selector y el texto hex se sincronizan; un hex inválido muestra el error y no actualiza el valor                        | `src/components/admin/ColorField.test.tsx`  |
| AC-theme-11 | E2E: elegir Nocturno en el admin → la home tiene `data-theme="nocturno"` en la visita siguiente, sin deploy                              | `tests/e2e/theme.e2e.spec.ts`               |
| AC-theme-12 | E2E: con `personalizado`, `<html>` tiene las variables inline y el fondo computado de `body` es el `wall` elegido                        | `tests/e2e/theme.e2e.spec.ts`               |
| AC-theme-13 | D-04 / D-05: el foco visible usa `--ctx-link`; con `prefers-reduced-motion` las variables de movimiento quedan en 0                      | `tests/e2e/a11y.e2e.spec.ts`                |
| AC-theme-14 | Ningún archivo de `src/components/museum/**` tiene colores literales (`#hex`, `rgb(`) — chequeo de lint o test                           | `src/components/museum/no-literals.test.ts` |

## Fuera de alcance

- Tema por área o por sala (todas usan el global). Modo claro/oscuro automático según el sistema.
- Fuentes subidas por el artista (la lista es cerrada).
- Estilos del admin de Payload (no se tematiza).

## Decisiones del dueño

1. **Contraste que bloquea el guardado:** los pares de texto ≥ 4,5:1 y `wall-accent` (títulos grandes) ≥ 3:1 son error y no dejan guardar. `frame / wall` < 3:1 es solo aviso.
2. **Fuentes:** la lista cerrada (Cormorant, Fraunces, Playfair / Inter, Source Sans 3, Lora) está aprobada.
3. **Fuente de texto:** Inter en Nocturno y Bordó (y en Clásico).
4. **Presets:** se llaman Clásico, Nocturno y Bordó; la opción "C" fue descartada por el dueño.
5. **Etiquetas de caché:** el global `'theme'` emite la etiqueta `theme` (`src/lib/cache-tags.ts`).
