import Image from 'next/image'
import Link from 'next/link'
import { FAQ, NOTICES, PROMOS } from '@/mocks/content'
import { formatShortDate } from '@/lib/format'
import { Icon, type IconName } from '../ui/Icon'
import { PageBar } from '../ui/PageBar'
import ui from '../ui/ui.module.css'
import home from '../home2/home.module.css'
import s from './info.module.css'

function PromoList() {
  return (
    <ul className={s.eventList}>
      {PROMOS.map((p, i) => (
        <li key={p.id} id={p.id} className={`${s.event} ${ui.reveal}`} style={{ '--i': i } as React.CSSProperties}>
          <Link href={p.href} className={home.banner} data-tone={p.tone}>
            <Image src={p.image} alt="" fill sizes="(min-width: 1080px) 1040px, 100vw" priority={i === 0} />
            <span className={home.bannerText}>
              <span className={home.bannerEyebrow}>{p.eyebrow}</span>
              <span className={home.bannerTitle}>{p.title}</span>
              <span className={home.bannerDesc}>{p.description}</span>
              <span className={home.bannerMeta}>{p.period}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

const HUB: readonly { href: string; label: string; icon: IconName }[] = [
  { href: '/my/coupons', label: '내 쿠폰', icon: 'gift' },
  { href: '/my/points', label: '적립금', icon: 'ticket' },
  { href: '/my/membership', label: '멤버십', icon: 'star' },
]

export function BenefitsView() {
  return (
    <div className={`${ui.page} ${ui.stackLg}`}>
      <h1 className={`${ui.title} ${ui.reveal}`}>혜택</h1>
      <nav aria-label="내 혜택" className={s.hub}>
        {HUB.map((h) => <Link key={h.href} href={h.href} className={s.hubItem}><Icon name={h.icon} size={24} />{h.label}</Link>)}
      </nav>
      <section className={ui.stack} aria-labelledby="ev-now">
        <div className={ui.split}><h2 className={ui.sectionTitle} id="ev-now">진행 중인 이벤트</h2><Link href="/events" className={ui.link}>전체 보기</Link></div>
        <PromoList />
      </section>
    </div>
  )
}

export function EventsView() {
  return (
    <>
      <PageBar title="이벤트" fallback="/benefits" />
      <div className={`${ui.page} ${ui.stack}`}>
        <p className={ui.caption}>이벤트 혜택은 예시이며, 실제 할인은 결제 화면의 최종 금액으로 확인해요.</p>
        <PromoList />
      </div>
    </>
  )
}

export function FaqView() {
  return (
    <>
      <PageBar title="자주 묻는 질문" fallback="/" />
      <div className={`${ui.page} ${ui.narrow}`}>
        {FAQ.map((f) => (
          <details key={f.q} className={s.faq}>
            <summary>{f.q}<Icon name="chevron" size={18} /></summary>
            <p>{f.a}</p>
          </details>
        ))}
        <section id="terms" className={ui.stack} style={{ paddingTop: 32 }}>
          <h2 className={ui.sectionTitle}>약관 및 정책</h2>
          <p className={ui.caption} id="privacy">이용약관·개인정보 처리방침·위치정보 이용약관은 실제 서비스 출시 때 공개돼요.</p>
          <p className={ui.caption} id="a11y">접근성 관련 불편은 마이 &gt; 문의·도움으로 알려 주세요.</p>
          <Link href="/my/support" className={`${ui.btn} ${ui.secondary}`}>1:1 문의하기</Link>
        </section>
      </div>
    </>
  )
}

export function NoticesView() {
  return (
    <>
      <PageBar title="공지사항" fallback="/" />
      <ul className={`${ui.page} ${ui.narrow} ${ui.list}`}>
        {NOTICES.map((n) => (
          <li key={n.id} className={ui.row}>
            <span className={ui.rowMain}><span className={ui.rowTitle}>{n.title}</span><span className={ui.rowSub}>{formatShortDate(n.date)}</span></span>
          </li>
        ))}
      </ul>
    </>
  )
}
