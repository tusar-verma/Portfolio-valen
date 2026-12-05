/**
 * 404 del museo, con el tema: el mismo para "no existe" y "no está publicado" (no revela borradores,
 * `public-shared.md`). Vive dentro del layout público, así hereda tema, fuentes y navegación.
 */

import { MAIN_ID, MuseumNav } from '@/components/museum/MuseumNav'
import { Notice, NoticeLink } from '@/components/museum/PageParts'

export default function NotFound() {
  return (
    <>
      <MuseumNav />
      <main id={MAIN_ID}>
        <Notice title="Esta sala no existe o está cerrada" headingLevel={1}>
          <NoticeLink href="/museo">Volver al museo</NoticeLink>
        </Notice>
      </main>
    </>
  )
}
