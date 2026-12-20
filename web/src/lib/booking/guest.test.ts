import { describe, expect, it } from 'vitest'
import { maskName, maskPhone, validateGuest, type GuestForm } from './guest'

const ok: GuestForm = { name: '김여행', phone: '010-1234-5678', email: 'a@b.co', engLast: 'KIM', engFirst: 'YEOHAENG', passport: 'M123A4567' }

describe('validateGuest', () => {
  it('accepts a complete domestic guest without passport fields', () => {
    expect(validateGuest({ ...ok, engLast: '', engFirst: '', passport: '' }, false)).toEqual({})
  })
  it('requires passport-format fields only when needed', () => {
    expect(validateGuest(ok, true)).toEqual({})
    const e = validateGuest({ ...ok, engLast: 'kim', passport: '123' }, true)
    expect(Object.keys(e).sort()).toEqual(['engLast', 'passport'])
  })
  it('rejects malformed phone, email and empty names', () => {
    const e = validateGuest({ ...ok, name: '  ', phone: '02-123-4567', email: 'nope' }, false)
    expect(Object.keys(e).sort()).toEqual(['email', 'name', 'phone'])
  })
})

describe('masking', () => {
  it('masks phone and names', () => {
    expect(maskPhone('010-1234-5678')).toBe('010-****-5678')
    expect(maskName('김여행')).toBe('김*행')
    expect(maskName('김여')).toBe('김*')
  })
})
