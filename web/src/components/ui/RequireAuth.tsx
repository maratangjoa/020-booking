'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { sessionStore } from '@/lib/stores'
import { useHydrated } from './useHydrated'
import { Icon, type IconName } from './Icon'
import ui from './ui.module.css'

type Props = { purpose: string; icon?: IconName; children: ReactNode }

/** IA 2: explain why the screen needs login, then come back here after SSO. */
export function RequireAuth({ purpose, icon = 'user', children }: Props) {
  const session = sessionStore.use()
  const hydrated = useHydrated()
  const path = usePathname()
  if (!hydrated) return <div className={ui.skeleton} style={{ height: 240 }} aria-label="불러오는 중" />
  if (session) return <>{children}</>
  return (
    <div className={`${ui.empty} ${ui.reveal}`}>
      <span className={ui.emptyIcon}><Icon name={icon} size={30} /></span>
      <p className={ui.strong}>로그인이 필요해요</p>
      <p className={ui.sub}>{purpose}</p>
      <Link href={`/auth?next=${encodeURIComponent(path)}`} className={`${ui.btn} ${ui.primary}`} style={{ marginTop: 12 }}>
        로그인하고 계속하기
      </Link>
    </div>
  )
}
