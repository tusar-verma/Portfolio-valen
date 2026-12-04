import { z } from 'zod'

/**
 * Server-side environment, validated once at startup.
 * Fails fast with a readable list of missing/invalid variables (Q-05).
 * Documented in .env.example.
 */
const optional = z
  .string()
  .optional()
  .transform((v) => (v === '' ? undefined : v))

export const envSchema = z
  .object({
    DATABASE_URL: z.string().min(1, 'required'),
    DATABASE_URL_UNPOOLED: optional,
    PAYLOAD_SECRET: z.string().min(16, 'must be at least 16 characters'),
    NEXT_PUBLIC_SERVER_URL: z.url().default('http://localhost:3000'),
    S3_BUCKET: optional,
    S3_ENDPOINT: optional,
    S3_ACCESS_KEY_ID: optional,
    S3_SECRET_ACCESS_KEY: optional,
    S3_REGION: z.string().default('auto'),
    NEXT_PUBLIC_MEDIA_URL: optional.transform((v) => v?.replace(/\/+$/, '')),
  })
  .refine(
    (e) => {
      const s3 = [e.S3_BUCKET, e.S3_ENDPOINT, e.S3_ACCESS_KEY_ID, e.S3_SECRET_ACCESS_KEY]
      return s3.every(Boolean) || s3.every((v) => !v)
    },
    { message: 'S3_* variables must be all set (R2 storage) or all empty (local disk)' },
  )
  .refine((e) => !e.S3_BUCKET || Boolean(e.NEXT_PUBLIC_MEDIA_URL), {
    message:
      'NEXT_PUBLIC_MEDIA_URL is required when S3_BUCKET is set (public r2.dev or custom domain)',
    path: ['NEXT_PUBLIC_MEDIA_URL'],
  })

export type Env = z.infer<typeof envSchema>

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source)
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join('.') || '(env)'}: ${i.message}`)
      .join('\n')
    throw new Error(`[env] invalid environment variables:\n${issues}`)
  }
  return result.data
}

/** True when R2 credentials are configured (A-04); otherwise media goes to local disk. */
export const usesR2 = (env: Env): boolean => Boolean(env.S3_BUCKET)
