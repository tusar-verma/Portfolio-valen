/**
 * Contenido fijo del "mundo" de los e2e (lo carga `seed-world-cli.ts` ANTES del build, así las
 * páginas prerenderizadas ya lo traen). Los specs importan solo estos nombres, sin Payload.
 */

export const WORLD = {
  siteTitle: 'Museo de Prueba',
  siteDescription: 'Portfolio artístico de prueba.',
  animatedVisual: 'Animado de prueba',
  /** mascot.md: la única frase del bichito en el mundo de prueba. */
  mascotPhrase: '¡¡clickeameee!!',
  areas: { pintura: 'pintura', dibujo: 'dibujo', closed: 'sala-cerrada' },
  works: {
    paisaje: 'paisaje-en-calma',
    retrato: 'retrato-abstracto',
    estudio: 'estudio-de-formas',
    boceto: 'boceto-panoramico',
    gallery: 'obra-con-galeria',
    /** R-17: de un área deshabilitada, pero dentro de una serie publicada. */
    closedInSeries: 'obra-de-sala-cerrada',
    /** R-16: de un área deshabilitada y sin serie publicada. */
    orphan: 'obra-huerfana',
    draft: 'obra-borrador',
    archivedShown: 'obra-archivada-visible',
    archivedHidden: 'obra-archivada-oculta',
  },
  series: {
    colors: 'estudios-de-color',
    noCover: 'serie-sin-portada',
    withClosed: 'serie-con-obra-de-sala-cerrada',
    draft: 'serie-borrador',
  },
  titles: {
    gallery: 'Obra con galería',
    archivedShown: 'Obra archivada visible',
    archivedHidden: 'Obra archivada oculta',
    paisaje: 'Paisaje en calma',
  },
  /** Cuenta del admin para los e2e que cambian datos por la API (con revalidación real). */
  admin: { email: 'museo-e2e@test.dev', password: 'e2e-pass-123' },
} as const
