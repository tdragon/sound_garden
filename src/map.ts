import type { GardenAction, Place } from './garden'
import type { Exercise, Stage } from './review'

export type Activity = Place | 'Birds'
export type Opening = 'Birds' | 'Walk' | 'Woodpecker' | 'Concert'

const cards = [
  ['Birds', 'Meet the birds', 'Hearing two different voices'],
  ['Walk', 'Walk with the beetle', 'Feeling a steady beat'],
  ['Woodpecker', 'Echo the woodpecker', 'Copying a beat with a gap'],
  ['Concert', 'Concert', 'Hearing parts in a mix'],
  ['Stage 1', 'Find the bird', 'Telling voices apart (timbre)'],
  ['Stage 2', 'Keep the beat', 'Keeping a pulse'],
  ['Stage 3', 'Echo the rhythm', 'Rhythm and rests'],
  ['Mix', 'Mix', 'Arranging the parts'],
  ['Review', 'Review', 'Remembering an earlier level'],
] as const satisfies readonly (readonly [Activity, string, string])[]

const names = Object.fromEntries(cards.map(([id, name]) => [id, name])) as Record<Activity, string>

// The saved ids of the levels never reach a button.
export function label(place: Place) {
  return place === 'Stage 1' || place === 'Stage 2' || place === 'Stage 3' ? names[place] : place
}

// What you will hear, what to do, the control and why.
type Lines = readonly [string, string, string, string]
const nest = 'Tap a nest or press 1 / 2, then Choose'
const stump = 'Click the stump or press Space'

const lines: Record<Exclude<Activity, 'Review'>, Lines> = {
  Birds: ["A visitor's call, then two birds reply", 'Pick the bird that sounds the same', nest,
    "You learn to hear a sound's own voice"],
  Walk: ['Four steps, then four more', 'Tap with the last four', stump, 'You learn to feel a steady beat'],
  Woodpecker: ['A short knocking pattern', 'Wait for the count, then tap the same pattern', stump,
    'You learn to copy a rhythm by ear'],
  Concert: ['All the creatures together', 'Mute one, then bring it back', 'The Mute and Replay buttons',
    'You learn to hear one part in a mix'],
  'Stage 1': ['Two time windows, one with a call', 'Pick the window and the bird that made the call',
    'First / Second, a nest or 1 / 2, then Choose', 'Same note, different voice: that is timbre'],
  'Stage 2': ['Four steps, then steps that fade out', 'Tap eight beats and keep going when they fade', stump,
    'You learn to keep time alone'],
  'Stage 3': ['One bar of knocks', 'Tap it back after the count, then again faster', stump,
    'You learn to remember knocks and gaps'],
  Mix: ['Your garden in a loop', 'Change, mute or solo a creature', 'The buttons beside each creature',
    'You hear how parts fit together'],
}

const reviews: Record<Stage, Record<Exercise['day'], Lines>> = {
  'Stage 1': {
    1: ['Two time windows, one with a short call', 'Pick the window with the call', 'First / Second, then Choose',
      'You check that you still notice a brief sound'],
    3: ["A visitor's call, then two birds with close voices", 'Pick the bird that sounds the same', nest,
      'You check that you still hear a small change of voice'],
    7: ['Two time windows, one with a call', 'Pick the window and the bird. Their voices are close',
      'First / Second, a nest or 1 / 2, then Choose', 'You check that you still find a call and its voice'],
  },
  'Stage 2': {
    1: ['Four steps of a new walk, then steps that fade out', 'Tap eight beats and keep going when they fade', stump,
      'You check that you still keep time alone'],
    3: ['Eight steps, then silence', 'Tap from the fifth step and keep going for four silent beats', stump,
      'You check that the beat goes on inside you'],
    7: ['Two walks, one slow and one fast', 'Tap eight beats in each and keep going when the steps fade', stump,
      'You check that you keep time at any speed'],
  },
  'Stage 3': {
    1: ['One bar of knocks', 'Tap it back once, after the count', stump, 'You check that you still hear where the gap is'],
    3: ['One bar of knocks', 'Tap it back once, after the count', stump, 'You check that you still remember knocks and gaps'],
    7: ['One bar of knocks', 'Tap it back after the count, then again faster', stump,
      'You check that a rhythm stays with you at another speed'],
  },
}

const goals: Partial<Record<Activity, string>> = {
  'Stage 1': 'You need 5 right answers in a set of 6 rounds.',
  'Stage 2': 'You need 3 right answers in a set of 4 rounds.',
  'Stage 3': 'You need 4 right answers in a set of 5 rounds.',
}
const practice = 'Again, Slower and Play with me turn a round into practice that does not count.'
const warmup = 'Your very first rhythm and Two steps at a time are practice too.'
const timing = 'Taps are scored only after Timing is set up.'

export function instruction(to: Activity, review?: Exercise & { stage: Stage }) {
  if (to === 'Review' && review) {
    return {
      title: `Review: ${names[review.stage]}`, lines: reviews[review.stage][review.day],
      notes: ["A review does not change the level's count.", ...review.stage === 'Stage 1' ? [] : [timing]],
    }
  }
  const goal = goals[to]
  return {
    title: names[to], lines: lines[to as keyof typeof lines],
    notes: [...goal ? [goal, practice] : [], ...to === 'Stage 3' ? [warmup] : [],
      ...to === 'Stage 2' || to === 'Stage 3' ? [timing] : []],
  }
}

function find<T extends HTMLElement = HTMLElement>(selector: string) {
  return document.querySelector<T>(selector)!
}

// Both windows are modal, so no shortcut reaches the garden behind them.
export function mountMap(emit: (action: GardenAction) => void, closed: () => void) {
  const map = find<HTMLDialogElement>('#map')
  const guide = find<HTMLDialogElement>('#instruction')
  const start = find<HTMLButtonElement>('#start')
  // Set while a window waits for a choice. Any other way out of it is a close without one.
  let choosing = false
  let instructing = false

  const list = find('#cards')
  const rows = cards.map(([id, name, trains]) => {
    const card = document.createElement('li')
    card.dataset.activity = id
    card.innerHTML = `<div><h3>${name}</h3><p>${trains}</p><p class="progress"></p></div><button class="leaf">Start</button>`
    const button = card.querySelector('button')!
    button.setAttribute('aria-label', `Start ${name}`)
    button.onclick = () => {
      hide()
      emit({ type: 'visit', to: id })
    }
    list.append(card)
    return { id, card, button, progress: card.querySelector<HTMLElement>('.progress')! }
  })

  function hide() {
    choosing = instructing = false
    map.close()
    guide.close()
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
    open(progress: Partial<Record<Activity, string>>, muted: boolean) {
      for (const row of rows) {
        const text = progress[row.id]
        row.card.hidden = text === undefined
        row.progress.textContent = text ?? ''
        row.button.disabled = muted
      }
      find('#map-muted').hidden = !muted
      choosing = true
      map.showModal()
    },
    instruct(to: Activity, review?: Exercise & { stage: Stage }) {
      const { title, lines, notes } = instruction(to, review)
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
