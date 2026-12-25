import type { TimingSetup } from './calibration'
import type { Place } from './garden'
import type { Language } from './language'
import type { Opening } from './map'
import type { BirdProgress } from './lessons/birds'
import type { TapProgress } from './lessons/taps'
import type { PitchProgress } from './lessons/pitch'
import type { LeapProgress } from './lessons/intervals'
import type { KeyProgress } from './lessons/notes'
import type { BlendProgress } from './lessons/blend'
import type { EarProgress } from './lessons/tunes'
import type { SongbookProgress } from './lessons/songbook'
import type { BandProgress, HarmonyProgress } from './lessons/band'
import type { MixChoices } from './mixer'
import type { Schedules } from './review'
import type { SavedStats } from './stats'

export interface Saved {
  language?: Language
  birds?: BirdProgress
  pulse?: TapProgress
  rhythm?: TapProgress
  higher?: PitchProgress
  order?: PitchProgress
  tune?: PitchProgress
  notes?: KeyProgress
  intervals?: LeapProgress
  blend?: BlendProgress
  settle?: KeyProgress
  scales?: KeyProgress
  // Major or minor, Build the chord and Chord changes.
  chords?: KeyProgress
  build?: KeyProgress
  changes?: KeyProgress
  // Tune by ear, Songbook, Add the chords and Lead the band. `tune` is Follow the tune.
  ear?: EarProgress
  songbook?: SongbookProgress
  harmony?: HarmonyProgress
  band?: BandProgress
  reviews?: Schedules
  mix?: MixChoices
  vibration?: boolean
  timing?: TimingSetup
  // The latest activity, offered again on the next visit.
  place?: Place
  // The opening activities that reached their end.
  played?: Opening[]
  // The answers of all games, for Your results.
  stats?: SavedStats
}

export const key = 'sound-garden'

// Browsers can block storage. The garden then keeps its progress until the page closes.
export class Store {
  private saved: Saved = {}
  private stored = false
  // The lessons hold their own copies, so nothing is saved after a clearing until the next load.
  private cleared = false

  constructor(private storage: () => Pick<Storage, 'getItem' | 'setItem'> = () => localStorage) {
    this.read()
  }

  private read() {
    if (this.cleared) return
    try {
      const text = this.storage().getItem(key)
      this.cleared = this.stored && text === null
      if (!text) return
      this.stored = true
      this.saved = JSON.parse(text) as Saved
    } catch { /* Keep the progress of this visit. */ }
  }

  get<Name extends keyof Saved>(name: Name) { return this.saved[name] }

  // Older saves have no record. There, the review dates that the opening bird pair starts stand for it.
  played(activity: Opening) {
    return !!this.saved.played?.includes(activity) || activity === 'Birds' && !!this.saved.reviews?.['Stage 1']
  }

  // Another tab may have saved a different part since.
  set<Name extends keyof Saved>(name: Name, value: Saved[Name]) {
    this.read()
    this.saved[name] = value
    if (this.cleared) return
    try {
      this.storage().setItem(key, JSON.stringify(this.saved))
      this.stored = true
    } catch { /* The next change tries again. */ }
  }
}
