import type { Voice } from './sounds'
import type { Mark } from './comparison'
import { bindInputs, BirdRow, boxShortcut, Choices, chordShortcut, pianoShortcut, shortcut, type BirdMark, type Pair, type Position } from './controls'
import { mountExperiments, type ExperimentView } from './experiments'
import { bindPiano, keysFrom, letters, namesOf, staff, staffPitches, tuneLetters, type FreeKeys, type StaffNote } from './keyboard'
import { language, say, texts, type Language, type Line } from './language'
import { label, type Activity } from './map'
import { parts, type Mix, type PartAction } from './mixer'
import type { BlendStage, ChordStage, KeyStage, PitchStage, TuneStage } from './review'
import type { NoteKind, TuneNote } from './scoring'
import { tolerance } from './timing'

function element<T extends HTMLElement = HTMLElement>(selector: string) {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error(`Missing garden element ${selector}`)
  return node
}

function paintGarden() {
  // Seed the scenery independently of the shuffled voices.
  let seed = 41
  function random() {
    seed = seed * 16807 % 2147483647
    return seed / 2147483647
  }
  function scatter(count: number, draw: (i: number) => string) {
    return Array.from({ length: count }, (_, i) => draw(i)).join('')
  }
  function plant(name: string, x: number, y: number, scale: number, color: string) {
    return `<use href="#${name}" color="${color}" transform="translate(${x} ${y}) rotate(${random()*70-35}) scale(${scale})"/>`
  }
  function bush(x: number, y: number, r: number, fill: string) {
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>` +
      scatter(15, () => {
        const a = random() * Math.PI * 2
        const d = random() * r * .87
        return `<ellipse rx="${r*.043}" ry="${r*.1}" fill="${random()>.5?'#f7ff86':'#125538'}" opacity=".23"
          transform="translate(${x+d*Math.cos(a)} ${y+d*Math.sin(a)}) rotate(${random()*120-60})"/>`
      })
  }
  element('#trees').innerHTML = scatter(31, i => {
    const x = i * 48
    const h = 20 + random() * 55 + Math.abs(x-720) * .12
    return `<ellipse fill="${i%2 ? '#80bf7d':'#74b789'}" cx="${x}" cy="426" rx="${h*.36}" ry="${h}"/>
      <path d="M${x} 443v-${h*.8}" stroke="#689b67" stroke-width="5"/>`
  }) + [0, 1440].map(x => `<g transform="translate(${x} 0) scale(${x ? -1:1} 1)">
    <path d="M-20 620Q78 360 36 94L104 80Q98 280 150 248L246 163Q197 274 116 307L135 588" fill="#946033"/>
    <path d="M16 591Q83 397 65 200M91 305L93 434" stroke="#794621" fill="none" stroke-width="14" stroke-linecap="round"/>
    ${bush(12,164,151,'#338054')}${bush(121,153,100,'#4b9651')}${bush(194,130,73,'#6fb942')}
    ${bush(35,32,175,'#63ae46')}${bush(160,28,115,'#91c945')}${bush(280,31,79,'#a8d956')}
    ${bush(13,399,129,'#327c50')}${bush(130,438,100,'#569d47')}
  </g>`).join('')
  element('#hedge').innerHTML = '<rect y="507" width="1440" height="180" fill="#317c50"/>' +
    scatter(19, i => bush(i*81, 515+random()*34, 91+random()*37, 'url(#bush)')) +
    scatter(26, i => bush(i*59, 633+random()*27, 62+random()*39, i%2 ? '#327e51':'#378752')) +
    scatter(70, i => plant('sprig', i*21, 477+random()*159, .31+random()*.45, i%2?'#63a73f':'#8fc644')) +
    scatter(58, i => plant('flower', random()*1440, 455+random()*173, .32+random()*.46, i%3?'#fffad1':'#ff9679'))
  element('#meadow').innerHTML = scatter(110, i => {
    const x = random()*1440
    const y = 665+random()*235
    if (Math.abs(x-720) < 225) return ''
    return i%4 ? `<path fill="none" stroke="#70a83d" opacity=".62" stroke-width="4"
      stroke-linecap="round" d="M${x} ${y}l-4 -9m10 10 5-6"/>` :
      plant('flower',x,y,.4+random()*.48,'#fffde0')
  })
  element('#border').innerHTML = scatter(20, i => {
    const x = i*76
    const y = 975-235*Math.pow(Math.abs(x-720)/720, 4)
    return bush(x,y,111,i%2?'#257751':'#3e934d') +
      plant('sprig',x,y-52,1.35,'#70b744') +
      plant('flower',x+23,y-87,1.13,i%3?'#ff8b67':'#ffcc39')
  })
}

type Phase = 'entry' | 'listening' | 'preview' | 'visitor' | 'question' | 'echo' | 'feedback' | 'confirmed' | 'playing' | 'waiting' | 'taking' | 'instruction'
export type Place = 'Walk' | 'Woodpecker' | 'Concert' | 'Mix' | 'Review' | 'Stage 1' | 'Stage 2' | 'Stage 3' | PitchStage | KeyStage | BlendStage | ChordStage |
  'Play the keys' | 'Slide two tones' | 'Hidden notes' | TuneStage | 'Songbook' | 'Add the chords' | 'Lead the band'
// What the large sign of a beat activity says.
type Sign = 'listen' | 4 | 3 | 2 | 1 | 'turn' | 'guide'
// Without trusted timing there is no verdict on the answer. The guide leaves the line empty.
type Verdict = 'Right' | 'Not quite' | 'Not scored' | ''
// What a bird question asks for.
type Asking = 'nest' | 'window' | 'both'
export type GardenAction =
  | { type: 'listen' | 'wake' | 'again' | 'retry' | 'assist' | 'next' | 'footsteps' }
  | { type: 'onward', to: Place }
  | PartAction
  | { type: 'tap', time: number, input: 'pointer' | 'keyboard' }
  | { type: 'timing' | 'help' | 'map' | 'begin' }
  | { type: 'visit', to: Activity }
  | { type: 'volume', value: number }
  | { type: 'language', value: Language }
  | { type: 'pause' | 'mute' | 'slow' | 'vibration', value: boolean }
  | { type: 'audition', position: Position, voice: Voice }
  | { type: 'choose', position?: Position, voice?: Voice, window?: Position }
  // A bird of a row by the order it sang, and the birds or moves the player confirmed.
  | { type: 'hear', bird: number }
  | { type: 'confirm', answer: readonly number[] }
  // A piano key goes down or up, and the answer about one note.
  | { type: 'press', pitch: number, time: number, input: 'pointer' | 'keyboard' }
  | { type: 'release', pitch: number, time: number }
  | { type: 'settle', answer: KeyAnswer }
  // The player hears their unfinished answer or one chord, or changes the middle note of a result.
  | { type: 'recite', keys: readonly number[] }
  | { type: 'middle' }
  // The tune games: start or end a take, play or stop its replay, go to the list, pick from it, answer
  // a question, choose a chord for a box and check all of them.
  | { type: 'take' | 'replay' | 'contents' | 'check' }
  | { type: 'pick', which: number }
  | { type: 'reply', choice: string }
  | { type: 'chord', box: number, step: number }
  | { type: 'adjust', change: Partial<FreeKeys> }
  // The second tone of Slide two tones, and what the player opens or hears in Hidden notes.
  | { type: 'slide', hz: number }
  | { type: 'explore', what: 'part' | 'note' | 'pair' | 'mark', which: number }

// Numbered step boxes on one time line. Expected taps fill their box.
export interface Row { first: number, beats: number, onsets: readonly number[] }
type Shape = Mark['kind'] | NoteKind | 'tap'
export interface Graph extends Row {
  marks: readonly { kind: Shape, at: number }[]
  heading?: Line
  note?: Line
  text: Line
}
const legendOf = (marks: readonly { kind: Shape }[]) => (Object.entries(texts().garden.shapes) as [Shape, string][]).filter(([kind]) => marks.some(mark => mark.kind === kind))
  .map(([kind, name]) => `<span><i data-kind="${kind}"></i>${name}</span>`).join('')

// One of the answers to choose from. The id goes into the answer, the text only onto the button.
export interface Choice { id: string, text: Line }

// A take over the notes it should have, one row for each phrase. Places and lengths are in beats. A name is the id of a note.
export interface TuneGraph {
  rows: readonly {
    at: number, beats: number, notes: readonly (TuneNote & { name: string })[]
    marks: readonly (TuneNote & { kind: NoteKind, name?: string })[]
  }[]
  // Every slip in words.
  slips: readonly Line[]
  note?: Line
  text: Line
  question?: { heading: Line, choices: readonly Choice[], chosen?: string }
}

// The height is the pitch. Expected notes are boxes, the player's notes are bars with the shape of their mark.
function staves({ rows }: TuneGraph) {
  const { drawn } = texts().note
  const pitches = rows.flatMap(({ notes, marks }) => [...notes, ...marks].map(({ pitch }) => pitch))
  const low = Math.min(...pitches)
  const span = Math.max(...pitches) - low + 1
  return rows.map(({ at: first, beats, notes, marks }) => {
    const from = Math.min(first, ...marks.map(({ at }) => at))
    const width = Math.max(first + beats, ...marks.map(({ at }) => at + .3)) - from
    const percent = (value: number) => +(value / width * 100).toFixed(2) + '%'
    const place = ({ pitch, at, length }: TuneNote) => `left:${percent(at - from)};width:${percent(Math.min(length, from + width - at))};--height:${+((pitch - low + .5) / span).toFixed(3)}`
    return `<div class="stave">${notes.map(note => `<b style="${place(note)}"></b><small style="left:${percent(note.at - from)};width:${percent(note.length)}">${drawn(note.name)}</small>`).join('')}${
      marks.map(({ kind, name, ...note }) => `<i class="${kind === 'missed' ? 'gap' : 'played'}" style="${place(note)}"><i data-kind="${kind}"></i>${name ? `<em>${drawn(name)}</em>` : ''}</i>`).join('')}</div>`
  }).join('')
}

// Taps can count up to .65 of a step around the bar. A place outside that widens the line.
// A band shows how far from the middle of an expected step a tap is still on time. A thin line in it shows the exact place of a tap.
function plot({ first, beats, onsets }: Row, marks: Graph['marks']) {
  const places = marks.map(({ at }) => at)
  const from = Math.min(first - .65, ...places)
  const width = Math.max(first + beats - .35, ...places) - from
  const percent = (value: number) => +(value / width * 100).toFixed(2) + '%'
  const near = tolerance(1)
  return onsets.map(step => `<span class="zone" style="left:${percent(step - near - from)};width:${percent(2 * near)}"></span>`).join('') +
    Array.from({ length: beats }, (_, i) => first + i).map(step =>
      `<b data-step="${step}"${onsets.includes(step) ? ' class="expected"' : ''}
        style="left:${percent(step - .5 - from)};width:${percent(1)}"><span>${step + 1}</span></b>`).join('') +
    marks.map(({ kind, at }) => (kind === 'missed' ? '' : `<span class="place" style="left:${percent(at - from)}"></span>`) +
      `<i data-kind="${kind}" style="left:${percent(at - from)}"></i>`).join('')
}

// Notes from left to right at their height in semitones above low C, joined by a line.
interface Panel {
  heading: Line
  points: readonly { height: number, name?: Line, chosen?: boolean }[]
  // One under each point, or one under each gap between two points.
  labels: readonly Line[]
}
export interface Drawing { panels: readonly Panel[], text: Line }

function sketch({ heading, points, labels }: Panel) {
  const width = 176
  const floor = 100
  const column = (i: number, count = points.length) => +(width * (i + .5) / count).toFixed(1)
  const y = (height: number) => floor - 14 - height * 6
  const gaps = labels.length < points.length
  return `<div><h3>${say(heading)}</h3><svg viewBox="0 0 ${width} 134" aria-hidden="true">
    <path class="floor" d="M4 ${floor}H${width - 4}"/>
    ${points.map(({ height }, i) => `<path class="stem" d="M${column(i)} ${floor}V${y(height)}"/>`).join('')}
    <path class="line" d="M${points.map(({ height }, i) => `${column(i)} ${y(height)}`).join('L')}"/>
    ${points.map(({ height, name, chosen }, i) => `<g data-height="${height}"${chosen ? ' class="chosen"' : ''} transform="translate(${column(i)} ${y(height)})">${
      name ? `<rect x="-20" y="-10" width="40" height="20" rx="10"/><text y="4.5">${say(name)}</text>` : '<circle r="6"/>'}</g>`).join('')}
    ${labels.map((text, i) => `<text x="${gaps ? (column(i) + column(i + 1)) / 2 : column(i)}" y="115">${say(text)}</text>`).join('')}
    ${points.map(({ chosen }, i) => chosen ? `<text class="yours" x="${column(i)}" y="130">${texts().garden.yours}</text>` : '').join('')}
  </svg></div>`
}

// What the player gives for one note before Confirm, with the id of the name. A place on the staff counts as its pitch.
// `keys` are the notes or the chords of a longer answer, in order.
export interface KeyAnswer { key?: number, name?: string, place?: number, keys?: readonly number[] }

// What the piano shows and asks for. Every note is a MIDI number.
export interface KeysView {
  // The lowest key, and how many there are if not 13.
  low: number
  size?: number
  // The keys that play, or all of them. Without any, the question asks for no key.
  active?: readonly number[]
  // The first key of a leap, marked before the answer.
  given?: number
  // An answer of several keys, or of the chords on steps 1, 4 and 5. The given ones have their place,
  // the player fills the others from the left. With `once` a key in the answer is not added again.
  several?: { places: readonly (number | undefined)[], once?: boolean, chords?: boolean }
  // The two keys of a clash, marked before the answer.
  roles?: { stays: number, moves: number }
  // Numbered choices also answer to 1 and 2.
  names?: { heading: Line, choices: readonly Choice[], numbered?: boolean }
  // The name of the button that sends the answer, if not Confirm.
  confirm?: Line
  places?: boolean
  // A note on the staff that is the question.
  shown?: number
  free?: FreeKeys
  marks?: Marks
  // Once the result stands, a button moves the middle note of its chord.
  turning?: boolean
  // An experiment takes the place of the piano.
  experiment?: ExperimentView
  // A tune game, with the buttons it shows. The list of tunes and the boxes for chords take the place of the piano.
  tune?: TuneControls
  songs?: readonly Song[]
  boxes?: Boxes
}
export interface TuneControls { take?: Line, replay?: Line, again?: boolean, help?: boolean, retry?: boolean, list?: boolean }
export interface Song { title: Line, lines: readonly Line[], done: boolean }
export interface Boxes {
  // The tune with its phrase, or the whole tune.
  id: string
  // How many boxes a bar has.
  perBar: number
  // The chord of each box by step, and the boxes the player cannot change.
  chosen: readonly (number | undefined)[]
  fixed: readonly number[]
  marks?: readonly { fits: boolean, accepted: readonly number[] }[]
}
export interface Marks {
  // The names on the keys, as ids of notes.
  names: ReadonlyMap<number, string>
  keys: readonly { pitch: number, kind: 'heard' | 'yours' | 'fits', order?: number }[]
  staff?: { notes: readonly StaffNote[], text: Line }
}

interface Extras { hop?: boolean, count?: Line, timing?: boolean }

export function mountGarden(emit: (action: GardenAction) => void, vibrate = false) {
  paintGarden()
  const button = (id: string) => element<HTMLButtonElement>('#' + id)
  const languages = [...document.querySelectorAll<HTMLButtonElement>('.languages button')]
  const slider = element<HTMLInputElement>('.volume input')
  const vibration = element<HTMLInputElement>('#vibrate')
  vibration.checked = vibrate
  const help = element<HTMLDialogElement>('[aria-labelledby=help-title]')
  const nests = [element<HTMLButtonElement>('.left'), element<HTMLButtonElement>('.right')] as const
  const stump = button('stump')
  const choose = button('choose')
  const light = element('.pulse i')
  const voices = new Choices<Voice>(['flute', 'trumpet'])
  const windows = [button('first'), button('second')] as const
  const woodpecker = element('.woodpecker')
  let asking: Asking = 'nest'
  let onStump = false
  // A pitch game is on screen.
  let pitched = false
  const signs = element('#sign')
  let sign: Sign | undefined
  let verdict: Verdict = ''
  let extras: Extras = {}
  const steps = element('#steps')
  const figure = element('#graph')
  let row: Row | undefined
  let graph: Graph | undefined
  const mixer = element('#mixer')
  const cards = parts.map(part => {
    const card = element(`[data-part=${part}]`)
    const control = (name: string) => card.querySelector<HTMLButtonElement>('.' + name)!
    const [select, mute, solo] = [control('creature'), control('part-mute'), control('part-solo')]
    select.onclick = () => emit({ type: 'part-select', part })
    mute.onclick = () => emit({ type: 'part-mute', part })
    solo.onclick = () => emit({ type: 'part-solo', part })
    return { part, select, mute, solo }
  })
  // 'watch' shows the guide's own mutes.
  let conducting: 'none' | 'watch' | 'mute' | 'mix' | undefined
  let mix: Mix | undefined
  // The answer controls of Order the notes and Follow the tune.
  const board = element('#board')
  const perches = [...document.querySelectorAll<HTMLButtonElement>('.perch')]
  const moves = [...document.querySelectorAll<HTMLElement>('.move')]
  const shifts = [[button('move-left'), -1], [button('move-right'), 1]] as const
  const picture = element('#picture')
  let answering: 'row' | 'moves' | undefined
  let perched: { birds: BirdRow, marks: readonly BirdMark[] } | undefined
  let picked: (number | undefined)[] = []
  let drawing: Drawing | undefined
  // The piano of Named notes, Intervals and Play the keys.
  const piano = element('#piano')
  const claviature = element('#claviature')
  // The result of Chord changes needs 15 keys, every other keyboard has 13.
  claviature.innerHTML = '<button><span class="marks"></span><b></b></button>'.repeat(15)
  const pianoKeys = [...claviature.querySelectorAll('button')]
  let keys = keysFrom(60).keys
  let range = ''
  function lay(low: number, size?: number) {
    const next = [low % 12, size].join()
    if (next === range) return
    range = next
    const { keys: laid, width } = keysFrom(low, size)
    keys = laid
    claviature.style.setProperty('--white', 100 / width + '%')
    keys.forEach(({ black, left }, i) => {
      pianoKeys[i]!.className = `key ${black ? 'black' : 'white'}`
      pianoKeys[i]!.style.setProperty('--left', String(left))
    })
    claviature.replaceChildren(...pianoKeys.slice(0, keys.length))
    for (const key of pianoKeys.slice(keys.length)) key.disabled = true
  }
  lay(60)
  const names = element('#names')
  const places = element('#spots')
  places.innerHTML = staff() + staffPitches.map(pitch => `<button value="${pitch}"></button>`).join('')
  let view: KeysView | undefined
  let given: KeyAnswer = {}
  // The places of an answer of several notes or chords. The ones from the player keep their order.
  let several: (number | undefined)[] = []
  let added: number[] = []
  const chords = [...element('#chords').querySelectorAll('button')]
  // Puts a note or chord in the next free place, if there is one.
  function add(value: number) {
    const place = several.indexOf(undefined)
    if (place < 0 || view!.several!.once && several.includes(value)) return
    several[place] = value
    added.push(place)
  }
  const joined = () => several.flatMap(value => value === undefined ? [] : [value])
  const sounding = new Map<number, number>()
  // The panels of the tune games.
  const takes = element('#staves')
  const songs = element('#songs')
  const harmony = element('#harmony')
  let tuneGraph: TuneGraph | undefined
  let box = 0
  const playing = bindPiano(pianoKeys, (key, time, input) => {
    const pitch = view!.low + key
    sounding.set(key, pitch)
    pianoKeys[key]!.classList.add('down')
    emit({ type: 'press', pitch, time, input: input.startsWith('pointer') ? 'pointer' : 'keyboard' })
    if (view!.free || view!.tune) return
    if (view!.several) add(pitch)
    else given.key = pitch
    render()
  }, (key, time) => {
    pianoKeys[key]!.classList.remove('down')
    emit({ type: 'release', pitch: sounding.get(key)!, time })
  }, () => view?.tune ? tuneLetters : letters)
  const experiments = mountExperiments(emit)
  let onward: Place | undefined
  // The main button of a result.
  let main: 'next' | 'retry' = 'next'
  let selected: Position | undefined
  let heardNest = false
  let phase: Phase = 'entry'
  let firstPreview = true
  let paused = false
  let focusBeforePause: HTMLElement | undefined
  let muted = false
  let slow = false
  let activity: Line | undefined
  let notice: Line | undefined
  // The word of a question that must stand out.
  let asked: Line | undefined
  let way: Line | undefined

  function beat(countingIn: boolean) {
    if (paused || document.querySelector('dialog[open]')) return
    light.getAnimations().forEach(animation => animation.cancel())
    light.animate([
      { background: '#ffcb44', boxShadow: '0 0 0 7px #ffcd4955' },
      { background: '#afbcaa', boxShadow: '0 0 0 0 #ffcd4900' },
    ], 340)
    if (countingIn && vibration.checked) navigator.vibrate?.(35)
  }

  // The marker moves often, so it leaves the rest of the page alone.
  function step(next?: number) {
    for (const box of document.querySelectorAll<HTMLElement>('.plot b')) {
      box.classList.toggle('here', next !== undefined && box.dataset.step === String(next))
    }
  }

  function taps(places: readonly number[]) {
    if (!row) return
    const here = steps.querySelector<HTMLElement>('.here')?.dataset.step
    steps.innerHTML = plot(row, places.map(at => ({ kind: 'tap', at })))
    if (here !== undefined) step(Number(here))
  }

  function flash() {
    const lit = { duration: 260 }
    stump.querySelector('svg')!.animate([{ filter: 'brightness(1.4)' }, { filter: 'none' }], lit)
    stump.querySelector('span')!.animate([{ background: '#ffcb44' }, { background: '#fffcef' }], lit)
  }

  function toggleLabel(id: string, name: string, icon: string) {
    const control = button(id)
    control.querySelector('span')!.textContent = name
    control.querySelector('use')!.setAttribute('href', '#' + icon)
  }

  function render() {
    const question = !activity && !onStump && (phase === 'visitor' || phase === 'question' || phase === 'feedback')
    const echo = !activity && onStump && (phase === 'echo' || phase === 'feedback' || phase === 'confirmed')
    const concert = !activity && conducting !== undefined
    const boarded = !activity && answering !== undefined
    const keyed = !activity && view !== undefined
    const mixing = concert && conducting === 'mix'
    const t = texts()
    element('main').classList.toggle('on-stump', onStump)
    element('main').classList.toggle('in-concert', concert)
    element('main').classList.toggle('on-board', boarded)
    element('main').classList.toggle('on-keys', keyed)
    element('main').classList.toggle('on-tune', keyed && !!view!.tune)
    const resting = !!activity || paused || muted
    const answered = phase === 'feedback' || phase === 'confirmed'
    // After an answer in a beat activity the buttons say what they start.
    const judged = answered && onStump
    const replayed = judged || (answered && pitched)
    const tune = view?.tune
    element('main').classList.toggle('at-result', answered && !concert && !resting)
    signs.hidden = !sign || !(phase === 'echo' || phase === 'feedback') || !onStump || resting
    signs.dataset.sign = typeof sign === 'number' ? 'count' : sign
    signs.textContent = typeof sign === 'number' ? String(sign) : sign ? t.garden.signs[sign] : ''
    figure.hidden = !graph || !answered || !onStump || resting
    steps.hidden = !row || !onStump || resting || !(phase === 'echo' || (phase === 'feedback' && !graph))
    element('#verdict').hidden = !verdict || !answered || resting
    element('#verdict').textContent = verdict && t.garden.verdicts[verdict]
    element('#count').hidden = !extras.count || phase !== 'confirmed' || resting
    element('#count').textContent = extras.count?.(t) ?? ''
    button('set-timing').hidden = !extras.timing || phase !== 'confirmed' || resting
    button('map-open').disabled = phase === 'listening'
    mixer.hidden = !concert || muted
    for (const nest of nests) nest.hidden = concert || boarded || keyed
    stump.hidden = concert || boarded || keyed
    board.hidden = !boarded || muted || !(phase === 'visitor' || phase === 'question')
    picture.hidden = !drawing || !answered || resting
    for (const { select, mute, solo } of cards) {
      select.disabled = !mixing || paused
      mute.hidden = conducting === 'none'
      mute.disabled = conducting === 'watch' || paused
      solo.hidden = !mixing
      solo.disabled = paused
    }
    element('#mixing').hidden = !mixing
    for (const id of ['try', 'swap', 'restore']) button(id).disabled = paused
    const caption = paused ? t.garden.paused : muted ? t.garden.muted : (activity ?? notice)?.(t) || t.garden.captions[phase]
    element('#caption').textContent = caption
    if (asked && phase === 'question' && !resting) {
      const word = document.createElement('strong')
      word.textContent = asked(t)
      const [before, after] = caption.split(word.textContent)
      element('#caption').replaceChildren(before!, word, after!)
    }
    toggleLabel('mute', muted ? t.garden.unmute : t.garden.mute, muted ? 'muted' : 'sound')
    toggleLabel('pause-toggle', paused ? t.garden.resume : t.garden.pause, paused ? 'play' : 'pause')
    button('listen').hidden = phase !== 'entry' || paused || muted
    button('wake').hidden = phase !== 'preview' || !!activity || paused || muted
    button('again').hidden = phase === 'entry' || phase === 'listening' || phase === 'instruction' || !!view?.free || !!view?.experiment || (tune && !tune.again && !tune.help) || !!activity || paused || muted
    button('again').querySelector('span')!.textContent = concert ? t.garden.replay : replayed || (answered && tune) ? t.garden.hearAgain : t.garden.again
    button('slow').hidden = !(tune ? tune.help : question || echo || concert) || resting
    button('slow').textContent = !judged ? t.garden.slower : slow ? t.garden.normalSpeed : t.garden.trySlower
    if (judged) button('slow').removeAttribute('aria-pressed')
    else button('slow').setAttribute('aria-pressed', String(slow))
    button('slow').setAttribute('aria-keyshortcuts', keyed ? 'Shift+S' : 'S')
    button('assist').hidden = !(tune ? tune.help : question || echo || (concert && !mixing)) || phase === 'feedback' || resting
    button('take').hidden = !tune?.take || resting
    button('take').textContent = tune?.take?.(t) ?? ''
    button('replay-take').hidden = !tune?.replay || resting
    button('replay-take').textContent = tune?.replay?.(t) ?? ''
    button('contents').hidden = !tune?.list || resting
    button('footsteps').hidden = !echo || phase === 'feedback' || paused || muted
    button('next').textContent = way?.(t) ?? ''
    button('next').hidden = phase !== 'confirmed' || !!activity || paused || muted
    button('retry').hidden = !(tune ? tune.retry && phase === 'confirmed' : replayed && (verdict === 'Not quite' || verdict === 'Not scored')) || resting
    // After a right take the way on is the main button, also beside Try again.
    main = button('retry').hidden || (!!tune && verdict === 'Right') ? 'next' : 'retry'
    for (const name of ['next', 'retry'] as const) button(name).classList.toggle('leaf', name === main)
    button('onward').hidden = !onward || !(phase === 'confirmed' || phase === 'preview' || mixing) || !!activity || paused || muted
    button('onward').textContent = onward ? label(onward)(t) : ''
    choose.hidden = !question || boarded || keyed || paused || muted
    const ready = phase === 'question' && !activity && !paused && !muted
    element('#windows').hidden = !question || asking === 'nest' || paused || muted
    windows.forEach((control, index) => {
      control.disabled = !ready
      control.setAttribute('aria-pressed', String(index === selected))
    })
    choose.disabled = !ready || (asking !== 'window' && !heardNest) || (asking !== 'nest' && selected === undefined)
    for (const nest of nests) nest.disabled = paused || !!activity || (!muted && (phase !== 'question' || asking === 'window'))
    renderBoard(ready)
    renderPiano(ready)
    stump.disabled = paused || ((phase === 'entry' || phase === 'listening') && !muted)
    button('timing').hidden = paused || muted || phase === 'entry' || phase === 'listening' || phase === 'instruction'
    button('guide').disabled = paused || phase === 'listening'
    button('keys').disabled = paused || phase === 'listening'
    button('again').setAttribute('aria-label', concert ? t.garden.replay : replayed || (answered && tune) ? t.garden.hearAgain : question || echo ? t.garden.againReplay : t.garden.again)
    if (paused || muted) light.getAnimations().forEach(animation => animation.cancel())
  }

  function renderBoard(ready: boolean) {
    element('#row').hidden = element('#shift').hidden = answering !== 'row'
    element('#moves').hidden = answering !== 'moves'
    if (perched) {
      const { birds, marks } = perched
      const mark = (place: number) => marks[birds.order[place]!]!
      perches.forEach((perch, place) => {
        perch.hidden = place >= birds.order.length
        if (perch.hidden) return
        perch.disabled = !ready
        perch.setAttribute('aria-pressed', String(place === birds.selected))
        perch.querySelector('.mark use')!.setAttribute('href', '#mark-' + mark(place).toLowerCase())
        perch.querySelector('b')!.textContent = texts().marks[mark(place)]
      })
      element('#place').textContent = birds.selected === undefined ? texts().garden.tapBird :
        texts().garden.birdPlace(mark(birds.selected), birds.selected + 1, birds.order.length)
      // At an end the button stays in reach, so the keyboard keeps its focus.
      for (const [control, by] of shifts) {
        control.disabled = !ready || birds.selected === undefined
        control.setAttribute('aria-disabled', String(!birds.canMove(by)))
      }
    }
    moves.forEach((group, i) => {
      for (const choice of group.querySelectorAll('button')) {
        choice.disabled = !ready
        choice.setAttribute('aria-pressed', String(picked[i] === Number(choice.value)))
      }
    })
    button('confirm').disabled = !ready || (answering === 'moves' && moves.some((_, i) => picked[i] === undefined))
  }

  function renderPiano(ready: boolean) {
    const experiment = activity || muted ? undefined : view?.experiment
    experiments.render(experiment, !paused && phase === 'playing')
    renderTune()
    piano.hidden = !view || !!view.experiment || !!view.songs || !!view.boxes || !takes.hidden || !!activity || muted
    if (!view || view.experiment || view.songs || view.boxes) return playing.clear()
    const t = texts()
    const { low, size, active, free, marks, shown, roles } = view
    lay(low, size)
    const usable = !paused && !muted && !activity && (phase === 'question' || phase === 'playing' || phase === 'taking')
    if (!usable) playing.clear()
    keys.forEach(({ black, place }, i) => {
      const key = pianoKeys[i]!
      const pitch = low + i
      const off = active !== undefined && !active.includes(pitch)
      const marked = marks?.keys.filter(mark => mark.pitch === pitch) ?? []
      const name = marks ? marks.names.get(pitch) : free?.names ? namesOf(pitch).join(' ') : undefined
      key.disabled = off || !usable
      key.classList.toggle('off', off)
      key.classList.toggle('given', view!.given === pitch)
      const role = roles?.stays === pitch ? 'stays' : roles?.moves === pitch ? 'moves' : undefined
      key.classList.toggle('stays', role === 'stays')
      key.classList.toggle('moves', role === 'moves')
      key.querySelector('b')!.textContent = name ? t.note.label(name) : role ? t.garden[role] : ''
      key.querySelector('.marks')!.innerHTML = marked.map(({ kind, order }) => `<i class="${kind}">${order ?? ''}</i>`).join('')
      key.setAttribute('aria-label', [
        name ? t.note.said(name) : black ? t.garden.blackKey(place) : t.garden.whiteKey(place), ...view!.given === pitch ? [t.garden.firstNote] : [],
        ...role ? [role === 'stays' ? t.garden.staysSaid : t.garden.movesSaid] : [], ...marked.map(({ kind, order }) => t.garden.keyMarks[kind] + (order ? ` ${order}` : '')),
      ].join(', '))
      if (free || marks || view!.tune) key.removeAttribute('aria-pressed')
      else key.setAttribute('aria-pressed', String(view!.several && !view!.several.chords ? several.includes(pitch) : given.key === pitch))
    })
    if (usable && pianoKeys[playing.current()]?.disabled !== false) playing.focusable(pianoKeys.findIndex(key => !key.disabled))
    const answering = !free && !marks && !view.tune
    for (const choice of names.querySelectorAll('button')) {
      choice.disabled = !ready
      choice.setAttribute('aria-pressed', String(given.name === choice.value))
    }
    places.querySelectorAll('button').forEach((choice, i) => {
      choice.setAttribute('aria-label', t.garden.staffPlace(i + 1))
      const picked = given.place === Number(choice.value)
      choice.disabled = !ready
      choice.setAttribute('aria-pressed', String(picked))
      places.querySelector(`[data-place="${choice.value}"]`)!.classList.toggle('picked', picked)
    })
    element('#named').hidden = !answering || !view.names
    renderSeveral(ready && answering)
    button('middle').hidden = !view.turning
    button('middle').disabled = paused || phase !== 'confirmed'
    element('#placed').hidden = !answering || !view.places
    element('#settle').hidden = !answering
    button('settle').textContent = view.confirm?.(t) ?? t.page.confirm
    button('settle').disabled = !ready || (view.several ? several.includes(undefined) : active?.length !== 0 && given.key === undefined) ||
      (!!view.names && given.name === undefined) || (!!view.places && given.place === undefined)
    const score: Marks['staff'] = marks?.staff ?? (shown === undefined ? undefined : { notes: [{ pitch: shown, kind: 'asked', column: 0 }], text: t => t.garden.staffNote(shown) })
    element('#score').hidden = !score
    if (score) {
      element('#score').setAttribute('aria-label', score.text(t))
      element('#score').innerHTML = staff(score.notes)
    }
    element('#key-legend').hidden = !marks
    element('#key-legend .yours-too').hidden = !marks?.keys.some(({ kind }) => kind === 'yours')
    element('#key-legend .fits-too').hidden = !marks?.keys.some(({ kind }) => kind === 'fits')
    element('#free').hidden = !free
    if (!free) return
    for (const choice of element('#voices').querySelectorAll('button')) {
      choice.disabled = !usable
      choice.setAttribute('aria-pressed', String(choice.value === free.voice))
    }
    button('octave').disabled = button('key-names').disabled = !usable
    button('octave').textContent = free.low === 60 ? t.garden.higherOctave : t.garden.lowerOctave
    button('key-names').setAttribute('aria-pressed', String(free.names))
  }

  // The list of tunes, the boxes for chords and the picture of a take.
  function renderTune() {
    const off = !!activity || muted
    takes.hidden = !tuneGraph || !view?.tune || !(phase === 'feedback' || phase === 'confirmed') || off
    songs.hidden = !view?.songs?.length || off
    harmony.hidden = !view?.boxes || off
    for (const choice of songs.querySelectorAll('button')) choice.disabled = paused
    if (!view?.boxes) return
    const t = texts().garden
    const { chosen, fixed, marks } = view.boxes
    const open = !marks && !paused && (phase === 'playing' || phase === 'question')
    element('#boxes').querySelectorAll('button').forEach((control, i) => {
      const step = chosen[i]
      const mark = marks?.[i]
      const given = fixed.includes(i)
      control.disabled = !open || given
      control.classList.toggle('fits', !!mark?.fits)
      control.classList.toggle('misses', !!mark && !mark.fits)
      control.setAttribute('aria-pressed', String(open && i === box))
      const state = mark ? mark.fits ? t.boxFits : t.boxMisses(mark.accepted) : given ? t.boxGiven : ''
      control.setAttribute('aria-label', [t.box(i + 1), step ? t.boxChord(step) : t.boxEmpty, state].filter(Boolean).join(', '))
      control.innerHTML = `<b>${step ?? '·'}</b>${mark ? `<small>${mark.fits ? '✓' : '✕ ' + t.boxSteps(mark.accepted)}</small>` : ''}`
    })
    element('#steps-choice').hidden = !!marks
    for (const choice of element('#steps-choice').querySelectorAll('button')) choice.disabled = !open || fixed.includes(box)
    button('check').disabled = !open || chosen.includes(undefined)
  }

  // The answer so far. A place only says that it is filled, or which chord button filled it.
  function renderSeveral(ready: boolean) {
    const asked = view!.marks ? undefined : view!.several
    element('#several').hidden = !asked
    if (!asked) return
    element('#chords').hidden = !asked.chords
    for (const choice of chords) choice.disabled = !ready
    element('#filled').innerHTML = several.map((value, i) => value === undefined ? '<i></i>' :
      `<i class="${asked.places[i] === undefined ? 'filled' : 'filled fixed'}">${asked.chords ? value : i + 1}</i>`).join('')
    element('#progress').textContent = asked.chords ? texts().garden.chordsSoFar(joined(), several.length) : texts().garden.notesSoFar(joined().length, several.length)
    button('undo').disabled = button('clear').disabled = !ready || !added.length
    button('recite').disabled = !ready || !joined().length
  }

  function resetChoice() {
    sing()
    voices.clear()
    heardNest = false
    selected = undefined
    for (const nest of nests) {
      nest.classList.remove('revealed')
      delete nest.dataset.voice
    }
    woodpecker.classList.remove('hopped')
  }

  function showPair(next: 'visitor' | 'feedback', pair: Pair<Voice>, message: Line | undefined, question: Asking = 'nest', pitch = false) {
    const entering = phase === 'preview' || phase === 'confirmed' || phase === 'instruction' || !!conducting
    resetChoice()
    voices.setPair(pair)
    onStump = false
    pitched = pitch
    conducting = undefined
    answering = undefined
    view = undefined
    phase = next
    asking = question
    if (next === 'visitor') clearAnswer()
    notice = message
    render()
    if (entering) button('again').focus({ preventScroll: true })
  }

  function clearAnswer() {
    verdict = ''
    drawing = undefined
    asked = undefined
  }

  function drawSongs() {
    if (!view?.songs) return
    songs.innerHTML = view.songs.map(({ title, lines, done }) => `<button${done ? ' class="done"' : ''}><b>${say(title)}</b>${lines.map(line => `<span>${say(line)}</span>`).join(' ')}</button>`).join('')
  }

  function drawNames() {
    if (!view?.names) return
    const { heading, choices, numbered } = view.names
    element('#named h3').textContent = say(heading)
    names.innerHTML = choices.map(({ id, text }, i) => numbered ?
      `<button value="${id}" data-place="${i + 1}" aria-keyshortcuts="${i + 1}"><kbd>${i + 1}</kbd> ${say(text)}</button>` : `<button value="${id}">${say(text)}</button>`).join('')
  }

  // Order the notes shows a row of marked birds, Follow the tune the choices for its two moves.
  function showBoard(next: 'visitor' | 'feedback', message: Line, marks?: readonly BirdMark[]) {
    showPair(next, voices.order, message, 'nest', true)
    answering = marks ? 'row' : 'moves'
    perched = marks && { birds: new BirdRow(marks.length), marks }
    picked = []
    render()
  }

  // The keys play while a question waits for them, during a take, and always in Play the keys.
  function showKeys(next: 'visitor' | 'question' | 'feedback' | 'playing' | 'taking', message: Line | undefined, shown: KeysView) {
    const entering = phase === 'preview' || phase === 'confirmed' || phase === 'instruction'
    resetChoice()
    onStump = false
    pitched = false
    conducting = undefined
    answering = undefined
    asking = 'nest'
    phase = next
    if (next !== 'feedback') clearAnswer()
    playing.clear()
    const before = view
    view = shown
    drawSongs()
    if (shown.boxes) {
      const { id, perBar, chosen, fixed } = shown.boxes
      // The same boxes stay in place, so the selected one keeps the focus.
      if (before?.boxes?.id !== id || before.boxes.fixed.join() !== fixed.join() || before.boxes.marks && !shown.boxes.marks) {
        element('#boxes').innerHTML = '<button></button>'.repeat(chosen.length)
        element('#boxes').dataset.bar = String(perBar)
        box = Math.max(0, chosen.indexOf(undefined))
      }
    }
    given = {}
    several = [...shown.several?.places ?? []]
    added = []
    drawNames()
    notice = message
    render()
    if (shown.tune) return focusTune()
    if (entering && shown.experiment) experiments.focus()
    else if (entering) (shown.free ? pianoKeys[playing.current()]! : button('again')).focus({ preventScroll: true })
  }

  // Keeps the focus of the keyboard on something the player can use.
  function focusTune() {
    const focused = document.activeElement
    if (focused && focused !== document.body && !focused.closest('[hidden]') && !focused.matches(':disabled')) return
    const controls = document.querySelectorAll<HTMLElement>('#songs button, #boxes button:enabled, .bubble button:enabled, #claviature button[tabindex="0"]:enabled')
    ;[...controls].find(control => !control.closest('[hidden]'))?.focus({ preventScroll: true })
  }

  // Changes what the keys show after an answer, and nothing else.
  function mark(marks: Marks, message?: Line) {
    view = { ...view!, marks }
    if (message) notice = message
    render()
  }

  function showStump(message: Line | undefined, next: 'echo' | 'feedback' = 'echo') {
    resetChoice()
    onStump = true
    pitched = false
    conducting = undefined
    answering = undefined
    view = undefined
    asking = 'nest'
    phase = next
    sign = 'listen'
    if (next === 'echo') {
      verdict = ''
      graph = undefined
    }
    notice = message
    render()
    stump.focus({ preventScroll: true })
  }

  function showConcert(message: Line, next: 'playing' | 'waiting', controls: NonNullable<typeof conducting>) {
    const entering = phase === 'instruction'
    resetChoice()
    onStump = false
    pitched = false
    view = undefined
    asking = 'nest'
    conducting = controls
    phase = next
    verdict = ''
    notice = message
    onward = controls === 'mix' ? 'Stage 1' : undefined
    render()
    const focused = document.activeElement
    if (entering || !focused || focused === document.body || focused.closest('[hidden]') || focused.matches(':disabled')) {
      button('again').focus({ preventScroll: true })
    }
  }

  function showParts(next: Mix) {
    mix = next
    const { muted, solo, selected } = next
    const mixing = conducting === 'mix'
    const t = texts().garden
    for (const card of cards) {
      const off = muted.has(card.part)
      card.mute.textContent = off ? t.partUnmute : t.partMute
      card.mute.setAttribute('aria-label', off ? t.unmutePart(card.part) : t.mutePart(card.part))
      card.solo.setAttribute('aria-pressed', String(solo === card.part))
      card.select.setAttribute('aria-pressed', String(mixing && selected === card.part))
      card.select.classList.toggle('silent', solo ? solo !== card.part : off)
    }
  }

  function caption(message?: Line) {
    notice = message
    render()
  }

  function ask(question?: Line, word?: Line) {
    phase = 'question'
    asked = word
    const asks = asking
    caption(question ?? (t => t.garden.asks[asks]))
  }

  // Marks the nest that replies or the visitor who calls, or nobody.
  function sing(who?: Position | 'visitor') {
    nests.forEach((nest, position) => nest.classList.toggle('singing', position === who))
    element('#visitor-mark').hidden = who !== 'visitor'
  }

  function reveal(position: Position, voice: Voice) {
    nests[position].classList.add('revealed')
    nests[position].dataset.voice = voice
  }

  function result(message: Line, next: Line, place?: Place, added: Extras = {}) {
    phase = 'confirmed'
    onward = place
    extras = added
    woodpecker.classList.toggle('hopped', !!added.hop)
    way = next
    caption(message)
    // Space still belongs to the stump when the learner keeps tapping past the last step.
    if (!onStump) button(main).focus({ preventScroll: true })
  }

  for (const index of [0, 1] as const) {
    windows[index].onclick = () => {
      selected = index
      render()
    }
  }

  function preview() {
    phase = 'listening'
    if (firstPreview && slider.valueAsNumber > 10) updateVolume()
    notice = undefined
    resetChoice()
    render()
    emit({ type: 'listen' })
  }

  button('listen').onclick = preview
  button('wake').onclick = () => emit({ type: 'wake' })
  button('next').onclick = () => emit({ type: 'next' })
  button('retry').onclick = () => {
    emit({ type: 'retry' })
    // The button hides with the new attempt.
    if (!onStump) button('again').focus({ preventScroll: true })
  }
  for (const type of ['try', 'swap', 'restore'] as const) button(type).onclick = () => emit({ type })
  button('footsteps').onclick = () => emit({ type: 'footsteps' })
  button('onward').onclick = () => {
    if (onward) emit({ type: 'onward', to: onward })
  }
  button('again').onclick = () => {
    if (phase === 'preview') preview()
    else emit({ type: 'again' })
  }
  button('assist').onclick = () => {
    emit({ type: 'assist' })
  }
  button('slow').onclick = () => {
    slow = !slow
    render()
    emit({ type: 'slow', value: slow })
  }
  function audition(position: Position) {
    if (nests[position].disabled) return
    if (muted) {
      nests[position].focus()
      return
    }
    const voice = voices.audition(position)
    heardNest = true
    render()
    emit({ type: 'audition', position, voice })
  }
  nests[0].onclick = () => audition(0)
  nests[1].onclick = () => audition(1)
  choose.onclick = () => {
    if (choose.disabled) return
    const answer = voices.confirm()
    phase = 'feedback'
    render()
    button('again').focus({ preventScroll: true })
    window.scrollTo({ top: 0 })
    emit({ type: 'choose', ...answer, window: selected })
  }
  bindInputs(stump, (time, input) => {
    flash()
    emit({ type: 'tap', time, input })
  }, event => !harmony.hidden ? boxShortcut(event.key) : piano.hidden ? shortcut(event.key) : view?.several?.chords ? chordShortcut(event) : pianoShortcut(event))
  perches.forEach((perch, place) => {
    perch.onclick = () => {
      const bird = perched!.birds.select(place)
      render()
      emit({ type: 'hear', bird })
    }
  })
  for (const [control, by] of shifts) {
    control.onclick = () => {
      perched!.birds.move(by)
      render()
    }
  }
  moves.forEach((group, i) => {
    for (const choice of group.querySelectorAll('button')) {
      choice.onclick = () => {
        picked[i] = Number(choice.value)
        render()
      }
    }
  })
  button('confirm').onclick = () => {
    const answer = perched ? [...perched.birds.order] : picked.map(move => move!)
    phase = 'feedback'
    render()
    button('again').focus({ preventScroll: true })
    window.scrollTo({ top: 0 })
    emit({ type: 'confirm', answer })
  }
  for (const type of ['take', 'contents', 'check'] as const) button(type).onclick = () => emit({ type })
  button('replay-take').onclick = () => emit({ type: 'replay' })
  songs.onclick = ({ target }) => {
    const choice = (target as Element).closest('button')
    if (choice) emit({ type: 'pick', which: [...songs.children].indexOf(choice) })
  }
  element('#boxes').onclick = ({ target }) => {
    const choice = (target as Element).closest('button')
    if (!choice) return
    box = [...element('#boxes').children].indexOf(choice)
    render()
  }
  // A chord goes into the selected box. Then the next empty one is selected.
  element('#steps-choice').onclick = ({ target }) => {
    const choice = (target as Element).closest('button')
    if (!choice) return
    emit({ type: 'chord', box, step: Number(choice.value) })
    const { chosen } = view!.boxes!
    const empty = [...chosen.keys()].filter(i => chosen[i] === undefined)
    box = empty.find(i => i > box) ?? empty[0] ?? box
    render()
  }
  takes.onclick = ({ target }) => {
    const choice = (target as Element).closest('button')
    if (choice) emit({ type: 'reply', choice: choice.value })
  }
  names.onclick = ({ target }) => {
    const choice = (target as Element).closest('button')
    if (!choice) return
    given.name = choice.value
    render()
  }
  places.onclick = ({ target }) => {
    const choice = (target as Element).closest('button')
    if (!choice) return
    given.place = Number(choice.value)
    render()
  }
  // Taking back the last note can switch off the button that has the focus.
  function change(id: 'undo' | 'clear', next: () => void) {
    button(id).onclick = () => {
      next()
      render()
      if (button(id).disabled) (view!.several!.chords ? chords[0]! : pianoKeys[playing.current()]!).focus({ preventScroll: true })
    }
  }
  change('undo', () => { several[added.pop()!] = undefined })
  change('clear', () => { for (const place of added.splice(0)) several[place] = undefined })
  button('recite').onclick = () => emit({ type: 'recite', keys: joined() })
  button('middle').onclick = () => emit({ type: 'middle' })
  for (const choice of chords) {
    choice.onclick = () => {
      add(Number(choice.value))
      render()
      emit({ type: 'recite', keys: [Number(choice.value)] })
    }
  }
  button('settle').onclick = () => {
    const answer = view!.several ? { ...given, keys: joined() } : given
    emit({ type: 'settle', answer })
    // A second note asks for its own key. After the last one the answer plays.
    if (phase === 'question') pianoKeys[playing.current()]!.focus({ preventScroll: true })
    else button('again').focus({ preventScroll: true })
    window.scrollTo({ top: 0 })
  }
  element('#voices').onclick = ({ target }) => {
    const choice = (target as Element).closest('button')
    if (choice) emit({ type: 'adjust', change: { voice: choice.value as FreeKeys['voice'] } })
  }
  button('octave').onclick = () => emit({ type: 'adjust', change: { low: view!.low === 60 ? 72 : 60 } })
  button('key-names').onclick = () => emit({ type: 'adjust', change: { names: !view!.free!.names } })
  button('mute').onclick = () => {
    muted = !muted
    answering = undefined
    view = undefined
    // An unfinished first chirp must not keep the map closed.
    if (phase === 'listening') phase = 'entry'
    resetChoice()
    activity = undefined
    notice = undefined
    onStump = false
    conducting = undefined
    if (!muted) {
      firstPreview = true
      phase = 'entry'
    }
    render()
    emit({ type: 'mute', value: muted })
  }
  button('pause-toggle').onclick = () => {
    paused = !paused
    if (phase === 'listening') phase = 'entry'
    if (paused) {
      // The phrase starts again after a pause.
      step()
      taps([])
      focusBeforePause = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
      // Keep a revealed bird on screen while a finished round is paused.
      if (phase !== 'confirmed') resetChoice()
    } else if (activity) {
      activity = t => t.garden.resuming
    } else if (phase === 'question') {
      // Lock auditions before the asynchronous audio restart.
      phase = 'visitor'
      notice = undefined
    } else if (view?.free || view?.experiment) phase = 'waiting'
    render()
    if (!paused) focusBeforePause?.focus({ preventScroll: true })
    emit({ type: 'pause', value: paused })
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !paused && phase !== 'entry') button('pause-toggle').click()
  })
  function updateVolume() {
    // Keep the displayed level and the first playback in sync, even while loading.
    if (firstPreview && phase === 'listening' && slider.valueAsNumber > 10) slider.value = '10'
    const value = slider.valueAsNumber
    element('output').textContent = value + '%'
    slider.setAttribute('aria-valuetext', value + '%')
    slider.style.setProperty('--level', value + '%')
    emit({ type: 'volume', value: value / 100 })
  }
  slider.oninput = updateVolume
  button('quieter').onclick = () => {
    slider.stepDown(5)
    slider.dispatchEvent(new Event('input'))
  }
  button('louder').onclick = () => {
    slider.stepUp(5)
    slider.dispatchEvent(new Event('input'))
  }
  for (const choice of languages) choice.onclick = () => emit({ type: 'language', value: choice.value as Language })
  vibration.onchange = () => emit({ type: 'vibration', value: vibration.checked })
  for (const id of ['guide', 'keys']) {
    button(id).onclick = () => {
      playing.clear()
      element('#help-title').textContent = id === 'guide' ? texts().page.guide : texts().garden.shortcuts
      if (phase !== 'entry') emit({ type: 'help' })
      help.showModal()
    }
  }
  for (const id of ['timing', 'set-timing']) {
    button(id).onclick = () => {
      playing.clear()
      emit({ type: 'timing' })
    }
  }
  button('map-open').onclick = () => {
    playing.clear()
    emit({ type: 'map' })
  }
  // Closing the guide, or the map without a choice, starts the open phrase again.
  function returned() {
    if (!paused && !muted && (phase === 'visitor' || phase === 'echo' || phase === 'feedback' || phase === 'playing' || phase === 'taking')) emit({ type: 'again' })
  }
  help.onclose = returned

  function drawGraph() {
    if (row) steps.setAttribute('aria-label', texts().garden.steps(row.beats, row.onsets.map(at => at + 1)))
    if (!graph) return
    const t = texts().garden
    const { heading, note, text, marks, onsets } = graph
    figure.querySelector('figcaption')!.textContent = [heading && say(heading), !onsets.length && t.noTaps, note && say(note)].filter(Boolean).join('. ')
    figure.querySelector('.plot')!.setAttribute('aria-label', say(text))
    figure.querySelector('.legend')!.innerHTML = (onsets.length ? `<span><b></b>${t.whenToTap}</span><span><b class="zone"></b>${t.zone}</span>` : '') + legendOf(marks)
  }

  function drawTake() {
    if (!tuneGraph) return
    const { note, text, rows, slips, question } = tuneGraph
    takes.querySelector('p')!.textContent = note ? say(note) : ''
    const picture = takes.querySelector<HTMLElement>('.staves')!
    picture.setAttribute('aria-label', say(text))
    picture.innerHTML = staves(tuneGraph)
    takes.querySelector('.legend')!.innerHTML = `<span><b></b>${texts().garden.theTune}</span>` + legendOf(rows.flatMap(({ marks }) => marks))
    takes.querySelector('ol')!.innerHTML = slips.length > 1 ? slips.map(slip => `<li>${say(slip)}</li>`).join('') : ''
    // The question itself is in the caption.
    takes.querySelector('.ask')!.setAttribute('aria-label', question ? say(question.heading) : '')
    takes.querySelector('.ask')!.innerHTML = question ? question.choices.map(({ id, text }) =>
      `<button value="${id}" aria-pressed="${id === question.chosen}">${say(text)}</button>`).join('') : ''
  }

  function drawPicture() {
    if (!drawing) return
    picture.setAttribute('aria-label', say(drawing.text))
    picture.innerHTML = drawing.panels.map(sketch).join('')
  }

  // Says everything on screen again in the current language. Nothing else changes.
  function redraw() {
    for (const choice of languages) choice.setAttribute('aria-pressed', String(choice.value === language()))
    drawSongs()
    drawNames()
    drawGraph()
    drawTake()
    drawPicture()
    if (mix) showParts(mix)
    render()
  }
  redraw()
  return {
    redraw,
    wave: experiments.wave,
    showPair, showBoard, showKeys, mark, showStump, showConcert, parts: showParts, beat, ask, sing, reveal, caption, result, returned, step, taps,
    sign(next: Sign) {
      sign = next
      render()
    },
    steps(next: Row) {
      row = next
      drawGraph()
      steps.innerHTML = plot(next, [])
      render()
    },
    graph(next?: Graph) {
      graph = next
      step()
      if (next) figure.querySelector('.plot')!.innerHTML = plot(next, next.marks)
      drawGraph()
      render()
    },
    // The picture of a take, or none.
    score(next?: TuneGraph) {
      tuneGraph = next
      drawTake()
      render()
    },
    // The key that the guide plays, or none.
    light(pitch?: number) { pianoKeys.forEach((key, i) => key.classList.toggle('down', pitch !== undefined && view?.low === pitch - i)) },
    // The box that sounds, or none.
    here(at?: number) { element('#boxes').querySelectorAll('button').forEach((control, i) => control.classList.toggle('here', i === at)) },
    boxes(next: Boxes) {
      view = { ...view!, boxes: next }
      render()
    },
    picture(next: Drawing) {
      drawing = next
      drawPicture()
      render()
    },
    verdict(text: Verdict) {
      verdict = text
      render()
    },
    get phase() { return phase },
    get paused() { return paused },
    get muted() { return muted },
    get slow() { return slow },
    // A restarted stump exercise keeps the stump focused for Space.
    restoreFocus() {
      if (!onStump) focusBeforePause?.focus({ preventScroll: true })
    },
    pause() {
      if (!paused) button('pause-toggle').click()
    },
    // Leaves the open activity. Its buttons stay hidden until the next one starts.
    instruct() {
      resetChoice()
      clearAnswer()
      answering = undefined
      view = undefined
      onStump = false
      conducting = undefined
      onward = undefined
      firstPreview = false
      window.scrollTo({ top: 0 })
      phase = 'instruction'
      activity = undefined
      notice = undefined
      render()
    },
    resume() {
      if (paused) button('pause-toggle').click()
    },
    listen() {
      if (paused) button('pause-toggle').click()
      preview()
    },
    // After a master mute the learner can return to the place that was open.
    previewReady(place?: Place, message?: Line) {
      firstPreview = false
      onward = place
      phase = 'preview'
      notice = message
      render()
      button('again').focus({ preventScroll: true })
    },
    reset(message: Line) {
      phase = 'entry'
      conducting = undefined
      notice = message
      activity = undefined
      render()
      button('listen').focus({ preventScroll: true })
    },
    // Calibrate and Practice walk ask for taps on the stump.
    activity(message?: Line, tapped = false) {
      if (message) {
        resetChoice()
      }
      activity = message
      render()
      if (!message) return
      stump.focus({ preventScroll: true })
      // Timing sits below the fold of a small screen, so the page can be scrolled past the stump.
      if (tapped) stump.scrollIntoView({ block: 'end' })
    },
  }
}
