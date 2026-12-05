# ADR-0005: Las escenas son fijas (sin parallax) y las puertas crecen al hover

- Fecha: 2026-12-05 · Estado: aceptada (decisión del dueño, 2026-12-05)
- Afecta: D-01 (docs/design.md §13, **sin editar**: el diseño sigue siendo la fuente de la intención original; este ADR la reemplaza en lo que dice del parallax), V-06; `docs/specs/page-entrance.md`, `page-hall.md`, `public-shared.md`, `theme.md`, `docs/implementation/components.md`

## Contexto

D-01 definía la entrada y la sala principal como escenas con capas en parallax con el puntero. El dueño las vio andando: el museo "rota al pasar el mouse por encima, queda raro". Además la pista de hover por código de los objetos (V-06) los balanceaba (`rotate(var(--sway-deg))`) y las puertas redondeadas no le gustaban. Las salas de estantes ya tenían luz y volumen; las dos escenas casi no.

## Decisión

- **Las escenas quedan fijas en escritorio.** `Scene` ya no escribe `--mx`/`--my`/`--sx` ni mueve las capas con el puntero; tampoco hay desplazamiento al paneo en celular. Se quitaron `useSpring`/`useScroll`/`useReducedMotion` de la isla, `--parallax-px`, `--sway-deg` y `--hover-scale`.
- **Qué se queda:** las capas y su `depth` siguen existiendo, pero solo **ordenan el apilado** (cada capa aísla sus `z`; mayor `depth` = más arriba). El paneo horizontal nativo en celular (D-02') y la pista "deslizá →" siguen igual. La capa `mascot` (Fase 5) no cambia. `--scroll-gain` (parallax de scroll de los fondos `layers` de las salas, V-08) no se toca.
- **Sin balanceo.** La pista de hover por código de `AnimatedObject` queda solo en el brillo del `--color-spot`.
- **Las puertas y los objetos con link crecen** a `var(--door-hover-scale)` (1,2) en `:hover` y `:focus-visible`, desde la base (`transform-origin: 50% 100%`: están paradas en el piso, ADR 0004), con la transición `--dur-base`. Con movimiento reducido el token vale 1 (no crece); el cambio de dibujo `idle`/`hover` y el anillo de foco quedan.
- **Puertas de esquinas rectas.** El dibujo provisorio pasa de cápsula a puerta con dintel y tableros (`door-rect-idle/hover.webp`) y la puerta genérica por código pierde el `border-radius`.
- **Luz y volumen en las escenas** (mismos tokens que las salas, `theme.md`): foco cálido en la pared sobre cada puerta, sombra de contacto elíptica en el piso (corrida abajo a la derecha como toda sombra) y `--filter-cast` en el dibujo. Las cartelas ya llevaban `--shadow-plaque`. La luz y las sombras quedan con movimiento reducido.

## Alternativas consideradas

- Dejar el parallax pero más suave: el dueño pidió fijo; el efecto de "rotar" venía de mover las capas en X e Y a la vez.
- Escalar toda la puerta con su cartela: la cartela se saldría del piso; se escala solo el dibujo.

## Consecuencias

- D-01 queda parcialmente reemplazada: "con capas en parallax" ya no vale. `docs/design.md` no se edita (§13 manda y la decisión vive acá).
- Las capas siguen siendo útiles para que el artista ordene fondo / plano medio / primer plano; si un día se quiere volver al parallax, el punto de entrada es `Scene.module.css` (`.layer`).
- **Datos:** el dibujo de puerta de las bases existentes se actualiza con `pnpm seed:placeholders` (repara solo lo que sigue apuntando al provisorio viejo; ver `docs/implementation/scripts.md`). Una puerta que el dueño dibujó o cambió no se toca.
