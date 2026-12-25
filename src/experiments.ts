import type { Cue, GardenAudio } from './audio'
import type { GardenAction, mountGarden } from './garden'
import type { Interruption } from './interruption'
import { isBlack, namesOf } from './keyboard'
import type { Waves } from './sounds'

type Garden = Pick<ReturnType<typeof mountGarden>, 'showKeys' | 'wave'>

export type ExperimentView =
  | { name: 'Slide two tones', hz: number, texts: readonly string[] }
  | {
    name: 'Hidden notes', part: 0 | 1, texts: readonly string[]
    // The hidden notes of the low note that were heard, from 1.
    found: readonly number[]
    // The pairs that were heard, and the one that is drawn.
    pairs: readonly number[]
    drawn?: number
  }

// ---- Slide two tones

export const tones = { from: 440, to: 600 }
// What the player hears in each range of distances, in Hz.
const ranges = [
  { from: 1, to: 10, text: 'The sound swells and fades. The two waves help each other, then cancel each other.' },
  { from: 20, to: 60, text: 'The wobble is now too fast to follow, so it sounds rough.' },
  { from: 120, to: 160, text: 'Now most people hear two separate notes.' },
]
// How long a range sounds before its text, in ms.
const stay = 2000

// The still picture for reduced motion: half a second of both tones from the start.
export function stillWave(hz: number, rate = 48000) {
  return Float32Array.from({ length: rate / 2 }, (_, i) =>
    (Math.sin(2 * Math.PI * tones.from * i / rate) + Math.sin(2 * Math.PI * hz * i / rate)) / 2)
}

export class SlideTones {
  private hz = tones.from
  private heard = new Set<number>()
  private range = -1
  private since = 0

  constructor(private garden: Garden, private audio: Pick<GardenAudio, 'steady' | 'tune' | 'wave' | 'reading'>, private interruption: Interruption,
    private still = matchMedia('(prefers-reduced-motion: reduce)')) {}

  open() {
    this.hz = tones.from
    this.heard.clear()
    this.again()
  }

  again() {
    this.interruption.phrase(() => this.again())
    this.range = -1
    this.enter()
    this.show()
    this.audio.steady(tones.from, this.hz, () => this.frame())
  }

  slide(hz: number) {
    this.hz = hz
    this.audio.tune(hz)
    this.enter()
    this.show()
  }

  private enter() {
    const apart = this.hz - tones.from
    const range = ranges.findIndex(({ from, to }) => apart >= from && apart <= to)
    if (range === this.range) return
    this.range = range
    this.since = this.audio.reading().audio
  }

  private frame() {
    if (!this.still.matches) this.garden.wave(this.audio.wave()!)
    if (this.range < 0 || this.heard.has(this.range) || this.audio.reading().audio - this.since < stay) return
    this.heard.add(this.range)
    this.show()
  }

  private show() {
    const texts = ranges.flatMap(({ text }, i) => this.heard.has(i) ? [text] : [])
    this.garden.showKeys('playing', 'Move the slider and listen.', { low: 60, experiment: { name: 'Slide two tones', hz: this.hz, texts } })
    if (this.still.matches) this.garden.wave(stillWave(this.hz))
  }
}

// ---- Hidden notes

const hertz = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12)
export const lowNote = 48
// The low note and its five hidden notes, in Hz. The higher ones are quieter.
export const partials = (pitch: number) => Array.from({ length: 6 }, (_, i) => ({ hz: hertz(pitch) * (i + 1), gain: .09 / Math.sqrt(i + 1) }))
// The key nearest to a pitch in Hz.
export const nearestKey = (hz: number) => Math.round(69 + 12 * Math.log2(hz / 440))
const full = (pitch: number) => namesOf(pitch)[0]! + (Math.floor(pitch / 12) - 1)

export interface Touch { kind: 'match' | 'rub', left: number, right: number }

// Which of the first six notes inside two tones meet. Notes count from 0, the base.
export function touches(left: number, right: number): Touch[] {
  return partials(left).flatMap((one, i) => partials(right).flatMap((two, j): Touch[] => {
    const cents = Math.abs(1200 * Math.log2(two.hz / one.hz))
    return cents > 150 ? [] : [{ kind: cents <= 15 ? 'match' : 'rub', left: i, right: j }]
  }))
}

export const pairs = [
  { name: 'Fifth', notes: [60, 67] }, { name: 'Minor second', notes: [60, 61] },
] as const satisfies readonly { name: string, notes: readonly [number, number] }[]

const wave = (waves: Waves['waves'], ms = 1200): Waves => ({ voice: 'generated', waves, ms })
const overtones = 'One note holds quieter, higher notes. They are called overtones.'
const nearly = 'Hidden note 4 is only close to E5: it sounds a little lower than the key.'
const rough = 'In a fifth, some hidden notes match. In a minor second, they rub against each other, and you hear that as rough.'

export class HiddenNotes {
  private part: 0 | 1 = 0
  private found: number[] = []
  private pairs: number[] = []
  private drawn?: number

  constructor(private garden: Garden, private play: (cues: Cue[]) => void, private interruption: Interruption) {}

  open() {
    this.part = 0
    this.found = []
    this.pairs = []
    this.drawn = undefined
    this.again()
  }

  again() { this.turn(this.part) }

  turn(part: 0 | 1) {
    this.part = part
    this.interruption.phrase(() => this.again())
    this.show()
    // The second part waits for the player.
    this.play(part ? [] : [{ at: 0, sound: wave(partials(lowNote)) }])
  }

  // One hidden note alone, then the whole low note.
  hear(note: number) {
    if (!note) return this.turn(0)
    this.play([{ at: 0, sound: wave([partials(lowNote)[note]!]) }, { at: 1400, sound: wave(partials(lowNote)) }, {
      at: 2600, draw: () => {
        if (!this.found.includes(note)) this.found.push(note)
        this.show()
      },
    }])
  }

  pair(which: number) {
    this.play([{ at: 0, sound: wave(pairs[which]!.notes.flatMap(partials), 2000) }, {
      at: 2000, draw: () => {
        if (!this.pairs.includes(which)) this.pairs.push(which)
        this.drawn = which
        this.show()
      },
    }])
  }

  // The two notes of a mark, without the rest of their tones.
  touch(which: number) {
    const [left, right] = pairs[this.drawn!]!.notes
    const mark = touches(left, right)[which]!
    this.play([{ at: 0, sound: wave([partials(left)[mark.left]!, partials(right)[mark.right]!], 2000) }])
  }

  private show() {
    const { part, found, drawn } = this
    this.garden.showKeys('playing', part ? 'Play both pairs. Then tap a mark to hear its two notes.' : 'Press a hidden note. Then the low note plays again.', {
      low: 60, experiment: {
        name: 'Hidden notes', part, found: [...found], pairs: [...this.pairs], drawn,
        texts: part ? this.pairs.length > 1 ? [rough] : [] : [...found.length ? [overtones] : [], ...found.includes(4) ? [nearly] : []],
      },
    })
  }
}

// ---- On the page

// Two octaves from C4. Only the notes that were heard are marked.
function keyboard(found: readonly number[]) {
  const whole = 24
  const marked = new Map(found.map(note => [nearestKey(partials(lowNote)[note]!.hz), note]))
  const pitches = Array.from({ length: 24 }, (_, i) => 60 + i)
  const left = (pitch: number) => pitches.filter(other => other < pitch && !isBlack(other)).length * whole
  const key = (pitch: number) => {
    const black = isBlack(pitch)
    const [x, width, height] = black ? [left(pitch) - 7, 14, 50] : [left(pitch), whole, 84]
    const note = marked.get(pitch)
    return `<rect class="${black ? 'ebony' : 'ivory'}${note ? ' found' : ''}" x="${x}" y="1" width="${width}" height="${height}" rx="3"/>${
      note ? `<text x="${x + width / 2}" y="62">${note}</text><text x="${x + width / 2}" y="78">${full(pitch)}</text>` : ''}`
  }
  return `<svg viewBox="-1 0 ${14 * whole + 2} 87" aria-hidden="true">${
    [...pitches.filter(pitch => !isBlack(pitch)), ...pitches.filter(isBlack)].map(key).join('')}</svg>`
}

const size = { width: 320, height: 292, left: 62, right: 258, step: 46 }

// Both tones as columns of notes at their heights, with a button for each mark between them.
function columns(which: number) {
  const notes: readonly [number, number] = pairs[which]!.notes
  const [low, high] = [Math.log2(hertz(60)), Math.log2(hertz(67) * 6)]
  const y = (hz: number) => +(size.height - 14 - (Math.log2(hz) - low) / (high - low) * (size.height - 50)).toFixed(1)
  const heights = notes.map(pitch => partials(pitch).map(({ hz }) => y(hz)))
  const all = touches(...notes)
  // The marks stand near their notes, but far enough apart for a finger. The lowest one comes first.
  let above = size.height + size.step / 2
  const places = all.map(({ left, right }) => above = Math.min(above - size.step, (heights[0]![left]! + heights[1]![right]!) / 2))
  const at = places.map((place, i) => Math.max(place, size.step / 2 + (places.length - 1 - i) * size.step))
  const middle = size.width / 2
  const named = notes.map(full)
  const told = all.map(({ kind, left, right }) => `Note ${left + 1} of ${named[0]} ${kind === 'match' ? 'matches' : 'rubs against'} note ${right + 1} of ${named[1]}`)
  return {
    text: `The first six notes inside ${named.join(' and ')}, from low to high. ${told.join('. ')}.`,
    html: `<svg viewBox="0 0 ${size.width} ${size.height}" aria-hidden="true">
      ${all.map(({ kind, left, right }, i) => `<path class="${kind}" d="M${size.left} ${heights[0]![left]}L${middle} ${at[i]}L${size.right} ${heights[1]![right]}"/>`).join('')}
      ${heights.map((column, side) => {
        const x = side ? size.right : size.left
        return `<text class="tone" x="${side ? x + 34 : x - 34}" y="18">${named[side]}</text>` +
          column.map((height, i) => `<path class="note" d="M${x - 14} ${height}h28"/><text x="${side ? x + 24 : x - 24}" y="${height + 4}">${i + 1}</text>`).join('')
      }).join('')}</svg>` + all.map(({ kind }, i) => `<button value="${i}" aria-label="${told[i]}" style="top:${+(at[i]! / size.height * 100).toFixed(2)}%"><i class="${kind}"></i></button>`).join(''),
  }
}

// The filled band between the lowest and highest value of each column of dots.
function paint(canvas: HTMLCanvasElement, data: Float32Array) {
  const { width, height } = canvas
  const brush = canvas.getContext('2d')!
  brush.clearRect(0, 0, width, height)
  brush.fillStyle = '#18764b'
  for (let x = 0; x < width; x++) {
    let [least, most] = [1, -1]
    for (let i = Math.floor(x * data.length / width); i < Math.floor((x + 1) * data.length / width); i++) {
      least = Math.min(least, data[i]!)
      most = Math.max(most, data[i]!)
    }
    brush.fillRect(x, height / 2 * (1 - .96 * most), 1, Math.max(2, height / 2 * .96 * (most - least)))
  }
}

export function mountExperiments(emit: (action: GardenAction) => void) {
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
  const slide = find('#slide')
  const tone = find<HTMLInputElement>('#tone')
  const canvas = find<HTMLCanvasElement>('#wave')
  const hidden = find('#hidden-notes')
  const drawing = find('#columns')
  let drawn: number | undefined

  const move = (hz: number) => emit({ type: 'slide', hz: Math.max(tones.from, Math.min(tones.to, hz)) })
  tone.oninput = () => move(tone.valueAsNumber)
  find('#closer').onclick = () => move(tone.valueAsNumber - 1)
  find('#wider').onclick = () => move(tone.valueAsNumber + 1)
  find('#to-hidden').onclick = () => emit({ type: 'onward', to: 'Hidden notes' })
  find('#to-settle').onclick = () => emit({ type: 'onward', to: 'Settle the clash' })
  for (const [selector, what] of [['#parts', 'part'], ['#inside', 'note'], ['#pairs', 'pair'], ['#columns', 'mark']] as const) {
    find(selector).onclick = ({ target }) => {
      const button = (target as Element).closest('button')
      if (button) emit({ type: 'explore', what, which: Number(button.value) })
    }
  }

  // Only new lines are added, so a screen reader reads each one once.
  function tell(list: HTMLElement, texts: readonly string[]) {
    if ([...list.children].some((line, i) => line.textContent !== texts[i])) list.replaceChildren()
    for (const text of texts.slice(list.children.length)) {
      const line = document.createElement('p')
      line.textContent = text
      list.append(line)
    }
  }

  return {
    render(view: ExperimentView | undefined, usable: boolean) {
      slide.hidden = view?.name !== 'Slide two tones'
      hidden.hidden = view?.name !== 'Hidden notes'
      if (!view) return
      const section = slide.hidden ? hidden : slide
      if (view.name === 'Slide two tones') {
        const apart = `${view.hz - tones.from} Hz apart`
        tone.value = String(view.hz)
        tone.setAttribute('aria-valuetext', `${view.hz} Hz, ${apart}`)
        tone.style.setProperty('--level', `${(view.hz - tones.from) / (tones.to - tones.from) * 100}%`)
        find('#pitch').textContent = `${view.hz} Hz`
        find('#apart').textContent = apart
      } else {
        const { part, found, pairs: heard } = view
        for (const button of find('#parts').querySelectorAll('button')) button.setAttribute('aria-pressed', String(Number(button.value) === part))
        find('#one').hidden = part !== 0
        find('#two').hidden = part !== 1
        find('#found').innerHTML = keyboard(found)
        find('#found').setAttribute('aria-label', found.length ? `Piano keys. ${[...found].sort().map(note =>
          `Hidden note ${note} is ${note === 4 ? 'close to ' : ''}${full(nearestKey(partials(lowNote)[note]!.hz))}`).join('. ')}.` : 'Piano keys. No hidden note found yet.')
        find('#pairs').querySelectorAll('button').forEach((button, i) => {
          const { name, notes } = pairs[i]!
          button.textContent = heard.includes(i) ? `${name}: ${notes.map(full).join(' and ')}` : `${i ? 'Second' : 'First'} pair`
          button.setAttribute('aria-pressed', String(view.drawn === i))
        })
        find('#meeting').hidden = view.drawn === undefined
        // The buttons stay while the drawing does, so the focus does too.
        if (view.drawn !== drawn) {
          drawn = view.drawn
          const { html, text } = drawn === undefined ? { html: '', text: '' } : columns(drawn)
          drawing.innerHTML = html
          drawing.setAttribute('aria-label', text)
        }
      }
      tell(section.querySelector('.told')!, view.texts)
      for (const control of section.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input')) control.disabled = !usable
    },
    focus() { (slide.hidden ? find('#inside button') : tone).focus({ preventScroll: true }) },
    wave(data: Float32Array) { paint(canvas, data) },
  }
}
