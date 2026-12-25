import { describe, expect, it } from 'vitest'
import { countText } from '../src/lessons/assessment'
import { freshNotes, noteRounds, readKeys, reviewNotes } from '../src/lessons/examples'
import { NotesLesson, type KeyProgress } from '../src/lessons/notes'
import { players } from '../src/sounds'
import { keysOpen, said, seeded } from './lesson'

const letters: Record<number, string> = { 60: 'C', 62: 'D', 64: 'E', 65: 'F', 67: 'G' }
const lines: Record<number, string> = {
  60: 'short line below the staff', 62: 'just below the staff', 64: 'bottom line', 65: 'lowest space', 67: 'second line of the staff from below',
}
const right = (pitch: number) => ({ key: pitch, name: letters[pitch]!, place: pitch })
const taught: KeyProgress = { used: [], trials: [], mastered: false, taught: 2 }

function open(progress: KeyProgress | 'none' = taught) {
  const lesson = keysOpen<KeyProgress>((garden, play, interruption, save, host) => new NotesLesson(garden, play, interruption, save, host, progress === 'none' ? undefined : progress))
  // The two notes after middle C.
  const hidden = () => lesson.listen().slice(1).map(({ pitch }) => pitch)
  return { ...lesson, hidden }
}

// Plays counted rounds. `wrong` tells which notes to miss, counted from 0.
function rounds(lesson: ReturnType<typeof open>, count: number, wrong: readonly number[] = []) {
  for (let round = 0; round < count; round++) {
    lesson.lesson.stage()
    lesson.confirm(...lesson.hidden().map((pitch, i) => wrong.includes(2 * round + i) ? { ...right(pitch), name: letters[pitch === 60 ? 62 : 60]! } : right(pitch)))
  }
}

describe('a round of Named notes', () => {
  it('plays middle C and two different notes, and asks for each key, name and staff place', () => {
    const { lesson, state, hidden, confirm, listen } = open()
    lesson.stage()
    expect(state.caption).toBe('A starting note, then two notes.')
    expect(listen()[0]!.pitch).toBe(60)
    const [one, two] = hidden() as [number, number]
    expect(one).not.toBe(two)
    expect(state).toMatchObject({ phase: 'question', caption: 'First note: find its key, name and staff place.' })
    expect(state.view).toMatchObject({ low: 60, active: [60, 62, 64, 65, 67], names: { choices: [{ text: 'C' }, { text: 'D' }, { text: 'E' }, { text: 'F' }, { text: 'G' }] }, places: true })
    lesson.confirm(right(one))
    expect(state.caption).toBe('Second note: find its key, name and staff place.')
    expect(state.result.text).toBe('')
    // The heard notes, then those of the player, with one instrument.
    expect(confirm(right(two))).toEqual([60, one, two, one, two])
    expect(new Set(listen().map(({ voice }) => voice)).size).toBe(1)
    expect(state.verdict).toBe('Right')
    expect(state.result).toMatchObject({ next: 'Next round', count: '2 right notes so far. 6 more needed, 8 notes left in this set.' })
  })

  it('accepts exactly the key, name and place of every played note', () => {
    for (const id of noteRounds.slice(0, 20)) {
      const [one, two] = readKeys(id).notes as [number, number]
      const used = noteRounds.filter(other => other !== id)
      const { lesson, state, hidden, confirm } = open({ ...taught, used })
      lesson.stage()
      expect(hidden()).toEqual([one, two])
      confirm(right(one), right(two))
      expect(state.verdict).toBe('Right')
      expect(state.result.text).toBe(`The first note was ${letters[one]} and the second note was ${letters[two]}.`)
      const { marks } = state.view!
      expect(marks!.staff!.text).toBe([one, two].map(pitch => {
        const place = marks!.staff!.text.split(/(?<=\.) /).find(text => text.startsWith(`${letters[pitch]} is`))!
        expect(place).toContain(lines[pitch])
        return `${place} Your place: ${place.slice(5)}`
      }).join(' '))
      expect(marks!.keys).toEqual([
        { pitch: one, kind: 'heard', order: 1 }, { pitch: two, kind: 'heard', order: 2 },
        { pitch: one, kind: 'yours', order: 1 }, { pitch: two, kind: 'yours', order: 2 },
      ])
    }
  })

  it('names each wrong part of each note, and one wrong part makes the note wrong', () => {
    for (const [slip, text] of [
      [{ key: 62 }, 'key D'], [{ name: 'D' }, 'name D'], [{ place: 62 }, 'staff place D'],
      [{ key: 62, name: 'D', place: 62 }, 'key D, name D and staff place D'],
    ] as const) {
      const used = noteRounds.filter(id => id !== 'notes-flute-64-67')
      const { lesson, state, confirm } = open({ ...taught, used })
      lesson.stage()
      expect(confirm({ ...right(64), ...slip }, right(67))).toEqual([60, 64, 67, 'key' in slip ? 62 : 64, 67])
      expect(state.verdict).toBe('Not quite')
      expect(state.result).toMatchObject({ text: `The first note was E, but you gave ${text}.`, next: 'Easier retry' })
      expect(state.saved!.trials.map(({ correct }) => correct)).toEqual([false, true])
    }
  })

  it('needs 8 right notes in a set of 10, and its count speaks of notes', () => {
    for (const [missed, mastered] of [[[0, 9], true], [[0, 1, 9], false]] as const) {
      const lesson = open()
      rounds(lesson, 5, missed)
      expect(lesson.lesson.count.mastered).toBe(mastered)
      expect(lesson.state.saved!.mastered).toBe(mastered)
      expect(said(lesson.lesson.card)).toBe(mastered ? 'Mastered' : '0 right notes in this set, 8 of 10 needed')
      expect(said(countText(lesson.lesson.count))).toBe(mastered ? 'Mastered: at least 8 of 10 notes right in one set.' :
        'That set ended with 7 right notes, 8 needed. New set: 0 right notes so far. 8 more needed, 10 notes left in this set.')
    }
  })

  it('leaves the count alone after help and an easier retry, and a used round never counts', () => {
    for (const help of ['again', 'slower', 'guided'] as const) {
      const { lesson, state, hidden, confirm, listen } = open()
      if (help === 'slower') state.slow = true
      lesson.stage()
      const notes = hidden()
      if (help === 'again') lesson.again()
      if (help === 'guided') {
        lesson.assist()
        listen()
      } else confirm(...notes.map(right))
      expect(lesson.count.left).toBe(10)
      expect(state.result.count).toContain('Practice: this round does not count.')
    }
    const { lesson, state, listen, confirm } = open()
    lesson.stage()
    confirm({ ...right(60), place: 62 }, right(67))
    const { left } = lesson.count
    lesson.next()
    const [start, note, ...rest] = listen().map(({ pitch }) => pitch)
    expect([start, rest]).toEqual([60, []])
    expect([60, 62]).toContain(note)
    confirm(right(note!))
    expect(state.verdict).toBe('Right')
    expect(state.result.next).toBe('Next round')
    expect(lesson.count.left).toBe(left)
  })

  it('replaces an unanswered heard round after an interruption, and keeps an unheard one', () => {
    const { lesson, state, interruption, listen } = open()
    lesson.stage()
    const first = state.saved!.used.at(-1)
    listen(1)
    interruption.resume()
    expect(state.saved!.used.at(-1)).toBe(first)
    listen(2)
    interruption.resume()
    expect(state.saved!.used.at(-1)).not.toBe(first)
    expect(state.phase).toBe('visitor')
  })
})

describe('the first visit to Named notes', () => {
  it('finds a mystery note, shows letters and the staff, then asks everything about E', () => {
    const { lesson, state, hidden, confirm } = open('none')
    lesson.stage()
    expect(state.caption).toBe('A starting note, then one note.')
    const [mystery, ...more] = hidden()
    expect(more).toEqual([])
    expect([62, 65, 67]).toContain(mystery)
    expect(state.view!.names).toBeUndefined()
    expect(state.view!.places).toBeUndefined()
    // A miss shows no name and repeats the same note.
    const sung = confirm({ key: 60 })
    expect(sung).toEqual([60, mystery, 60])
    expect(state.result).toMatchObject({ text: 'Your key was lower than the note you heard.', next: 'Try again' })
    expect(state.view!.marks!.names.size).toBe(0)
    expect(state.view!.marks!.staff).toBeUndefined()
    lesson.next()
    expect(hidden()).toEqual([mystery])
    confirm({ key: mystery! })
    expect(state.verdict).toBe('Right')
    expect([...state.view!.marks!.names.values()]).toEqual(['C', 'D', 'E', 'F', 'G'])
    expect(state.view!.marks!.staff).toBeDefined()
    lesson.next()
    expect(hidden()).toEqual([64])
    expect(state.view).toMatchObject({ names: { heading: 'Name' }, places: true })
    confirm(right(64))
    expect(lesson.count.left).toBe(10)
    expect(state.saved!.taught).toBe(2)
    lesson.next()
    expect(hidden()).toHaveLength(2)
    // The practice rounds come once.
    const later = open(state.saved!)
    later.lesson.stage()
    expect(later.hidden()).toHaveLength(2)
  })
})

describe('the rounds of Named notes', () => {
  it('return only after every other round, with a new id, and change the instrument', () => {
    expect(noteRounds).toHaveLength(80)
    const random = seeded()
    const used: string[] = []
    for (let i = 0; i < 160; i++) used.push(freshNotes(used, random).id)
    expect(new Set(used.slice(0, 80))).toEqual(new Set(noteRounds))
    expect(new Set(used).size).toBe(160)
    expect(new Set(used.slice(80).map(id => id.split('/')[0]))).toEqual(new Set(noteRounds))
    used.forEach((id, i) => { if (i) expect(readKeys(id).voice).not.toBe(readKeys(used[i - 1]!).voice) })
    expect(new Set(used.map(id => readKeys(id).voice))).toEqual(new Set(players))
  })

  it('return only after every other round, also when the page is loaded again between them', () => {
    let lesson = open()
    for (let i = 0; i < 16; i++) {
      rounds(lesson, 5)
      lesson = open(lesson.state.saved)
    }
    rounds(lesson, 1)
    const { used } = lesson.state.saved!
    expect(new Set(used.slice(0, 80))).toEqual(new Set(noteRounds))
    expect(used).toHaveLength(81)
    expect(used[80]).toMatch(/\/2$/)
  })

  it('asks on days 1, 3 and 7 for what each review names', () => {
    const { lesson, state, hidden, confirm, listen } = open()
    lesson.recall({ day: 1, step: 0 })
    expect(hidden()).toEqual([62])
    confirm(right(62))
    expect(state.recalled).toEqual([true])
    expect(state.result.count).toBe("Review: this does not change the level's count.")
    lesson.recall({ day: 3, step: 0 })
    expect(hidden().sort()).toEqual([65, 67])
    expect(new Set(Array.from({ length: 40 }, () => String(reviewNotes(3, []).notes)))).toEqual(new Set(['65,67', '67,65']))

    lesson.recall({ day: 7, step: 0 })
    expect(listen()).toHaveLength(2)
    const [heard] = hidden()
    expect(state.view!.names).toBeUndefined()
    expect(state.view!.places).toBe(true)
    lesson.confirm({ key: heard, place: heard })
    const { shown, places } = state.view!
    expect(places).toBeUndefined()
    expect(shown).not.toBe(heard)
    expect(confirm({ key: shown })).toEqual([60, heard, shown, heard, shown])
    expect(state.recalled).toEqual([true, true])
    expect(state.verdict).toBe('Right')
    expect(state.result.text).toBe(`The note you heard was ${letters[heard!]} and the note on the staff was ${letters[shown!]}.`)
    expect(lesson.count.left).toBe(10)
  })

  it('fails a review answered with help', () => {
    const { lesson, state, hidden, confirm } = open()
    lesson.recall({ day: 1, step: 0 })
    hidden()
    lesson.again()
    confirm(right(62))
    expect(state.recalled).toEqual([false])
  })
})
