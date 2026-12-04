import { describe, expect, it } from 'vitest'
import { requestOrigin, resetEmailHtml, resetUrl, trustedHosts } from './reset-email'

describe('A-51: reset email', () => {
  it('builds the reset link under /admin/reset/<token>', () => {
    expect(resetUrl('https://x.app/', 'abc')).toBe('https://x.app/admin/reset/abc')
  })

  it('includes the link and escapes the name', () => {
    const html = resetEmailHtml({ origin: 'https://x.app', token: 't1', name: '<b>Val</b>' })
    expect(html).toContain('https://x.app/admin/reset/t1')
    expect(html).toContain('&lt;b&gt;Val&lt;/b&gt;')
    expect(html).not.toContain('<b>Val')
  })

  const env = {
    NEXT_PUBLIC_SERVER_URL: 'https://museo.vercel.app',
    VERCEL_BRANCH_URL: 'museo-git-x.vercel.app',
  }
  const withHost = (host: string) => ({ headers: new Headers({ host }) })

  it('prefers serverURL when configured', () => {
    expect(requestOrigin('https://s.app', withHost('evil.com'), env)).toBe('https://s.app')
  })

  it('uses the request host only when it is one of our own hosts (preview, prod)', () => {
    expect(requestOrigin('', withHost('museo-git-x.vercel.app'), env)).toBe(
      'https://museo-git-x.vercel.app',
    )
    expect(requestOrigin('', withHost('museo.vercel.app'), env)).toBe('https://museo.vercel.app')
  })

  it('A-51: ignores a spoofed Host header (password reset poisoning)', () => {
    expect(requestOrigin('', withHost('evil.com'), env)).toBe('https://museo.vercel.app')
  })

  it('falls back to env or localhost without a host header; localhost uses http', () => {
    expect(requestOrigin(undefined, undefined, env)).toBe('https://museo.vercel.app')
    expect(requestOrigin(undefined, undefined, {})).toBe('http://localhost:3000')
    expect(
      requestOrigin('', withHost('localhost:3000'), {
        NEXT_PUBLIC_SERVER_URL: 'http://localhost:3000',
      }),
    ).toBe('http://localhost:3000')
  })

  it('trustedHosts ignores an invalid configured URL', () => {
    expect([
      ...trustedHosts({ NEXT_PUBLIC_SERVER_URL: 'no-url', VERCEL_URL: 'a.vercel.app' }),
    ]).toEqual(['a.vercel.app'])
  })
})
