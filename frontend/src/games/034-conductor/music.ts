export const CONDUCTOR_TITLE = '貝多芬《歡樂頌》'
export const CONDUCTOR_BPM = 100
export const CONDUCTOR_COLOR = '#fcd34d'
const BEAT_SECONDS = 60 / CONDUCTOR_BPM
const COUNT_IN_SECONDS = 1

type Note = readonly [midi: number, beats: number]
const quarter = (midi: number): Note => [midi, 1]
const opening = [64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64].map(quarter)
// Beethoven's familiar sixteen-bar theme, transposed to C, with our own piano accompaniment.
const melody: readonly Note[] = [
  ...opening, [64, 1.5], [62, .5], [62, 2],
  ...opening, [62, 1.5], [60, .5], [60, 2],
  ...[62, 62, 64, 60, 62, 64].map(quarter), [65, .5], [64, .5], [60, 1],
  ...[62, 64].map(quarter), [65, .5], [64, .5], [62, 1], ...[60, 62, 55].map(quarter), [64, 2],
  ...opening.slice(1), [62, 1.5], [60, .5], [60, 2],
]
const harmonies = [
  [48, 55, 64], [43, 55, 62], [48, 55, 64], [43, 53, 62],
  [48, 55, 64], [47, 55, 62], [48, 55, 64], [48, 55, 64],
  [43, 55, 62], [48, 55, 64], [43, 55, 62], [43, 55, 62],
  [48, 55, 64], [47, 55, 62], [48, 55, 64], [48, 55, 64],
]

export interface ConductorBeat { t: number; strong: boolean; beatInBar: number }
export function buildConductorSchedule(duration: number) {
  const timeline: ConductorBeat[] = []
  for (let i = 0; i < harmonies.length * 4; i++) {
    const t = Math.round((COUNT_IN_SECONDS + i * BEAT_SECONDS) * 1000) / 1000
    if (t >= duration) break
    timeline.push({ t, strong: i % 4 === 0, beatInBar: i % 4 })
  }
  return { timeline, beats: timeline.map(beat => beat.t) }
}

function piano(context: OfflineAudioContext, midi: number, at: number, heldFor: number, velocity: number) {
  const fundamental = 440 * 2 ** ((midi - 69) / 12)
  const partials = [1, .35, .16, .065, .033]
  partials.forEach((level, index) => {
    const harmonic = index + 1
    const string = context.createOscillator()
    const envelope = context.createGain()
    const release = at + heldFor + .14
    const peak = velocity * level
    string.frequency.value = fundamental * harmonic * (1 + index * .0005)
    envelope.gain.setValueAtTime(.0001, at)
    envelope.gain.linearRampToValueAtTime(peak, at + .004)
    envelope.gain.exponentialRampToValueAtTime(peak * (.36 / harmonic), at + Math.min(.24, heldFor * .9))
    envelope.gain.exponentialRampToValueAtTime(.0001, release)
    string.connect(envelope).connect(context.destination)
    string.start(at)
    string.stop(release)
  })
}

/** One continuous piano performance. The left hand articulates the conductor's quarter-note pulse. */
export async function renderConductorMusic(duration: number) {
  const sampleRate = 24000
  const context = new OfflineAudioContext(1, Math.ceil(duration * sampleRate), sampleRate)
  const { timeline, beats } = buildConductorSchedule(duration)
  timeline.forEach(({ t, beatInBar, strong }, index) => {
    const [root, fifth, third] = harmonies[Math.floor(index / 4)]
    piano(context, strong ? root : beatInBar === 2 ? fifth - 12 : fifth, t, .37, strong ? .25 : .18)
    if (beatInBar === 1 || beatInBar === 3) piano(context, third, t, .27, .071)
  })
  let elapsedBeats = 0
  for (const [pitch, length] of melody) {
    const time = COUNT_IN_SECONDS + elapsedBeats * BEAT_SECONDS
    if (time >= duration) break
    piano(context, pitch, time, length * BEAT_SECONDS * .88, length <= .5 ? .145 : .21)
    elapsedBeats += length
  }
  return { buffer: await context.startRendering(), beats }
}
