# ADR-0001: Versiones fijadas del stack

- Fecha: 2026-12-03 · Estado: aceptada
- Afecta: A-01', A-02' (docs/design.md §13)

## Contexto

Payload v4 está en beta (4.0.0-beta.x) y la documentación de su rama principal ya describe v4, con APIs de subida distintas. Payload 3.94.2 exige Node `^22.23.5 || ^24.22.3 || >=26.13.1`; la máquina de desarrollo tenía Node 22.21.

## Decisión

- **Payload 3.94.2**: `payload` y todas las `@payloadcms/*` con versión **exacta** e idéntica.
- **Next 16.4.x**, React 19.2, **Node 26 LTS** (`.nvmrc`, `engines: ^26.13.1`; ver nota 2026-12-03), pnpm 10 (`packageManager`).
- ESLint con la flat config nativa de `eslint-config-next` 16 (la plantilla traía `FlatCompat`, incompatible).

## Alternativas consideradas

- Payload v4 beta: descartado para v1 por inestabilidad y documentación en movimiento.

## Consecuencias

- Al consultar docs (Context7 u otras), pedir la versión 3.x (regla en CLAUDE.md).
- Actualizar Payload siempre en bloque (`pnpm up payload @payloadcms/* --latest` revisando changelog) y en un PR propio.
- La migración a v4 se evaluará con un ADR nuevo después de v1.

## Nota 2026-12-03: Node 24 → 26

El dueño eligió Node 26 (LTS desde oct-2026; Vercel lo ofrece por defecto) al inicio del proyecto. Payload 3.94.2 y storage-s3 aceptan `>=26.13.1`. Local (fnm), CI (`.nvmrc`) y Vercel (Node.js Version 26.x) quedan alineados; `engines` usa `^26.13.1` para que no se cuele otra versión mayor.
