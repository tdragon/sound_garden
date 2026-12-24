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

export function bindInputs(stump: HTMLButtonElement, tap: (time: number, input: 'pointer' | 'keyboard') => void) {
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
    const id = shortcut(event.key)
    const onStump = event.target === stump && (event.key === ' ' || event.key === 'Enter')
    if (!id && !onStump && !(event.repeat && event.key === 'Enter')) return
    event.preventDefault()
    if (event.repeat) return
    if (onStump && !stump.disabled) physicalTap(event, 'keyboard')
    if (id) {
      const button = document.querySelector<HTMLButtonElement>(`#${id}, .nest.${id}`)
      if (button && !button.hidden && !button.disabled) {
        if (id === 'left' || id === 'right') button.focus()
        button.click()
      }
    }
  })
}
