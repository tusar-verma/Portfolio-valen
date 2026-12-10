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

## Subidas

### Subida más rápida (preprocesado de tamaños)

- **Qué:** reducir los segundos que tarda en guardarse una imagen grande.
- **Por qué:** hoy el servidor (función de Vercel) descarga el original desde R2, genera 3 tamaños con sharp y los vuelve a subir. Con fotos grandes tarda varios segundos.
- **Notas técnicas:** alternativas a evaluar:
  - (a) generar los tamaños en el navegador antes de subir (A-22 opción a);
  - (b) procesarlos en segundo plano (jobs de Payload) y mostrar el original mientras tanto;
  - (c) Cloudflare Image Transformations (revisar el plan gratis);
  - (d) achicar el original en el navegador si supera, por ejemplo, 4000 px.
- **Estado:** pendiente; medir primero con fotos reales del artista.

### Indicador de carga en el admin de Payload

- **Qué:** progreso visible (barra o porcentaje) al subir en `/admin`.
- **Por qué:** hoy el admin casi no muestra que está subiendo. Los formularios propios del modo edición ya traen progreso (P4.T2).
- **Notas técnicas:** componente propio del admin (`admin.components`) + `pnpm generate:importmap`.
- **Estado:** pendiente; candidato a la Fase 6.

## Edición

### Restaurar una obra "al mismo lugar" de antes

- **Qué:** al restaurar una obra archivada, ofrecer el lugar donde estaba su estante antes de archivarla (y si está ocupado, el primer lugar libre).
- **Por qué:** hoy (decisión 11 de `docs/specs/content-flows.md`) la artista elige el lugar al restaurar; solo "Deshacer archivado", justo después de archivar, vuelve al mismo lugar.
- **Notas técnicas:** campo nuevo `Work.lastShelf` (grupo con `area` + `grid`) que escribe `archiveWork` + migración aditiva; `restoreWork` lo propone en el modo ubicar.
- **Estado:** pendiente, sin fase asignada.
