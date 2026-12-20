export interface TravelEvent {
  id: string
  eyebrow: string
  title: string
  description: string
  period: string
  /** Semantic tone, mapped to colours by each design direction. */
  tone: 'sea' | 'sun' | 'night'
}

export const EVENTS: readonly TravelEvent[] = [
  { id: 'ev-winter', eyebrow: '겨울 특가', title: '제주·강릉 숙소 최대 30% 할인', description: '12월 체크인 국내 숙소, 세금 포함 최종가로 비교하세요.', period: '12. 1. – 12. 31.', tone: 'sea' },
  { id: 'ev-package', eyebrow: '숙소+항공', title: '함께 예약하면 1박 더', description: '오사카·후쿠오카 패키지 3박 이상 예약 시 1박 무료.', period: '~ 1. 15.', tone: 'sun' },
  { id: 'ev-newyear', eyebrow: '새해 첫 여행', title: '1월 출발 항공권 쿠폰팩', description: '국제선 왕복 최대 5만 원 할인 쿠폰을 받아 두세요.', period: '12. 20. – 1. 10.', tone: 'night' },
]

export const POPULAR = ['제주', '부산', '강릉', '오사카', '도쿄', '다낭'] as const
