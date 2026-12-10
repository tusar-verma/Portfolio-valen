# Implementación: scripts

> Spec: `docs/specs/content-model.md` (P1.T8, P1.T4b) · Tareas: P1.T4b, P1.T8

## Archivos

| Archivo                                               | Responsabilidad                                                                    |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `scripts/trace.ts`, `trace-lib.ts`                    | `pnpm trace`: de cada ID del diseño a las specs y tests que lo mencionan           |
| `scripts/seed/seed.ts`                                | `pnpm seed`: CLI único (provisorios + sala de demostración)                        |
| `scripts/seed/seed-placeholders-lib.ts`, `-repair.ts` | `seedPlaceholders`: dibujos provisorios y contenido de ejemplo                     |
| `scripts/seed/seed-demo-lib.ts`                       | `seedDemo`: sala "Pruebas" (carrusel, obra encimada, resumen)                      |
| `scripts/seed/import.ts`, `import-lib.ts`             | `pnpm seed:import`                                                                 |
| `scripts/seed/seed-lib.ts`                            | Compartido: `writeOpts`, `findOne`, `Report`, `lexicalFromText`, `isLocalDatabase` |
| `scripts/admin-reset-password.ts`, `-lib.ts`          | `pnpm admin:reset-password` (ver [`accounts.md`](accounts.md))                     |
| `scripts/seed/generate-placeholders.ts`               | `pnpm placeholders:generate`                                                       |
| `scripts/seed/assets/placeholders/*.webp`             | Los 15 dibujos provisorios que sube el seed                                        |

Todo lo de carga de datos vive en `scripts/seed/` (2026-12-09).

## El patrón CLI / lib

Cada script se parte en dos:

- `<nombre>.ts` es el **CLI**: lee argumentos, carga `.env` (`dotenv.config()`), hace `import('../../src/payload.config')` **dinámico** (después de cargar el entorno, porque `payload.config.ts` valida las variables al importarse), `getPayload`, llama a la lib y hace `payload.destroy()` + `process.exit`.
- `<nombre>-lib.ts` es la **lógica**: recibe `payload` como parámetro y no sabe de argumentos ni de `process`. Por eso los tests de integración la llaman directo (`seedPlaceholders(payload)`, `importDir(payload, dir)`, `resetPassword(payload, …)`).

## Qué base y qué bucket usan

Los scripts de Payload (`seed`, `seed:import`, `admin:reset-password`) leen el **`.env` local**: base `pg-dev` (:5434) y, si las `S3_*` están cargadas, **el bucket de desarrollo de R2** (`museo-media-dev`). Con las `S3_*` vacías, suben a `./media`. Para apuntarlos a otra base, pasá `DATABASE_URL` en la línea (ver `docs/setup/admin-accounts.md`). Los tests **no** los usan sobre `.env`: `vitest.setup.ts` carga `test.env`.

`pnpm seed` además acepta `--env <archivo>` para usar otras variables (p. ej. la base `preview`, ver [`docs/setup/environment.md`](../setup/environment.md#5-cargar-datos-de-ejemplo-en-preview)). Si `DATABASE_URL` no es local (`isLocalDatabase`), exige `--remoto` y corre con `NODE_ENV=production`: `@payloadcms/db-postgres` solo saltea el _schema push_ en producción, y en Neon el esquema es solo de migraciones.

## Comandos

| Comando                                               | Qué hace                                                                                                                                                                                                                                          | Idempotente                                                                 |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `pnpm trace [--strict] [--id R-03]`                   | Lista, por ID, specs y tests. `--strict` sale con 1 si una `R-xx` no tiene test o una `F-xx` no tiene spec                                                                                                                                        | sí (solo lee)                                                               |
| `pnpm seed [--env <archivo>] [--sin-demo] [--remoto]` | Todo en un comando: dibujos provisorios (V-09) y contenido de ejemplo, y después el área "Pruebas" para revisar el editor (series de 8 obras en carrusel, una a escala 2, D-17/D-18; obras con y sin resumen, D-16). `--sin-demo` omite "Pruebas" | **sí**; los estantes de "Pruebas" solo se crean si el área no tiene ninguno |
| `pnpm seed:import <carpeta> [--dry-run]`              | Carga masiva `area/obra/*.jpg` + `obra.yml` (A-24)                                                                                                                                                                                                | **sí**, por slug                                                            |
| `pnpm placeholders:generate`                          | Redibuja los WebP de `scripts/seed/assets/placeholders/` (SVG en memoria → sharp)                                                                                                                                                                 | sí (determinista)                                                           |
| `pnpm admin:reset-password <email>`                   | Fija contraseña y desbloquea (A-51)                                                                                                                                                                                                               | sí                                                                          |
| `pnpm migrate:create <nombre>` / `pnpm migrate`       | Crear / aplicar migraciones (ver [`content-model.md`](content-model.md#migraciones))                                                                                                                                                              | `migrate` aplica solo las pendientes                                        |
| `pnpm migrate:prod`                                   | `payload migrate` con `DATABASE_URL = DATABASE_URL_UNPOOLED`                                                                                                                                                                                      | ídem                                                                        |
| `pnpm vercel-build`                                   | Lo que corre Vercel: `migrate:prod` y después `build`                                                                                                                                                                                             | —                                                                           |

Los ejemplos:

```bash
pnpm trace --id R-12
pnpm seed
pnpm seed --env .env.preview.local --remoto
pnpm seed:import ./mis-obras --dry-run
pnpm seed:import ./mis-obras
```

## `pnpm seed`: provisorios (`seedPlaceholders`)

`seedPlaceholders(payload, { dir? })` en `seed-placeholders-lib.ts`. Crea, en este orden, siempre **buscando antes por una clave estable**:

| Pieza                                                                      | Clave de idempotencia                                                   |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 15 medios (la puerta: `door-rect-idle/hover.webp`)                         | `media.credit = "Provisorio V-09 · <archivo>"`                          |
| Objetos visuales (puerta, estante en 3 partes, 2 fondos, fachada, bichito) | `name`                                                                  |
| Globals `hall`, `entrance`, `mascot`, `storage`                            | solo se completan **si están vacíos** (no pisa lo que editó la artista) |
| Áreas "Pintura" y "Dibujo" (`active`)                                      | `slug`                                                                  |
| 4 obras (`published`)                                                      | `slug`                                                                  |
| Serie "Estudios de color" (mezcla las dos áreas)                           | `slug`                                                                  |
| 6 estantes (2 de obra + 1 de serie por área, en grilla de 24 sin pisarse)  | por `work`, o `area` + `series`                                         |

Devuelve un `Report { created[], skipped[], repaired[] }`; el CLI imprime `[seed] created=N skipped=M` y, si reparó algo, `[seed] repaired: …`. Correrlo dos veces no duplica nada (`AC-cm-09`). Los dibujos son WebP propios: **sin SVG**, porque `media` lo rechaza.

Ojo: un estante de ejemplo que se quitó en el editor **vuelve a crearse** al correr el seed (la clave es la obra o la serie, no un registro de "ya sembrado").

### Sala de demostración (`seedDemo`, 2026-12-09)

`seedDemo(payload, report)` en `seed-demo-lib.ts`, después de `seedPlaceholders` (usa sus medios, puerta, pared y estante; si faltan, error). Crea el área "Pruebas" (puerta en `x 37`, entre Pintura y Dibujo), 8 obras "Prueba 1…8", las series "Carrusel de prueba" y "Serie con obra grande" (las mismas 8 obras) y las obras "Obra con resumen" (`showAbstract`) y "Obra sin descriptor" (casilla marcada, descripción corta vacía). Idempotente por `slug`. Los 4 estantes (serie de 12 columnas → carrusel; dos de obra; serie de 16 columnas con la tercera obra a escala 2) se crean **solo si el área no tiene estantes**: así no pisa lo que se acomodó en el editor. Test: `seed.int.spec.ts` (AC-cm-09).

### Coordenadas en semántica de base y reparación (2026-12-05, [ADR 0004](../adr/0004-escena-anclada-por-la-base.md))

El seed escribe `y` como la **base** del objeto: fachada `y = 100`, ancho 100; puerta del museo `x 42, y 90, ancho 16` (de pie sobre el suelo de la fachada, ~90 %); puertas de las áreas y del depósito `y = HALL_STRIP_Y (90)`, ancho 12 (todas en la misma línea de piso). Serie en `{ x 0, y 6, w 24, h 4 }` (debajo de la cartela de las obras).

Después de crear, `repairLegacyLayout` (`scripts/seed/seed-placeholders-repair.ts`) corrige lo que dejó una versión **vieja** del seed, **solo si el valor es exactamente el que ella escribía**; si el dueño lo tocó (aunque sea un decimal), no se toca. Idempotente: con los valores nuevos no hay nada que reparar.

| Qué                                     | Valor viejo (exacto)                                    | Valor nuevo      |
| --------------------------------------- | ------------------------------------------------------- | ---------------- |
| Entrada: fachada                        | `x 0, y 0, ancho 100, z 0` sin link                     | `y 100`          |
| Entrada: puerta del museo               | `x 42, y 38, ancho 16, z 1, link /museo`                | `y 90`           |
| Áreas Pintura / Dibujo: `hallPlacement` | `x 18` / `x 56`, `y 52, ancho 12, z 1, layer 0`         | `y 90`           |
| Depósito: `hallPlacement`               | `x 84, y 52, ancho 10, z 1, layer 0`                    | `y 90, ancho 12` |
| Estante de la serie (Pintura y Dibujo)  | `grid { 0, 4, 24, 4 }` (pisaba la cartela de las obras) | `y 6`            |

**Puerta rectangular (ADR 0005).** El dibujo provisorio de la puerta pasó de cápsula (`door-idle/hover.webp`) a una puerta recta (`door-rect-idle/hover.webp`), y la fachada de la entrada (`entrance-facade.webp`, con el hueco en arco) a `entrance-facade-rect.webp` con el hueco recto: archivos nuevos = marcas nuevas en `media.credit`, así que las bases existentes suben los medios nuevos sin tocar los viejos (quedan en la biblioteca; se pueden borrar a mano). `repairDoorArt` repunta cada estado de la "Puerta provisoria" y de la "Fachada provisoria" **solo si ese estado sigue apuntando al medio con la marca vieja**:

| Estado                            | Medio viejo (marca `Provisorio V-09 · …`) | Medio nuevo                 |
| --------------------------------- | ----------------------------------------- | --------------------------- |
| Puerta, `idle`                    | `door-idle.webp`                          | `door-rect-idle.webp`       |
| Puerta, `hover`                   | `door-hover.webp`                         | `door-rect-hover.webp`      |
| `idle` de la "Fachada provisoria" | `entrance-facade.webp` (entrada en arco)  | `entrance-facade-rect.webp` |

Si el dueño cambió el dibujo de un estado (otro medio), ese estado no se toca. Informa `visual:Puerta provisoria idle door-idle.webp -> door-rect-idle.webp` (y `hover`) en `[seed] repaired`. Test: `tests/int/seed.int.spec.ts` (AC-hall-15).

Si la reparación del estante falla (algo ya ocupa esas celdas), queda en `skipped` como `repair-failed:shelf:…` y no se toca.

## `seed:import` y el formato `obra.yml`

Estructura de la carpeta:

```
mis-obras/
  pintura/                 ← una carpeta por área
    area.yml               ← opcional: { name: "Pintura al óleo" }
    mar-azul/              ← una carpeta por obra
      obra.yml             ← obligatorio
      frente.png
      detalle.png
  dibujo/
    boceto-uno/
      obra.yml
      01.png
```

- Sin `area.yml`, el nombre del área sale de la carpeta (`humanize`: `mar-azul` → "Mar azul"). El slug sale de `slugify(nombre)`.
- Extensiones aceptadas: `.jpg .jpeg .png .webp .gif .avif`.
- Si el `obra.yml` no trae `images`, se usan **todas** las imágenes de la carpeta por orden alfabético (la primera `principal`, el resto `detalle`).

Ejemplo completo de `obra.yml` (es el de `tests/fixtures/import/pintura/mar-azul/`):

```yaml
title: Mar azul # obligatorio
status: published # draft (default) | published
date:
  year: 2024 # 0-9999
  month: 5 # opcional, 1-12
  circa: false # opcional
technique: Óleo
materials: Óleo sobre tela
dimensions: 40 x 30 cm
shortDescription: Un mar en calma.
description: | # texto plano; los párrafos se separan con línea en blanco
  Primer párrafo de la obra.

  Segundo párrafo.
tags: [Mar, Azul] # se crean si no existen
images: # opcional; cada archivo debe existir en la carpeta
  - file: frente.png
    role: principal # principal | detalle | proceso | ambiente
    caption: Vista general
  - file: detalle.png
    role: detalle
```

Qué hace `importDir(payload, dir, { dryRun, log })`:

1. Recorre áreas → obras. Valida cada yml con **zod** (`obraSchema`, `areaSchema`).
2. Un yml inválido, falta de `obra.yml`, imagen inexistente o `published` sin imágenes **no corta**: se acumula un `ImportIssue { file, field, message }` y se sigue. El CLI imprime `[import] error <archivo>: campo "<campo>": …` y sale con código 1 al final.
3. **Idempotente por slug de la obra**: si ya existe una obra con ese slug, `skip`.
4. Las **áreas nuevas nacen `disabled`** (F-10): se activan a mano desde el admin.
5. Sube cada imagen como `media` (con `alt = título`), crea la obra y la descripción como Lexical (`lexicalFromText`).
6. `--dry-run` imprime el plan (`create`/`skip` por área, obra y etiqueta) y **no escribe nada**.

**No crea estantes.** Las obras importadas quedan publicadas **sin ubicar** (R-11) hasta que alguien las acomode (Fase 3/4).

## Trampas encontradas

- **Nunca compartas un objeto `context` entre llamadas a la Local API.** Payload usa `context` **por referencia** como `req.context`, y los plugins guardan estado del pedido ahí: `storage-s3` guarda el archivo en `_payloadCloudStorage` y **no lo pisa si ya existe**. Con un objeto compartido solo la primera imagen del seed llegaba a R2. Por eso `writeOpts()` (`scripts/seed/seed-lib.ts`) es una **función** que devuelve un objeto nuevo en cada llamada, y `scripts/seed/seed-lib.test.ts` lo fija con un test de regresión.
- **`context.disableRevalidate`** va en `writeOpts()`: los scripts no corren en Next (ver [`cache.md`](cache.md)).
- **`filePath` para subir:** `payload.create({ collection: 'media', filePath })` necesita la ruta del archivo; usá `path.join` (Windows).
- **Import dinámico de `payload.config`:** si lo importás arriba del archivo, valida el entorno antes de que `dotenv` cargue `.env`.
- **El slug ocupado en dry-run:** una obra repetida dentro de la misma corrida (dos carpetas con el mismo título) se cuenta como `skip` (`plannedWorks`).
- `pnpm trace` en CI es `pnpm trace` a secas; el pase a `--strict` está pendiente (comentario `TODO(P1.T9)` en `.github/workflows/ci.yml`).
