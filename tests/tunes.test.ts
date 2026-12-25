import { describe, expect, it } from 'vitest'
import { freshPhrase, phraseRounds, readPhrase } from '../src/lessons/examples'
import { EarLesson, type EarProgress } from '../src/lessons/tunes'
import { matchNotes, placeNotes, type TuneNote } from '../src/scoring'
import { en } from '../src/texts/en'
import { instruction } from '../src/map'
import { notesOf, said, seeded, tunesOpen } from './lesson'

const beat = 750
const known: EarProgress = { used: ['known-60', 'known-60/2'], trials: [], mastered: false, taught: 2 }
const open = (progress: EarProgress | undefined = known, correction: number | null = 0) =>
  tunesOpen<EarProgress, EarLesson>((garden, host, interruption, save) => new EarLesson(garden, host, interruption, save, progress), correction)
type Game = ReturnType<typeof open>
// The phrase of the open round, from its saved id.
const phraseOf = ({ state }: Game) => readPhrase(state.saved!.used.at(-1)!, 'flute').notes
const changed = (notes: readonly TuneNote[], i: number, change: Partial<TuneNote>) => notes.map((note, at) => at === i ? { ...note, ...change } : note)
// The first pitch of the range that the note is not.
const other = (note: TuneNote) => note.pitch === 60 ? 61 : 60
const kinds = ({ state }: Game) => state.graph!.rows.flatMap(({ marks }) => marks.map(({ kind }) => kind))
// Hears the phrase, plays a take and hears the replay.
function round(game: Game, notes = phraseOf(game), options = {}) {
  game.play()
  game.perform(notes, options)
  return game.play()
}

describe('a take against its notes', () => {
  const melody: TuneNote[] = [60, 60, 67, 67, 69].map((pitch, at) => ({ pitch, at, length: 1 }))
  const marked = (played: readonly TuneNote[], timed = true) => matchNotes(melody, played, timed).map(({ kind, note }) => `${kind} ${note ?? '-'}`)
  const clean = melody.map((_, i) => `on time ${i}`)

  it('marks one wrong, early, late, missed or extra note at its place and nothing else', () => {
    expect(marked(melody)).toEqual(clean)
    for (const i of melody.keys()) {
      const slip = (kind: string) => clean.map((mark, at) => at === i ? `${kind} ${i}` : mark)
      expect(marked(changed(melody, i, { pitch: 64 }))).toEqual(slip('wrong'))
      expect(marked(changed(melody, i, { at: i - .3 }))).toEqual(slip('early'))
      expect(marked(changed(melody, i, { at: i + .3 }))).toEqual(slip('late'))
      expect(marked(melody.filter((_, at) => at !== i))).toEqual(slip('missed'))
      const extra = { pitch: 64, at: i + .5, length: .3 }
      expect(marked([...melody, extra].sort((a, b) => a.at - b.at))).toEqual([...clean.slice(0, i + 1), 'extra -', ...clean.slice(i + 1)])
    }
  })

  it('marks each of several slips', () => {
    const played = [{ pitch: 62, at: 0, length: 1 }, { pitch: 60, at: 1.2, length: .5 }, { pitch: 72, at: 1.45, length: .3 }, { pitch: 67, at: 2.7, length: 1 }]
    expect(marked(played)).toEqual(['wrong 0', 'late 1', 'missed 2', 'extra -', 'early 3', 'missed 4'])
  })

  it('takes a start 15% of a beat off as in time and one just beyond it as early or late, with the delay taken off once', () => {
    for (const delay of [0, 180]) {
      const kindAt = (off: number) => {
        const pressed = melody.map(({ pitch, at }) => ({ pitch, at: 1000 + at * beat + delay + (at === 2 ? off : 0), until: 1500 + at * beat + delay }))
        return matchNotes(melody, placeNotes(pressed, 1000, beat, delay), true)[2]!.kind
      }
      expect([-114, -112.5, 112.5, 114].map(kindAt)).toEqual(['early', 'on time', 'on time', 'late'])
    }
  })

  it('gives the same marks at any speed without timing, and none about time', () => {
    const slow = melody.map(note => ({ ...note, at: note.at * 3.7 + 9 }))
    const uneven = melody.map(note => ({ ...note, at: note.at ** 2 }))
    for (const played of [melody, slow, uneven]) {
      expect(marked(played, false)).toEqual(melody.map((_, i) => `right ${i}`))
      expect(marked(changed(played, 2, { pitch: 64 }), false)).toEqual(['right 0', 'right 1', 'wrong 2', 'right 3', 'right 4'])
      expect(marked(played.slice(0, 4), false)).toEqual(['right 0', 'right 1', 'right 2', 'right 3', 'missed 4'])
      expect(marked([...played, { pitch: 60, at: 99, length: 1 }], false).at(-1)).toBe('extra -')
    }
  })
})

describe('the phrases', () => {
  it('are at least 24, fill two bars between C4 and D5 and end with a held note', () => {
    expect(new Set(phraseRounds).size).toBeGreaterThanOrEqual(24)
    const melodies = phraseRounds.map(id => readPhrase(id, 'flute').notes)
    expect(new Set(melodies.map(notes => JSON.stringify(notes))).size).toBe(phraseRounds.length)
    expect(new Set(melodies.map(notes => notes[0]!.pitch)).size).toBeGreaterThanOrEqual(3)
    for (const notes of melodies) {
      expect(notes.reduce((sum, { length }) => sum + length, 0)).toBe(8)
      expect(notes.every(({ pitch }) => pitch >= 60 && pitch <= 74)).toBe(true)
      expect(notes.at(-1)!.length).toBeGreaterThanOrEqual(2)
    }
  })

  it('return only after all are used, with a new id', () => {
    const random = seeded()
    const used: string[] = []
    for (let i = 0; i < 2 * phraseRounds.length; i++) used.push(freshPhrase(used, random).id)
    expect(new Set(used).size).toBe(used.length)
    const first = used.slice(0, phraseRounds.length)
    expect([...first].sort()).toEqual([...phraseRounds].sort())
    expect(used.slice(phraseRounds.length).every(id => id.endsWith('/2'))).toBe(true)
  })

  it('accept exactly the notes that were played', () => {
    const game = open()
    game.lesson.stage()
    for (let i = 0; i < 8; i++) {
      const heard = notesOf(game.play()).map(({ pitch, at, sustain }) => ({ pitch, at: at / beat, length: sustain! / beat }))
      expect(heard).toEqual(phraseOf(game))
      game.perform(heard)
      expect(game.state.verdict).toBe('Right')
      game.play()
      game.lesson.next()
    }
  })

  it('change the instrument from round to round', () => {
    const game = open()
    game.lesson.stage()
    const voices = Array.from({ length: 5 }, () => {
      const [first] = notesOf(round(game))
      game.lesson.next()
      return first!.voice
    })
    voices.slice(1).forEach((voice, i) => expect(voice).not.toBe(voices[i]))
  })
})

describe('Tune by ear', () => {
  it('reaches its goal with 2 right in a set of 3', () => {
    const game = open()
    game.lesson.stage()
    round(game)
    expect(said(game.lesson.card)).toBe('1 right in this set, 2 of 3 needed')
    game.lesson.next()
    round(game, changed(phraseOf(game), 1, { pitch: other(phraseOf(game)[1]!) }))
    expect(game.state.result.count).toContain('1 right so far. 1 more needed, 1 round left')
    game.lesson.stage()
    round(game)
    expect(said(game.lesson.card)).toBe('Mastered')
    expect(game.state.result.next).toBe('Mastered · Play again')
  })

  it('never counts a take after Again, Slower or Play with me, nor an easier retry', () => {
    const helps: Record<string, (game: Game) => void> = {
      Again: ({ lesson }) => lesson.again(), 'Play with me': ({ lesson }) => lesson.assist(),
      Slower({ lesson, state }) {
        state.slow = true
        lesson.again()
      },
      'Slower and back'({ lesson, state }) {
        state.slow = true
        lesson.again()
        state.slow = false
        lesson.again()
      },
    }
    for (const [name, help] of Object.entries(helps)) {
      const game = open()
      game.lesson.stage()
      game.play()
      help(game)
      round(game)
      expect(game.state.verdict, name).toBe('Right')
      expect(game.lesson.count, name).toMatchObject({ right: 0, left: 3 })
      expect(game.state.result.count, name).toContain('Practice: this round does not count.')
    }
    const game = open()
    game.lesson.stage()
    round(game, [])
    const counted = game.lesson.count
    do {
      game.lesson.next()
      const notes = notesOf(game.play()).map(({ pitch, at, sustain }) => ({ pitch, at: at / beat, length: sustain! / beat }))
      game.perform(notes)
      game.play()
    } while (game.state.result.next === 'Next part')
    expect(game.state.result.next).toBe('Next round')
    expect(game.lesson.count).toEqual(counted)
  })

  it('shows the keys only while the guide plays', () => {
    const game = open()
    game.lesson.stage()
    game.play()
    expect(game.state.lit).toEqual([])
    game.lesson.assist()
    game.play()
    expect(game.state.lit).toEqual(phraseOf(game).map(({ pitch }) => pitch))
    expect(game.state.phase).toBe('question')
  })

  it('is Not quite when the last note ends too early or too late', () => {
    for (const [off, text] of [[-.1, ''], [.1, ''], [-.4, 'You let go of the last note too early.'], [.4, 'You let go of the last note too late.']] as const) {
      const game = open()
      game.lesson.stage()
      const notes = phraseOf(game)
      round(game, changed(notes, notes.length - 1, { length: notes.at(-1)!.length + off }))
      expect(game.state.verdict).toBe(text ? 'Not quite' : 'Right')
      expect(game.state.result.text).toBe(text || 'Every note was right and in time.')
    }
  })

  it('takes the measured delay off once', () => {
    for (const [delay, verdict] of [[200, 'Right'], [0, 'Not quite'], [400, 'Not quite']] as const) {
      const game = open(known, 200)
      game.lesson.stage()
      round(game, undefined, { delay })
      expect(game.state.verdict).toBe(verdict)
    }
  })

  it('says Right or Not quite, then one sentence on the first difference', () => {
    const cases: [(notes: readonly TuneNote[]) => readonly TuneNote[], RegExp][] = [
      [notes => changed(notes, 1, { pitch: other(notes[1]!) }), /^Note 2 was [^.]+, but you played [^.]+\.$/],
      [notes => changed(notes, 1, { at: 1.3 }), /^Note 2, [^.]+, came too late\.$/],
      [notes => changed(notes, 1, { at: .7 }), /^Note 2, [^.]+, came too early\.$/],
      [notes => notes.filter((_, i) => i !== 1 && i !== 3), /^Note 2, [^.]+, was missing\.$/],
      [notes => [...notes.slice(0, 2), { pitch: 61, at: 1.5, length: .3 }, ...notes.slice(2)], /^In the phrase, you played an extra C♯ or D♭ after note 2\.$/],
    ]
    for (const [change, sentence] of cases) {
      const game = open({ ...known, used: [...known.used, ...phraseRounds.filter(id => !id.startsWith('climb-60'))] })
      game.lesson.stage()
      round(game, change(phraseOf(game)))
      expect(game.state.verdict).toBe('Not quite')
      expect(game.state.result.text).toMatch(sentence)
    }
  })

  it('plays the original, then the take at the same speed, then only the first place that differs', () => {
    const game = open()
    game.lesson.stage()
    const notes = phraseOf(game)
    const mine = changed(changed(notes, 1, { pitch: other(notes[1]!) }), 3, { pitch: other(notes[3]!) })
    const heard = notesOf(round(game, mine))
    const pitches = (all: readonly TuneNote[]) => all.map(({ pitch }) => pitch)
    expect(heard.map(({ pitch }) => pitch)).toEqual([...pitches(notes), ...pitches(mine), notes[1]!.pitch, mine[1]!.pitch])
    const [original, take] = [heard.slice(0, notes.length), heard.slice(notes.length, 2 * notes.length)]
    const gaps = (all: typeof heard) => all.map(({ at }) => Math.round(at - all[0]!.at))
    expect(gaps(take)).toEqual(gaps(original))
    const order = ['The original.', 'Your take.', 'The first place that differs.'].map(text => game.state.captions.indexOf(text))
    expect(order[0]).toBeGreaterThan(0)
    expect(order).toEqual([...order].sort((a, b) => a - b))

    const right = open()
    right.lesson.stage()
    const all = notesOf(round(right))
    expect(all).toHaveLength(2 * phraseOf(right).length)
    expect(right.state.captions).not.toContain('The first place that differs.')
  })

  it('asks for two notes at a time, then the first bar, then both bars in the easier retry', () => {
    const game = open()
    game.lesson.stage()
    const notes = phraseOf(game)
    round(game, [])
    expect(game.state.result.next).toBe('Easier retry')
    game.lesson.next()
    const parts: number[][] = []
    for (;;) {
      const part = notesOf(game.play()).map(({ pitch, at, sustain }) => ({ pitch, at: at / beat, length: sustain! / beat }))
      parts.push(part.map(({ pitch }) => pitch))
      // A miss asks for the same part again.
      if (parts.length === 2) {
        game.perform([])
        game.play()
        expect(game.state.result.next).toBe('Try again')
        game.lesson.next()
        expect(notesOf(game.play()).map(({ pitch }) => pitch)).toEqual(parts[1])
      }
      game.perform(part)
      expect(game.state.verdict).toBe('Right')
      game.play()
      if (game.state.result.next !== 'Next part') break
      game.lesson.next()
    }
    const pitches = notes.map(({ pitch }) => pitch)
    const pairs = parts.slice(0, -2)
    expect(pairs.every(pair => pair.length === 2)).toBe(true)
    expect(pairs[0]).toEqual(pitches.slice(0, 2))
    expect(pairs.at(-1)).toEqual(pitches.slice(-2))
    expect(parts.slice(-2)).toEqual([notes.filter(({ at }) => at < 4).map(({ pitch }) => pitch), pitches])
  })
})

describe('the first visit of Tune by ear', () => {
  it('names nothing before the attempt ends, then shows the title, the notes and the question', () => {
    const game = open({ used: [], trials: [], mastered: false, taught: 0 })
    const { lesson, state } = game
    lesson.stage()
    const heard = notesOf(game.play())
    expect(heard.map(({ pitch }) => pitch)).toEqual([60, 60, 67, 67, 69, 69, 67])
    lesson.take()
    game.play([], 3000 + 7 * beat)
    const before = [...state.captions, ...instruction(en, 'Tune by ear').lines.slice(0, 2), JSON.stringify({ ...state.view, given: undefined })].join(' ')
    expect(before).not.toMatch(/twinkle|star/i)
    expect(before).not.toMatch(/\b[B-G]\b|\bA\b(?! (short|phrase))/)
    expect(state.graph).toBeUndefined()
    game.play()
    game.play()
    expect(state.result.text).toContain('“Twinkle, Twinkle, Little Star”: C C G G, A A G. Where was the big leap?')
    expect(state.graph!.question).toMatchObject({ heading: 'Where was the big leap?', choices: [{ text: 'C to G' }, { text: 'G to A' }, { text: 'A to G' }] })
    lesson.confirm('G A')
    expect(state.caption).toBe('The big leap was from C to G. That is a perfect fifth.')
    expect(state.graph!.question!.chosen).toBe('G A')
  })

  it('then has the cello and a knock on each downbeat, and counts none of it', () => {
    const game = open({ used: [], trials: [], mastered: false, taught: 0 })
    const { lesson, state } = game
    lesson.stage()
    round(game)
    expect(state.verdict).toBe('Right')
    expect(state.result.next).toBe('Play it with the band')
    lesson.next()
    game.play()
    const take = game.perform(phraseOf(game))
    const lead = 4 * beat
    expect(notesOf(take, 'cello').map(({ pitch, at, sustain }) => [pitch, (at - lead) / beat, sustain! / beat])).toEqual([[48, 0, 4], [53, 4, 2], [48, 6, 2]])
    expect(take.filter(({ sound }) => sound === 'knock').map(({ at }) => (at - lead) / beat)).toEqual([0, 4])
    game.play()
    expect(state.verdict).toBe('Right')
    expect(lesson.count).toMatchObject({ right: 0, left: 3 })
    expect(state.saved!.trials).toEqual([])
    lesson.next()
    expect(state.saved!.used.at(-1)).not.toMatch(/^known/)
  })
})

describe('Tune by ear without timing', () => {
  it('counts a right take at any speed as notes only, until a later right take with timing', () => {
    const game = open(known, null)
    const { lesson, state } = game
    lesson.stage()
    game.play()
    game.perform(phraseOf(game), { interval: 1300, lead: 0 })
    expect(state.phase).toBe('taking')
    expect(state.view!.tune!.take).toBe('Done')
    lesson.take()
    expect(state.verdict).toBe('Right')
    expect(new Set(kinds(game))).toEqual(new Set(['right']))
    game.play()
    expect(state.result.count).toMatch(/^Notes only: /)
    expect(state.result.timing).toBe(true)
    expect(state.saved!.judged).toBe('notes')
    expect(said(lesson.card)).toBe('1 right in this set, 2 of 3 needed, notes only')
    state.correction = 0
    lesson.next()
    round(game)
    expect(state.saved!.judged).toBe('timed')
    expect(said(lesson.card)).toBe('2 right in this set, 2 of 3 needed')
    expect(state.result.count).not.toContain('Notes only')
    // A take without timing does not bring the mark back.
    state.correction = undefined
    lesson.next()
    game.play()
    game.perform(phraseOf(game), { lead: 0 })
    lesson.take()
    expect(state.saved!.judged).toBe('timed')
  })

  it('ends a take only with Done, and not before a key was played', () => {
    const game = open(known, null)
    game.lesson.stage()
    game.play()
    game.lesson.take()
    game.lesson.take()
    expect(game.state.phase).toBe('taking')
    expect(game.state.caption).toBe('Play the phrase first, then press Done.')
  })
})

describe('an interrupted take', () => {
  it('starts again with a count-in and forgets its keys', () => {
    const game = open()
    game.lesson.stage()
    game.play()
    const notes = phraseOf(game)
    game.lesson.take()
    game.play([{ pitch: 61, at: 3000, until: 3400 }], 4000)
    game.interruption.pause()
    game.interruption.resume()
    expect(game.state.phase).toBe('taking')
    const steps = game.play(notes.map(({ pitch, at, length }) => ({ pitch, at: (at + 4) * beat, until: (at + length + 4) * beat }))).filter(({ sound }) => sound === 'step')
    expect(steps).toHaveLength(12)
    expect(game.state.verdict).toBe('Right')
  })
})
