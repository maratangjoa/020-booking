import Image from 'next/image'
import Link from 'next/link'
import { cheapestRoom, type Stay } from '@/mocks/stays'
import { discountPercent, formatKRW } from '@/lib/format'
import { Icon } from '../ui/Icon'
import { WishButton } from '../ui/WishButton'
import ui from '../ui/ui.module.css'
import s from './stay.module.css'

type Props = { stay: Stay; nights?: number; rooms?: number; query?: string; layout?: 'row' | 'tile'; index?: number; priority?: boolean }

/** Total price first (taxes and fees included), per-night second — IA review 2.1. */
export function StayCard({ stay, nights = 1, rooms = 1, query = '', layout = 'tile', index = 0, priority = false }: Props) {
  const room = cheapestRoom(stay)
  const total = room.nightly * nights * rooms
  const pct = discountPercent(room.originalNightly, room.nightly)
  return (
    <article className={`${s.card} ${ui.reveal}`} data-layout={layout} style={{ '--i': index } as React.CSSProperties}>
      <Link href={`/stay/${stay.id}${query}`} className={`${s.link} ${ui.pressable}`}>
        <div className={s.media}>
          <Image src={stay.images[0].src} alt={stay.images[0].alt} fill sizes="(min-width: 1024px) 320px, (min-width: 640px) 45vw, 90vw" priority={priority} />
        </div>
        <div className={s.body}>
          <p className={s.loc}>{stay.kind} · {stay.region} {stay.area}</p>
          <h3 className={s.name}>{stay.name}</h3>
          <p className={s.rating}><Icon name="star" size={14} /> {stay.rating.toFixed(1)} <span className={ui.caption}>({stay.reviewCount.toLocaleString('ko-KR')})</span></p>
          <div className={s.badges}>
            {room.freeCancelDays !== null && <span className={ui.badge} data-tone="success">무료 취소</span>}
            {room.breakfast && <span className={ui.badge}>조식 포함</span>}
          </div>
          <div className={s.priceBlock}>
            {pct > 0 && <p className={ui.caption}><span className={ui.discount}>{pct}%</span> <s className={ui.strike}>{formatKRW(room.originalNightly * nights * rooms)}</s></p>}
            <p><strong className={ui.price}>{formatKRW(total)}</strong></p>
            <p className={ui.caption}>{nights}박{rooms > 1 ? ` · 객실 ${rooms}개` : ''} 총액 · 세금·수수료 포함</p>
            {stay.onSiteFee && <p className={s.onsite}>현장 결제 별도 · {stay.onSiteFee.label}</p>}
          </div>
        </div>
      </Link>
      <WishButton stayId={stay.id} name={stay.name} onImage />
    </article>
  )
}
