# Implementación: guardar el layout de una sala (`saveAreaLayout`)

> Spec: `docs/specs/layout-save.md` (y "Al guardar" de `docs/specs/edit-mode.md`) · Tareas: P3.T5

La artista acomoda una sala en el modo edición y aprieta **Guardar** (o Ctrl/Cmd+S). Todo se guarda junto o nada (A-42); si la sala cambió desde que la abrió, no se pisa nada y aparece el diálogo de conflicto (A-44'); el visitante siguiente ve la sala nueva (A-15', `updateTag`).

## Archivos

| Archivo                                               | Responsabilidad                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/server/actions/layout.ts`                        | Acción `'use server'` **delgada**: `requireEditor('saveAreaLayout')` → `runSaveAreaLayout` → `updateTag('area:{id}')` una vez tras el commit. Nunca lanza.                                                                                                                          |
| `src/server/layout/save-area-layout.ts`               | `runSaveAreaLayout` (límites + parseo + core) y `saveAreaLayoutCore` (transacción, CAS, validación, diff, commit). Tipos `SaveAreaLayoutResult`, `SaveErrorCode`, `LAYOUT_SAVE_CONTEXT`.                                                                                            |
| `src/server/layout/input.ts`                          | Esquema **zod estricto** (`parseLayoutInput`, `INVALID_INPUT` con `details.issues/shelfIds/limit`) y `toLayoutInput` (del layout del editor a la entrada; pura, la usa el cliente).                                                                                                 |
| `src/server/layout/session-db.ts`                     | SQL en la conexión de la transacción (`transactionDb`, sin caída al pool), `hookDb` (hooks), `bumpAreaVersion`, `casAreaVersion` (el CAS, extraído en P4.T3 sin cambiar el SQL: lo comparten `saveAreaLayout` y las acciones de contenido, [`content-flows.md`](content-flows.md)). |
| `src/lib/limits.ts`                                   | `DEFAULT_LIMITS` (300 estantes / 500 items), `LIMIT_BOUNDS` (1–1000), `resolveLimits`, `getLimits(payload, req?)`.                                                                                                                                                                  |
| `src/globals/Site.ts`                                 | Grupo `limits` ("Límites del editor y las salas"): `maxShelvesPerArea`, `maxItemsPerShelf`, con default/min/max de `lib/limits`. Migración `20261209_154608_site_limits` (solo agrega columnas).                                                                                    |
| `src/hooks/shelves/bumpLayoutVersion.ts`              | `afterChange`/`afterDelete` de `shelves`: toda escritura del layout **fuera** de la acción sube `layoutVersion` del área (y de la anterior si se mudó). No con `context.layoutSave`, no por un cambio de `label`.                                                                   |
| `src/collections/Areas.ts`                            | `layoutVersion` con un `beforeChange` de campo: en `update` conserva el valor guardado (el formulario del admin no puede volverla atrás).                                                                                                                                           |
| `src/domain/errors.ts`                                | `CONFLICT` en `DomainErrorCode`.                                                                                                                                                                                                                                                    |
| `src/components/editor/lib/saveLayout.ts`             | Puente cliente → acción: `toLayoutInput` + `toSaveResult`. Lo usa `AreaEditorShell` como `onSave` por defecto (chunk del editor).                                                                                                                                                   |
| `src/components/editor/ConflictDialog/`               | Diálogo "Esta sala cambió…" (`Recargar la sala` · `Cancelar`) y, tras Cancelar, el aviso en la barra con "Recargar la sala".                                                                                                                                                        |
| `src/components/editor/EditModeProvider/reducer.ts`   | `SAVE_START` guarda lo enviado (`save.sent`); `SAVE_OK { state, unplaced }` reemplaza `baseline` y, si no se editó mientras guardaba, el presente; mensaje con lo que quedó sin ubicar y links al admin.                                                                            |
| `src/components/editor/UnsavedGuard/UnsavedGuard.tsx` | `useForceLeave()`: salir sin preguntar (la recarga tras un conflicto).                                                                                                                                                                                                              |

**Bug 2026-12-09 (AC-edit-41):** "Recargar la sala" borraba el borrador local y recargaba, pero el retardo de ~500 ms del último cambio (`DRAFT_DELAY_MS`) seguía pendiente y lo volvía a escribir antes de que la página se fuera; al volver aparecía "Había cambios sin guardar sobre una versión vieja". Arreglo: `dropLocalDraft` marca un `ref` (`dropped`) y el retardo pendiente ya no escribe (`EditModeProvider.test`, `edit-conflict.e2e`).

## Flujo de datos

```
Guardar / Ctrl+S (EditModeProvider.save)
  → SAVE_START (save.sent = presente)
  → saveLayoutWithAction → toLayoutInput(areaId, layoutVersion, presente)   // solo ubicación y ajuste visual
  → saveAreaLayout (acción)
      1. requireEditor('saveAreaLayout')          // A-50: sin sesión → UNAUTHORIZED, no lee nada
      2. getLimits(payload) + parseLayoutInput    // zod estricto → INVALID_INPUT
      3. saveAreaLayoutCore
         a. createLocalReq({ user, context: LAYOUT_SAVE_CONTEXT }) + initTransaction
         b. CAS: UPDATE areas SET layout_version = layout_version + 1 … WHERE id AND layout_version = $exp
            RETURNING layout_version, slug        // en transactionDb (la sesión de la transacción)
            0 filas → killTransaction → resolveMismatch: NOT_FOUND | alreadySaved | CONFLICT
         c. readRoom (estantes, obras, series; con req)
         d. pertenencia (ids ⊆ estantes del área) → INVALID_INPUT details.shelfIds
         e. layout final = fijos de lo guardado + lo editado; items = reconcileItems(miembros, entrada)
            validateFinal: maxVisible solo en series, shelfType existe y es `shelf`, assertLayoutValid
         f. diff vacío → killTransaction (deshace el CAS) → ok alreadySaved
         g. payload.delete / payload.update con req, user, overrideAccess: false
         h. unplaced = obras/series de los estantes borrados (R-11)
         i. commitTransaction
         j. loadAreaEditState (fuera de la transacción) → { ok, layoutVersion, state, unplaced }
         catch → killTransaction → código (DomainError / APIError de hook / ActionError) o INTERNAL
      4. ok && !alreadySaved → updateTag('area:{id}')
  → SAVE_OK (baseline = state; borrador local de la versión vieja borrado; mensaje "Guardado." en aria-live)
  | SAVE_CONFLICT → ConflictDialog
  | SAVE_FAIL → role="alert", los cambios quedan
```

- **Contexto de las escrituras** (`LAYOUT_SAVE_CONTEXT`): `layoutSave` (el bump no vuelve a subir la versión), `layoutValidated` (el hook de validación saltea el chequeo de superposición uno por uno: un intercambio de lugar tiene choques transitorios) y `disableRevalidate` (los hooks no mandan etiquetas).
- **Escrituras parciales.** `payload.update` recibe solo `grid`, `text.anchor/span` (y `freeGrid` con `free`), `items`, `maxVisible`, `shelfType`. Payload mezcla con lo guardado lo que no viaja: `text.mode/custom`, `label`, `kind`, obra y serie no se tocan (lo prueba AC-save-05).
- **Comparación** (`comparable`): igual que `toSavedShelf` del reducer; la caja libre solo cuenta con la cartela en `free`, así ir a libre y volver no deja cambios fantasma. Reintentar la misma entrada da diff vacío → `alreadySaved` (AC-save-13).

### Escondites del bichito (P5.T7, F-14)

La entrada acepta la clave **opcional** `mascotSpots: [{ x, y, side }]` (estricta, % de la escena, hasta 12, `MAX_AREA_SPOTS`). Sin la clave, los escondites guardados no se tocan; con ella, el core los compara con los del área (dentro de la transacción) y, si cambiaron, actualiza el área con `req`. Cuentan para "sin cambios" (`alreadySaved`) y para la idempotencia de `resolveMismatch`. `AreaEditState.mascotSpots` los devuelve. Ver [`mascot.md`](mascot.md#editor-de-escondites-p5t7-f-14).

## Dónde se aplica cada regla

| ID / AC                  | Dónde (archivo:función)                                                    | Test                                                                                 |
| ------------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| A-50 / AC-save-01        | `actions/layout.ts:saveAreaLayout` → `requireEditor`                       | `src/server/actions/layout.test.ts`                                                  |
| AC-save-02               | `auth.ts:editorFromHeaders` (P3.T2)                                        | `tests/int/auth.int.spec.ts`                                                         |
| AC-save-03               | `layout/input.ts:parseLayoutInput`                                         | `src/server/layout/input.test.ts`, `layout-save.int.spec.ts`                         |
| A-44' / AC-save-04, 12   | `save-area-layout.ts:saveAreaLayoutCore` (CAS) + `resolveMismatch`         | `tests/int/layout-save.int.spec.ts`                                                  |
| AC-save-05               | `saveAreaLayoutCore` pasos g–j                                             | ídem                                                                                 |
| R-11 / F-06 / AC-save-06 | `saveAreaLayoutCore` paso h (`payload.delete` del estante solo)            | ídem, `tests/e2e/edit-flow.e2e.spec.ts`                                              |
| A-42 / AC-save-07        | transacción + `killTransaction` en el `catch`                              | ídem                                                                                 |
| A-31 / AC-save-08        | `validateFinal` → `assertLayoutValid` con `toTextSpec`                     | ídem                                                                                 |
| AC-save-09               | `assertMembership`; sin `id` → zod                                         | ídem                                                                                 |
| A-11 / D-14 / AC-save-10 | `finalShelf` → `reconcileItems`                                            | ídem                                                                                 |
| AC-save-11               | `validateFinal`                                                            | ídem                                                                                 |
| AC-save-13, 14           | `resolveMismatch` (reintento) y paso f (diff vacío)                        | ídem                                                                                 |
| AC-save-15               | `hooks/shelves/bumpLayoutVersion.ts`; `Areas.layoutVersion` (campo)        | `tests/int/shelves.int.spec.ts`                                                      |
| A-15' / AC-save-16       | `actions/layout.ts` (`updateTag`), `LAYOUT_SAVE_CONTEXT.disableRevalidate` | `layout.test.ts`, `layout-save.int.spec.ts`, `edit-flow.e2e.spec.ts`                 |
| AC-save-17               | `session-db.ts:transactionDb`                                              | `src/server/layout/save-area-layout.test.ts`                                         |
| AC-save-18               | logs del core y la acción; `toFailure` (INTERNAL genérico)                 | `layout.test.ts`, `save-area-layout.test.ts`                                         |
| AC-save-19               | `lib/limits.ts`, `Site.limits`                                             | `src/lib/limits.test.ts`, `layout-save.int.spec.ts`                                  |
| AC-edit-33, 40           | `reducer.ts:SAVE_OK` (mensaje), acción (`updateTag`)                       | `EditBar.test.tsx`, `reducer.test.ts`, `tests/e2e/edit-flow.e2e.spec.ts`             |
| AC-edit-41 (decisión 6)  | `ConflictDialog`                                                           | `ConflictDialog.test.tsx`, `EditBar.test.tsx`, `tests/e2e/edit-conflict.e2e.spec.ts` |

## Cómo depurar

- Logs:
  - `[saveAreaLayout] start area=7 expected=3 user=1 shelves=12`
  - `[saveAreaLayout] ok area=7 version=4 updated=3 removed=1 ms=84`
  - `[saveAreaLayout] already-saved area=7 version=4`
  - `[saveAreaLayout] conflict area=7 expected=3 current=5`
  - `[saveAreaLayout] error code=GRID_OVERLAP area=7`
  - `[saveAreaLayout] error code=INTERNAL area=7 message=…` (el cliente recibe solo el texto genérico)
  - `[auth] unauthorized action=saveAreaLayout`
  - `[bumpLayoutVersion] shelf=12 areas=7 op=update` (escrituras del admin)
  - `[edit] conflict-reload area=7` (cliente)
- Códigos: `CONFLICT` (alguien cambió la sala: otra pestaña o el admin; mirar `[bumpLayoutVersion]`), `GRID_OVERLAP`/`GRID_OUT_OF_BOUNDS` (el layout final no entra; el cliente ya lo adelanta), `R-03_VIOLATION` (la obra cambió de área en el medio; lo prueba AC-save-07 con SQL directo), `INVALID_INPUT` (mirar `details`: `issues`, `shelfIds`, `limit`, `shelfType`, `shelfId`).
- Versión de una sala: `SELECT id, slug, layout_version FROM areas;` (es `numeric`: node-postgres la devuelve como texto).

## Trampas encontradas

- **El CAS no puede ir por la Local API.** `payload.update({ where: { layoutVersion } })` primero busca ids sin lock y después escribe: dos pedidos pasarían. Y el `getTransaction` interno cae al pool sin avisar; `transactionDb` lanza `INTERNAL` en vez de eso (AC-save-17).
- **El formulario del área manda `layoutVersion`** (aunque sea de solo lectura) con el valor que tenía al abrirse. Sin el `beforeChange` del campo, guardar el nombre del área podía volver la versión atrás (un ABA para el CAS).
- **Un `ActionError('INTERNAL')` no se muestra tal cual:** `toFailure` lo reemplaza por el mensaje genérico (AC-save-18).
- **`findUnplacedWorks`** cuenta también las obras de una serie (no tienen estante propio): en los tests, `toContain`, no `toEqual`.
- **Corrimiento de las obras:** la spec dice `offsetX/Y` en [-100, 100], pero la decisión 12 de `edit-mode.md` (2026-12-09) cambió el límite al área de las obras, con `OFFSET_LIMIT` (±10 000) como red de seguridad. La entrada acepta ±`OFFSET_LIMIT` (si no, una obra corrida por un estante ancho no se podría guardar).
- **Recargar tras un conflicto** pasa por `useForceLeave` (la guarda no pregunta) y borra el borrador de la versión vieja antes; si no, aparecía "Había cambios sin guardar sobre una versión vieja" al volver.
- **Editar mientras guarda:** `SAVE_OK` solo reemplaza el presente si no cambió desde `SAVE_START` (`save.sent`); si cambió, lo nuevo queda como "con cambios".
- **Crear o generar la migración sin tocar la base de desarrollo:** `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/museo_test pnpm migrate:create <nombre>` (la CLI no pisa variables ya definidas).
