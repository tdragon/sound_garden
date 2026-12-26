import { describe, expect, it } from 'vitest'
import { BirdRow, boxShortcut, chordShortcut, Choices, pianoShortcut, shortcut } from '../src/controls'

// The event of a key on a US keyboard.
const us = (key: string) => ({ key, code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key })

describe('garden controls', () => {
  it('auditions without committing and confirms only the latest position once', () => {
    const choices = new Choices(['flute', 'trumpet'])
    expect(choices.confirm()).toBeUndefined()
    expect(choices.audition(0)).toBe('flute')
    expect(choices.audition(1)).toBe('trumpet')
    expect(choices.confirm()).toEqual({ position: 1, voice: 'trumpet' })
    expect(choices.confirm()).toBeUndefined()
  })

  it('resets the last audition even when a new pair keeps the same order', () => {
    const choices = new Choices(['a', 'b'])
    choices.audition(0)
    choices.setPair(['a', 'b'])
    expect(choices.confirm()).toBeUndefined()
    expect(choices.audition(0)).toBe('a')
    choices.setPair(['c', 'd'])
    expect(choices.confirm()).toBeUndefined()
    expect(choices.audition(1)).toBe('d')
  })

  it('maps keys 1 to 4 to the bird at that place and leaves native keys alone', () => {
    expect(['1','2','3','4'].map(key => shortcut(us(key)))).toEqual([1,2,3,4])
    expect(['R','s','Escape','M'].map(key => shortcut(us(key)))).toEqual(['again','slow','pause-toggle','mute'])
    for (const key of ['0', '5', ' ', 'ArrowLeft', 'ArrowRight', 'Enter', 'Tab']) {
      expect(shortcut(us(key))).toBeUndefined()
    }
  })

  it('gives S to the piano and Slower to Shift+S while the keys are on screen, on any layout', () => {
    const press = (key: string, code: string, shiftKey = false) => pianoShortcut({ key, code, shiftKey })
    for (const [key, code] of [['s', 'KeyS'], ['ы', 'KeyS'], ['o', 'KeyS'], ['a', 'KeyA'], ['r', 'KeyK']] as const) {
      expect(press(key, code)).toBeUndefined()
    }
    for (const key of ['S', 'Ы']) expect(press(key, 'KeyS', true)).toBe('slow')
    expect([press('r', 'KeyR'), press('m', 'KeyM'), press('Escape', 'Escape')]).toEqual(['again', 'mute', 'pause-toggle'])
  })

  it('gives 1, 4 and 5 to the chords of Chord changes only', () => {
    const press = (key: string, code = `Digit${key}`, shiftKey = false) => chordShortcut({ key, code, shiftKey })
    expect(['1', '2', '3', '4', '5', '6'].map(key => press(key))).toEqual([1, undefined, undefined, 4, 5, undefined])
    expect([press('s', 'KeyS'), press('S', 'KeyS', true), press('r', 'KeyR'), press('m', 'KeyM')]).toEqual([undefined, 'slow', 'again', 'mute'])
    expect(shortcut(us('5'))).toBeUndefined()
    expect(pianoShortcut({ key: '5', code: 'Digit5', shiftKey: false })).toBeUndefined()
  })

  it('gives 1, 4 and 5 to the boxes of Add the chords, and no number to a bird there', () => {
    expect(['1', '2', '3', '4', '5', '6'].map(key => boxShortcut(us(key)))).toEqual([1, undefined, undefined, 4, 5, undefined])
    expect(['r', 'S', 'm', 'Escape'].map(key => boxShortcut(us(key)))).toEqual(['again', 'slow', 'mute', 'pause-toggle'])
  })

  it('finds R, S and M by the physical key on a Russian layout', () => {
    for (const read of [shortcut, boxShortcut]) {
      for (const [r, s, m] of ['кыь', 'КЫЬ']) {
        expect([read({ key: r!, code: 'KeyR' }), read({ key: s!, code: 'KeyS' }), read({ key: m!, code: 'KeyM' })]).toEqual(['again', 'slow', 'mute'])
      }
      expect(read({ key: 'й', code: 'KeyQ' })).toBeUndefined()
    }
  })

  it('keeps S for the piano on a Russian layout, and gives Again, mute and Shift+S', () => {
    for (const read of [pianoShortcut, chordShortcut]) {
      const press = (key: string, code: string, shiftKey = false) => read({ key, code, shiftKey })
      expect([press('к', 'KeyR'), press('ь', 'KeyM'), press('ы', 'KeyS'), press('Ы', 'KeyS', true)]).toEqual(['again', 'mute', undefined, 'slow'])
    }
  })

  it('counts only the letter of a Latin key, wherever it is', () => {
    for (const read of [shortcut, boxShortcut]) {
      expect(['KeyR', 'KeyS', 'KeyM'].map(code => read({ key: 'o', code }))).toEqual([undefined, undefined, undefined])
      expect([read({ key: 'r', code: 'KeyO' }), read({ key: 's', code: 'KeyM' }), read({ key: 'm', code: 'KeyR' })]).toEqual(['again', 'slow', 'mute'])
    }
  })

  it('moves the selected bird one place at a time and keeps it selected', () => {
    const row = new BirdRow(3)
    row.move(1)
    expect([row.order, row.selected]).toEqual([[0, 1, 2], undefined])
    expect(row.select(1)).toBe(1)
    row.move(-1)
    row.move(-1)
    expect([row.order, row.selected]).toEqual([[1, 0, 2], 0])
    // A place now holds another bird.
    expect(row.select(1)).toBe(0)
  })
})
