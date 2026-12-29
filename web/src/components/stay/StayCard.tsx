import Image from 'next/image'
import Link from 'next/link'
import { kindLabel, shownImages, type StaySummary } from '@/lib/catalog'
import { discountPercent, formatKRW } from '@/lib/format'
import { Icon } from '../ui/Icon'
import { WishButton } from '../ui/WishButton'
import ui from '../ui/ui.module.css'
import s from './stay.module.css'

type Props = { stay: StaySummary; query?: string; layout?: 'row' | 'tile'; index?: number; priority?: boolean }

/** Total price first (taxes and fees included), per-night second — IA review 2.1. Prices come from the api as-is. */
export function StayCard({ stay, query = '', layout = 'tile', index = 0, priority = false }: Props) {
  const price = stay.price
  const pct = price?.compareAmount ? discountPercent(price.compareAmount, price.amount) : 0
  const fee = stay.onsiteFees[0]
  const image = stay.image ? shownImages([stay.image])[0] : undefined
  return (
    <article className={`${s.card} ${ui.reveal}`} data-layout={layout} style={{ '--i': index } as React.CSSProperties}>
      <Link href={`/stay/${stay.id}${query}`} className={`${s.link} ${ui.pressable}`}>
        <div className={s.media}>
          {image && <Image src={image.url} alt={image.alt} fill sizes="(min-width: 1024px) 320px, (min-width: 640px) 45vw, 90vw" priority={priority} />}
        </div>
        <div className={s.body}>
          <p className={s.loc}>{kindLabel(stay.kind)} · {stay.regionName}{stay.area ? ` ${stay.area}` : ''}</p>
          <h3 className={s.name}>{stay.name}</h3>
          {stay.rating !== null
            ? <p className={s.rating}><Icon name="star" size={14} /> {stay.rating.toFixed(1)} <span className={ui.caption}>({stay.reviewCount.toLocaleString('ko-KR')})</span></p>
            : <p className={ui.caption}>아직 후기가 없어요</p>}
          <div className={s.badges}>
            {stay.freeCancel && <span className={ui.badge} data-tone="success">무료 취소</span>}
            {stay.breakfast && <span className={ui.badge}>조식 포함</span>}
          </div>
          <div className={s.priceBlock}>
            {!price ? <p className={ui.caption}>30일 안에 예약 가능한 날짜가 없어요</p> : (
              <>
                {pct > 0 && price.compareAmount && <p className={ui.caption}><span className={ui.discount}>{pct}%</span> <s className={ui.strike}>{formatKRW(price.compareAmount)}</s></p>}
                <p><strong className={ui.price}>{formatKRW(price.amount)}</strong></p>
                <p className={ui.caption}>
                  {price.basis === 'NIGHT_FROM' ? '1박 최저가' : `${price.nights}박${price.rooms > 1 ? ` · 객실 ${price.rooms}개` : ''} 총액`} · 세금·수수료 포함
                </p>
              </>
            )}
            {fee && <p className={s.onsite}>현장 결제 별도 · {fee.label}</p>}
          </div>
        </div>
      </Link>
      <WishButton stayId={stay.id} name={stay.name} onImage />
    </article>
  )
}
