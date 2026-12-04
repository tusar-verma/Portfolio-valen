/** Campo compartido: lugares donde el bichito se asoma (D-10). Lo usan áreas, `entrance` y `hall`. */

import type { Field } from 'payload'

/** Lugares donde el bichito puede asomarse (D-10). */
export const mascotSpotsField: Field = {
  name: 'mascotSpots',
  type: 'array',
  label: 'Lugares del bichito',
  labels: { singular: 'Lugar', plural: 'Lugares' },
  fields: [
    { name: 'x', type: 'number', label: 'X (%)', min: 0, max: 100, required: true },
    { name: 'y', type: 'number', label: 'Y (%)', min: 0, max: 100, required: true },
    {
      name: 'side',
      type: 'select',
      label: 'Lado',
      required: true,
      defaultValue: 'bottom',
      options: [
        { label: 'Izquierda', value: 'left' },
        { label: 'Derecha', value: 'right' },
        { label: 'Abajo', value: 'bottom' },
      ],
    },
  ],
}
