/**
 * El bichito de una escena 2D, armado en el servidor con su propia caché (etiquetas `mascot`,
 * `entrance` o `area:{id}`, y el dibujo). Nada si está apagado (D-10) o en modo edición (`edit`).
 */

import config from '@payload-config'
import { cacheLife, cacheTag } from 'next/cache'
import { getPayload } from 'payload'

import { loadMascot, type MascotPlace } from '@/server/queries/mascot'

import { Mascot } from './Mascot'

export async function MascotSlot({ place }: { place: MascotPlace }) {
  'use cache'
  cacheLife('max')
  const payload = await getPayload({ config })
  const { data, tags } = await loadMascot(payload, place)
  cacheTag(...tags)
  if (!data) return null
  return <Mascot mascot={data.mascot} spots={data.spots} />
}
