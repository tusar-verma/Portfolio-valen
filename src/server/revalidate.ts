import { revalidateTag } from 'next/cache'
import { after } from 'next/server'
import type { PayloadRequest } from 'payload'

/**
 * Envío de etiquetas de caché a Next (A-15').
 *
 * Decisión sobre el commit (verificada en node_modules/payload/dist/collections/operations/*):
 * Payload NO tiene hook "afterCommit". `afterChange` y `afterOperation` corren ANTES de
 * `commitTransaction(req)`, que al terminar hace `delete req.transactionID`. Marcar la
 * etiqueta dentro del hook dejaría una ventana en la que una visita regenera la página con
 * datos viejos (aún sin commit) y la cachea. Por eso, si hay `req.transactionID`, las
 * etiquetas se acumulan en `req.context.pendingTags` y un vigilante (sondeo corto) las envía
 * cuando `req.transactionID` desaparece (commit o rollback; en rollback marcar de más es
 * inocuo). Sin transacción se envían de inmediato.
 * `revalidateTag(tag, 'max')` solo marca como vencido (stale-while-revalidate): la
 * regeneración ocurre en la siguiente visita.
 * El envío diferido va dentro de `after()` (Spike P2.T0): Next aplica las etiquetas pendientes
 * (`pendingRevalidatedTags`) al terminar el handler; un `revalidateTag` desde un temporizador
 * suelto llega tarde y se pierde. Los callbacks de `after` conservan el contexto de la petición y
 * Next aplica las invalidaciones al final de ellos.
 * Acciones de contenido (`runContentTx`, P4.T6): con `context.collectTags` las etiquetas no se
 * mandan acá: se juntan en ese `Set` y la acción las invalida con `updateTag` después del commit.
 * Un `revalidateTag(…, 'max')` en el `after()` llegaría DESPUÉS del `updateTag` de la acción y
 * dejaría la etiqueta "vieja pero servible" (el visitante siguiente vería la versión vieja una vez).
 * Fuera de Next (scripts, tests) `revalidateTag` lanza "static generation store missing":
 * se ignora. Los scripts además pasan `context.disableRevalidate` (A-15').
 */

const POLL_MS = 5
const MAX_WAIT_MS = 30_000

type Ctx = {
  disableRevalidate?: boolean
  pendingTags?: Set<string>
  revalidateWatching?: boolean
  /** Acciones de contenido: junta las etiquetas para `updateTag` (no manda nada acá). */
  collectTags?: Set<string>
}

function send(tags: Iterable<string>) {
  const list = [...tags]
  if (list.length === 0) return
  try {
    for (const t of list) revalidateTag(t, 'max')
    console.log(`[revalidate] tags=${list.join(',')}`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (/static generation store|outside a request scope/i.test(message)) return
    console.error(`[revalidate] error=${message}`)
  }
}

function flush(ctx: Ctx) {
  const pending = ctx.pendingTags
  ctx.pendingTags = new Set()
  ctx.revalidateWatching = false
  if (pending) send(pending)
}

export function revalidateTags(
  tags: string[],
  req: Pick<PayloadRequest, 'context' | 'transactionID'>,
) {
  const ctx = (req.context ?? {}) as Ctx
  if (ctx.disableRevalidate) return // A-15'
  if (tags.length === 0) return
  if (ctx.collectTags instanceof Set) {
    for (const t of tags) ctx.collectTags.add(t)
    return
  }

  if (!req.transactionID) {
    send(tags)
    return
  }

  ctx.pendingTags ??= new Set()
  for (const t of tags) ctx.pendingTags.add(t)
  if (ctx.revalidateWatching) return
  ctx.revalidateWatching = true

  const started = Date.now()
  const committed = new Promise<void>((resolve) => {
    const timer = setInterval(() => {
      if (!req.transactionID || Date.now() - started > MAX_WAIT_MS) {
        clearInterval(timer)
        resolve()
      }
    }, POLL_MS)
  })
  const run = async () => {
    await committed
    flush(ctx)
  }
  try {
    after(run)
  } catch {
    // Sin ámbito de petición de Next (scripts, tests): `send` ya ignora ese caso.
    void run()
  }
}
