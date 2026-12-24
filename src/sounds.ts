export const names = ['preview', 'whistle', 'buzz', 'rattle', 'flute', 'step', 'knock', 'click'] as const
export type Sound = typeof names[number]
export type Voice = 'whistle' | 'buzz' | 'rattle' | 'flute'

export async function loadSounds(context: AudioContext) {
  const buffers = new Map<Sound, AudioBuffer>()
  await Promise.all(names.map(async name => {
    const response = await fetch(`${import.meta.env.BASE_URL}audio/${name}.wav`)
    if (!response.ok) throw new Error(`Missing sound: ${name}`)
    buffers.set(name, await context.decodeAudioData(await response.arrayBuffer()))
  }))
  return buffers
}
