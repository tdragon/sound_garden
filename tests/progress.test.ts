import { describe, expect, it } from 'vitest'
import { Assessment } from '../src/lessons/assessment'
import { key, Store } from '../src/progress'

function memory() {
  const items = new Map<string, string>()
  return {
    items,
    getItem: (name: string) => items.get(name) ?? null,
    setItem: (name: string, value: string) => { items.set(name, value) },
  }
}

describe('store', () => {
  it('returns every part on the next visit and starts empty without one', () => {
    const storage = memory()
    const store = new Store(() => storage)
    expect(store.get('birds')).toBeUndefined()
    store.set('birds', { used: ['bird-1'], trials: [], mastered: false })
    store.set('vibration', true)
    store.set('place', 'Stage 2')
    const next = new Store(() => storage)
    expect(next.get('birds')).toEqual({ used: ['bird-1'], trials: [], mastered: false })
    expect([next.get('vibration'), next.get('place')]).toEqual([true, 'Stage 2'])
    storage.items.clear()
    expect(new Store(() => storage).get('vibration')).toBeUndefined()
  })

  it('keeps what another tab saved in a different part', () => {
    const storage = memory()
    const [one, two] = [new Store(() => storage), new Store(() => storage)]
    one.set('pulse', { used: ['walk-72'], trials: [], mastered: false })
    two.set('vibration', true)
    expect(JSON.parse(storage.items.get(key)!)).toEqual({ pulse: { used: ['walk-72'], trials: [], mastered: false }, vibration: true })
  })

  it('keeps progress for the visit when the browser blocks storage', () => {
    const store = new Store(() => { throw new Error('blocked') })
    store.set('place', 'Mix')
    expect(store.get('place')).toBe('Mix')
  })
})

it('continues an unfinished set, never scores the unanswered item and keeps reviewed examples out', () => {
  const set = new Assessment(4, 3)
  set.begin('walk-72')
  set.finish(true)
  set.begin('walk-90')
  set.use('walk-81')
  const saved = JSON.parse(JSON.stringify(set.snapshot()))
  const next = new Assessment(4, 3, saved)
  expect(next.snapshot().trials).toHaveLength(1)
  expect(next.remaining).toBe(3)
  for (const id of ['walk-90', 'walk-81']) {
    next.begin(id)
    expect(next.finish(true).independent).toBe(false)
  }
  for (const id of ['walk-75', 'walk-85']) {
    next.begin(id)
    next.finish(true)
  }
  expect(next.mastered).toBe(false)
  next.begin('walk-95')
  next.finish(true)
  expect(new Assessment(4, 3, next.snapshot()).mastered).toBe(true)
})
