/** Colección `areas` (Áreas = salas = puertas). Nace `disabled` (F-10, R-14); no se borra desde el admin (A-41'). */

import type { CollectionConfig } from 'payload'

import { authenticated, nobody } from '@/access/authenticated'
import { readAreas } from '@/access/visibility'
import { DEFAULT_AREA_STATUS } from '@/domain/lifecycle'
import { hallPlacementField } from '@/fields/placement'
import { mascotSpotsField } from '@/fields/mascotSpots'
import { hideArchivedByDefault } from '@/lib/admin-filters'
import { slugField } from '@/fields/slug'
import { removeAreaDoors } from '@/hooks/museum/museum'
import { revalidateAfterChange, revalidateAfterDelete } from '@/hooks/revalidate/revalidate'

/** Áreas del museo (salas). F-10: nacen deshabilitadas. */
export const Areas: CollectionConfig = {
  slug: 'areas',
  labels: { singular: 'Área', plural: 'Áreas' },
  admin: {
    group: 'Museo',
    useAsTitle: 'name',
    defaultColumns: ['name', 'status', 'slug', 'updatedAt'],
    // R-14: las archivadas no salen en el listado salvo que se filtre por Estado
    baseFilter: hideArchivedByDefault,
    components: {
      edit: {
        // A-41': botón "Editar en el museo" en la ficha (solo con el área ya guardada).
        beforeDocumentControls: ['/components/admin/EditInMuseum/EditInMuseum#EditAreaInMuseum'],
      },
    },
  },
  hooks: {
    // R-15: el área borrada deja de tener puerta en el museo 3D (AC-mg-16)
    beforeDelete: [removeAreaDoors],
    afterChange: [revalidateAfterChange('areas')],
    afterDelete: [revalidateAfterDelete('areas')],
  },
  access: {
    read: readAreas,
    create: authenticated,
    update: authenticated,
    // A-41': el borrado definitivo llega con la zona de peligro (P6)
    delete: nobody,
  },
  fields: [
    { name: 'name', type: 'text', label: 'Nombre', required: true },
    slugField('name'),
    {
      name: 'status',
      type: 'select',
      label: 'Estado',
      required: true,
      defaultValue: DEFAULT_AREA_STATUS,
      index: true,
      options: [
        { label: 'Activa', value: 'active' },
        { label: 'Deshabilitada', value: 'disabled' },
        { label: 'Archivada', value: 'archived' },
      ],
      admin: { position: 'sidebar' },
    },
    { name: 'intro', type: 'richText', label: 'Introducción' },
    {
      name: 'door',
      type: 'relationship',
      relationTo: 'visual-objects',
      label: 'Puerta',
      // AC-cm-02
      filterOptions: { category: { equals: 'door' } },
    },
    {
      name: 'background',
      type: 'relationship',
      relationTo: 'visual-objects',
      label: 'Fondo',
      filterOptions: { category: { equals: 'background' } },
    },
    {
      name: 'defaultShelfType',
      type: 'relationship',
      relationTo: 'visual-objects',
      label: 'Tipo de estante por defecto',
      filterOptions: { category: { equals: 'shelf' } },
    },
    hallPlacementField,
    mascotSpotsField,
    { name: 'mascotEnabled', type: 'checkbox', label: 'Bichito habilitado', defaultValue: true },
    {
      // A-44': control de concurrencia del layout. Solo la mueven el CAS de `saveAreaLayout` y
      // `bumpLayoutVersion` (SQL directo); el formulario del admin la manda con el valor que tenía al
      // abrirse, así que una edición del área nunca la cambia (si no, podría volver atrás).
      name: 'layoutVersion',
      type: 'number',
      label: 'Versión del layout',
      defaultValue: 0,
      admin: { readOnly: true, position: 'sidebar' },
      hooks: {
        beforeChange: [
          ({ value, originalDoc, operation }) =>
            operation === 'update' ? (originalDoc?.layoutVersion ?? value) : value,
        ],
      },
    },
  ],
}
