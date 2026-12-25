import './styles.css'
import { GardenAudio, type Cue } from './audio'
import { beat, Calibration, total, warmups } from './calibration'
import { mountGarden, type GardenAction, type Place } from './garden'
import { Interruption } from './interruption'
import { HiddenNotes, SlideTones } from './experiments'
import { KeyPlay } from './keyboard'
import { Take, type WalkRecord } from './scoring'
import { audioTime, captureEnd, type Input } from './timing'
import { BirdLesson } from './lessons/birds'
import { BlendLesson } from './lessons/blend'
import { BuildLesson, ChangesLesson, MajorMinorLesson } from './lessons/chords'
import { IntervalsLesson } from './lessons/intervals'
import { KeyLesson, NotesLesson, type KeyHost } from './lessons/notes'
import { PitchLesson } from './lessons/pitch'
import { PulseLesson } from './lessons/pulse'
import { RhythmLesson } from './lessons/rhythm'
import { BandLesson, HarmonyLesson } from './lessons/band'
import { ScalesLesson } from './lessons/scales'
import { SettleLesson } from './lessons/settle'
import { SongbookLesson } from './lessons/songbook'
import { EarLesson, TakeLesson, type KeyTake, type TuneHost } from './lessons/tunes'
import { Concert } from './concert'
import { cardText } from './lessons/assessment'
import { mountMap, type Activity, type Opening } from './map'
import { Mixer, type Conductor, type PartAction } from './mixer'
import type { Host } from './lessons/taps'
import { Store, type Saved } from './progress'
import { Reviews, type PitchStage, type Stage } from './review'
import { Stats } from './stats'

const setup = document.querySelector<HTMLDialogElement>('#setup')!
const status = document.querySelector('#timing-status')!
const input = document.querySelector<HTMLSelectElement>('#input-route')!
const output = document.querySelector<HTMLSelectElement>('#output-route')!
const button = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!
const store = new Store()
const stats = new Stats(store)
const setupBefore = store.get('timing')
const calibration = new Calibration(setupBefore?.input ?? 'pointer', setupBefore?.output ?? 'speakers',
  setupBefore?.routes, value => store.set('timing', value))
const garden = mountGarden(handle, store.get('vibration'))
const map = mountMap(handle, closeMap, () => stats.results)
const audio = new GardenAudio(interrupt)
const interruption = new Interruption(audio)
const varied = "The timing varied. Let's listen together. Try a practice walk, then compare speakers and Bluetooth with the same input. Tapping or playback can vary."
let volume = .1
let needsCount = false
let counting: { remaining: number, last?: number, next: number } | undefined
let routeChanged = false
let returnToLesson = false
const publish = (name: string) => (detail: object) => {
  document.dispatchEvent(new CustomEvent(name, { detail }))
}
function save<Name extends 'birds' | 'pulse' | 'rhythm' | 'higher' | 'order' | 'tune' | 'notes' | 'intervals' | 'blend' | 'settle' | 'scales' | 'chords' | 'build' | 'changes' | 'ear' | 'songbook' | 'harmony' | 'band' | 'mix'>(name: Name) {
  return (value: NonNullable<Saved[Name]>) => {
    store.set(name, value)
    publish('garden-' + name)(value)
  }
}
const reviews = new Reviews(schedules => store.set('reviews', schedules), store.get('reviews'))
const host: Host = {
  play(cues, record) {
    stopPulse()
    counting = undefined
    capture = record && { record, kind: 'lesson' }
    return audio.play(cues)
  },
  stop() {
    capture = undefined
    audio.cancel()
  },
  get now() { return audio.reading().audio },
  get correction() { return calibration.correction },
  enterSteps, practice: savePractice, played,
  // The second exercise of a review is another round of the same activity.
  go(to) { to === 'Review' && place === 'Review' ? begin(to) : introduce(to) },
  completed(stage) { reviews.completed(stage) },
  recalled(stage, success) {
    const more = reviews.recalled(stage, success)
    // One round a visit. From here a master mute returns to the stage itself.
    if (!more) {
      place = stage
      reviewed = true
    }
    return more
  },
  answered(game, answer) { stats.add(game, answer) },
}
const birds = new BirdLesson(garden, playBirds, interruption, save('birds'), host, store.get('birds'))
const pulse = new PulseLesson(garden, host, interruption, save('pulse'), store.get('pulse'))
const rhythm = new RhythmLesson(garden, host, interruption, save('rhythm'), store.get('rhythm'))
const pitch = (stage: PitchStage, name: 'higher' | 'order' | 'tune') =>
  new PitchLesson(stage, garden, playBirds, interruption, save(name), host, store.get(name))
const keyHost: KeyHost = {
  go: host.go, completed: host.completed, recalled: host.recalled, answered: host.answered,
  prepare(voice, low, size = 13) { audio.prepare(Array.from({ length: size }, (_, i) => ({ voice, pitch: low + i }))) },
}
const notes = new NotesLesson(garden, playBirds, interruption, save('notes'), keyHost, store.get('notes'))
const intervals = new IntervalsLesson(garden, playBirds, interruption, save('intervals'), keyHost, store.get('intervals'))
const blend = new BlendLesson(garden, playBirds, interruption, save('blend'), keyHost, store.get('blend'))
const settle = new SettleLesson(garden, playBirds, interruption, save('settle'), keyHost, store.get('settle'))
const scales = new ScalesLesson(garden, playBirds, interruption, save('scales'), keyHost, store.get('scales'))
const majorMinor = new MajorMinorLesson(garden, playBirds, interruption, save('chords'), keyHost, store.get('chords'))
const build = new BuildLesson(garden, playBirds, interruption, save('build'), keyHost, store.get('build'))
const changes = new ChangesLesson(garden, playBirds, interruption, save('changes'), keyHost, store.get('changes'))
const tuneHost: TuneHost = {
  play(cues, keys) {
    const start = host.play(cues)
    capture = keys && { record() {}, kind: 'lesson', keys }
    return start
  },
  stop: host.stop, get now() { return host.now }, get correction() { return host.correction },
  go: host.go, completed: host.completed, recalled: host.recalled, answered: host.answered,
  prepare(notes) { audio.prepare(notes) },
}
const ear = new EarLesson(garden, tuneHost, interruption, save('ear'), store.get('ear'))
const songbook: SongbookLesson = new SongbookLesson(garden, tuneHost, interruption, save('songbook'), store.get('songbook'),
  id => ({ chords: !!harmony.saved[id]?.done, band: band.saved[id] }))
const harmony: HarmonyLesson = new HarmonyLesson(garden, tuneHost, interruption, save('harmony'), store.get('harmony'), () => songbook.saved)
const band = new BandLesson(garden, tuneHost, interruption, save('band'), store.get('band'), () => harmony.saved)
const slideTones = new SlideTones(garden, audio, interruption)
const hiddenNotes = new HiddenNotes(garden, cues => { host.play(cues) }, interruption)
const freeKeys = new KeyPlay(garden, () => audio.cancel(), interruption, keyHost.prepare)
const stages = {
  'Stage 1': birds, 'Stage 2': pulse, 'Stage 3': rhythm,
  'Higher or lower': pitch('Higher or lower', 'higher'), 'Order the notes': pitch('Order the notes', 'order'),
  'Follow the tune': pitch('Follow the tune', 'tune'), 'Named notes': notes, Intervals: intervals,
  'Blend or clash': blend, 'Settle the clash': settle,
  Scales: scales, 'Major or minor': majorMinor, 'Build the chord': build, 'Chord changes': changes, 'Tune by ear': ear,
}
const tuneGames = { Songbook: songbook, 'Add the chords': harmony, 'Lead the band': band }
const invitations: Record<Stage, string> = {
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
}
const conductor: Conductor = {
  play(cues) {
    stopPulse()
    counting = undefined
    capture = undefined
    audio.play(cues, garden.slow)
  },
  open(parts, at) { audio.open(parts, at) },
}
const concert = new Concert(garden, conductor, interruption, detail => {
  played('Concert')
  publish('garden-concert')(detail)
}, introduce)
const mixer = new Mixer(garden, conductor, interruption, save('mix'), store.get('mix'))

interface Lesson {
  again(changedSpeed?: boolean): void
  tryAgain?(): void
  next?(): void
  assist?(): void
  footsteps?(): void
  conduct?(action: PartAction): void
  take?(): void
  replay?(): void
  contents?(): void
  check?(): void
  pick?(which: number): void
}
let lesson: Lesson = birds
let place: Place | undefined
// The activity whose instruction is open or waits for sound. After Start it begins without one.
let heading: { to: Activity, start: boolean } | undefined
// A visit offers one review.
let reviewed = false
// The player hears their own answer. The next key they press cuts it short.
let reciting = false
let pulseFrame: number | undefined
let pulseStart = 0
let capture: { record: (time: number) => void, kind: 'calibration' | 'walk' | 'lesson', keys?: KeyTake } | undefined
let practice: { cues: Cue[], walk?: WalkRecord } | undefined
let pattern: { hits: boolean[], done: (hits: boolean[]) => void } | undefined

function steps(count: number, countingIn = false, interval = beat): Cue[] {
  return Array.from({ length: count }, (_, i) => ({
    at: i * interval, sound: 'step', draw: () => garden.beat(countingIn),
  }))
}

function played(activity: Opening) {
  const before = store.get('played') ?? []
  if (!before.includes(activity)) store.set('played', [...before, activity])
}

const dueReview = () => reviewed ? undefined : reviews.due

// Every way into an activity shows its instruction first, in silence.
function introduce(to: Activity) {
  stopPulse()
  audio.cancel()
  interruption.complete()
  returnToLesson = false
  garden.instruct()
  clearTake()
  heading = { to, start: false }
  map.instruct(to, to === 'Review' ? dueReview() : undefined)
}

function begin(to: Activity) {
  heading = undefined
  go(to, needsCount)
  needsCount = false
  checkRoute()
  if (routeChanged) openSetup()
}

// The map can be opened before the first chirp and while the garden is paused.
function visit(to: Activity) {
  heading = { to, start: false }
  if (garden.phase === 'entry') return garden.listen()
  if (!garden.paused) return introduce(to)
  interruption.complete()
  garden.instruct()
  garden.resume()
}

// Sound is ready again after a choice on the map or a late Start.
function arrive({ to, start }: NonNullable<typeof heading>) {
  if (start) begin(to)
  else introduce(to)
}

function openMap() {
  const done = (activity: Opening) => store.played(activity) ? 'Played' : 'Not played yet'
  const level = (stage: Stage) => cardText(stages[stage].count)
  map.open({
    Birds: done('Birds'), Walk: done('Walk'), Woodpecker: done('Woodpecker'), Concert: done('Concert'),
    'Stage 1': level('Stage 1'), 'Stage 2': level('Stage 2'), 'Stage 3': level('Stage 3'),
    'Higher or lower': level('Higher or lower'), 'Order the notes': level('Order the notes'), 'Follow the tune': level('Follow the tune'),
    'Named notes': notes.card, Intervals: intervals.card,
    'Blend or clash': blend.card, 'Slide two tones': 'Experiment, no score', 'Hidden notes': 'Experiment, no score', 'Settle the clash': settle.card,
    Scales: scales.card, 'Major or minor': majorMinor.card, 'Build the chord': build.card, 'Chord changes': changes.card,
    'Tune by ear': ear.card, Songbook: songbook.card, 'Add the chords': harmony.card, 'Lead the band': band.card, Mix: 'Free play', 'Play the keys': 'Free play', ...dueReview() && { Review: 'A review is due' },
  }, garden.muted)
}

function closeMap() {
  if (garden.phase === 'instruction' && heading) map.instruct(heading.to, heading.to === 'Review' ? dueReview() : undefined)
  else garden.returned()
}

function go(to: Activity, count = false) {
  place = to === 'Birds' ? undefined : to
  if (place && place !== 'Review') store.set('place', place)
  switch (to) {
    case 'Birds': lesson = birds; birds.wake(count); break
    case 'Walk': lesson = pulse; pulse.open(); break
    case 'Woodpecker': lesson = rhythm; rhythm.open(count); break
    case 'Concert': lesson = concert; concert.open(); break
    case 'Mix': lesson = mixer; mixer.again(); break
    case 'Play the keys': lesson = freeKeys; freeKeys.open(); break
    case 'Slide two tones': lesson = slideTones; slideTones.open(); break
    case 'Hidden notes': lesson = hiddenNotes; hiddenNotes.open(); break
    case 'Review': {
      const { due } = reviews
      if (!due) break
      const stage = stages[due.stage]
      lesson = stage
      stage.recall(due, count)
      break
    }
    case 'Stage 1': lesson = birds; birds.stage(count); break
    case 'Stage 2': lesson = pulse; pulse.stage(); break
    case 'Stage 3': lesson = rhythm; rhythm.stage(count); break
    case 'Higher or lower':
    case 'Order the notes':
    case 'Follow the tune':
    case 'Named notes':
    case 'Intervals':
    case 'Blend or clash':
    case 'Settle the clash':
    case 'Scales':
    case 'Major or minor':
    case 'Build the chord':
    case 'Chord changes':
    case 'Tune by ear':
      lesson = stages[to]
      stages[to].stage(count)
      break
    case 'Songbook':
    case 'Add the chords':
    case 'Lead the band':
      lesson = tuneGames[to]
      tuneGames[to].stage(count)
      break
  }
}

// Entry offers one due review, then the latest activity. A master mute returns to the open one.
function welcome() {
  const due = dueReview()
  if (due && (!place || place === 'Review')) garden.previewReady('Review', invitations[due.stage])
  else garden.previewReady(place ?? store.get('place'))
}

function clearTake() {
  counting = undefined
  capture = undefined
  pattern = undefined
  button('knock').hidden = button('rest').hidden = true
  // Keep the activity over its underlying question until audio restarts.
  if (!garden.paused) garden.activity('')
}

function interrupt(reason: 'stall' | 'latency' | 'interrupted' | 'route') {
  if (reason === 'latency' && calibration.uncertain && capture?.kind !== 'calibration') {
    calibration.suspend()
    status.textContent = varied + ' Two consistent checks are needed.'
    return
  }
  if (reason !== 'interrupted') {
    routeChanged = true
    if (reason === 'route') {
      calibration.recheck()
      status.textContent = 'Check timing again for this setup.'
    } else {
      calibration.suspend()
      status.textContent = varied + ' Two consistent checks are needed.'
    }
  }
  if (garden.phase !== 'entry' && !garden.muted) garden.pause()
}

navigator.mediaDevices?.addEventListener('devicechange', () => interrupt('route'))

function openSetup() {
  stopPulse()
  interruption.endActivity()
  if (routeChanged) returnToLesson = true
  routeChanged = false
  audio.cancel()
  garden.sing()
  clearTake()
  setup.showModal()
}

function leaveSetup() {
  // Close first, so the restarted exercise can take the focus.
  setup.close()
  if (returnToLesson || garden.phase === 'echo' || garden.phase === 'playing' || garden.phase === 'taking') {
    returnToLesson = false
    interruption.resume()
  } else if (garden.phase === 'visitor' || garden.phase === 'feedback') {
    lesson.again()
  } else if (garden.phase === 'question') {
    startPulse()
    if (lesson instanceof TakeLesson) lesson.settled()
  }
}

setup.querySelector('form')!.onsubmit = leaveSetup
setup.oncancel = leaveSetup

function changeRoute() {
  const sink = output.value === 'speakers' || output.value === 'bluetooth' ? output.value : 'other'
  calibration.change(input.value === 'keyboard' ? 'keyboard' : 'pointer', sink)
  const outdated = calibration.outdated(audio.latency)
  showRoute()
  if (outdated) status.textContent = 'Check timing again for this setup.'
}

function showRoute() {
  status.textContent = calibration.uncertain ? varied + ' Repeat two consistent checks.' :
    calibration.correction !== undefined ? 'Using the remembered timing for this setup. Calibrate replaces it.' :
    'Check timing for this setup. Practice is always available.'
}

// The delay can differ from the one of a remembered result, for example on the next visit.
function checkRoute(changed = false) {
  if (changed) calibration.recheck()
  else if (!calibration.outdated(audio.latency)) return
  routeChanged = true
  status.textContent = 'Check timing again for this setup.'
}

input.onchange = changeRoute
output.onchange = () => {
  // The player names the new output, so its delay is no surprise to the next sound.
  audio.synchronize()
  changeRoute()
}
if (setupBefore) {
  input.value = calibration.input
  output.value = calibration.output
  showRoute()
}

function startCalibration() {
  // The output may have changed in silence without a device event.
  if (audio.synchronize()) {
    calibration.recheck()
    status.textContent = 'Check timing again for this setup.'
  }
  setup.close()
  garden.activity('Listen for four clicks.', true)
  interruption.startActivity(startCalibration)
  const taps: number[] = []
  const clicks: Cue[] = Array.from({ length: total }, (_, i) => ({
    at: i * beat, sound: 'click',
    draw() {
      garden.beat(i < warmups)
      if (i === warmups - 1) garden.activity('Tap along from the next click.', true)
    },
  }))
  capture = { record: time => taps.push(time), kind: 'calibration' }
  const start = audio.play([...clicks, {
    at: captureEnd((total - 1) * beat, beat, beat / 2),
    draw() {
      const result = calibration.finish(start, taps, audio.latency)
      publish('garden-calibration')({ input: calibration.input, output: calibration.output, ...result })
      status.textContent = result.correction !== undefined ? 'Timing ready for this setup.' :
        result.valid ? 'One more consistent check on this setup will confirm the timing.' :
        varied + ' Repeat two consistent checks or play untimed.'
      const comparison = calibration.compareOutputs()
      if (comparison) status.textContent += ' ' + comparison
      openSetup()
    },
  }])
}
button('calibrate').onclick = startCalibration

function savePractice(cues: Cue[], walk?: WalkRecord) {
  practice = { cues, walk }
  button('replay-practice').hidden = false
  if (walk?.score) document.dispatchEvent(new CustomEvent('garden-walk', { detail: walk }))
  document.dispatchEvent(new CustomEvent('garden-practice', { detail: cues.map(({ at, sound }) => ({ at, sound })) }))
}

function replayPractice() {
  if (!practice) return
  setup.close()
  interruption.startActivity(replayPractice)
  garden.activity('Listen to your steps.')
  const scale = beat / (practice.walk?.beat ?? beat)
  const cues = practice.cues.map(cue => ({ ...cue, at: cue.at * scale + 4 * beat }))
  audio.play([...steps(4, true), ...cues, {
    at: Math.max(...cues.map(cue => cue.at)) + beat,
    draw: openSetup,
  }], garden.slow)
}
button('replay-practice').onclick = replayPractice

function walk() {
  setup.close()
  garden.activity('Listen for four steps.', true)
  interruption.startActivity(walk)
  const interval = garden.slow ? 2 * beat : beat
  const delay = calibration.correction
  const model = steps(4, false, interval)
  const response = model.map(cue => ({ ...cue, at: cue.at + 4 * interval }))
  const cues = [...steps(4, true, interval), ...response]
  cues[3]!.draw = () => {
    garden.beat(true)
    garden.activity('Tap the next four steps.', true)
  }
  const start = audio.play([...cues, {
    at: 8 * interval + Math.max(0, delay ?? 0),
    draw() {
      const result = take.finish(audio.reading().audio)
      if (!result) return
      savePractice([...model, ...result.comparison], { beat: interval, delay, onsets, score: result.score })
      openSetup()
    },
  }])
  const onsets = response.map(cue => start + cue.at)
  const take = new Take(onsets, interval, delay, onsets[3]! + interval / 2)
  capture = {
    kind: 'walk',
    record(time) {
      if (time >= onsets[0]! - interval / 2) take.tap(time)
    }
  }
}
button('walk').onclick = walk

function untimed() {
  setup.close()
  if (lesson === rhythm && garden.phase !== 'preview') {
    returnToLesson = false
    rhythm.stepwise()
    return
  }
  interruption.startActivity(untimed)
  enterSteps(hits => {
    savePractice([...steps(4), ...hits.flatMap((hit, i): Cue[] => hit ? [{ at: i * beat, sound: 'knock' }] : [])])
    replayPractice()
  })
}
button('untimed').onclick = untimed

function enterSteps(done: (hits: boolean[]) => void) {
  pattern = { hits: [], done }
  garden.activity('Step 1 of 4')
  button('knock').hidden = button('rest').hidden = false
  button('knock').focus()
  // The page can still be scrolled down to the stump, with these buttons under the header.
  scrollTo(0, 0)
}

function enter(knock: boolean) {
  if (!pattern) return
  const { hits, done } = pattern
  hits.push(knock)
  if (hits.length === 4) {
    clearTake()
    done(hits)
  } else {
    garden.activity(`Step ${hits.length + 1} of 4`)
    button(knock ? 'knock' : 'rest').focus()
    if (knock) audio.sound({ at: audio.reading().audio, sound: 'knock' })
  }
}
button('knock').onclick = () => enter(true)
button('rest').onclick = () => enter(false)

// The time of an event on the audio clock. There is none when it opened Timing or restarted the take.
function clocked(timestamp: number, method: Input) {
  if (!audio.check()) return
  const reading = audio.reading()
  if (method !== calibration.input) {
    const scored = calibration.correction !== undefined
    input.value = method
    changeRoute()
    // The take began with the timing of the other input. It starts again with the remembered one.
    if (capture?.kind === 'lesson' && calibration.correction !== undefined) {
      audio.cancel()
      clearTake()
      interruption.resume()
      return
    }
    // An unscored lesson take can continue with either input.
    if (capture && (scored || capture.kind !== 'lesson')) {
      openSetup()
      return
    }
  }
  return { raw: audioTime(timestamp, reading), now: reading.audio }
}

function tap(timestamp: number, method: Input) {
  const time = clocked(timestamp, method)
  if (!time) return
  capture?.record(time.raw)
  if (capture?.kind !== 'calibration') audio.sound({ sound: 'click', at: time.now })
}

function stopPulse() {
  if (pulseFrame !== undefined) cancelAnimationFrame(pulseFrame)
  pulseFrame = undefined
}

// Returning from Timing skips elapsed beats and keeps the original downbeat.
function startPulse(start?: number) {
  if (start !== undefined) pulseStart = start
  const interval = garden.slow ? 2 * beat : beat
  const beatIndex = () => Math.floor((audio.reading().audio - pulseStart) / interval)
  let lastBeat = start === undefined ? beatIndex() : -1
  function draw() {
    if (garden.phase === 'confirmed') return stopPulse()
    const current = beatIndex()
    if (current > lastBeat) {
      lastBeat = current
      garden.beat(false)
    }
    pulseFrame = requestAnimationFrame(draw)
  }
  draw()
}

function playBirds(cues: Cue[], count = false, preserveCount = false) {
  const progress = preserveCount ? counting : undefined
  const asking = garden.phase === 'visitor'
  // An audition keeps the beat of its waiting question.
  if (garden.phase !== 'question') stopPulse()
  const interval = garden.slow ? 2 * beat : beat
  const now = audio.reading().audio
  const adjusted = progress?.last === undefined ? undefined : progress.last + interval
  const start = adjusted !== undefined && adjusted > now ? adjusted : progress?.next ?? now + 50
  const remaining = progress?.remaining ?? (count ? 4 : 0)
  const at = remaining * beat
  counting = count || progress ? { remaining, next: start, last: progress?.last } : undefined
  const lead = steps(remaining, true)
  lead.forEach((cue, i) => {
    cue.draw = () => {
      const last = start + i * interval
      counting = { remaining: remaining - i - 1, last, next: last + interval }
      garden.beat(true)
    }
  })
  audio.play([
    ...lead,
    { at, draw() {
      counting = undefined
      if (asking) startPulse(start + remaining * interval)
    } },
    ...cues.map(cue => ({ ...cue, at: at + cue.at })),
  ], garden.slow, start)
}

function activate(preview: boolean) {
  void interruption.activate(changed => {
    checkRoute(changed)
    if (preview) {
      audio.play([{ at: 0, sound: 'preview' }, {
        at: audio.duration('preview') + 2000,
        draw() {
          if (heading) return arrive(heading)
          welcome()
          checkRoute()
          if (routeChanged) openSetup()
        },
      }])
    } else if (heading) {
      arrive(heading)
    } else if (routeChanged) {
      openSetup()
    } else {
      // Clears 'Resuming…'. A practice activity sets its own caption again.
      garden.activity('')
      interruption.resume()
      if (!capture) garden.restoreFocus()
    }
  }, () => {
    // After the chirp a chosen activity shows its instruction again.
    if (heading) heading.start = false
    garden.reset('Sound unavailable. Try Listen again.')
  })
}

function handle(action: GardenAction) {
  switch (action.type) {
    case 'listen': activate(true); break
    case 'volume':
      volume = action.value
      audio.level(volume, garden.muted)
      break
    case 'mute':
    case 'pause':
      if (action.value) {
        stopPulse()
        interruption.pause()
        setup.close()
        clearTake()
        if (action.type === 'mute') {
          returnToLesson = false
          lesson = birds
          needsCount = true
          heading = undefined
          interruption.complete()
        }
      } else if (action.type === 'mute') audio.level(volume, false)
      else if (!garden.muted && garden.phase !== 'entry') activate(false)
      break
    case 'vibration':
      store.set('vibration', action.value)
      break
    case 'timing':
      openSetup()
      break
    case 'help':
    case 'map':
      audio.cancel()
      garden.sing()
      interruption.endActivity()
      clearTake()
      if (action.type === 'map') openMap()
      if (!garden.muted && !garden.paused && garden.phase === 'question' && pulseFrame === undefined) startPulse()
      break
    case 'tap':
      if (garden.muted || garden.paused) return
      tap(action.time, action.input)
      break
    case 'wake':
      introduce('Birds')
      break
    case 'visit': visit(action.to); break
    case 'begin':
      if (!heading) break
      heading.start = true
      if (garden.paused) garden.resume()
      else begin(heading.to)
      break
    case 'next': lesson.next?.(); break
    case 'onward':
      introduce(action.to)
      break
    case 'assist': lesson.assist?.(); break
    case 'footsteps': lesson.footsteps?.(); break
    case 'part-mute':
    case 'part-solo':
    case 'part-select':
    case 'try':
    case 'swap':
    case 'restore':
      lesson.conduct?.(action)
      break
    case 'again': lesson.again(); break
    case 'slow': lesson.again(true); break
    case 'retry': lesson.tryAgain?.(); break
    case 'audition':
      if (lesson instanceof PitchLesson) lesson.hear(action.position)
      else birds.audition(action.voice)
      break
    case 'choose':
      if (!(lesson instanceof PitchLesson)) birds.choose(action.position, action.window)
      else if (action.position !== undefined) lesson.confirm([action.position])
      break
    case 'hear': if (lesson instanceof PitchLesson) lesson.hear(action.bird); break
    case 'press':
      if (lesson instanceof TakeLesson) {
        // Trying keys leaves Timing alone.
        if (capture?.keys) {
          const time = clocked(action.time, action.input)
          if (!time) break
          capture.keys.press(action.pitch, time.raw)
        }
        audio.hold({ voice: lesson.voice, pitch: action.pitch })
      }
      if (lesson instanceof KeyLesson || lesson instanceof KeyPlay) {
        if (reciting) audio.cancel()
        reciting = false
        audio.hold({ voice: lesson.voice, pitch: action.pitch }, lesson instanceof KeyLesson ? lesson.beside : undefined)
      }
      break
    case 'release':
      capture?.keys?.release(action.pitch, audioTime(action.time, audio.reading()))
      audio.release(action.pitch)
      break
    case 'take':
    case 'replay':
    case 'contents':
    case 'check': lesson[action.type]?.(); break
    case 'pick': lesson.pick?.(action.which); break
    case 'reply': if (lesson === ear) ear.confirm(action.choice); break
    case 'chord': if (lesson === harmony) harmony.fill(action.box, action.step); break
    case 'settle': if (lesson instanceof KeyLesson) lesson.confirm(action.answer); break
    case 'recite':
      if (!(lesson instanceof KeyLesson)) break
      lesson.hear(action.keys)
      reciting = true
      break
    case 'middle': if (lesson instanceof KeyLesson) lesson.turn(); break
    case 'adjust': if (lesson instanceof KeyPlay) lesson.adjust(action.change); break
    case 'slide': if (lesson === slideTones) slideTones.slide(action.hz); break
    case 'explore':
      if (lesson !== hiddenNotes) break
      if (action.what === 'part') hiddenNotes.turn(action.which ? 1 : 0)
      else hiddenNotes[({ note: 'hear', pair: 'pair', mark: 'touch' } as const)[action.what]](action.which)
      break
    case 'confirm': if (lesson instanceof PitchLesson) lesson.confirm(action.answer); break
  }
  document.dispatchEvent(new CustomEvent('garden-action', { detail: action }))
}
