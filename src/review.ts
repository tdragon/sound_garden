export const pitchStages = ['Higher or lower', 'Order the notes', 'Follow the tune'] as const
export type PitchStage = typeof pitchStages[number]
export const keyStages = ['Named notes', 'Intervals'] as const
export type KeyStage = typeof keyStages[number]
export const blendStages = ['Blend or clash', 'Settle the clash'] as const
export type BlendStage = typeof blendStages[number]
export const chordStages = ['Scales', 'Major or minor', 'Build the chord', 'Chord changes'] as const
export type ChordStage = typeof chordStages[number]
// The other three tune games have no reviews.
export const tuneStages = ['Tune by ear'] as const
export type TuneStage = typeof tuneStages[number]
export type Stage = 'Stage 1' | 'Stage 2' | 'Stage 3' | PitchStage | KeyStage | BlendStage | ChordStage | TuneStage
export const reviewDays = [1, 3, 7] as const
export type ReviewDay = typeof reviewDays[number]

// Dates are local calendar days, YYYY-MM-DD, so they sort as text.
export interface Schedule {
  completed: string
  // Review dates that are still open, oldest first.
  due: string[]
  // The day of the latest finished round.
  last?: string
  // Exercises answered in an unfinished round, and whether one was missed.
  step: number
  missed: boolean
}
export type Schedules = Partial<Record<Stage, Schedule>>

export interface Exercise {
  day: ReviewDay
  step: number
}

// What a lesson remembers about its open review exercise.
export interface Round {
  exercise: Exercise
  answered: boolean
  more: boolean
  // Heard again or slowly, so a right answer is no pass.
  helped: boolean
}

export function dateAfter(date: Date, days = 0) {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`
}

const stages: readonly Stage[] = ['Stage 1', 'Stage 2', 'Stage 3', ...pitchStages, ...keyStages, ...blendStages, ...chordStages, ...tuneStages]
// The last pulse review walks at two speeds, the last one of Intervals copies two leaps.
const exercises = (stage: Stage, day: ReviewDay) => (stage === 'Stage 2' || stage === 'Intervals') && day === 7 ? 2 : 1

export class Reviews {
  private schedules: Schedules

  constructor(private save: (schedules: Schedules) => void, saved: Schedules = {}, private now = () => new Date()) {
    this.schedules = structuredClone(saved)
  }

  // Only the first completion of a lesson sets its dates.
  completed(stage: Stage) {
    if (this.schedules[stage]) return
    const now = this.now()
    this.schedules[stage] = {
      completed: dateAfter(now), due: reviewDays.map(day => dateAfter(now, day)), step: 0, missed: false,
    }
    this.save(this.schedules)
  }

  private day({ due }: Schedule) { return reviewDays[reviewDays.length - due.length]! }

  // The oldest open review. A stage never gets a second round on the same day.
  get due(): Exercise & { stage: Stage } | undefined {
    const today = dateAfter(this.now())
    let found: { stage: Stage, schedule: Schedule } | undefined
    for (const stage of stages) {
      const schedule = this.schedules[stage]
      const date = schedule?.due[0]
      if (!schedule || !date || date > today || schedule.last === today) continue
      if (!found || date < found.schedule.due[0]!) found = { stage, schedule }
    }
    return found && { stage: found.stage, day: this.day(found.schedule), step: found.schedule.step }
  }

  // Records the first response to an exercise. Returns whether the round has another one.
  recalled(stage: Stage, success: boolean) {
    const schedule = this.schedules[stage]!
    schedule.missed ||= !success
    schedule.step++
    const more = schedule.step < exercises(stage, this.day(schedule))
    if (!more) {
      // A missed review stays open for the next day, ahead of the remaining ones.
      if (!schedule.missed) schedule.due.shift()
      schedule.last = dateAfter(this.now())
      schedule.step = 0
      schedule.missed = false
    }
    this.save(this.schedules)
    return more
  }
}
