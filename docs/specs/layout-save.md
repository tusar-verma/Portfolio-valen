# Spec: guardar el layout de una sala (`saveAreaLayout`)

> Tarea(s): P3.T2 (`requireEditor`), P3.T5 · Estado: **aprobada** (2026-12-08)
> IDs cubiertos: A-11, A-15', A-31, A-42, A-44', A-50, D-14, F-06, R-02…R-06, R-11
> Relacionadas: `edit-mode.md` (quién la llama), `domain-rules.md` (AC-dom-09, AC-dom-13/16/18, AC-dom-22, AC-dom-65), `docs/implementation/cache.md`, `docs/implementation/hooks-and-access.md`

## Comportamiento

La artista acomoda una sala en el modo edición y aprieta **Guardar**. Todos los cambios de esa sala (mover, redimensionar, quitar estantes, ajustar obras, cartelas, tipo de estante, `maxVisible` y orden de las obras de una serie) se guardan **juntos o no se guarda nada** (A-42). Si la sala cambió desde que la abrió (otra pestaña, el admin), no se pisa nada: se avisa (A-44'). Al terminar, el visitante siguiente ve la sala nueva.

## Contrato

Acción del servidor en `src/server/actions/layout.ts` (`'use server'`), delgada. La lógica vive en `src/server/layout/save-area-layout.ts` (`saveAreaLayoutCore`), que recibe `payload` y el usuario y se prueba con la Local API sin Next.

```ts
// Entrada
interface SaveAreaLayoutInput {
  areaId: number
  expectedVersion: number // layoutVersion con la que se cargó o se guardó por última vez
  shelves: LayoutShelfInput[] // TODOS los estantes que deben quedar en la sala
}
interface LayoutShelfInput {
  id: number // Fase 3: obligatorio (crear estantes llega en la Fase 4)
  grid: { x: number; y: number; w: number; h: number }
  text: {
    anchor: 'left' | 'right' | 'below' | 'free'
    span: number | null
    freeGrid: { x: number; y: number; w: number; h: number } | null
  }
  items: { work: number; scale: number; offsetX: number; offsetY: number }[] // en el orden del estante
  maxVisible: number | null // solo estantes de serie
  shelfType: number | null // null = el por defecto del área
}

// Salida (nunca lanza hacia el cliente: siempre un resultado)
type SaveAreaLayoutResult =
  | {
      ok: true
      layoutVersion: number
      alreadySaved: boolean
      state: AreaEditState // loadAreaEditState tras el commit (edit-mode.md)
      unplaced: { kind: 'work' | 'series'; id: number; title: string }[]
    } // R-11: lo que quedó sin estante
  | {
      ok: false
      code: SaveErrorCode
      message: string // message en español, para mostrar
      details?: Record<string, unknown> // p. ej. { currentVersion } o { conflictId }
    }

type SaveErrorCode =
  | 'UNAUTHORIZED' // sin sesión de Payload (A-50)
  | 'INVALID_INPUT' // forma, rangos, límites, ids ajenos, campos que no se pueden cambiar
  | 'NOT_FOUND' // el área no existe
  | 'CONFLICT' // layoutVersion distinta de expectedVersion (A-44')
  | 'GRID_OUT_OF_BOUNDS'
  | 'GRID_OVERLAP'
  | 'R-02_VIOLATION'
  | 'R-03_VIOLATION'
  | 'R-04_VIOLATION'
  | 'R-05_VIOLATION'
  | 'R-06_VIOLATION'
  | 'INTERNAL'
```

- `CONFLICT` se agrega a `DomainErrorCode` (`src/domain/errors.ts`, lo anticipa `docs/implementation/domain.md`). `UNAUTHORIZED`, `INVALID_INPUT`, `NOT_FOUND` e `INTERNAL` son códigos de la acción, no del dominio (`src/server/errors.ts`).
- **Solo cambia la ubicación y el ajuste visual.** `area`, `kind`, `work`, `series`, `text.mode` y `text.custom` no viajan: el esquema de entrada es **estricto** (una clave de más es `INVALID_INPUT`). Así el modo edición no puede mover un estante de sala ni cambiar su contenido.
- Validación de forma con **zod** (ya es dependencia) en `src/server/layout/input.ts`:
  - enteros: `areaId`, `expectedVersion ≥ 0`, `id`, `x, y ≥ 0`, `w, h ≥ 1`, `span ≥ 1 | null`, `maxVisible ≥ 1 | null`, `shelfType`, `items[].work`;
  - `scale` en [0,2, 3]; `offsetX`, `offsetY` en [-100, 100] (finitos);
    _Precisado el 2026-12-09 (P3.T5):_ con la decisión 12 de `edit-mode.md` el límite del corrimiento es el área de las obras; la entrada acepta ±`OFFSET_LIMIT` (10 000, `src/domain/work-size.ts`), la misma red de seguridad que el editor. Con ±100 no se podría guardar una obra corrida a lo largo de un estante ancho.
  - `freeGrid` obligatorio si `anchor = 'free'`;
  - ids de estante sin repetir; `items[].work` sin repetir dentro de un estante.
- **Límites configurables (decisión tomada 1):** no están escritos en el código de la acción. Se leen de un solo lugar, ver "Límites" abajo. Pasarse es `INVALID_INPUT` con `details.limit` (nombre y valor).

### Límites

**Dónde viven:** en el global `site` ("Sitio", grupo de admin "Ajustes"), en un grupo nuevo **`limits`** ("Límites del editor y las salas"):

| Campo               | Qué limita                                         | Por defecto | Rango permitido |
| ------------------- | -------------------------------------------------- | ----------- | --------------- |
| `maxShelvesPerArea` | estantes por sala en un guardado                   | 300         | 1–1000          |
| `maxItemsPerShelf`  | items (obras ajustadas) por estante en un guardado | 500         | 1–1000          |

_Cambio del 2026-12-08 (D-18):_ se quitó `shelfMaxWorks` (obras a la vez antes del carrusel). Con D-18 cada obra tiene su propio tamaño y el carrusel aparece por desborde, sin un número fijo (`shelf-carousel.md`). No llegó a existir en el código: no hay migración que deshacer.

- `src/lib/limits.ts` (puro) tiene **solo** los valores por defecto y los rangos (`DEFAULT_LIMITS`, `LIMIT_BOUNDS`): los usan los campos del global (`defaultValue`, `min`, `max`) y `getLimits(payload, req?)`, que lee `site.limits` (depth 0), completa lo que falte con los valores por defecto y recorta al rango. Los valores en uso se cambian desde el admin; los rangos protegen el sistema y solo cambian con código.
- **Por qué el global y no un módulo de configuración:** se ajustan sin deploy y desde el admin; el global `site` ya existe. Un módulo de configuración obligaría a un deploy para cada ajuste. El costo: una lectura de `site` por guardado (la sala ya no lee los límites: sin `shelfMaxWorks` no hace falta la etiqueta `site` por esto).
- Con los rangos máximos (1000 estantes × pocos items, o pocos estantes × 1000 items) el pedido típico sigue lejos del 1 MB por defecto de las acciones del servidor (`serverActions.bodySizeLimit`), que no se toca. Si un pedido igual lo pasara, Next lo rechaza antes de la acción: el editor lo muestra como "La sala es demasiado grande para guardarla de una vez".
- Cambiar `limits` es una migración (campos nuevos del global).

## Pasos

```
saveAreaLayout(input)                               // acción
  1. user = await requireEditor()                   // A-50: PRIMERO. Sin sesión → UNAUTHORIZED, no lee nada
  2. limits = await getLimits(payload)              // global site.limits, con defaults y rangos
     parsed = parseLayoutInput(input, limits)       // zod → INVALID_INPUT
  3. result = await saveAreaLayoutCore({ payload, user, input: parsed })
  4. if (result.ok && !result.alreadySaved) updateTag(`area:${areaId}`)   // DESPUÉS del commit
  5. return result

saveAreaLayoutCore
  a. req = await createLocalReq({ user, context: { layoutSave: true, layoutValidated: true,
                                                   disableRevalidate: true } }, payload)
     await initTransaction(req)
  b. CAS (bloquea la fila del área):
       UPDATE areas SET layout_version = layout_version + 1, updated_at = now()
       WHERE id = $areaId AND layout_version = $expectedVersion
       RETURNING layout_version
     0 filas → ¿existe el área? no → NOT_FOUND · sí → camino de CONFLICT (abajo)
  c. saved = estantes del área (con req; depth 0) + lo que hace falta para validar:
       obras de los estantes de obra (área, status), series (works), descripciones cortas
       (¿se dibuja la cartela?), tipos de estante pedidos (category)
  d. Pertenencia: ids de la entrada ⊆ ids de `saved` (si no → INVALID_INPUT, details.shelfIds).
     Lo que está en `saved` y no en la entrada = a borrar.
  e. Layout final = campos fijos de `saved` (kind, work, series, text.mode/custom) + lo editado.
     Validación completa con el dominio, ANTES de escribir:
       - assertLayoutValid(rects con occupiedRects + toTextSpec)      // A-31, AC-dom-09
       - shelfType: existe y category = 'shelf'                       // si no → INVALID_INPUT
       - maxVisible solo en kind = series                              // si no → INVALID_INPUT
       - items: reconcileItems(miembros, items)                        // A-11: los ajenos se descartan
  f. diff = layoutDiff(saved, final)                                   // src/domain/layout-diff.ts
     diff.create debe estar vacío (Fase 3)
     diff vacío → no escribe; rollback del CAS; ok con alreadySaved = true y la versión actual
  g. Aplicar, siempre con `req` (convención 5):
       por cada id de diff.remove → payload.delete({ collection: 'shelves', id, req, overrideAccess: false, user })
       por cada diff.update       → payload.update({ collection: 'shelves', id, data, req, overrideAccess: false, user })
     Los hooks de `shelves` corren igual (R-02…R-06, label, reconcileItems) salvo el chequeo de
     superposición uno por uno (`context.layoutValidated`, ya validado en e).
  h. unplaced = obras (kind work) y series (kind series) de los estantes borrados        // R-11
  i. await commitTransaction(req)
  j. state = loadAreaEditState(...) (fuera de la transacción) → { ok: true, layoutVersion, state, unplaced }
  catch (cualquier error en b…i): await killTransaction(req) → DomainError → su código; otro → INTERNAL
```

### Compare-and-swap (A-44')

- `layoutVersion` es un entero en `areas` (columna `layout_version`, `numeric` en la migración). El CAS va **primero** y como un `UPDATE … WHERE layout_version = $expected`: Postgres toma el lock de la fila. Dos guardados simultáneos de la misma sala se ordenan solos: el segundo espera al lock y, cuando el primero confirma, su `WHERE` ya no coincide → `CONFLICT`. Con el `READ COMMITTED` por defecto alcanza.
- **No** sirve `payload.update({ where: { layoutVersion: { equals } } })`: la Local API primero busca los ids (un `SELECT` sin lock) y después actualiza, así que dos pedidos podrían pasar los dos.
- El `UPDATE` se corre en la **conexión de la transacción**: `(payload.db as PostgresAdapter).sessions[await req.transactionID].db.execute(sql\`…\`)`, con `sql`de`@payloadcms/db-postgres`. Si no existe la sesión para ese `transactionID`, es `INTERNAL`: **nunca** se cae al pool general (el `getTransaction` interno de Payload sí lo hace, en silencio, y el CAS quedaría fuera de la transacción).
- El CAS no dispara los hooks de `areas` (es SQL directo): no hace falta, la acción invalida la caché por su cuenta.

### Camino de `CONFLICT` e idempotencia

Si el CAS no coincide:

1. Se lee el layout actual del área y se calcula `layoutDiff(actual, entrada)`.
2. **Vacío** → la entrada ya es lo guardado (por ejemplo, un reintento después de perder la respuesta, o un doble clic): `{ ok: true, alreadySaved: true, layoutVersion: actual, state }`. No escribe ni invalida.
3. **No vacío** → `{ ok: false, code: 'CONFLICT', details: { currentVersion } }`. No escribe nada.

Así reintentar el mismo guardado es seguro sin agregar un id de operación.

### Toda escritura de estantes mueve la versión

El CAS solo detecta cambios si **todo** lo que toca el layout de una sala mueve `layoutVersion`. Si no, un estante creado o movido en el admin mientras el editor está abierto se pisaría o se borraría al guardar (el editor no lo conoce). Se agrega a `shelves`:

- Hook `bumpLayoutVersion` (`afterChange` y `afterDelete`): si **no** viene de `saveAreaLayout` (`context.layoutSave !== true`) y cambió algo del layout (crear, borrar, `grid`, `text.anchor/span/freeGrid`, `items`, `maxVisible`, `shelfType`), hace `layout_version = layout_version + 1` en su área (y en el área anterior si cambió), con `req`.
- No lo mueve un cambio que solo toca `label` (`refreshShelfLabels` al cambiar el título de una obra): evita conflictos falsos.
- Sí lo mueven, por pasar por los hooks de `shelves`: archivar una obra (R-12) o cambiarla de área (A-14), que borran su estante; reconciliar `items` al cambiar las obras de una serie (AC-dom-18); y los flujos de la Fase 4 que crean estantes.

### R-11: quitar estantes

Borrar un estante en el paso g es `payload.delete` de **ese estante** y nada más: la obra o la serie quedan intactas (`R-11`, AC-dom-22) y la obra aparece en "publicadas sin estante" (`unplacedWorks`). La respuesta trae `unplaced` para que el editor lo diga.

### Rollback

Todo pasa en una transacción de Payload (`initTransaction` / `commitTransaction` / `killTransaction`) y cada llamada anidada lleva `req`. Si algo falla entre b e i (un hook que lanza `R-03_VIOLATION` porque la obra cambió de área en el medio, un error de la base, un error inesperado), se hace `killTransaction`: no queda ningún estante cambiado **y la versión vuelve a la anterior** (el CAS también se deshace).

### Caché (A-15')

- La acción pasa `context.disableRevalidate` a sus escrituras: los hooks de `shelves` no envían etiquetas (evita un `revalidateTag(…, 'max')` repetido y diferido).
- Después de `commitTransaction`, la acción llama **una vez** a `updateTag('area:{areaId}')`. `updateTag` solo funciona en acciones del servidor y vence la entrada al momento: el visitante siguiente espera los datos nuevos (read-your-own-writes), sin ver la sala vieja.
- Alcanza con `area:{id}`: guardar el layout solo cambia lo que dibuja esa sala. No cambian slugs, estados, ni obras o series (`areas`, `work:*`, `series:*` quedan igual).
- En un rollback no se invalida nada.

### Logs

- Inicio: `[saveAreaLayout] start area=7 expected=3 user=1 shelves=12`
- Éxito: `[saveAreaLayout] ok area=7 version=4 updated=3 removed=1 ms=84`
- Reintento ya guardado: `[saveAreaLayout] already-saved area=7 version=4`
- Conflicto: `[saveAreaLayout] conflict area=7 expected=3 current=5`
- Rechazo: `[saveAreaLayout] error code=GRID_OVERLAP area=7`
- Sin sesión: `[auth] unauthorized action=saveAreaLayout`
- Error inesperado: `[saveAreaLayout] error code=INTERNAL area=7 message=…` (el cliente recibe solo un mensaje genérico).

## Reglas aplicadas

- A-50: `requireEditor()` es lo primero; nunca se confía en que la UI estaba oculta. Las escrituras van con `user` y `overrideAccess: false`, así el acceso de Payload también se aplica.
- A-42: una sola transacción; si falla, no se guarda nada.
- A-44': compare-and-swap sobre `Area.layoutVersion`.
- A-31 / AC-dom-09: el layout completo se valida antes de escribir, incluidas las cartelas; en el medio puede haber superposiciones transitorias (por eso `context.layoutValidated`).
- R-02…R-06: los hooks de `shelves` siguen validando cada estante (el contenido no cambia, así que en la práctica no deberían saltar).
- A-11 / D-14: `items` solo guarda el ajuste visual; los items ajenos se descartan; se conserva el orden del estante y las obras nuevas de la serie van al final (AC-dom-13).
- R-11 / F-06: quitar un estante no toca la obra ni la serie.
- A-15': `updateTag` en la acción, después del commit.

## Criterios de aceptación

Tests de integración contra `pg-test` en `tests/int/layout-save.int.spec.ts` (llaman a `saveAreaLayoutCore` con la Local API); los de la acción, con `requireEditor` y `next/cache` simulados.

| ID         | Criterio (verificable)                                                                                                                                                                                                                                           | Test                                                           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| AC-save-01 | A-50: sin sesión, la acción devuelve `UNAUTHORIZED`, no llama a `saveAreaLayoutCore` ni a `updateTag` y loguea `[auth] unauthorized action=saveAreaLayout`                                                                                                       | `src/server/actions/layout.test.ts`                            |
| AC-save-02 | `editorFromHeaders(payload, headers)` (la base de `getEditor`/`requireEditor`, sin Next) devuelve el usuario con una sesión válida y `null` sin cookie, con token vencido o con un usuario de otra colección; `requireEditor` convierte `null` en `UNAUTHORIZED` | `tests/int/auth.int.spec.ts`                                   |
| AC-save-03 | Entrada inválida → `INVALID_INPUT`: tipos, enteros, `scale` fuera de [0,2, 3], offset fuera de [-100, 100], `freeGrid` faltante con `free`, ids repetidos, claves de más (`kind`, `work`, `area`…), y los límites de `site.limits` (con `details.limit`)         | `src/server/layout/input.test.ts`                              |
| AC-save-04 | A-44': con `expectedVersion` vieja y cambios distintos → `CONFLICT` con `currentVersion`; ningún estante cambia                                                                                                                                                  | `tests/int/layout-save.int.spec.ts`                            |
| AC-save-05 | Éxito: la versión sube exactamente 1; los estantes quedan como en la entrada; la respuesta trae `state` = `loadAreaEditState` y la versión nueva                                                                                                                 | `tests/int/layout-save.int.spec.ts`                            |
| AC-save-06 | R-11 / F-06: un estante que falta en la entrada se borra; la obra sigue `published` y aparece en `unplacedWorks`; la serie sigue igual; `unplaced` los nombra                                                                                                    | `tests/int/layout-save.int.spec.ts`                            |
| AC-save-07 | Rollback: si falla la escritura del segundo estante de tres, no cambia ninguno y `layoutVersion` queda igual                                                                                                                                                     | `tests/int/layout-save.int.spec.ts`                            |
| AC-save-08 | A-31 / AC-dom-09: un layout final con un estante sobre otro, sobre la cartela de otro, o con una cartela sobre otro → `GRID_OVERLAP` sin escribir; un intercambio de lugar entre dos estantes (superposición solo transitoria) se acepta                         | `tests/int/layout-save.int.spec.ts`, `src/domain/grid.test.ts` |
| AC-save-09 | Un id de estante de otra área o inexistente → `INVALID_INPUT`; un estante sin `id` → `INVALID_INPUT` (Fase 3)                                                                                                                                                    | `tests/int/layout-save.int.spec.ts`                            |
| AC-save-10 | A-11: items de obras que no son del estante se descartan; escala y offset se guardan; se guarda el orden de la entrada y las obras de la serie que faltan se agregan al final en el orden de la serie (D-14, AC-dom-13)                                          | `tests/int/layout-save.int.spec.ts`                            |
| AC-save-11 | `shelfType` que no existe o no es de categoría `shelf` → `INVALID_INPUT`; `maxVisible` en un estante de obra → `INVALID_INPUT`                                                                                                                                   | `tests/int/layout-save.int.spec.ts`                            |
| AC-save-12 | Concurrencia: dos guardados en paralelo con la misma `expectedVersion` y cambios distintos → uno `ok`, el otro `CONFLICT`; la versión sube 1                                                                                                                     | `tests/int/layout-save.int.spec.ts`                            |
| AC-save-13 | Idempotencia: reenviar la misma entrada después de un éxito → `ok` con `alreadySaved: true`, sin escribir ni subir la versión                                                                                                                                    | `tests/int/layout-save.int.spec.ts`                            |
| AC-save-14 | Sin cambios (diff vacío con la versión correcta) → `ok` con `alreadySaved: true`, la versión no sube                                                                                                                                                             | `tests/int/layout-save.int.spec.ts`                            |
| AC-save-15 | Crear, borrar o mover un estante desde el admin sube `layoutVersion` de su área (y de la anterior si cambió); cambiar el título de una obra (solo `label`) no; las escrituras de `saveAreaLayout` no la suben dos veces                                          | `tests/int/shelves.int.spec.ts`                                |
| AC-save-16 | Caché: con éxito, `updateTag('area:{id}')` se llama una vez y después del commit; con error, conflicto o `alreadySaved`, no se llama; los hooks no envían etiquetas (`disableRevalidate`)                                                                        | `src/server/actions/layout.test.ts`                            |
| AC-save-17 | El CAS corre en la conexión de la transacción; sin sesión de base para el `transactionID` → `INTERNAL` (no usa el pool general)                                                                                                                                  | `src/server/layout/save-area-layout.test.ts`                   |
| AC-save-18 | Los logs siguen el formato `[saveAreaLayout] key=value` de esta spec; un `INTERNAL` no manda al cliente el mensaje interno                                                                                                                                       | `src/server/actions/layout.test.ts`                            |
| AC-save-19 | `getLimits`: sin `site.limits` usa `DEFAULT_LIMITS`; un valor fuera de `LIMIT_BOUNDS` se recorta; cambiar `maxShelvesPerArea` en el global cambia lo que acepta el guardado sin tocar código                                                                     | `src/lib/limits.test.ts`, `tests/int/layout-save.int.spec.ts`  |

## Fuera de alcance

- Crear estantes (`diff.create`): Fase 4, con los flujos de creación (A-13). El contrato ya lo admite con `id` opcional; hoy se rechaza.
- Cambiar el contenido de un estante (`kind`, obra, serie, sala) o el texto de la cartela: admin (o Fase 4).
- `Hall.layoutVersion` y guardar la sala principal: Fase 5 (mismo patrón).
- Un registro de operaciones o un historial guardado en el servidor: el deshacer vive en el cliente.
- Subir `serverActions.bodySizeLimit`: no hace falta con los rangos de arriba.

## Decisiones tomadas (2026-12-08)

1. **Límites del pedido:** configurables, en el global `site` (grupo `limits`), con valores por defecto 300 estantes por sala y 500 items por estante, y rangos fijos en `src/lib/limits.ts` (sección "Límites").
2. **Escrituras del admin:** toda escritura de layout fuera de la acción sube `layoutVersion`, incluida la reconciliación de `items` al cambiar una serie. Nunca se pisa nada sin aviso.
3. **Orden de `items`:** el del estante; las obras nuevas de la serie, al final (D-14, AC-dom-13/16/18).
