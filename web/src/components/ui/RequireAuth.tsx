'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { loadSession, sessionStatusStore, sessionStore } from '@/lib/stores'
import { useHydrated } from './useHydrated'
import { Icon, type IconName } from './Icon'
import ui from './ui.module.css'

type Props = { purpose: string; icon?: IconName; children: ReactNode }

/** IA 2: explain why the screen needs login, then come back here after SSO. */
export function RequireAuth({ purpose, icon = 'user', children }: Props) {
  const session = sessionStore.use()
  const hydrated = useHydrated()
  const status = sessionStatusStore.use()
  const path = usePathname()
  if (!hydrated || status === 'loading') return <div className={ui.skeleton} style={{ height: 240 }} aria-label="불러오는 중" />
  if (session) return <>{children}</>
  if (status === 'error') {
    return (
      <div className={`${ui.empty} ${ui.reveal}`} role="alert">
        <span className={ui.emptyIcon}><Icon name={icon} size={30} /></span>
        <p className={ui.strong}>로그인 정보를 불러오지 못했어요</p>
        <p className={ui.sub}>연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.</p>
        <button type="button" className={`${ui.btn} ${ui.primary}`} style={{ marginTop: 12 }} onClick={() => void loadSession()}>다시 시도</button>
      </div>
    )
  }
  // Keep the query too: the payment success page carries paymentKey/orderId/amount in it. Hydrated, so window exists.
  const back = path + window.location.search
  return (
    <div className={`${ui.empty} ${ui.reveal}`}>
      <span className={ui.emptyIcon}><Icon name={icon} size={30} /></span>
      <p className={ui.strong}>로그인이 필요해요</p>
      <p className={ui.sub}>{purpose}</p>
      <Link href={`/auth?next=${encodeURIComponent(back)}`} className={`${ui.btn} ${ui.primary}`} style={{ marginTop: 12 }}>
        로그인하고 계속하기
      </Link>
    </div>
  )
}
