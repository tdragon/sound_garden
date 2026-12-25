import { afterEach, describe, expect, it, vi } from 'vitest'
import { sideBySide, type Attempt } from '../src/comparison'
import { firstPattern, freshPattern, openingPattern, patterns } from '../src/lessons/examples'
import type { Progress } from '../src/lessons/assessment'
import { barPasses, barText, onsetsOf, RhythmLesson } from '../src/lessons/rhythm'
import { scoreTaps } from '../src/scoring'
import { at, said, setup } from './lesson'

function attempt(onsets: number[], taps: number[], beat = 750): Attempt {
  return {
    beat, beats: 4, first: 0, onsets, start: 0,
    taps: taps.map(at => ({ at, sound: 'click' })), score: scoreTaps(onsets.map(i => i * beat), taps, beat, 0),
  }
}

function lesson(correction?: number, progress?: Progress) {
  const run = setup(correction)
  return { ...run, rhythm: new RhythmLesson(run.garden, run.host, run.interruption, run.save, progress) }
}

const bar = (hits: readonly boolean[], start: number, beat: number) => onsetsOf(hits).map(step => start + step * beat)
const naming = 'That arrangement is a rhythm. The silent step is a rest.'
const transfer = 12 * 750 + 4 * 600

// Skip the teaching pattern so every item can be scored.
const assessed = () => lesson(undefined, { used: [firstPattern.id!], trials: [] })
function current(run: ReturnType<typeof lesson>) {
  return [...run.state.progress!.used.at(-1)!.slice(7, 11)].map(step => step === '1')
}
function both(run: ReturnType<typeof lesson>, late = 0) {
  const hits = current(run)
  return [...bar(hits, 6000, 750), ...bar(hits, transfer, 600).map(time => time + late)]
}

describe('rest examples', () => {
  it('keeps the opening rest on step three and the Stage 3 rest on step two', () => {
    expect(onsetsOf(openingPattern.hits)).toEqual([0,1,3])
    expect(onsetsOf(firstPattern.hits)).toEqual([0,2,3])
    const run = lesson()
    run.rhythm.open()
    expect(at(run.play([6000,6750,8250]), 'knock')).toEqual([0,750,2250])
    run.rhythm.stage()
    expect(at(run.play([], 6000), 'knock')).toEqual([0,1500,2250])
  })

  it('counts four soft steps in, records the echo and names the rest only afterwards', () => {
    const run = lesson()
    run.rhythm.open()
    const heard = run.play([6000,6750,8250])
    const steps = heard.filter(cue => cue.sound === 'step')
    expect(steps.map(cue => cue.at)).toEqual(Array.from({ length: 12 }, (_, i) => i * 750))
    expect(steps.every(cue => cue.gain! < .5)).toBe(true)
    expect(run.captions.join()).not.toMatch(/rest/)
    expect(run.state.result).toMatchObject({ text: expect.stringContaining("step three. That's a rest."), hop: true, next: 'Concert' })
    expect(run.state.progress).toBeUndefined()
  })
})

describe('opening echo without taps', () => {
  it.each([['with', 0], ['without', undefined]] as const)('asks for a tap and does not name the rest %s trusted timing', (_, correction) => {
    const run = lesson()
    run.state.correction = correction
    run.rhythm.open()
    run.play()
    run.play()
    expect(run.state.result).toMatchObject({ text: 'Tap the stump after the count-in.', next: 'Concert', onward: undefined })
    run.rhythm.tryAgain()
    run.play([6000])
    run.play()
    expect(run.state.result.text).toContain('That gap is a rest.')
  })
})

describe('the teaching bar', () => {
  // Opens Stage 3 from the saved progress, as a reload does, and returns the bar it models.
  function reloaded(run: ReturnType<typeof lesson>) {
    const next = lesson(0, JSON.parse(JSON.stringify(run.state.progress)))
    next.rhythm.stage()
    return at(next.play([], 3000), 'knock')
  }
  const teaching = bar(firstPattern.hits, 0, 750)

  it('comes back after a reload or a master mute before its answer', () => {
    const run = lesson()
    run.rhythm.stage()
    run.play([], 15_000)
    expect(run.state.progress!.used).toEqual([])
    expect(reloaded(run)).toEqual(teaching)
    run.interruption.complete()
    run.rhythm.stage()
    expect(at(run.play([], 3000), 'knock')).toEqual(teaching)
  })

  const taps = [...bar(firstPattern.hits, 6000, 750), ...bar(firstPattern.hits, transfer + 3000, 600)]
  it.each<[string, number | undefined, (run: ReturnType<typeof lesson>) => void]>([
    ['passed', 0, run => { run.play(taps) }],
    ['missed', 0, run => { run.play() }],
    ['guided', 0, run => {
      run.rhythm.assist()
      run.play()
    }],
    ['unscored', undefined, run => { run.play(taps) }],
    ['unscored without taps', undefined, run => { run.play() }],
    ['untimed', 0, run => {
      run.rhythm.stepwise()
      run.play()
      expect(reloaded(run)).toEqual(teaching)
      run.state.enter!([true, true, true, true])
    }],
  ])('is used once its round is %s', (_, correction, answer) => {
    const run = lesson()
    run.state.correction = correction
    run.rhythm.stage()
    answer(run)
    expect(run.state.progress!.used).toEqual([firstPattern.id])
    expect(reloaded(run)).not.toEqual(teaching)
    run.rhythm.stage()
    expect(run.state.progress!.used).toHaveLength(2)
  })

  it('leaves every other bar used from the start of its round', () => {
    const run = assessed()
    run.rhythm.stage()
    expect(run.state.progress!.used).toHaveLength(2)
  })
})

describe('comparison', () => {
  it('plays the opening model and attempt at half speed around an empty bar', () => {
    const run = lesson(140)
    run.rhythm.open()
    run.play([6040,6700,7500,8250].map(time => time + 140))
    const heard = run.play()
    expect(run.captions).toContain('Listen to your taps.')
    expect(at(heard, 'step')).toEqual([0,1500,3000,4500, 12000,13500,15000,16500])
    expect(at(heard, 'knock')).toEqual([0,1500,4500])
    expect(at(heard, 'click')).toEqual([12080,13400,15000,16500])
    expect(run.state.verdict).toBe('Not quite')
    expect(run.played).toEqual(['Woodpecker'])
    expect(run.state.result.text).toBe('I waited on the third step. Try leaving it empty. That gap is a rest.')
    expect(run.state.result).toMatchObject({ next: 'Concert', onward: undefined })
  })

  it('keeps early, late, extra and missing taps where they were at either tempo', () => {
    for (const beat of [750, 600]) {
      const taps = [-60, beat + 200, 2.5 * beat]
      const { cues } = sideBySide(attempt([0,1,3], taps, beat), beat * 2, 0, () => {})
      expect(at(cues, 'click')).toEqual(taps.map(tap => 8 * beat + tap * 2))
    }
  })

  it('explains the earliest single error in the documented words', () => {
    const text = (...taps: number[]) => said(barText(attempt([0,1,3], taps)))
    expect(text(0,750,2250)).toBeUndefined()
    expect(text(0,750,1500,2250)).toBe('I waited on the third step. Try leaving it empty.')
    expect(text(0,750)).toBe('Hear how I come back after the gap?')
    expect(text(0,690,2050)).toMatch(/run ahead on the second step.*footsteps alone/)
    expect(text(0,750,2450)).toBe('Your knock on the fourth step came late.')
    expect(text(0,2250)).toBe('I knocked on the second step. Listen for it.')
    expect(text(0,200,750,1500)).toMatch(/first step/)
    expect(text()).toBe('Tap the stump after the count-in.')
  })
})

describe('Stage 3', () => {
  it('gives one model, an echo at 80 bpm and only four steps before the bar at 100 bpm', () => {
    const run = assessed()
    run.rhythm.stage()
    const hits = current(run)
    const heard = run.play(both(run))
    expect(at(heard, 'knock')).toEqual(bar(hits, 0, 750))
    expect(at(heard, 'step')).toEqual([
      ...Array.from({ length: 12 }, (_, i) => i * 750), ...Array.from({ length: 8 }, (_, i) => 9000 + i * 600),
    ])
    expect(run.state.progress!.trials).toMatchObject([{ independent: true, correct: true }])
    expect(run.state.verdict).toBe('Right')
    expect(run.state.result).toMatchObject({
      text: 'You kept the rhythm and its rests at both speeds.', count: '1 right so far. 3 more needed, 4 rounds left in this set.' })
  })

  it('requires both takes and compares the tempo that failed', () => {
    for (const fast of [true, false]) {
      const run = assessed()
      run.rhythm.stage()
      const hits = current(run)
      const first = bar(hits, 6000, 750)
      const second = bar(hits, transfer, 600)
      run.play(fast ? [...first, ...second.slice(1)] : [...first.slice(1), ...second])
      const beat = fast ? 600 : 750
      expect(at(run.play(), 'step')).toEqual(Array.from({ length: 8 }, (_, i) => i * beat))
      expect(run.state.progress!.trials).toMatchObject([{ independent: true, correct: false }])
      expect(run.state.verdict).toBe('Not quite')
      expect(run.state.result.next).toBe('Two steps at a time')
      expect(run.state.result.text).toMatch(fast ? /^Faster take: \S/ : /^Normal take: \S/)
    }
  })

  it('accepts the edge of the 100 bpm window and rejects a tap past it', () => {
    for (const [late, correct] of [[90, true], [91, false]] as const) {
      const run = assessed()
      run.rhythm.stage()
      run.play(both(run, late))
      expect(run.state.progress!.trials[0]!.correct).toBe(correct)
    }
    expect(barPasses(attempt([0,1,3], [0,750,2250,2600]))).toBe(false)
  })

  it('names rhythm and rest between the takes of the first pattern and does not score it', () => {
    const run = lesson()
    run.rhythm.stage()
    const hits = firstPattern.hits
    run.play([...bar(hits, 6000, 750), ...bar(hits, transfer + 3000, 600)])
    expect(run.captions).toContain('That arrangement is a rhythm. The silent step is a rest.')
    expect(run.captions.indexOf('That arrangement is a rhythm. The silent step is a rest.'))
      .toBeGreaterThan(run.captions.indexOf('Your turn.'))
    expect(run.state.progress!.trials).toMatchObject([{ id: 'rhythm-1011', independent: false, correct: true }])
    expect(run.state.result.count).toMatch(/^Practice: this round does not count\./)
  })

  it('offers each half, then the joined bar, as practice', () => {
    const run = assessed()
    run.rhythm.stage()
    const hits = current(run)
    run.play([])
    run.play()
    run.rhythm.next()
    const taps = onsetsOf(hits).map(step => (step < 2 ? 4500 : 9000) + 750 * step)
    const heard = run.play([...taps, ...bar(hits, 15_000, 750)])
    expect(at(heard, 'knock')).toEqual(onsetsOf(hits).map(step => step * 750 + (step < 2 ? 0 : 4500)))
    expect(at(heard, 'step')).toEqual(Array.from({ length: 24 }, (_, i) => i * 750))
    expect(run.state.result).toMatchObject({ text: 'You joined both halves.', next: 'Next rhythm' })
    expect(run.state.progress!.trials.map(t => [t.independent, t.correct])).toEqual([[true,false],[false,true]])
  })

  it('leads from a missed two-step retry to a new rhythm that counts', () => {
    const run = assessed()
    run.rhythm.stage()
    const missed = run.state.progress!.used.at(-1)
    run.play()
    run.play()
    run.rhythm.next()
    run.play()
    run.play()
    expect(run.state.result.next).toBe('Next rhythm')
    run.rhythm.next()
    expect(run.state.progress!.used.at(-1)).not.toBe(missed)
    run.play(both(run))
    expect(run.state.progress!.trials.at(-1)).toMatchObject({ independent: true, correct: true })
  })

  it('has eight unfamiliar bars with one or two rests and reuses one only after all eight', () => {
    expect(new Set(patterns).size).toBe(8)
    for (const name of patterns) expect([2,3]).toContain([...name.slice(7)].filter(step => step === '1').length)
    const used = ['rhythm-1011']
    for (let i = 0; i < 24; i++) used.push(freshPattern(used, () => (i * .61) % 1).id!)
    const names = used.slice(1).map(id => id.slice(7, 11))
    for (let i = 0; i < 24; i += 8) expect(new Set(names.slice(i, i + 8)).size).toBe(8)
    for (let i = 4; i < 24; i++) expect(names.slice(i - 4, i)).not.toContain(names[i])
    expect(new Set(used).size).toBe(25)
  })

  it.each([[3, false], [4, true]])('with %i of 5 passed patterns mastery is %s', (passed, mastered) => {
    const run = assessed()
    for (let i = 0; i < 5; i++) {
      run.rhythm.stage()
      run.play(i < passed ? both(run) : [])
      if (i >= passed) run.play()
      if (i < 4) expect(run.state.progress!.mastered).toBe(false)
    }
    expect(run.state.progress!.mastered).toBe(mastered)
  })

  it('counts a guided pattern as practice and plays both bars for the learner', () => {
    const run = assessed()
    run.rhythm.stage()
    const hits = current(run)
    run.rhythm.assist()
    expect(at(run.play(), 'knock')).toEqual([...bar(hits, 0, 750), ...bar(hits, 6000, 750), ...bar(hits, transfer, 600)])
    expect(run.state.progress!.trials).toMatchObject([{ independent: false, guided: true }])
  })

  it('plays eight footsteps alone, then a slower retry with twice the beat', () => {
    const run = assessed()
    run.rhythm.stage()
    const hits = current(run)
    run.play()
    run.play()
    run.state.slow = true
    run.rhythm.footsteps()
    const late = bar(hits, 24000, 1500).map(time => time + 225)
    const heard = run.play([...late, ...bar(hits, 12000 + 18000 + 4800, 1200)])
    expect(at(heard, 'knock')).toEqual(bar(hits, 12000, 1500))
    expect(run.state.progress!.trials.at(-1)).toMatchObject({ independent: false, correct: true })
  })
})

describe('sign', () => {
  const beats = (run: ReturnType<typeof lesson>, from: number) =>
    run.signs.slice(from).map(({ at, sign }) => [at - 1000, sign])

  it.each([1, 2])('counts into both takes on their own steps at %i times the beat', scale => {
    const run = assessed()
    run.state.slow = scale === 2
    run.state.now = 1000
    const from = run.signs.length
    run.rhythm.stage()
    run.play([], transfer * scale)
    expect(beats(run, from)).toEqual([[0,'listen'], [0,'listen'],
      ...[[3000,4], [3750,3], [4500,2], [5250,1], [5625,'turn'],
        [9000,4], [9600,3], [10200,2], [10800,1], [11100,'turn']].map(([at, sign]) => [Number(at) * scale, sign])])
  })

  it('counts in again after a pause and before every echo of the two-step retry', () => {
    const run = assessed()
    run.rhythm.stage()
    run.play([], 50)
    run.interruption.pause()
    run.state.now = 1000
    let from = run.signs.length
    run.interruption.resume()
    run.play([], 5000)
    expect(beats(run, from)).toEqual([[0,'listen'], [0,4], [750,3], [1500,2], [2250,1], [3000,'listen']])
    run.play()
    run.play()
    run.state.now = 1000
    from = run.signs.length
    run.rhythm.next()
    run.play()
    expect(beats(run, from).slice(0, 19)).toEqual([[0,'listen'], [0,'listen'],
      [1500,4], [2250,3], [3000,2], [3750,1], [4125,'turn'], [5625,'listen'],
      [7500,4], [8250,3], [9000,2], [9750,1], [10_125,'turn'],
      [12_000,4], [12_750,3], [13_500,2], [14_250,1], [14_625,'turn'], [expect.any(Number),'listen']])
  })

  it('says that the guide plays instead of Your turn', () => {
    const run = assessed()
    run.rhythm.stage()
    const from = run.signs.length
    run.rhythm.assist()
    run.play()
    const shown = run.signs.slice(from).map(({ sign }) => sign)
    expect(shown.filter(sign => sign === 'guide')).toHaveLength(2)
    expect(shown).not.toContain('turn')
  })
})

describe('the reason of an unscored echo', () => {
  const tapped = 'Timing was not set up, so your taps were not scored.'
  const entered = 'Steps entered one by one are not scored.'

  it.each(['open', 'stage'] as const)('stays about timing after timing is set up (%s)', start => {
    const run = assessed()
    run.state.correction = undefined
    run.rhythm[start]()
    run.play([6000])
    run.play()
    expect(run.state.result).toMatchObject({ timing: true, count: expect.stringContaining(tapped) })
    const progress = structuredClone(run.state.progress)
    run.state.correction = 0
    run.rhythm.again()
    run.play()
    expect(run.state.result).toMatchObject({ timing: false, count: expect.stringContaining(tapped) })
    expect(run.state.result.count).not.toContain(entered)
    expect(run.state.verdict).toBe('Not scored')
    expect(run.state.progress).toEqual(progress)
  })

  it.each([['with', 0], ['without', undefined]] as const)('names steps entered one by one %s trusted timing', (_, correction) => {
    const run = assessed()
    run.state.correction = correction
    run.rhythm.stage()
    run.rhythm.stepwise()
    run.play()
    run.state.enter!([true, true, true, true])
    run.play()
    expect(run.state.result).toMatchObject({ timing: correction === undefined, count: expect.stringContaining(entered) })
    expect(run.state.result.count).not.toContain(tapped)
  })
})

describe('untimed entry', () => {
  it.each([['with', 0], ['without', undefined]] as const)('names the rhythm and the rest after a matching first pattern %s trusted timing', (_, correction) => {
    const run = lesson()
    run.state.correction = correction
    run.rhythm.stage()
    run.rhythm.stepwise()
    run.play()
    run.state.enter!([...firstPattern.hits])
    run.play()
    expect(run.state.result.text).toBe('Your knocks and rests match. ' + naming)
    run.rhythm.next()
    run.rhythm.stepwise()
    run.play()
    run.state.enter!(current(run))
    run.play()
    expect(run.state.result.text).toBe('Your knocks and rests match.')
  })

  it('compares chosen steps with the model without a verdict or a trial', () => {
    const run = setup()
    run.state.correction = undefined
    const rhythm = new RhythmLesson(run.garden, run.host, run.interruption, run.save)
    rhythm.stage()
    rhythm.stepwise()
    expect(at(run.play(), 'step')).toEqual([0,750,1500,2250])
    run.state.enter!([true, true, true, true])
    expect(at(run.play(), 'click')).toEqual([3000,3750,4500,5250])
    expect(run.state.result.text).toBe('I waited on the second step. Try leaving it empty. ' + naming)
    expect(run.state.progress!.trials).toEqual([])
    expect(run.saved).toHaveLength(1)
    run.state.enter = undefined
    rhythm.next()
    run.play()
    expect(run.state.enter).toBeDefined()
    // Timing is trusted again, so the next pattern records taps.
    run.state.correction = 0
    run.state.enter!(current({ ...run, rhythm }))
    run.play()
    expect(run.state.result.text).toBe('Your knocks and rests match.')
    rhythm.next()
    run.play(both({ ...run, rhythm }))
    expect(run.state.progress!.trials).toMatchObject([{ independent: true, correct: true }])
  })
})

describe('step row and graph', () => {
  const kinds = (run: ReturnType<typeof lesson>) => run.state.graph!.marks.map(({ kind }) => kind)
  afterEach(() => { vi.restoreAllMocks() })
  const empty = { first: 0, beats: 4, onsets: [] }

  it('shows expected knocks in advance only in Play with me and Two steps at a time', () => {
    const run = assessed()
    run.rhythm.open()
    run.rhythm.stage()
    const onsets = onsetsOf(current(run))
    run.rhythm.again()
    run.state.slow = true
    run.rhythm.again(true)
    run.state.slow = false
    run.rhythm.footsteps()
    run.rhythm.recall({ day: 1, step: 0 })
    expect(run.rows).toEqual(Array(6).fill(empty))
    run.rhythm.stage()
    run.rhythm.assist()
    expect(run.rows.at(-1)!.onsets).toEqual(onsetsOf(current(run)))
    run.play()
    expect(run.state.graph).toBeUndefined()
    run.rhythm.stage()
    run.play()
    run.play()
    run.rhythm.next()
    expect(run.rows.at(-1)!.onsets).toEqual(onsetsOf(current(run)))
    expect(onsets.length).toBeGreaterThan(0)
  })

  it('shows the opening echo empty again after a miss', () => {
    const run = lesson()
    run.rhythm.open()
    run.play()
    run.play()
    run.rhythm.tryAgain()
    expect(run.rows).toEqual([empty, empty])
  })

  it('starts each take with a clean row and marks nothing between them', () => {
    const run = assessed()
    run.rhythm.stage()
    run.play([4000, 6000, 6825, transfer - 500, transfer - 320, transfer, transfer + 600], transfer + 700)
    const places = run.marked.map(({ places }) => places.map(place => Math.round(place * 100) / 100))
    // The second take opens half a beat before its first step, so the tap at -320 ms does not count.
    expect(places).toEqual([[0], [0, 1.1], [], [0], [0, 1]])
  })

  it('moves the marker in the model and both takes and rests it in the count-ins', () => {
    const run = assessed()
    run.rhythm.stage()
    run.play([], transfer + 5 * 600 - 1000)
    const moves = run.markers.filter(({ step }, i) => step !== (i ? run.markers[i - 1]!.step : undefined))
    expect(moves.map(({ at, step }) => [at - 1000, step])).toEqual([
      ...[0,1,2,3].map(i => [i * 750, i]), [3000, undefined],
      ...[0,1,2,3].map(i => [6000 + i * 750, i]), [9000, undefined],
      ...[0,1,2,3].map(i => [transfer + i * 600, i]),
    ])
  })

  it.each([[true, 'Faster take'], [false, 'Normal take']])('graphs the take that failed (faster: %s)', (fast, heading) => {
    const run = assessed()
    run.rhythm.stage()
    const hits = current(run)
    const [first, second] = [bar(hits, 6000, 750), bar(hits, transfer, 600)]
    run.play(fast ? [...first, ...second.slice(1)] : [...first.slice(1), ...second])
    expect(run.state.graph!.heading).toBe(heading)
    expect(kinds(run)).toEqual(['missed', ...Array(first.length - 1).fill('on time')])
    run.play()
    expect(run.state.result.text.startsWith(heading)).toBe(true)
    expect(run.state.graph!.heading).toBe(heading)
  })

  it('keeps the step numbers of a missed half', () => {
    // The bar 0111, which has knocks in both halves.
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const run = assessed()
    run.rhythm.stage()
    run.play()
    run.play()
    const onsets = onsetsOf(current(run))
    run.rhythm.next()
    const early = onsets.filter(step => step < 2)
    run.play(early.map(step => 4500 + step * 750))
    expect(run.state.graph).toMatchObject({ heading: 'Steps 3 and 4', first: 2, beats: 2, onsets: onsets.filter(step => step > 1) })
    run.markers.length = 0
    run.play()
    expect(new Set(run.markers.map(({ step }) => step))).toEqual(new Set([2, 3]))
  })

  it('moves the marker twice around the empty bar of the opening replay', () => {
    const run = lesson()
    run.rhythm.open()
    run.play([6000, 6750])
    run.markers.length = 0
    const from = run.state.now
    run.play()
    const moves = run.markers.filter(({ step }, i) => step !== (i ? run.markers[i - 1]!.step : undefined))
    expect(moves.map(({ at, step }) => [(at - from) / 1500, step])).toEqual([
      ...[0,1,2,3].map(i => [i, i]), [4, undefined], ...[0,1,2,3].map(i => [8 + i, i]),
    ])
  })

  it('draws neutral taps without timing, and entered steps without the device note', () => {
    const run = lesson()
    run.state.correction = undefined
    run.rhythm.open()
    run.play([6000, 7500])
    expect(kinds(run)).toEqual(['tap', 'tap'])
    expect(run.state.graph!.note).toBe('Your device may shift these places.')
    run.rhythm.stepwise()
    run.play()
    run.state.enter!([true, false, true, true])
    expect(kinds(run)).toEqual(['tap', 'tap', 'tap'])
    expect(run.state.graph!.note).toBeUndefined()
  })
})

describe('another attempt after an answer', () => {
  // One tap on the first step misses both the opening bar and any other one.
  function missed(activity: 'open' | 'stage', replayed: boolean) {
    const run = activity === 'open' ? lesson() : assessed()
    run.rhythm[activity]()
    run.play([6000 + 750 * 2.5])
    expect(run.state).toMatchObject({ verdict: 'Not quite', phase: 'feedback' })
    run.play([], replayed ? Infinity : 500)
    expect(run.state.phase).toBe(replayed ? 'confirmed' : 'feedback')
    return run
  }
  const hitsOf = (run: ReturnType<typeof lesson>) => run.state.progress ? current(run) : openingPattern.hits
  const right = (run: ReturnType<typeof lesson>, scale = 1) => run.state.progress ?
    both(run).map(time => time * scale) : bar(openingPattern.hits, 6000, 750).map(time => time * scale)

  describe.each(['open', 'stage'] as const)('%s', activity => {
    describe.each([['during', false], ['after', true]] as const)('%s the replay', (_, replayed) => {
      it('Try again starts with the same model and a count-in, as practice', () => {
        const run = missed(activity, replayed)
        const used = run.state.progress?.used
        run.rhythm.tryAgain()
        expect(run.state).toMatchObject({ phase: 'echo', verdict: '', graph: undefined })
        const from = run.signs.length
        expect(at(run.play(right(run)), 'knock')).toEqual(bar(hitsOf(run), 0, 750))
        expect(run.signs.slice(from, from + 6).map(({ sign }) => sign)).toEqual(['listen', 4, 3, 2, 1, 'turn'])
        expect(run.state.verdict).toBe('Right')
        expect(run.state.progress?.used).toEqual(used)
        expect(run.state.progress?.trials.map(t => [t.independent, t.correct])).toEqual(
          activity === 'stage' ? [[true, false], [false, true]] : undefined)
      })

      it('Hear it again only replays', () => {
        const run = missed(activity, replayed)
        const before = JSON.stringify(run.state.progress)
        const rows = run.rows.length
        for (const _ of [1, 2]) {
          run.rhythm.again()
          expect(run.state).toMatchObject({ phase: 'feedback', verdict: 'Not quite' })
          run.play()
        }
        expect(run.rows).toHaveLength(rows)
        expect(JSON.stringify(run.state.progress)).toBe(before)
      })

      it.each([true, false])('the speed button starts an attempt at the new speed (slow: %s)', slow => {
        const run = missed(activity, replayed)
        const scale = slow ? 2 : 1
        if (!slow) {
          run.state.slow = true
          run.rhythm.again(true)
          run.play()
          if (replayed) run.play()
        }
        run.state.slow = slow
        run.rhythm.again(true)
        expect(run.state.phase).toBe('echo')
        expect(at(run.play(right(run, scale)), 'knock')).toEqual(bar(hitsOf(run), 0, 750 * scale))
        expect(run.state.verdict).toBe('Right')
        if (activity === 'stage') expect(run.state.progress!.trials.at(-1)).toMatchObject({ independent: false, correct: true })
      })
    })
  })

  it.each(['Try again', 'Try slower'])('keeps the opening echo Played when %s cuts its replay, but not without taps', name => {
    const press = (run: ReturnType<typeof lesson>) => {
      run.state.slow = name === 'Try slower'
      if (run.state.slow) run.rhythm.again(true)
      else run.rhythm.tryAgain()
    }
    const run = missed('open', false)
    expect(run.played).toEqual([])
    press(run)
    expect(run.played).toEqual(['Woodpecker'])

    const silent = lesson()
    silent.rhythm.open()
    silent.play()
    press(silent)
    expect(silent.played).toEqual([])
  })

  it('leads on to the concert from a missed and an unscored opening echo', () => {
    for (const correction of [0, undefined]) {
      const run = lesson()
      run.state.correction = correction
      run.rhythm.open()
      run.play([6000])
      run.play()
      expect(run.state.result).toMatchObject({ next: 'Concert', onward: undefined })
      run.rhythm.next()
      expect(run.places).toEqual([{ place: 'Concert' }])
    }
  })

  it('repeats a missed two-step round or leads on to the next rhythm', () => {
    const run = missed('stage', true)
    expect(run.state.result).toMatchObject({ next: 'Two steps at a time', onward: undefined })
    run.rhythm.next()
    run.play()
    run.play()
    expect(run.state.result).toMatchObject({ next: 'Next rhythm', onward: undefined })
    const hits = current(run)
    const from = run.signs.length
    run.rhythm.tryAgain()
    run.play([...onsetsOf(hits).map(step => (step < 2 ? 4500 : 9000) + 750 * step), ...bar(hits, 15_000, 750)])
    expect(run.signs.slice(from).filter(({ sign }) => sign === 'turn')).toHaveLength(3)
    expect(run.state.result).toMatchObject({ text: 'You joined both halves.', next: 'Next rhythm', onward: 'Mix' })
    expect(run.state.progress!.trials.map(t => t.independent)).toEqual([true, false, false])
  })

  it('offers Next rhythm without a shortcut when taps were not scored', () => {
    const run = assessed()
    run.state.correction = undefined
    run.rhythm.stage()
    run.play([6000])
    run.play()
    expect(run.state.result).toMatchObject({ next: 'Next rhythm', onward: undefined })
    run.rhythm.assist()
    run.play()
    expect(run.state.result).toMatchObject({ next: 'Next rhythm', onward: 'Mix' })
  })

  it('asks for the steps again after steps entered one by one', () => {
    const run = assessed()
    run.rhythm.stage()
    run.rhythm.stepwise()
    run.play()
    run.state.enter!([true, true, true, true])
    expect(run.state.verdict).toBe('Not scored')
    run.state.enter = undefined
    const used = run.state.progress!.used
    run.rhythm.tryAgain()
    expect(at(run.play(), 'step')).toEqual([0, 750, 1500, 2250])
    expect(run.state.enter).toBeDefined()
    expect(run.state.progress!.used).toEqual(used)
  })
})
