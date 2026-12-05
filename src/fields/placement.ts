/** Campo compartido: posición de un elemento en la sala principal, en % (D-01). Lo usan áreas y `storage`. */

import type { Field } from 'payload'

/** Posición de un elemento en la sala principal, en % (D-01). */
export const hallPlacementField: Field = {
  name: 'hallPlacement',
  type: 'group',
  label: 'Ubicación en la sala principal',
  fields: [
    { name: 'x', type: 'number', label: 'X (%)', min: 0, max: 100 },
    {
      // D-01 (ajuste 2026-12-05, ADR 0004): `y` es la BASE de la puerta, no su borde de arriba
      name: 'y',
      type: 'number',
      label: 'Y de la base (%)',
      min: 0,
      max: 100,
      admin: {
        description:
          'Dónde apoya la puerta: 0 = borde de arriba de la sala, 100 = borde de abajo. La puerta crece hacia arriba desde ese punto. Si dejás X o Y vacío, la puerta se ubica sola.',
      },
    },
    { name: 'width', type: 'number', label: 'Ancho (%)', min: 0, max: 100 },
    { name: 'z', type: 'number', label: 'Orden en profundidad (z)', defaultValue: 0 },
    { name: 'layer', type: 'number', label: 'Capa', defaultValue: 0 },
  ],
}
