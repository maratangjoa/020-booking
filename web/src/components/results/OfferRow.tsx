import Link from 'next/link'
import { formatKRW } from '@/lib/format'
import { durationLabel, type TransportOffer } from '@/mocks/transport'
import ui from '../ui/ui.module.css'
import s from './results.module.css'

type Props = { offer: TransportOffer; passengers: number; href: string; index: number }

export function OfferRow({ offer, passengers, href, index }: Props) {
  const { leg } = offer
  const soldOut = offer.seatsLeft === 0
  const content = (
    <>
      <span className={s.times}>{leg.depart}<span className={s.line} aria-hidden="true" />{leg.arrive}</span>
      <span className={s.offerPrice}>
        <strong className={ui.price}>{formatKRW(offer.pricePerPerson * passengers)}</strong>
        <span className={ui.caption}>{passengers}명 총액 · 세금 포함</span>
      </span>
      <span className={s.offerMeta}>
        <span>{leg.carrier} {leg.number}</span>
        <span>{durationLabel(leg.minutes)}</span>
        <span>{leg.stops ? `경유 ${leg.stops}회` : '직항'}</span>
        <span>{offer.className}</span>
        {soldOut ? <span className={ui.badge} data-tone="danger">매진</span>
          : offer.seatsLeft <= 3 && <span className={ui.badge} data-tone="warning">{offer.seatsLeft}석 남음</span>}
      </span>
    </>
  )
  const style = { '--i': index } as React.CSSProperties
  const label = `${leg.depart} 출발 ${leg.arrive} 도착, ${leg.carrier} ${leg.number}`
  if (soldOut) return <div className={`${s.offer} ${ui.reveal}`} style={style} aria-disabled="true" aria-label={`${label}, 매진`}>{content}</div>
  return <Link href={href} className={`${s.offer} ${ui.reveal}`} style={style} aria-label={`${label}, ${formatKRW(offer.pricePerPerson * passengers)}`}>{content}</Link>
}
