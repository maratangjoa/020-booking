'use client'

import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { safeNext } from '@/lib/safeRedirect'
import { PROVIDERS, type Provider } from '@/mocks/member'
import { Icon } from '../ui/Icon'
import ui from '../ui/ui.module.css'
import { PROVIDER_BUTTON_LABEL, ProviderLogo } from './ProviderLogo'
import s from './auth.module.css'

const FAILURE_TEXT: Record<string, string> = {
  cancelled: '로그인이 취소됐어요. 고르신 상품은 그대로 저장돼 있으니 다시 시도하거나 다른 계정을 선택해 주세요.',
  failed: '로그인하지 못했어요. 잠시 후 다시 시도하거나 다른 계정을 선택해 주세요.',
}

/** One entry for login and sign-up; never asks for a password (IA 4.5). */
export function AuthStart() {
  const sp = useSearchParams()
  const next = safeNext(sp.get('next'))
  const [busy, setBusy] = useState<Provider | null>(null)
  const failure = FAILURE_TEXT[sp.get('error') ?? '']

  // A full-page navigation: the api starts the OIDC flow (PKCE, state) and Keycloak sends the browser to the provider.
  const start = (provider: Provider) => {
    setBusy(provider)
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- an api route proxied to Spring, not a Next page
    window.location.assign(`/api/auth/login?provider=${provider}&returnTo=${encodeURIComponent(next)}`)
  }

  return (
    <div className={s.wrap}>
      <div className={`${s.hero} ${ui.reveal}`}>
        <h1 className={ui.title}>간편하게 시작해요</h1>
        <p className={ui.sub}>쓰던 계정으로 로그인과 가입을 한 번에 해요.<br />비밀번호는 받지 않아요.</p>
      </div>
      {failure && (
        <p className={s.banner} role="alert"><Icon name="info" size={18} />{failure}</p>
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
        로그인은 각 소셜 계정의 화면에서 해요. 우리 서비스는 비밀번호와 소셜 토큰을 받지 않아요.
        이메일이 같아도 다른 소셜 계정은 자동으로 합치지 않아요.
      </p>
    </div>
  )
}
