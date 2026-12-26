import { letters } from './keyboard'

export type Position = 0 | 1
export type Pair<T> = readonly [T, T]

export class Choices<T> {
  private last: Position | undefined

  constructor(private pair: Pair<T>) {}

  get order() { return this.pair }

  setPair(pair: Pair<T>) {
    this.pair = pair
    this.clear()
  }

  clear() {
    this.last = undefined
  }

  audition(position: Position) {
    this.last = position
    return this.pair[position]
  }

  confirm() {
    if (this.last === undefined) return
    const position = this.last
    this.clear()
    return { position, voice: this.pair[position] }
  }
}

// Tell the birds of a row apart. A mark says nothing about a note.
export const birdMarks = ['Leaf', 'Star', 'Berry', 'Shell'] as const
export type BirdMark = typeof birdMarks[number]

// Birds in a row, by the order they sang. The selection stays with its bird.
export class BirdRow {
  readonly order: number[]
  private place?: number

  constructor(size: number) {
    this.order = Array.from({ length: size }, (_, bird) => bird)
  }

  get selected() { return this.place }

  select(place: number) {
    this.place = place
    return this.order[place]!
  }

  canMove(by: 1 | -1) { return this.place !== undefined && this.order[this.place + by] !== undefined }

  move(by: 1 | -1) {
    if (this.place === undefined || !this.canMove(by)) return
    const [bird] = this.order.splice(this.place, 1)
    this.place += by
    this.order.splice(this.place, 0, bird!)
  }
}

// A number is the place of a bird on the screen, from the left. A Cyrillic letter counts by its physical key.
export function shortcut({ key, code }: Pick<KeyboardEvent, 'key' | 'code'>) {
  switch (/^\p{Script=Cyrillic}$/u.test(key) ? code.replace('Key', '').toLowerCase() : key.toLowerCase()) {
    case '1': return 1
    case '2': return 2
    case '3': return 3
    case '4': return 4
    case 'r': return 'again'
    case 's': return 'slow'
    case 'm': return 'mute'
    case 'escape': return 'pause-toggle'
  }
}

// The letters of the piano play notes by their place while it is on screen, so Slower needs Shift there.
export function pianoShortcut({ key, code, shiftKey }: Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey'>) {
  const s = key.toLowerCase() === 's'
  if (shiftKey && (s || code === 'KeyS')) return 'slow'
  return s || letters.some(letter => letter === code) ? undefined : shortcut({ key, code })
}

// The three buttons of Chord changes carry the numbers 1, 4 and 5. Its piano is on screen too.
export function chordShortcut(event: Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey'>) {
  const { key } = event
  return key === '1' ? 1 : key === '4' ? 4 : key === '5' ? 5 : key === '2' || key === '3' ? undefined : pianoShortcut(event)
}

// The boxes of Add the chords take the same three numbers, without a piano.
export function boxShortcut(event: Pick<KeyboardEvent, 'key' | 'code'>) {
  const { key } = event
  return key === '5' ? 5 : key === '2' || key === '3' ? undefined : shortcut(event)
}

export function bindInputs(
  stump: HTMLButtonElement, tap: (time: number, input: 'pointer' | 'keyboard') => void, read: (event: KeyboardEvent) => ReturnType<typeof chordShortcut>,
) {
  // A physical tap may also send a zero-detail click. Only filter its immediate echo.
  let lastPhysicalTap = -Infinity
  function physicalTap(event: Event, input: 'pointer' | 'keyboard') {
    lastPhysicalTap = performance.now()
    tap(event.timeStamp, input)
  }
  stump.addEventListener('click', event => {
    if (event.detail !== 0 || stump.disabled || performance.now() - lastPhysicalTap < 100) return
    tap(event.timeStamp, 'keyboard')
  })
  stump.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0 && !stump.disabled) {
      stump.focus({ preventScroll: true })
      physicalTap(event, 'pointer')
    }
  })
  document.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing ||
        document.querySelector('dialog[open]')) return
    const id = read(event)
    const onStump = event.target === stump && (event.key === ' ' || event.key === 'Enter')
    if (!id && !onStump && !(event.repeat && event.key === 'Enter')) return
    event.preventDefault()
    if (event.repeat) return
    if (onStump && !stump.disabled) physicalTap(event, 'keyboard')
    if (id) {
      const place = typeof id === 'number'
      const button = [...document.querySelectorAll<HTMLButtonElement>(place ? `[data-place="${id}"]` : '#' + id)]
        .find(button => !button.closest('[hidden]'))
      if (button && !button.disabled) {
        if (place) button.focus()
        button.click()
      }
    }
  })
}
