'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { api } from '@/lib/api'
import { type MeResponse, sessionStatusStore, sessionStore, toSession } from '@/lib/stores'
import { signOutOrNotify } from './signOutAction'
import { safeNext } from '@/lib/safeRedirect'
import { toast } from '../ui/toast'
import ui from '../ui/ui.module.css'
import s from './auth.module.css'

type Key = 'age' | 'terms' | 'privacy' | 'marketing'
const ITEMS: readonly { key: Key; required: boolean; label: string; detail: string[] }[] = [
  { key: 'age', required: true, label: '만 14세 이상이에요', detail: ['만 14세 미만은 보호자 동의가 필요해 지금은 가입할 수 없어요.'] },
  { key: 'terms', required: true, label: '서비스 이용약관 동의', detail: ['예약 중개 서비스의 이용 조건, 취소·환불 기준을 담고 있어요.'] },
  { key: 'privacy', required: true, label: '개인정보 수집·이용 동의', detail: ['항목: 이름, 이메일, 소셜 계정 식별자', '목적: 회원 식별, 예약·고객 상담', '보유: 회원 탈퇴 시까지 (거래 기록은 법령에 따라 5년 보관)'] },
  { key: 'marketing', required: false, label: '혜택·이벤트 알림 받기', detail: ['이메일·알림톡으로 특가 소식을 보내드려요. 언제든 마이 > 알림 설정에서 끌 수 있어요.'] },
]

type Checked = Record<Key, boolean>

export function ConsentForm() {
  const router = useRouter()
  const sp = useSearchParams()
  const session = sessionStore.use()
  const status = sessionStatusStore.use()
  const [isSaving, setIsSaving] = useState(false)
  const next = safeNext(sp.get('next'))
  const [checked, setChecked] = useState<Checked>({ age: false, terms: false, privacy: false, marketing: false })
  const [isUnder14, setIsUnder14] = useState(false)
  const allOn = ITEMS.every((i) => checked[i.key])
  const canGo = ITEMS.filter((i) => i.required).every((i) => checked[i.key])

  if (status === 'loading') return <div className={ui.skeleton} style={{ height: 240 }} aria-label="불러오는 중" />
  // Consent is recorded against the signed-in member, so this screen only makes sense right after login.
  if (!session) {
    return <div className={s.wrap}><p className={ui.sub}>잘못된 접근이에요. 로그인부터 다시 시작해 주세요.</p></div>
  }

  if (isUnder14) {
    return (
      <div className={s.wrap}>
        <h1 className={ui.title}>지금은 가입할 수 없어요</h1>
        <p className={ui.sub}>만 14세 미만은 보호자(법정대리인)의 동의가 필요해요. 보호자 동의 절차는 준비 중이에요. 약관에 동의하지 않아 가입이 완료되지 않았어요.</p>
        <button type="button" className={`${ui.btn} ${ui.ghost} ${ui.lg}`} onClick={() => void signOutOrNotify()}>로그아웃하고 홈으로</button>
      </div>
    )
  }

  const finish = async () => {
    if (!canGo || isSaving) return
    setIsSaving(true)
    // One opt-in covers both channels on this screen; they can be changed separately later.
    const res = await api<MeResponse>('/api/me/consents', {
      method: 'POST',
      body: { ageOver14: checked.age, terms: checked.terms, privacy: checked.privacy, marketingEmail: checked.marketing, marketingSms: checked.marketing },
    })
    setIsSaving(false)
    if (!res.ok) {
      toast(res.error.message)
      return
    }
    sessionStore.set(toSession(res.data))
    toast('가입을 마쳤어요. 반가워요!')
    router.replace(next)
  }

  return (
    <div className={s.wrap}>
      <div className={`${s.hero} ${ui.reveal}`}>
        <h1 className={ui.title}>약관에 동의해 주세요</h1>
        <p className={ui.sub}>처음 오셨네요. 필요한 것만 받을게요.</p>
      </div>
      <ConsentList checked={checked} allOn={allOn} onChange={setChecked} onUnder14={() => setIsUnder14(true)} />
      <button type="button" className={`${ui.btn} ${ui.primary} ${ui.lg} ${ui.block}`} disabled={!canGo || isSaving} aria-busy={isSaving} onClick={() => void finish()}>
        동의하고 시작하기
      </button>
      {/* Every page sends an unfinished member here, so this screen must offer a way out. */}
      <button type="button" className={`${ui.btn} ${ui.ghost} ${ui.block}`} onClick={() => void signOutOrNotify()}>동의하지 않고 로그아웃</button>
    </div>
  )
}

function ConsentList({ checked, allOn, onChange, onUnder14 }: {
  checked: Checked; allOn: boolean; onChange: (next: Checked | ((c: Checked) => Checked)) => void; onUnder14: () => void
}) {
  return (
    <div className={ui.stack} style={{ gap: 4 }}>
      <label className={`${ui.check} ${s.consentAll}`}>
        <input type="checkbox" checked={allOn} onChange={(e) => onChange({ age: e.target.checked, terms: e.target.checked, privacy: e.target.checked, marketing: e.target.checked })} />
        <span className={s.label}>모두 동의해요</span>
      </label>
      {ITEMS.map((item) => (
        <div key={item.key} className={s.item}>
          <label className={ui.check}>
            <input type="checkbox" checked={checked[item.key]} onChange={(e) => onChange((c) => ({ ...c, [item.key]: e.target.checked }))} />
            <span><span className={item.required ? s.req : s.opt}>[{item.required ? '필수' : '선택'}]</span> {item.label}</span>
          </label>
          <details>
            <summary>내용 보기</summary>
            <div className={s.detail}>{item.detail.map((d) => <p key={d}>{d}</p>)}</div>
          </details>
        </div>
      ))}
      <button type="button" className={`${ui.btn} ${ui.ghost} ${ui.sm}`} style={{ justifySelf: 'start' }} onClick={onUnder14}>만 14세 미만이에요</button>
    </div>
  )
}
