# Implementación: cuentas de administración (A-51)

> Spec: `docs/specs/content-model.md` (sección `users`) · Tarea: P1.T4b
> Cómo se usan (para el artista): `docs/setup/admin-accounts.md`. Variables: `docs/setup/environment.md`.

## Archivos

| Archivo                                       | Responsabilidad                                                                     |
| --------------------------------------------- | ----------------------------------------------------------------------------------- |
| `src/collections/Users.ts`                    | Colección con `auth`: bloqueo, mail de recuperación, acceso, campos `name` y `role` |
| `src/lib/reset-email.ts`                      | Asunto y HTML del mail, `resetUrl`, `trustedHosts`, `requestOrigin`                 |
| `src/lib/env.ts`                              | Variables `SMTP_*` y `EMAIL_FROM` (todas o ninguna), `usesSmtp`, `parseEmailFrom`   |
| `src/payload.config.ts`                       | Elige el adaptador de email (nodemailer con Gmail, o el de consola)                 |
| `scripts/admin-reset-password.ts` y `-lib.ts` | CLI de último recurso                                                               |

## Flujo de datos

### Usuarios y acceso

- `users` es la colección de `auth` de Payload (`admin.user = Users.slug`). Todos los usuarios son `admin` y pueden lo mismo.
- `access`: `create`, `read`, `update`, `delete` = `loggedIn` (hay `req.user`). **No hay registro público.**
- La pantalla de "crear el primer usuario" es de Payload y solo aparece con la tabla vacía (mecanismo _first-register_ de Payload: crear sin sesión solo pasa con la base vacía). Con un usuario existente, crear uno sin sesión da `Forbidden` (`AC-cm-07`).

### Bloqueo por intentos

`auth: { maxLoginAttempts: 5, lockTime: 15 * 60 * 1000 }`. Tras 5 contraseñas incorrectas la cuenta queda bloqueada 15 minutos, **incluso con la contraseña correcta** (Payload lanza `LockedAuth`). Se desbloquea esperando, con el botón "Desbloquear" que ve otro admin en la ficha del usuario, o con el script.

### "Olvidé mi contraseña"

1. En `/admin/login` el usuario pide el reset con su email.
2. Payload genera un token y llama a `forgotPassword.generateEmailSubject` / `generateEmailHTML` (`Users.ts`).
3. `generateEmailHTML` arma el link con `requestOrigin(...)` + `resetUrl` → `<origen>/admin/reset/<token>` y un texto en español ("vence en una hora").
4. Payload manda el mail con el adaptador configurado.
5. El enlace abre la pantalla de Payload para elegir la contraseña nueva (`resetPassword`). Lo cubre `AC-cm-06` con `forgotPassword({ disableEmail: true })`, que devuelve el token.

### Email: SMTP de Gmail o consola

En `payload.config.ts`:

- Si `usesSmtp(env)` (hay `SMTP_HOST`): `nodemailerAdapter` con `host`, `port` (default 465), `secure` si el puerto es 465, `auth` con usuario y contraseña de aplicación de Google. `EMAIL_FROM` se separa en nombre y dirección con `parseEmailFrom` (`Museo <x@gmail.com>`).
- `skipVerify: true`: nodemailer no prueba la conexión al arrancar (demoraría el boot).
- Si **no** hay variables: no se configura `email` y Payload usa su **adaptador de consola**: el mail no sale, queda impreso en la consola de `pnpm dev`. Es lo que pasa en local y en los tests.
- `env.ts` exige las cuatro (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`) **o ninguna**, y corta el arranque si faltan algunas.

### Allowlist del host del link (password reset poisoning)

El riesgo: si el link se arma con el header `Host` del pedido, un atacante pide el reset de la artista con `Host: evil.com` y el mail legítimo lleva el token a su dominio.

`requestOrigin(serverURL, req, env)` (`src/lib/reset-email.ts`):

1. Si Payload tiene `serverURL` configurado, usa ese (hoy `payload.config.ts` no lo define, así que se pasa al paso 2).
2. Si no, toma `NEXT_PUBLIC_SERVER_URL` como respaldo (`http://localhost:3000` si falta).
3. Solo usa el `Host` del pedido si está en `trustedHosts(env)`: el host de `NEXT_PUBLIC_SERVER_URL` y `VERCEL_URL`, `VERCEL_BRANCH_URL`, `VERCEL_PROJECT_PRODUCTION_URL` (los define Vercel en cada deploy, así los previews arman links a su propio dominio).
4. Un `Host` desconocido cae al respaldo. `localhost`/`127.0.0.1` usan `http`, el resto `https`.

Tests: `src/lib/reset-email.test.ts` (incluye "ignores a spoofed Host header").

### Script `pnpm admin:reset-password <email>`

`scripts/admin-reset-password.ts` (CLI) + `scripts/admin-reset-password-lib.ts` (lógica testeable):

- Pide la contraseña por la terminal **sin eco** (modo raw del TTY), mínimo 12 caracteres (`MIN_PASSWORD_LENGTH`), dos veces. **Nunca** como argumento (quedaría en el historial) y no acepta más argumentos que el email.
- Si el email existe: `resetPassword` hace `payload.update({ data: { password } })` y después **`payload.unlock`** (el `update` cambia el hash pero **no** limpia `loginAttempts`/`lockUntil`).
- Si no existe: pregunta si crear un admin (`createAdmin`, pide el nombre).
- Errores propios: `ResetPasswordError` con código `PASSWORD_TOO_SHORT`, `USER_NOT_FOUND`, `EMAIL_REQUIRED`. Log: `[admin-reset-password] email=… ok`.
- Usa la base de `.env` (o de `DATABASE_URL` si la pasás en la línea). Para Neon, URL **directa** (sin pooling); ver `docs/setup/admin-accounts.md`.

## Dónde se aplica cada regla

| ID                        | Dónde (archivo:función)                     | Test                             |
| ------------------------- | ------------------------------------------- | -------------------------------- |
| A-51 bloqueo              | `Users.ts` `auth.maxLoginAttempts/lockTime` | `users.int.spec.ts` `AC-cm-05`   |
| A-51 reset por token      | `Users.ts` `forgotPassword` + Payload       | `users.int.spec.ts` `AC-cm-06`   |
| A-51 sin registro público | `Users.ts` `access.create = loggedIn`       | `users.int.spec.ts` `AC-cm-07`   |
| A-51 script               | `admin-reset-password-lib.ts:resetPassword` | `users.int.spec.ts` (`AC-cm-05`) |
| A-51 host del link        | `lib/reset-email.ts:requestOrigin`          | `reset-email.test.ts`            |
| A-51 SMTP todo o nada     | `lib/env.ts`                                | `env.test.ts`                    |

## Cómo depurar

- **No llega el mail:** sin `SMTP_*` solo se imprime en consola. Con ellas, revisá spam y que `SMTP_PASS` sea una contraseña de aplicación (Google exige verificación en dos pasos).
- **El link del mail apunta a localhost en producción:** el `Host` no estaba en `trustedHosts` y se usó `NEXT_PUBLIC_SERVER_URL`; revisá esa variable en Vercel.
- **Cuenta bloqueada y nadie entra:** el script.

## Trampas encontradas

- **`name` y `role` no son `required` en `Users`.** Con `required: true` (o con `defaultValue` en un `select` requerido) el tipo generado exige esos campos en cada `payload.create({ collection: 'users' })`, y los helpers de tests y scripts los crean sin nombre. La obligatoriedad del nombre se logra con `validate` ("El nombre es obligatorio") y un hook `beforeValidate` que lo completa con la parte local del email si no viene. `role` queda con `defaultValue: 'admin'` y solo lectura.
- **Migración `users_accounts`:** rellena `name` de los usuarios existentes (`split_part(email, '@', 1)`) para que la validación no los rompa en preview/producción.
- **`payload.update` no desbloquea.** Cambiar la contraseña no limpia el bloqueo; por eso `resetPassword` llama a `payload.unlock` aparte.
- **`unlock` pide `password` en el tipo generado** aunque solo usa el email; se castea.
