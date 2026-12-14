/** Campo compartido `Scene` (capas con objetos visuales). Lo usan los globals `entrance` y `hall`. */

import type { Field } from 'payload'

/** Escena compartida por la entrada y la sala principal (spec content-model → Globals). */
export const sceneField: Field = {
  name: 'scene',
  type: 'group',
  label: 'Escena',
  fields: [
    {
      name: 'aspect',
      type: 'select',
      label: 'Proporción',
      defaultValue: '16/9',
      options: [
        { label: '16:9', value: '16/9' },
        { label: '4:3', value: '4/3' },
        { label: '3:2', value: '3/2' },
        { label: '1:1', value: '1/1' },
      ],
    },
    {
      // entrance-editor.md, "Límites de la escena" (P5.T10): cuánto pueden pasar los objetos del borde
      name: 'bleed',
      type: 'number',
      label: 'Margen fuera del borde (%)',
      min: 0,
      max: 20,
      defaultValue: 0,
      admin: {
        description:
          'Cuánto pueden salirse los objetos más allá de cada borde, en % del ancho de la escena (0 a 20). Lo que se sale no se ve.',
      },
    },
    {
      name: 'layers',
      type: 'array',
      label: 'Capas',
      labels: { singular: 'Capa', plural: 'Capas' },
      fields: [
        { name: 'depth', type: 'number', label: 'Profundidad', defaultValue: 0 },
        {
          name: 'objects',
          type: 'array',
          label: 'Objetos',
          labels: { singular: 'Objeto', plural: 'Objetos' },
          fields: [
            {
              name: 'visual',
              type: 'relationship',
              relationTo: 'visual-objects',
              label: 'Objeto visual',
              required: true,
            },
            // con margen (bleed) puede pasar de 0–100; ES-02 controla el límite real
            { name: 'x', type: 'number', label: 'X (%)', min: -20, max: 120, defaultValue: 0 },
            {
              // A-30 (ajuste 2026-12-05, ADR 0004): `y` es la BASE del objeto, no su borde de arriba
              name: 'y',
              type: 'number',
              label: 'Y de la base (%)',
              min: -40,
              max: 140,
              defaultValue: 0,
              admin: {
                description:
                  'Dónde apoya el objeto: 0 = borde de arriba de la escena, 100 = borde de abajo. El objeto crece hacia arriba desde ese punto, así que para ponerlo en el piso usá un valor alto (80-95).',
              },
            },
            { name: 'width', type: 'number', label: 'Ancho (%)', min: 0, max: 100 },
            { name: 'z', type: 'number', label: 'Orden en profundidad (z)', defaultValue: 0 },
            { name: 'link', type: 'text', label: 'Enlace' },
          ],
        },
      ],
    },
  ],
}
