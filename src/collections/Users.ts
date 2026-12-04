import type { CollectionConfig } from 'payload'
import { requestOrigin, resetEmailHtml, resetEmailSubject } from '../lib/reset-email'

// A-51: usuarios del admin. Todos son `admin`; solo un admin con sesión crea o borra usuarios.
// Sin usuarios, Payload muestra su pantalla de "crear el primer usuario" (create sin sesión solo
// pasa con la base vacía, ver `first-register` en Payload).
const loggedIn = ({ req }: { req: { user?: unknown } }) => Boolean(req.user)

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Usuario', plural: 'Usuarios' },
  admin: {
    group: 'Sistema',
    useAsTitle: 'name',
    defaultColumns: ['name', 'email', 'role'],
  },
  auth: {
    // A-51: 5 intentos fallidos bloquean la cuenta 15 minutos.
    maxLoginAttempts: 5,
    lockTime: 15 * 60 * 1000,
    forgotPassword: {
      generateEmailSubject: () => resetEmailSubject,
      generateEmailHTML: ({ req, token, user } = {}) =>
        resetEmailHtml({
          origin: requestOrigin(req?.payload.config.serverURL, req),
          token: token ?? '',
          name: (user as { name?: string } | undefined)?.name,
        }),
    },
  },
  access: {
    create: loggedIn,
    read: loggedIn,
    update: loggedIn,
    delete: loggedIn,
  },
  fields: [
    {
      name: 'name',
      label: 'Nombre',
      type: 'text',
      // Obligatorio por validación, no por `required`: así el tipo generado no lo exige en cada create()
      // (los helpers de tests lo crean sin nombre) y el hook de abajo lo completa desde el email.
      validate: (value: string | null | undefined) =>
        (typeof value === 'string' && value.trim() !== '') || 'El nombre es obligatorio',
      hooks: {
        // Si no viene nombre (scripts, tests), se usa la parte local del email.
        beforeValidate: [
          ({ value, siblingData }) => {
            if (typeof value === 'string' && value.trim()) return value
            const email = (siblingData as { email?: string }).email
            return email ? email.split('@')[0] : value
          },
        ],
      },
    },
    {
      name: 'role',
      label: 'Rol',
      type: 'select',
      options: [{ label: 'Administrador', value: 'admin' }],
      // Sin required: con defaultValue el tipo generado lo exige en cada create() (rompería los helpers de tests).
      // La base igual lo guarda con DEFAULT 'admin'.
      defaultValue: 'admin',
      admin: { readOnly: true },
    },
  ],
}
