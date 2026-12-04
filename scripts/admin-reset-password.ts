/**
 * pnpm admin:reset-password <email>
 *
 * Último recurso (A-51): fija una contraseña nueva y desbloquea la cuenta.
 * La contraseña se pide por consola SIN eco; nunca se acepta como argumento.
 * Apunta a la base que digan DATABASE_URL / .env (para Neon: ver docs/setup/admin-accounts.md).
 */
import dotenv from 'dotenv'
import { getPayload } from 'payload'
import {
  MIN_PASSWORD_LENGTH,
  ResetPasswordError,
  createAdmin,
  findUserByEmail,
  resetPassword,
} from './admin-reset-password-lib'

dotenv.config()

/** Reads a line from the TTY without echoing it (raw mode). */
function ask(question: string, { hidden }: { hidden: boolean }): Promise<string> {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process
    if (hidden && !stdin.isTTY) {
      reject(new Error('Hace falta una terminal interactiva para ingresar la contraseña.'))
      return
    }
    stdout.write(question)
    let buf = ''
    if (hidden) stdin.setRawMode(true)
    stdin.setEncoding('utf8')
    stdin.resume()
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\u0003') {
          // Ctrl+C
          if (hidden) stdin.setRawMode(false)
          stdout.write('\n')
          process.exit(130)
        } else if (ch === '\r' || ch === '\n') {
          if (hidden) stdin.setRawMode(false)
          stdin.pause()
          stdin.removeListener('data', onData)
          stdout.write('\n')
          resolve(buf)
          return
        } else if (ch === '\u007f' || ch === '\b') {
          buf = buf.slice(0, -1)
        } else {
          buf += ch
        }
      }
    }
    stdin.on('data', onData)
  })
}

async function askPassword(): Promise<string> {
  for (;;) {
    const a = await ask(`Contraseña nueva (mín. ${MIN_PASSWORD_LENGTH}, sin eco): `, {
      hidden: true,
    })
    if (a.length < MIN_PASSWORD_LENGTH) {
      console.log(`Muy corta: mínimo ${MIN_PASSWORD_LENGTH} caracteres.`)
      continue
    }
    const b = await ask('Repetila: ', { hidden: true })
    if (a !== b) {
      console.log('No coinciden, probá de nuevo.')
      continue
    }
    return a
  }
}

async function main() {
  const email = process.argv[2]
  if (!email || email.startsWith('-') || !email.includes('@')) {
    console.error('Uso: pnpm admin:reset-password <email>')
    process.exit(1)
  }
  if (process.argv.length > 3) {
    console.error(
      'Solo se acepta el email. La contraseña se pide por consola (nunca como argumento).',
    )
    process.exit(1)
  }

  const { default: config } = await import('../src/payload.config')
  const payload = await getPayload({ config })

  try {
    const existing = await findUserByEmail(payload, email)
    if (existing) {
      const password = await askPassword()
      await resetPassword(payload, { email, password })
    } else {
      const answer = (
        await ask(`No existe ${email}. ¿Crear un admin nuevo? (s/N): `, { hidden: false })
      )
        .trim()
        .toLowerCase()
      if (answer !== 's' && answer !== 'y') {
        console.log('Cancelado.')
        return
      }
      const name = (await ask('Nombre: ', { hidden: false })).trim()
      if (!name) throw new Error('El nombre es obligatorio')
      const password = await askPassword()
      await createAdmin(payload, { email, name, password })
    }
    console.log(`[admin-reset-password] email=${email} ok`)
  } catch (err) {
    if (err instanceof ResetPasswordError) {
      console.error(`[admin-reset-password] email=${email} error=${err.code} ${err.message}`)
      process.exitCode = 1
    } else {
      throw err
    }
  } finally {
    await payload.destroy()
  }
}

main().then(
  () => process.exit(process.exitCode ?? 0),
  (err) => {
    console.error(err)
    process.exit(1)
  },
)
