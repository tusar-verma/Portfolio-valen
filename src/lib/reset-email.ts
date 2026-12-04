// A-51: mail de recuperación de contraseña, en español rioplatense.

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const resetEmailSubject = 'Recuperá tu contraseña del museo'

export function resetUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, '')}/admin/reset/${token}`
}

export function resetEmailHtml({
  origin,
  token,
  name,
}: {
  origin: string
  token: string
  name?: string | null
}): string {
  const url = resetUrl(origin, token)
  const greeting = name ? `Hola, ${escapeHtml(name)}.` : 'Hola.'
  return `<p>${greeting}</p>
<p>Pediste cambiar tu contraseña del museo. Hacé clic en el enlace para elegir una nueva:</p>
<p><a href="${url}">${url}</a></p>
<p>El enlace vence en una hora. Si no lo pediste vos, ignorá este mail: tu contraseña sigue igual.</p>`
}

type EnvLike = Record<string, string | undefined>

/** Hosts propios: la URL configurada + las que Vercel define en cada deploy (confiables). */
export function trustedHosts(env: EnvLike = process.env): Set<string> {
  const hosts = new Set<string>()
  if (env.NEXT_PUBLIC_SERVER_URL) {
    try {
      hosts.add(new URL(env.NEXT_PUBLIC_SERVER_URL).host)
    } catch {
      // URL inválida: env.ts ya la rechaza al arrancar
    }
  }
  for (const key of ['VERCEL_URL', 'VERCEL_BRANCH_URL', 'VERCEL_PROJECT_PRODUCTION_URL']) {
    if (env[key]) hosts.add(env[key] as string)
  }
  return hosts
}

/**
 * Origen para el link de reset. Nunca se confía en el header Host tal cual: un atacante podría
 * pedir el reset con `Host: evil.com` y el mail legítimo llevaría el token a su dominio
 * (password reset poisoning). Solo se usa si está en `trustedHosts`; si no, la URL configurada.
 */
export function requestOrigin(
  serverURL: string | null | undefined,
  req?: { headers?: { get(name: string): string | null } },
  env: EnvLike = process.env,
): string {
  if (serverURL) return serverURL
  const fallback = env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:3000'
  const host = req?.headers?.get('host')
  if (!host || !trustedHosts(env).has(host)) return fallback
  const local = host.startsWith('localhost') || host.startsWith('127.0.0.1')
  return `${local ? 'http' : 'https'}://${host}`
}
