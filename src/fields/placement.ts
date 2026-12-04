/** Campo compartido: posición de un elemento en la sala principal, en % (D-01). Lo usan áreas y `storage`. */

import type { Field } from 'payload'

/** Posición de un elemento en la sala principal, en % (D-01). */
export const hallPlacementField: Field = {
  name: 'hallPlacement',
  type: 'group',
  label: 'Ubicación en la sala principal',
  fields: [
    { name: 'x', type: 'number', label: 'X (%)', min: 0, max: 100 },
    { name: 'y', type: 'number', label: 'Y (%)', min: 0, max: 100 },
    { name: 'width', type: 'number', label: 'Ancho (%)', min: 0, max: 100 },
    { name: 'z', type: 'number', label: 'Orden en profundidad (z)', defaultValue: 0 },
    { name: 'layer', type: 'number', label: 'Capa', defaultValue: 0 },
  ],
}
