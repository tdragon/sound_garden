import type { Place } from './garden'
import type { Opening } from './map'
import type { BirdProgress } from './lessons/birds'
import type { TapProgress } from './lessons/taps'
import type { MixChoices } from './mixer'
import type { Schedules } from './review'

export interface Saved {
  birds?: BirdProgress
  pulse?: TapProgress
  rhythm?: TapProgress
  reviews?: Schedules
  mix?: MixChoices
  vibration?: boolean
  // The latest activity, offered again on the next visit.
  place?: Place
  // The opening activities that reached their end.
  played?: Opening[]
}

export const key = 'sound-garden'

// Browsers can block storage. The garden then keeps its progress until the page closes.
export class Store {
  private saved: Saved = {}

  constructor(private storage: () => Pick<Storage, 'getItem' | 'setItem'> = () => localStorage) {
    this.read()
  }

  private read() {
    try {
      const text = this.storage().getItem(key)
      if (text) this.saved = JSON.parse(text) as Saved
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
    try {
      this.storage().setItem(key, JSON.stringify(this.saved))
    } catch { /* The next change tries again. */ }
  }
}
