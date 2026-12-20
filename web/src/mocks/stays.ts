// Mock of the future stay-search/detail API. Field names follow property / room_type / daily_rate in docs/01-data-design.md.

export interface StayRoom {
  id: string
  name: string
  beds: string
  capacity: number
  breakfast: boolean
  /** Days before check-in until which cancelling is free; null = non-refundable. */
  freeCancelDays: number | null
  nightly: number // taxes and fees included
  originalNightly: number
}

export interface StayReview {
  id: string
  author: string // already masked by the API
  rating: number
  date: string
  room: string
  text: string
}

export interface Stay {
  id: string
  name: string
  placeId: string
  region: string
  area: string
  kind: '호텔' | '리조트' | '한옥' | '펜션' | '레지던스'
  rating: number
  reviewCount: number
  images: { src: string; alt: string }[]
  description: string
  amenities: string[]
  checkIn: string
  checkOut: string
  onSiteFee?: { label: string; amount: number }
  rooms: StayRoom[]
  reviews: StayReview[]
}

const pic = (id: number, w = 960, h = 720) => `https://picsum.photos/id/${id}/${w}/${h}`
const INTERIOR = [{ src: pic(42), alt: '따뜻한 목재 인테리어의 라운지' }, { src: pic(311), alt: '커튼 너머로 빛이 드는 창가' }]

const reviews = (seed: string): StayReview[] => [
  { id: `${seed}-r1`, author: '김**', rating: 5, date: '2026-12-02', room: '디럭스', text: '체크인이 빠르고 객실이 정말 깨끗했어요. 창밖 풍경 덕분에 아침이 기다려졌어요.' },
  { id: `${seed}-r2`, author: 'J***', rating: 4, date: '2026-11-21', room: '스탠다드', text: '위치가 좋아서 이동이 편했어요. 방음은 조금 아쉬웠지만 가격 대비 만족해요.' },
  { id: `${seed}-r3`, author: '이**', rating: 5, date: '2026-11-08', room: '디럭스', text: '직원분들이 친절했고 조식 구성이 알찼어요. 다음에도 여기로 올 거예요.' },
]

const room = (id: string, name: string, beds: string, capacity: number, nightly: number, original: number, breakfast: boolean, freeCancelDays: number | null): StayRoom =>
  ({ id, name, beds, capacity, nightly, originalNightly: original, breakfast, freeCancelDays })

export const STAYS: readonly Stay[] = [
  {
    id: 'p-jeju-01', name: '협재 바다정원 호텔', placeId: 'jeju', region: '제주', area: '한림읍 협재리', kind: '호텔', rating: 4.8, reviewCount: 1284,
    images: [{ src: pic(16), alt: '잔잔한 바다와 해안선' }, ...INTERIOR], description: '협재 해변까지 걸어서 3분. 모든 객실에서 바다가 보이는 오션뷰 호텔이에요.',
    amenities: ['무료 Wi-Fi', '주차', '수영장', '조식', '바다 전망'], checkIn: '15:00', checkOut: '11:00',
    rooms: [room('dlx', '오션뷰 디럭스 더블', '더블 1', 2, 124000, 178000, false, 3), room('dlxb', '오션뷰 디럭스 더블 · 조식', '더블 1', 2, 149000, 198000, true, 3), room('fam', '패밀리 트윈', '더블 1 · 싱글 1', 3, 168000, 220000, false, null)],
    reviews: reviews('jeju'),
  },
  {
    id: 'p-busan-02', name: '해운대 라운지 스테이', placeId: 'busan', region: '부산', area: '해운대구 우동', kind: '호텔', rating: 4.5, reviewCount: 862,
    images: [{ src: pic(244), alt: '바다 위 나무 부두' }, ...INTERIOR], description: '해운대역 도보 5분, 바다와 시내를 모두 누리는 비즈니스 호텔이에요.',
    amenities: ['무료 Wi-Fi', '피트니스', '코인 세탁', '24시간 프런트'], checkIn: '15:00', checkOut: '11:00',
    rooms: [room('std', '스탠다드 트윈', '싱글 2', 2, 129000, 164000, false, 1), room('dlx', '디럭스 더블 · 시티뷰', '더블 1', 2, 146000, 176000, true, 1)],
    reviews: reviews('busan'),
  },
  {
    id: 'p-gangneung-03', name: '경포 솔숲 리조트', placeId: 'gangneung', region: '강릉', area: '경포 해변', kind: '리조트', rating: 4.7, reviewCount: 540,
    images: [{ src: pic(10), alt: '숲 너머로 보이는 바다' }, ...INTERIOR], description: '소나무 숲과 경포 해변 사이, 가족 여행에 좋은 스위트형 리조트예요.',
    amenities: ['주차', '키즈룸', '바비큐', '취사 가능'], checkIn: '15:00', checkOut: '11:00', onSiteFee: { label: '바비큐 그릴 이용료', amount: 30000 },
    rooms: [room('suite', '패밀리 스위트', '더블 1 · 싱글 2', 4, 156000, 195000, false, 5), room('dlx', '디럭스 온돌', '온돌', 3, 118000, 140000, false, 5)],
    reviews: reviews('gangneung'),
  },
  {
    id: 'p-osaka-04', name: '난바 리버사이드 호텔', placeId: 'osaka', region: '오사카', area: '주오구 난바', kind: '호텔', rating: 4.4, reviewCount: 2310,
    images: [{ src: pic(164), alt: '운하를 따라 늘어선 건물' }, ...INTERIOR], description: '도톤보리까지 걸어서 7분. 난바역과 연결된 시내 중심 호텔이에요.',
    amenities: ['무료 Wi-Fi', '대욕장', '짐 보관'], checkIn: '15:00', checkOut: '10:00', onSiteFee: { label: '오사카 숙박세(1인 1박)', amount: 3000 },
    rooms: [room('mod', '모더레이트 더블', '더블 1', 2, 95600, 113700, false, 2), room('twin', '스탠다드 트윈', '싱글 2', 2, 108000, 126000, false, 2)],
    reviews: reviews('osaka'),
  },
  {
    id: 'p-danang-05', name: '미케 비치 레지던스', placeId: 'danang', region: '다낭', area: '미케 해변', kind: '레지던스', rating: 4.6, reviewCount: 980,
    images: [{ src: pic(218), alt: '절벽 사이로 펼쳐진 바다' }, ...INTERIOR], description: '주방과 세탁기가 있는 레지던스. 미케 해변이 길 건너에 있어요.',
    amenities: ['수영장', '주방', '세탁기', '공항 픽업(유료)'], checkIn: '14:00', checkOut: '12:00',
    rooms: [room('1br', '원베드룸 오션', '킹 1', 2, 100500, 149500, true, 7), room('2br', '투베드룸 패밀리', '킹 1 · 싱글 2', 4, 168000, 230000, true, 7)],
    reviews: reviews('danang'),
  },
  {
    id: 'p-gyeongju-06', name: '황리단길 한옥 스테이', placeId: 'gyeongju', region: '경주', area: '황남동', kind: '한옥', rating: 4.9, reviewCount: 312,
    images: [{ src: pic(42), alt: '따뜻한 목재 인테리어' }, { src: pic(311), alt: '창호 너머로 빛이 드는 방' }, { src: pic(16), alt: '여행지 풍경' }],
    description: '마당이 있는 독채 한옥. 대릉원과 첨성대가 걸어서 10분이에요.', amenities: ['독채', '마당', '전통 다과'], checkIn: '16:00', checkOut: '11:00',
    rooms: [room('ondol', '온돌 독채', '온돌', 4, 176000, 198000, false, 7)],
    reviews: reviews('gyeongju'),
  },
  {
    id: 'p-sokcho-07', name: '속초 몽돌 펜션', placeId: 'sokcho', region: '속초', area: '영랑동', kind: '펜션', rating: 4.3, reviewCount: 205,
    images: [{ src: pic(13), alt: '몽돌 해변과 잔잔한 파도' }, ...INTERIOR], description: '몽돌 해변 앞 복층 펜션. 객실마다 개별 바비큐 테라스가 있어요.',
    amenities: ['바비큐', '주차', '취사 가능'], checkIn: '15:00', checkOut: '11:00', onSiteFee: { label: '바비큐 숯·그릴', amount: 20000 },
    rooms: [room('loft', '복층 오션', '더블 1 · 싱글 1', 4, 132000, 150000, false, 4)],
    reviews: reviews('sokcho'),
  },
  {
    id: 'p-yeosu-08', name: '여수 오션 빌라', placeId: 'yeosu', region: '여수', area: '돌산읍', kind: '리조트', rating: 4.6, reviewCount: 418,
    images: [{ src: pic(49), alt: '언덕 위 하얀 빌라 마을' }, ...INTERIOR], description: '돌산대교 야경이 보이는 인피니티 풀 빌라예요.',
    amenities: ['인피니티 풀', '주차', '조식'], checkIn: '15:00', checkOut: '11:00',
    rooms: [room('pool', '풀빌라 더블', '킹 1', 2, 215000, 260000, true, 3)],
    reviews: reviews('yeosu'),
  },
]

export function findStay(id: string): Stay | undefined {
  return STAYS.find((s) => s.id === id)
}

export function cheapestRoom(stay: Stay): StayRoom {
  return stay.rooms.reduce((a, b) => (b.nightly < a.nightly ? b : a))
}

export function staysIn(placeId: string | null): readonly Stay[] {
  return placeId ? STAYS.filter((s) => s.placeId === placeId) : STAYS
}
