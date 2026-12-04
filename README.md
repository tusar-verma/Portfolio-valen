# Portfolio-museo

Portfolio artístico con forma de museo interactivo: entrada → sala principal con puertas → salas con estantes → obras y series. Todo lo visual lo dibuja el artista y se edita sin código.

**Stack:** Next.js 16 · Payload CMS 3 · PostgreSQL (Neon) · Cloudflare R2 · Vercel · Motion.

## Empezar

```bash
fnm use            # Node 26 (ver .nvmrc)
pnpm install
cp .env.example .env   # completar: ver docs/setup/environment.md
pnpm db:up         # Postgres local en Docker
pnpm dev           # http://localhost:3000  ·  admin: /admin
```

## Documentación

- [Entornos y variables de entorno](docs/setup/environment.md)
- [Diseño (qué y por qué)](docs/design.md)
- [Plan de implementación](docs/plan.md)
- [TODO: features futuras](docs/todo.md)
- [Specs](docs/specs/) · [Implementación](docs/implementation/) · [Decisiones (ADR)](docs/adr/)
- [Guía para agentes y comandos](CLAUDE.md)
