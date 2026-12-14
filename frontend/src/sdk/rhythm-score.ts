import { renderVoyage } from '../games/297-star-voyage/music'
import type { MusicTrack } from './rhythm-timeline'

const DEFAULT_TRACKS: Readonly<Record<string, number>> = {
  '018': 6, '019': 0, '033': 8, '035': 2, '036': 16,
  '250': 17, '251': 11, '265': 7, '296': 3, '297': 18,
}
const BPM = [112, 116, 120, 124, 128, 108, 114, 122, 128, 134, 104, 110, 118, 126, 132, 106, 112, 120, 126, 136]
const progressions = [
  [0, 5, 7, 0],
  [0, -3, -5, -2],
  [0, 3, 5, 7],
  [0, -5, -2, -3],
]
const melody = [0, 7, 4, 7, 12, 7, 9, 4]
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

export function makeRhythmScore(ac: AudioContext, game: string, round: string, duration: number, selected?: number) {
  let seed = 2166136261
  for (const c of round) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619)
  const slot = selected != null && Number.isInteger(selected) && selected >= 0 && selected < BPM.length ? selected : DEFAULT_TRACKS[game.slice(0, 3)] ?? (seed >>> 0) % BPM.length
  const bpm = BPM[slot]
  const beatLength = 60 / bpm
  const beats = Array.from({ length: Math.ceil(duration / beatLength) }, (_, i) =>
    Math.round(i * beatLength * 1000) / 1000).filter(t => t < duration)
  const family = Math.floor(slot / 5)
  const id = String.fromCharCode(65 + family) + String(slot % 5 + 1).padStart(2, '0')
  const track: MusicTrack = { id, file: '', bpm, offset: 0, duration, beats }

  if (game.startsWith('297-')) return { track, buffer: renderVoyage(ac, track, slot) }

  // Render the parts from the same grid passed to the chart. No estimated MP3
  // onset, decoder lead-in, looping seam or separate beat timer is involved.
  const rate = 24000
  const buffer = ac.createBuffer(1, Math.ceil(duration * rate), rate)
  const pcm = buffer.getChannelData(0)
  const root = 48 + slot % 5
  const sine = (cycles: number) => Math.sin(2 * Math.PI * cycles)
  const mix = (at: number, length: number, sound: (t: number) => number) => {
    const start = Math.round(at * rate)
    const samples = Math.min(pcm.length - start, Math.round(length * rate))
    for (let i = 0; i < samples; i++) {
      const t = i / rate
      pcm[start + i] += sound(t) * Math.min(1, t / .002, (samples - i) / (rate * .008))
    }
  }
  let noise = 0x361f7a3d
  const white = () => {
    noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0
    return (noise / 0x80000000) - 1
  }

  for (const [i, at] of beats.entries()) {
    const step = i % 4
    const bar = Math.floor(i / 4)
    const key = root + progressions[family][bar % 4]
    const bass = hz(key + (step === 2 ? 7 : 0))
    const lead = hz(key + 19 + melody[(i + slot % 5) % melody.length])
    mix(at, .17, t => (step === 0 ? .42 : .34) * Math.exp(-27 * t) *
      sine(52 * t + .85 * (1 - Math.exp(-72 * t))))
    if (step % 2 === 1) mix(at, .11, t => (.14 * white() + .08 * sine(170 * t)) * Math.exp(-34 * t))
    mix(at, beatLength * .77, t => .17 * Math.exp(-3.8 * t) * (.8 * sine(bass * t) + .2 * sine(2 * bass * t)))
    mix(at, beatLength * .53, t => .09 * Math.exp(-9 * t) *
      (sine(lead * t) + .25 * sine(lead * t * 2)))
    if (step === 0) {
      const notes = [0, family % 2 ? 3 : 4, 7].map(n => hz(key + 12 + n))
      mix(at, 3.7 * beatLength, t => .055 * Math.min(1, t / .055) * Math.exp(-1.15 * t) *
        notes.reduce((sum, f) => sum + sine(f * t), 0) / notes.length)
    }
    if (beats[i + 1] !== undefined) {
      mix((at + beats[i + 1]) / 2, .045, t => .043 * white() * Math.exp(-65 * t))
    }
  }
  return { track, buffer }
}
