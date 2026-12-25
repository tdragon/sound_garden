import { describe, expect, it } from 'vitest'
import { Choices, shortcut } from '../src/controls'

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

  it('maps shortcuts by screen position and leaves native keys alone', () => {
    expect(['1','2','R','s','Escape','M'].map(shortcut))
      .toEqual(['left','right','again','slow','pause-toggle','mute'])
    for (const key of ['3', ' ', 'ArrowLeft', 'ArrowRight', 'Enter', 'Tab']) {
      expect(shortcut(key)).toBeUndefined()
    }
  })
})
