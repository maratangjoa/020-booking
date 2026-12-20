import { afterEach, describe, expect, it } from 'vitest'
import { createLocalStore } from './localStore'
import { installFakeWindow } from './testWindow'

const isNums = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => typeof x === 'number')
let env: ReturnType<typeof installFakeWindow>
afterEach(() => env.uninstall())

describe('createLocalStore', () => {
  it('returns the fallback when nothing is stored', () => {
    env = installFakeWindow()
    expect(createLocalStore('k', [1], isNums).get()).toEqual([1])
  })
  it('persists values and supports updater functions', () => {
    env = installFakeWindow()
    const s = createLocalStore('k', [] as number[], isNums)
    s.set([1])
    s.set((prev) => [...prev, 2])
    expect(s.get()).toEqual([1, 2])
    expect(env.data.get('k')).toBe('[1,2]')
  })
  it('ignores corrupted JSON and wrongly shaped data', () => {
    env = installFakeWindow()
    env.data.set('a', '{not json')
    env.data.set('b', '{"x":1}')
    expect(createLocalStore('a', [9], isNums).get()).toEqual([9])
    expect(createLocalStore('b', [9], isNums).get()).toEqual([9])
  })
  it('keeps the in-memory value when storage refuses writes', () => {
    env = installFakeWindow({ throwOnSet: true })
    const s = createLocalStore('k', [] as number[], isNums)
    s.set([3])
    expect(s.get()).toEqual([3])
  })
})
