'use client'

import Image from 'next/image'
import Link from 'next/link'
import { messages } from '@/i18n/ko'
import { track } from '@/lib/analytics'
import { discountPercent, formatKRW } from '@/lib/format'
import type { StayDeal } from '@/mocks/deals'
import { useNowMinute } from '../useToday'

const t = messages.deals
const HOUR_MS = 3_600_000

type Props = { deal: StayDeal; styles: Readonly<Record<string, string>>; priority?: boolean }

function TimeLeft({ endsAt, className }: { endsAt: string; className: string }) {
  const now = useNowMinute()
  if (now === null) return <span className={className} />
  const hours = Math.floor((Date.parse(endsAt) - now) / HOUR_MS)
  return <span className={className}>{hours < 0 ? t.ended : t.endsIn(Math.max(hours, 1))}</span>
}

export function DealCard({ deal, styles, priority = false }: Props) {
  const cx = (key: string) => styles[key] ?? ''
  const pct = discountPercent(deal.originalTotalPrice, deal.totalPrice)
  return (
    <article className={cx('deal')}>
      <Link className={cx('dealLink')} href={`/search?type=stay&property=${deal.propertyId}`}
        onClick={() => track('deal_clicked', { propertyId: deal.propertyId })}>
        <div className={cx('dealMedia')}>
          <Image src={deal.imageUrl} alt={deal.imageAlt} fill sizes="(min-width: 1024px) 30vw, (min-width: 768px) 45vw, 85vw" priority={priority} />
          {pct > 0 && <span className={cx('dealBadge')}>{t.discount(pct)}</span>}
        </div>
        <div className={cx('dealBody')}>
          <p className={cx('dealRegion')}>{deal.region} · <TimeLeft endsAt={deal.saleEndsAt} className={cx('dealTime')} /></p>
          <h3 className={cx('dealName')}>{deal.propertyName}</h3>
          <p className={cx('dealRoom')}>{deal.roomTypeName}</p>
          <p className={cx('dealPrice')}>
            <span className={cx('dealTotalLabel')}>{t.perStay(deal.nights)} · {t.totalLabel}</span>
            <strong className={cx('dealTotal')}>{formatKRW(deal.totalPrice)}</strong>
            {pct > 0 && <s className={cx('dealOriginal')}><span className={cx('srOnly')}>{t.original} </span>{formatKRW(deal.originalTotalPrice)}</s>}
          </p>
        </div>
      </Link>
    </article>
  )
}
