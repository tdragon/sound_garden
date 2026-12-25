import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { keyGain } from '../src/audio'
import { boxesOf, lengthOf, placedPhrases, SongbookLesson, tunes, wholeTune, type SongbookProgress } from '../src/lessons/songbook'
import type { TuneNote } from '../src/scoring'
import { notesOf, said, titleOf, tunesOpen } from './lesson'

const beat = 750
// Every bar of every tune as pitch:beats. C4 is 60.
const written = {
  'Twinkle, Twinkle, Little Star': {
    key: 60, bars: 12, phrases: 3,
    notes: `60:1 60:1 67:1 67:1 | 69:1 69:1 67:2 | 65:1 65:1 64:1 64:1 | 62:1 62:1 60:2 | 67:1 67:1 65:1 65:1 | 64:1 64:1 62:2
      | 67:1 67:1 65:1 65:1 | 64:1 64:1 62:2 | 60:1 60:1 67:1 67:1 | 69:1 69:1 67:2 | 65:1 65:1 64:1 64:1 | 62:1 62:1 60:2`,
  },
  'Mary Had a Little Lamb': {
    key: 60, bars: 8, phrases: 4,
    notes: `64:1 62:1 60:1 62:1 | 64:1 64:1 64:2 | 62:1 62:1 62:2 | 64:1 67:1 67:2 | 64:1 62:1 60:1 62:1 | 64:1 64:1 64:1 64:1 | 62:1 62:1 64:1 62:1 | 60:4`,
  },
  'Au clair de la lune': {
    key: 65, bars: 16, phrases: 4,
    notes: `65:1 65:1 65:1 67:1 | 69:2 67:2 | 65:1 69:1 67:1 67:1 | 65:4 | 65:1 65:1 65:1 67:1 | 69:2 67:2 | 65:1 69:1 67:1 67:1 | 65:4
      | 67:1 67:1 67:1 67:1 | 62:2 62:2 | 67:1 65:1 64:1 62:1 | 60:4 | 65:1 65:1 65:1 67:1 | 69:2 67:2 | 65:1 69:1 67:1 67:1 | 65:4`,
  },
  'Ode to Joy': {
    key: 65, bars: 16, phrases: 5,
    notes: `69:1 69:1 70:1 72:1 | 72:1 70:1 69:1 67:1 | 65:1 65:1 67:1 69:1 | 69:1.5 67:0.5 67:2 | 69:1 69:1 70:1 72:1 | 72:1 70:1 69:1 67:1 | 65:1 65:1 67:1 69:1 | 67:1.5 65:0.5 65:2
      | 67:1 67:1 69:1 65:1 | 67:1 69:0.5 70:0.5 69:1 65:1 | 67:1 69:0.5 70:0.5 69:1 67:1 | 65:1 67:1 60:2
      | 69:1 69:1 70:1 72:1 | 72:1 70:1 69:1 67:1 | 65:1 65:1 67:1 69:1 | 67:1.5 65:0.5 65:2`,
  },
  'Frère Jacques': {
    key: 65, bars: 8, phrases: 4,
    notes: `65:1 67:1 69:1 65:1 | 65:1 67:1 69:1 65:1 | 69:1 70:1 72:2 | 69:1 70:1 72:2
      | 72:0.5 74:0.5 72:0.5 70:0.5 69:1 65:1 | 72:0.5 74:0.5 72:0.5 70:0.5 69:1 65:1 | 65:1 60:1 65:2 | 65:1 60:1 65:2`,
  },
}
const [twinkle] = tunes as [typeof tunes[number]]

const open = (progress: SongbookProgress = {}, correction: number | null = 0, others?: ConstructorParameters<typeof SongbookLesson>[5]) => {
  const game = tunesOpen<SongbookProgress, SongbookLesson>((garden, host, interruption, save) => new SongbookLesson(garden, host, interruption, save, progress, others), correction)
  game.lesson.stage()
  return game
}
type Game = ReturnType<typeof open>
// Picks a tune, then a phrase or the whole tune.
const pick = (game: Game, tune: number, item: number) => {
  game.lesson.pick(tune)
  game.lesson.pick(item)
}
const heardIn = (game: Game) => notesOf(game.play()).map(({ pitch, at, sustain }) => ({ pitch, at: at / beat, length: sustain! / beat }))
const wrong = (notes: readonly TuneNote[], ...places: number[]) => notes.map((note, i) => places.includes(i) ? { ...note, pitch: note.pitch + 1 } : note)
const phrases = (n: number, judged: 'timed' | 'notes' = 'timed') => Object.fromEntries(Array.from({ length: n }, (_, i) => [i, judged]))

describe('the five tunes', () => {
  it('have exactly these notes, full bars, and stay between C4 and D5', () => {
    expect(tunes.map(titleOf)).toEqual(Object.keys(written))
    for (const tune of tunes) {
      const { key, bars, phrases, notes } = written[titleOf(tune) as keyof typeof written]
      const expected = notes.split('|').map(bar => bar.trim().split(/\s+/).map(note => note.split(':').map(Number) as [number, number]))
      expect(expected).toHaveLength(bars)
      for (const bar of expected) expect(bar.reduce((sum, [, length]) => sum + length, 0)).toBe(4)
      const whole = wholeTune(tune)
      expect(whole.notes.map(({ pitch, length }) => [pitch, length]), titleOf(tune)).toEqual(expected.flat())
      let at = 0
      for (const note of whole.notes) {
        expect(note.at).toBe(at)
        at += note.length
      }
      expect(whole.beats).toBe(4 * bars)
      expect([tune.home, tune.phrases.length, new Set(tune.phrases.map(notes => JSON.stringify(notes))).size]).toEqual([key, phrases, phrases])
      expect(whole.notes.every(({ pitch }) => pitch >= 60 && pitch <= 74)).toBe(true)
      expect(tune.phrases.every(notes => lengthOf(notes) % 4 === 0)).toBe(true)
      expect(boxesOf(tune)).toHaveLength(bars * (tune === twinkle ? 2 : 1))
    }
  })

  it('each have a source with origin, first publication, checked score with a link, and changes', () => {
    const text = readFileSync(new URL('../docs/tune-sources.md', import.meta.url), 'utf8')
    for (const title of tunes.map(titleOf)) {
      const entry = text.split(`## ${title}\n`)[1]?.split('\n## ')[0]
      expect(entry, title).toBeDefined()
      for (const part of ['Origin', 'First publication', 'Checked against', 'Changes']) expect(entry, title).toMatch(new RegExp(`^- \\*\\*${part}:\\*\\* .{12,}`, 'm'))
      expect(entry, title).toMatch(/\*\*Checked against:\*\*[^\n]*\]\(https:\/\//)
    }
  })
})

describe('Songbook', () => {
  it('plays every melody on the flute', () => {
    for (const i of tunes.keys()) {
      const game = open()
      pick(game, i, tunes[i]!.phrases.length)
      const heard = notesOf(game.play())
      expect(heard.map(({ pitch }) => pitch)).toEqual(wholeTune(tunes[i]!).notes.map(({ pitch }) => pitch))
      expect(new Set(heard.map(({ voice }) => voice))).toEqual(new Set(['flute']))
      expect(new Set(heard.map(({ gain }) => gain))).toEqual(new Set([keyGain]))
      expect(game.lesson.voice).toBe('flute')
    }
  })

  it('learns a phrase only from a take with every note and no other one', () => {
    for (const [change, right] of [[(notes: TuneNote[]) => notes, true], [(notes: TuneNote[]) => wrong(notes, 2), false], [(notes: TuneNote[]) => notes.slice(1), false],
      [(notes: TuneNote[]) => [...notes, { pitch: 61, at: 7.5, length: .2 }], false], [(notes: TuneNote[]) => notes.map(note => ({ ...note, length: .2 })), true]] as const) {
      const game = open()
      pick(game, 0, 0)
      game.perform(change(heardIn(game)))
      expect(game.state.verdict).toBe(right ? 'Right' : 'Not quite')
      expect(game.state.saved).toEqual(right ? { twinkle: { phrases: { 0: 'timed' } } } : undefined)
    }
  })

  it('passes a whole tune at 9 of 10 notes and at most 1 extra note per 10, and still names every slip', () => {
    const { notes } = wholeTune(twinkle)
    expect(notes).toHaveLength(42)
    const extra = (n: number) => Array.from({ length: n }, (_, i) => ({ pitch: 61, at: 4 * i + .5, length: .2 }))
    const cases: [readonly TuneNote[], boolean, number][] = [
      [notes, true, 0], [wrong(notes, 3, 9, 20, 30), true, 4], [wrong(notes, 3, 9, 20, 30, 40), false, 5],
      [[...notes, ...extra(4)], true, 4], [[...notes, ...extra(5)], false, 5],
    ]
    for (const [played, right, slips] of cases) {
      const game = open({ twinkle: { phrases: phrases(3) } })
      pick(game, 0, 3)
      game.play()
      game.perform([...played].sort((a, b) => a.at - b.at))
      expect(game.state.verdict).toBe(right ? 'Right' : 'Not quite')
      expect(game.state.graph!.slips).toHaveLength(slips)
      expect(new Set(game.state.graph!.slips).size).toBe(slips)
      if (slips) expect(game.state.result.text).toBe(game.state.graph!.slips[0])
      expect(!!game.state.saved?.twinkle?.whole).toBe(right)
    }
    // The picture has one row for each phrase.
    const game = open()
    pick(game, 0, 3)
    game.play()
    game.perform(wrong(notes, 9))
    expect(game.state.graph!.rows.map(({ at }) => at)).toEqual(placedPhrases(twinkle).map(({ at }) => at))
    expect(game.state.graph!.slips).toEqual(['Phrase 2, note 3 was E, but you played F.'])
  })

  it('learns a tune only after all its phrases and the whole tune', () => {
    const game = open()
    pick(game, 0, 0)
    for (const next of ['Phrase 2', 'Phrase 3', 'Whole tune', 'All tunes']) {
      expect(game.lesson.done).toBe(0)
      game.perform(heardIn(game))
      expect(game.state.result.next).toBe(next)
      if (next !== 'All tunes') game.lesson.next()
    }
    expect(said(game.lesson.card)).toBe('1 of 5 tunes learned')
    expect(game.state.result.onward).toBe('Add the chords')
    const early = open()
    pick(early, 0, 3)
    early.perform(heardIn(early))
    expect(early.state.saved!.twinkle).toEqual({ phrases: {}, whole: 'timed' })
    expect(early.lesson.done).toBe(0)
  })

  it('counts a take after Again, but not after Slower, Play with me or in the easier retry', () => {
    const again = open()
    pick(again, 0, 0)
    again.play()
    again.lesson.again()
    again.perform(heardIn(again))
    expect(again.state.saved).toEqual({ twinkle: { phrases: { 0: 'timed' } } })

    for (const help of ['slow', 'assist'] as const) {
      const game = open()
      pick(game, 0, 0)
      const notes = heardIn(game)
      if (help === 'slow') game.state.slow = true
      if (help === 'slow') game.lesson.again()
      else game.lesson.assist()
      game.play()
      game.perform(notes)
      expect(game.state.verdict).toBe('Right')
      expect(game.state.saved).toBeUndefined()
      expect(game.state.result.count).toContain('Practice: this take does not count.')
      // The next attempt without help counts.
      game.state.slow = false
      game.lesson.tryAgain()
      game.perform(notes)
      expect(game.state.saved).toEqual({ twinkle: { phrases: { 0: 'timed' } } })
    }
  })

  it('asks for the first half of a missed phrase, then for all of it', () => {
    const game = open()
    pick(game, 0, 0)
    const notes = heardIn(game)
    game.perform([])
    expect(game.state.result.next).toBe('Easier retry')
    game.lesson.next()
    expect(heardIn(game)).toEqual(notes.slice(0, 4))
    game.perform(notes.slice(0, 4))
    expect(game.state.result.next).toBe('Whole phrase')
    game.lesson.next()
    expect(heardIn(game)).toEqual(notes)
    game.perform(notes)
    expect(game.state.result.next).toBe('Try without help')
    expect(game.state.saved).toBeUndefined()
    game.lesson.next()
    game.perform(heardIn(game))
    expect(game.state.saved).toEqual({ twinkle: { phrases: { 0: 'timed' } } })
  })

  it('asks for the phrase with the first slip of a missed whole tune', () => {
    const game = open({ twinkle: { phrases: phrases(3) } })
    pick(game, 0, 3)
    game.play()
    // The third phrase of the tune starts at note 15 and comes twice.
    game.perform(wholeTune(twinkle).notes.filter((_, i) => i < 15 || i > 24))
    expect(game.state.verdict).toBe('Not quite')
    game.lesson.next()
    const part = heardIn(game)
    expect(part).toEqual(twinkle.phrases[2])
    game.perform(part)
    expect(game.state.saved).toBeUndefined()
    expect(game.state.result.next).toBe('Whole tune')
    game.lesson.next()
    expect(heardIn(game)).toHaveLength(42)
  })

  it('lists the phrases, the whole tune, the chords and the band take of each tune', () => {
    const progress: SongbookProgress = { twinkle: { phrases: phrases(3, 'notes'), whole: 'timed' }, mary: { phrases: { 1: 'timed' } } }
    const game = open(progress, 0, id => id === 'twinkle' ? { chords: true, band: 'notes' } : { chords: false })
    const { songs } = game.state.view!
    expect(songs!.map(({ title }) => title)).toEqual(tunes.map(titleOf))
    expect(songs![0]).toMatchObject({ done: true, lines: ['Phrases: 3 of 3, notes only', 'Whole tune: yes', 'Chords: yes', 'Band: yes, notes only'] })
    expect(songs![1]).toMatchObject({ done: false, lines: ['Phrases: 1 of 4', 'Whole tune: not yet', 'Chords: not yet', 'Band: not yet'] })
    expect(said(game.lesson.card)).toBe('1 of 5 tunes learned, notes only')
  })

  it('says notes only after a take without timing, until a later right take with timing', () => {
    const game = open({}, null)
    pick(game, 0, 0)
    game.play()
    game.perform(twinkle.phrases[0]!, { interval: 500, lead: 0 })
    game.lesson.take()
    expect(game.state.result).toMatchObject({ timing: true })
    expect(game.state.result.count).toMatch(/^Notes only: /)
    expect(game.state.graph!.note).toBe('Notes only. Timing was not judged.')
    expect(game.state.saved).toEqual({ twinkle: { phrases: { 0: 'notes' } } })
    expect(said(game.lesson.card)).toBe('0 of 5 tunes learned, notes only')
    game.state.correction = 0
    game.lesson.tryAgain()
    game.perform(twinkle.phrases[0]!)
    expect(game.state.saved).toEqual({ twinkle: { phrases: { 0: 'timed' } } })
    expect(said(game.lesson.card)).toBe('0 of 5 tunes learned')
  })
})
