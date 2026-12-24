import './styles.css'
import { GardenAudio, type Cue } from './audio'
import { mountGarden, type GardenAction } from './garden'
import { Interruption } from './interruption'
import type { Voice } from './sounds'

const garden = mountGarden(handle)
const audio = new GardenAudio(() => garden.pause())
const interruption = new Interruption(audio)
const beat = 750
let volume = .1
let needsCount = false
let counting: { remaining: number, last?: number, next: number } | undefined
let target: Voice = 'whistle'
let pulseFrame: number | undefined

function stopPulse() {
  if (pulseFrame !== undefined) cancelAnimationFrame(pulseFrame)
  pulseFrame = undefined
}

// Auditions replace the sound schedule, but the question keeps its original beat.
function startPulse(start: number, interval: number) {
  let lastBeat = -1
  function draw() {
    const current = Math.floor((audio.reading().audio - start) / interval)
    if (current > lastBeat) {
      lastBeat = current
      garden.beat(false)
    }
    pulseFrame = requestAnimationFrame(draw)
  }
  draw()
}

function startBird(voice: Voice, count = false) {
  target = voice
  interruption.phrase(restartBird)
  bird(count)
}

function restartBird(fresh: boolean) {
  if (fresh) {
    garden.showPair(Math.random() < .5 ? ['whistle', 'buzz'] : ['buzz', 'whistle'])
    startBird(target === 'whistle' ? 'buzz' : 'whistle', true)
  } else bird(true)
}

function bird(count = false, progress?: typeof counting) {
  stopPulse()
  const [left, right] = garden.beginCalls()
  const interval = garden.slow ? 2 * beat : beat
  const now = audio.reading().audio
  const adjusted = progress?.last === undefined ? undefined : progress.last + interval
  const start = adjusted !== undefined && adjusted > now ? adjusted : progress?.next ?? now + 50
  const remaining = progress?.remaining ?? (count ? 4 : 0)
  const at = remaining * beat
  counting = count ? { remaining, next: start, last: progress?.last } : undefined
  const lead = Array.from({ length: remaining }, (_, i): Cue => ({
    at: i * beat, sound: 'step',
    draw() {
      const last = start + i * interval
      counting = { remaining: remaining - i - 1, last, next: last + interval }
      garden.beat(true)
    },
  }))
  audio.play([
    ...lead,
    { at, sound: target, sustain: 600, draw() {
      counting = undefined
      interruption.heardTarget()
      startPulse(start + remaining * interval, interval)
    } },
    { at: at + 2 * beat, sound: target, sustain: 600 },
    { at: at + 3 * beat, draw: garden.replies },
    { at: at + 4 * beat, sound: left, sustain: 600 },
    { at: at + 6 * beat, sound: right, sustain: 600 },
    { at: at + 7 * beat, draw: garden.ask },
  ], garden.slow, start)
}

function activate(preview: boolean) {
  void interruption.activate(() => {
    if (preview) {
      audio.play([{ at: 0, sound: 'preview' }, {
        at: audio.duration('preview') + 2000,
        draw: garden.previewReady,
      }])
    } else {
      interruption.resume()
      garden.restoreFocus()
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
        counting = undefined
        if (action.type === 'mute') {
          needsCount = true
          interruption.complete()
        }
      } else if (action.type === 'mute') audio.level(volume, false)
      else if (!garden.muted && garden.phase !== 'entry') activate(false)
      break
    case 'help':
      audio.cancel()
      counting = undefined
      break
    case 'tap':
      if (garden.muted || garden.paused) return
      if (audio.check()) audio.sound({ sound: 'click', at: audio.reading().audio })
      break
    case 'wake':
      startBird('whistle', needsCount)
      needsCount = false
      break
    case 'next':
      startBird(target === 'whistle' ? 'buzz' : 'whistle')
      break
    case 'assist': bird(true); break
    case 'again':
      if (garden.phase === 'confirmed') audio.play([{ at: 0, sound: target, sustain: 600 }], garden.slow)
      else bird()
      break
    case 'slow': bird(!!counting, counting); break
    case 'audition':
      counting = undefined
      audio.play([{ at: 0, sound: action.voice, sustain: action.voice === 'rattle' ? undefined : 600 }], garden.slow)
      break
    case 'choose':
      stopPulse()
      interruption.complete()
      audio.cancel()
      break
  }
  document.dispatchEvent(new CustomEvent('garden-action', { detail: action }))
}
