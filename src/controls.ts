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

  reverse() {
    this.setPair([this.pair[1], this.pair[0]])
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

export function shortcut(key: string) {
  switch (key.toLowerCase()) {
    case '1': return 'left'
    case '2': return 'right'
    case 'r': return 'again'
    case 's': return 'slow'
    case 'm': return 'mute'
    case 'escape': return 'pause-toggle'
  }
}

export function bindInputs(stump: HTMLButtonElement, tap: (time: number) => void) {
  stump.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0 && !stump.disabled) {
      stump.focus({ preventScroll: true })
      tap(event.timeStamp)
    }
  })
  // Native keyboard and assistive activation can also produce a click.
  stump.addEventListener('click', event => {
    if (event.detail === 0 && !stump.disabled) tap(event.timeStamp)
  })
  document.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing ||
        document.querySelector('dialog[open]')) return
    const id = shortcut(event.key)
    const onStump = event.target === stump && event.key === ' '
    if (!id && !onStump && !(event.repeat && event.key === 'Enter')) return
    event.preventDefault()
    if (event.repeat) return
    if (onStump && !stump.disabled) tap(event.timeStamp)
    if (id) {
      const button = document.querySelector<HTMLButtonElement>(`#${id}, .nest.${id}`)
      if (button && !button.hidden && !button.disabled) {
        if (id === 'left' || id === 'right') button.focus()
        button.click()
      }
    }
  })
}
