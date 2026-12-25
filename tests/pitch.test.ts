import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Cue, GardenAudio } from '../src/audio'
import { BirdRow } from '../src/controls'
import type { Drawing } from '../src/garden'
import { type Line } from '../src/language'
import { Interruption } from '../src/interruption'
import { easierPitch, freshPitch, freshTune, pitchRounds, readPitch, type PitchExample } from '../src/lessons/examples'
import { accepts, explain, PitchLesson, solution, type PitchGarden, type PitchProgress } from '../src/lessons/pitch'
import { pitchStages, type PitchStage } from '../src/review'
import { callLength, pitches, singers, type Note } from '../src/sounds'
import { cents, joins, peak, player, rate, spectrum, sung } from './recordings'
import { said, type Said } from './lesson'

const [higher, order, tune] = pitchStages

// A random source that repeats from run to run.
function seeded(seed = 7) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647
}

function open(stage: PitchStage, progress?: PitchProgress) {
  const state = {
    cues: [] as Cue[], phase: '', shown: '', marks: undefined as readonly string[] | undefined, question: '', word: undefined as string | undefined,
    verdict: '', drawing: undefined as Said<Drawing> | undefined, slow: false,
    result: { text: '', next: '', count: '' }, saved: progress, completed: 0, recalled: [] as boolean[], places: [] as string[],
  }
  const show = (phase: string, message?: Line) => {
    state.phase = phase
    state.shown = said(message) ?? ''
    if (phase !== 'visitor') return
    state.drawing = undefined
    state.verdict = ''
  }
  const garden: PitchGarden = {
    showPair(phase, _voices, message) { show(phase, message) },
    showBoard(phase, message, marks) {
      show(phase, message)
      state.marks = marks
    },
    ask(question, word) {
      state.phase = 'question'
      state.question = said(question) ?? ''
      state.word = said(word)
    },
    caption() {},
    verdict(text) { state.verdict = text },
    picture(drawing) { state.drawing = said(drawing) },
    result(text, next, _place, extras) {
      state.phase = 'confirmed'
      state.result = { text: said(text), next: said(next), count: said(extras?.count) ?? '' }
    },
    get slow() { return state.slow },
  }
  const interruption = new Interruption({ pause() {} } as GardenAudio)
  const lesson = new PitchLesson(stage, garden, cues => { state.cues = cues }, interruption, saved => { state.saved = saved }, {
    go: place => { state.places.push(place) },
    completed: () => { state.completed++ },
    recalled: (_stage, success) => {
      state.recalled.push(success)
      return false
    },
    answered() {},
  }, progress)
  // Plays the open phrase, or only its first cues, and returns the notes it sounds.
  const listen = (cues = Infinity) => state.cues.slice(0, cues).flatMap(cue => {
    cue.draw?.()
    return cue.sound ? [cue.sound as Note] : []
  })
  // Answers what sounded, right or wrong.
  const answer = (right: boolean) => {
    const id = state.saved!.used.at(-1)!
    const wanted = solution(stage, readPitch(id))
    lesson.confirm(right ? wanted : stage === tune ? wanted.map(move => move ? -move : 1) : stage === order ? [...wanted].reverse() : [1 - wanted[0]!])
    listen()
  }
  const play = (right = true) => {
    const notes = listen()
    answer(right)
    return notes
  }
  return { lesson, state, interruption, listen, answer, play }
}

const gaps = (notes: readonly number[]) => notes.slice(1).map((note, i) => note - notes[i]!)
const sorted = (notes: readonly number[]) => [...notes].sort((a, b) => a - b)
const apart = (notes: readonly number[]) => Math.abs(notes[1]! - notes[0]!)
const near = (notes: readonly number[]) => {
  const from = pitches.indexOf(sorted(notes)[0] as 60)
  return JSON.stringify(sorted(notes)) === JSON.stringify(pitches.slice(from, from + notes.length))
}
const wide = (notes: readonly number[]) => gaps(sorted(notes)).every(gap => gap >= 4)
const kinds: Record<PitchStage, readonly ((notes: readonly number[]) => boolean)[]> = {
  [higher]: [[7, 12], [3, 4], [1, 2]].map(all => (notes: readonly number[]) => notes.length === 2 && all.includes(apart(notes))),
  [order]: [
    (notes: readonly number[]) => notes.length === 3 && wide(notes),
    (notes: readonly number[]) => notes.length === 3 && near(notes),
    (notes: readonly number[]) => notes.length === 4 && near(notes),
  ],
  [tune]: [(notes: readonly number[]) => notes.length === 3],
}
const repeated = (notes: readonly number[]) => gaps(notes).includes(0)
const turning = (notes: readonly number[]) => gaps(notes)[0]! * gaps(notes)[1]! < 0

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('answers', () => {
  it('accepts the bird that sang higher or lower and refuses the other one', () => {
    for (const asked of ['higher', 'lower'] as const) {
      const rounds = pitchRounds[higher].flat().map(readPitch).filter(round => round.asked === asked)
      expect(rounds).toHaveLength(pitchRounds[higher].flat().length / 2)
      for (const { notes: [left, right], ...round } of rounds) {
        const leftWins = asked === 'higher' ? left! > right! : left! < right!
        expect([[0], [1]].map(pick => accepts(higher, { notes: [left!, right!], ...round }, pick)), round.id).toEqual([leftWins, !leftWins])
      }
    }
  })

  it('accepts only the row from lowest to highest, also after moves without dragging', () => {
    const round = { ...readPitch('order-flute-67-60-64-62') }
    const row = new BirdRow(4)
    expect(accepts(order, round, row.order)).toBe(false)
    // The first bird sang highest. It goes to the end, then the last one comes before the third.
    expect(row.select(0)).toBe(0)
    for (let i = 0; i < 3; i++) row.move(1)
    expect([row.selected, row.canMove(1), row.canMove(-1)]).toEqual([3, false, true])
    row.move(1)
    expect(row.select(2)).toBe(3)
    row.move(-1)
    expect(row.order).toEqual([1, 3, 2, 0])
    expect(accepts(order, round, row.order)).toBe(true)
    for (const id of pitchRounds[order].flat()) {
      const { notes } = readPitch(id)
      expect(solution(order, readPitch(id)).map(bird => notes[bird]), id).toEqual(sorted(notes))
    }
  })

  it('accepts exactly the two moves that played, for all nine pairs', () => {
    const pairs = [1, 0, -1].flatMap(first => [1, 0, -1].map(second => [first, second]))
    const seen = new Set<string>()
    for (const id of pitchRounds[tune][0]!) {
      const { notes: [a, b, c], ...round } = readPitch(id)
      const right = [b! > a! ? 1 : b! < a! ? -1 : 0, c! > b! ? 1 : c! < b! ? -1 : 0]
      seen.add(String(right))
      for (const pair of pairs) expect(accepts(tune, { notes: [a!, b!, c!], ...round }, pair), `${id} ${pair}`).toBe(String(pair) === String(right))
    }
    expect(seen.size).toBe(9)
  })

  it('judges the notes that sounded, replays them, draws them and says one sentence', () => {
    for (const stage of pitchStages) {
      for (const right of [true, false]) {
        const { lesson, state, listen, answer } = open(stage)
        lesson.stage()
        const notes = listen()
        expect(state.phase).toBe('question')
        expect(state.drawing).toBeUndefined()
        answer(right)
        expect(state.verdict).toBe(right ? 'Right' : 'Not quite')
        const again = state.cues.flatMap(cue => cue.sound ? [(cue.sound as Note).pitch] : [])
        for (const { pitch } of notes) expect(again).toContain(pitch)
        const [panel, mine] = state.drawing!.panels
        const sung = notes.map(note => note.pitch - 60)
        expect(panel!.points.map(point => point.height)).toEqual(stage === order ? sorted(sung) : sung)
        for (const point of panel!.points) expect(point.name).toMatch(/^(low C|high C|[DEGA])$/)
        if (stage === higher) expect(panel!.points.filter(point => point.chosen)).toHaveLength(1)
        else expect(mine).toBeDefined()
        expect(state.drawing!.text).toMatch(/Your (answer|row): /)
        expect(state.result.text).toMatch(/^[A-Z][^.]+\.$/)
        expect(state.result.next).toBe(right ? 'Next round' : 'Easier retry')
      }
    }
  })

  it('names what was right or wrong in one plain sentence', () => {
    const say = (stage: PitchStage, id: string, answer: number[]) => said(explain(stage, readPitch(id), answer))
    expect(say(higher, 'higher-flute-60-67-higher', [1])).toBe('The right bird sang higher: G is above low C.')
    expect(say(higher, 'higher-flute-60-72-lower', [1])).toBe('You chose the right bird, but the left bird sang lower: low C is below high C.')
    expect(say(order, 'order-flute-67-60-72', [1, 0, 2])).toBe('From lowest to highest the birds sang low C, G and high C.')
    expect(say(order, 'order-flute-67-60-72', [0, 1, 2])).toBe('In your row G comes before low C, but low C is lower.')
    expect(say(tune, 'tune-flute-60-67-67', [1, 0])).toBe('The tune went up, then stayed the same.')
    expect(say(tune, 'tune-flute-60-67-67', [1, 1])).toBe('The second move was wrong: there the tune stayed on G.')
    expect(say(tune, 'tune-flute-60-67-64', [0, -1])).toBe('The first move was wrong: there the tune went up, from low C to G.')
    expect(say(tune, 'tune-flute-60-60-60', [1, -1])).toBe('Both moves were wrong: the tune stayed on one note.')
  })
})

describe('sound', () => {
  it('sings a round with one voice and length, never the maraca, and changes the voice and the starting note', () => {
    vi.spyOn(Math, 'random').mockImplementation(seeded())
    for (const stage of pitchStages) {
      const { lesson, state, listen, answer } = open(stage)
      let before: Note | undefined
      const voices = new Set<string>()
      lesson.stage()
      for (let i = 0; i < 400; i++) {
        const cues = state.cues.filter(cue => cue.sound)
        const notes = listen()
        expect(new Set(notes.map(note => note.voice)).size).toBe(1)
        expect(new Set(cues.map(cue => cue.sustain))).toEqual(new Set([callLength()]))
        voices.add(notes[0]!.voice)
        // Only a pool that is almost used up can force a repeat. The next test covers it.
        if (before && i < 20) {
          expect(notes[0]!.voice, `${stage} ${i}`).not.toBe(before.voice)
          expect(notes[0]!.pitch, `${stage} ${i}`).not.toBe(before.pitch)
        }
        before = notes[0]
        // Misses add easier retries between the new rounds.
        answer(i % 5 > 1)
        lesson.next()
      }
      expect([...voices].sort()).toEqual([...singers].sort())
      expect(voices).not.toContain('maraca')
    }
  })

  it('repeats the voice or the starting note only when every unused round would', () => {
    const random = seeded(3)
    const differs = (a: PitchExample, b: PitchExample) => a.voice !== b.voice && a.notes[0] !== b.notes[0]
    for (const stage of [higher, order] as const) {
      for (const step of [1, 2, 3] as const) {
        const used: string[] = []
        const names = pitchRounds[stage][step - 1]!
        for (let i = 0; i < names.length; i++) {
          const before = used.length ? readPitch(used.at(-1)!) : undefined
          const example = freshPitch(stage, used, step, random)
          const unused = names.filter(name => !used.includes(name)).map(readPitch)
          if (before && unused.some(other => differs(other, before))) expect(differs(example, before), `${stage} ${step} ${i}`).toBe(true)
          used.push(example.id)
        }
      }
    }
  })

  const all = singers.flatMap(voice => pitches.map(pitch => ({ voice, pitch })))
  const note = ({ voice, pitch }: Note) => sung(voice, pitch, callLength(), true)

  it('is in tune, equally loud to the ear and never clips, for every voice and note', () => {
    // The A curve of IEC 61672, on the energy of each frequency.
    const weigh = (hz: number) => {
      const f = hz * hz
      return 12194 ** 2 * f * f / ((f + 20.6 ** 2) * Math.sqrt((f + 107.7 ** 2) * (f + 737.9 ** 2)) * (f + 12194 ** 2))
    }
    const level = (data: Float32Array) => 10 * Math.log10(spectrum(data).reduce((sum, { hz, energy }) => sum + energy * weigh(hz) ** 2, 0))
    for (const one of all) {
      const data = note(one)
      // 1% is 17.2 cents.
      expect(Math.abs(cents(data, one.pitch)), `${one.voice} ${one.pitch}`).toBeLessThan(17.2)
      expect(peak(data)).toBeLessThan(.9)
    }
    const levels = all.map(note).map(level)
    expect(Math.max(...levels) - Math.min(...levels), String(levels)).toBeLessThanOrEqual(1)
    // The level of Find the bird would differ by more within one voice.
    const plain = pitches.map(pitch => level(sung('flute', pitch, callLength())))
    expect(Math.max(...plain) - Math.min(...plain)).toBeGreaterThan(1)
  })

  it('joins the repeated section of every slowed note without a jump, C4 included', async () => {
    const play = await player()
    for (const one of all) {
      const played = play(one, 2 * callLength())
      joins(played, callLength(), one.pitch, `${one.voice} ${one.pitch}`)
      // The browser plays the same samples that the test above measures.
      expect(Array.from(played.source.buffer!.getChannelData(0).subarray(3000, 3010))).toEqual(Array.from(note(one).subarray(3000, 3010)))
    }
  }, 60_000)
})

describe('steps', () => {
  it('gives each step its birds and gaps, with different notes in every row', () => {
    for (const stage of [higher, order] as const) {
      pitchRounds[stage].forEach((names, i) => {
        expect(new Set(names).size).toBe(names.length)
        for (const { id, notes } of names.map(readPitch)) {
          expect(new Set(notes).size, id).toBe(notes.length)
          expect(kinds[stage].map(kind => kind(notes)), id).toEqual([0, 1, 2].map(step => step === i))
        }
      })
    }
    expect(pitchRounds[higher].map(names => names.length)).toEqual([36, 36, 36])
    expect(pitchRounds[order].map(names => names.length)).toEqual([72, 72, 216])
    // Both words and every order of the birds are equally common.
    for (const names of pitchRounds[higher]) expect(names.filter(name => name.endsWith('higher'))).toHaveLength(18)
    for (const names of pitchRounds[order]) {
      const already = names.map(name => readPitch(name).notes).filter(notes => String(notes) === String(sorted(notes)))
      expect(already.length).toBe(names.length / (readPitch(names[0]!).notes.length === 4 ? 24 : 6))
    }
  })

  it.each([higher, order] as const)('%s moves up after two counted right answers in a row and down after a miss', stage => {
    const { lesson, state, listen, answer, play } = open(stage)
    const step = (notes: readonly Note[]) => kinds[stage].findIndex(kind => kind(notes.map(note => note.pitch))) + 1
    const round = (right: boolean) => step(play(right))
    const next = () => {
      // The easier retry after a miss is practice.
      while (state.result.next === 'Easier retry') {
        lesson.next()
        play()
        expect(state.result.count).toContain('Practice: this round does not count.')
        expect(state.result.count).not.toMatch(/step/)
      }
      lesson.next()
    }
    lesson.stage()
    expect(round(true)).toBe(1)
    expect(state.result.count).not.toContain('step')
    next()
    expect(round(true)).toBe(1)
    expect(state.result.count).toContain('Up to step 2')
    next()
    expect(round(true)).toBe(2)
    next()
    // Again, Slower and Play with me make the round practice, which moves nothing.
    listen()
    lesson.again()
    expect(round(true)).toBe(2)
    expect(state.result.count).not.toContain('step')
    next()
    listen()
    lesson.assist()
    listen()
    expect([state.phase, state.verdict]).toEqual(['confirmed', ''])
    lesson.next()
    state.slow = true
    lesson.next()
    expect(round(false)).toBe(2)
    state.slow = false
    next()
    // A review moves nothing either, right or missed.
    lesson.recall({ day: 1, step: 0 })
    expect(round(false)).toBe(1)
    lesson.recall({ day: 7, step: 0 })
    expect(round(true)).toBe(3)
    lesson.stage()
    expect(round(true)).toBe(2)
    expect(state.result.count).toContain('Up to step 3')
    next()
    expect(round(false)).toBe(3)
    expect(state.result.count).toContain('The next new round goes back to step 2')
    next()
    expect(round(false)).toBe(2)
    next()
    expect(round(false)).toBe(1)
    expect(state.result.count).not.toContain('step')
    next()
    listen()
    answer(true)
    // The step comes from the saved answers.
    const later = open(stage, state.saved)
    later.lesson.stage()
    later.play()
    expect(later.state.result.count).toContain('Up to step 2')
  })
})

describe('used rounds', () => {
  const draws: [string, readonly string[], (used: string[], random: () => number) => string][] = [
    ...([higher, order] as const).flatMap(stage => ([1, 2, 3] as const).map((step): typeof draws[number] =>
      [`${stage}, step ${step}`, pitchRounds[stage][step - 1]!, (used, random) => freshPitch(stage, used, step, random).id])),
    [tune, pitchRounds[tune][0]!, (used, random) => freshTune(used, used, random).id],
  ]
  it.each(draws)('%s returns a round only after all of its kind, with a new id', (_name, names, draw) => {
    for (const seed of [1, 2, 3]) {
      const random = seeded(seed)
      const used: string[] = []
      for (let i = 0; i < 2 * names.length; i++) used.push(draw(used, random))
      expect(new Set(used).size).toBe(used.length)
      expect(new Set(used.slice(0, names.length))).toEqual(new Set(names))
      expect(used.slice(names.length).sort()).toEqual(names.map(name => name + '/2').sort())
    }
  }, 60_000)

  it('replaces a heard unanswered round and keeps an unheard one', () => {
    for (const stage of pitchStages) {
      const { lesson, state, interruption, listen, answer } = open(stage)
      lesson.stage()
      interruption.resume()
      expect(state.saved!.used).toHaveLength(1)
      listen(1)
      interruption.resume()
      expect(state.saved!.used).toHaveLength(2)
      listen()
      answer(true)
      expect(state.saved!.trials.map(trial => [trial.id, trial.independent])).toEqual([[state.saved!.used[1], true]])
      lesson.recall({ day: 3, step: 0 })
      listen(1)
      interruption.resume()
      expect(state.saved!.used).toHaveLength(4)
      expect(state.recalled).toEqual([])
    }
  })
})

describe('tunes', () => {
  // Plays many rounds and returns the answered tunes, and all new ones with the replaced.
  function career(seed: number, { replace = 0, review = 0, reload = 0, miss = 0 }, rounds: number) {
    const random = seeded(seed)
    vi.spyOn(Math, 'random').mockImplementation(random)
    let level = open(tune)
    const answered: number[][] = []
    const heard: number[][] = []
    level.lesson.stage()
    for (let i = 0; i < rounds; i++) {
      if (random() < replace) {
        heard.push(level.listen().map(note => note.pitch))
        level.interruption.resume()
      }
      const notes = level.listen().map(note => note.pitch)
      answered.push(notes)
      heard.push(notes)
      level.answer(random() >= miss)
      if (random() < review) {
        level.lesson.recall({ day: ([1, 3, 7] as const)[i % 3]!, step: 0 })
        level.play()
      }
      if (random() < reload) level = open(tune, level.state.saved)
      if (level.state.result.next === 'Easier retry' && level.state.phase === 'confirmed') {
        level.lesson.next()
        level.play()
      }
      level.lesson.stage()
    }
    return { answered, heard }
  }
  const holds = (tunes: number[][]) => tunes.slice(5).every((_, i) => {
    const six = tunes.slice(i, i + 6)
    return six.some(repeated) && six.some(turning)
  })

  it.each([1, 2, 3])('holds a repeated note and a change of direction in every six new tunes in a row, seed %i', seed => {
    // Longer than all 648 tunes, so the last unused ones are part of it.
    expect(holds(career(seed, {}, 700).answered)).toBe(true)
    expect(holds(career(seed, { reload: .3, review: .3, miss: .2 }, 400).answered)).toBe(true)
    expect(holds(career(seed, { replace: .5, reload: .3, review: .2, miss: .2 }, 400).answered)).toBe(true)
  }, 60_000)

  it('holds both in six heard tunes in a row too when one of them was replaced', () => {
    vi.spyOn(Math, 'random').mockImplementation(seeded(5))
    for (let place = 0; place < 6; place++) {
      for (let seed = 0; seed < 20; seed++) {
        const { lesson, interruption, listen, answer } = open(tune)
        const heard: number[][] = []
        for (let i = 0; i < 6; i++) {
          lesson.stage()
          heard.push(listen().map(note => note.pitch))
          if (i === place) {
            interruption.resume()
            heard.push(listen().map(note => note.pitch))
          }
          answer(true)
        }
        expect(holds(heard)).toBe(true)
      }
    }
  })
})

describe('help', () => {
  it('follows the rule of each easier retry, with the same question and another voice and note', () => {
    const random = seeded()
    for (const step of [0, 1, 2]) {
      for (const id of pitchRounds[higher][step]!) {
        const round = readPitch(id)
        const easier = easierPitch(higher, round, [id], random)
        expect(easier.asked).toBe(round.asked)
        expect(step ? kinds[higher][step - 1]!(easier.notes) : apart(easier.notes) === 12, id).toBe(true)
        expect([easier.voice === round.voice, easier.notes[0] === round.notes[0], easier.easier]).toEqual([false, false, true])
      }
      for (const id of pitchRounds[order][step]!) {
        const { notes } = easierPitch(order, readPitch(id), [id], random)
        if (step) expect(kinds[order][step - 1]!(notes), id).toBe(true)
        else expect(sorted(notes), id).toEqual([60, 72])
      }
    }
    const two = easierPitch(order, readPitch('order-flute-60-72'), ['order-flute-60-72'], random)
    expect(sorted(two.notes)).toEqual([60, 72])
    for (const id of pitchRounds[tune][0]!) {
      const easier = easierPitch(tune, readPitch(id), [id], random)
      expect(easier.id).not.toBe(id)
      for (const gap of gaps(easier.notes)) expect(gap === 0 || Math.abs(gap) >= 5, easier.id).toBe(true)
    }
  })

  it('repeats a missed round on Try again, also in a review and after a pause, without counting it', () => {
    for (const stage of pitchStages) {
      const { lesson, state, interruption, listen, play } = open(stage)
      lesson.stage()
      const notes = play(false)
      const trials = state.saved!.trials
      for (const right of [false, true]) {
        lesson.tryAgain()
        expect([state.verdict, state.drawing]).toEqual(['', undefined])
        // A heard attempt that a pause cuts stays the same round.
        listen(1)
        interruption.resume()
        expect(play(right)).toEqual(notes)
        expect(state.result.count).toContain('Practice: this round does not count.')
        expect(state.result.next).toBe(right ? 'Next round' : 'Easier retry')
      }
      expect(state.saved!.trials).toEqual(trials)
      expect(state.completed).toBe(1)
      // After a right answer there is nothing to repeat.
      lesson.tryAgain()
      expect(state.verdict).toBe('Right')

      lesson.recall({ day: 1, step: 0 })
      const review = play(false)
      lesson.tryAgain()
      listen(1)
      interruption.resume()
      expect(play(true)).toEqual(review)
      expect(state.recalled).toEqual([false])
      expect(state.saved!.trials).toEqual(trials)
    }
  })

  it.each([higher, order] as const)('%s tells a step down once when Try again cuts the replay', stage => {
    const { lesson, state, listen, play } = open(stage)
    const message = 'The next new round goes back to step 1: '
    const miss = () => lesson.confirm(stage === order ?
      [...solution(stage, readPitch(state.saved!.used.at(-1)!))].reverse() : [1 - solution(stage, readPitch(state.saved!.used.at(-1)!))[0]!])
    // Two right answers lead to step 2, and the counted miss leads back.
    const missed = () => {
      lesson.stage()
      play()
      lesson.stage()
      play()
      expect(state.result.count).toContain('Up to step 2')
      lesson.stage()
      listen()
      miss()
    }
    for (const right of [true, false]) {
      missed()
      const { trials } = state.saved!
      const before = state.result
      lesson.tryAgain()
      listen()
      // A second early Try again keeps the message too.
      miss()
      lesson.tryAgain()
      expect(state.result).toBe(before)
      play(right)
      expect(state.result.count).toContain('Practice: this round does not count.')
      expect(state.result.count).toContain(message + (stage === higher ? 'two notes far apart.' : 'three notes far apart.'))
      expect(state.saved!.trials.filter(trial => trial.independent)).toEqual(trials.filter(trial => trial.independent))
      if (!right) {
        lesson.tryAgain()
        play()
        expect(state.result.count).not.toContain('step')
      }
      lesson.stage()
      play(false)
      expect(state.result.count).not.toContain('step')
    }
    // A result shown in full has told it, also when its replay is cut later.
    missed()
    listen()
    expect(state.result.count).toContain(message)
    lesson.again()
    lesson.tryAgain()
    play()
    expect(state.result.count).not.toContain('step')
  })

  it('never counts Again, Slower, Play with me or an easier retry, and lets a tap on one bird count', () => {
    for (const stage of pitchStages) {
      const { lesson, state, listen, answer, play } = open(stage)
      const count = () => [lesson.count.right, lesson.count.left]
      lesson.stage()
      listen()
      lesson.hear(0)
      expect(listen()).toHaveLength(1)
      answer(false)
      expect(count()).toEqual([0, 5])
      for (const _ of [1, 2, 3]) {
        lesson.next()
        play(false)
        expect(state.result.next).toBe('Easier retry')
        expect(state.result.count).toContain('Practice')
      }
      lesson.next()
      play(true)
      expect(count()).toEqual([0, 5])
      expect(state.completed).toBe(1)
      lesson.next()
      listen()
      lesson.again()
      play()
      lesson.next()
      listen()
      lesson.assist()
      listen()
      state.slow = true
      lesson.next()
      play()
      state.slow = false
      expect(count()).toEqual([0, 5])
      lesson.next()
      play()
      expect(count()).toEqual([1, 4])
    }
  })
})
