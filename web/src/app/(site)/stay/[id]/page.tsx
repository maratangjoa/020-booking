import Image from 'next/image'
import { notFound } from 'next/navigation'
import { Suspense, cache } from 'react'
import type { Metadata } from 'next'
import { getStay, isStayId, kindLabel, shownImages } from '@/lib/catalog'
import { PageBar } from '@/components/ui/PageBar'
import { WishButton } from '@/components/ui/WishButton'
import { Icon } from '@/components/ui/Icon'
import { RoomPicker } from '@/components/product/RoomPicker'
import { ViewTracker } from '@/components/product/ViewTracker'
import ui from '@/components/ui/ui.module.css'
import s from '@/components/product/product.module.css'

/** One api call per request, shared by the metadata and the page. 404 → null; anything else → error page. */
const loadStay = cache(async (id: string) => {
  if (!isStayId(id)) return null
  const r = await getStay(id)
  if (r.ok) return { ...r.data, images: shownImages(r.data.images) }
  if (r.status === 404) return null
  throw new Error(`stay api ${r.status}`)
})

export async function generateMetadata({ params }: PageProps<'/stay/[id]'>): Promise<Metadata> {
  const stay = await loadStay((await params).id).catch(() => null)
  return { title: stay?.name ?? '숙소' }
}

export default function StayPage({ params }: PageProps<'/stay/[id]'>) {
  return (
    <Suspense fallback={<div className={ui.page}><div className={ui.skeleton} style={{ height: 420 }} aria-label="불러오는 중" /></div>}>
      <StayBody params={params} />
    </Suspense>
  )
}

async function StayBody({ params }: { params: PageProps<'/stay/[id]'>['params'] }) {
  const stay = await loadStay((await params).id)
  if (!stay) notFound()
  return (
    <>
      <ViewTracker stayId={stay.id} />
      <PageBar title={stay.name} fallback="/search/stay" right={<WishButton stayId={stay.id} name={stay.name} />} />
      <div className={s.gallery} tabIndex={0} aria-label={`${stay.name} 사진 ${stay.images.length}장, 옆으로 넘겨 보세요`}>
        {stay.images.map((img, i) => (
          <div key={img.url + i} className={s.slide}><Image src={img.url} alt={img.alt} fill sizes="(min-width: 1024px) 50vw, 100vw" priority={i === 0} /></div>
        ))}
        <span className={s.counter} aria-hidden="true">사진 {stay.images.length}장</span>
      </div>
      <div className={s.wrap}>
        <div className={`${s.headline} ${ui.reveal}`}>
          <p className={ui.caption}>{kindLabel(stay.kind)} · {stay.regionName}{stay.area ? ` ${stay.area}` : ''}</p>
          <h1 className={ui.title}>{stay.name}</h1>
          {stay.rating !== null && <a href="#reviews" className={s.rating}><Icon name="star" size={16} />{stay.rating.toFixed(1)} <span className={ui.caption}>후기 {stay.reviewCount.toLocaleString('ko-KR')}개</span></a>}
          <p className={ui.sub}>{stay.description}</p>
        </div>
        <div className={s.facts}>
          <div className={s.fact}><span className={ui.caption}>체크인</span><strong>{stay.checkIn} 이후</strong></div>
          <div className={s.fact}><span className={ui.caption}>체크아웃</span><strong>{stay.checkOut} 이전</strong></div>
        </div>
        <div className={ui.cluster}>{stay.amenities.map((a) => <span key={a} className={ui.badge}>{a}</span>)}</div>
        {stay.onsiteFees.map((fee) => (
          <p key={fee.label} className={ui.cardFlat} style={{ display: 'flex', gap: 8, color: 'var(--warning)' }}>
            <Icon name="info" size={20} />현장 결제 별도: {fee.label} {fee.amount.toLocaleString('ko-KR')}원
          </p>
        ))}
        <p className={ui.caption}>{stay.address}</p>
        <hr className={ui.thickDivider} />
        <Suspense fallback={<div className={ui.skeleton} style={{ height: 320 }} />}>
          <RoomPicker stay={stay} />
        </Suspense>
        <hr className={ui.thickDivider} />
        <section id="reviews" aria-labelledby="reviews-title" className={ui.stack}>
          <h2 className={ui.sectionTitle} id="reviews-title">후기</h2>
          <p className={ui.caption}>실제로 이용을 마친 고객만 후기를 쓸 수 있어요.</p>
          <p className={ui.empty}>아직 후기가 없어요. 첫 이용 후기가 곧 올라올 거예요.</p>
        </section>
        <hr className={ui.thickDivider} />
        <section aria-labelledby="policy-title" className={ui.stack}>
          <h2 className={ui.sectionTitle} id="policy-title">이용 안내</h2>
          <ul className={ui.stack} style={{ gap: 6, color: 'var(--text-sub)' }}>
            <li>· 객실마다 취소 규정이 달라요. 선택한 객실의 무료 취소 기한을 꼭 확인해 주세요.</li>
            <li>· 체크인 시 예약자 본인 확인을 위해 신분증이 필요할 수 있어요.</li>
            <li>· 표시된 가격은 세금·수수료를 포함한 최종 결제 금액이에요.</li>
          </ul>
        </section>
      </div>
    </>
  )
}
