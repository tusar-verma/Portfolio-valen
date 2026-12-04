# TODO: features futuras

Ideas aprobadas para hacer **después de v1** o cuando haya tiempo. No están en `docs/plan.md` todavía.

**Cómo se usa:**

- **Al pasar algo al plan:** se crea la tarea en la fase que corresponda (con su ADR si cambia una decisión) y acá se marca como movida.
- **Ideas de producto más amplias:** van en la §11 "Futuro" de `docs/design.md`.

Formato de cada entrada: **qué**, **por qué**, **notas técnicas** (lo ya averiguado), **estado**.

---

## Autenticación

### Login con Google (OAuth)

- **Qué:** botón "Entrar con Google" en `/admin` (y para el modo edición). Solo se aceptan los emails de una lista permitida: el artista y el desarrollador.
- **Por qué:** no manejar contraseñas propias. La seguridad y la recuperación de la cuenta pasan a Google (verificación en dos pasos incluida).
- **Notas técnicas:**
  - Payload 3 no trae proveedor de Google. Se integra con una **estrategia de autenticación propia** (`auth.strategies` en la colección `users`) más una librería OAuth (Better Auth, Auth.js) o un plugin de la comunidad. Evaluar cuál está mantenido para Payload 3.94.
  - Hace falta un proyecto en Google Cloud Console: pantalla de consentimiento y client ID/secret, con las URLs de callback de producción, preview y local.
  - Decidir si convive con email y contraseña (recomendado al principio, como respaldo) o lo reemplaza (`disableLocalStrategy: true`).
  - No debe romper A-51: siempre tiene que quedar una vía de recuperación.
- **Estado:** pendiente, sin fase asignada. Requiere su ADR.
