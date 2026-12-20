'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { knownAccountsStore, sessionStore } from '@/lib/stores'
import { safeNext } from '@/lib/safeRedirect'
import { PROVIDERS, type Provider } from '@/mocks/member'
import { Icon } from '../ui/Icon'
import { toast } from '../ui/toast'
import ui from '../ui/ui.module.css'
import { PROVIDER_BUTTON_LABEL, ProviderLogo } from './ProviderLogo'
import s from './auth.module.css'

const PROVIDER_ROUND_TRIP_MS = 900 // stands in for the redirect to the identity provider and back

export function demoSession(provider: Provider, marketingOptIn: boolean) {
  const now = new Date().toISOString()
  return { memberId: `M-${provider}-demo`, name: '김여행', email: 'trav***@example.com', providers: [{ id: provider, linkedAt: now }], marketingOptIn, marketingChangedAt: now }
}

/** One entry for login and sign-up; never asks for a password (IA 4.5). */
export function AuthStart() {
  const router = useRouter()
  const sp = useSearchParams()
  const next = safeNext(sp.get('next'))
  const [busy, setBusy] = useState<Provider | null>(null)
  const failed = sp.get('error') === 'cancelled'

  const start = (provider: Provider) => {
    setBusy(provider)
    window.setTimeout(() => {
      const account = `demo-${provider}`
      if (knownAccountsStore.get().includes(account)) {
        sessionStore.set(demoSession(provider, false))
        toast('다시 만나서 반가워요')
        router.replace(next)
        return
      }
      router.push(`/auth/consent?provider=${provider}&next=${encodeURIComponent(next)}`)
    }, PROVIDER_ROUND_TRIP_MS)
  }

  return (
    <div className={s.wrap}>
      <div className={`${s.hero} ${ui.reveal}`}>
        <h1 className={ui.title}>간편하게 시작해요</h1>
        <p className={ui.sub}>쓰던 계정으로 로그인과 가입을 한 번에 해요.<br />비밀번호는 받지 않아요.</p>
      </div>
      {failed && (
        <p className={s.banner} role="alert"><Icon name="info" size={18} />로그인이 취소됐어요. 고르신 상품은 그대로 저장돼 있으니 다시 시도하거나 다른 계정을 선택해 주세요.</p>
      )}
      <div className={s.providers}>
        {PROVIDERS.map((p, i) => (
          <button key={p.id} type="button" className={`${s.provider} ${ui.reveal}`} data-p={p.id} style={{ '--i': i + 1 } as React.CSSProperties}
            disabled={busy !== null} onClick={() => start(p.id)} aria-busy={busy === p.id}>
            <span className={s.mark}><ProviderLogo id={p.id} /></span>
            {busy === p.id ? <span className={s.busy} aria-label={`${p.label} 연결 중`} /> : PROVIDER_BUTTON_LABEL[p.id]}
          </button>
        ))}
      </div>
      <p className={ui.caption}>
        데모 환경이라 실제 소셜 로그인 대신 모의 인증을 사용해요. 실제 서비스에서는 각 제공자의 로그인 화면으로 이동해요.
        이메일이 같아도 다른 소셜 계정은 자동으로 합치지 않아요.
      </p>
    </div>
  )
}
