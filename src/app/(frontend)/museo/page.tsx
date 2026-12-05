/**
 * Sala principal (`/museo`, spec `page-hall.md`): escena con las puertas de las áreas activas y la
 * del depósito. Componente de página cacheado con las etiquetas de `loadHall`; nunca da 404.
 */

import config from '@payload-config'
import type { Metadata } from 'next'
import { cacheLife, cacheTag } from 'next/cache'
import { getPayload } from 'payload'

import { DoorLink } from '@/components/museum/DoorLink'
import { MAIN_ID, MuseumNav } from '@/components/museum/MuseumNav'
import { Notice, NoticeLink, SrOnly } from '@/components/museum/PageParts'
import { RoomBackground } from '@/components/museum/RoomBackground'
import { SceneStage, type SceneExtra } from '@/components/museum/SceneStage'
import { HALL_DOOR_HEIGHT } from '@/domain/hall'
import { firstText } from '@/lib/plain-text'
import { loadHall } from '@/server/queries/hall'
import { getSiteMeta } from '@/server/site-meta'

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSiteMeta()
  return { title: 'Sala principal', description: firstText(site.description) }
}

async function CachedHall() {
  'use cache'
  cacheLife('max')
  const payload = await getPayload({ config })
  const { data, tags } = await loadHall(payload)
  cacheTag(...tags)
  if (!data) return null

  // A-30: las puertas son datos de las áreas (y del depósito), no del global `hall`
  const extras: SceneExtra[] = data.doors.map((door) => ({
    key: door.slug ?? 'storage',
    layer: door.layer,
    x: door.x,
    y: door.y,
    width: door.width,
    z: door.z,
    node: (
      <DoorLink
        name={door.name}
        href={door.href}
        visual={door.visual}
        // page-hall, Rendimiento: las puertas del primer viewport cargan ya. `y` es la BASE
        // (ADR 0004): el borde de arriba de la puerta es `y - alto`; si está antes del 70 %, se ve.
        priority={door.y - HALL_DOOR_HEIGHT < 70}
      />
    ),
  }))

  return (
    <>
      <MuseumNav back={{ href: '/', label: 'Salir del museo' }} />
      <main id={MAIN_ID}>
        <SrOnly as="h1">Sala principal</SrOnly>
        <SceneStage
          scene={data.scene}
          backdrop={<RoomBackground background={data.background} variant="scene" />}
          extras={extras}
          label="Sala principal"
        />
        {data.empty ? (
          <Notice title="El museo se está armando. Volvé pronto.">
            <NoticeLink href="/">Volver a la entrada</NoticeLink>
          </Notice>
        ) : null}
      </main>
    </>
  )
}

export default function HallPage() {
  return <CachedHall />
}
