import { describe, expect, it } from 'vitest'

import { DEFAULT_RETURN_PATH, editEnterHref, loginRedirectHref, safeReturnPath } from './edit-path'

describe('safeReturnPath (AC-edit-02)', () => {
  it.each(['/area/x', '/museo', '/obra/y?serie=z', '/', '/area/pintura#estante-3'])(
    'AC-edit-02: accepts the museum path %s',
    (path) => {
      expect(safeReturnPath(path)).toBe(path)
    },
  )

  it.each([
    'https://evil.example/area/x',
    'http://evil.example',
    '//evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    'javascript:alert(1)',
    'area/x',
    '/admin',
    '/admin/collections/areas',
    '/ADMIN',
    '/%61dmin',
    '/./admin',
    '/api/users/me',
    '/api',
    '/editar/entrar?a=/museo',
    '/editar',
    '/_next/static/x.js',
    '/area/x\n',
    // La normalización de `/./` y `/../` no puede dejar `//` al principio (otro dominio).
    '/.//evil.example',
    '/x/..//evil.example',
    '/%2e//evil.example',
    '/area/ x',
    '',
  ])('AC-edit-02: rejects %j and falls back to /museo', (path) => {
    expect(safeReturnPath(path)).toBe(DEFAULT_RETURN_PATH)
  })

  it('AC-edit-02: missing value → /museo', () => {
    expect(safeReturnPath(null)).toBe('/museo')
    expect(safeReturnPath(undefined)).toBe('/museo')
  })

  it('AC-edit-02: a path that only starts like a blocked prefix is a normal museum path', () => {
    expect(safeReturnPath('/administracion')).toBe('/administracion')
    expect(safeReturnPath('/apicultura')).toBe('/apicultura')
  })

  it('AC-edit-02: a too long path falls back to /museo', () => {
    expect(safeReturnPath(`/area/${'x'.repeat(3000)}`)).toBe('/museo')
  })
})

describe("edit-mode hrefs (A-41')", () => {
  it("A-41': editEnterHref encodes the return path as the `a` parameter", () => {
    expect(editEnterHref('/area/pintura')).toBe('/editar/entrar?a=%2Farea%2Fpintura')
    expect(editEnterHref('/museo')).toBe('/editar/entrar?a=%2Fmuseo')
  })

  it("A-41': loginRedirectHref sends to the admin login with the way back to /editar/entrar", () => {
    const href = loginRedirectHref('/obra/y?serie=z')
    const url = new URL(href, 'http://x')
    expect(url.pathname).toBe('/admin/login')
    expect(url.searchParams.get('redirect')).toBe('/editar/entrar?a=%2Fobra%2Fy%3Fserie%3Dz')
  })
})
