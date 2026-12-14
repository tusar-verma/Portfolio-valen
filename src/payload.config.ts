/**
 * Configuración de Payload: colecciones, globals, admin en español, Postgres, email (Gmail SMTP, A-51) y R2 (A-20).
 * Valida el entorno al arrancar (`lib/env.ts`).
 */

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'
import { s3Storage } from '@payloadcms/storage-s3'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'

import { Users } from './collections/Users'
import { Media } from './collections/Media'
import { Areas } from './collections/Areas'
import { Audio } from './collections/Audio'
import { Works } from './collections/Works'
import { Series } from './collections/Series'
import { Shelves } from './collections/Shelves'
import { VisualObjects } from './collections/VisualObjects'
import { Tags } from './collections/Tags'
import { Site } from './globals/Site'
import { Entrance } from './globals/Entrance'
import { Hall } from './globals/Hall'
import { Mascot } from './globals/Mascot'
import { Storage } from './globals/Storage'
import { Theme } from './globals/Theme'
import { es } from '@payloadcms/translations/languages/es'
import { parseEmailFrom, parseEnv, usesR2, usesSmtp } from './lib/env'
import { mediaFileURL } from './lib/media-url'
import { MAX_UPLOAD_BYTES } from './lib/upload-limits'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

// Fail fast with a readable message if the environment is incomplete (Q-05).
const env = parseEnv(process.env)

// sharp keeps input files open in its cache; on Windows that locks Payload's temp files (EBUSY).
sharp.cache(false)

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
    components: {
      // A-41': link general "Editar en el museo" (entra al modo edición en la sala principal).
      afterNavLinks: ['/components/admin/EditInMuseum/EditInMuseum#EditMuseumNavLink'],
    },
  },
  collections: [Areas, Works, Series, Shelves, VisualObjects, Media, Audio, Tags, Users],
  globals: [Site, Entrance, Hall, Mascot, Storage, Theme],
  // Admin solo en español
  i18n: { supportedLanguages: { es }, fallbackLanguage: 'es' },
  editor: lexicalEditor(),
  // Decisión 15 (content-flows.md): tope por archivo. Lo exigen la URL firmada de R2 (storage-s3 lo
  // lee de acá) y el multipart (`abortOnLimit`, por defecto en 3.94). El cliente avisa antes (`lib/upload`).
  upload: { limits: { fileSize: MAX_UPLOAD_BYTES } },
  secret: env.PAYLOAD_SECRET,
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    pool: {
      connectionString: env.DATABASE_URL,
    },
    // Production never pushes the schema: only `pnpm migrate` (see CLAUDE.md).
    migrationDir: path.resolve(dirname, 'migrations'),
  }),
  // A-51: Gmail SMTP. Sin variables SMTP_*, Payload usa su adaptador de consola (los mails se loguean).
  ...(usesSmtp(env)
    ? {
        email: nodemailerAdapter({
          defaultFromAddress: parseEmailFrom(env.EMAIL_FROM!).address,
          defaultFromName: parseEmailFrom(env.EMAIL_FROM!).name,
          // Sin esto nodemailer verifica la conexión al arrancar y demora el boot.
          skipVerify: true,
          transportOptions: {
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            secure: env.SMTP_PORT === 465,
            auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
          },
        }),
      }
    : {}),
  sharp,
  plugins: [
    // A-04 / A-20: media on Cloudflare R2. Disabled (local disk) when S3_* are empty.
    s3Storage({
      enabled: usesR2(env),
      // Same schema with or without R2 (local disk, CI, Vercel): migrations must not depend on env.
      alwaysInsertFields: true,
      // A-22': browser uploads straight to R2 (Vercel caps request bodies at ~4.5 MB).
      clientUploads: true,
      collections: {
        media: {
          // Files are served from the public bucket URL, not proxied by Payload.
          disablePayloadAccessControl: true,
          // Cada segmento codificado (espacios, `#`, `%`): ver lib/media-url.ts.
          generateFileURL: ({ filename, prefix }) =>
            mediaFileURL(env.NEXT_PUBLIC_MEDIA_URL ?? '', { filename, prefix }),
        },
        // mascot.md: los sonidos del bichito, en el mismo bucket con su prefijo
        audio: {
          prefix: 'audio',
          disablePayloadAccessControl: true,
          generateFileURL: ({ filename, prefix }) =>
            mediaFileURL(env.NEXT_PUBLIC_MEDIA_URL ?? '', { filename, prefix }),
        },
      },
      bucket: env.S3_BUCKET ?? '',
      config: {
        credentials: {
          accessKeyId: env.S3_ACCESS_KEY_ID ?? '',
          secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? '',
        },
        region: env.S3_REGION,
        endpoint: env.S3_ENDPOINT,
        forcePathStyle: true,
        // R2: no agregar checksums CRC32 opcionales a las URLs firmadas (S-1).
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
      },
    }),
  ],
})
