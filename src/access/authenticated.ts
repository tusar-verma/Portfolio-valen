import type { Access } from 'payload'

/** Solo con sesión iniciada. El acceso de visitantes llega en P1.T4. */
export const authenticated: Access = ({ req }) => Boolean(req.user)

/** Nadie borra desde el admin ni la API (A-41'). */
export const nobody: Access = () => false

/** Lectura pública. */
export const anyone: Access = () => true
