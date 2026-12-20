import Image from 'next/image'
import Link from 'next/link'
import { SearchCard } from '@/components/search/SearchCard'
import { DealTabs } from '@/components/home2/DealTabs'
import { MemberStrip } from '@/components/home2/MemberStrip'
import { PromoCarousel } from '@/components/home2/PromoCarousel'
import { QuickLinks } from '@/components/home2/QuickLinks'
import { RecentlyViewed } from '@/components/home2/RecentlyViewed'
import { Icon } from '@/components/ui/Icon'
import { POPULAR_PLACES, POPULAR_ROUTES, PROMOS } from '@/mocks/content'
import search from '@/components/search/search.module.css'
import ui from '@/components/ui/ui.module.css'
import s from '@/components/home2/home.module.css'

export default function HomePage() {
  return (
    <>
      <section className={s.hero} aria-labelledby="home-title" data-home>
        <div className={s.heroInner}>
          <h1 className={`${s.greeting} ${ui.reveal}`} id="home-title">어디로 떠나볼까요?<br /><em>세금까지 포함한 가격</em>으로 보여드릴게요</h1>
          <div className={ui.reveal} style={{ '--i': 1 } as React.CSSProperties}>
            <SearchCard styles={search} summary="route" />
          </div>
          <QuickLinks />
          <MemberStrip />
        </div>
      </section>

      <section className={s.section} aria-labelledby="promo-title">
        <div className={s.sectionHead}>
          <h2 className={ui.sectionTitle} id="promo-title">이번 주 혜택</h2>
          <Link href="/events" className={s.more}>이벤트 전체</Link>
        </div>
        <PromoCarousel promos={PROMOS} />
      </section>

      <DealTabs />

      <RecentlyViewed />

      <section className={s.section} aria-labelledby="place-title">
        <div className={s.sectionHead}>
          <div>
            <h2 className={ui.sectionTitle} id="place-title">많이 찾는 여행지</h2>
            <p className={s.sectionSub}>최근 30일 검색이 많은 곳이에요 (예시 데이터)</p>
          </div>
        </div>
        <ul className={s.places}>
          {POPULAR_PLACES.map((p, i) => (
            <li key={p.placeId} className={ui.reveal} style={{ '--i': i } as React.CSSProperties}>
              <Link href={`/search/stay?destination=${p.placeId}`} className={s.place}>
                <Image src={p.image} alt="" fill sizes="(min-width: 1024px) 170px, 30vw" />
                <span className={s.placeText}><span className={s.placeName}>{p.name}</span><span className={s.placeNote}>{p.note}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className={s.section} aria-labelledby="route-title">
        <h2 className={ui.sectionTitle} id="route-title">자주 찾는 노선</h2>
        <ul className={s.routes}>
          {POPULAR_ROUTES.map((r) => (
            <li key={r.href}>
              <Link href={r.href} className={s.route}>
                <span className={s.routeIcon}><Icon name={r.href.includes('train') ? 'train' : 'flight'} size={20} /></span>
                <span className={s.routeLabel}>{r.label}</span>
                <Icon name="chevron" size={18} className={s.routeChevron} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
