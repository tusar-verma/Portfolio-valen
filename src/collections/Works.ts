import type { CollectionConfig } from 'payload'

import { authenticated, nobody } from '@/access/authenticated'
import { DEFAULT_CONTENT_STATUS } from '@/domain/lifecycle'
import { slugField } from '@/fields/slug'

/** Obras. */
export const Works: CollectionConfig = {
  slug: 'works',
  labels: { singular: 'Obra', plural: 'Obras' },
  admin: {
    group: 'Museo',
    useAsTitle: 'title',
    defaultColumns: ['title', 'area', 'status', 'updatedAt'],
  },
  access: {
    read: authenticated,
    create: authenticated,
    update: authenticated,
    // A-41': sin botón de borrar
    delete: nobody,
  },
  fields: [
    { name: 'title', type: 'text', label: 'Título', required: true },
    slugField('title'),
    {
      name: 'area',
      type: 'relationship',
      relationTo: 'areas',
      label: 'Área',
      required: true,
      index: true,
    },
    {
      name: 'status',
      type: 'select',
      label: 'Estado',
      required: true,
      defaultValue: DEFAULT_CONTENT_STATUS,
      index: true,
      options: [
        { label: 'Borrador', value: 'draft' },
        { label: 'Publicada', value: 'published' },
        { label: 'Archivada', value: 'archived' },
      ],
      admin: { position: 'sidebar' },
    },
    {
      name: 'showInStorage',
      type: 'checkbox',
      label: 'Mostrar en el depósito',
      defaultValue: false,
      admin: { position: 'sidebar' },
    },
    {
      name: 'images',
      type: 'array',
      label: 'Imágenes',
      labels: { singular: 'Imagen', plural: 'Imágenes' },
      admin: { description: 'Hace falta al menos una para publicar.' },
      fields: [
        { name: 'media', type: 'upload', relationTo: 'media', label: 'Medio', required: true },
        {
          name: 'role',
          type: 'select',
          label: 'Rol',
          required: true,
          defaultValue: 'principal',
          options: [
            { label: 'Principal', value: 'principal' },
            { label: 'Detalle', value: 'detalle' },
            { label: 'Proceso', value: 'proceso' },
            { label: 'Ambiente', value: 'ambiente' },
          ],
        },
        { name: 'caption', type: 'text', label: 'Epígrafe' },
      ],
    },
    {
      name: 'date',
      type: 'group',
      label: 'Fecha',
      fields: [
        { name: 'year', type: 'number', label: 'Año', min: 0, max: 9999 },
        { name: 'month', type: 'number', label: 'Mes', min: 1, max: 12 },
        { name: 'circa', type: 'checkbox', label: 'Aproximada (circa)', defaultValue: false },
      ],
    },
    { name: 'technique', type: 'text', label: 'Técnica' },
    { name: 'materials', type: 'text', label: 'Materiales' },
    { name: 'dimensions', type: 'text', label: 'Dimensiones' },
    {
      name: 'shortDescription',
      type: 'textarea',
      label: 'Descripción corta',
      admin: { description: 'Texto por defecto del estante.' },
    },
    { name: 'description', type: 'richText', label: 'Descripción' },
    {
      name: 'tags',
      type: 'relationship',
      relationTo: 'tags',
      hasMany: true,
      label: 'Etiquetas',
    },
    {
      // R-07 / S-2: calculado desde series.works; Payload devuelve 10 por defecto
      name: 'series',
      type: 'join',
      collection: 'series',
      on: 'works',
      label: 'Series',
      defaultLimit: 0,
      admin: { allowCreate: false },
    },
  ],
}
