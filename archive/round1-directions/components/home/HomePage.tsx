import Image from 'next/image'
import Link from 'next/link'
import { messages } from '@/i18n/ko'
import { STAY_DEALS } from '@/mocks/deals'
import { EVENTS, POPULAR } from '@/mocks/events'
import { findPlace } from '@/mocks/places'
import { SearchCard } from '../search/SearchCard'
import { DealCard } from './DealCard'

type Props = {
  styles: Readonly<Record<string, string>>
  fontClass: string
  eyebrow: string
  title: string
  lede: string
  summary?: 'route' | 'sentence'
  heroImage?: { src: string; alt: string }
}

/** One page skeleton shared by every design direction; each direction differs only in CSS and copy. */
export function HomePage({ styles, fontClass, eyebrow, title, lede, summary, heroImage }: Props) {
  const cx = (key: string) => styles[key] ?? ''
  return (
    <div className={`${fontClass} ${cx('page')}`}>
      <a className={cx('skip')} href="#search">검색으로 바로가기</a>
      <header className={cx('header')}>
        <Link href="/design" className={cx('brand')}>O2O Travel <small>(가칭)</small></Link>
        <nav aria-label="주요 메뉴" className={cx('nav')}>
          <a href="#events">이벤트</a>
          <a href="#deals">특가 숙소</a>
          <a href="#popular">인기 여행지</a>
        </nav>
      </header>

      <main>
        <section className={cx('hero')} aria-labelledby="hero-title">
          {heroImage && (
            <Image className={cx('heroImage')} src={heroImage.src} alt={heroImage.alt} fill priority sizes="100vw" />
          )}
          <div className={cx('heroCopy')}>
            <p className={cx('eyebrow')}>{eyebrow}</p>
            <h1 className={cx('title')} id="hero-title">{title}</h1>
            <p className={cx('lede')}>{lede}</p>
          </div>
          <div className={cx('heroCard')} id="search">
            <SearchCard styles={styles} summary={summary} />
          </div>
        </section>

        <section className={cx('section')} id="events" aria-labelledby="events-title">
          <h2 className={cx('sectionTitle')} id="events-title">진행 중인 이벤트</h2>
          <ul className={cx('events')}>
            {EVENTS.map((ev) => (
              <li key={ev.id} className={cx('event')} data-tone={ev.tone}>
                <p className={cx('eventEyebrow')}>{ev.eyebrow}</p>
                <h3 className={cx('eventTitle')}>{ev.title}</h3>
                <p className={cx('eventText')}>{ev.description}</p>
                <p className={cx('eventPeriod')}>{ev.period}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className={cx('section')} id="deals" aria-labelledby="deals-title">
          <div className={cx('sectionHead')}>
            <h2 className={cx('sectionTitle')} id="deals-title">{messages.deals.title}</h2>
            <p className={cx('sectionNote')}>{messages.deals.allIncluded}</p>
          </div>
          <ul className={cx('deals')}>
            {STAY_DEALS.map((deal) => (
              <li key={deal.propertyId}><DealCard deal={deal} styles={styles} /></li>
            ))}
          </ul>
        </section>

        <section className={cx('section')} id="popular" aria-labelledby="popular-title">
          <h2 className={cx('sectionTitle')} id="popular-title">인기 여행지</h2>
          <ul className={cx('popular')}>
            {POPULAR.map((name) => (
              <li key={name}>
                <Link className={cx('popularLink')} href={`/search?type=stay&destination=${findPlace(name)?.id ?? ''}`}>{name}</Link>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className={cx('footer')}>
        <p>포트폴리오용 데모예요. 가격과 숙소 정보는 모두 예시 데이터예요.</p>
      </footer>
    </div>
  )
}
