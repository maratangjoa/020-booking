import { formatShortDate } from '@/lib/format'
import { durationLabel, type TransportOffer } from '@/mocks/transport'
import { placeByIata } from '@/mocks/places'
import ui from '../ui/ui.module.css'
import s from './product.module.css'

export function LegCard({ offer, label }: { offer: TransportOffer; label: string }) {
  const { leg } = offer
  const name = (code: string) => (offer.mode === 'flight' ? `${placeByIata(code)?.name ?? code} (${code})` : code)
  return (
    <section className={`${s.leg} ${ui.reveal}`} aria-label={`${label} 여정`}>
      <p className={ui.caption} style={{ gridColumn: '1 / -1' }}>{label} · {formatShortDate(offer.date)} · {leg.carrier} {leg.number} · {offer.className}</p>
      <span className={s.legTime}>{leg.depart}</span><span className={ui.strong} style={{ alignSelf: 'center' }}>{name(leg.from)}</span>
      <span className={s.legRail} aria-hidden="true" /><span className={ui.caption} style={{ alignSelf: 'center' }}>{durationLabel(leg.minutes)} · {leg.stops ? `경유 ${leg.stops}회` : '직항'}</span>
      <span className={s.legTime}>{leg.arrive}</span><span className={ui.strong} style={{ alignSelf: 'center' }}>{name(leg.to)}</span>
    </section>
  )
}
