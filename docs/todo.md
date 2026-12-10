# TODO: features futuras

Ideas aprobadas para hacer **después de v1** o cuando haya tiempo. No están en `docs/plan.md` todavía.

**Cómo se usa:**

- **Al pasar algo al plan:** se crea la tarea en la fase que corresponda (con su ADR si cambia una decisión) y acá se marca como movida.
- **Ideas de producto más amplias:** van en la §11 "Futuro" de `docs/design.md`.

Formato de cada entrada: **qué**, **por qué**, **notas técnicas** (lo ya averiguado), **estado**.

**Deuda técnica con fase asignada** (sección "Deuda técnica de las subidas"): además llevan **ID**, **dónde** y **fase**, y `docs/plan.md` las nombra en la tarea de esa fase para que aparezcan al empezarla. Al hacerla: tachar acá (o borrar) y anotar el commit.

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

## Deuda técnica de las subidas (revisión del 2026-12-10)

Salió de la revisión del flujo de subidas de P4.T2 (contra el código de Payload 3.94.2 / storage-s3 / plugin-cloud-storage en `node_modules`). Lo urgente ya se arregló (I1–I4, M4 y la parte de servidor de M3: ver [`docs/implementation/content-flows.md`](implementation/content-flows.md), "Revisión de subidas"). Queda esto:

### UP-I5 Prueba de carga en preview y tope para animaciones

- **Qué:** en el preview de Vercel (Hobby: 2 GB / 1 vCPU, 300 s), subir un JPEG y un PNG de ~60 MB y un WebP animado grande (decenas de cuadros, varios MB), **dos a la vez**. Medir tiempo y memoria de la función (Vercel → Observability). Según el resultado, decidir un **tope duro para animaciones** (p. ej. 10–15 MB) o un **tope de megapíxeles** (`sharp` `limitInputPixels`), y bajarlo al cliente (`checkFile`) y al servidor (`rejectOversizedUpload`).
- **Por qué:** el tope de 60 MB (decisión 15) no se probó: S-1 llegó a 28 MB. Con un animado, Payload decodifica todos los cuadros, re-codifica el original y lo vuelve a subir desde la función (`generateFileData.js` ~164–202 borra `clientUploadContext`), y genera 3 tamaños en paralelo; hoy solo hay un aviso a los 3 MB.
- **Dónde:** `src/lib/upload-limits.ts`, `src/lib/upload.ts:checkFile`, `src/hooks/media/assertUploadSize.ts`, `Media.upload` (`limitInputPixels` vía `constructorOptions`).
- **Notas técnicas:** de paso, `generatePoster` (`src/hooks/media/generatePoster.ts`) lee el archivo entero a memoria (`fs.readFile`) para `firstFramePoster`; pasar a `sharp(path)` y detectar APNG leyendo solo la cabecera (los chunks hasta `IDAT`), no el buffer completo.
- **Fase:** **P7.T2** (presupuesto de peso / rendimiento); antes del lanzamiento. **Estado:** pendiente.

### UP-M1 Cabeceras de seguridad del dominio de medios

- **Qué:** al pasar al dominio propio de medios, servirlo con `X-Content-Type-Options: nosniff` y `Content-Security-Policy: sandbox` (Cloudflare → Transform Rules / Response Header Modification), **o** interceptar la ruta de la URL firmada (`/api/storage-s3-generate-signed-url`, endpoint propio delante) para exigir la lista de MIME de `Media`.
- **Por qué:** el endpoint de la URL firmada de storage-s3 3.94 solo bloquea SVG/XML (`assertClientUploadAllowed`), no aplica `Media.upload.mimeTypes`, y su `access` no puede leer el cuerpo (ya consumido). Una editora con sesión podría subir un HTML al bucket público; con `nosniff` + `sandbox` no se ejecuta.
- **Dónde:** Cloudflare (dominio de medios), `docs/setup/environment.md`; si se intercepta, `src/payload.config.ts` (`endpoints`).
- **Fase:** **P7.T4** (subdominio de medios). **Estado:** pendiente.

### UP-M2 Objetos de R2 sin documento

- **Qué:** `cleanup:orphans` debe listar las claves del bucket que no tienen `media` (subidas abortadas entre el `PUT` y el `POST /api/media`, documentos borrados a mano, fallos del borrado best-effort), con un **margen mayor a 6 h** (vida del recibo firmado: un objeto más nuevo puede estar por crearse) y tratando la carpeta `_objectKey` entera (original + tamaños + `poster`).
- **Por qué:** cancelar ya borra lo creado (I1), pero un objeto subido sin documento queda en R2 para siempre y nadie lo ve (no aparece en "medios sin usar").
- **Dónde:** `scripts/` (`cleanup:orphans`), `docs/implementation/scripts.md`.
- **Fase:** **P6.T5**. **Estado:** pendiente.

### UP-M3 ¿R2 exige el `Content-Length` firmado?

- **Qué:** el dueño verifica con `curl` contra `museo-media-dev` que un `PUT` a una URL firmada con **otro** tamaño (mayor) da 403: pedir la URL firmada para 100 bytes y subir 200. Anotar el resultado en ADR-0002.
- **Por qué:** storage-s3 firma `content-length` para que el bucket aplique el tope (decisión 15), pero no está comprobado que R2 lo exija. El servidor ya rechaza > 60 MB al crear el `media` (AC-flow-45, mira también el archivo descargado), pero el objeto igual quedaría en R2 (ver UP-M2).
- **Dónde:** manual; `docs/adr/0002-subidas-r2.md`.
- **Fase:** **P7.T4** (revisión con R2 de producción). **Estado:** pendiente.

### UP-M5 Salir de la página con subidas en curso; timeouts

- **Qué:** `beforeunload` mientras un formulario rápido tiene fotos subiendo o procesándose (como el modo edición con cambios sin guardar), y timeouts en el XHR (`xhr.timeout`, p. ej. 10 min para el `PUT`) y en el `fetch` del `POST /api/media` (`AbortSignal.timeout`, > 300 s de la función), con un mensaje `NETWORK` en español.
- **Por qué:** cerrar la pestaña a mitad de una subida deja objetos o documentos huérfanos sin aviso; una conexión colgada deja la barra quieta para siempre.
- **Dónde:** `src/components/editor/QuickForms/usePhotoUploads.ts` (o `ContentFlowsProvider`), `src/lib/upload.ts` (`sendXhr`, `call`).
- **Fase:** **P7.T1** (pulido). **Estado:** pendiente.

### UP-M6 Detalles menores

- **Qué / dónde:**
  - ~~`deleteMedia` ignoraba `apiBase`~~ → hecho en la revisión (tercer parámetro `apiBase`, test en `upload.test.ts`).
  - `AreaEditorShell` usa `uploadMode = 'server'` por defecto (`src/components/editor/AreaEditorShell/AreaEditorShell.tsx`): hacerlo obligatorio (hoy solo `area/[slug]/page.tsx` lo pasa, bien) para que un uso nuevo no suba en modo `server` con R2. Requiere tocar los tests que montan el shell.
  - Errores de Payload en inglés dentro de los mensajes en español (`rejection()` en `src/lib/upload.ts` agrega `detail` tal cual: "No se pudo subir «x»: Invalid…"): mapear los conocidos o dejar solo el código.
  - `VisualObjects.audio` es una relación a `media`, que solo acepta imágenes (`src/collections/VisualObjects.ts`): campo muerto; quitarlo o crear una colección de audio cuando llegue el bichito (D-11).
  - `media` tiene `read: anyone` (`src/collections/Media.ts`): `GET /api/media` lista también las fotos de obras en borrador o archivadas. Revisar si alcanza con que las URLs no sean adivinables o si hace falta filtrar por uso.
  - ~~Nota en ADR-0002 de por qué P4.T2 reimplementa el lado cliente~~ → hecho en la revisión (ADR-0002, "Nota 2026-12-10").
- **Fase:** audio y `read` de `media` en **P5.T4** (bichito) y **P7.T4** (revisión final); el resto en **P6.T1**. **Estado:** pendiente salvo lo tachado.

### UP-M7 Contrato del protocolo de subida desde el navegador

- **Qué:** un test que ejerza el protocolo real de `clientUploads` (URL firmada → `PUT` → `POST /api/media` con el recibo) contra el handler de verdad: **MinIO** en Docker (tmpfs, como `pg-test`) en un test de integración, o un `pnpm smoke:r2` manual contra `museo-media-dev`. Y una lista de verificación para cada actualización de Payload en `docs/implementation/content-flows.md` ("Al actualizar Payload").
- **Por qué:** `createClientUploadHandler` de Payload es un provider de React solo para el admin (`useUploadHandlers`), así que `src/lib/upload.ts` reimplementa el protocolo; los tests usan dobles y nada avisa si Payload lo cambia (nombre del campo, recibo, cabeceras).
- **Dónde:** `tests/int/` (MinIO) o `scripts/` (smoke), `docker-compose.yml`. Ya hecho: el test barato de que la config con R2 registra `/storage-s3-generate-signed-url` (`tests/int/media-r2-urls.int.spec.ts`) y la lista de verificación.
- **Fase:** **P6.T5** (scripts) o antes de la próxima actualización de Payload. **Estado:** pendiente.
