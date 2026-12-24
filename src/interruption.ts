import type { GardenAudio } from './audio'

export class Interruption {
  private generation = 0
  private item?: { restart: (fresh: boolean) => void, heard: boolean }
  private activity?: () => void

  constructor(private audio: GardenAudio) {}

  phrase(restart: (fresh: boolean) => void) {
    this.item = { restart, heard: false }
  }

  heardTarget() {
    if (this.item) this.item.heard = true
  }

  startActivity(restart: () => void) { this.activity = restart }

  endActivity() { this.activity = undefined }

  complete() {
    this.endActivity()
    this.item = undefined
  }

  pause() {
    this.generation++
    this.audio.pause()
  }

  async activate(ready: (changed: boolean) => void, failed: () => void) {
    const generation = ++this.generation
    try {
      await this.audio.activate()
    } catch {
      if (generation === this.generation) failed()
      return
    }
    if (generation !== this.generation) return
    ready(this.audio.synchronize())
  }

  resume() {
    if (this.activity) this.activity()
    else if (this.item) this.item.restart(this.item.heard)
  }
}
