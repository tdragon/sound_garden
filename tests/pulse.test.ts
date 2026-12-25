import { describe, expect, it } from 'vitest'
import { firstSlip, overlay, type Attempt } from '../src/comparison'
import { freshWalk } from '../src/lessons/examples'
import { PulseLesson, walkPasses, walkText } from '../src/lessons/pulse'
import { scoreTaps } from '../src/scoring'
import { at, setup } from './lesson'

function attempt(taps: number[], beat = 750, beats = 8): Attempt {
  const onsets = Array.from({ length: beats }, (_, i) => i)
  return {
    beat, beats, first: 0, onsets, start: 0,
    taps: taps.map(at => ({ at, sound: 'click' })), score: scoreTaps(onsets.map(i => i * beat), taps, beat, 0),
  }
}
const even = Array.from({ length: 8 }, (_, i) => i * 750)
const shifted = (offsets: number[]) => attempt(offsets.map((offset, i) => i * 750 + offset))

function lesson(correction?: number) {
  const run = setup(correction)
  return { ...run, pulse: new PulseLesson(run.garden, run.host, run.interruption, run.save) }
}

// Answer the current walk by its own tempo. Skipped steps are misses.
function answer(run: ReturnType<typeof lesson>, skip = 0, extra: number[] = []) {
  const beat = 60000 / Number(run.state.progress!.used.at(-1)!.slice(5, 7))
  return run.play([...Array.from({ length: 8 - skip }, (_, i) => (4 + i) * beat), ...extra.map(step => (4 + step) * beat)])
}

describe('opening walk', () => {
  it('plays eight steps, stops, says Right and names the pulse after the taps', () => {
    const run = lesson()
    run.pulse.open()
    const heard = run.play([3000, 3750, 4500, 5250])
    expect(at(heard, 'step')).toEqual(Array.from({ length: 8 }, (_, i) => i * 750))
    expect(run.captions.join()).not.toMatch(/pulse/)
    expect(run.state.verdict).toBe('Right')
    expect(run.state.result).toMatchObject({
      text: 'You walked with the beetle. That steady step is the pulse.', next: 'Echo the woodpecker', count: '', timing: false })
    expect(run.played).toEqual(['Walk'])
    expect(run.places).toEqual([])
    run.pulse.next()
    expect(run.places).toEqual([{ place: 'Woodpecker' }])
  })

  it('waits instead of naming the pulse when nobody tapped', () => {
    const run = lesson()
    run.pulse.open()
    run.play()
    expect(run.state.verdict).toBe('Not quite')
    run.play()
    expect(run.played).toEqual([])
    expect(run.state.result.text).toBe('Tap the stump with each step.')
    expect(run.state.result).toMatchObject({ next: 'Echo the woodpecker', onward: undefined })
    run.pulse.tryAgain()
    run.play([3000, 3750, 4700, 5250])
    expect(run.state.verdict).toBe('Not quite')
    run.play()
    expect(run.state.result).toMatchObject({
      text: 'Your tap at step 3 came late. That steady step is the pulse.', next: 'Echo the woodpecker', onward: undefined })
    expect(run.played).toEqual(['Walk'])
  })

  it('goes straight to its result and offers timing when taps cannot be scored', () => {
    const run = lesson()
    run.state.correction = undefined
    run.pulse.open()
    run.play([3000])
    expect(run.state.verdict).toBe('Not scored')
    expect(run.state.result).toMatchObject({ next: 'Echo the woodpecker', timing: true,
      count: 'Timing was not set up, so your taps were not scored.' })
  })

  it('counts on the lead-in steps and keeps Listen until the first one', () => {
    for (const slow of [false, true]) {
      const run = lesson()
      run.state.slow = slow
      run.pulse.open()
      run.play([], 8000)
      const beat = slow ? 1500 : 750
      expect(run.signs.filter(({ at }) => at <= 1000 + 4 * beat).map(({ at, sign }) => [(at - 1000) / beat, sign]))
        .toEqual([[0,'listen'], [0,4], [1,3], [2,2], [3,1], [3.5,'turn']])
    }
  })
})

describe('the reason of an unscored walk', () => {
  it.each(['open', 'stage'] as const)('stays about timing after timing is set up (%s)', start => {
    const run = lesson()
    run.state.correction = undefined
    run.pulse[start]()
    run.play([3000])
    // The first walk shows its result at once, without a replay.
    if (start === 'stage') run.play()
    const reason = 'Timing was not set up, so your taps were not scored.'
    expect(run.state.result).toMatchObject({ timing: true, count: expect.stringContaining(reason) })
    const progress = structuredClone(run.state.progress)
    run.state.correction = 0
    run.pulse.again()
    run.play()
    expect(run.state.result).toMatchObject({ timing: false, count: expect.stringContaining(reason) })
    expect(run.state.result.count).not.toContain('one by one')
    expect(run.state.verdict).toBe('Not scored')
    expect(run.state.progress).toEqual(progress)
  })
})

describe('Stage 2 walks', () => {
  it('fades only the last four of twelve steps and leaves the light out while they fade', () => {
    const run = lesson()
    run.pulse.stage()
    const beat = 60000 / Number(run.state.progress!.used[0]!.slice(5))
    const steps = run.play().filter(cue => cue.sound === 'step').slice(0, 11)
    expect(steps.map(cue => cue.gain ?? 1)).toEqual([1,1,1,1,1,1,1,1,.6,.35,.15])
    expect(run.lights.map(time => Math.round((time - 1000) / beat))).toEqual([0,1,2,3,4,5,6,7])
  })

  it('draws varied unheard tempos from 72 to 96 bpm and repeats none before all were used', () => {
    const used: string[] = []
    const tempos: number[] = []
    for (let i = 0; i < 24; i++) {
      const walk = freshWalk(used, () => (i * .37) % 1)
      expect(used).not.toContain(walk.id)
      used.push(walk.id!)
      tempos.push(walk.bpm)
    }
    expect(new Set(tempos).size).toBe(24)
    expect(Math.min(...tempos)).toBe(72)
    expect(Math.max(...tempos)).toBe(96)
    expect(tempos.slice(1, 5).every((bpm, i) => Math.abs(bpm - tempos[i]!) >= 6)).toBe(true)
    expect(freshWalk(used, () => 0).id).toMatch(/\/2$/)
  })

  it('needs seven of eight hits and no extra tap', () => {
    expect(walkPasses(attempt(even))).toBe(true)
    expect(walkPasses(attempt(even.slice(1)))).toBe(true)
    expect(walkPasses(attempt(even.slice(2)))).toBe(false)
    expect(walkPasses(attempt([...even, 375]))).toBe(false)
    expect(walkPasses(shifted([0,0,0,0,0,0,0,112.5]))).toBe(true)
    expect(walkPasses(shifted([0,0,0,0,0,0,0,113]))).toBe(false)
  })

  it('names the step where a drift begins, either way, and a single early tap', () => {
    expect(firstSlip(shifted([5,-10,0,-45,-80,-130,-170,-220]))).toMatchObject({ kind: 'drift', step: 3, early: true })
    expect(walkText(shifted([0,0,0,-45,-80,-130,-170,-220]))).toBe('Your taps began to run ahead at step 4.')
    expect(walkText(shifted([0,0,40,70,120,160,200,240]))).toBe('Your taps began to fall behind at step 3.')
    expect(walkText(shifted([0,0,-140,0,0,0,0,0]))).toBe('Your tap at step 3 came early.')
  })

  it('replays steps with taps at their actual places', () => {
    const cues = overlay(shifted([-40,0,30,0,0,0,0,200]), 1500, () => {}).cues
    expect(at(cues, 'step')).toEqual(Array.from({ length: 8 }, (_, i) => 1500 + i * 1500))
    expect(at(cues, 'click').slice(0, 3)).toEqual([1420, 3000, 4560])
    expect(at(cues, 'click')[7]).toBe(12400)
  })

  it('corrects the measured delay once and points to the drift during feedback', () => {
    const run = lesson(140)
    run.pulse.stage()
    const beat = 60000 / Number(run.state.progress!.used[0]!.slice(5))
    const offsets = [0,0,0,-.06,-.1,-.2,-.25,-.3]
    run.play(offsets.map((offset, i) => (4 + i + offset) * beat + 140))
    expect(run.state.phase).toBe('feedback')
    const clicks = at(run.play(), 'click')
    offsets.forEach((offset, i) => expect(clicks[i]! / beat).toBeCloseTo(1 + i + offset, 2))
    expect(run.state.verdict).toBe('Not quite')
    expect(run.state.result.text).toContain('began to run ahead at step 4.')
    expect(run.state.result.count).toBe('0 right so far. 3 more needed, 3 rounds left in this set.')
    expect(run.state.progress!.trials).toMatchObject([{ independent: true, correct: false }])
  })

  it('offers four audible beats at 70 bpm after a miss, as practice', () => {
    const run = lesson()
    run.pulse.stage()
    answer(run, 2)
    run.play()
    expect(run.state.result.next).toBe('Easier walk')
    run.pulse.next()
    const beat = 60000 / 70
    const steps = run.play([4,5,6,7].map(i => i * beat)).filter(cue => cue.sound === 'step')
    expect(steps.map(cue => Math.round(cue.at / beat))).toEqual([0,1,2,3,4,5,6,7])
    expect(steps.every(cue => cue.gain === undefined)).toBe(true)
    expect(run.state.progress!.trials.map(t => [t.independent, t.correct])).toEqual([[true,false],[false,true]])
  })

  it.each([[2, false], [3, true]])('with %i of 4 passed walks mastery is %s', (passed, mastered) => {
    const run = lesson()
    for (let i = 0; i < 4; i++) {
      run.pulse.stage()
      if (i < passed) answer(run, 1)
      else {
        answer(run, 0, [.5])
        run.play()
      }
      if (i < 3) expect(run.state.progress!.mastered).toBe(false)
    }
    expect(run.state.progress!.mastered).toBe(mastered)
  })

  it('replaces walks with a replay, a slower beat, footsteps alone, guidance or an interruption', () => {
    const run = lesson()
    const help = [
      () => run.pulse.again(),
      () => { run.state.slow = true; run.pulse.again(true) },
      () => run.pulse.footsteps(),
      () => run.pulse.assist(),
    ]
    for (const ask of help) {
      run.state.slow = false
      run.pulse.stage()
      run.play([], 700)
      ask()
      run.play()
    }
    expect(run.state.progress!.trials.map(t => [t.independent, t.guided]))
      .toEqual([[false,false],[false,false],[false,false],[false,true]])
    run.state.slow = false
    run.pulse.stage()
    run.play([], 700)
    run.interruption.pause()
    run.interruption.resume()
    expect(run.state.progress!.used).toHaveLength(6)
    answer(run)
    expect(run.state.progress!.trials.filter(t => t.independent)).toMatchObject([{ id: run.state.progress!.used[5], correct: true }])
  })

  it.each([
    ['a fresh walk', false, false], ['a slower walk', false, true],
    ['an easier walk', true, false], ['a slower easier walk', true, true],
  ])('plays Footsteps at the tempo of %s', (_, easier, slow) => {
    const run = lesson()
    run.pulse.stage()
    if (easier) {
      answer(run, 2)
      run.play()
      run.pulse.next()
    }
    run.state.slow = slow
    run.pulse.footsteps()
    const bpm = easier ? 70 : Number(run.state.progress!.used[0]!.slice(5))
    const beat = 60000 / bpm * (slow ? 2 : 1)
    // Eight Footsteps, then the four lead-in steps and the audible steps of the walk.
    const steps = at(run.play(), 'step')
    expect(steps).toEqual(Array.from({ length: easier ? 16 : 19 }, (_, i) => Math.round(i * beat)))
  })

  it('keeps Footsteps before the opening walk at 80 bpm', () => {
    const run = lesson()
    run.pulse.open()
    run.pulse.footsteps()
    expect(at(run.play([]), 'step').slice(0, 16)).toEqual(Array.from({ length: 16 }, (_, i) => i * 750))
  })

  it.each([false, true])('counts in at the tempo of the walk when missed feedback resumes (slower: %s)', slow => {
    const run = lesson()
    run.state.slow = slow
    run.pulse.stage()
    run.play()
    expect(run.state.phase).toBe('feedback')
    run.play([], 500)
    run.interruption.pause()
    run.interruption.resume()
    const beat = 60000 / Number(run.state.progress!.used[0]!.slice(5)) * (slow ? 2 : 1)
    // The comparison starts with one empty beat.
    expect(at(run.play(), 'step')).toEqual([0,1,2,3, 5,6,7,8,9,10,11,12].map(i => Math.round(i * beat)))
  })

  it.each([['with', 0], ['without', undefined]] as const)('names the pulse only after a response %s trusted timing', (_, correction) => {
    for (const guided of [false, true]) {
      const run = lesson()
      run.state.correction = correction
      const round = (taps: number[]) => {
        run.play(taps)
        if (run.state.phase === 'feedback') run.play()
        return run.state.result.text
      }
      run.pulse.stage()
      expect(round([])).toBe('Tap the stump with each step.')
      run.pulse.stage()
      if (guided) run.pulse.assist()
      expect(round(guided ? [] : [4000])).toContain('That steady spacing is the pulse.')
      run.pulse.stage()
      expect(round([4000])).not.toContain('pulse')
    }
  })

  it('gives no verdict and no trial without trusted timing', () => {
    const run = setup()
    run.state.correction = undefined
    const pulse = new PulseLesson(run.garden, run.host, run.interruption, run.save)
    pulse.stage()
    run.play([3000])
    run.play()
    expect(run.state.progress!.trials).toEqual([])
    expect(run.saved).toHaveLength(1)
    expect(run.state.verdict).toBe('Not scored')
    expect(run.state.result).toMatchObject({ timing: true,
      count: expect.stringMatching(/^Timing was not set up, so your taps were not scored\. 0 right so far\./) })
  })
})

describe('step row and graph', () => {
  // The marker after each change, in beats of the walk from its first lead-in step.
  function moves(run: ReturnType<typeof lesson>, beat: number, from = 1000) {
    return run.markers.filter(({ step }, i) => step !== (i ? run.markers[i - 1]!.step : undefined))
      .map(({ at, step }) => [Math.round((at - from) / beat), step])
  }

  it('shows every beetle step in advance and hides the marker on fading and silent steps', () => {
    for (const day of [undefined, 1, 3] as const) {
      const run = lesson()
      if (day) run.pulse.recall({ day, step: 0 })
      else run.pulse.stage()
      expect(run.rows).toEqual([{ first: 0, beats: 8, onsets: [0,1,2,3,4,5,6,7] }])
      const beat = 60000 / Number(run.state.progress!.used[0]!.slice(5))
      run.play([], 13 * beat)
      expect(moves(run, beat).slice(0, 5)).toEqual([[4,0], [5,1], [6,2], [7,3], [8,undefined]])
      expect(run.lights.slice(0, 8).map(time => Math.round((time - 1000) / beat))).toEqual([0,1,2,3,4,5,6,7])
    }
  })

  it('moves the marker to the end in Play with me and the easier walk, without a graph for the guide', () => {
    const run = lesson()
    run.pulse.stage()
    run.pulse.assist()
    run.play()
    const beat = 60000 / Number(run.state.progress!.used[0]!.slice(5))
    expect(moves(run, beat)).toEqual([...Array.from({ length: 8 }, (_, i) => [4 + i, i]), [12, undefined]])
    expect(run.state.graph).toBeUndefined()

    const easier = lesson()
    easier.pulse.stage()
    easier.play()
    easier.play()
    easier.pulse.next()
    expect(easier.rows.at(-1)).toMatchObject({ beats: 4, onsets: [0,1,2,3] })
    easier.markers.length = 0
    const from = easier.state.now
    easier.play([4,5,6,7].map(i => i * 60000 / 70))
    expect(moves(easier, 60000 / 70, from)).toEqual([[4,0], [5,1], [6,2], [7,3], [8,undefined]])
  })

  it('marks only taps that count, corrected by the measured delay', () => {
    const run = lesson(140)
    run.pulse.open()
    run.play([1500, 3000 + 140 - 75, 3750 + 140], 4500)
    expect(run.marked.at(-1)!.places.map(place => Math.round(place * 100) / 100)).toEqual([-.1, 1])
  })

  it('labels a missed step and adds that one is still right', () => {
    const run = lesson()
    run.pulse.open()
    run.play([3000, 3750, 5250])
    expect(run.state.verdict).toBe('Right')
    expect(run.state.graph!.marks.map(({ kind }) => kind)).toEqual(['on time', 'on time', 'missed', 'on time'])
    expect(run.state.result.text).toBe('You walked with the beetle. One missed step is still right. That steady step is the pulse.')
  })

  it('moves the marker along the graph once in a replay', () => {
    const run = lesson()
    run.pulse.open()
    run.play([3000, 3750, 4700, 5250])
    expect(run.state.graph!.marks[2]).toMatchObject({ kind: 'late', step: 2 })
    run.markers.length = 0
    const from = run.state.now
    run.play()
    expect(moves(run, 750, from)).toEqual([[1,0], [2,1], [3,2], [4,3]])
  })

  it('draws neutral taps when timing is not set up', () => {
    const run = lesson()
    run.state.correction = undefined
    run.pulse.open()
    run.play([3000, 4100])
    expect(run.state.graph).toMatchObject({ marks: [{ kind: 'tap' }, { kind: 'tap' }], note: 'Your device may shift these places.' })
    expect(run.state.result.timing).toBe(true)
  })
})

describe('another attempt after an answer', () => {
  const beatOf = (run: ReturnType<typeof lesson>) => {
    const id = run.state.progress?.used.at(-1)
    return id ? 60000 / Number(id.slice(5, 7)) : 750
  }
  // One tap on the first step is a miss.
  function missed(activity: 'open' | 'stage', replayed: boolean, correction?: number) {
    const run = lesson(correction)
    run.pulse[activity]()
    run.play([4 * beatOf(run)])
    expect(run.state).toMatchObject({ verdict: 'Not quite', phase: 'feedback' })
    run.play([], replayed ? Infinity : 500)
    expect(run.state.phase).toBe(replayed ? 'confirmed' : 'feedback')
    return run
  }

  describe.each([['open', 4], ['stage', 8]] as const)('%s', (activity, beats) => {
    describe.each([['during', false], ['after', true]] as const)('%s the replay', (_, replayed) => {
      it('Try again starts the same walk from its lead-in, as practice', () => {
        const run = missed(activity, replayed)
        const beat = beatOf(run)
        const used = run.state.progress?.used
        run.pulse.tryAgain()
        expect(run.state).toMatchObject({ phase: 'echo', verdict: '' })
        const from = run.signs.length
        const heard = run.play(Array.from({ length: beats }, (_, i) => (4 + i) * beat))
        expect(at(heard, 'step').slice(0, 5)).toEqual([0,1,2,3,4].map(i => Math.round(i * beat)))
        expect(run.signs.slice(from, from + 5).map(({ sign }) => sign)).toEqual([4, 3, 2, 1, 'turn'])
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
          run.pulse.again()
          expect(run.state).toMatchObject({ phase: 'feedback', verdict: 'Not quite' })
          run.play()
        }
        expect(run.rows).toHaveLength(rows)
        expect(JSON.stringify(run.state.progress)).toBe(before)
      })

      it.each([true, false])('the speed button starts an attempt at the new speed (slow: %s)', slow => {
        const run = missed(activity, replayed)
        const beat = beatOf(run) * (slow ? 2 : 1)
        if (!slow) {
          run.state.slow = true
          run.pulse.again(true)
          run.play()
          if (replayed) run.play()
        }
        run.state.slow = slow
        run.pulse.again(true)
        expect(run.state.phase).toBe('echo')
        expect(at(run.play(Array.from({ length: beats }, (_, i) => (4 + i) * beat)), 'step').slice(0, 5))
          .toEqual([0,1,2,3,4].map(i => Math.round(i * beat)))
        expect(run.state.verdict).toBe('Right')
        if (activity === 'stage') expect(run.state.progress!.trials.at(-1)).toMatchObject({ independent: false, correct: true })
      })
    })
  })

  it.each(['Try again', 'Try slower'])('keeps the opening walk Played when %s cuts its replay, but not without taps', name => {
    const press = (run: ReturnType<typeof lesson>) => {
      run.state.slow = name === 'Try slower'
      if (run.state.slow) run.pulse.again(true)
      else run.pulse.tryAgain()
    }
    const run = missed('open', false)
    expect(run.played).toEqual([])
    press(run)
    expect(run.played).toEqual(['Walk'])

    const silent = lesson()
    silent.pulse.open()
    silent.play()
    press(silent)
    expect(silent.played).toEqual([])
  })

  it('leads on to the woodpecker from a missed and an unscored opening walk', () => {
    for (const correction of [0, undefined]) {
      const run = lesson()
      run.state.correction = correction
      run.pulse.open()
      run.play([3000])
      if (run.state.phase === 'feedback') run.play()
      expect(run.state.result).toMatchObject({ next: 'Echo the woodpecker', onward: undefined })
      run.pulse.next()
      expect(run.places).toEqual([{ place: 'Woodpecker' }])
    }
  })

  it('repeats a missed easier walk or leads on to the next walk', () => {
    const run = missed('stage', true)
    expect(run.state.result).toMatchObject({ next: 'Easier walk', onward: undefined })
    run.pulse.next()
    run.play()
    run.play()
    expect(run.state.result).toMatchObject({ next: 'Next walk', onward: undefined })
    run.pulse.tryAgain()
    expect(run.rows.at(-1)!.beats).toBe(4)
    run.play([4, 5, 6, 7].map(i => i * 60000 / 70))
    expect(run.state.verdict).toBe('Right')
    expect(run.state.result).toMatchObject({ next: 'Next walk', onward: 'Stage 3' })
    expect(run.state.progress!.used).toHaveLength(1)
    run.pulse.next()
    expect(run.state.progress!.used).toHaveLength(2)
  })

  it('offers Next walk without a shortcut when taps were not scored, and the shortcut after the guide', () => {
    const run = lesson()
    run.state.correction = undefined
    run.pulse.stage()
    run.play([3000])
    run.play()
    expect(run.state.result).toMatchObject({ next: 'Next walk', onward: undefined })
    run.pulse.assist()
    run.play()
    expect(run.state.result).toMatchObject({ next: 'Next walk', onward: 'Stage 3' })
  })

  it('offers Next walk instead of the mastered button after an unscored walk', () => {
    const run = lesson()
    for (let i = 0; i < 4; i++) {
      run.pulse.stage()
      answer(run)
    }
    expect(run.state.result.next).toBe('Mastered · Walk again')
    run.state.correction = undefined
    run.pulse.stage()
    run.play([3000])
    run.play()
    expect(run.state.result.next).toBe('Next walk')
  })
})
