// Stay search and detail from the api (docs/10 A4). Amounts are VAT-included KRW, exactly as the api computed them.
import { api, type ApiResult } from './api'
import { isAllowedImage } from './imageHosts'

export interface StayImage { url: string; alt: string }
export interface OnsiteFee { label: string; amount: number }

/** NIGHT_FROM: lowest one-night price in the next 30 days (no dates). STAY_TOTAL: the chosen nights × rooms. */
export interface StayPrice {
  basis: 'NIGHT_FROM' | 'STAY_TOTAL'
  amount: number
  compareAmount: number | null
  nights: number
  rooms: number
  roomName: string
}

export interface StaySummary {
  id: string
  name: string
  kind: string
  regionId: string
  regionName: string
  area: string | null
  image: StayImage | null
  rating: number | null
  reviewCount: number
  price: StayPrice | null
  freeCancel: boolean
  breakfast: boolean
  onsiteFees: OnsiteFee[]
}

export interface StayPage { items: StaySummary[]; total: number; page: number; size: number }

export interface RoomTypeInfo { id: string; name: string; beds: string; baseOccupancy: number; maxOccupancy: number }

export interface StayDetail {
  id: string
  name: string
  kind: string
  regionId: string
  regionName: string
  area: string | null
  address: string
  description: string
  amenities: string[]
  images: StayImage[]
  checkIn: string
  checkOut: string
  onsiteFees: OnsiteFee[]
  rating: number | null
  reviewCount: number
  rooms: RoomTypeInfo[]
}

export interface StayOffer {
  roomTypeId: string
  ratePlanId: string
  roomName: string
  planName: string
  beds: string
  maxOccupancy: number
  breakfast: boolean
  refundable: boolean
  /** Free cancellation until this many days before check-in; null = no free window. */
  freeCancelDays: number | null
  /** Nights the check-in night's rate requires. */
  minStay: number
  available: boolean
  unavailableReason: 'SOLD_OUT' | 'OCCUPANCY' | 'MIN_STAY' | null
  total: number | null
  compareTotal: number | null
}

const KIND_LABEL: Record<string, string> = {
  HOTEL: '호텔', RESORT: '리조트', PENSION: '펜션', MOTEL: '모텔', GUESTHOUSE: '게스트하우스', HANOK: '한옥',
}

export function kindLabel(kind: string): string {
  return KIND_LABEL[kind] ?? '숙소'
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Stay ids are UUIDs; anything else (e.g. ids saved before the api existed) is dropped instead of sent. */
export function isStayId(id: string): boolean {
  return UUID.test(id)
}

export interface StayQuery {
  region?: string | null
  checkIn: string
  checkOut: string
  rooms: number
  adults: number
  children: number
  freeCancel?: boolean
  breakfast?: boolean
  sort?: 'recommended' | 'price'
  page?: number
}

function stayParams(q: Pick<StayQuery, 'checkIn' | 'checkOut' | 'rooms' | 'adults' | 'children'>): URLSearchParams {
  return new URLSearchParams({ checkIn: q.checkIn, checkOut: q.checkOut, rooms: String(q.rooms), adults: String(q.adults), children: String(q.children) })
}

export function searchStays(q: StayQuery): Promise<ApiResult<StayPage>> {
  const p = stayParams(q)
  if (q.region) p.set('region', q.region)
  if (q.freeCancel) p.set('freeCancel', '1')
  if (q.breakfast) p.set('breakfast', '1')
  if (q.sort === 'price') p.set('sort', 'price')
  if (q.page && q.page > 1) p.set('page', String(q.page))
  return api(`/api/stays/search?${p}`)
}

export interface ListQuery { region?: string | null; ids?: string[]; domestic?: boolean; size?: number; freeCancel?: boolean; breakfast?: boolean }

export function listStays(q: ListQuery): Promise<ApiResult<StaySummary[]>> {
  const p = new URLSearchParams()
  if (q.region) p.set('region', q.region)
  if (q.ids) p.set('ids', q.ids.filter(isStayId).join(','))
  if (q.domestic !== undefined) p.set('domestic', String(q.domestic))
  if (q.size) p.set('size', String(q.size))
  if (q.freeCancel) p.set('freeCancel', '1')
  if (q.breakfast) p.set('breakfast', '1')
  return api(`/api/stays?${p}`)
}

/** The api takes at most this many ids per call (StayLimits.MAX_IDS). */
export const MAX_IDS_PER_CALL = 50

/** Saved stays (wishlist, recently viewed) in the order given, fetched 50 ids at a time; unknown ids drop out. */
export async function staysByIds(ids: string[]): Promise<ApiResult<StaySummary[]>> {
  const valid = [...new Set(ids.filter(isStayId))]
  const chunks = Array.from({ length: Math.ceil(valid.length / MAX_IDS_PER_CALL) }, (_, i) => valid.slice(i * MAX_IDS_PER_CALL, (i + 1) * MAX_IDS_PER_CALL))
  const results = await Promise.all(chunks.map((chunk) => listStays({ ids: chunk })))
  const failed = results.find((r) => !r.ok)
  if (failed) return failed
  const byId = new Map(results.flatMap((r) => (r.ok ? r.data : [])).map((st) => [st.id, st]))
  return { ok: true, data: valid.flatMap((id) => byId.get(id) ?? []) }
}

/** Partner image urls the site can render (next/image allows only these hosts); others are dropped, not crashed on. */
export function shownImages(images: StayImage[]): StayImage[] {
  return images.filter((img) => isAllowedImage(img.url))
}

export function getStay(id: string): Promise<ApiResult<StayDetail>> {
  return api(`/api/stays/${encodeURIComponent(id)}`)
}

export function getOffers(id: string, q: Pick<StayQuery, 'checkIn' | 'checkOut' | 'rooms' | 'adults' | 'children'>): Promise<ApiResult<StayOffer[]>> {
  return api(`/api/stays/${encodeURIComponent(id)}/offers?${stayParams(q)}`)
}
