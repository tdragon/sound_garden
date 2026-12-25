import type { GardenAction, Place } from './garden'
import type { Results } from './stats'
import { blendStages, chordStages, keyStages, pitchStages, type Exercise, type Stage } from './review'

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
  ['Higher or lower', 'Higher or lower', 'Hearing which note is higher'],
  ['Order the notes', 'Order the notes', 'Sorting notes by pitch'],
  ['Follow the tune', 'Follow the tune', 'Hearing a tune rise, fall or stay'],
  ['Named notes', 'Named notes', 'Naming notes on keys and staff'],
  ['Intervals', 'Intervals', 'Hearing the size of a leap'],
  ['Blend or clash', 'Blend or clash', 'Hearing if two notes fit together'],
  ['Slide two tones', 'Slide two tones', 'Hearing two tones move apart'],
  ['Hidden notes', 'Hidden notes', 'Hearing the quiet notes in a note'],
  ['Settle the clash', 'Settle the clash', 'Leading a clash to a calm sound'],
  ['Scales', 'Scales', 'Hearing and playing major and minor scales'],
  ['Major or minor', 'Major or minor', 'Hearing if a chord is major or minor'],
  ['Build the chord', 'Build the chord', 'Finding the notes of a chord by ear'],
  ['Chord changes', 'Chord changes', 'Hearing chords leave home and return'],
  ['Tune by ear', 'Tune by ear', 'Playing a short phrase you heard'],
  ['Songbook', 'Songbook', 'Learning whole tunes'],
  ['Add the chords', 'Add the chords', 'Choosing chords that fit a tune'],
  ['Lead the band', 'Lead the band', 'Playing a tune with the band'],
  ['Mix', 'Mix', 'Arranging the parts'],
  ['Play the keys', 'Play the keys', 'Playing any note you like'],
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
const row = 'Tap a bird or press 1 to 4, then Move left, Move right and Confirm'
const piano = 'Tap a key or press A W S E D F T G Y H U J K, from left to right'
const answers = `${piano}. Tap a name and a place, then Confirm`
const leap = `${piano}. Tap the name of the leap, then Confirm`
const effect = 'Tap Blend or Clash or press 1 / 2, then Choose'
const settling = `${piano}. Then Choose`
const kind = 'Tap Major or Minor or press 1 / 2, then Choose'
const keep = 'Take back, Clear and Hear it change or play your answer. Then Choose'
const building = `${piano}. ${keep}`
const scale = `First tap Major or Minor or press 1 / 2, then Choose. After that tap keys or press A W S E D F T G Y H U J K, from left to right. ${keep}`
const order = 'Tap 1 Home, 4 or 5 or press these numbers. ' + keep
const taking = 'Tap a key or press A W S E D F T G Y H U J K O L, from left to right. Play it now starts your take'
const picking = `Pick a tune and a phrase from the list. ${taking}`
const filling = 'Tap a box, then 1 Home, 4 or 5, or press these numbers. Then Check'
const moves = 'Up, Same or Down for each move, then Confirm'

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
  'Higher or lower': ['Two birds, one note each', 'Pick the bird that sang higher, or lower when the question says so', nest,
    'You learn to hear which note is higher'],
  'Order the notes': ['Three or four birds, one note each', 'Arrange them from the lowest note to the highest', row,
    'You learn to place notes from low to high'],
  'Follow the tune': ['Three notes in a row', 'Say for each of the two moves if the tune went up, stayed or went down', moves,
    'You learn to follow the shape of a tune'],
  'Named notes': ['Middle C, then two notes from C to G', 'Find the key, the name and the staff place of each note', answers,
    'You learn what a note is called and where it is written'],
  Intervals: ['Two notes, the second one higher', 'Find the second key, then choose the name of the leap', leap,
    'You learn to hear how far apart two notes are'],
  'Blend or clash': ['Two notes together, twice', 'Say if they blend or clash', effect,
    'You learn to hear how two notes sound together'],
  'Slide two tones': ['Two steady tones that start on the same pitch', 'Move the second tone up slowly and stay where the sound changes',
    'The slider, − and + or the arrow keys', 'You hear what happens between two close tones'],
  'Hidden notes': ['A low note, then two pairs of notes', 'Play every hidden note, then both pairs, and tap the marks', 'The buttons, or Tab and Enter',
    'You get to know the inside of a note'],
  'Settle the clash': ['An example, then two notes that clash', 'Keep one note and find a new key for the other, until the pair sounds calm', settling,
    'You learn to lead a tense sound to a calm one'],
  Scales: ['Notes going up, one after the other', 'Say if the scale is major or minor. Then play the same notes in order, from the marked key', scale,
    'You learn to hear and to play major and minor'],
  'Major or minor': ['Three notes, one at a time and together, or only together', 'Say if the chord is major or minor', kind,
    'You learn to hear the two most common kinds of chords'],
  'Build the chord': ['A chord of three notes. Its lowest key is marked', 'Add the middle and the top note by ear, in any order', building,
    'You learn what a chord is made of'],
  'Chord changes': ['A chord called Home, then a few chords in the same key', 'Put the chords in the order you heard', order,
    'You learn to hear when music leaves home and comes back'],
  'Tune by ear': ['A short phrase of two bars', 'Try the keys as long as you like, then play the phrase once', taking,
    'You learn to play what you hear'],
  Songbook: ['A phrase of a tune, or the whole tune', 'Learn the phrases one by one, then play the whole tune', picking,
    'You learn whole tunes that people know'],
  'Add the chords': ['A tune you learned, with one box for each bar or half bar', 'Choose the chord on step 1, 4 or 5 for every box', filling,
    'You learn which chords carry a tune'],
  'Lead the band': ['A tune with steps, knocks and a cello', 'Play the melody on the keys while the garden plays along', `Pick a tune from the list. ${taking}`,
    'You learn to lead a tune in time with others'],
  Mix: ['Your garden in a loop', 'Change, mute or solo a creature', 'The buttons beside each creature',
    'You hear how parts fit together'],
  'Play the keys': ['Only the keys you play', 'Play and hold any keys. Choose the sound and the octave', piano,
    'You get to know the keys and their sounds'],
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
  'Higher or lower': {
    1: ['Two birds with notes far apart', 'Pick the bird that sang higher, or lower when the question says so', nest,
      'You check that you still tell high from low'],
    3: ['Two birds with notes closer together', 'Pick the bird that sang higher, or lower when the question says so', nest,
      'You check that you still hear a smaller distance'],
    7: ['Two birds with neighbouring notes', 'Pick the bird that sang higher, or lower when the question says so', nest,
      'You check that you still hear a very small distance'],
  },
  'Order the notes': {
    1: ['Three birds with notes far apart', 'Arrange them from the lowest note to the highest', row,
      'You check that you still place notes from low to high'],
    3: ['Three birds with neighbouring notes', 'Arrange them from the lowest note to the highest', row,
      'You check that you still order notes that are close'],
    7: ['Four birds with neighbouring notes', 'Arrange them from the lowest note to the highest', row,
      'You check that you still keep four notes in mind'],
  },
  'Follow the tune': {
    1: ['Three notes in a row', 'Say for each of the two moves if the tune went up, stayed or went down', moves,
      'You check that you still hear a tune move'],
    3: ['Three notes of a new tune', 'Say for each of the two moves if the tune went up, stayed or went down', moves,
      'You check that you still tell a move from a repeated note'],
    7: ['Three notes of another new tune', 'Say for each of the two moves if the tune went up, stayed or went down', moves,
      'You check that you still follow the shape of a tune'],
  },
  'Named notes': {
    1: ['Middle C, then one note', 'Find its key, its name and its staff place', answers, 'You check that you still name a note you hear'],
    3: ['Middle C, then two notes', 'Find the key, the name and the staff place of each note', answers,
      'You check that you still name two notes in a row'],
    7: ['Middle C, then one note', 'Find its key and its staff place. Then find the key of a note on the staff',
      `${piano}. Tap a place, then Confirm`, 'You check that you go from sound to staff and from staff to keys'],
  },
  Intervals: {
    1: ['Two notes, the second one higher', 'Find the second key, then choose the name of the leap', leap,
      'You check that you still copy and name a leap'],
    3: ['Two notes from a new first key', 'Find the second key, then choose the name of the leap', leap,
      'You check that you still know a leap from any key'],
    7: ['Two leaps on higher keys, each with its own answer', 'Find the second key of each leap, then choose its name', leap,
      'You check that a leap keeps its size on other keys'],
  },
  'Blend or clash': {
    1: ['Two notes together, twice', 'Say if they blend or clash', effect, 'You check that you still hear a clear blend or clash'],
    3: ['Two new notes together, twice', 'Say if they blend or clash', effect, 'You check that you still tell closer pairs apart'],
    7: ['Another two notes together, twice', 'Say if they blend or clash', effect, 'You check that you still hear a small difference'],
  },
  'Settle the clash': {
    1: ['Two notes that clash', 'Keep one note and find a new key for the other, until the pair sounds calm', settling,
      'You check that you still find a calm pair'],
    3: ['Two notes with a new clash', 'Keep one note and find a new key for the other, until the pair sounds calm', settling,
      'You check that you still settle another clash'],
    7: ['Two notes with one more clash', 'Keep one note and find a new key for the other, until the pair sounds calm', settling,
      'You check that you still settle any clash'],
  },
  Scales: {
    1: ['The first three notes of a scale', 'Say if the scale is major or minor', kind, 'You check that you still hear the third note'],
    3: ['A whole scale of eight notes', 'Add steps 6 and 7 on the keys. The other notes are already there', building,
      'You check that you still hear the end of a scale'],
    7: ['A whole scale from another first note', 'Say if the scale is major or minor. Then play all eight notes in order, from the marked key', scale,
      'You check that you know a scale from any key'],
  },
  'Major or minor': {
    1: ['Three notes, one at a time, then together', 'Say if the chord is major or minor', kind, 'You check that you still hear the middle note'],
    3: ['Three notes together, twice', 'Say if the chord is major or minor', kind, 'You check that you still know a chord by its sound'],
    7: ['Three notes together, twice, from another lowest note', 'Say if the chord is major or minor', kind, 'You check that you know the sound from any key'],
  },
  'Build the chord': {
    1: ['A chord of three notes. Its lowest and its top note are already there', 'Add the middle note by ear', building,
      'You check that you still find the middle note'],
    3: ['A chord of three notes. Its lowest key is marked', 'Add the middle and the top note by ear, in any order', building,
      'You check that you still find both notes'],
    7: ['A chord of three notes from another lowest key', 'Add the middle and the top note by ear, in any order', building,
      'You check that you build a chord from any key'],
  },
  'Tune by ear': {
    1: ['The phrase you heard first in this game', 'Try the keys as long as you like, then play the phrase once', taking, 'You check that you still remember a phrase'],
    3: ['The same phrase from another starting key', 'Try the keys as long as you like, then play the phrase once', taking, 'You check that you know a phrase from any key'],
    7: ['A phrase with a new ending', 'Try the keys as long as you like, then play the phrase once', taking, 'You check that you hear where a phrase changes'],
  },
  'Chord changes': {
    1: ['A chord called Home, then two chords in the same key', 'Put the two chords in the order you heard', order, 'You check that you still hear a change'],
    3: ['A chord called Home, then three chords in the same key', 'Put the three chords in the order you heard', order, 'You check that you still follow three chords'],
    7: ['A chord called Home, then four chords in the same key', 'Put the four chords in the order you heard', order, 'You check that you still follow four chords'],
  },
}

const goals: Partial<Record<Activity, string>> = {
  'Stage 1': 'You need 5 right answers in a set of 6 rounds.',
  'Stage 2': 'You need 3 right answers in a set of 4 rounds.',
  'Stage 3': 'You need 4 right answers in a set of 5 rounds.',
  'Higher or lower': 'You need 5 right answers in a set of 6 rounds.',
  'Order the notes': 'You need 5 right answers in a set of 6 rounds.',
  'Follow the tune': 'You need 5 right answers in a set of 6 rounds.',
  'Named notes': 'You need 8 right notes in a set of 10. A round has two notes.',
  Intervals: 'Part 1 needs 5 right answers in a set of 6 rounds, part 2 needs 7 right answers in a set of 8.',
  'Blend or clash': 'You need 5 right answers in a set of 6 rounds.',
  'Settle the clash': 'You need 5 right answers in a set of 6 rounds.',
  Scales: 'You need 3 right answers in a set of 4 rounds. Only scales of eight notes count.',
  'Major or minor': 'You need 5 right answers in a set of 6 rounds.',
  'Build the chord': 'You need 5 right answers in a set of 6 rounds.',
  'Chord changes': 'You need 5 right answers in a set of 6 rounds.',
  'Tune by ear': 'You need 2 right takes in a set of 3 rounds.',
  Songbook: 'Learn all 5 tunes: every phrase, then the whole tune with at least 9 of 10 notes right.',
  'Add the chords': 'Find chords that fit every box, for all 5 tunes.',
  'Lead the band': 'Play each of the 5 tunes once with at least 9 of 10 notes right.',
}
const practice = 'Again, Slower and Play with me turn a round into practice that does not count.'
const zone = 'Tap inside the band at each step. One step may be missed, early or late. An extra tap makes the round not right.'
const firstWalk = 'Your very first walk is practice too, and its steps keep their sound.'
const warmup = 'Your very first rhythm and Two steps at a time are practice too.'
const easier = 'The easier retry is practice too.'
const retries = 'Try again and the easier retry are practice too.'
const free = 'Tapping one bird to hear it is free.'
const trying = 'Trying keys is free. The last key you play is your answer.'
const lessons = {
  'Named notes': 'Your very first two rounds are practice too.',
  Intervals: 'The first three leaps, and the first two of part 2, are practice too.',
}
const lengths = 'Scales of three and five notes are a warm-up without a score. One right answer without help opens the next length.'
const collecting = 'Pressing keys to listen is free. Only Choose sends your answer.'
const comparing = 'Change the middle note, after your answer, has no score.'
const listening = 'After each set one listening round has no score.'
const experiment = 'An experiment has no score and no review.'
const songs = 'Slower, Play with me and the easier retry are practice. Again is free, and you can try as often as you like.'
const chords = 'Slower, Play with me and the easier retry are practice. A repeated phrase takes the same chords. Only the last box has its own.'
const attempts = 'Your very first two rounds are practice too. The last note counts from its start to its end.'
const takes = 'Trying keys is free. Without Timing only the order and the pitch of the notes are judged.'
const timing = 'Taps are scored only after Timing is set up.'

const tapped = (to: Activity) => to === 'Stage 2' || to === 'Stage 3'
const sung = (to: Activity) => pitchStages.some(stage => stage === to)
const keyed = (to: Activity) => keyStages.find(stage => stage === to)
const mixed = (to: Activity) => [...blendStages, ...chordStages].some(stage => stage === to)
const built = (to: Activity) => to === 'Scales' || to === 'Build the chord'

export function instruction(to: Activity, review?: Exercise & { stage: Stage }) {
  if (to === 'Review' && review) {
    return {
      title: `Review: ${names[review.stage]}`, lines: reviews[review.stage][review.day],
      notes: ["A review does not change the level's count.", ...review.stage === 'Stage 2' ? [zone] : [], ...tapped(review.stage) ? [timing] : [],
        ...keyed(review.stage) || review.stage === 'Settle the clash' ? [trying] : [],
        ...review.stage === 'Tune by ear' ? [takes] : [], ...built(review.stage) && (review.stage !== 'Scales' || review.day !== 1) ? [collecting] : []],
    }
  }
  const goal = goals[to]
  const keys = keyed(to)
  return {
    title: names[to], lines: lines[to as keyof typeof lines],
    notes: [...to === 'Walk' || to === 'Stage 2' ? [zone] : [], ...goal ? [goal, to === 'Add the chords' ? chords : to === 'Songbook' || to === 'Lead the band' ? songs : practice] : [],
      ...to === 'Tune by ear' ? [easier, attempts] : [], ...to === 'Tune by ear' || to === 'Songbook' || to === 'Lead the band' ? [takes] : [], ...to === 'Stage 2' ? [firstWalk] : [], ...to === 'Stage 3' ? [warmup] : [],
      ...tapped(to) ? [timing] : [], ...sung(to) ? [retries] : [], ...sung(to) && to !== 'Follow the tune' ? [free] : [],
      ...keys ? [lessons[keys], easier, trying] : [], ...mixed(to) ? [easier] : [],
      ...to === 'Blend or clash' ? [listening] : [], ...to === 'Settle the clash' ? [trying] : [],
      ...to === 'Scales' ? [lengths] : [], ...built(to) ? [collecting] : [], ...to === 'Build the chord' ? [comparing] : [],
      ...to === 'Slide two tones' || to === 'Hidden notes' ? [experiment] : []],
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
    find('#weak-note').hidden = !note
    find('#weak-note').textContent = note ?? ''
    find('#weak').replaceChildren(...weak.map(({ game, text }) => {
      const area = document.createElement('li')
      const words = document.createElement('div')
      const button = document.createElement('button')
      words.append(line('h4', names[game]), line('p', text))
      button.className = 'leaf'
      button.textContent = 'Start'
      button.setAttribute('aria-label', `Start ${names[game]}`)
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
      list.append(...games.map(({ name, lines }) => {
        const game = document.createElement('li')
        game.append(line('h4', name), ...lines.map(text => line('p', text)))
        return game
      }))
      skill.append(line('h3', name), line('p', text), list)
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
    open(progress: Partial<Record<Activity, string>>, muted: boolean) {
      for (const row of rows) {
        const text = progress[row.id]
        row.card.hidden = text === undefined
        row.progress.textContent = text ?? ''
        row.button.disabled = muted
      }
      silent = muted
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
