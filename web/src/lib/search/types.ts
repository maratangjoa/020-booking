export type TripType = 'stay' | 'flight' | 'train' | 'package'
export type CabinClass = 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS' | 'FIRST'
export type FieldName = 'origin' | 'destination' | 'startDate' | 'endDate' | 'guests'
export type SearchErrors = Partial<Record<FieldName, string>>

export interface Guests {
  rooms: number
  adults: number
  children: number
  infants: number
}

/** What the user typed. origin/destination hold display names; ids are resolved when searching. */
export interface SearchDraft {
  type: TripType
  origin: string
  destination: string
  startDate: string // YYYY-MM-DD: check-in or departure
  endDate: string // YYYY-MM-DD: check-out or return ('' for one-way)
  roundTrip: boolean
  cabin: CabinClass
  guests: Guests
}

export const DEFAULT_DRAFT: SearchDraft = {
  type: 'stay',
  origin: '',
  destination: '',
  startDate: '',
  endDate: '',
  roundTrip: true,
  cabin: 'ECONOMY',
  guests: { rooms: 1, adults: 2, children: 0, infants: 0 },
}

export const LIMITS = {
  maxNights: 30,
  maxDaysAhead: 365,
  maxRooms: 9,
  maxPassengers: 9,
} as const

export const TRIP_TYPES: readonly TripType[] = ['stay', 'flight', 'train', 'package']
export const CABIN_CLASSES: readonly CabinClass[] = ['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST']

export function needsOrigin(type: TripType): boolean {
  return type !== 'stay'
}

export function needsEndDate(draft: Pick<SearchDraft, 'type' | 'roundTrip'>): boolean {
  if (draft.type === 'train') return false // trains are booked one leg at a time
  return draft.type !== 'flight' || draft.roundTrip
}
