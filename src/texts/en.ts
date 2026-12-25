import type { Mark } from '../comparison'
import type { BirdMark } from '../controls'
import type { Count } from '../lessons/assessment'
import type { Asked, Distance, Leap, Quality } from '../lessons/examples'
import type { TuneId } from '../lessons/songbook'
import type { Activity } from '../map'
import type { Part } from '../mixer'
import type { Exercise, Stage } from '../review'
import type { NoteKind } from '../scoring'
import type { Pitch, Voice } from '../sounds'
import type { Gap } from '../stats'

// All English texts of the game. src/texts/ru.ts has the same keys. A function gets fixed ids and
// numbers, never a shown word: a note is its letter and sign, and 'C♯ D♭' is a black key with both names.

// What one instruction says: what you will hear, what to do, the control and why.
export type Told = readonly [string, string, string, string]
// 0 is the first or left one of two, 1 the second or right one.
export type Side = 0 | 1
export type Move = 1 | 0 | -1
// The first error of a take on the stump. Steps count from 1.
export interface TapSlip { kind: 'none' | 'extra' | 'double' | 'missing' | 'displaced' | 'drift', step: number, early: boolean, afterRest: boolean }
// One difference between a take and the tune. `phrase` is there when the tune has more than one. An
// extra note has the number of the note before it, or 0.
export interface NoteSlip { kind: NoteKind, phrase?: number, note: number, name?: string, mine?: string }
export interface ScaleAnswer {
  root: string, quality: Quality, notes: readonly string[]
  // What the round asked for.
  naming: boolean, building: boolean
  // The wrong kind, and the wrong steps with the first of them.
  called?: Quality, slip?: { steps: readonly number[], mine: string, right: string }
}

const list = (parts: readonly string[]) => parts.join(', ').replace(/, ([^,]+)$/, ' and $1')
const either = (note: string) => note.replace(' ', ' or ')
const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1)
const sides = ['left', 'right'] as const
const ordinals = ['first', 'second', 'third', 'fourth'] as const
const counts: Record<number, string> = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 8: 'eight' }
const several = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`
const rightOf = (right: number, unit?: 'note') => unit ? `${right} right ${right === 1 ? unit : unit + 's'}` : `${right} right`
const voices: Record<Voice, string> = { flute: 'flute', clarinet: 'clarinet', violin: 'violin', trumpet: 'trumpet', maraca: 'maraca' }
const parts: Record<Part, string> = { whistle: 'flute', buzz: 'cello', woodpecker: 'woodpecker' }
const birdMarks: Record<BirdMark, string> = { Leaf: 'Leaf', Star: 'Star', Berry: 'Berry', Shell: 'Shell' }
// The notes of the pitch games.
const sung: Record<Pitch, string> = { 60: 'low C', 62: 'D', 64: 'E', 67: 'G', 69: 'A', 72: 'high C' }
const paths: Record<Move, string> = { 1: 'went up', 0: 'stayed the same', [-1]: 'went down' }
const moveNames: Record<Move, string> = { 1: 'Up', 0: 'Same', [-1]: 'Down' }
const tunePath = ([one, two]: readonly Move[]) => !one && !two ? 'the tune stayed on one note' : `the tune ${paths[one!]}, then ${paths[two!]}`
const distances: Record<Distance, string> = {
  'minor second': 'minor second', 'major second': 'major second', 'minor third': 'minor third', 'major third': 'major third', 'perfect fourth': 'perfect fourth',
  tritone: 'tritone', 'perfect fifth': 'perfect fifth', 'minor sixth': 'minor sixth', 'major sixth': 'major sixth', 'minor seventh': 'minor seventh',
  'major seventh': 'major seventh', octave: 'octave',
}
const staffPlaces: Record<number, string> = {
  60: 'on the short line below the staff', 62: 'just below the staff', 64: 'on the bottom line of the staff',
  65: 'in the lowest space of the staff', 67: 'on the second line of the staff from below',
}
const chordName = (step: string) => step === '1' ? 'Home' : step
const triad = (root: string, quality: Quality, notes: readonly string[]) => `This was ${root} ${quality}: ${list(notes)}`
const noteSlip = ({ kind, phrase, note, name, mine }: NoteSlip) => {
  const [played, right] = [either(mine ?? ''), either(name ?? '')]
  if (kind === 'extra') return `In ${phrase ? `phrase ${phrase}, ` : 'the phrase, '}you played an extra ${played} ${note ? `after note ${note}` : 'before the first note'}.`
  const what = `${phrase ? `Phrase ${phrase}, n` : 'N'}ote ${note}`
  return kind === 'wrong' ? `${what} was ${right}, but you played ${played}.` :
    kind === 'missed' ? `${what}, ${right}, was missing.` : `${what}, ${right}, came too ${kind}.`
}
const letGo = (when: 'early' | 'late') => `You let go of the last note too ${when}.`
const full = (letter: string, octave: number) => letter + octave

const nest = 'Tap a nest or press 1 / 2, then Choose'
const stump = 'Click the stump or press Space'
const birdRow = 'Tap a bird or press 1 to 4, then Move left, Move right and Confirm'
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

const lines: Record<Exclude<Activity, 'Review'>, Told> = {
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
  'Order the notes': ['Three or four birds, one note each', 'Arrange them from the lowest note to the highest', birdRow,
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

const reviews: Record<Stage, Record<Exercise['day'], Told>> = {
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
    1: ['Three birds with notes far apart', 'Arrange them from the lowest note to the highest', birdRow,
      'You check that you still place notes from low to high'],
    3: ['Three birds with neighbouring notes', 'Arrange them from the lowest note to the highest', birdRow,
      'You check that you still order notes that are close'],
    7: ['Four birds with neighbouring notes', 'Arrange them from the lowest note to the highest', birdRow,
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

const names: Record<Activity, string> = {
  Birds: 'Meet the birds',
  Walk: 'Walk with the beetle',
  Woodpecker: 'Echo the woodpecker',
  Concert: 'Concert',
  'Stage 1': 'Find the bird',
  'Stage 2': 'Keep the beat',
  'Stage 3': 'Echo the rhythm',
  'Higher or lower': 'Higher or lower',
  'Order the notes': 'Order the notes',
  'Follow the tune': 'Follow the tune',
  'Named notes': 'Named notes',
  Intervals: 'Intervals',
  'Blend or clash': 'Blend or clash',
  'Slide two tones': 'Slide two tones',
  'Hidden notes': 'Hidden notes',
  'Settle the clash': 'Settle the clash',
  Scales: 'Scales',
  'Major or minor': 'Major or minor',
  'Build the chord': 'Build the chord',
  'Chord changes': 'Chord changes',
  'Tune by ear': 'Tune by ear',
  Songbook: 'Songbook',
  'Add the chords': 'Add the chords',
  'Lead the band': 'Lead the band',
  Mix: 'Mix',
  'Play the keys': 'Play the keys',
  Review: 'Review',
}

export const en = {
  title: 'Sound Garden',
  // The name of an activity, and what it trains.
  names,
  trains: {
    Birds: 'Hearing two different voices',
    Walk: 'Feeling a steady beat',
    Woodpecker: 'Copying a beat with a gap',
    Concert: 'Hearing parts in a mix',
    'Stage 1': 'Telling voices apart (timbre)',
    'Stage 2': 'Keeping a pulse',
    'Stage 3': 'Rhythm and rests',
    'Higher or lower': 'Hearing which note is higher',
    'Order the notes': 'Sorting notes by pitch',
    'Follow the tune': 'Hearing a tune rise, fall or stay',
    'Named notes': 'Naming notes on keys and staff',
    Intervals: 'Hearing the size of a leap',
    'Blend or clash': 'Hearing if two notes fit together',
    'Slide two tones': 'Hearing two tones move apart',
    'Hidden notes': 'Hearing the quiet notes in a note',
    'Settle the clash': 'Leading a clash to a calm sound',
    Scales: 'Hearing and playing major and minor scales',
    'Major or minor': 'Hearing if a chord is major or minor',
    'Build the chord': 'Finding the notes of a chord by ear',
    'Chord changes': 'Hearing chords leave home and return',
    'Tune by ear': 'Playing a short phrase you heard',
    Songbook: 'Learning whole tunes',
    'Add the chords': 'Choosing chords that fit a tune',
    'Lead the band': 'Playing a tune with the band',
    Mix: 'Arranging the parts',
    'Play the keys': 'Playing any note you like',
    Review: 'Remembering an earlier level',
  } satisfies Record<Activity, string>,
  // On a button these two are shorter.
  short: { Walk: 'Walk', Woodpecker: 'Woodpecker' },

  // The texts that index.html names in data-text and data-label.
  page: {
    language: 'Language', map: 'Map', volume: 'Volume', quieter: 'Decrease volume', louder: 'Increase volume', guide: 'Garden guide',
    expected: 'Expected', yourTaps: 'Your taps', windows: 'Which window had a call?', first: 'First', second: 'Second',
    listen: 'Listen', knock: 'Knock', rest: 'Rest', wake: 'Wake the birds', assist: 'Play with me', footsteps: 'Footsteps', allTunes: 'All tunes',
    setTiming: 'Set up timing', tryAgain: 'Try again', residents: 'Garden residents', leftNest: 'Left nest', rightNest: 'Right nest', choose: 'Choose',
    space: 'Space', stump: 'Stump', woodpecker: 'Woodpecker', beetle: 'Beetle', concert: 'Concert', flute: 'Flute', cello: 'Cello', clarinet: 'Clarinet',
    violin: 'Violin', trumpet: 'Trumpet', solo: 'Solo', soloFlute: 'Solo flute', soloCello: 'Solo cello', soloWoodpecker: 'Solo woodpecker',
    creature: 'Selected creature', try: 'Try next pattern', swap: 'Swap', restore: 'Restore', answer: 'Your answer', row: 'Birds from the left',
    lowest: 'Lowest', highest: 'Highest', firstMove: 'First move', secondMove: 'Second move', up: 'Up', same: 'Same', down: 'Down',
    bird: 'Selected bird', moveLeft: 'Move left', moveRight: 'Move right', confirm: 'Confirm', piano: 'Piano', heard: 'What you heard',
    settles: 'Settles the clash', keys: 'Piano keys', name: 'Name', chords: 'Chords', home: 'Home', takeBack: 'Take back', clear: 'Clear', recite: 'Hear it',
    middle: 'Change the middle note', staff: 'Place on the staff', places: 'Places on the staff, from low to high', sound: 'Sound', noteNames: 'Note names',
    tunes: 'Tunes', harmony: 'Chords of the tune', boxes: 'Boxes', boxChord: 'Chord of the selected box', check: 'Check', take: 'Your take', question: 'Question',
    slide: 'Slide two tones', wave: 'The last half second of both tones together', secondTone: 'Second tone', reading: 'Second tone: ',
    closer: 'Lower the second tone by 1 Hz', wider: 'Raise the second tone by 1 Hz', hidden: 'Hidden notes', settle: 'Settle the clash', part: 'Part',
    inside: 'Inside one note', beside: 'Two notes side by side', insideNotes: 'The low note and its hidden notes', lowNote: 'Low note',
    hidden1: 'Hidden note 1', hidden2: 'Hidden note 2', hidden3: 'Hidden note 3', hidden4: 'Hidden note 4', hidden5: 'Hidden note 5',
    match: 'Match', rub: 'Rub', pairs: 'Pairs', pulse: 'Pulse', vibration: 'Count-in vibration', timing: 'Timing', shortcuts: 'Shortcuts',
    tapTiming: 'Tap timing', tapWith: 'Tap with', touch: 'Touch or mouse', keyboard: 'Keyboard', listeningOn: 'Listening on', speakers: 'Speakers',
    bluetooth: 'Bluetooth', other: 'Other output',
    setup: 'Choose your current setup. Listen for four clicks, then tap the stump with each click until they stop. On a keyboard use Space.',
    calibrate: 'Calibrate', walk: 'Practice walk', untimed: 'Untimed pattern', replayPractice: 'Replay practice', back: 'Back to garden',
    results: 'Your results', close: 'Close', muted: 'Sound is muted. Close the map and press Unmute to start an activity.', train: 'Train next',
    stored: "These results stay in this browser. Clearing this site's data removes them.",
    willHear: 'You will hear', act: 'Do this', control: 'Control', why: 'Why', start: 'Start',
  },
  guide: {
    listen: 'Press Listen to hear a quiet chirp. No microphone or sign-in needed. Adjust the volume and press Again to try it once more.',
    map: 'Map shows every activity and your progress. Nothing is locked. Each activity first says what you will hear and what to do, and plays nothing until you press Start.',
    results: 'Your results, in the header of the map, shows how your latest answers went in seven skills and what to train next. A weak area needs at least 8 rounds without help in which a slip was possible, with the slip in at least 3 and in 30% or more of them. A game with no such slip is weak when fewer than 70% of at least 8 answers are right. Only the latest 20 answers without help decide. Before that the page says “Not enough rounds yet”.',
    birds: 'Wake the birds, then tap either nest to hear its call. Choose confirms the last nest you heard.',
    beat: 'In a beat activity the sign says Listen, counts 4, 3, 2, 1 and then says Your turn. Tap the stump only then. The numbered boxes follow the steps, and a filled box asks for a tap. The band under it is the on-time zone: tap inside it, and a thin line shows the exact place of your tap. In a walk one step may be missed, early or late, but an extra tap makes the round not right. Your very first walk in Keep the beat is practice and keeps its sound. After your answer a graph shows each tap as on time, early, late or extra, and each missed step. After a miss, or when your taps were not scored, Try again starts a new attempt at the same example. After any answer Hear it again only plays the comparison, and Try slower starts an attempt at half speed. Footsteps plays the steps alone before another try. Timing checks your setup, so your taps can be scored, or lets you enter a pattern without a beat.',
    goals: 'Find the bird needs 5 right answers in a set of 6 rounds, Keep the beat 3 of 4 and Echo the rhythm 4 of 5. The result says how many are left. Again, Slower, Play with me and Try again are practice and do not count. After two right answers in a row the birds sound closer, and after a miss easier to tell apart.',
    pitch: 'In Higher or lower two birds sing one note each. Tap a nest to hear it again, then press Choose. In Order the notes tap a bird to hear and select it, press Move left or Move right until the row goes from lowest to highest, then Confirm. In Follow the tune pick Up, Same or Down for each of the two moves, then Confirm. After your answer a drawing shows every note at its height with its name. Each game needs 5 right answers in a set of 6 rounds. After a miss Try again repeats the same round and Easier retry brings an easier one. Again, Slower, Play with me and both retries are practice, and tapping one bird is free. In the first two games, two right answers in a row lead one step up and a miss leads one step down.',
    piano: 'Named notes, Intervals and Play the keys use a piano. Tap a key or press its letter, and hold it as long as you like. Several fingers hold several keys. Left and Right move along the keys, and Space holds the one in focus. In both levels trying keys is free: the last key you play is your answer, and Confirm sends it. After your answer the notes you heard and your own play again, and both are marked on the keys with their names.',
    notes: 'In Named notes hear middle C and two more notes, then find the key, the name and the staff place of each. It needs 8 right notes in a set of 10, two in each round. In Intervals two notes go up and the first key is marked. Find the second one and name the leap. Part 1 has the major second and the perfect fifth and needs 5 right answers in a set of 6 rounds. Part 2 adds the minor and the major third and needs 7 of 8. The first rounds of each level, Again, Slower, Play with me and Easier retry are practice. Both levels come back for a review after 1, 3 and 7 days. In Play the keys nothing is asked: choose the sound and the octave, and turn the note names on or off.',
    blend: 'In Blend or clash two notes sound together, twice. Tap Blend or Clash, then Choose. Two right answers in a row lead one step up and a miss leads one step down, and after each set one listening round has no score. In Settle the clash two notes clash and their keys say Stays and Moves. Try other keys in place of the moving note, then Choose: the last key you play is your answer. Each game needs 5 right answers in a set of 6 rounds, and both come back for a review after 1, 3 and 7 days. Again, Slower, Play with me and Easier retry are practice.',
    scales: 'In Scales a scale goes up from the marked key. Say if it is Major or Minor and press Choose, then play the same notes in order. Both answers must be right, and the result speaks about each. Scales of three and five notes are a warm-up: one right answer without help opens the next length. Only scales of eight notes count, and you need 3 right answers in a set of 4 rounds. In Build the chord the lowest key is marked and already in your answer. Add the middle and the top note in any order. After your answer Change the middle note turns major into minor and back, without a score. In both games every key you press sounds and joins your answer. Take back removes the last one, Clear removes all of them and Hear it plays them. Only Choose sends your answer.',
    chords: 'In Major or minor hear three notes, one at a time and together or only together, then tap Major or Minor and press Choose. In Chord changes hear the chord called Home, then two to four chords. Tap 1 Home, 4 and 5 in the order you heard, then Choose. Major or minor, Build the chord and Chord changes each need 5 right answers in a set of 6 rounds. Two right answers in a row lead one step up and a miss leads one step down. Again, Slower, Play with me and Easier retry are practice in all four games, and each comes back for a review after 1, 3 and 7 days.',
    ear: 'In Tune by ear hear a phrase of two bars from the marked key. Try the keys as long as you like, then press Play it now, wait for the count and play the phrase once. Every note must be right and in time, and the last one ends in time. You need 2 right takes in a set of 3 rounds. Your very first two rounds, Again, Slower, Play with me and Easier retry are practice. It comes back for a review after 1, 3 and 7 days.',
    songbook: 'In Songbook pick a tune, learn its phrases one by one, then play the whole tune. A phrase needs every note right, a whole tune at least 9 of 10 notes. In Add the chords pick a tune you learned, tap a box, then 1 Home, 4 or 5, and press Check when every box is full. Every box has to fit. In Lead the band you play the melody of a tune while the garden plays along, and Replay plays your whole performance. The goal of each of these three games is all 5 tunes. Slower, Play with me and Easier retry are practice there, and Again is free.',
    takes: 'The picture after a take shows the notes of the tune as boxes and your notes over them. When timing is not set up, only the order and the pitch of your notes are judged. In a short phrase you then play at your own speed and press Done. Such a take counts and is marked notes only, until a right take with timing.',
    experiments: 'Slide two tones and Hidden notes are experiments without a score. In the first one move the slider, or press − and +, and stay where the sound changes. In the second one play each hidden note, then two pairs of notes, and tap a mark to hear just its two notes.',
    concert: "In the concert, Mute silences one creature. In Mix, pick a creature, try its next pattern for one bar and press Swap to keep it. Solo plays one creature alone. Restore brings back everyone's first pattern.",
    storage: "Your progress, reviews, mix and results stay in this browser. For Your results each answer keeps its day, whether it was right, had help or was a review, what was asked and what went wrong. Of older answers only the totals stay. Clearing this site's data resets the garden.",
    vibration: 'Count-in vibration works on supported devices.',
  },
  shortcuts: {
    focus: ['Tab / Shift+Tab', 'Move focus'],
    activate: ['Enter', 'Activate button'],
    nests: ['1 / 2', 'Left / right nest'],
    blend: ['1 / 2 in Blend or clash', 'Blend / Clash, or first / second in the easier retry'],
    scales: ['1 / 2 in Scales and Major or minor', 'Major / Minor'],
    changes: ['1 / 4 / 5 in Chord changes', 'Play the chord Home, 4 or 5 and put it in the next place'],
    harmony: ['1 / 4 / 5 in Add the chords', 'Put the chord Home, 4 or 5 in the selected box'],
    birds: ['1 to 4', 'Hear and select the bird at that place in Order the notes'],
    buttons: ['Tab, then Enter', 'Move left, Move right, Up, Same, Down, Confirm, Choose, Take back, Clear, Hear it, Change the middle note, Play it now, Done, Check, Replay, All tunes, a tune, a box and every button of Hidden notes'],
    stump: ['Space', 'Tap focused stump'],
    again: ['R / S', 'Again or Hear it again / Slower or Try slower'],
    keys: ['A W S E D F T G Y H U J K', 'Play and hold the piano keys, from left to right'],
    more: ['O / L in Tune by ear, Songbook and Lead the band', 'Play the two keys above them, C sharp and D'],
    arrows: ['← / → on the piano', 'Move along the keys'],
    key: ['Space on the piano', 'Play and hold the focused key'],
    slower: ['Shift+S', 'Slower while the piano is on screen, where S plays a note'],
    pause: ['Esc / M', 'Pause / mute'],
    slider: ['← / → on a slider', 'Adjust the volume, or the second tone in Slide two tones'],
  } as const satisfies Record<string, readonly [string, string]>,

  // One note in a sentence or for a screen reader, on a key or the staff, and in the picture of a take.
  note: { said: either, label: (note: string) => note, drawn: either, high: full, highLabel: full },
  sung,
  sungLabel: sung,
  distances,
  quality: { major: 'Major', minor: 'Minor' },
  answers: { blend: 'Blend', clash: 'Clash', first: 'First', second: 'Second' },
  orders: { first: 'first', second: 'second' },
  marks: birdMarks,
  tunes: {
    twinkle: 'Twinkle, Twinkle, Little Star', mary: 'Mary Had a Little Lamb', moon: 'Au clair de la lune', joy: 'Ode to Joy', jacques: 'Frère Jacques',
  } satisfies Record<TuneId, string>,

  garden: {
    captions: {
      listening: 'Listen…', entry: "Want to hear who's here?", preview: 'Comfortable? Try it again or wake the birds.', visitor: 'Listen to our visitor.',
      question: 'Which bird sang it back?', echo: 'Listen…', feedback: 'Listen again.', confirmed: 'Ready for another pair?', playing: 'Listen…',
      waiting: 'Listen…', taking: 'Your turn.', instruction: 'Press Start when you are ready.',
    },
    asks: { nest: 'Which bird sang it back?', window: 'Which window had the call?', both: 'Pick a window and a nest.' },
    paused: 'Garden paused', muted: 'Sound is muted. Unmute to listen.', resuming: 'Resuming…',
    signs: { listen: 'Listen', turn: 'Your turn', guide: 'The guide plays' },
    verdicts: { Right: 'Right', 'Not quite': 'Not quite', 'Not scored': 'Not scored' },
    shapes: {
      'on time': 'On time', early: 'Early', late: 'Late', missed: 'Missed', extra: 'Extra', tap: 'Your tap', right: 'Right', wrong: 'Wrong note',
    } satisfies Record<Mark['kind'] | NoteKind | 'tap', string>,
    whenToTap: 'When to tap', zone: 'On-time zone', noTaps: 'No expected taps', theTune: 'The tune',
    steps: (beats: number, onsets: readonly number[]) => `${beats} steps.` + (onsets.length ? ` Tap on ${onsets.join(', ')}.` : ''),
    mute: 'Mute', unmute: 'Unmute', pause: 'Pause', resume: 'Resume', again: 'Again', replay: 'Replay', againReplay: 'Again (Replay)',
    // On the button of one part of the concert.
    partMute: 'Mute', partUnmute: 'Unmute',
    hearAgain: 'Hear it again', slower: 'Slower', normalSpeed: 'Try at normal speed', trySlower: 'Try slower',
    mutePart: (part: Part) => `Mute ${parts[part]}`, unmutePart: (part: Part) => `Unmute ${parts[part]}`,
    tapBird: 'Tap a bird to hear it.', birdPlace: (mark: BirdMark, place: number, of: number) => `${birdMarks[mark]}: place ${place} of ${of}`,
    stays: 'Stays', moves: 'Moves', staysSaid: 'stays', movesSaid: 'moves', firstNote: 'first note',
    whiteKey: (n: number) => `White key ${n}`, blackKey: (n: number) => `Black key ${n}`,
    keyMarks: { heard: 'heard', yours: 'your key', fits: 'settles the clash' },
    staffPlace: (n: number) => `Place ${n}`, staffNote: (pitch: number) => `The note ${staffPlaces[pitch]}`,
    higherOctave: 'Higher octave', lowerOctave: 'Lower octave',
    box: (n: number) => `Box ${n}`, boxChord: (step: number) => `chord ${step}`, boxEmpty: 'empty', boxFits: 'fits', boxGiven: 'filled for you',
    boxMisses: (accepted: readonly number[]) => `does not fit. These fit: ${accepted.join(' or ')}`, boxSteps: (accepted: readonly number[]) => accepted.join(' or '),
    notesSoFar: (n: number, of: number) => `${n} of ${of} notes`,
    chordsSoFar: (chosen: readonly number[], of: number) => `${chosen.length} of ${of} chords${chosen.length ? `: ${chosen.join(', ')}` : ''}`,
    yours: 'Your answer', shortcuts: 'Keyboard shortcuts',
  },

  common: {
    listen: 'Listen.', listening: 'Listen…', again: 'Listen again.', withMe: 'Listen with me.', yourTurn: 'Your turn.', yourAnswer: 'Your answer.', whatYouHeard: 'What you heard.',
    review: "Review: this does not change the level's count.", practice: 'Practice: this round does not count.', practiceTake: 'Practice: this take does not count.',
    stepUp: (step: number, what: string) => `Up to step ${step}: ${what}.`,
    stepDown: (step: number, what: string) => `The next new round goes back to step ${step}: ${what}.`,
  },
  // The button that leads on from a result.
  next: {
    pair: 'Next pair', round: 'Next round', part: 'Next part', leap: 'Next leap', walk: 'Next walk', rhythm: 'Next rhythm', easier: 'Easier retry',
    easierWalk: 'Easier walk', halves: 'Two steps at a time', tryAgain: 'Try again', mastered: 'Mastered · Play again', masteredWalk: 'Mastered · Walk again',
    alone: 'Try without help', allTunes: 'All tunes', wholeTune: 'Whole tune', wholePhrase: 'Whole phrase', withBand: 'Play it with the band',
    phrase: (n: number) => `Phrase ${n}`,
  },
  count: {
    text({ size, required, right, needed, left, last, mastered, unit }: Count) {
      if (mastered) return `Mastered: at least ${required} of ${size}${unit ? ` ${unit}s` : ''} right in one set.`
      const before = last === undefined ? '' : `That set ended with ${rightOf(last, unit)}, ${required} needed. New set: `
      const so = `${before}${rightOf(right, unit)} so far. ${needed || 'No'} more needed, ${several(left, unit ?? 'round')} left`
      return needed <= left ? `${so} in this set.` :
        `${so}: this set can no longer reach its goal. A new set starts after ${left === 1 ? 'that' : 'those'} ${unit ?? 'round'}${left === 1 ? '' : 's'}.`
    },
    card({ size, required, right, needed, left, mastered, unit }: Count) {
      if (mastered) return 'Mastered'
      return `${rightOf(right, unit)} in this set, ${required} of ${size} needed` +
        (needed <= left ? '' : `. Too few ${unit ?? 'round'}s left: a new set starts after ${several(left, unit ?? 'round')}`)
    },
  },

  map: {
    lines, reviews, goals,
    review: (stage: Stage) => `Review: ${names[stage]}`, start: (activity: Activity) => `Start ${names[activity]}`,
    played: 'Played', notPlayed: 'Not played yet', experiment: 'Experiment, no score', free: 'Free play', due: 'A review is due',
    notes: {
      review: "A review does not change the level's count.",
      practice: 'Again, Slower and Play with me turn a round into practice that does not count.',
      zone: 'Tap inside the band at each step. One step may be missed, early or late. An extra tap makes the round not right.',
      firstWalk: 'Your very first walk is practice too, and its steps keep their sound.',
      warmup: 'Your very first rhythm and Two steps at a time are practice too.',
      easier: 'The easier retry is practice too.',
      retries: 'Try again and the easier retry are practice too.',
      free: 'Tapping one bird to hear it is free.',
      trying: 'Trying keys is free. The last key you play is your answer.',
      lengths: 'Scales of three and five notes are a warm-up without a score. One right answer without help opens the next length.',
      collecting: 'Pressing keys to listen is free. Only Choose sends your answer.',
      comparing: 'Change the middle note, after your answer, has no score.',
      listening: 'After each set one listening round has no score.',
      experiment: 'An experiment has no score and no review.',
      songs: 'Slower, Play with me and the easier retry are practice. Again is free, and you can try as often as you like.',
      chords: 'Slower, Play with me and the easier retry are practice. A repeated phrase takes the same chords. Only the last box has its own.',
      attempts: 'Your very first two rounds are practice too. The last note counts from its start to its end.',
      takes: 'Trying keys is free. Without Timing only the order and the pitch of the notes are judged.',
      timing: 'Taps are scored only after Timing is set up.',
      namedNotes: 'Your very first two rounds are practice too.',
      intervals: 'The first three leaps, and the first two of part 2, are practice too.',
    },
    // Offered on the first screen of a visit.
    invitations: {
      'Stage 1': 'The birds have a new call. Try Review.',
      'Stage 2': 'The beetle has a new walk. Try Review.',
      'Stage 3': 'The woodpecker has a new knock. Try Review.',
      'Higher or lower': 'Two birds have new notes. Try Review.',
      'Order the notes': 'A row of birds has new notes. Try Review.',
      'Follow the tune': 'The birds have a new tune. Try Review.',
      'Named notes': 'The keys have new notes. Try Review.',
      Intervals: 'The keys have a new leap. Try Review.',
      'Blend or clash': 'Two notes wait together. Try Review.',
      'Settle the clash': 'The keys have a new clash. Try Review.',
      Scales: 'The keys have a new scale. Try Review.',
      'Major or minor': 'Three notes wait together. Try Review.',
      'Build the chord': 'The keys have a new chord. Try Review.',
      'Chord changes': 'The chords have a new order. Try Review.',
      'Tune by ear': 'The keys have a phrase for you. Try Review.',
    } satisfies Record<Stage, string>,
  },

  timing: {
    check: 'Check timing before scored walks.', remembered: 'Using the remembered timing for this setup. Calibrate replaces it.',
    available: 'Check timing for this setup. Practice is always available.', again: 'Check timing again for this setup.',
    varied: "The timing varied. Let's listen together. Try a practice walk, then compare speakers and Bluetooth with the same input. Tapping or playback can vary.",
    twoNeeded: 'Two consistent checks are needed.', repeat: 'Repeat two consistent checks.', repeatOrUntimed: 'Repeat two consistent checks or play untimed.',
    ready: 'Timing ready for this setup.', oneMore: 'One more consistent check on this setup will confirm the timing.',
    steadier: 'Timing was steadier on speakers. The output may make a difference.', bothVaried: 'Timing varied on both outputs. The cause is unclear.',
    fourClicks: 'Listen for four clicks.', tapAlong: 'Tap along from the next click.', yourSteps: 'Listen to your steps.', fourSteps: 'Listen for four steps.',
    tapFour: 'Tap the next four steps.', step: (n: number) => `Step ${n} of 4`, unavailable: 'Sound unavailable. Try Listen again.',
  },

  birds: {
    now: 'Now listen to the left bird, then the right.', window: (window: Side) => window ? 'Second window' : 'First window',
    // The note and both voices. A maraca has no note, and in a question about windows there is only the call.
    sang: (note: string) => `The bird sang ${either(note)}.`,
    difference: (note: string, call: Voice, other: Voice) => other === 'maraca' ?
      `The call was a ${voices[call]} on ${either(note)}, the other bird a ${voices[other]}.` :
      `Both birds sang ${either(note)}. The call was a ${voices[call]}, the other bird a ${voices[other]}.`,
    timbre: 'That difference is called timbre.',
    // The parts of an answer that were wrong. `call` is the window with the call.
    voiceWrong: "The bird's voice was wrong.", onlyVoiceWrong: "The window was right, the bird's voice was wrong.",
    bothWrong: (call: Side) => `The window and the bird's voice were wrong. The call was in the ${ordinals[call]} window.`,
    windowWrong: (call: Side) => `The window was wrong. The call was in the ${ordinals[call]} window.`,
    onlyWindowWrong: (call: Side) => `The bird was right, the window was wrong. The call was in the ${ordinals[call]} window.`,
    sideBySide: 'Hear them side by side.', matching: 'The matching bird, then the visitor.', yours: 'Your bird, then the visitor.',
    windows: 'Listen through two windows.', visitor: 'Listen to our visitor.', right: 'That bird sang it back!',
    silence: (window: Side) => `The ${ordinals[window]} window held silence.`,
    closer: 'The next two voices are closer.', easier: 'In the next new round the voices are easier to tell apart.',
  },

  pitch: {
    // `chosen` is there after a miss.
    pair: (asked: Asked, bird: Side, note: Pitch, other: Pitch, chosen?: Side) =>
      `${chosen === undefined ? 'The' : `You chose the ${sides[chosen]} bird, but the`} ${sides[bird]} bird sang ${asked}: ${sung[note]} is ${asked === 'higher' ? 'above' : 'below'} ${sung[other]}.`,
    row: (notes: readonly Pitch[]) => `From lowest to highest the birds sang ${list(notes.map(note => sung[note]))}.`,
    rowWrong: (before: Pitch, after: Pitch) => `In your row ${sung[before]} comes before ${sung[after]}, but ${sung[after]} is lower.`,
    tune: (moves: readonly Move[]) => `${capital(tunePath(moves))}.`, bothWrong: (moves: readonly Move[]) => `Both moves were wrong: ${tunePath(moves)}.`,
    moveWrong: (which: Side, move: Move, from: Pitch, to: Pitch) =>
      `The ${ordinals[which]} move was wrong: there the tune ${move ? `${paths[move]}, from ${sung[from]} to ${sung[to]}` : `stayed on ${sung[from]}`}.`,
    // The drawing of a result in words.
    pairDrawn: (left: Pitch, right: Pitch, chosen?: Side) =>
      `The left bird sang ${sung[left]}, the right bird ${sung[right]}.${chosen === undefined ? '' : ` Your answer: the ${sides[chosen]} bird.`}`,
    rowDrawn: (row: readonly (readonly [BirdMark, Pitch])[], yours?: readonly (readonly [BirdMark, Pitch])[]) => {
      const told = (birds: typeof row) => list(birds.map(([mark, note]) => `${birdMarks[mark]} ${sung[note]}`))
      return `From lowest to highest: ${told(row)}.${yours ? ` Your row: ${told(yours)}.` : ''}`
    },
    tuneDrawn: (notes: readonly Pitch[], moves: readonly Move[], yours?: readonly Move[]) => {
      const told = (moves: readonly Move[]) => moves.map(move => moveNames[move]).join(', ')
      return `The tune: ${notes.map(note => sung[note]).join(', ')}. Its moves: ${told(moves)}.${yours ? ` Your answer: ${told(yours)}.` : ''}`
    },
    heard: 'What you heard', left: 'Left', right: 'Right', sorted: 'Lowest to highest', yourRow: 'Your row', theTune: 'The tune', yourAnswer: 'Your answer',
    moves: moveNames,
    openings: {
      'Higher or lower': 'The left bird sings, then the right.', 'Order the notes': 'The birds sing from left to right.', 'Follow the tune': 'Listen to the tune.',
    },
    levels: {
      'Higher or lower': { 1: 'two notes far apart', 2: 'two notes closer together', 3: 'two neighbouring notes' },
      'Order the notes': { 1: 'three notes far apart', 2: 'three neighbouring notes', 3: 'four neighbouring notes' },
    },
    hearRow: 'Your row.', hearSorted: 'Now from lowest to highest.',
    // The word stands out in the question.
    asked: { higher: 'higher', lower: 'lower' }, which: (asked: Asked) => `Which bird sang ${asked}?`,
    order: 'Put the birds in order, from lowest to highest.', move: 'How did the tune move?',
  },

  taps: {
    onlySteps: 'Just the footsteps.', entered: 'Steps entered one by one are not scored.', noTiming: 'Timing was not set up, so your taps were not scored.',
    shifted: 'Your device may shift these places.',
    // The graph in words. Steps count from 1.
    graph(onsets: readonly number[], marks: readonly { kind: Mark['kind'] | 'tap', step: number }[]) {
      const words = marks.map(({ kind, step }) => kind === 'tap' ? `Your tap near step ${step}.` : kind === 'extra' ? `Extra tap near step ${step}.` : `Step ${step} ${kind}.`)
      const wanted = onsets.length ? `Expected ${onsets.length > 1 ? 'taps on steps' : 'tap on step'} ${list(onsets.map(String))}.` : 'No expected taps.'
      return [wanted, ...words.length ? words : ['No taps.']].join(' ')
    },
  },
  pulse: {
    slip({ kind, step, early }: Omit<TapSlip, 'afterRest'>) {
      switch (kind) {
        case 'none': return 'Tap the stump with each step.'
        case 'drift': return `Your taps began to ${early ? 'run ahead' : 'fall behind'} at step ${step}.`
        case 'displaced': return `Your tap at step ${step} came ${early ? 'early' : 'late'}.`
        case 'missing': return `There was no tap at step ${step}. Keep walking.`
        default: return `There was an extra tap near step ${step}.`
      }
    },
    invite: 'Can you walk with the beetle?', guide: 'I tap with each step.', eight: 'Tap the next eight steps.', silent: 'Tap along. Keep going when the steps stop.',
    fading: 'Tap along. Keep going as the steps fade.', four: 'Tap the next four steps.', right: 'You walked with the beetle.',
    allowed: { early: 'One early tap is still right.', late: 'One late tap is still right.', missed: 'One missed step is still right.' },
    together: 'We kept the same space between steps.', rule: 'One step may be missed, early or late, but no extra tap.',
    steady: 'That steady step is the pulse.', spacing: 'That steady spacing is the pulse.', unsure: 'Did your taps stay with the steps?',
  },
  rhythm: {
    slip({ kind, step, early, afterRest }: TapSlip) {
      const name = ordinals[step - 1]
      switch (kind) {
        case 'none': return 'Tap the stump after the count-in.'
        case 'extra': return `I waited on the ${name} step. Try leaving it empty.`
        case 'missing': return afterRest ? 'Hear how I come back after the gap?' : `I knocked on the ${name} step. Listen for it.`
        case 'drift': return `You began to ${early ? 'run ahead' : 'fall behind'} on the ${name} step. Try the footsteps alone.`
        case 'displaced': return `Your knock on the ${name} step came ${early ? 'early' : 'late'}.`
        case 'double': return `I knocked once on the ${name} step. You added one.`
      }
    },
    naming: 'That arrangement is a rhythm. The silent step is a rest.', withMe: 'Echo with me.', twoSteps: 'Listen to two steps.', twoMore: 'Listen to two more.',
    ready: 'Get ready to echo.', join: 'Now join them.', listen: 'Listen to the woodpecker.', faster: 'Can you keep the gap when the beetle walks faster?',
    memory: 'Now a little faster, from memory.', fasterTake: 'Faster take', normalTake: 'Normal take', allSteps: 'All four steps', lastSteps: 'Steps 3 and 4', firstSteps: 'Steps 1 and 2',
    mineThenYours: "Let's hear mine, then yours.", yourTaps: 'Listen to your taps.',
    openingRight: "You left a space on step three. That's a rest. Can you still hear the space?", openingGuided: "There is a space on step three. That's a rest.",
    gap: 'That gap is a rest.', match: 'Your knocks and rests match.', openingUnsure: 'Did we both leave step three empty?',
    joined: 'You joined both halves.', kept: 'You kept the rhythm and its rests.', keptBoth: 'You kept the rhythm and its rests at both speeds.',
    together: 'We kept the same rhythm and rests.', unsure: 'Did we leave the same steps empty?',
  },

  keys: { example: 'First an example.', play: 'Play any key. It sounds until you let go.', answer: 'Your answer' },
  named: {
    twoNotes: 'A starting note, then two notes.', oneNote: 'A starting note, then one note.', mystery: 'Find the note after the starting note on the keys.',
    find: 'Find the key and the staff place of the note.', read: 'Find the key of this note on the staff.', name: 'Name',
    ask: { only: 'The note: find its key, name and staff place.', first: 'First note: find its key, name and staff place.', second: 'Second note: find its key, name and staff place.' },
    mysteryMissed: (higher: boolean) => `Your key was ${higher ? 'higher' : 'lower'} than the note you heard.`,
    // What each note was, and the wrong parts of its answer. With `reading` the second note stood on the staff.
    explain(notes: readonly { note: string, slips: readonly (readonly ['key' | 'name' | 'place', string])[] }[], reading: boolean) {
      const missed = notes.some(({ slips }) => slips.length)
      const parts = { key: 'key', name: 'name', place: 'staff place' }
      return capital(notes.map(({ note, slips }, i) => {
        const what = reading ? i ? 'the note on the staff' : 'the note you heard' : notes.length < 2 ? 'the note' : `the ${ordinals[i]} note`
        return missed && !slips.length ? '' : `${what} was ${note}${slips.length ? `, but you gave ${list(slips.map(([part, given]) => `${parts[part]} ${given}`))}` : ''}`
      }).filter(Boolean).join(missed ? ', and ' : ' and ')) + '.'
    },
    staff: (notes: readonly { note: string, pitch: number, place?: number }[]) => notes.map(({ note, pitch, place }) =>
      `${note} is ${staffPlaces[pitch]}.${place === undefined ? '' : ` Your place: ${staffPlaces[place]}.`}`).join(' '),
  },
  intervals: {
    part: (part: number) => `Part ${part}`, second: (required: number, size: number) => `Part 1 is done: at least ${required} of ${size} right in one set. Part 2 is open.`,
    twoLeaps: 'Two leaps, one after the other.', oneLeap: 'One leap up.', which: (leap: Leap) => `Which leap was the ${distances[leap]}, the first or the second?`,
    find: 'The first key is marked. Find the second one.', name: 'The leap', findAndName: 'Find the second key, then name the leap.',
    easier: (right: Side, leap: Leap) => `The ${ordinals[right]} leap was the ${distances[leap]}.`,
    easierWrong: (chosen: Side, right: Side, leap: Leap) => `You chose the ${ordinals[chosen]} leap, but the ${ordinals[right]} one was the ${distances[leap]}.`,
    firstMissed: (higher: boolean) => `Your key was ${higher ? 'higher' : 'lower'} than the second note you heard.`,
    // `key` and `name` are the wrong parts of an answer.
    explain: (first: string, second: string, leap: Leap, { key, name }: { key?: string, name?: Leap } = {}) => {
      const slips = [...key ? [`your key was ${either(key)}`] : [], ...name ? [`your name was ${distances[name]}`] : []]
      return `${first} up to ${second} is a ${distances[leap]}${slips.length ? `, but ${list(slips)}` : ''}.`
    },
  },
  blend: {
    levels: { 1: 'pairs that are easy to tell apart', 2: 'pairs that are harder to tell apart', 3: 'the hardest pairs' },
    twoPairs: 'Two pairs, one after the other.', open: 'A listening round without a score. Two notes sound together, twice.', twice: 'Two notes sound together, twice.',
    whichClashes: 'Which one clashes, first or second?', askOpen: 'No score here. What do you hear, blend or clash?', ask: 'Do they blend or clash?',
    clear: { blend: 'You chose Blend. This is a clear blend.', clash: 'You chose Clash. This is a clear clash.' },
    pairClashes: (pair: Side, low: string, high: string) => `The ${ordinals[pair]} pair clashes: ${low} and ${high} are a minor second.`,
    youHeard: { blend: 'You heard a blend.', clash: 'You heard a clash.' },
    differs: (low: string, high: string, distance: Distance) => `${low} and ${high} are a ${distances[distance]}. People and styles differ on it: some hear a blend, others a clash.`,
    explain: (low: string, high: string, effect: 'blend' | 'clash', distance: Distance) =>
      `${low} and ${high} ${effect}. This distance is ${distance === 'octave' ? 'an' : 'a'} ${distances[distance]}.`,
    first: 'What blends also depends on what you are used to, the style and the music around it.', noScore: 'This listening round has no score.',
  },
  settle: {
    same: 'The same clash, with three keys to try.', fresh: 'A new clash.', ask: 'Try other keys in place of the moving note, until the pair sounds calm.',
    exampleClash: 'First an example: a clash…', exampleCalm: '…moves to a calm pair.', clash: 'The clash.', closest: 'The closest key that settles it.', yours: 'Your pair.',
    open: 'This key is open: some people hear a blend, others a clash. Choose another one.',
    // `octave` tells that the key that settles lies an octave from the note that stays.
    solution: (moves: string, stays: string, key: string, octave: boolean) => `${either(moves)} clashed with ${either(stays)}, and ${either(key)}${octave ? ' an octave away' : ''} settles it.`,
    right: (moves: string, stays: string, key: string, octave: boolean) => `${either(moves)} clashed with ${either(stays)}, and ${either(key)}${octave ? ' an octave away' : ''} settled it.`,
    wrong: (moves: string, stays: string, mine: string, key: string, octave: boolean) =>
      `${either(moves)} clashed with ${either(stays)}, and so does your ${either(mine)}: the closest key that settles it is ${either(key)}${octave ? ' an octave away' : ''}.`,
    first: 'A clash is not a mistake. It makes tension, and the calm sound after it feels like rest.',
  },
  scales: {
    warm: (length: number) => `Warm-up without a score: the first ${counts[length]} notes of a scale.`, whole: 'A whole scale going up.',
    start: (length: number) => `The first ${counts[length]} notes of a scale.`, name: 'The scale', ask: 'Is the scale major or minor?',
    restore: 'Steps 6 and 7 are missing. Add them on the keys by ear.',
    play: (length: number) => `Play the same ${counts[length]} notes in order. The first key is marked.`,
    nowPlay: (length: number) => `Now play the same ${counts[length]} notes in order. The first key is marked.`,
    step: (step: number, quality: Quality) => `Step ${step} in ${quality}, over the first note.`,
    solution: (root: string, quality: Quality, notes: readonly string[]) => `This was ${root} ${quality}: ${list(notes)}.`,
    explain({ root, quality, notes, naming, building, called, slip }: ScaleAnswer) {
      const scale = `${root} ${quality}`
      const wrong = slip && `${slip.steps.length > 1 ? `your steps ${list(slip.steps.map(String))} differed: step` : 'your step'} ${slip.steps[0]} was ${either(slip.mine)} instead of ${either(slip.right)}`
      const name = called && `you called it ${called}`
      if (!naming) return wrong ? `This was ${scale}, but ${wrong}.` : `You built ${scale}: ${list(notes)}.`
      if (!building) return `This was ${scale}: ${list(notes)}${name ? `, but ${name}` : ''}.`
      return `This was ${scale}: ${name ? wrong ? `${name}, and ${wrong}` : `your notes were right, but ${name}` :
        wrong ? `your name was right, but ${wrong}` : `your name and all ${counts[notes.length]} notes were right`}.`
    },
    warmCount: 'Warm-up: this round does not count.', opened: (length: number) => `Scales of ${counts[length]} notes are open now.`,
    opens: (length: number) => `One right answer without help opens ${counts[length]} notes.`,
  },
  chords: {
    // Another kind on the same first note has its own names.
    written: (quality: Quality, notes: readonly string[]) => `${capital(quality)} is written ${list(notes)}.`,
    levels: { 1: 'one note at a time, then together', 2: 'only together' }, changeLevels: { 1: 'two chords', 2: 'three chords', 3: 'four chords' },
    kinds: 'First a major and a minor chord, then your chord again.', slowly: 'Three notes, one at a time, then together.', twice: 'Three notes together, twice.',
    ask: 'Is the chord major or minor?', thisMajor: 'This one is major.', thisMinor: 'This one is minor.', yoursAgain: 'Now your chord again.',
    was: (root: string, quality: Quality, notes: readonly string[]) => `${triad(root, quality, notes)}.`,
    chose: (root: string, quality: Quality, notes: readonly string[], chosen: Quality, middle: string) =>
      `${triad(root, quality, notes)}, but you chose ${chosen}, where the middle note is one key ${chosen === 'major' ? 'higher' : 'lower'}: ${either(middle)}.`,
    addMiddle: 'The lowest and the top note are there. Add the middle note by ear.', addTwo: 'The lowest note is there. Add the two other notes by ear.',
    played: (root: string, quality: Quality, notes: readonly string[], mine: readonly string[], missing: readonly string[]) =>
      `${triad(root, quality, notes)}, but you played ${list(mine.map(either))} instead of ${list(missing.map(either))}.`,
    // `written` are the new names of the two notes that stay.
    turned: (quality: Quality, from: string, to: string, stay: readonly [string, string], written?: readonly [string, string]) =>
      `Now it is ${quality}: the middle note moved one key ${quality === 'major' ? 'up' : 'down'}, from ${from} to ${to}. ${stay[0]} and ${stay[1]} stay${
        written ? `, now written ${written[0]} and ${written[1]}` : ''}.`,
    home: 'First the chord called Home.', firstThere: 'The first chord is there. Which one came next?',
    order: (length: number) => `Which ${counts[length]} chords came after Home? Put them in order.`, thisHome: 'This is Home.', now: 'Now the chords.',
    nth: (n: number, root: string) => `Chord ${n} was ${root}.`, yourNth: (n: number, root: string) => `Your chord ${n} was ${root}.`,
    ordered: (roots: readonly string[], steps: readonly number[]) =>
      `The chords were ${list(roots)}, on steps ${list(steps.map(String))}. Step 1 feels like home, the place where the music comes to rest.`,
    // `mine` and `right` are a chord by its lowest note and its step.
    disordered: (roots: readonly string[], n: number, mine: readonly [string, number], right: readonly [string, number]) =>
      `The chords were ${list(roots)}. Your chord ${n} was ${mine[0]} (step ${mine[1]}), not ${right[0]} (step ${right[1]}). Step 1 feels like home, the place where the music comes to rest.`,
  },

  takes: {
    now: 'Play it now', done: 'Done', stop: 'Stop', notesOnly: 'notes only', count: (n: number) => `Count-in: ${n}`,
    try: 'Try the keys as long as you like. Then press Play it now and wait for the count.',
    tryPaced: 'Try the keys as long as you like. Then press Play it now and play at your own speed.',
    playFirst: 'Play the phrase first, then press Done.', wait: 'Wait for the count.', yourTurn: 'Your turn. Press Done after the last note.',
    slip: noteSlip, letGo, rightInTime: 'Every note was right and in time.', right: 'Every note was right.', untimed: 'Notes only. Timing was not judged.',
    untimedCount: 'Notes only: timing was not judged.', expected: (notes: readonly string[]) => `Expected notes: ${notes.map(either).join(', ')}.`,
    original: 'The original.', yours: 'Your take.', firstPlace: 'The first place that differs.',
  },
  ear: {
    band: 'The same phrase, now with the cello and the woodpecker.', parts: ['Listen to two notes.', 'Listen to the first bar.', 'Listen to both bars.'] as const,
    phrase: 'Listen to a short phrase.', opening: 'This is the opening of “Twinkle, Twinkle, Little Star”: C C G G, A A G. Where was the big leap?',
    question: 'Where was the big leap?', leaps: { 'C G': 'C to G', 'G A': 'G to A', 'A G': 'A to G' },
    right: 'Yes, from C to G. That leap is a perfect fifth.', wrong: 'The big leap was from C to G. That is a perfect fifth.',
  },
  songbook: {
    learned: (done: number, of: number) => `${done} of ${of} tunes learned`, pick: 'Pick a tune.',
    phrases: (known: number, of: number) => `Phrases: ${known} of ${of}`, whole: 'Whole tune: ', chords: 'Chords: ', band: 'Band: ', learnedPhrase: 'Learned: ', playedRight: 'Played right: ',
    yes: 'yes', notYet: 'not yet', yesNotes: 'yes, notes only',
    pickPhrase: (tune: string) => `${tune}: pick a phrase or the whole tune.`, listenWhole: (tune: string) => `Listen to the whole tune: ${tune}.`,
    listenPhrase: (n: number) => `Listen to phrase ${n}.`, listenHalf: (n: number) => `Listen to the first half of phrase ${n}.`,
    count: (known: number, phrases: number, done: number, tunes: number) => `${known} of ${phrases} phrases learned. ${done} of ${tunes} tunes learned.`,
  },
  harmony: {
    done: (done: number, of: number) => `${done} of ${of} tunes with chords`, learnFirst: 'Learn a tune in the Songbook first. Then you can add its chords here.',
    withMe: 'Listen with me: chords that fit.', choose: (tune: string) => `${tune}: choose a chord for each box.`,
    fill: 'Fill the empty boxes. Again plays the tune with your chords.', full: 'Every box is full. Press Check, or change a chord.', fits: 'Every box fits.',
    wrong: (n: number) => `${n === 1 ? 'One box does' : `${n} boxes do`} not fit. Each one names the chords that do.`, practice: 'Practice: this does not count.',
  },
  band: {
    done: (done: number, of: number) => `${done} of ${of} tunes with the band`, listen: (tune: string) => `Listen to ${tune} with the band.`,
    listenPhrase: (n: number) => `Listen to phrase ${n} with the band.`, performance: 'Your performance.',
  },

  concert: {
    everyone: 'Everyone plays together.', birdsAlone: 'Listen to the birds alone.', changed: 'Listen. What changed?', guideAll: "I'll bring everyone in.",
    all: 'Four steps, then everyone plays.', guideBack: 'I bring it back and press Replay.', three: 'Four steps, then all three.', guideMutes: 'I mute the woodpecker.',
    replay: 'Now press Replay to hear all three.', bringBack: 'Bring it back. Now press Replay to hear all three.',
    bringAll: 'Bring everyone back. Then press Replay to hear all three.', mute: 'Mute the woodpecker. What changes?',
    // The muted parts that are not the woodpecker, and whether it is muted too.
    wrong: (muted: readonly Part[], woodpecker: boolean) => `That was the ${muted.map(part => parts[part]).join(' and the ')}. Unmute ${muted.length > 1 ? 'both' : 'it'}` +
      (woodpecker ? ' to hear the birds alone.' : ', then mute the woodpecker.'),
    end: "That's your garden!",
  },
  mixer: {
    pick: 'Pick a creature to conduct.', trying: (part: Part) => `Hear the ${parts[part]} try its next pattern. Swap keeps it.`,
    fresh: (changed: readonly Part[]) => `New pattern for the ${changed.map(part => parts[part]).join(' and ')}.`, restored: 'Everyone is back as they began.',
    willTry: (part: Part) => `The ${parts[part]} tries its next pattern on the next bar.`, willChange: (part: Part) => `The ${parts[part]} changes on the next bar.`,
    keeps: (part: Part) => `The ${parts[part]} keeps its pattern.`, willReturn: 'Everyone returns on the next bar.',
  },

  slide: {
    move: 'Move the slider and listen.', beats: 'The sound swells and fades. The two waves help each other, then cancel each other.',
    rough: 'The wobble is now too fast to follow, so it sounds rough.', two: 'Now most people hear two separate notes.',
    hertz: (hz: number) => `${hz} Hz`, apart: (hz: number) => `${hz} Hz apart`,
  },
  hidden: {
    press: 'Press a hidden note. Then the low note plays again.', pairs: 'Play both pairs. Then tap a mark to hear its two notes.',
    overtones: 'One note holds quieter, higher notes. They are called overtones.', nearly: 'Hidden note 4 is only close to E5: it sounds a little lower than the key.',
    rough: 'In a fifth, some hidden notes match. In a minor second, they rub against each other, and you hear that as rough.',
    none: 'Piano keys. No hidden note found yet.',
    // Note 4 only comes close to its key.
    found: (notes: readonly { n: number, letter: string, octave: number }[]) =>
      `Piano keys. ${notes.map(({ n, letter, octave }) => `Hidden note ${n} is ${n === 4 ? 'close to ' : ''}${full(letter, octave)}`).join('. ')}.`,
    pair: { fifth: 'Fifth', 'minor second': 'Minor second' }, notes: (one: string, two: string) => `${one} and ${two}`, firstPair: 'First pair', secondPair: 'Second pair',
    touch: (kind: 'match' | 'rub', left: number, one: string, right: number, two: string) => `Note ${left} of ${one} ${kind === 'match' ? 'matches' : 'rubs against'} note ${right} of ${two}`,
    drawing: (one: string, two: string, touches: readonly string[]) => `The first six notes inside ${one} and ${two}, from low to high. ${touches.join('. ')}.`,
  },

  results: {
    skills: { voices: 'Voices', beat: 'Beat and rhythm', pitch: 'Pitch', notes: 'Notes and intervals', blend: 'Blend', chords: 'Scales and chords', tunes: 'Tunes' },
    notEnough: 'Not enough rounds yet', noWeak: 'No weak area stands out.', none: '0 answers without help.',
    often: (says: string, misses: number, all: number, rounds: string) => `You often ${says}: in ${misses} of your latest ${all} ${rounds}.`,
    mixUp: (what: string, misses: number, all: number) => `You mix up ${what}: ${misses} of ${all}.`,
    fewRight: (right: number, of: number, game: Activity) => `${right} of your latest ${of} answers in ${names[game]} ${right === 1 ? 'was' : 'were'} right.`,
    latest: (right: number, of: number) => `${right} of the latest ${of} right.`, before: (right: number, of: number) => `${right} of the ${of} before them.`,
    day: (year: number, month: number, date: number) => `Latest answer: ${new Date(year, month - 1, date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.`,
    helped: (right: number, of: number) => `With help: ${right} of ${of} right.`, skill: (right: number, of: number) => `${right} of ${of} right without help.`,
    // What went wrong, after "You often".
    slips: {
      window: 'pick the wrong window', early: 'tap early', late: 'tap late', missedStep: 'miss a step', missedKnock: 'miss a knock', extraTap: 'add an extra tap',
      key: 'pick a wrong key', name: 'pick a wrong name', place: 'pick a wrong staff place', secondKey: 'pick a wrong second key',
      middle: 'miss the middle note', top: 'miss the top note', wrongNote: 'play a wrong note', leftOut: 'leave out a note', extraNote: 'add an extra note',
      earlyNote: 'start a note too early', lateNote: 'start a note too late', endEarly: 'let go of the last note too early', endLate: 'let go of the last note too late',
    },
    mixGap: { neighbours: 'mix up two neighbouring notes', third: 'mix up two notes a third apart', wider: 'mix up two notes that are far apart' } satisfies Record<Gap, string>,
    swapGap: { neighbours: 'swap two neighbouring notes', third: 'swap two notes a third apart', wider: 'swap two notes that are far apart' } satisfies Record<Gap, string>,
    wrongStep: (step: number) => `play a wrong step ${step}`, leftClash: (distance: Distance) => `leave a clash of a ${distances[distance]}`,
    misplaced: (step: string) => `choose the chord ${chordName(step)} where it does not fit`,
    // Which rounds were counted.
    rounds: (game: Activity) => `rounds of ${names[game]}`, windows: 'rounds of Find the bird with two windows',
    distance: (game: Activity) => `rounds of ${names[game]} with this distance`, noteRounds: 'notes of Named notes', scaleStep: 'rounds of Scales with this step',
    takes: (game: Activity) => `takes of ${names[game]}`, timedTakes: (game: Activity) => `takes of ${names[game]} with timing`,
    // What was mixed up.
    voices: (a: Voice, b: Voice) => `a ${voices[a]} and a ${voices[b]}`,
    upDown: 'a move up and a move down', upSame: 'a move up and a repeated note', downSame: 'a move down and a repeated note', effects: 'a blend and a clash',
    leaps(a: Leap, b: Leap) {
      const [[one, size], [two, other]] = [a.split(' '), b.split(' ')] as [[string, string], [string, string]]
      return size === other ? `a ${one} and a ${two} ${size}` : `a ${distances[a]} and a ${distances[b]}`
    },
    scales: 'a major and a minor scale', triads: 'a major and a minor chord', chords: (a: string, b: string) => `the chords ${chordName(a)} and ${chordName(b)}`,
  },
}

// Every text of `en` with any other words in it.
type Same<T> = T extends (...values: infer Values) => string ? (...values: Values) => string : T extends string ? string : { readonly [Key in keyof T]: Same<T[Key]> }
export type Texts = Same<typeof en>
