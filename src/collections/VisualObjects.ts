import type { CollectionConfig } from 'payload'

import { anyone, authenticated } from '@/access/authenticated'
import {
  guardVisualObjectArchive,
  guardVisualObjectDelete,
} from '@/hooks/visual-objects/assertRemovable'
import { revalidateAfterChange, revalidateAfterDelete } from '@/hooks/revalidate/revalidate'

/** Dibujos del artista: puertas, estantes, fondos, bichito, decoración, acabados del museo 3D (V-07, V-08, R-33). */
export const VisualObjects: CollectionConfig = {
  slug: 'visual-objects',
  labels: { singular: 'Objeto visual', plural: 'Objetos visuales' },
  admin: {
    group: 'Biblioteca',
    useAsTitle: 'name',
    defaultColumns: ['name', 'category', 'status', 'updatedAt'],
  },
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  hooks: {
    beforeChange: [guardVisualObjectArchive],
    beforeDelete: [guardVisualObjectDelete],
    afterChange: [revalidateAfterChange('visual-objects')],
    afterDelete: [revalidateAfterDelete('visual-objects')],
  },
  fields: [
    { name: 'name', type: 'text', label: 'Nombre', required: true },
    {
      name: 'category',
      type: 'select',
      label: 'Categoría',
      required: true,
      index: true,
      options: [
        { label: 'Puerta', value: 'door' },
        { label: 'Estante', value: 'shelf' },
        { label: 'Fondo', value: 'background' },
        { label: 'Bichito', value: 'mascot' },
        { label: 'Decoración', value: 'decoration' },
        { label: 'Marco', value: 'frame' },
        { label: 'Acabado (museo 3D)', value: 'surface' },
      ],
    },
    {
      name: 'status',
      type: 'select',
      label: 'Estado',
      required: true,
      defaultValue: 'active',
      options: [
        { label: 'Activo', value: 'active' },
        { label: 'Archivado', value: 'archived' },
      ],
      admin: { position: 'sidebar' },
    },
    {
      name: 'states',
      type: 'array',
      label: 'Estados',
      labels: { singular: 'Estado', plural: 'Estados' },
      fields: [
        {
          name: 'name',
          type: 'text',
          label: 'Nombre',
          required: true,
          admin: {
            description: 'Sugeridos: idle, hover, active, peek, flee.',
          },
        },
        { name: 'media', type: 'upload', relationTo: 'media', label: 'Medio', required: true },
        { name: 'loop', type: 'checkbox', label: 'En bucle', defaultValue: false },
      ],
    },
    {
      // R-33 (MG-15): un acabado dice dónde va y cada cuánto se repite su dibujo
      name: 'surface',
      type: 'group',
      label: 'Acabado',
      admin: { condition: (data) => data?.category === 'surface' },
      fields: [
        {
          name: 'kind',
          type: 'select',
          label: 'Superficie',
          options: [
            { label: 'Pared', value: 'wall' },
            { label: 'Piso', value: 'floor' },
            { label: 'Techo', value: 'ceiling' },
            { label: 'Alfombra', value: 'runner' },
          ],
          validate: (value: unknown, { data }: { data: Partial<{ category?: string }> }) =>
            data?.category !== 'surface' || Boolean(value) || 'Elegí la superficie del acabado.',
        },
        {
          name: 'repeat',
          type: 'number',
          label: 'Se repite cada (u)',
          min: 20,
          max: 2000,
          admin: {
            description:
              'Tamaño del dibujo en el museo (un pasillo mide 720 de ancho y 500 de alto). Por defecto 240.',
          },
        },
      ],
    },
    {
      // V-07
      name: 'shelfParts',
      type: 'group',
      label: 'Partes del estante',
      admin: { condition: (data) => data?.category === 'shelf' },
      fields: [
        { name: 'left', type: 'upload', relationTo: 'media', label: 'Izquierda' },
        { name: 'middle', type: 'upload', relationTo: 'media', label: 'Centro (se repite)' },
        { name: 'right', type: 'upload', relationTo: 'media', label: 'Derecha' },
        {
          name: 'supportLineY',
          type: 'number',
          label: 'Línea de apoyo (Y %)',
          min: 0,
          max: 100,
        },
      ],
    },
    {
      // V-08
      name: 'backgroundMode',
      type: 'select',
      label: 'Modo de fondo',
      defaultValue: 'cover',
      options: [
        { label: 'Repetir en vertical', value: 'repeat-y' },
        { label: 'Cubrir', value: 'cover' },
        { label: 'Capas', value: 'layers' },
      ],
      admin: { condition: (data) => data?.category === 'background' },
    },
    {
      name: 'layers',
      type: 'array',
      label: 'Capas',
      labels: { singular: 'Capa', plural: 'Capas' },
      admin: { condition: (data) => data?.category === 'background' },
      fields: [
        { name: 'media', type: 'upload', relationTo: 'media', label: 'Medio', required: true },
        { name: 'depth', type: 'number', label: 'Profundidad', defaultValue: 0 },
      ],
    },
    { name: 'audio', type: 'upload', relationTo: 'media', label: 'Audio' },
  ],
}
