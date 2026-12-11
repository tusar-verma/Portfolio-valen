# ADR-0006: La sala principal pasa a ser un museo recorrible en 3D (WebGL), armado por la artista con un editor de plano

- Fecha: 2026-12-11 · Estado: aceptada (decisiones del dueño, 2026-12-11)
- Afecta: D-01, D-02, D-04, D-05, D-08, F-10, F-13, F-14 (docs/design.md §13, **sin editar**: este ADR reemplaza lo que dicen de la sala principal); Fase 5 de `docs/plan.md`; ADR-0005 (escenas fijas: sigue valiendo para la entrada)

## Contexto

La Fase 5 preveía un editor de la sala principal como escena 2D: arrastrar puertas en %, con capas. En la exploración (demos A–F, fuera del repo) el dueño eligió otro rumbo:

- **Recorrido:** prefiere un museo que se recorre, con pasillos, curvas, cruces y escaleras a otros pisos. El visitante elige el camino, con guía para no perderse: carteles en los cruces, plano con "estás acá" y "Llevame a…".
- **Forma:** la arma la artista sin tocar código.

Primero se probó con 3D de CSS (`preserve-3d`):

- En un Samsung S25 se rompía: huecos negros, láminas que se perdían y geometría "explotada" cerca de la cámara.
- Ni el descarte de piezas ni el recorte propio contra el plano del ojo lo arreglaron.
- El orden de dibujo y el recorte dependen de cada navegador, así que no hay garantía.

La misma demo con WebGL (three.js), probada por el dueño en ese teléfono, anduvo "mucho más fluido y mejor":

- en computadora, 120 fps;
- entre 10 y 46 llamadas de dibujo por cuadro.

## Decisión

1. **Alcance.** Solo la **sala principal** (`/museo`) pasa a ser el museo 3D.
   - La entrada sigue siendo escena 2D (ADR-0005).
   - Las salas de áreas siguen con sus estantes 2D (fases 3 y 4).
   - Cada puerta del museo 3D lleva a la sala de su área; el depósito también es una puerta.
2. **Dibujo con WebGL**, con **three.js directo**. Al principio se pensó en `@react-three/fiber` 9; se descartó el mismo día (ver Alternativas) porque el dueño pidió que ande en la mayor cantidad de celulares posible. Lo que entra al proyecto:
   - Componente solo de cliente, cargado de forma diferida y solo en `/museo`.
   - Versiones fijas exactas (convención de ADR-0001). Antes de instalar, consultar la documentación actual de cada librería.
3. **El museo es un grafo de piezas**:
   - **Nodos:** cruces, esquinas y finales.
   - **Tramos:** recto, curva o escalera entre pisos.
   - Paredes, pisos, techos y escalones se generan a partir del grafo.
   - Sobre las paredes van puertas (una por área), cuadros, plantas y otros objetos.
   - El visitante se mueve **sobre rieles** siguiendo el grafo: avanzar, darse vuelta, elegir en los cruces, o arrastrar. No hay paseo libre ni choques con paredes.
4. **Guía obligatoria (buen UX):**
   - Carteles automáticos en cada cruce, calculados con lo que se alcanza por cada salida.
   - Plano por piso con "estás acá".
   - "Llevame a…" con la ruta más corta entre pisos.
   - Indicador de piso y lugar siempre visible.
5. **Editor visual de plano, ya en esta fase.** En modo edición (≥1024 px, D-15) la artista ve el plano desde arriba, piso por piso. Ahí:
   - arrastra nodos;
   - une nodos con tramos rectos o curvos y ajusta las curvas con manijas;
   - agrega escaleras entre pisos;
   - ubica puertas y objetos sobre las paredes;
   - ve el resultado en 3D al lado.
   - El editor valida que no haya pasillos superpuestos en un mismo piso, curvas más cerradas que el ancho del pasillo ni puertas sin lugar.
   - Se guarda con compare-and-swap de versión, como `Hall.layoutVersion`.
6. **Estilo: dibujos planos pegados.** Paredes, pisos, puertas y objetos son dibujos 2D de la artista (objetos visuales de siempre, con sus estados `idle`/`hover`) aplicados como texturas sobre planos. No hay modelos 3D.
7. **Alternativa sin 3D: plano 2D con las puertas.** Es el mismo plano del panel, grande, con cada puerta como link común a su sala. Se muestra:
   - cuando no hay WebGL;
   - con `prefers-reduced-motion`;
   - mientras carga el 3D;
   - para lectores de pantalla y buscadores (se renderiza en el servidor y funciona sin JavaScript).

## Alternativas consideradas

- **Seguir con 3D de CSS:** descartado por fallas en celulares (ver Contexto); cada arreglo cubría un caso puntual.
- **Achicar a una escena 2D con capas** (el plan original y las demos A/B): era lo más seguro, pero se perdían los pasillos, los pisos y los caminos que el dueño quiere.
- **Forma del museo fija en código, o en una lista de piezas en el admin, con el editor visual después:** el dueño quiere el editor visual desde el principio.
- **`@react-three/fiber`:** declara la escena como componentes de React. Aquí la escena sale entera de datos del dominio, así que no aporta. A cambio suma JS y trabajo por cuadro, y lo más importante en celulares de gama baja es el peso y la eficiencia (`museum-view.md`, "Rendimiento").
- **Modelos 3D (por ejemplo de Blender):** exige que la artista modele; los dibujos planos mantienen su estilo.
- **Mantener la sala 2D actual como alternativa:** obliga a sostener dos editores de la misma sala; el plano 2D sale gratis del grafo.

## Consecuencias

- **Diseño:**
  - D-01 y D-02 dejan de aplicarse a la sala principal (siguen para la entrada).
  - F-13 pasa a ser "armar el museo en el editor de plano".
  - F-10: un área nueva nace con su puerta sin ubicar, y el editor la ofrece para colgarla en una pared libre.
  - D-04 (pista de clickeable) y D-05 (movimiento reducido) se cumplen en 3D (resaltado al apuntar una puerta) y en la alternativa 2D.
- **Bichito (D-07..D-11, F-14):** los escondites de la sala principal pasan a ser puntos del grafo. El planificador de `src/domain/mascot.ts` no depende del dibujo; dónde y cómo se asoma en 3D lo define la spec.
- **Datos:**
  - El layout de `Hall` deja de ser posiciones en % y pasa a ser el grafo: nodos, tramos, pisos, objetos en paredes. Hace falta una migración nueva.
  - Las posiciones actuales de las puertas no se convierten: el seed arma un museo provisorio con todas las áreas.
- **Peso:** three.js suma peso (estimado del orden de 150 KB comprimidos; se mide en P5.T4), pero solo en `/museo` (meta: ≤ 200 KB con el visor, `museum-view.md`). El presupuesto de peso de la sala (P2.T6, menos de 1,5 MB) se revisa en la spec con la alternativa 2D como primera pintura.
- **Lógica pura y TDD en `src/domain/`:** van ahí el grafo, la validación, los carteles, las rutas y la generación de geometría. three.js solo dibuja lo que esa lógica calcula. Los E2E del 3D usan la alternativa 2D y un modo de prueba con capturas.
- **Plan:** la Fase 5 se rearma en `docs/plan.md` (spec, dominio del grafo, visor 3D, alternativa 2D, editor de plano, bichito). Es más grande que la original; el bichito puede quedar al final de la fase o pasar a otra.
- **Demos de referencia:** las demos de la exploración (C–F y la prueba WebGL) son material de diseño; ninguna se copia tal cual al repo.
