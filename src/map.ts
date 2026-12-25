import type { GardenAction, Place } from './garden'
import { say, texts, type Line, type Texts } from './language'
import type { Results } from './stats'
import { blendStages, chordStages, keyStages, pitchStages, type Exercise, type Stage } from './review'

export type Activity = Place | 'Birds'
export type Opening = 'Birds' | 'Walk' | 'Woodpecker' | 'Concert'

// The cards of the map, in order.
export const cards = [
  'Birds', 'Walk', 'Woodpecker', 'Concert', 'Stage 1', 'Stage 2', 'Stage 3', 'Higher or lower', 'Order the notes', 'Follow the tune', 'Named notes', 'Intervals',
  'Blend or clash', 'Slide two tones', 'Hidden notes', 'Settle the clash', 'Scales', 'Major or minor', 'Build the chord', 'Chord changes', 'Tune by ear', 'Songbook',
  'Add the chords', 'Lead the band', 'Mix', 'Play the keys', 'Review',
] as const satisfies readonly Activity[]

// The button that leads on. Two activities have a shorter name there.
export function label(place: Place): Line {
  return t => place === 'Walk' || place === 'Woodpecker' ? t.short[place] : t.names[place]
}

const tapped = (to: Activity) => to === 'Stage 2' || to === 'Stage 3'
const sung = (to: Activity) => pitchStages.some(stage => stage === to)
const keyed = (to: Activity) => keyStages.find(stage => stage === to)
const mixed = (to: Activity) => [...blendStages, ...chordStages].some(stage => stage === to)
const built = (to: Activity) => to === 'Scales' || to === 'Build the chord'

// The texts of the window before an activity.
export function instruction(t: Texts, to: Activity, review?: Exercise & { stage: Stage }) {
  const { lines, reviews, goals, notes } = t.map
  if (to === 'Review' && review) {
    return {
      title: t.map.review(review.stage), lines: reviews[review.stage][review.day],
      notes: [notes.review, ...review.stage === 'Stage 2' ? [notes.zone] : [], ...tapped(review.stage) ? [notes.timing] : [],
        ...keyed(review.stage) || review.stage === 'Settle the clash' ? [notes.trying] : [],
        ...review.stage === 'Tune by ear' ? [notes.takes] : [], ...built(review.stage) && (review.stage !== 'Scales' || review.day !== 1) ? [notes.collecting] : []],
    }
  }
  const goal = goals[to]
  const keys = keyed(to)
  return {
    title: t.names[to], lines: lines[to as keyof typeof lines],
    notes: [...to === 'Walk' || to === 'Stage 2' ? [notes.zone] : [], ...goal ? [goal, to === 'Add the chords' ? notes.chords : to === 'Songbook' || to === 'Lead the band' ? notes.songs : notes.practice] : [],
      ...to === 'Tune by ear' ? [notes.easier, notes.attempts] : [], ...to === 'Tune by ear' || to === 'Songbook' || to === 'Lead the band' ? [notes.takes] : [], ...to === 'Stage 2' ? [notes.firstWalk] : [], ...to === 'Stage 3' ? [notes.warmup] : [],
      ...tapped(to) ? [notes.timing] : [], ...sung(to) ? [notes.retries] : [], ...sung(to) && to !== 'Follow the tune' ? [notes.free] : [],
      ...keys ? [keys === 'Intervals' ? notes.intervals : notes.namedNotes, notes.easier, notes.trying] : [], ...mixed(to) ? [notes.easier] : [],
      ...to === 'Blend or clash' ? [notes.listening] : [], ...to === 'Settle the clash' ? [notes.trying] : [],
      ...to === 'Scales' ? [notes.lengths] : [], ...built(to) ? [notes.collecting] : [], ...to === 'Build the chord' ? [notes.comparing] : [],
      ...to === 'Slide two tones' || to === 'Hidden notes' ? [notes.experiment] : []],
  }
}

function find<T extends HTMLElement = HTMLElement>(selector: string) {
  return document.querySelector<T>(selector)!
}

// All windows are modal, so no shortcut reaches the garden behind them.
export function mountMap(emit: (action: GardenAction) => void, closed: () => void, results: () => Results) {
  const map = find<HTMLDialogElement>('#map')
  const guide = find<HTMLDialogElement>('#instruction')
  const start = find<HTMLButtonElement>('#start')
  const page = find<HTMLDialogElement>('#results')
  // Set while a window waits for a choice. Any other way out of it is a close without one.
  let choosing = false
  let instructing = false
  // The garden is muted, so nothing starts.
  let silent = false

  const list = find('#cards')
  const rows = cards.map(id => {
    const card = document.createElement('li')
    card.dataset.activity = id
    card.innerHTML = `<div><h3></h3><p></p><p class="progress"></p></div><button class="leaf"></button>`
    const button = card.querySelector('button')!
    button.onclick = () => {
      hide()
      emit({ type: 'visit', to: id })
    }
    list.append(card)
    return { id, card, button, progress: card.querySelector<HTMLElement>('.progress')! }
  })

  function hide() {
    choosing = instructing = false
    page.close()
    map.close()
    guide.close()
  }

  const line = (tag: string, text: string) => {
    const node = document.createElement(tag)
    node.textContent = text
    return node
  }
  // Your results lies over the map, so closing it leads back there.
  find('#results-open').onclick = () => {
    const { weak, note, skills } = results()
    const { names, page: { start }, map } = texts()
    find('#weak-note').hidden = !note
    find('#weak-note').textContent = note ? say(note) : ''
    find('#weak').replaceChildren(...weak.map(({ game, text }) => {
      const area = document.createElement('li')
      const words = document.createElement('div')
      const button = document.createElement('button')
      words.append(line('h4', names[game]), line('p', say(text)))
      button.className = 'leaf'
      button.textContent = start
      button.setAttribute('aria-label', map.start(game))
      button.disabled = silent
      button.onclick = () => {
        hide()
        emit({ type: 'visit', to: game })
      }
      area.append(words, button)
      return area
    }))
    find('#skills').replaceChildren(...skills.map(({ name, text, games }) => {
      const skill = document.createElement('section')
      const list = document.createElement('ul')
      list.append(...games.map(({ game: id, lines }) => {
        const game = document.createElement('li')
        game.append(line('h4', names[id]), ...lines.map(text => line('p', say(text))))
        return game
      }))
      skill.append(line('h3', say(name)), line('p', say(text)), list)
      return skill
    }))
    page.showModal()
    page.scrollTop = 0
  }

  // The close event comes later, when the other window may already be open.
  map.onclose = () => {
    if (!choosing || map.open) return
    choosing = false
    closed()
  }
  function toMap() {
    hide()
    emit({ type: 'map' })
  }
  guide.onclose = () => { if (instructing && !guide.open) toMap() }
  find('#other').onclick = toMap
  start.onclick = () => {
    hide()
    emit({ type: 'begin' })
  }

  return {
    // A card without progress stays off the map.
    open(progress: Partial<Record<Activity, Line>>, muted: boolean) {
      const t = texts()
      for (const row of rows) {
        const text = progress[row.id]
        row.card.hidden = !text
        row.card.querySelector('h3')!.textContent = t.names[row.id]
        row.card.querySelector('p')!.textContent = t.trains[row.id]
        row.progress.textContent = text ? say(text) : ''
        row.button.textContent = t.page.start
        row.button.setAttribute('aria-label', t.map.start(row.id))
        row.button.disabled = muted
      }
      silent = muted
      find('#map-muted').hidden = !muted
      choosing = true
      map.showModal()
    },
    instruct(to: Activity, review?: Exercise & { stage: Stage }) {
      const { title, lines, notes } = instruction(texts(), to, review)
      find('#instruction-title').textContent = title
      guide.querySelectorAll('dd').forEach((line, i) => { line.textContent = lines[i]! + '.' })
      find('#notes').replaceChildren(...notes.map(note => {
        const line = document.createElement('p')
        line.textContent = note
        return line
      }))
      instructing = true
      guide.showModal()
      start.focus()
    },
  }
}
