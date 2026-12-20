export interface GuestForm {
  name: string
  phone: string
  email: string
  engLast: string
  engFirst: string
  passport: string
}

export type GuestErrors = Partial<Record<keyof GuestForm, string>>

const PHONE = /^01[016789]-?\d{3,4}-?\d{4}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const ENG = /^[A-Z][A-Z ]{0,29}$/
const PASSPORT = /^[A-Z]\d{3}[A-Z]\d{4}$|^[A-Z]{1,2}\d{7,8}$/ // Korean new/old formats

export const GUEST_ORDER: readonly (keyof GuestForm)[] = ['name', 'phone', 'email', 'engLast', 'engFirst', 'passport']

/** Validates only what this booking needs; passport fields only for international flights. */
export function validateGuest(f: GuestForm, needsPassport: boolean): GuestErrors {
  const e: GuestErrors = {}
  const name = f.name.trim()
  if (!name) e.name = '예약자 이름을 입력해 주세요.'
  else if (name.length > 30) e.name = '이름은 30자 이내로 입력해 주세요.'
  if (!PHONE.test(f.phone.trim())) e.phone = '휴대폰 번호를 010-0000-0000 형식으로 입력해 주세요.'
  if (!EMAIL.test(f.email.trim()) || f.email.length > 100) e.email = '예약 확인 메일을 받을 이메일을 정확히 입력해 주세요.'
  if (!needsPassport) return e
  if (!ENG.test(f.engLast.trim())) e.engLast = '여권과 같은 영문 성을 대문자로 입력해 주세요.'
  if (!ENG.test(f.engFirst.trim())) e.engFirst = '여권과 같은 영문 이름을 대문자로 입력해 주세요.'
  if (!PASSPORT.test(f.passport.trim())) e.passport = '여권 번호 형식을 확인해 주세요. (예: M123A4567)'
  return e
}

/** Shows only the parts needed to recognise the value (IA 4.7 masking). */
export function maskPhone(phone: string): string {
  const d = phone.replace(/\D/g, '')
  return d.length >= 10 ? `${d.slice(0, 3)}-****-${d.slice(-4)}` : '***'
}

export function maskName(name: string): string {
  const n = name.trim()
  return n.length <= 1 ? '*' : `${n[0]}${'*'.repeat(Math.max(1, n.length - 2))}${n.length > 2 ? n[n.length - 1] : ''}`
}
