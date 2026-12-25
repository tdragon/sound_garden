import { afterEach, describe, expect, it, vi } from 'vitest'
import { chordGain, keyGain, type Cue } from '../src/audio'
import { softStep } from '../src/comparison'
import { BandLesson, bandCues, bassNote, chordNotes, HarmonyLesson, harmonyGain, ownChords, type BandProgress, type HarmonyProgress } from '../src/lessons/band'
import { boxesOf, placedPhrases, tunes, wholeTune, type SongbookProgress } from '../src/lessons/songbook'
import type { TuneNote } from '../src/scoring'
import { balance, callLength, nearest, sustainLoop, type Note } from '../src/sounds'
import { type Heard, notesOf, said, titleOf, tunesOpen } from './lesson'
import { cents, joins, jump, peak, player, rate, recording, sung } from './recordings'

const beat = 750
afterEach(() => vi.unstubAllGlobals())

// The steps that fit each box, for each phrase. The last box of a tune accepts only 1.
const table = [
  ['14 15 4 15', '4 1 5 14', '15 4 1 5'],
  ['15 1', '5 15', '15 1', '5 1'],
  ['14 15', '15 14', '5 4', '45 15'],
  ['1 15', '14 5', '14 14', '15 1', '5 15'],
  ['14', '15', '14', '14'],
].map(phrases => phrases.map(boxes => boxes.split(' ').map(steps => [...steps].map(Number))))
const accepted = (tune: number) => {
  const all = tunes[tune]!.order.flatMap(phrase => table[tune]![phrase]!)
  return all.map((steps, i) => i === all.length - 1 ? [1] : steps)
}
const learned: SongbookProgress = Object.fromEntries(tunes.map(({ id, phrases }) => [id, { phrases: Object.fromEntries(phrases.map((_, i) => [i, 'timed'])), whole: 'timed' }]))

const chords = (progress: HarmonyProgress = {}, songbook = learned) => {
  const game = tunesOpen<HarmonyProgress, HarmonyLesson>((garden, host, interruption, save) => new HarmonyLesson(garden, host, interruption, save, progress, () => songbook))
  game.lesson.stage()
  return game
}
type Chords = ReturnType<typeof chords>
const boxes = ({ state }: Chords) => state.view!.boxes!
// Fills every open box, with a chosen chord or the first one that fits.
const fill = (game: Chords, tune: number, choice: (box: number, fitting: number[]) => number = (_, [first]) => first!) =>
  accepted(tune).forEach((fitting, i) => game.lesson.fill(i, choice(i, fitting)))

const lead = (progress: BandProgress = {}, harmony: HarmonyProgress = {}, correction: number | null = 0) => {
  const game = tunesOpen<BandProgress, BandLesson>((garden, host, interruption, save) => new BandLesson(garden, host, interruption, save, progress, () => harmony), correction)
  game.lesson.stage()
  return game
}
const from = (heard: readonly Heard[], interval = beat) => ({
  melody: notesOf(heard, 'flute').map(({ pitch, at, sustain }) => ({ pitch, at: at / interval, length: sustain! / interval })),
  bass: notesOf(heard, 'cello').map(({ pitch, at, sustain }) => ({ pitch, at: at / interval, length: sustain! / interval })),
  steps: heard.filter(({ sound }) => sound === 'step').map(({ at }) => at / interval),
  knocks: heard.filter(({ sound }) => sound === 'knock').map(({ at }) => at / interval),
})
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)
const moved = (notes: readonly TuneNote[], by: number) => notes.map(note => ({ ...note, at: note.at + by }))
const bassOf = (tune: number, steps: readonly number[]) => {
  const { home, box } = tunes[tune]!
  return steps.map((step, i) => ({ pitch: bassNote(home, step), at: i * box, length: box }))
}

describe('the chords that fit', () => {
  it('equal the table in every box, and the own set of each tune uses only them', () => {
    tunes.forEach((tune, i) => {
      expect(boxesOf(tune).map(({ accepted }) => accepted), titleOf(tune)).toEqual(accepted(i))
      const own = ownChords(tune)
      expect(own).toHaveLength(accepted(i).length)
      own.forEach((step, box) => expect(accepted(i)[box], `${titleOf(tune)} ${box}`).toContain(step))
      expect(boxesOf(tune).at(-1)!.accepted).toEqual([1])
    })
  })

  it('have three notes under the melody and their lowest note on the cello', () => {
    expect([1, 4, 5].map(step => [chordNotes(60, step), bassNote(60, step)])).toEqual([[[60, 64, 67], 48], [[60, 65, 69], 53], [[62, 67, 71], 55]])
    expect([1, 4, 5].map(step => [chordNotes(65, step), bassNote(65, step)])).toEqual([[[60, 65, 69], 53], [[62, 65, 70], 58], [[60, 64, 67], 48]])
  })
})

describe('Add the chords', () => {
  it('counts a tune when every box fits, and one box that does not keeps it from counting', () => {
    for (const tune of tunes.keys()) {
      const game = chords()
      game.lesson.pick(tune)
      const all = accepted(tune)
      fill(game, tune)
      game.lesson.check()
      expect(game.state.verdict).toBe('Right')
      expect(said(game.lesson.card)).toBe('1 of 5 tunes with chords')
      expect(game.state.result).toMatchObject({ next: 'All tunes', onward: 'Lead the band' })

      const other = chords()
      other.lesson.pick(tune)
      fill(other, tune)
      const last = all.length - 1
      other.lesson.fill(last, 5)
      other.lesson.check()
      expect(other.state.verdict).toBe('Not quite')
      expect(said(other.lesson.card)).toBe('0 of 5 tunes with chords')
      expect(boxes(other).marks!.map(({ fits }) => fits)).toEqual(all.map((_, i) => i !== last))
    }
  })

  it('names for each box that does not fit exactly the chords that do', () => {
    const game = chords()
    game.lesson.pick(0)
    fill(game, 0, (_, fitting) => [1, 4, 5].find(step => !fitting.includes(step))!)
    game.lesson.check()
    expect(boxes(game).marks).toEqual(accepted(0).map(accepted => ({ fits: false, accepted })))
    expect(game.state.result.text).toBe('24 boxes do not fit. Each one names the chords that do.')
    const right = chords()
    right.lesson.pick(0)
    fill(right, 0)
    right.lesson.check()
    expect(boxes(right).marks!.every(({ fits }) => fits)).toBe(true)
  })

  it('puts a chord in the same place of a repeated phrase, but never in the last box', () => {
    const game = chords()
    game.lesson.pick(0)
    game.lesson.fill(0, 4)
    expect(boxes(game).chosen.flatMap((step, i) => step ? [i] : [])).toEqual([0, 16])
    // Phrase 2 ends the tune when it comes again.
    game.lesson.fill(7, 4)
    expect([7, 23].map(i => boxes(game).chosen[i])).toEqual([4, undefined])
    game.lesson.fill(23, 1)
    expect([7, 23].map(i => boxes(game).chosen[i])).toEqual([4, 1])
    game.lesson.fill(16, 1)
    expect(boxes(game).chosen[0]).toBe(1)
  })

  it('plays the tune on the flute with the clarinet chords chosen so far, and with all of them after Check', () => {
    const game = chords()
    game.lesson.pick(1)
    const clarinet = (heard: Heard[]) => {
      const notes = notesOf(heard, 'clarinet')
      return [...new Set(notes.map(({ at }) => at))].map(at => [at / beat / 4, notes.filter(note => note.at === at).map(({ pitch }) => pitch)])
    }
    const first = game.play()
    expect(clarinet(first)).toEqual([])
    expect(from(first).melody).toEqual(wholeTune(tunes[1]!).notes)
    game.lesson.fill(2, 5)
    game.lesson.again()
    expect(clarinet(game.play())).toEqual([[2, chordNotes(60, 5)]])
    // A chord chosen while the tune plays joins at its box.
    game.lesson.again()
    game.state.here.push = box => {
      if (box === 2) game.lesson.fill(5, 1)
      return box
    }
    expect(clarinet(game.play())).toEqual([[2, chordNotes(60, 5)], [5, chordNotes(60, 1)]])
    fill(game, 1)
    game.lesson.check()
    const heard = game.play()
    expect(clarinet(heard)).toEqual(accepted(1).map(([step], i) => [i, chordNotes(60, step!)]))
    expect(from(heard).melody).toEqual(wholeTune(tunes[1]!).notes)
    expect(new Set(notesOf(heard).map(({ voice }) => voice))).toEqual(new Set(['flute', 'clarinet']))
    // The melody stays clear above the chords.
    expect(Math.max(...notesOf(heard, 'clarinet').map(({ gain }) => gain!))).toBeLessThan(keyGain / 2)
    expect(harmonyGain).toBeLessThan(chordGain)
  })

  it('does not count with Slower, Play with me or the easier retry, which leaves four boxes open', () => {
    for (const help of ['slow', 'assist'] as const) {
      const game = chords()
      game.lesson.pick(1)
      if (help === 'slow') game.state.slow = true
      if (help === 'slow') game.lesson.again()
      else game.lesson.assist()
      const heard = game.play()
      // The guide plays chords that fit.
      expect(notesOf(heard, 'clarinet')).toHaveLength(help === 'assist' ? 3 * 8 : 0)
      fill(game, 1)
      game.lesson.check()
      expect(game.state.verdict).toBe('Right')
      expect(game.lesson.done).toBe(0)
      expect(game.state.result.count).toContain('Practice: this does not count.')
    }
    const game = chords()
    game.lesson.pick(0)
    fill(game, 0)
    game.lesson.fill(23, 5)
    game.lesson.check()
    expect(game.state.result.next).toBe('Easier retry')
    game.lesson.next()
    const { chosen, fixed } = boxes(game)
    expect(chosen.filter(step => step === undefined)).toHaveLength(4)
    expect(chosen[23]).toBeUndefined()
    expect(fixed).toHaveLength(20)
    fixed.forEach(i => expect(accepted(0)[i]).toContain(chosen[i]))
    fill(game, 0)
    expect(boxes(game).chosen.filter((step, i) => fixed.includes(i) && step !== chosen[i])).toEqual([])
    game.lesson.check()
    expect(game.state.verdict).toBe('Right')
    expect(game.lesson.done).toBe(0)
  })

  it('offers the learned tunes, and the Songbook when there is none', () => {
    const { mary } = learned
    const one = chords({}, { mary: mary!, twinkle: { phrases: { 0: 'timed' } } })
    expect(one.state.view!.songs!.map(({ title }) => title)).toEqual(['Mary Had a Little Lamb'])
    const none = chords({}, {})
    expect(none.state.result).toMatchObject({ text: 'Learn a tune in the Songbook first. Then you can add its chords here.', next: 'Songbook' })
    none.lesson.next()
    expect(none.state.places).toEqual(['Songbook'])
  })
})

describe('Lead the band', () => {
  it.each(tunes.map((tune, i) => [titleOf(tune), i] as const))('places every sound of %s from one start at both speeds, and replays the real places', (_, i) => {
    const tune = tunes[i]!
    const { notes, beats } = wholeTune(tune)
    for (const slow of [false, true]) {
      const interval = slow ? 2 * beat : beat
      const game = lead()
      game.state.slow = slow
      game.lesson.pick(i)
      const bass = bassOf(i, ownChords(tune))
      const knocks = upTo(beats).filter(step => [0, 1, 3].includes(step % 4))
      expect(from(game.play(), interval)).toEqual({ melody: notes, bass, steps: upTo(beats), knocks })
      // Not on the beat, but in time.
      const mine = notes.map((note, at) => ({ ...note, at: note.at + (at % 3 - 1) * .1, length: note.length * .8 }))
      const take = from(game.perform(mine, { interval }), interval)
      expect(take).toEqual({ melody: [], bass: moved(bass, 4), steps: upTo(beats + 4), knocks: knocks.map(at => at + 4) })
      expect(game.state.verdict).toBe('Right')
      game.lesson.replay()
      expect(game.state.view!.tune!.replay).toBe('Stop')
      const replay = from(game.play(), interval)
      expect(replay).toMatchObject({ bass: moved(bass, 1), steps: upTo(beats).map(at => at + 1), knocks: knocks.map(at => at + 1) })
      replay.melody.forEach((note, at) => {
        expect(note.pitch).toBe(mine[at]!.pitch)
        expect(note.at).toBeCloseTo(mine[at]!.at + 1, 6)
        expect(note.length).toBeCloseTo(mine[at]!.length, 6)
      })
      expect(game.state.view!.tune!.replay).toBe('Replay')
      expect(!!game.state.saved).toBe(!slow)
    }
  })

  it('has the melody on the flute and the bass on the cello', () => {
    const game = lead()
    game.lesson.pick(0)
    expect(new Set(notesOf(game.play()).map(({ voice }) => voice))).toEqual(new Set(['flute', 'cello']))
    expect(game.lesson.voice).toBe('flute')
  })

  it('takes the bass from the chords of the player, or from the tune', () => {
    const mine = accepted(1).map(steps => steps.at(-1)!)
    expect(mine).not.toEqual(ownChords(tunes[1]!))
    for (const [harmony, steps] of [[{ mary: { chords: mine, done: true } }, mine], [{}, ownChords(tunes[1]!)]] as const) {
      const game = lead({}, harmony)
      game.lesson.pick(1)
      expect(from(game.play()).bass).toEqual(bassOf(1, steps))
    }
  })

  it('counts one right take of each tune without help', () => {
    const game = lead()
    for (const [i, tune] of tunes.entries()) {
      game.lesson.pick(i)
      game.play()
      game.perform(wholeTune(tune).notes)
      expect(game.state.result).toMatchObject({ next: 'All tunes', onward: 'Mix' })
      expect(said(game.lesson.card)).toBe(`${i + 1} of 5 tunes with the band`)
      game.lesson.next()
    }
    for (const help of ['slow', 'assist'] as const) {
      const game = lead()
      game.lesson.pick(1)
      if (help === 'slow') game.state.slow = true
      if (help === 'slow') game.lesson.again()
      else game.lesson.assist()
      game.play()
      game.perform(wholeTune(tunes[1]!).notes)
      expect(game.state.verdict).toBe('Right')
      expect(game.lesson.done).toBe(0)
    }
  })

  it('gives one phrase of the same tune with the whole band as the easier retry, which does not count', () => {
    const game = lead()
    game.lesson.pick(0)
    game.play()
    const { notes } = wholeTune(tunes[0]!)
    game.perform(notes.filter((_, i) => i < 7 || i > 13))
    expect(game.state.result.next).toBe('Easier retry')
    game.lesson.next()
    const phrase = placedPhrases(tunes[0]!)[1]!
    const heard = from(game.play())
    expect(heard).toEqual({
      melody: tunes[0]!.phrases[1], steps: upTo(8), knocks: [0, 1, 3, 4, 5, 7],
      bass: bassOf(0, ownChords(tunes[0]!)).filter(({ at }) => at >= phrase.at && at < phrase.at + 8).map(note => ({ ...note, at: note.at - phrase.at })),
    })
    game.perform(tunes[0]!.phrases[1]!)
    expect(game.state.verdict).toBe('Right')
    expect(game.lesson.done).toBe(0)
    expect(game.state.result.next).toBe('Whole tune')
  })

  it('stops a replay at once and offers it again', () => {
    const game = lead()
    game.lesson.pick(1)
    game.play()
    game.perform(wholeTune(tunes[1]!).notes)
    game.lesson.replay()
    game.play([], 4000)
    game.lesson.replay()
    expect(() => game.play()).toThrow()
    expect(game.state.phase).toBe('confirmed')
    expect(game.state.view!.tune!.replay).toBe('Replay')
  })

  it('keeps no take after the player leaves, and saves none of its notes', () => {
    const game = lead()
    game.lesson.pick(1)
    game.play()
    game.perform(wholeTune(tunes[1]!).notes)
    expect(game.state.saved).toEqual({ mary: 'timed' })
    game.lesson.stage()
    expect(game.state.view!.tune!.replay).toBeUndefined()
    expect(game.state.graph).toBeUndefined()
    game.lesson.pick(1)
    expect(game.state.view!.tune!.replay).toBeUndefined()
  })

  it('goes on with its steps without timing and says notes only', () => {
    const game = lead({}, {}, null)
    game.lesson.pick(1)
    game.play()
    const { notes } = wholeTune(tunes[1]!)
    game.perform(notes.map(note => ({ ...note, at: note.at + .3 })))
    expect(game.state.verdict).toBe('Right')
    expect(game.state.saved).toEqual({ mary: 'notes' })
    expect(said(game.lesson.card)).toBe('1 of 5 tunes with the band, notes only')
    game.state.correction = 0
    game.lesson.tryAgain()
    game.perform(notes)
    expect(game.state.saved).toEqual({ mary: 'timed' })
  })
})

describe('the sound of the band', () => {
  const cello = (pitch: number) => sung('cello', pitch, callLength())

  it('has cello notes in tune, at most 2 semitones from a recording', async () => {
    const play = await player()
    for (const [pitch, name] of [[48, 'cello-d3'], [53, 'cello-f3'], [55, 'cello-a3'], [58, 'cello-a3']] as const) {
      expect(nearest('cello', pitch).name).toBe(name)
      expect(Math.abs(nearest('cello', pitch).pitch - pitch)).toBeLessThanOrEqual(2)
      expect(Math.abs(cents(cello(pitch), pitch)), name).toBeLessThan(15)
      expect(jump(cello(pitch)), name).toBeLessThan(1.6)
      joins(play({ voice: 'cello', pitch }, 2 * callLength()), callLength(), pitch, `${name} ${pitch}`)
    }
  })

  // One buffer for each note, held as long as the game holds it.
  const held = new Map<string, Float32Array>()
  const factors = new Map<string, number>()
  function sample({ voice, pitch }: Note, ms: number) {
    const name = [voice, pitch, ms].join()
    let out = held.get(name)
    if (!out) {
      const data = sung(voice, pitch, callLength(), voice !== 'cello')
      const { start, end } = sustainLoop(data, rate, voice === 'cello' ? .008 : undefined)
      const long = ms > callLength()
      held.set(name, out = Float32Array.from({ length: Math.round(ms / 1000 * rate) }, (_, i) => data[!long || i < end ? i : start + (i - start) % (end - start)]!))
    }
    return out
  }
  function mixed(cues: readonly Cue[], beats: number) {
    const out = new Float32Array(Math.ceil((beats + 2) * beat / 1000 * rate))
    for (const { at, sound, gain = 1, sustain } of cues) {
      let factor = gain
      if (typeof sound === 'object' && 'beside' in sound && sound.beside) {
        const pitches = [sound.pitch, sound.beside].flat().sort((a, b) => a - b)
        const [one, two, three] = factors.has(pitches.join()) ? [] : pitches.map(pitch => sung(sound.voice, pitch, callLength(), true))
        if (one) factors.set(pitches.join(), balance(one, two!, rate, three))
        factor *= factors.get(pitches.join())!
      }
      const data = typeof sound === 'string' ? recording(sound) : sample(sound as Note, sustain!)
      const first = Math.round(at / 1000 * rate)
      for (let i = 0; i < data.length && first + i < out.length; i++) out[first + i]! += data[i]! * factor
    }
    return out
  }

  it('stays below .9 in every tune, with chords and with the band, also while two keys overlap', () => {
    for (const tune of tunes) {
      const { notes, beats } = wholeTune(tune)
      // Each key stays down for a quarter beat of the next note.
      const melody = notes.map(({ pitch, at, length }): Cue => ({ at: at * beat, sound: { voice: 'flute', pitch }, gain: keyGain, sustain: (length + .25) * beat }))
      const steps = upTo(beats).map((at): Cue => ({ at: at * beat, sound: 'step', gain: softStep }))
      expect(peak(mixed([...melody, ...steps, ...bandCues(tune, ownChords(tune), beat)], beats)), titleOf(tune)).toBeLessThan(.9)
      const harmony = boxesOf(tune).flatMap(({ at }, i) => {
        const pitches = chordNotes(tune.home, ownChords(tune)[i]!)
        return pitches.map((pitch): Cue => ({ at: at * beat, sustain: tune.box * beat, gain: harmonyGain, sound: { voice: 'clarinet', pitch, beside: pitches.filter(other => other !== pitch) } }))
      })
      expect(peak(mixed([...melody, ...harmony], beats)), titleOf(tune)).toBeLessThan(.9)
    }
  }, 30_000)
})
