# Entornos y variables de entorno

> **Fuente de verdad de los nombres:** `.env.example` (cada variable con su comentario) y la validación en `src/lib/env.ts`.
> Este documento explica **qué valor va en cada entorno y de dónde se saca**. Los valores reales **nunca** se commitean: viven en `.env` (local, gitignored) y en el panel de Vercel.

## 1. Mapa de entornos

| Entorno        | Dónde corre                           | Base de datos                             | Medios (R2)                                                 | Variables en                                  |
| -------------- | ------------------------------------- | ----------------------------------------- | ----------------------------------------------------------- | --------------------------------------------- |
| **Local**      | `pnpm dev` en tu máquina              | Docker `pg-dev` (:5434)                   | `museo-media-dev`, o disco local si las `S3_*` están vacías | `.env`                                        |
| **Tests**      | `pnpm test:int` / CI                  | Docker `pg-test` (:5433) o servicio de CI | disco local                                                 | `test.env` (commiteado, sin secretos reales)  |
| **Preview**    | Vercel, cada push a una rama ≠ `main` | Neon rama `preview`                       | `museo-media-dev`                                           | Vercel → Environment Variables → _Preview_    |
| **Production** | Vercel, push a `main`                 | Neon rama `main`                          | `museo-media`                                               | Vercel → Environment Variables → _Production_ |

El entorno _Development_ de Vercel **no se usa** (solo sirve para `vercel dev`; acá se desarrolla con `pnpm dev` + Docker).

## 2. Variables

| Variable                                    | Local (`.env`)                                      | Preview                         | Production                                         | De dónde sale                                                                                                                                                                                                                                                |
| ------------------------------------------- | --------------------------------------------------- | ------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                              | `postgres://postgres:postgres@127.0.0.1:5434/museo` | Neon `preview`, **con pooling** | Neon `main`, **con pooling**                       | Neon → Connect → elegir rama → _Connection pooling_ ON (el host contiene `-pooler`)                                                                                                                                                                          |
| `DATABASE_URL_UNPOOLED`                     | igual que `DATABASE_URL`                            | Neon `preview`, **directa**     | Neon `main`, **directa**                           | Neon → Connect → _Connection pooling_ OFF. La usan las migraciones (`migrate:prod`)                                                                                                                                                                          |
| `PAYLOAD_SECRET`                            | secreto propio                                      | secreto B                       | secreto A                                          | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` — **uno distinto por entorno**                                                                                                                                                    |
| `NEXT_PUBLIC_SERVER_URL`                    | `http://localhost:3000`                             | URL de producción               | `https://<proyecto>.vercel.app` (o dominio propio) | Vercel → Domains                                                                                                                                                                                                                                             |
| `S3_BUCKET`                                 | `museo-media-dev` (o vacío)                         | `museo-media-dev`               | `museo-media`                                      | nombre del bucket                                                                                                                                                                                                                                            |
| `S3_ENDPOINT`                               | `https://<account_id>.r2.cloudflarestorage.com`     | igual                           | igual                                              | R2 → bucket → Settings → _S3 API_                                                                                                                                                                                                                            |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | token R2                                            | igual                           | igual                                              | R2 → _Manage API tokens_ → token **Object Read & Write** con acceso a ambos buckets                                                                                                                                                                          |
| `S3_REGION`                                 | `auto`                                              | `auto`                          | `auto`                                             | fijo para R2                                                                                                                                                                                                                                                 |
| `NEXT_PUBLIC_MEDIA_URL`                     | URL pública de `museo-media-dev`                    | ídem                            | URL pública de `museo-media`                       | R2 → bucket → Settings → _Public Development URL_ (`https://pub-<hash>.r2.dev`, sin barra final). En el lanzamiento se reemplaza por un dominio propio (P7.T4)                                                                                               |
| `SMTP_HOST`                                 | vacío (mails a la consola)                          | `smtp.gmail.com`                | `smtp.gmail.com`                                   | fijo para Gmail                                                                                                                                                                                                                                              |
| `SMTP_PORT`                                 | vacío (usa 465)                                     | `465`                           | `465`                                              | 465 = SSL                                                                                                                                                                                                                                                    |
| `SMTP_USER`                                 | vacío                                               | cuenta de Gmail                 | cuenta de Gmail                                    | La casilla que envía los mails                                                                                                                                                                                                                               |
| `SMTP_PASS`                                 | vacío                                               | contraseña de aplicación        | contraseña de aplicación                           | Cuenta de Google → Seguridad → Verificación en 2 pasos (activarla) → Contraseñas de aplicaciones → crear una ("Museo"). Son 16 letras; **no** es la contraseña de la cuenta. Se puede usar la misma en Preview y Production                                  |
| `EMAIL_FROM`                                | vacío                                               | `Museo <casilla@gmail.com>`     | `Museo <casilla@gmail.com>`                        | Remitente; Gmail lo reescribe a `SMTP_USER` si no coincide                                                                                                                                                                                                   |
| `DEV_ALLOWED_ORIGINS`                       | vacío, o la IP de la PC (`192.168.x.y`)             | —                               | —                                                  | Solo `pnpm dev`: hosts extra (separados por comas, sin `http://` ni puerto) que pueden cargar el HMR y los recursos de desarrollo. Sin esto, al abrir la app desde el celular en la red local el admin no se hidrata (`next.config.ts`, `allowedDevOrigins`) |

Reglas que valida `src/lib/env.ts` al arrancar (si fallan, la app no levanta y lista qué falta):

- `DATABASE_URL` y `PAYLOAD_SECRET` (≥ 16 caracteres) son obligatorias.
- Las cuatro `S3_BUCKET`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` van **todas o ninguna**. Ninguna = imágenes en disco local (`./media`), solo útil en local.
- Si hay `S3_BUCKET`, `NEXT_PUBLIC_MEDIA_URL` es obligatoria.
- **En Vercel** (la plataforma define `VERCEL=1`) las `S3_*` son obligatorias: sin R2 los medios irían al disco efímero de la función y se perderían. `env.ts` corta el arranque (y el build) con `S3_BUCKET: S3_* are required on Vercel…`. Si un `.env*.local` bajado con `vercel env pull` trae `VERCEL`, también tiene que traer las `S3_*`.
- `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` y `EMAIL_FROM` van **todas o ninguna**. Ninguna = Payload no envía mails y solo escribe una línea en la consola (útil en local; en producción el "olvidé mi contraseña" no funcionaría). Más sobre cuentas: [`admin-accounts.md`](admin-accounts.md).
- Las variables `NEXT_PUBLIC_*` se incrustan en el build: **cambiarlas en Vercel requiere redeploy**.

## 3. Configuración por servicio

### Neon (Postgres)

1. Proyecto con rama `main` (default) y rama `preview` creada desde `main` (Branches → New branch).
2. Por cada rama: dos URLs (con y sin pooling) → 4 en total, solo en Vercel.
3. El esquema se crea **solo con migraciones** (`vercel-build` → `migrate:prod`). Nunca apuntar `pnpm dev` a Neon: en dev Payload hace _schema push_ y rompería el historial de migraciones.

### Cloudflare R2

1. Buckets `museo-media` (producción) y `museo-media-dev` (local + preview), ambos con _Public Development URL_ habilitada.
2. CORS (bucket → Settings → CORS Policy). El navegador sube directo a R2 (`clientUploads`), por eso hace falta:
   - `museo-media`:
     ```json
     [
       {
         "AllowedOrigins": ["https://<proyecto>.vercel.app"],
         "AllowedMethods": ["GET", "PUT", "HEAD"],
         "AllowedHeaders": ["content-type", "if-none-match"],
         "MaxAgeSeconds": 3600
       }
     ]
     ```
   - `museo-media-dev`: igual pero `"AllowedOrigins":["*"]` (las URLs de preview cambian en cada deploy; subir sigue requiriendo una URL firmada por el servidor).
   - Los orígenes van **sin barra final** (`https://x.vercel.app`, no `https://x.vercel.app/`): si no, el navegador recibe 403.
   - `if-none-match` es obligatorio: Payload lo manda en el `PUT` para no pisar archivos existentes.
   - Al agregar un dominio propio, sumarlo a `AllowedOrigins` de `museo-media`.
3. Un token de API _Object Read & Write_ limitado a esos dos buckets.

### Vercel

1. Settings → General → **Node.js Version 26.x** (coincide con `.nvmrc` y `engines`).
2. Settings → Functions → **Function Region: São Paulo (Brasil)**, la misma región que el proyecto de Neon (A-05'). Si no coinciden, cada consulta a la base cruza el continente y el admin se vuelve lento.
3. Build Command: **por defecto** (Vercel ejecuta el script `vercel-build` = `migrate:prod` + `build`).
4. Settings → Environment Variables: cargar la tabla de la §2. Las variables iguales en ambos entornos se cargan una vez con _Production_ y _Preview_ tildados; las que difieren, una vez por entorno.

## 4. Local: primera vez

```bash
fnm use                 # Node 26
pnpm install
cp .env.example .env    # completar según §2 (o dejar S3_* vacías para usar disco)
pnpm db:up              # Postgres en Docker
pnpm dev                # la primera vez crea el esquema (schema push)
pnpm seed               # en otra terminal: provisorios + sala "Pruebas"
```

## 5. Cargar datos de ejemplo en preview

La base `preview` de Neon arranca vacía. Para cargarle los provisorios y la sala "Pruebas" desde tu PC:

1. **Migrar primero.** El esquema de Neon se crea solo con migraciones, y las corre Vercel en cada deploy: hacé push de la rama y esperá a que el deploy de preview termine bien (Vercel → Deployments). El seed **no** crea tablas.
2. **Armar `.env.preview.local`** en la raíz (el nombre importa: `.env*.local` está en `.gitignore`, así nunca se commitea). Copiá los valores de Vercel → Settings → Environment Variables → _Preview_ (o `vercel env pull .env.preview.local --environment=preview` si tenés el CLI de Vercel):
   ```bash
   DATABASE_URL=...         # la de Neon preview; conviene la directa (DATABASE_URL_UNPOOLED)
   PAYLOAD_SECRET=...       # cualquier texto de 16+ caracteres: solo firma sesiones y el seed no inicia sesión (el de Vercel es secreto y no hace falta)
   S3_BUCKET=museo-media-dev
   S3_ENDPOINT=...
   S3_ACCESS_KEY_ID=...
   S3_SECRET_ACCESS_KEY=...
   S3_REGION=auto
   NEXT_PUBLIC_MEDIA_URL=... # URL pública de museo-media-dev
   ```
   Las `S3_*` son obligatorias acá: sin ellas las imágenes irían a tu disco y la preview no las vería.
3. **Correr el seed** apuntando a ese archivo:
   ```bash
   pnpm seed --env .env.preview.local --remoto
   ```
   Imprime `[seed] base: <host>/<base> (remota)`: confirmá que es la de preview. Sin `--remoto` se niega a tocar una base que no es local. Con una base remota corre en modo producción, así Payload no hace _schema push_ sobre Neon.
4. **Ver los cambios.** Los scripts no revalidan la caché de Next: si la preview ya estaba abierta, hacé un redeploy (o esperá la revalidación) para ver las salas nuevas.

Para producción: lo mismo con las variables de _Production_ y `--sin-demo` (sin la sala "Pruebas"). Es idempotente: correrlo de nuevo no duplica nada.

## 6. Verificación y problemas comunes

| Síntoma                                                  | Causa probable                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[env] invalid environment variables: …`                 | Falta o sobra algo de la §2; el mensaje dice qué                                                                                                                                                                                                                                                                      |
| Build de Vercel falla en `migrate:prod`                  | `DATABASE_URL_UNPOOLED` vacía o con la URL _pooled_                                                                                                                                                                                                                                                                   |
| Subida desde el admin falla con error CORS               | El origen (URL del sitio) no está en `AllowedOrigins` del bucket correspondiente                                                                                                                                                                                                                                      |
| Imágenes rotas tras subir                                | `NEXT_PUBLIC_MEDIA_URL` apunta al bucket equivocado o la URL pública no está habilitada                                                                                                                                                                                                                               |
| No llega el mail de recuperación de contraseña           | Revisar spam; en Vercel faltan las cuatro `SMTP_*`/`EMAIL_FROM` (los mails solo se loguean); `SMTP_PASS` es la contraseña de la cuenta en vez de la de aplicación (o la verificación en 2 pasos no está activa); `SMTP_USER` no coincide con la cuenta que generó la contraseña. Ver los logs de la función en Vercel |
| Login de producción "se cae" tras rotar `PAYLOAD_SECRET` | Esperado: rotar el secreto invalida las sesiones                                                                                                                                                                                                                                                                      |

## 7. Rotar un secreto

1. Generar el nuevo valor (token R2 o `PAYLOAD_SECRET`).
2. Actualizarlo en Vercel (entorno correspondiente) y en tu `.env` si aplica.
3. Redeploy (Deployments → ⋯ → Redeploy).
4. Revocar el valor viejo (en R2, borrar el token anterior).
