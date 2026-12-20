import { CABIN_CLASSES, TRIP_TYPES, type SearchDraft } from './types'

// Only where/when/how many: no names or contact details are ever stored on the device.
const KEY = 'o2o.recentSearches.v1'
export const MAX_RECENT = 5

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 9

// localStorage is user-editable: accept only well-formed entries.
function isDraft(v: unknown): v is SearchDraft {
  if (typeof v !== 'object' || v === null) return false
  const d = v as Record<string, unknown>
  const g = d.guests as Record<string, unknown> | null
  return (
    TRIP_TYPES.includes(d.type as SearchDraft['type']) &&
    CABIN_CLASSES.includes(d.cabin as SearchDraft['cabin']) &&
    ['origin', 'destination', 'startDate', 'endDate'].every((k) => typeof d[k] === 'string' && (d[k] as string).length <= 40) &&
    typeof d.roundTrip === 'boolean' &&
    typeof g === 'object' && g !== null &&
    ['rooms', 'adults', 'children', 'infants'].every((k) => isCount(g[k]))
  )
}

const sameSearch = (a: SearchDraft, b: SearchDraft): boolean => JSON.stringify(a) === JSON.stringify(b)

export function loadRecent(storage: StorageLike): SearchDraft[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isDraft).slice(0, MAX_RECENT) : []
  } catch {
    return [] // corrupted entry: behave as if there were no history
  }
}

function write(storage: StorageLike, list: SearchDraft[]): void {
  storage.setItem(KEY, JSON.stringify(list))
}

export function saveRecent(storage: StorageLike, draft: SearchDraft): void {
  const rest = loadRecent(storage).filter((r) => !sameSearch(r, draft))
  write(storage, [draft, ...rest].slice(0, MAX_RECENT))
}

export function removeRecent(storage: StorageLike, draft: SearchDraft): void {
  write(storage, loadRecent(storage).filter((r) => !sameSearch(r, draft)))
}

export function clearRecent(storage: StorageLike): void {
  storage.removeItem(KEY)
}
