/**
 * pnpm placeholders:generate
 *
 * Dibuja los assets provisorios (V-09) como SVG en memoria y los rasteriza a WebP con sharp
 * en scripts/assets/placeholders/. El SVG nunca se sube (Media lo rechaza). Determinista:
 * correrlo de nuevo reescribe los mismos archivos. Dibujos propios: sin licencias de terceros.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

export const OUT_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'assets',
  'placeholders',
)

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`

/** PRNG determinista (mulberry32) para que las obras salgan siempre iguales. */
function rng(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// --- puerta -----------------------------------------------------------------
// Puerta de museo rectangular: dintel recto, marco, hoja con cuatro tableros de esquinas vivas.
const door = (hover: boolean) => {
  const leaf = hover ? '#a9825c' : '#8a6444'
  const panel = hover ? '#bd9670' : '#9c7451'
  const panelEdge = hover ? '#8a6444' : '#6e4d33'
  return svg(
    400,
    600,
    `<rect width="400" height="600" fill="none"/>
<rect x="14" y="8" width="372" height="30" fill="#5e4129"/>
<rect x="14" y="8" width="372" height="8" fill="#7a5532"/>
<rect x="30" y="38" width="340" height="562" fill="#4a3a2e"/>
<rect x="48" y="56" width="304" height="544" fill="${leaf}"/>
<rect x="48" y="56" width="304" height="6" fill="#fff6d8" opacity="0.15"/>
<rect x="84" y="92" width="100" height="190" fill="${panel}" stroke="${panelEdge}" stroke-width="4"/>
<rect x="216" y="92" width="100" height="190" fill="${panel}" stroke="${panelEdge}" stroke-width="4"/>
<rect x="84" y="318" width="100" height="240" fill="${panel}" stroke="${panelEdge}" stroke-width="4"/>
<rect x="216" y="318" width="100" height="240" fill="${panel}" stroke="${panelEdge}" stroke-width="4"/>
<rect x="196" y="56" width="8" height="544" fill="#4a3a2e" opacity="0.45"/>
<rect x="296" y="296" width="16" height="30" fill="${hover ? '#f1d27a' : '#d4b45a'}"/>
${hover ? '<rect x="48" y="56" width="304" height="544" fill="#fff6d8" opacity="0.18"/>' : ''}`,
  )
}

// --- estante en 3 partes ----------------------------------------------------
// Alto 60 px; la tabla va entre y=24 y y=44; las obras se apoyan en y=24 (40 %).
export const SHELF_SUPPORT_LINE_Y = 40
const shelfBoard = (w: number, cap: 'left' | 'right' | null) => {
  const grain = Array.from({ length: Math.floor(w / 40) }, (_, i) => {
    const x = i * 40 + 20
    return `<line x1="${x}" y1="28" x2="${x + 14}" y2="28" stroke="#7a5532" stroke-width="2" opacity="0.5"/>
<line x1="${x + 6}" y1="36" x2="${x + 24}" y2="36" stroke="#7a5532" stroke-width="2" opacity="0.4"/>`
  }).join('')
  const capShape =
    cap === 'left'
      ? '<rect x="0" y="20" width="26" height="30" rx="8" fill="#6b4a2c"/>'
      : cap === 'right'
        ? `<rect x="${w - 26}" y="20" width="26" height="30" rx="8" fill="#6b4a2c"/>`
        : ''
  return svg(
    w,
    60,
    `<rect x="0" y="24" width="${w}" height="20" fill="#9a7449"/>
<rect x="0" y="24" width="${w}" height="4" fill="#b78f60"/>
<rect x="0" y="44" width="${w}" height="6" fill="#5e4129" opacity="0.6"/>
${grain}${capShape}`,
  )
}

// --- fondos -----------------------------------------------------------------
// Tile de 256x256 que repite sin costuras: rayas verticales y tablones con período 64/128.
const wallTile = svg(
  256,
  256,
  `<rect width="256" height="256" fill="#e6dccb"/>
${[0, 64, 128, 192].map((x) => `<rect x="${x}" y="0" width="32" height="256" fill="#ded2bd"/>`).join('')}
${[0, 128].map((y) => `<rect x="0" y="${y}" width="256" height="3" fill="#cfc2aa"/>`).join('')}
<circle cx="64" cy="64" r="3" fill="#cfc2aa"/><circle cx="192" cy="192" r="3" fill="#cfc2aa"/>`,
)

const hallBackground = svg(
  1600,
  900,
  `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#efe6d6"/><stop offset="1" stop-color="#d9ccb4"/></linearGradient></defs>
<rect width="1600" height="900" fill="url(#g)"/>
<rect y="760" width="1600" height="140" fill="#b49a76"/>
<rect y="750" width="1600" height="14" fill="#8e7656"/>
${[200, 560, 920, 1280].map((x) => `<rect x="${x}" y="80" width="120" height="300" fill="#f6efe2" opacity="0.7"/><rect x="${x + 10}" y="90" width="100" height="280" fill="#bcd2dc" opacity="0.55"/>`).join('')}`,
)

const entranceFacade = svg(
  1600,
  900,
  `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe0e8"/><stop offset="1" stop-color="#f1e6cf"/></linearGradient></defs>
<rect width="1600" height="900" fill="url(#s)"/>
<rect y="800" width="1600" height="100" fill="#8d8a7e"/>
<rect x="300" y="170" width="1000" height="640" fill="#d8c3a0"/>
<polygon points="260,170 800,40 1340,170" fill="#a96f55"/>
<rect x="300" y="170" width="1000" height="26" fill="#bda47c"/>
${[340, 480, 1060, 1200].map((x) => `<rect x="${x}" y="260" width="60" height="420" fill="#e9dcc2"/>`).join('')}
<rect x="690" y="400" width="220" height="410" fill="#5b4535"/>
<rect x="705" y="415" width="190" height="395" fill="#7c5c41"/>
<rect x="520" y="110" width="560" height="40" fill="#3f3a35"/>`,
)

// --- bichito ----------------------------------------------------------------
const mascot = (state: 'idle' | 'peek' | 'flee', frame = 0) => {
  const eyeDx = state === 'peek' ? [-4, 0, 4, 0][frame % 4]! : state === 'flee' ? 6 : 0
  const body = state === 'flee' ? '#8fb08a' : '#9cc096'
  const lean = state === 'flee' ? 'rotate(14 128 150)' : ''
  const y = state === 'peek' ? 30 : 0
  return svg(
    256,
    256,
    `<g transform="translate(0 ${y})"><g transform="${lean}">
<ellipse cx="128" cy="232" rx="62" ry="10" fill="#000" opacity="0.14"/>
<path d="M128 70 C 60 70 52 140 62 190 C 70 226 186 226 194 190 C 204 140 196 70 128 70 Z" fill="${body}"/>
<path d="M92 76 L84 40 M164 76 L172 40" stroke="${body}" stroke-width="10" stroke-linecap="round"/>
<circle cx="84" cy="38" r="8" fill="#f1d27a"/><circle cx="172" cy="38" r="8" fill="#f1d27a"/>
<circle cx="104" cy="130" r="20" fill="#fff"/><circle cx="152" cy="130" r="20" fill="#fff"/>
<circle cx="${104 + eyeDx}" cy="132" r="9" fill="#2b2a28"/><circle cx="${152 + eyeDx}" cy="132" r="9" fill="#2b2a28"/>
<path d="${state === 'flee' ? 'M108 176 Q128 160 148 176' : 'M108 170 Q128 190 148 170'}" stroke="#2b2a28" stroke-width="6" fill="none" stroke-linecap="round"/>
</g></g>`,
  )
}

// --- obras de ejemplo (paleta apagada) --------------------------------------
type Palette = { bg: string; shapes: string[] }
function artwork(w: number, h: number, seed: number, p: Palette) {
  const r = rng(seed)
  const shapes = Array.from({ length: 9 }, (_, i) => {
    const color = p.shapes[i % p.shapes.length]!
    const op = (0.55 + r() * 0.4).toFixed(2)
    const cx = Math.round(r() * w)
    const cy = Math.round(r() * h)
    const size = Math.round(Math.min(w, h) * (0.12 + r() * 0.3))
    if (i % 3 === 0)
      return `<circle cx="${cx}" cy="${cy}" r="${size}" fill="${color}" opacity="${op}"/>`
    if (i % 3 === 1)
      return `<rect x="${cx - size}" y="${cy - size / 2}" width="${size * 2}" height="${size}" rx="${Math.round(size / 6)}" fill="${color}" opacity="${op}" transform="rotate(${Math.round(r() * 60 - 30)} ${cx} ${cy})"/>`
    return `<polygon points="${cx},${cy - size} ${cx + size},${cy + size} ${cx - size},${cy + size}" fill="${color}" opacity="${op}"/>`
  }).join('')
  return svg(w, h, `<rect width="${w}" height="${h}" fill="${p.bg}"/>${shapes}`)
}

// --- salida -----------------------------------------------------------------
const raster = (s: string, quality = 80) =>
  sharp(Buffer.from(s)).webp({ quality, effort: 6 }).toBuffer()

/** Mascota `peek` animada: 4 cuadros apilados verticalmente → WebP animado en bucle. */
async function animatedPeek(): Promise<Buffer> {
  const frames = await Promise.all(
    [0, 1, 2, 3].map((i) =>
      sharp(Buffer.from(mascot('peek', i)))
        .ensureAlpha()
        .raw()
        .toBuffer(),
    ),
  )
  return sharp(Buffer.concat(frames), {
    raw: { width: 256, height: 256 * frames.length, channels: 4, pageHeight: 256 },
  })
    .webp({ quality: 75, loop: 0, delay: [300, 300, 300, 300], effort: 6 })
    .toBuffer()
}

export async function generatePlaceholders(outDir = OUT_DIR): Promise<Record<string, number>> {
  fs.mkdirSync(outDir, { recursive: true })
  const files: Record<string, Buffer> = {
    'door-rect-idle.webp': await raster(door(false)),
    'door-rect-hover.webp': await raster(door(true)),
    'shelf-left.webp': await raster(shelfBoard(160, 'left')),
    'shelf-middle.webp': await raster(shelfBoard(240, null)),
    'shelf-right.webp': await raster(shelfBoard(160, 'right')),
    'background-wall.webp': await raster(wallTile),
    'hall-background.webp': await raster(hallBackground, 70),
    'entrance-facade-rect.webp': await raster(entranceFacade, 70),
    'mascot-idle.webp': await raster(mascot('idle')),
    'mascot-peek.webp': await animatedPeek(),
    'mascot-flee.webp': await raster(mascot('flee')),
    'artwork-1.webp': await raster(
      artwork(600, 800, 11, {
        bg: '#d9cdb8',
        shapes: ['#8a9a8b', '#b5826a', '#6f7f93', '#c9b27c'],
      }),
      70,
    ),
    'artwork-2.webp': await raster(
      artwork(800, 600, 23, {
        bg: '#c9d1d3',
        shapes: ['#7d8f7a', '#a8806f', '#5f6f84', '#d1c19a'],
      }),
      70,
    ),
    'artwork-3.webp': await raster(
      artwork(700, 700, 37, {
        bg: '#e2d6c2',
        shapes: ['#9a7f8c', '#7a9486', '#c08e6d', '#5f7185'],
      }),
      70,
    ),
    'artwork-4.webp': await raster(
      artwork(960, 540, 41, {
        bg: '#cfc7bb',
        shapes: ['#6e8574', '#b7977a', '#7f8aa3', '#cfa98a'],
      }),
      70,
    ),
  }
  const sizes: Record<string, number> = {}
  for (const [name, buf] of Object.entries(files)) {
    fs.writeFileSync(path.join(outDir, name), buf)
    sizes[name] = buf.length
  }
  return sizes
}

// Ejecución directa (pnpm placeholders:generate)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  generatePlaceholders().then((sizes) => {
    for (const [name, size] of Object.entries(sizes)) {
      console.log(`[placeholders] file=${name} bytes=${size}`)
    }
  })
}
