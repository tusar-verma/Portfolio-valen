import type { CollectionConfig } from 'payload'

import { authenticated } from '@/access/authenticated'

/**
 * Estantes (A-10'). R-04: unique(work). R-06: unique(area, series).
 * El CHECK kind↔FK vive en la migración manual `shelves_kind_check`.
 */
export const Shelves: CollectionConfig = {
  slug: 'shelves',
  labels: { singular: 'Estante', plural: 'Estantes' },
  admin: {
    group: 'Museo',
    useAsTitle: 'label',
    defaultColumns: ['label', 'area', 'kind', 'updatedAt'],
  },
  access: {
    read: authenticated,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  indexes: [
    // R-06 (los NULL son distintos en Postgres: no afecta a los estantes de obra)
    { fields: ['area', 'series'], unique: true },
  ],
  hooks: {
    beforeChange: [
      async ({ data, originalDoc, req }) => {
        // Título legible para la lista del admin
        const kind = data.kind ?? originalDoc?.kind
        const id =
          kind === 'work' ? (data.work ?? originalDoc?.work) : (data.series ?? originalDoc?.series)
        const ref = typeof id === 'object' && id !== null ? id.id : id
        if (ref === undefined || ref === null) return data
        const doc = await req.payload.findByID({
          collection: kind === 'work' ? 'works' : 'series',
          id: ref,
          depth: 0,
          select: { title: true },
          req,
          overrideAccess: true,
        })
        data.label = `${kind === 'work' ? 'Obra' : 'Serie'}: ${doc.title}`
        return data
      },
    ],
  },
  fields: [
    {
      name: 'label',
      type: 'text',
      label: 'Título',
      admin: { readOnly: true, description: 'Se completa solo al guardar.' },
    },
    {
      name: 'area',
      type: 'relationship',
      relationTo: 'areas',
      label: 'Área',
      required: true,
      index: true,
    },
    {
      name: 'kind',
      type: 'select',
      label: 'Tipo',
      required: true,
      options: [
        { label: 'Obra', value: 'work' },
        { label: 'Serie', value: 'series' },
      ],
    },
    {
      // R-04
      name: 'work',
      type: 'relationship',
      relationTo: 'works',
      label: 'Obra',
      unique: true,
      admin: { condition: (data) => data?.kind === 'work' },
    },
    {
      name: 'series',
      type: 'relationship',
      relationTo: 'series',
      label: 'Serie',
      admin: { condition: (data) => data?.kind === 'series' },
    },
    {
      name: 'grid',
      type: 'group',
      label: 'Posición en la grilla',
      fields: [
        { name: 'x', type: 'number', label: 'X', required: true, min: 0, max: 23, defaultValue: 0 },
        { name: 'y', type: 'number', label: 'Y', required: true, min: 0, defaultValue: 0 },
        {
          name: 'w',
          type: 'number',
          label: 'Ancho',
          required: true,
          min: 1,
          max: 24,
          defaultValue: 6,
        },
        { name: 'h', type: 'number', label: 'Alto', required: true, min: 1, defaultValue: 4 },
      ],
    },
    {
      // D-14
      name: 'maxVisible',
      type: 'number',
      label: 'Máximo de obras visibles',
      min: 0,
      admin: { condition: (data) => data?.kind === 'series' },
    },
    {
      name: 'shelfType',
      type: 'relationship',
      relationTo: 'visual-objects',
      label: 'Tipo de estante',
      filterOptions: { category: { equals: 'shelf' } },
      admin: { description: 'Vacío = el tipo por defecto del área.' },
    },
    {
      // A-11: solo el ajuste visual de cada obra
      name: 'items',
      type: 'array',
      label: 'Ajuste de obras',
      labels: { singular: 'Obra', plural: 'Obras' },
      fields: [
        { name: 'work', type: 'relationship', relationTo: 'works', label: 'Obra', required: true },
        { name: 'scale', type: 'number', label: 'Escala', min: 0.2, max: 3, defaultValue: 1 },
        { name: 'offsetX', type: 'number', label: 'Desplazamiento X (%)', defaultValue: 0 },
        { name: 'offsetY', type: 'number', label: 'Desplazamiento Y (%)', defaultValue: 0 },
      ],
    },
    {
      name: 'text',
      type: 'group',
      label: 'Texto',
      fields: [
        {
          name: 'mode',
          type: 'select',
          label: 'Modo',
          defaultValue: 'auto',
          options: [
            { label: 'Automático', value: 'auto' },
            { label: 'Personalizado', value: 'custom' },
          ],
        },
        {
          name: 'custom',
          type: 'richText',
          label: 'Texto personalizado',
          admin: { condition: (_data, siblingData) => siblingData?.mode === 'custom' },
        },
        {
          name: 'anchor',
          type: 'select',
          label: 'Ubicación',
          defaultValue: 'below',
          options: [
            { label: 'Izquierda', value: 'left' },
            { label: 'Derecha', value: 'right' },
            { label: 'Abajo', value: 'below' },
            { label: 'Libre', value: 'free' },
          ],
        },
        { name: 'span', type: 'number', label: 'Ancho en columnas', min: 1 },
        {
          name: 'freeGrid',
          type: 'group',
          label: 'Posición libre',
          admin: { condition: (_data, siblingData) => siblingData?.anchor === 'free' },
          fields: [
            { name: 'x', type: 'number', label: 'X', min: 0, max: 23 },
            { name: 'y', type: 'number', label: 'Y', min: 0 },
            { name: 'w', type: 'number', label: 'Ancho', min: 1, max: 24 },
            { name: 'h', type: 'number', label: 'Alto', min: 1 },
          ],
        },
      ],
    },
  ],
}
