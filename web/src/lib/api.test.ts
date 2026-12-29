import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, csrfToken } from './api'

afterEach(() => vi.unstubAllGlobals())

const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }))

describe('csrfToken', () => {
  it('reads the XSRF-TOKEN cookie among others', () => {
    expect(csrfToken('a=1; XSRF-TOKEN=abc%3D%3D; b=2')).toBe('abc==')
    expect(csrfToken('a=1')).toBeNull()
  })
})

describe('api', () => {
  it('unwraps a success envelope', async () => {
    vi.stubGlobal('fetch', reply(200, { success: true, data: { x: 1 }, error: null }))
    expect(await api('/api/me')).toEqual({ ok: true, data: { x: 1 } })
  })

  it('sends the CSRF header on POST only', async () => {
    vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=tok' })
    const fetch = reply(200, { success: true, data: null, error: null })
    vi.stubGlobal('fetch', fetch)

    await api('/api/me')
    await api('/api/me/consents', { method: 'POST', body: { terms: true } })

    const headers = (call: number) => (fetch.mock.calls[call] as unknown as [string, RequestInit])[1].headers as Record<string, string>
    expect(headers(0)['X-XSRF-TOKEN']).toBeUndefined()
    expect(headers(1)['X-XSRF-TOKEN']).toBe('tok')
  })

  it('returns the server error code, or a generic one for non-JSON failures', async () => {
    vi.stubGlobal('fetch', reply(401, { success: false, data: null, error: { code: 'UNAUTHENTICATED', message: '로그인이 필요해요.' } }))
    expect(await api('/api/me')).toMatchObject({ ok: false, status: 401, error: { code: 'UNAUTHENTICATED' } })

    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 502 })))
    expect(await api('/api/me')).toMatchObject({ ok: false, status: 502, error: { code: 'HTTP_502' } })
  })

  it('reports a network failure without throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    expect(await api('/api/me')).toMatchObject({ ok: false, status: 0, error: { code: 'NETWORK' } })
  })
})
