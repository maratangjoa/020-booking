import { describe, expect, it } from 'vitest'
import { safeNext } from './safeRedirect'

describe('safeNext', () => {
  it('keeps same-site paths with query strings', () => {
    expect(safeNext('/checkout/d1?x=1')).toBe('/checkout/d1?x=1')
  })

  it('rejects absolute, protocol-relative and backslash URLs', () => {
    expect(safeNext('https://evil.example')).toBe('/')
    expect(safeNext('//evil.example')).toBe('/')
    expect(safeNext('/\\evil.example')).toBe('/')
    expect(safeNext('javascript:alert(1)')).toBe('/')
  })

  it('rejects paths that browsers turn into another host after stripping tabs and newlines', () => {
    expect(safeNext('/\t/evil.example')).toBe('/')
    expect(safeNext('/\n/evil.example')).toBe('/')
    expect(safeNext('/\r\n\\evil.example')).toBe('/')
  })

  it('rejects dot segments that normalise to a protocol-relative path', () => {
    for (const next of ['/.//evil.example', '/..//evil.example', '/a/..//evil.example', '/./\\evil.example']) {
      expect(safeNext(next)).toBe('/')
    }
  })

  it('falls back when missing', () => {
    expect(safeNext(null, '/my')).toBe('/my')
  })
})
