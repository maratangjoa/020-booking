// Shaped like the future GET /api/deals response so the UI won't change when the API lands.
export interface StayDeal {
  propertyId: string
  propertyName: string
  region: string
  roomTypeName: string
  imageUrl: string
  imageAlt: string
  /** Final price for the whole stay, taxes and fees included (KRW). */
  totalPrice: number
  originalTotalPrice: number
  currency: 'KRW'
  nights: number
  saleEndsAt: string
}

// shortcut: picsum stock photos stand in for property images until partners upload their own.
const img = (id: number) => `https://picsum.photos/id/${id}/640/480`

export const STAY_DEALS: readonly StayDeal[] = [
  { propertyId: 'p-jeju-01', propertyName: '협재 바다정원 호텔', region: '제주', roomTypeName: '오션뷰 디럭스 더블', imageUrl: img(16), imageAlt: '잔잔한 바다와 해안선', totalPrice: 248000, originalTotalPrice: 356000, currency: 'KRW', nights: 2, saleEndsAt: '2026-12-19T15:00:00Z' },
  { propertyId: 'p-busan-02', propertyName: '해운대 라운지 스테이', region: '부산', roomTypeName: '스탠다드 트윈', imageUrl: img(244), imageAlt: '바다 위 나무 부두', totalPrice: 129000, originalTotalPrice: 164000, currency: 'KRW', nights: 1, saleEndsAt: '2026-12-18T03:00:00Z' },
  { propertyId: 'p-gangneung-03', propertyName: '경포 솔숲 리조트', region: '강릉', roomTypeName: '패밀리 스위트', imageUrl: img(10), imageAlt: '숲 너머로 보이는 바다', totalPrice: 312000, originalTotalPrice: 390000, currency: 'KRW', nights: 2, saleEndsAt: '2026-12-24T15:00:00Z' },
  { propertyId: 'p-osaka-04', propertyName: '난바 리버사이드 호텔', region: '오사카', roomTypeName: '모더레이트 더블', imageUrl: img(164), imageAlt: '운하를 따라 늘어선 건물', totalPrice: 287000, originalTotalPrice: 341000, currency: 'KRW', nights: 3, saleEndsAt: '2026-12-21T15:00:00Z' },
  { propertyId: 'p-danang-05', propertyName: '미케 비치 레지던스', region: '다낭', roomTypeName: '원베드룸 오션', imageUrl: img(218), imageAlt: '절벽 사이로 펼쳐진 바다', totalPrice: 402000, originalTotalPrice: 598000, currency: 'KRW', nights: 4, saleEndsAt: '2026-12-31T15:00:00Z' },
  { propertyId: 'p-gyeongju-06', propertyName: '황리단길 한옥 스테이', region: '경주', roomTypeName: '온돌 독채', imageUrl: img(42), imageAlt: '따뜻한 목재 인테리어', totalPrice: 176000, originalTotalPrice: 198000, currency: 'KRW', nights: 1, saleEndsAt: '2026-12-20T15:00:00Z' },
]
