// Mock of the future place-search API (regions for stays, airports via Duffel Places).

export interface Place {
  id: string
  name: string
  country: string
  domestic: boolean
  iata?: string // set only where an airport exists
}

export const PLACES: readonly Place[] = [
  { id: 'seoul', name: '서울/인천', country: '대한민국', domestic: true, iata: 'ICN' },
  { id: 'gimpo', name: '서울/김포', country: '대한민국', domestic: true, iata: 'GMP' },
  { id: 'busan', name: '부산', country: '대한민국', domestic: true, iata: 'PUS' },
  { id: 'jeju', name: '제주', country: '대한민국', domestic: true, iata: 'CJU' },
  { id: 'yeosu', name: '여수', country: '대한민국', domestic: true, iata: 'RSU' },
  { id: 'gangneung', name: '강릉', country: '대한민국', domestic: true },
  { id: 'sokcho', name: '속초', country: '대한민국', domestic: true },
  { id: 'gyeongju', name: '경주', country: '대한민국', domestic: true },
  { id: 'osaka', name: '오사카', country: '일본', domestic: false, iata: 'KIX' },
  { id: 'tokyo', name: '도쿄', country: '일본', domestic: false, iata: 'NRT' },
  { id: 'fukuoka', name: '후쿠오카', country: '일본', domestic: false, iata: 'FUK' },
  { id: 'danang', name: '다낭', country: '베트남', domestic: false, iata: 'DAD' },
  { id: 'bangkok', name: '방콕', country: '태국', domestic: false, iata: 'BKK' },
  { id: 'taipei', name: '타이베이', country: '대만', domestic: false, iata: 'TPE' },
  { id: 'paris', name: '파리', country: '프랑스', domestic: false, iata: 'CDG' },
]

// Mock station list (post KTX-SRT integration: Seoul and Suseo both searchable).
export const STATIONS: readonly Place[] = [
  { id: 'seoul-stn', name: '서울역', country: '대한민국', domestic: true },
  { id: 'suseo-stn', name: '수서역', country: '대한민국', domestic: true },
  { id: 'yongsan-stn', name: '용산역', country: '대한민국', domestic: true },
  { id: 'daejeon-stn', name: '대전역', country: '대한민국', domestic: true },
  { id: 'dongdaegu-stn', name: '동대구역', country: '대한민국', domestic: true },
  { id: 'busan-stn', name: '부산역', country: '대한민국', domestic: true },
  { id: 'gwangju-stn', name: '광주송정역', country: '대한민국', domestic: true },
  { id: 'gangneung-stn', name: '강릉역', country: '대한민국', domestic: true },
  { id: 'yeosu-stn', name: '여수엑스포역', country: '대한민국', domestic: true },
  { id: 'gyeongju-stn', name: '경주역', country: '대한민국', domestic: true },
]

export function findStation(name: string): Place | undefined {
  const key = name.trim()
  return key ? STATIONS.find((p) => p.name === key) : undefined
}

export function findPlace(name: string): Place | undefined {
  const key = name.trim()
  return key ? PLACES.find((p) => p.name === key) : undefined
}

/** Autocomplete source per product type. */
export function placesFor(type: 'stay' | 'flight' | 'train' | 'package'): readonly Place[] {
  if (type === 'train') return STATIONS
  return type === 'stay' ? PLACES : PLACES.filter((p) => p.iata)
}

/** Resolves a typed name against the right list for the product type. */
export function resolvePlace(type: 'stay' | 'flight' | 'train' | 'package', name: string): Place | undefined {
  return type === 'train' ? findStation(name) : findPlace(name)
}

export function placeById(id: string): Place | undefined {
  return PLACES.find((p) => p.id === id) ?? STATIONS.find((p) => p.id === id)
}

export function placeByIata(code: string): Place | undefined {
  return PLACES.find((p) => p.iata === code)
}
