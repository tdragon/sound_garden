import './styles.css'
import { GardenAudio, type Cue } from './audio'
import { beat, Calibration, total, warmups } from './calibration'
import { mountGarden, type GardenAction, type Place } from './garden'
import { Interruption } from './interruption'
import { Take, type WalkRecord } from './scoring'
import { audioTime, captureEnd, type Input } from './timing'
import { BirdLesson } from './lessons/birds'
import { PulseLesson } from './lessons/pulse'
import { RhythmLesson } from './lessons/rhythm'
import { Concert } from './concert'
import { Mixer, type Conductor, type PartAction } from './mixer'
import type { Host } from './lessons/taps'
import { Store, type Saved } from './progress'
import { Reviews, type Stage } from './review'

const setup = document.querySelector<HTMLDialogElement>('#setup')!
const status = document.querySelector('#timing-status')!
const input = document.querySelector<HTMLSelectElement>('#input-route')!
const output = document.querySelector<HTMLSelectElement>('#output-route')!
const button = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!
const calibration = new Calibration('pointer', 'speakers')
const store = new Store()
const garden = mountGarden(handle, store.get('vibration'))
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
function save<Name extends 'birds' | 'pulse' | 'rhythm' | 'mix'>(name: Name) {
  return (value: NonNullable<Saved[Name]>) => {
    store.set(name, value)
    publish('garden-' + name)(value)
  }
}
const reviews = new Reviews(schedules => store.set('reviews', schedules), store.get('reviews'))
const host: Host = {
  play(cues, record, start) {
    stopPulse()
    counting = undefined
    capture = record && { record, kind: 'lesson' }
    const soon = audio.reading().audio + 50
    return audio.play(cues, false, Math.max(start ?? soon, soon))
  },
  stop() {
    capture = undefined
    audio.cancel()
  },
  get now() { return audio.reading().audio },
  get correction() { return calibration.correction },
  enterSteps, practice: savePractice, go,
  completed(stage) { reviews.completed(stage) },
  recalled(stage, success) {
    const more = reviews.recalled(stage, success)
    // One round a visit. From here a master mute returns to the stage itself.
    if (!more) place = stage
    return more
  },
}
const birds = new BirdLesson(garden, playBirds, interruption, save('birds'), host, store.get('birds'))
const pulse = new PulseLesson(garden, host, interruption, save('pulse'), store.get('pulse'))
const rhythm = new RhythmLesson(garden, host, interruption, save('rhythm'), store.get('rhythm'))
const stages = { 'Stage 1': birds, 'Stage 2': pulse, 'Stage 3': rhythm }
const invitations: Record<Stage, string> = {
  'Stage 1': 'The birds have a new call. Try Review.',
  'Stage 2': 'The beetle has a new walk. Try Review.',
  'Stage 3': 'The woodpecker has a new knock. Try Review.',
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
const concert = new Concert(garden, conductor, interruption, publish('garden-concert'), go)
const mixer = new Mixer(garden, conductor, interruption, save('mix'), store.get('mix'))

interface Lesson {
  again(changedSpeed?: boolean): void
  next?(): void
  assist?(): void
  footsteps?(): void
  conduct?(action: PartAction): void
}
let lesson: Lesson = birds
let place: Place | undefined
let pulseFrame: number | undefined
let pulseStart = 0
let capture: { record: (time: number) => void, kind: 'calibration' | 'walk' | 'lesson' } | undefined
let practice: { cues: Cue[], walk?: WalkRecord } | undefined
let pattern: { hits: boolean[], done: (hits: boolean[]) => void } | undefined

function steps(count: number, countingIn = false, interval = beat): Cue[] {
  return Array.from({ length: count }, (_, i) => ({
    at: i * interval, sound: 'step', draw: () => garden.beat(countingIn),
  }))
}

function go(to: Place, start?: number, count = false) {
  place = to
  if (to !== 'Review') store.set('place', to)
  switch (to) {
    case 'Walk': lesson = pulse; pulse.open(); break
    case 'Woodpecker': lesson = rhythm; rhythm.open(start, count); break
    case 'Concert': lesson = concert; concert.open(); break
    case 'Mix': lesson = mixer; mixer.again(); break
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
  }
}

// Entry offers one due review, then the latest activity. A master mute returns to the open one.
function welcome() {
  const { due } = reviews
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
      calibration.change(calibration.input, calibration.output)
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
  clearTake()
  setup.showModal()
}

function leaveSetup() {
  // Close first, so the restarted exercise can take the focus.
  setup.close()
  if (returnToLesson || garden.phase === 'echo' || garden.phase === 'playing') {
    returnToLesson = false
    interruption.resume()
  } else if (garden.phase === 'visitor' || garden.phase === 'feedback') {
    lesson.again()
  } else if (garden.phase === 'question') {
    startPulse()
  }
}

setup.querySelector('form')!.onsubmit = leaveSetup
setup.oncancel = leaveSetup

function changeRoute() {
  const sink = output.value === 'speakers' || output.value === 'bluetooth' ? output.value : 'other'
  calibration.change(input.value === 'keyboard' ? 'keyboard' : 'pointer', sink)
  status.textContent = calibration.uncertain ? varied + ' Repeat two consistent checks.' :
    'Check timing for this setup. Practice is always available.'
}

input.onchange = output.onchange = changeRoute

function startCalibration() {
  // The output may have changed in silence without a device event.
  if (audio.synchronize()) calibration.change(calibration.input, calibration.output)
  setup.close()
  garden.activity('Listen for four clicks.')
  interruption.startActivity(startCalibration)
  const taps: number[] = []
  const clicks: Cue[] = Array.from({ length: total }, (_, i) => ({
    at: i * beat, sound: 'click',
    draw() {
      garden.beat(i < warmups)
      if (i === warmups - 1) garden.activity('Tap along from the next click.')
    },
  }))
  capture = { record: time => taps.push(time), kind: 'calibration' }
  const start = audio.play([...clicks, {
    at: captureEnd((total - 1) * beat, beat, beat / 2),
    draw() {
      const result = calibration.finish(start, taps)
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
  garden.activity('Listen for four steps.')
  interruption.startActivity(walk)
  const interval = garden.slow ? 2 * beat : beat
  const delay = calibration.correction
  const model = steps(4, false, interval)
  const response = model.map(cue => ({ ...cue, at: cue.at + 4 * interval }))
  const cues = [...steps(4, true, interval), ...response]
  cues[3]!.draw = () => {
    garden.beat(true)
    garden.activity('Tap the next four steps.')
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

function tap(timestamp: number, method: Input) {
  if (!audio.check()) return
  const reading = audio.reading()
  if (method !== calibration.input) {
    const scored = calibration.correction !== undefined
    input.value = method
    changeRoute()
    // An unscored lesson take can continue with either input.
    if (capture && (scored || capture.kind !== 'lesson')) {
      openSetup()
      return
    }
  }
  const raw = audioTime(timestamp, reading)
  capture?.record(raw)
  if (capture?.kind !== 'calibration') audio.sound({ sound: 'click', at: reading.audio })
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
    if (changed) {
      calibration.change(calibration.input, calibration.output)
      routeChanged = true
      status.textContent = 'Check timing again for this setup.'
    }
    if (preview) {
      audio.play([{ at: 0, sound: 'preview' }, {
        at: audio.duration('preview') + 2000,
        draw() {
          welcome()
          if (routeChanged) openSetup()
        },
      }])
    } else if (routeChanged) {
      openSetup()
    } else {
      // Clears 'Resuming…'. A practice activity sets its own caption again.
      garden.activity('')
      interruption.resume()
      if (!capture) garden.restoreFocus()
    }
  }, () => garden.reset('Sound unavailable. Try Listen again.'))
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
      audio.cancel()
      interruption.endActivity()
      clearTake()
      if (!garden.muted && garden.phase === 'question' && pulseFrame === undefined) startPulse()
      break
    case 'tap':
      if (garden.muted || garden.paused) return
      tap(action.time, action.input)
      break
    case 'wake':
      place = undefined
      lesson = birds
      birds.wake(needsCount)
      needsCount = false
      break
    case 'next': lesson.next?.(); break
    case 'onward':
      go(action.to, undefined, needsCount)
      needsCount = false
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
    case 'audition': birds.audition(action.voice); break
    case 'choose': birds.choose(action.position, action.window); break
  }
  document.dispatchEvent(new CustomEvent('garden-action', { detail: action }))
}
