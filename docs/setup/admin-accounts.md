# Cuentas de administrador (A-51)

Todos los usuarios del admin son `admin` y pueden hacer lo mismo. **No hay registro público:** solo un admin con sesión crea usuarios nuevos (Sistema → Usuarios → Crear). La pantalla de "crear el primer usuario" aparece únicamente con la base vacía.

Los mails (recuperación de contraseña) salen por SMTP de Gmail; ver las variables `SMTP_*` y `EMAIL_FROM` en [`environment.md`](environment.md). Sin ellas, el mail no se envía: solo queda una línea en la consola.

## Cambiar mi email o mi contraseña

`/admin/account` (menú de usuario, abajo a la izquierda → tu nombre). Cambiá el email, el nombre o la contraseña y guardá.

## Olvidé mi contraseña

En `/admin/login` → "¿Olvidaste tu contraseña?" → escribí tu email. Llega un mail con un enlace (`/admin/reset/<token>`) válido por 1 hora. Si no llega, ver "No llega el mail de recuperación" en [`environment.md`](environment.md) §5.

## Cuenta bloqueada

Tras **5 contraseñas incorrectas** la cuenta se bloquea **15 minutos**. Opciones:

- Esperar los 15 minutos.
- Otro admin entra en Sistema → Usuarios → (usuario bloqueado) y usa el botón **Desbloquear** de la ficha.
- El script de abajo, que además cambia la contraseña.

## Último recurso: el script

Si nadie puede entrar (un solo admin, sin acceso al mail, etc.):

```bash
pnpm admin:reset-password admin@ejemplo.com
```

Pide la contraseña nueva por consola, **sin mostrarla** (mínimo 12 caracteres, la pide dos veces). **Nunca** se pasa como argumento (quedaría en el historial de la terminal). Fija la contraseña y desbloquea la cuenta. Si el email no existe, ofrece crear un admin nuevo (pide el nombre).

El script usa la base que digan las variables de entorno (`.env`). Para producción o preview hay que apuntarlo a Neon con la URL **directa** (sin pooling) de esa rama, solo para ese comando:

```bash
# bash
DATABASE_URL="<url directa de Neon>" pnpm admin:reset-password admin@ejemplo.com
# PowerShell
$env:DATABASE_URL = "<url directa de Neon>"; pnpm admin:reset-password admin@ejemplo.com; Remove-Item Env:DATABASE_URL
```

> **Seguridad:** quien tiene la URL de la base puede cambiar cualquier contraseña de admin; tratala como un secreto (no la pegues en chats ni la dejes en el historial: en bash anteponé un espacio al comando si `HISTCONTROL=ignorespace`). Después de usarla, no la guardes en `.env`. Para que la app no se cuelgue, el script no necesita `NEXT_PUBLIC_MEDIA_URL`/`S3_*` si las dejás vacías. Si sospechás que alguien más entró, cambiá la contraseña y rotá `PAYLOAD_SECRET` (cierra todas las sesiones; ver `environment.md` §6).
