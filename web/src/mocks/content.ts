export interface Promo {
  id: string
  eyebrow: string
  title: string
  description: string
  period: string
  tone: 'blue' | 'mint' | 'peach'
  href: string
  image: string
}

const photo = (id: number, w = 960, h = 640) => `https://picsum.photos/id/${id}/${w}/${h}`

export const PROMOS: readonly Promo[] = [
  { id: 'ev-winter', eyebrow: '겨울 특가', title: '제주·강릉 숙소\n최대 30% 할인', description: '12월 체크인 국내 숙소, 세금 포함 최종가로 비교하세요.', period: '12. 1. – 12. 31.', tone: 'blue', href: '/search/stay?destination=jeju', image: photo(1036, 1600, 900) },
  { id: 'ev-package', eyebrow: '숙소+항공', title: '함께 예약하면\n5% 더 할인', description: '오사카·다낭 패키지는 항공과 숙소를 한 번에 결제해요.', period: '~ 1. 15.', tone: 'peach', href: '/search/package', image: photo(1067, 1600, 900) },
  { id: 'ev-rail', eyebrow: '기차 여행', title: 'KTX 타고\n강릉 당일치기', description: '기차표 예약 고객에게 강릉 카페 쿠폰을 드려요.', period: '12. 20. – 1. 10.', tone: 'mint', href: '/search/train?to=gangneung-stn', image: photo(233, 1600, 900) },
]

export const POPULAR_PLACES = [
  { placeId: 'jeju', name: '제주', note: '숙소 152곳', image: photo(1050, 480, 600) },
  { placeId: 'busan', name: '부산', note: '숙소 98곳', image: photo(211, 480, 600) },
  { placeId: 'gangneung', name: '강릉', note: '숙소 64곳', image: photo(421, 480, 600) },
  { placeId: 'osaka', name: '오사카', note: '항공+숙소', image: photo(274, 480, 600) },
  { placeId: 'danang', name: '다낭', note: '항공+숙소', image: photo(1057, 480, 600) },
  { placeId: 'gyeongju', name: '경주', note: '한옥 인기', image: photo(142, 480, 600) },
] as const

export const POPULAR_ROUTES = [
  { label: '김포 → 제주', href: '/search/flight?from=GMP&to=CJU' },
  { label: '서울역 → 부산역', href: '/search/train?from=seoul-stn&to=busan-stn' },
  { label: '인천 → 오사카', href: '/search/flight?from=ICN&to=KIX' },
] as const

export const FAQ = [
  { q: '예약을 취소하면 언제 환불되나요?', a: '카드 결제는 취소 접수 후 영업일 기준 3~7일 안에 카드사를 통해 환불돼요. 적립금은 무료 취소 기간 안이라면 바로 돌려드려요.' },
  { q: '비회원으로 예약할 수 있나요?', a: '검색과 상품 확인은 로그인 없이 할 수 있어요. 예약과 결제는 카카오·네이버·Google 계정으로 로그인한 뒤 진행해요.' },
  { q: '표시된 가격에 세금이 포함되어 있나요?', a: '네. 모든 가격은 세금과 수수료를 포함한 최종 결제 금액이에요. 현장에서 내는 요금이 있다면 따로 표시해요.' },
  { q: '이메일이 같은 다른 소셜 계정으로 로그인하면 합쳐지나요?', a: '보안을 위해 자동으로 합치지 않아요. 마이 > 로그인 계정에서 기존 계정 인증 후 직접 연결할 수 있어요.' },
  { q: '만 14세 미만도 가입할 수 있나요?', a: '현재는 만 14세 이상만 가입할 수 있어요. 보호자 동의 절차는 준비 중이에요.' },
] as const

export const NOTICES = [
  { id: 'n3', date: '2026-12-10', title: '연말 고객센터 운영 시간 안내' },
  { id: 'n2', date: '2026-12-01', title: '개인정보 처리방침 개정 안내 (12월 31일 시행)' },
  { id: 'n1', date: '2026-11-15', title: '기차 예매 서비스 시작 안내' },
] as const
