/** Reglas de acceso básicas: `authenticated` (hay sesión), `nobody` (A-41') y `anyone` (lectura pública). */

import type { Access } from 'payload'

/** Solo con sesión iniciada. La lectura de visitantes vive en visibility.ts. */
export const authenticated: Access = ({ req }) => Boolean(req.user)

/** Nadie borra desde el admin ni la API (A-41'). */
export const nobody: Access = () => false

/** Lectura pública. */
export const anyone: Access = () => true
