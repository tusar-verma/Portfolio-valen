/**
 * Estado del editor de la entrada (spec `entrance-editor.md`; P5.T10). Puro: sin React.
 *
 * - Una entrada del historial por gesto (`src/domain/history.ts`, hasta 100). El arrastre despacha
 *   al soltar; los campos, al confirmar.
 * - "Límites de la escena" (AC-ee-15): mover, redimensionar, flechas y campos pasan por
 *   `clampObject`; achicar el margen NO mueve nada (ES-02 los marca) y "Meter adentro" los corre.
 * - Las capas se nombran por su posición en `scene.layers`; la profundidad (`depth`) ordena el
 *   apilado: la de mayor `depth` queda adelante.
 */

import {
  createHistory,
  push,
  present,
  redo as redoHistory,
  undo as undoHistory,
  type History,
} from '@/domain/history'
import {
  aspectRatio,
  clampObject,
  sceneBounds,
  SCENE_LIMITS,
  type EntranceDoc,
  type EntranceObject,
  type EntranceSpot,
  type SceneAspect,
} from '@/domain/scene'

export type EntranceSelection =
  { kind: 'object'; layer: number; index: number } | { kind: 'spot'; index: number } | null

export interface EntranceEditorState {
  history: History<EntranceDoc>
  saved: EntranceDoc
  /** Proporción (ancho/alto) de cada dibujo: el alto de los objetos. */
  ratios: Record<number, number | null>
  selection: EntranceSelection
  notice: string | null
}

type At = { layer: number; index: number }

export type EntranceAction =
  | ({ type: 'move'; x: number; y: number } & At)
  | ({ type: 'resize'; width: number } & At)
  | ({ type: 'setLink'; link: string | null } & At)
  | ({ type: 'setVisual'; visual: number } & At)
  | ({ type: 'toLayer'; to: number } & At)
  | ({ type: 'forward' } & At)
  | ({ type: 'backward' } & At)
  | ({ type: 'duplicate' } & At)
  | ({ type: 'remove' } & At)
  | { type: 'add'; visual: number; layer: number; x: number; y: number; width?: number }
  | { type: 'addLayer' }
  | { type: 'removeLayer'; layer: number }
  | { type: 'moveLayer'; layer: number; dir: 'front' | 'back' }
  | { type: 'setAspect'; aspect: SceneAspect }
  | { type: 'setBleed'; bleed: number }
  | { type: 'fitInside' }
  | { type: 'addSpot'; x: number; y: number }
  | { type: 'moveSpot'; index: number; x: number; y: number }
  | { type: 'spotSide'; index: number; side: EntranceSpot['side'] }
  | { type: 'removeSpot'; index: number }
  | { type: 'setMascotEnabled'; enabled: boolean }
  | { type: 'replace'; doc: EntranceDoc }
  | { type: 'markSaved'; doc: EntranceDoc; ratios?: Record<number, number | null> }
  | { type: 'discard' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'select'; selection: EntranceSelection }

/** Ancho con el que llega un objeto nuevo desde la biblioteca (spec, "Biblioteca"). */
export const NEW_OBJECT_WIDTH = 12

export function createEntranceEditor(
  doc: EntranceDoc,
  ratios: Record<number, number | null>,
): EntranceEditorState {
  return { history: createHistory(doc), saved: doc, ratios, selection: null, notice: null }
}

export const currentDoc = (s: EntranceEditorState) => present(s.history)
export const isDirty = (s: EntranceEditorState) =>
  JSON.stringify(currentDoc(s)) !== JSON.stringify(s.saved)

const clone = (d: EntranceDoc): EntranceDoc => structuredClone(d)
const pct = (v: number) => Math.round(Math.min(100, Math.max(0, v)) * 10) / 10
const objectCount = (d: EntranceDoc) => d.scene.layers.reduce((n, l) => n + l.objects.length, 0)

function commit(
  s: EntranceEditorState,
  doc: EntranceDoc,
  selection: EntranceSelection = s.selection,
  notice: string | null = null,
): EntranceEditorState {
  if (JSON.stringify(doc) === JSON.stringify(currentDoc(s))) return { ...s, selection, notice }
  return { ...s, history: push(s.history, doc), selection, notice }
}

const ratioOf = (s: EntranceEditorState, visual: number) => s.ratios[visual] ?? null

/** El objeto `at`, o `null` si ya no existe. */
function objectAt(d: EntranceDoc, at: At): EntranceObject | null {
  return d.scene.layers[at.layer]?.objects[at.index] ?? null
}

function editObject(
  s: EntranceEditorState,
  at: At,
  change: (o: EntranceObject, d: EntranceDoc) => EntranceObject,
): EntranceEditorState {
  const doc = clone(currentDoc(s))
  const o = objectAt(doc, at)
  if (!o) return s
  doc.scene.layers[at.layer]!.objects[at.index] = change(o, doc)
  return commit(s, doc, { kind: 'object', ...at })
}

/** Orden de `z` dentro de la capa: índices de menor a mayor. */
function zOrder(objects: EntranceObject[]): number[] {
  return objects.map((_, i) => i).sort((a, b) => objects[a]!.z - objects[b]!.z || a - b)
}

/** Reescribe los `z` de la capa como 0, 1, 2… en el orden dado. */
function renumber(objects: EntranceObject[], order: number[]) {
  order.forEach((idx, z) => {
    objects[idx]!.z = z
  })
}

export function entranceReducer(
  s: EntranceEditorState,
  action: EntranceAction,
): EntranceEditorState {
  const doc0 = currentDoc(s)
  const scene = doc0.scene
  switch (action.type) {
    case 'move':
      return editObject(s, action, (o) =>
        clampObject({ ...o, x: action.x, y: action.y }, scene, ratioOf(s, o.visual)),
      )
    case 'resize':
      // la base queda fija (y), y el borde izquierdo también
      return editObject(s, action, (o) => {
        // crece solo hasta donde entra desde donde está (no se corre)
        const bounds = sceneBounds(scene)
        const ratio = ratioOf(s, o.visual)
        let max = bounds.maxX - o.x
        if (ratio) max = Math.min(max, ((o.y - bounds.minY) * ratio) / aspectRatio(scene.aspect))
        return clampObject(
          { ...o, width: Math.min(action.width, Math.max(SCENE_LIMITS.minWidth, max)) },
          scene,
          ratio,
        )
      })
    case 'setLink':
      return editObject(s, action, (o) => ({ ...o, link: action.link?.trim() || null }))
    case 'setVisual':
      return editObject(s, action, (o) =>
        clampObject({ ...o, visual: action.visual }, scene, ratioOf(s, action.visual)),
      )
    case 'toLayer': {
      const doc = clone(doc0)
      const from = doc.scene.layers[action.layer]
      const to = doc.scene.layers[action.to]
      const o = from?.objects[action.index]
      if (!from || !to || !o || action.layer === action.to) return s
      from.objects.splice(action.index, 1)
      o.z = to.objects.reduce((m, x) => Math.max(m, x.z + 1), 0)
      to.objects.push(o)
      return commit(s, doc, { kind: 'object', layer: action.to, index: to.objects.length - 1 })
    }
    case 'forward':
    case 'backward': {
      const doc = clone(doc0)
      const objects = doc.scene.layers[action.layer]?.objects
      if (!objects?.[action.index]) return s
      const order = zOrder(objects)
      const pos = order.indexOf(action.index)
      const next = action.type === 'forward' ? pos + 1 : pos - 1
      if (next < 0 || next >= order.length) {
        return {
          ...s,
          notice:
            action.type === 'forward'
              ? 'Ya está adelante de todo en su capa.'
              : 'Ya está atrás de todo en su capa.',
        }
      }
      ;[order[pos], order[next]] = [order[next]!, order[pos]!]
      renumber(objects, order)
      return commit(s, doc, { kind: 'object', layer: action.layer, index: action.index })
    }
    case 'duplicate': {
      const o = objectAt(doc0, action)
      if (!o) return s
      if (objectCount(doc0) >= SCENE_LIMITS.objects)
        return { ...s, notice: `Hasta ${SCENE_LIMITS.objects} objetos por escena.` }
      const doc = clone(doc0)
      const objects = doc.scene.layers[action.layer]!.objects
      const copy = clampObject(
        { ...o, x: o.x + 2, z: objects.reduce((m, x) => Math.max(m, x.z + 1), 0) },
        scene,
        ratioOf(s, o.visual),
      )
      objects.push(copy)
      return commit(s, doc, { kind: 'object', layer: action.layer, index: objects.length - 1 })
    }
    case 'remove': {
      if (!objectAt(doc0, action)) return s
      const doc = clone(doc0)
      doc.scene.layers[action.layer]!.objects.splice(action.index, 1)
      return commit(s, doc, null)
    }
    case 'add': {
      if (objectCount(doc0) >= SCENE_LIMITS.objects)
        return { ...s, notice: `Hasta ${SCENE_LIMITS.objects} objetos por escena.` }
      const doc = clone(doc0)
      if (doc.scene.layers.length === 0) doc.scene.layers.push({ depth: 0, objects: [] })
      const layer = doc.scene.layers[action.layer] ? action.layer : doc.scene.layers.length - 1
      const objects = doc.scene.layers[layer]!.objects
      const width = action.width ?? NEW_OBJECT_WIDTH
      objects.push(
        clampObject(
          {
            visual: action.visual,
            // la base donde se suelta, centrado en x
            x: action.x - width / 2,
            y: action.y,
            width,
            z: objects.reduce((m, x) => Math.max(m, x.z + 1), 0),
            link: null,
          },
          scene,
          ratioOf(s, action.visual),
        ),
      )
      return commit(s, doc, { kind: 'object', layer, index: objects.length - 1 })
    }
    case 'addLayer': {
      if (scene.layers.length >= SCENE_LIMITS.layers)
        return { ...s, notice: `Hasta ${SCENE_LIMITS.layers} capas.` }
      const doc = clone(doc0)
      const depth = doc.scene.layers.reduce((m, l) => Math.max(m, l.depth + 1), 0)
      doc.scene.layers.push({ depth, objects: [] })
      return commit(s, doc, s.selection, 'Capa nueva, adelante de todo.')
    }
    case 'removeLayer': {
      const layer = scene.layers[action.layer]
      if (!layer) return s
      if (layer.objects.length > 0) return { ...s, notice: 'Solo se puede quitar una capa vacía.' }
      const doc = clone(doc0)
      doc.scene.layers.splice(action.layer, 1)
      return commit(s, doc, null)
    }
    case 'moveLayer': {
      const doc = clone(doc0)
      const layers = doc.scene.layers
      const order = layers.map((_, i) => i).sort((a, b) => layers[a]!.depth - layers[b]!.depth)
      const pos = order.indexOf(action.layer)
      const next = action.dir === 'front' ? pos + 1 : pos - 1
      if (pos < 0 || next < 0 || next >= order.length) return s
      ;[order[pos], order[next]] = [order[next]!, order[pos]!]
      order.forEach((idx, depth) => {
        layers[idx]!.depth = depth
      })
      return commit(s, doc)
    }
    case 'setAspect': {
      const doc = clone(doc0)
      doc.scene.aspect = action.aspect
      return commit(s, doc)
    }
    case 'setBleed': {
      const doc = clone(doc0)
      doc.scene.bleed =
        Math.round(Math.min(SCENE_LIMITS.maxBleed, Math.max(0, action.bleed)) * 10) / 10
      return commit(s, doc)
    }
    case 'fitInside': {
      const doc = clone(doc0)
      for (const l of doc.scene.layers)
        l.objects = l.objects.map((o) => clampObject(o, doc.scene, ratioOf(s, o.visual)))
      return commit(s, doc, s.selection, 'Los objetos quedaron adentro de la escena.')
    }
    case 'addSpot': {
      if (doc0.mascotSpots.length >= SCENE_LIMITS.spots)
        return { ...s, notice: `Hasta ${SCENE_LIMITS.spots} escondites en la entrada.` }
      const doc = clone(doc0)
      doc.mascotSpots.push({ x: pct(action.x), y: pct(action.y), side: 'left' })
      return commit(s, doc, { kind: 'spot', index: doc.mascotSpots.length - 1 })
    }
    case 'moveSpot': {
      if (!doc0.mascotSpots[action.index]) return s
      const doc = clone(doc0)
      doc.mascotSpots[action.index] = {
        ...doc.mascotSpots[action.index]!,
        x: pct(action.x),
        y: pct(action.y),
      }
      return commit(s, doc, { kind: 'spot', index: action.index })
    }
    case 'spotSide': {
      if (!doc0.mascotSpots[action.index]) return s
      const doc = clone(doc0)
      doc.mascotSpots[action.index]!.side = action.side
      return commit(s, doc, { kind: 'spot', index: action.index })
    }
    case 'removeSpot': {
      if (!doc0.mascotSpots[action.index]) return s
      const doc = clone(doc0)
      doc.mascotSpots.splice(action.index, 1)
      return commit(s, doc, null)
    }
    case 'setMascotEnabled': {
      const doc = clone(doc0)
      doc.mascotEnabled = action.enabled
      return commit(s, doc)
    }
    case 'replace':
      return commit(s, action.doc, null)
    case 'markSaved':
      return {
        ...s,
        history: createHistory(action.doc),
        saved: action.doc,
        ratios: action.ratios ?? s.ratios,
        selection: null,
        notice: null,
      }
    case 'discard':
      return { ...s, history: push(s.history, s.saved), selection: null, notice: null }
    case 'undo':
      return { ...s, history: undoHistory(s.history), selection: null, notice: null }
    case 'redo':
      return { ...s, history: redoHistory(s.history), selection: null, notice: null }
    case 'select':
      return { ...s, selection: action.selection, notice: null }
  }
}
