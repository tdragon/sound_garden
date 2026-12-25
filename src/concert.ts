import type { Cue } from './audio'
import { beat } from './calibration'
import type { Place } from './garden'
import type { Interruption } from './interruption'
import { bar, countIn, lights, Mix, type ConcertGarden, type Conductor, type PartAction } from './mixer'

// The step names the bar being played, or the action the garden waits for after it.
type Step = 'invite' | 'full' | 'mute' | 'unmute' | 'finale' | 'done'

export interface ConcertFinish {
  guided: boolean
}

export class Concert {
  private step: Step = 'invite'
  private mix = new Mix()
  private guided = false
  private playing = false
  private changed = false

  constructor(
    private garden: ConcertGarden, private conductor: Conductor, private interruption: Interruption,
    private save: (finish: ConcertFinish) => void, private go: (place: Place) => void,
  ) {}

  open() {
    this.step = 'invite'
    this.mix = new Mix()
    this.guided = false
    this.playing = false
    this.interruption.complete()
    this.garden.showConcert('Bring everyone in!', 'waiting', 'none')
    this.garden.result('Bring everyone in!', 'Start')
  }

  next() {
    if (this.step === 'done') this.go('Mix')
    else this.again()
  }

  again(changedSpeed = false) {
    if (this.step === 'invite') {
      if (changedSpeed) return
      this.step = 'full'
    } else if (this.step === 'unmute' && !this.mix.muted.size) this.step = 'finale'
    this.play()
  }

  // The guide performs whatever is left, or the whole concert once it is over.
  assist() {
    this.guided = true
    if (this.step === 'invite' || this.step === 'done') this.step = 'full'
    this.perform()
  }

  private perform() {
    const { muted } = this.mix
    muted.clear()
    if (this.step === 'mute') muted.add('woodpecker')
    else if (this.step === 'unmute') this.step = 'finale'
    this.play(this.step !== 'mute')
  }

  private get birdsAlone() {
    const { muted } = this.mix
    return muted.size === 1 && muted.has('woodpecker')
  }

  private get heard() {
    return !this.mix.muted.size ? 'Everyone plays together.' :
      this.birdsAlone ? 'Listen to the birds alone.' : 'Listen. What changed?'
  }

  private play(count = true) {
    const { garden, conductor, guided, mix, step } = this
    this.playing = true
    this.interruption.phrase(() => this.play())
    const lead = step === 'full' ? guided ? "I'll bring everyone in." : 'Four steps, then everyone plays.' :
      step === 'finale' ? guided ? 'I bring it back and press Replay.' : 'Four steps, then all three.' :
      guided && step === 'mute' ? 'I mute the woodpecker.' : 'Listen again.'
    // The guide leaves two quiet beats to read what it does.
    const at = count ? bar : guided ? 2 * beat : 0
    garden.showConcert(at ? lead : this.heard, 'playing',
      step === 'done' ? 'none' : guided ? 'watch' : step === 'mute' || step === 'unmute' ? 'mute' : 'none')
    garden.parts(mix)
    conductor.open(mix.open)
    const cues: Cue[] = [{ at: 0, draw: () => {
      this.changed = false
      garden.caption(this.heard)
    } }, ...mix.cues(), ...lights(garden), { at: bar, draw: () => this.settle() }]
    conductor.play([...count ? countIn(garden) : [], ...cues.map(cue => ({ ...cue, at: cue.at + at }))])
  }

  // Every bar ends here. Without a guide the garden then waits in silence.
  private settle() {
    // An unmute during the count-in still gives the whole last bar.
    if (this.step === 'unmute' && !this.changed && !this.mix.muted.size) this.step = 'finale'
    const { step } = this
    this.playing = false
    if (step === 'finale' || step === 'done') return this.finish()
    if (step === 'full') this.step = 'mute'
    else if (step === 'mute') {
      // Hear a whole bar of the choice before moving on.
      if (this.changed && this.mix.muted.size) return this.play(false)
      if (this.birdsAlone) this.step = 'unmute'
    }
    if (this.guided) this.perform()
    else this.ask()
  }

  private ask() {
    const { garden, step, mix: { muted } } = this
    const wrong = [...muted].filter(part => part !== 'woodpecker')
    const text = step === 'unmute' ?
      !muted.size ? 'Now press Replay to hear all three.' :
      this.birdsAlone ? 'Bring it back. Now press Replay to hear all three.' :
      'Bring everyone back. Then press Replay to hear all three.' :
      !muted.size ? 'Mute the woodpecker. What changes?' :
      `That was the ${wrong.join(' and the ')}. Unmute ${wrong.length > 1 ? 'both' : 'it'}` +
        (muted.has('woodpecker') ? ' to hear the birds alone.' : ', then mute the woodpecker.')
    garden.showConcert(text, 'waiting', 'mute')
    garden.parts(this.mix)
  }

  conduct(action: PartAction) {
    if (action.type !== 'part-mute') return
    const { garden, conductor, mix } = this
    mix.toggleMute(action.part)
    conductor.open(mix.open)
    garden.parts(mix)
    if (this.playing) this.changed = true
    else if (mix.muted.has(action.part) || (this.step === 'mute' && this.birdsAlone)) this.play(false)
    else this.ask()
  }

  private finish() {
    const first = this.step === 'finale'
    this.step = 'done'
    this.interruption.complete()
    this.garden.showConcert("That's your garden!", 'waiting', 'none')
    this.garden.result("That's your garden!", 'Mix', 'Stage 1')
    if (first) this.save({ guided: this.guided })
  }
}
