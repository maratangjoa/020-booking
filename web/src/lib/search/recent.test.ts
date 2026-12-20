import { beforeEach, describe, expect, it } from 'vitest'
import { clearRecent, loadRecent, MAX_RECENT, removeRecent, saveRecent } from './recent'
import { DEFAULT_DRAFT, type SearchDraft } from './types'

class MemoryStorage {
  private data = new Map<string, string>()
  getItem(k: string) { return this.data.get(k) ?? null }
  setItem(k: string, v: string) { this.data.set(k, v) }
  removeItem(k: string) { this.data.delete(k) }
}

const search = (destination: string): SearchDraft => ({
  ...DEFAULT_DRAFT, type: 'stay', destination, startDate: '2026-12-24', endDate: '2026-12-26',
})

describe('recent searches', () => {
  let storage: MemoryStorage
  beforeEach(() => { storage = new MemoryStorage() })

  it('starts empty', () => {
    expect(loadRecent(storage)).toEqual([])
  })

  it('keeps the newest first and drops duplicates', () => {
    saveRecent(storage, search('제주'))
    saveRecent(storage, search('부산'))
    saveRecent(storage, search('제주'))
    expect(loadRecent(storage).map((r) => r.destination)).toEqual(['제주', '부산'])
  })

  it(`keeps at most ${MAX_RECENT}`, () => {
    ;['제주', '부산', '강릉', '여수', '속초', '경주'].forEach((d) => saveRecent(storage, search(d)))
    const recent = loadRecent(storage)
    expect(recent).toHaveLength(MAX_RECENT)
    expect(recent[0].destination).toBe('경주')
  })

  it('ignores corrupted or tampered storage', () => {
    storage.setItem('o2o.recentSearches.v1', '{not json')
    expect(loadRecent(storage)).toEqual([])
    storage.setItem('o2o.recentSearches.v1', JSON.stringify([{ type: 'stay', destination: 42 }, 'x', null]))
    expect(loadRecent(storage)).toEqual([])
  })

  it('removes one entry and clears all', () => {
    saveRecent(storage, search('제주'))
    saveRecent(storage, search('부산'))
    removeRecent(storage, loadRecent(storage)[0])
    expect(loadRecent(storage).map((r) => r.destination)).toEqual(['제주'])
    clearRecent(storage)
    expect(loadRecent(storage)).toEqual([])
  })
})
