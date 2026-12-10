/** Colección `works` (Obras): ficha + imágenes. Hooks de R-12, A-14 y de publicación; sin botón de borrar (A-41'). */

import type { CollectionConfig } from 'payload'

import { authenticated, nobody } from '@/access/authenticated'
import { readWorks } from '@/access/visibility'
import { DEFAULT_CONTENT_STATUS } from '@/domain/lifecycle'
import { slugField } from '@/fields/slug'
import { refreshShelfLabels } from '@/hooks/shelves/refreshLabels'
import { syncWorkShelf } from '@/hooks/works/syncShelf'
import { validateWorkPublish } from '@/hooks/works/validatePublish'
import { revalidateAfterChange, revalidateAfterDelete } from '@/hooks/revalidate/revalidate'

/** Obras. */
export const Works: CollectionConfig = {
  slug: 'works',
  labels: { singular: 'Obra', plural: 'Obras' },
  admin: {
    group: 'Museo',
    useAsTitle: 'title',
    defaultColumns: ['title', 'area', 'status', 'updatedAt'],
    components: {
      edit: {
        // F-03/F-08: "Ubicar en su sala" / "Restaurar y ubicar" + "Ver en el museo" (solo guardada).
        beforeDocumentControls: ['/components/admin/PlaceInMuseum/PlaceInMuseum#PlaceInMuseum'],
      },
    },
  },
  access: {
    read: readWorks,
    create: authenticated,
    update: authenticated,
    // A-41': sin botón de borrar
    delete: nobody,
  },
  hooks: {
    beforeChange: [validateWorkPublish],
    afterChange: [syncWorkShelf, refreshShelfLabels('work'), revalidateAfterChange('works')],
    afterDelete: [revalidateAfterDelete('works')],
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
      admin: {
        description:
          'Descriptor corto: es el texto de la cartela en la sala (si no entra, se recorta).',
      },
    },
    {
      // D-16
      name: 'showAbstract',
      type: 'checkbox',
      label: 'Mostrar la descripción corta como resumen en la ficha',
      defaultValue: false,
      admin: {
        description:
          'Si está marcada, la página de la obra muestra la descripción corta (el texto de la cartela en la sala) como resumen, arriba de la descripción completa.',
      },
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
