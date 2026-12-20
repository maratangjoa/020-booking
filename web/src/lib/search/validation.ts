import { addDays, daysBetween, isIsoDate } from '@/lib/dates'
import { resolvePlace } from '@/mocks/places'
import { messages } from '@/i18n/ko'
import { LIMITS, needsEndDate, needsOrigin, type SearchDraft, type SearchErrors } from './types'

const m = messages.search.errors

function validatePlaces(d: SearchDraft): SearchErrors {
  const errors: SearchErrors = {}
  const needsAirport = d.type === 'flight' || d.type === 'package'
  const dest = resolvePlace(d.type, d.destination)
  if (!d.destination.trim()) errors.destination = m.destinationRequired
  else if (!dest) errors.destination = m.pickFromList
  else if (needsAirport && !dest.iata) errors.destination = m.noAirport

  if (!needsOrigin(d.type)) return errors
  const origin = resolvePlace(d.type, d.origin)
  if (!d.origin.trim()) errors.origin = m.originRequired
  else if (!origin || (needsAirport && !origin.iata)) errors.origin = m.pickFromList
  else if (dest && origin.id === dest.id) errors.destination = m.sameAsOrigin
  return errors
}

function validateEndDate(d: SearchDraft, lastDay: string, startValid: boolean): string | undefined {
  if (!isIsoDate(d.endDate)) return m.endRequired
  if (d.endDate > lastDay) return m.tooFarAhead
  if (!startValid) return undefined
  const days = daysBetween(d.startDate, d.endDate)
  if (d.type === 'flight') return days < 0 ? m.returnBeforeDeparture : undefined
  if (days < 1) return m.checkoutAfterCheckin
  return days > LIMITS.maxNights ? m.maxNights : undefined
}

function validateDates(d: SearchDraft, today: string): SearchErrors {
  const errors: SearchErrors = {}
  const lastDay = addDays(today, LIMITS.maxDaysAhead)
  if (!isIsoDate(d.startDate)) errors.startDate = m.startRequired
  else if (d.startDate < today) errors.startDate = m.startInPast
  else if (d.startDate > lastDay) errors.startDate = m.tooFarAhead

  if (!needsEndDate(d)) return errors
  const end = validateEndDate(d, lastDay, !errors.startDate)
  return end ? { ...errors, endDate: end } : errors
}

function validateGuests(d: SearchDraft): string | undefined {
  const { rooms, adults, children, infants } = d.guests
  if (adults < 1) return m.adultRequired
  if (d.type === 'stay') {
    if (rooms < 1 || rooms > LIMITS.maxRooms) return m.maxRooms
    return rooms > adults ? m.roomsOverAdults : undefined
  }
  if (adults + children + infants > LIMITS.maxPassengers) return m.maxPassengers
  return infants > adults ? m.infantsOverAdults : undefined
}

/** Returns one message per invalid field; an empty object means the search can start. */
export function validateSearch(draft: SearchDraft, today: string): SearchErrors {
  const guests = validateGuests(draft)
  return {
    ...validatePlaces(draft),
    ...validateDates(draft, today),
    ...(guests ? { guests } : {}),
  }
}
