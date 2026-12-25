import type { mountGarden } from './garden'
import type { Interruption } from './interruption'
import type { Player } from './sounds'

// The physical keys that play the piano from left to right, whatever letters are printed on them.
export const letters = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK'] as const
// The tune games have two keys more, C♯5 and D5, by their place too.
export const tuneLetters = [...letters, 'KeyO', 'KeyL'] as const

const scale = [['C'], ['C♯', 'D♭'], ['D'], ['D♯', 'E♭'], ['E'], ['F'], ['F♯', 'G♭'], ['G'], ['G♯', 'A♭'], ['A'], ['A♯', 'B♭'], ['B']] as const
// One name for a white key, two for a black one.
export const namesOf = (pitch: number): readonly string[] => scale[pitch % 12]!
export const isBlack = (pitch: number) => namesOf(pitch).length > 1

// Half the width of a black key, in white keys.
const half = .336

// The keys from `low` up, 13 of them or more. A place says nothing about a note.
export function keysFrom(low: number, size: number = letters.length) {
  const counts = { white: 0, black: 0 }
  // A black key at an end needs room for its outer half.
  const edge = isBlack(low) ? half : 0
  const keys = Array.from({ length: size }, (_, step) => {
    const black = isBlack(low + step)
    const place = black ? `Black key ${++counts.black}` : `White key ${++counts.white}`
    // The white keys left of this one place it.
    return { code: letters[step], step, black, place, left: edge + counts.white - (black ? 0 : 1) }
  })
  return { keys, width: edge + counts.white + (isBlack(low + size - 1) ? half : 0) }
}

// The keys from C to C.
export const { keys } = keysFrom(60)

// The five notes of Named notes, C4 to G4, and their places on the treble staff in words.
export const staffPitches = [60, 62, 64, 65, 67] as const
export const staffPlaces: Readonly<Record<number, string>> = {
  60: 'on the short line below the staff', 62: 'just below the staff', 64: 'on the bottom line of the staff',
  65: 'in the lowest space of the staff', 67: 'on the second line of the staff from below',
}

export interface StaffNote {
  pitch: number
  // 'asked' is a note that is the question itself.
  kind: 'heard' | 'yours' | 'asked'
  // From the left. An own note stands right of the heard one of its column.
  column: number
  name?: string
}

// A treble staff with five free places from C4 to G4, or with these notes.
export function staff(notes?: readonly StaffNote[]) {
  const y = (pitch: number) => 70 - 5 * staffPitches.findIndex(place => place === pitch)
  const head = (pitch: number, x: number, kind: string, place = '') => `<g class="${kind}"${place}>
    ${pitch === 60 ? `<path class="line" d="M${x - 12} 70h24"/>` : ''}<ellipse cx="${x}" cy="${y(pitch)}" rx="7" ry="5"/></g>`
  const middle = (i: number) => 57 + 46 * i
  return `<svg viewBox="0 0 264 ${notes ? 98 : 84}" aria-hidden="true">
    ${[20, 30, 40, 50, 60].map(line => `<path class="line" d="M2 ${line}H262"/>`).join('')}
    <path class="clef" d="M15 53C10 52 10 44 15 44C22 44 23 56 15 58C5 60 1 50 6 42C10 35 19 30 19 18C19 9 14 9 12 17C10 26 16 52 17 67C18 76 8 77 8 70"/>
    ${notes ? notes.map(({ pitch, kind, column, name }) => {
      const x = 74 + 96 * column + (kind === 'yours' ? 38 : 0)
      return head(pitch, x, kind) + (name ? `<text class="${kind}" x="${x}" y="93">${name}</text>` : '')
    }).join('') : staffPitches.map((pitch, i) => head(pitch, middle(i), 'spot', ` data-place="${pitch}"`)).join('')}
  </svg>`
}

// Which inputs hold which key. A key sounds while at least one of them holds it.
export class Holds {
  private inputs = new Map<string, number>()

  // `start` and `stop` also get the time of the event, and `start` the input that began the sound.
  constructor(private start: (key: number, time: number, input: string) => void, private stop: (key: number, time: number) => void) {}

  has(key: number) { return [...this.inputs.values()].includes(key) }

  down(input: string, key: number, time = performance.now()) {
    if (this.inputs.has(input)) return
    const sounding = this.has(key)
    this.inputs.set(input, key)
    if (!sounding) this.start(key, time, input)
  }

  up(input: string, time = performance.now()) {
    const key = this.inputs.get(input)
    if (key === undefined) return
    this.inputs.delete(input)
    if (!this.has(key)) this.stop(key, time)
  }

  clear() {
    const held = new Set(this.inputs.values())
    this.inputs.clear()
    for (const key of held) this.stop(key, performance.now())
  }
}

// How long a key sounds that a screen reader activates without a press and a release.
const touched = 600

// Plays the key buttons by touch, mouse and the computer keyboard. `start` and `stop` get the
// number of a key from the left. A disabled button plays nothing. `codes` are the letters of the open keyboard.
export function bindPiano(buttons: readonly HTMLButtonElement[], start: (key: number, time: number, input: string) => void,
  stop: (key: number, time: number) => void, codes: () => readonly string[] = () => letters) {
  const holds = new Holds(start, stop)
  const playable = (key: number) => !buttons[key]!.disabled && !buttons[key]!.closest('[hidden]') && !document.querySelector('dialog[open]')
  const down = (input: string, key: number, time: number) => {
    if (!playable(key)) return
    focusable(key)
    holds.down(input, key, time)
  }

  // Tab reaches one key, the arrow keys the others.
  function focusable(key: number) { buttons.forEach((button, i) => { button.tabIndex = i === key ? 0 : -1 }) }
  const current = () => buttons.findIndex(button => button.tabIndex === 0)

  buttons.forEach((button, key) => {
    button.addEventListener('pointerdown', event => { if (event.button === 0) down('pointer ' + event.pointerId, key, event.timeStamp) })
    button.addEventListener('contextmenu', event => event.preventDefault())
    button.addEventListener('click', event => {
      if (event.detail) return
      down('click', key, event.timeStamp)
      setTimeout(() => holds.up('click'), touched)
    })
  })
  // A finger can leave the key before it goes up. It never slides to the next one.
  for (const type of ['pointerup', 'pointercancel'] as const) {
    document.addEventListener(type, event => holds.up('pointer ' + event.pointerId, event.timeStamp))
  }
  document.addEventListener('keydown', event => {
    // While Command is down, macOS does not report the release of another key.
    if (event.key === 'Meta') holds.clear()
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
    const focused = buttons.indexOf(event.target as HTMLButtonElement)
    const letter = codes().indexOf(event.code)
    const arrow = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (letter >= 0 && !(event.shiftKey && event.code === 'KeyS')) {
      if (!event.repeat) down(event.code, letter, event.timeStamp)
    } else if (focused >= 0 && (event.key === ' ' || event.key === 'Enter')) {
      event.preventDefault()
      if (!event.repeat) down(event.code, focused, event.timeStamp)
    } else if (arrow && !(event.target as Element).matches('input, select')) {
      let next = focused < 0 ? current() : focused + arrow
      while (buttons[next] && !playable(next)) next += arrow
      if (!buttons[next]) return
      event.preventDefault()
      focusable(next)
      buttons[next]!.focus()
    }
  })
  document.addEventListener('keyup', event => {
    if (event.key === ' ' && buttons.includes(event.target as HTMLButtonElement)) event.preventDefault()
    holds.up(event.code, event.timeStamp)
  })
  window.addEventListener('blur', () => holds.clear())
  return { clear: () => holds.clear(), focusable, current }
}

export interface FreeKeys { voice: Player, low: 60 | 72, names: boolean }

// Play the keys: the whole keyboard with no question, count or review.
export class KeyPlay {
  private keys: FreeKeys = { voice: 'flute', low: 60, names: true }

  constructor(
    private garden: Pick<ReturnType<typeof mountGarden>, 'showKeys'>, private stop: () => void,
    private interruption: Interruption, private prepare: (voice: Player, low: number) => void,
  ) {}

  get voice() { return this.keys.voice }

  open() {
    this.keys = { voice: 'flute', low: 60, names: true }
    this.again()
  }

  adjust(change: Partial<FreeKeys>) {
    this.keys = { ...this.keys, ...change }
    this.again()
  }

  again() {
    const { voice, low } = this.keys
    this.interruption.phrase(() => this.again())
    this.stop()
    this.prepare(voice, low)
    this.garden.showKeys('playing', 'Play any key. It sounds until you let go.', { low, free: this.keys })
  }
}
