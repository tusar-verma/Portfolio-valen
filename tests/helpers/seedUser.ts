/**
 * Helper de e2e: crea y borra usuarios del admin. Cada spec que corre en paralelo usa su propio
 * usuario (`testUser`, `editUser`…): si compartieran uno, el `afterAll` de un spec lo borraría
 * con la sesión del otro abierta.
 */

import { getPayload } from 'payload'
import config from '../../src/payload.config.js'

/** Red de seguridad: los e2e borran y crean usuarios, solo contra una base `*_test`. */
function assertTestDatabase(): void {
  const url = process.env.DATABASE_URL ?? ''
  if (!/\/[^/?]*_test(\?|$)/.test(url)) {
    throw new Error('e2e: DATABASE_URL no apunta a una base de pruebas (*_test). Se cancela.')
  }
}

export const testUser = {
  name: 'Dev',
  email: 'dev@payloadcms.com',
  password: 'test',
}

/** Usuario propio de los e2e del modo edición (`edit-enter.e2e`). */
export const editUser = {
  name: 'Editora',
  email: 'editora-e2e@test.dev',
  password: 'test-editora',
}

/** Usuario de `edit-mode.e2e` (cada spec en paralelo, el suyo). */
export const editModeUser = {
  name: 'Editora sala',
  email: 'editora-sala-e2e@test.dev',
  password: 'test-editora-sala',
}

/** Usuario de `edit-guard.e2e`. */
export const editGuardUser = {
  name: 'Editora guarda',
  email: 'editora-guarda-e2e@test.dev',
  password: 'test-editora-guarda',
}

/** Usuario de `edit-grid.e2e` (P3.T4). */
export const editGridUser = {
  name: 'Editora grilla',
  email: 'editora-grilla-e2e@test.dev',
  password: 'test-editora-grilla',
}

/** Usuario de `edit-item.e2e` (P3.T4). */
export const editItemUser = {
  name: 'Editora obra',
  email: 'editora-obra-e2e@test.dev',
  password: 'test-editora-obra',
}

/** Usuario de `edit-item-drag.e2e` (arrastre preciso de obras dentro del área, A-11). */
export const editDragUser = {
  name: 'Editora arrastre',
  email: 'editora-arrastre-e2e@test.dev',
  password: 'test-editora-arrastre',
}

/** Usuario de `edit-panel.e2e` (P3.T4). */
export const editPanelUser = {
  name: 'Editora panel',
  email: 'editora-panel-e2e@test.dev',
  password: 'test-editora-panel',
}

/** Usuario de `edit-flow.e2e` (P3.T5: guardar, sala pública, F-06). */
export const editFlowUser = {
  name: 'Editora guardado',
  email: 'editora-guardado-e2e@test.dev',
  password: 'test-editora-guardado',
}

/** Usuario de `edit-conflict.e2e` (P3.T5: dos pestañas, A-44'). */
export const editConflictUser = {
  name: 'Editora conflicto',
  email: 'editora-conflicto-e2e@test.dev',
  password: 'test-editora-conflicto',
}

/** Usuario de `plan-editor.e2e` (P5.T6: editor de plano del museo). */
/** Usuario de `entrance-editor.e2e` (P5.T10). */
export const editEntranceUser = {
  name: 'Editora entrada',
  email: 'editora-entrada-e2e@test.dev',
  password: 'test-editora-entrada',
}

export const editPlanUser = {
  name: 'Editora plano',
  email: 'editora-plano-e2e@test.dev',
  password: 'test-editora-plano',
}

/** Usuario de `edit-parity.e2e` (P3.T6: paridad edición/público, AC-edit-24). */
export const editParityUser = {
  name: 'Editora paridad',
  email: 'editora-paridad-e2e@test.dev',
  password: 'test-editora-paridad',
}

/** Usuario de `draft.e2e` (P3.T6: Draft Mode, AC-edit-08 y AC-pub-19). */
export const editDraftUser = {
  name: 'Editora borrador',
  email: 'editora-borrador-e2e@test.dev',
  password: 'test-editora-borrador',
}

/** Usuario de `edit-carousel.e2e` (P3.T7: obras de un carrusel en el modo edición, AC-car-10..13). */
export const editCarouselUser = {
  name: 'Editora carrusel',
  email: 'editora-carrusel-e2e@test.dev',
  password: 'test-editora-carrusel',
}

/** Usuarios de los e2e de los flujos de contenido (P4.T6, `flow-*.e2e`): uno por spec. */
export const flowCreateUser = {
  name: 'Editora crear',
  email: 'editora-crear-e2e@test.dev',
  password: 'test-editora-crear',
}

export const flowSeriesUser = {
  name: 'Editora series',
  email: 'editora-series-e2e@test.dev',
  password: 'test-editora-series',
}

export const flowPlaceUser = {
  name: 'Editora ubicar',
  email: 'editora-ubicar-e2e@test.dev',
  password: 'test-editora-ubicar',
}

export const flowArchiveUser = {
  name: 'Editora archivar',
  email: 'editora-archivar-e2e@test.dev',
  password: 'test-editora-archivar',
}

export const flowConflictUser = {
  name: 'Editora conflicto contenido',
  email: 'editora-conflicto-contenido-e2e@test.dev',
  password: 'test-editora-conflicto-contenido',
}

export const flowA11yUser = {
  name: 'Editora accesible',
  email: 'editora-accesible-e2e@test.dev',
  password: 'test-editora-accesible',
}

/**
 * Seeds a test user for e2e admin tests.
 */
export async function seedTestUser(user: typeof testUser = testUser): Promise<void> {
  assertTestDatabase()
  const payload = await getPayload({ config })

  // Delete existing test user if any
  await payload.delete({
    collection: 'users',
    where: {
      email: {
        equals: user.email,
      },
    },
  })

  // Create fresh test user
  await payload.create({
    collection: 'users',
    data: user,
  })
}

/**
 * Cleans up test user after tests
 */
export async function cleanupTestUser(user: typeof testUser = testUser): Promise<void> {
  assertTestDatabase()
  const payload = await getPayload({ config })

  await payload.delete({
    collection: 'users',
    where: {
      email: {
        equals: user.email,
      },
    },
  })
}
