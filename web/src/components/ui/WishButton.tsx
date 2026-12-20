'use client'

import { usePathname, useRouter } from 'next/navigation'
import { sessionStore, wishlistStore } from '@/lib/stores'
import { Icon } from './Icon'
import { toast } from './toast'
import ui from './ui.module.css'

type Props = { stayId: string; name: string; onImage?: boolean }

export function WishButton({ stayId, name, onImage = false }: Props) {
  const list = wishlistStore.use()
  const session = sessionStore.use()
  const router = useRouter()
  const path = usePathname()
  const isOn = Boolean(session) && list.includes(stayId)

  const toggle = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!session) {
      router.push(`/auth?next=${encodeURIComponent(path)}`)
      return
    }
    wishlistStore.set((l) => (l.includes(stayId) ? l.filter((x) => x !== stayId) : [...l, stayId]))
    toast(isOn ? '찜을 해제했어요' : '찜 목록에 담았어요')
  }

  return (
    <button type="button" className={`${ui.iconBtn} ${ui.heart} ${onImage ? ui.heartOnImage : ''}`}
      aria-pressed={isOn} aria-label={`${name} 찜하기`} onClick={toggle}>
      <Icon name="heart" size={22} filled={isOn} />
    </button>
  )
}
