import { describe, expect, it } from 'vitest'
import { firstSlip, marks, type Attempt } from '../src/comparison'
import { graphOf } from '../src/lessons/taps'
import { walkPasses } from '../src/lessons/pulse'
import { barPasses } from '../src/lessons/rhythm'
import { scoreTaps } from '../src/scoring'
import { said } from './lesson'

// Taps are in beats from the first step.
function attempt(onsets: number[], taps: number[], { beats = 4, first = 0, start = 5000, beat = 750 } = {}): Attempt {
  const score = scoreTaps(onsets.map(step => start + step * beat), taps.map(tap => start + tap * beat), beat, 0)
  return { beat, beats, first, onsets, start, taps: taps.map(tap => ({ at: tap * beat, sound: 'click' })), score }
}
const shown = (...args: Parameters<typeof attempt>) =>
  marks(attempt(...args)).map(({ kind, at, step }) => [kind, Math.round(at * 100) / 100, step])

describe('marks', () => {
  it.each<[string, number[], number[], (string | number)[][]]>([
    ['on time at its real place', [0], [.1], [['on time', .1, 0]]],
    ['early', [1], [.7], [['early', .7, 1]]],
    ['late', [1], [1.3], [['late', 1.3, 1]]],
    ['missed', [0, 1], [0], [['on time', 0, 0], ['missed', 1, 1]]],
    ['a double tap', [0], [0, .3], [['on time', 0, 0], ['extra', .3, 0]]],
    ['a tap on a rest', [0, 2], [0, 1, 2], [['on time', 0, 0], ['extra', 1, 1], ['on time', 2, 2]]],
    ['no taps', [0, 3], [], [['missed', 0, 0], ['missed', 3, 3]]],
    ['the closest of two taps', [1], [.6, 1.2], [['extra', .6, 1], ['late', 1.2, 1]]],
    ['a tap past the last step', [3], [3.6], [['late', 3.6, 3]]],
    ['a tap before the first step', [0], [-.5], [['early', -.5, 0]]],
    ['several mistakes in one bar', [0, 2, 3], [.3, 1, 2], [['late', .3, 0], ['extra', 1, 1], ['on time', 2, 2], ['missed', 3, 3]]],
  ])('labels %s', (_, onsets, taps, expected) => {
    expect(shown(onsets, taps)).toEqual(expected)
  })

  it('keeps the step numbers of a two-step take', () => {
    expect(shown([0, 1], [0], { beats: 2, first: 2 })).toEqual([['on time', 2, 2], ['missed', 3, 3]])
  })

  it('gives no marks without a score', () => {
    expect(marks({ ...attempt([0], [0]), score: undefined })).toEqual([])
  })

  // Every bar against every set of up to four taps, a third of a step apart and off the grid.
  it('agrees with the pass rules and with the mistake firstSlip names', () => {
    const places = [-.4, 0, .3, .7, 1.1, 1.4, 1.8, 2, 2.3, 2.6, 3, 3.3, 3.6]
    const sets = (from: number, left: number): number[][] => [[], ...left ? places.slice(from).flatMap((place, i) =>
      sets(from + i + 1, left - 1).map(rest => [place, ...rest])) : []]
    let checked = 0
    for (let bits = 1; bits < 16; bits++) {
      const onsets = [0, 1, 2, 3].filter(step => bits & 1 << step)
      for (const taps of sets(0, 4)) {
        const one = attempt(onsets, taps)
        const all = marks(one)
        const count = (...kinds: string[]) => all.filter(({ kind }) => kinds.includes(kind)).length
        const wrong = count('early', 'late', 'extra')
        const context = JSON.stringify({ onsets, taps })
        expect(all.length - count('missed'), context).toBe(taps.length)
        expect(count('on time', 'early', 'late', 'missed'), context).toBe(onsets.length)
        expect(barPasses(one), context).toBe(!wrong && !count('missed'))
        expect(walkPasses(one), context).toBe(!count('extra') && wrong + count('missed') <= 1)
        const slip = firstSlip(one)
        if (!slip) expect(all.every(({ kind }) => kind === 'on time'), context).toBe(true)
        // A drift is named where it begins, which can be a step still on time.
        else if (slip.kind !== 'drift') {
          const kind = { none: 'missed', missing: 'missed', extra: 'extra', double: 'extra', displaced: slip.early ? 'early' : 'late' }[slip.kind]
          expect(all.some(mark => mark.kind === kind && mark.step === slip.step), context).toBe(true)
        } else expect(count('early', 'late'), context).toBeGreaterThan(0)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(10_000)
  })
})

describe('graph', () => {
  it('names every mark in words', () => {
    expect(said(graphOf(attempt([0, 2, 3], [.3, 1, 2]), true, () => 'Normal take'))).toMatchObject({
      heading: 'Normal take', note: undefined, onsets: [0, 2, 3],
      text: 'Expected taps on steps 1, 3 and 4. Step 1 late. Extra tap near step 2. Step 3 on time. Step 4 missed.',
    })
  })

  it('describes a half that is all rests', () => {
    expect(said(graphOf(attempt([], [1], { beats: 2, first: 2 }), true)).text).toBe('No expected taps. Extra tap near step 4.')
  })

  it('keeps unscored taps neutral and says when the device may shift them', () => {
    const entered = said(graphOf(attempt([0, 1], [0, 1.4], { beats: 2, first: 2 }), false))
    expect(entered.marks.map(({ kind }) => kind)).toEqual(['tap', 'tap'])
    expect(entered.text).toBe('Expected taps on steps 3 and 4. Your tap near step 3. Your tap near step 4.')
    expect(entered.note).toBeUndefined()
    const raw = said(graphOf({ ...attempt([0], []), score: undefined }, false))
    expect(raw).toMatchObject({ note: 'Your device may shift these places.', text: 'Expected tap on step 1. No taps.' })
  })
})
