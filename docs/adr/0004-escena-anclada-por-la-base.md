# ADR-0004: Los objetos de escena se anclan por su base

- Fecha: 2026-12-05 · Estado: aceptada (ajuste aprobado por el dueño)
- Afecta: A-30, D-01 (docs/design.md §13, **sin editar**: el diseño sigue siendo la fuente; este ADR precisa la semántica de `y`); `docs/specs/page-entrance.md`, `page-hall.md`, `content-model.md`

## Contexto

En las escenas (entrada, sala principal) cada objeto y cada puerta se ubicaba por su **esquina de arriba a la izquierda**: `left: x%`, `top: y%`. Para poner una puerta "de pie en el piso" había que conocer su alto y restarlo a mano, y cambiar el ancho de una puerta (su alto cambia con la proporción de la imagen) la dejaba flotando o hundida. Las puertas automáticas (`placeDoors`) tampoco compartían línea de piso: el alto no entraba en su posición.

## Decisión

- `y` es la posición de la **base** del objeto (sus pies). `x` sigue siendo el borde izquierdo.
- Render: `top: y%` + `transform: translateY(-100%)` en el wrapper `.object` de `SceneStage` (único elemento sin otro transform: el parallax va en la capa y el hover dentro del objeto). Sirve igual para los objetos de la escena y para las puertas de la sala (`SceneExtra`).
- `placeDoors`: la franja libre pasa a ser una **línea de base** compartida, `HALL_STRIP_Y = 90` (el piso del fondo provisorio empieza en ~83 % del alto; 90 % deja las puertas paradas sobre el piso). Las filas de arriba (si la franja se llena) suben un alto nominal de puerta.
- Admin: los campos `y` pasan a llamarse "Y de la base (%)" con una descripción. Solo etiquetas: **sin migración** (`migrate:create` → "No schema changes detected"). Los `defaultValue` no se tocan.
- Seed de provisorios: coordenadas nuevas (fachada `y = 100`, puerta del museo `y = 90`, puertas de la sala `y = 90` y ancho 12) y reparación conservadora de lo que escribió la versión anterior (solo valores idénticos a los viejos; ver `docs/implementation/scripts.md`).

## Alternativas consideradas

- Mantener la esquina de arriba y calcular la base en el editor (Fase 3/5): obliga a cada editor a conocer el alto renderizado y no arregla `placeDoors`.
- Anclar con `bottom: (100 - y)%`: equivalente, pero con `bottom` un padre sin alto fijo cambia la referencia; `top` + `translateY` mantiene el sistema de coordenadas de la escena (0 arriba, 100 abajo).

## Consecuencias

- **Datos existentes cambian de lugar al verse**: un objeto con `y = 38` ahora apoya su base en el 38 % (sube por su alto). El seed repara los valores provisorios exactos; los de la artista hay que revisarlos a mano (una vez).
- Una fachada a todo el ancho (misma proporción que la escena) con `y = 100` se ve igual que antes con `y = 0`.
- Un objeto con `y` bajo (p. ej. 0, el valor por defecto) queda **fuera de la escena por arriba**: el valor por defecto del admin sigue en 0 para no cambiar el esquema; conviene revisarlo cuando se haga el editor de escenas (Fase 5).
- La Fase 3/5 (editor de escena) debe arrastrar por la base.
