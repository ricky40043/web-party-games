import { audioSettings } from '@/sdk/audio'
import { chooseTrack, type MusicCatalog, type MusicTrack } from '@/sdk/rhythm-timeline'

export interface MovementSpec {
  id: number
  name: string
  subtitle: string
  color: string
  startSec: number
  endSec: number
  startBpm: number
  endBpm: number
  /** 每 4 拍中額外插入半拍雙連揮的拍位（例如 [2] 代表第 3 拍多一個 3.5 拍） */
  doubleBeats: number[]
}

export interface ConductorBeat {
  t: number
  strong: boolean
  isDouble: boolean
  bpm: number
  movement: MovementSpec
}

/**
 * 四大交響樂章（依遊戲總長度等比縮放，讓拍子有明顯慢→快→戲劇慢轉快→狂飆終章起伏）
 */
export function buildMovements(duration: number): MovementSpec[] {
  const s = (ratio: number) => duration * ratio
  return [
    {
      id: 0,
      name: '第一樂章・優雅序曲',
      subtitle: '沉穩四拍暖身',
      color: '#93c5fd',
      startSec: 0,
      endSec: s(0.26),
      startBpm: 84,
      endBpm: 92,
      doubleBeats: [],
    },
    {
      id: 1,
      name: '第二樂章・活潑快板 ⚡',
      subtitle: '加速＋雙連揮！',
      color: '#4ade80',
      startSec: s(0.26),
      endSec: s(0.54),
      startBpm: 112,
      endBpm: 120,
      doubleBeats: [2],
    },
    {
      id: 2,
      name: '第三樂章・戲劇間奏 🎭',
      subtitle: '突放慢 → 急加速！',
      color: '#c084fc',
      startSec: s(0.54),
      endSec: s(0.76),
      startBpm: 76,
      endBpm: 128,
      doubleBeats: [],
    },
    {
      id: 3,
      name: '第四樂章・輝煌終章 🔥',
      subtitle: '全場狂飆高潮！',
      color: '#facc15',
      startSec: s(0.76),
      endSec: duration,
      startBpm: 132,
      endBpm: 146,
      doubleBeats: [1, 3],
    },
  ]
}

export function movementAt(movements: MovementSpec[], t: number): MovementSpec {
  for (let i = movements.length - 1; i >= 0; i--) {
    if (t >= movements[i].startSec) return movements[i]
  }
  return movements[0]
}

export function movementBpmAt(movements: MovementSpec[], t: number): number {
  const m = movementAt(movements, t)
  const span = Math.max(0.01, m.endSec - m.startSec)
  const p = Math.max(0, Math.min(1, (t - m.startSec) / span))
  return m.startBpm + (m.endBpm - m.startBpm) * p
}

/** 產生具備明顯速度起伏、切分雙連拍與樂章標記的動態拍點表 */
export function buildConductorSchedule(duration: number): {
  movements: MovementSpec[]
  timeline: ConductorBeat[]
  beats: number[]
} {
  const movements = buildMovements(duration)
  const timeline: ConductorBeat[] = []
  let t = 1.0
  let beatInBar = 0
  let prevMovementId = -1

  while (t <= duration - 0.35) {
    const mov = movementAt(movements, t)
    if (mov.id !== prevMovementId) {
      beatInBar = 0
      prevMovementId = mov.id
    }
    const bpm = movementBpmAt(movements, t)
    const step = 60 / bpm
    const strong = beatInBar % 4 === 0
    timeline.push({
      t: Math.round(t * 10000) / 10000,
      strong,
      isDouble: false,
      bpm,
      movement: mov,
    })

    // 若該樂章在此拍有雙連揮（半拍切分），且下一拍還在同樂章內，就插入一個清晰半拍
    if (mov.doubleBeats.includes(beatInBar % 4) && t + step * 0.5 <= duration - 0.45) {
      const halfT = Math.round((t + step * 0.5) * 10000) / 10000
      if (movementAt(movements, halfT).id === mov.id) {
        timeline.push({
          t: halfT,
          strong: false,
          isDouble: true,
          bpm,
          movement: mov,
        })
      }
    }

    beatInBar++
    t += step
  }

  return {
    movements,
    timeline,
    beats: timeline.map((b) => b.t),
  }
}

/**
 * 034 專屬變速不變調 MP3 播放器：
 * 直接載入 catalog.json 中為 034 準備的 5 首真實樂曲（C01–C05），
 * 並以 preservesPitch=true 動態隨四樂章 BPM 即時變速，不變鴨子音！
 */
export class ConductorMusicPlayer {
  private audio: HTMLAudioElement | null = null
  private track: MusicTrack | null = null
  private unsub: (() => void) | null = null
  private disposed = false
  private playing = false

  async load(roundId: string, selected?: number): Promise<boolean> {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return false
    try {
      const base = import.meta.env.BASE_URL + 'media/music/'
      const res = await fetch(base + 'catalog.json')
      if (!res.ok) return false
      const catalog = (await res.json()) as MusicCatalog
      const track = chooseTrack(catalog, '034-conductor', roundId, selected)
      if (!track || this.disposed) return false

      const el = new Audio(base + track.file)
      el.preload = 'auto'
      el.loop = true
      el.crossOrigin = 'anonymous'
      // 變速不變調（支援標準與 Safari/Firefox 屬性）
      const pitchEl = el as HTMLAudioElement & {
        preservesPitch?: boolean
        webkitPreservesPitch?: boolean
        mozPreservesPitch?: boolean
      }
      pitchEl.preservesPitch = true
      pitchEl.webkitPreservesPitch = true
      pitchEl.mozPreservesPitch = true

      this.audio = el
      this.track = track
      this.syncVolume()
      this.unsub = audioSettings.subscribe(() => this.syncVolume())
      return true
    } catch {
      return false
    }
  }

  get trackId() {
    return this.track?.id ?? null
  }

  private syncVolume() {
    if (this.audio) {
      this.audio.volume = Math.max(0, Math.min(1, audioSettings.effectiveVolume * 0.68))
    }
  }

  start(initialBpm: number) {
    if (!this.audio || !this.track || this.disposed) return
    this.playing = true
    this.setBpm(initialBpm)
    this.audio.currentTime = Math.max(0, this.track.offset ?? 0)
    void this.audio.play().catch(() => {
      // 若瀏覽器暫時阻擋自動播放，靜默退回內建交響合成伴奏
    })
  }

  setBpm(bpm: number) {
    if (!this.audio || !this.track || this.disposed) return
    const ratio = bpm / Math.max(60, this.track.bpm)
    const clamped = Math.max(0.62, Math.min(1.55, ratio))
    if (Math.abs(this.audio.playbackRate - clamped) > 0.01) {
      this.audio.playbackRate = clamped
    }
  }

  pause() {
    if (!this.audio || !this.playing) return
    this.audio.pause()
  }

  resume() {
    if (!this.audio || !this.playing || this.disposed) return
    void this.audio.play().catch(() => {})
  }

  stop() {
    this.playing = false
    if (!this.audio) return
    this.audio.pause()
    this.audio.currentTime = 0
  }

  dispose() {
    this.disposed = true
    this.stop()
    this.unsub?.()
    this.unsub = null
    if (this.audio) {
      this.audio.src = ''
      this.audio = null
    }
  }
}

// 交響合成樂句（和弦進行 + 旋律），作為每拍強化提示與 MP3 備援伴奏
const CHORD_PROGRESSION = [
  [261.63, 329.63, 392.0, 523.25], // C major
  [220.0, 261.63, 329.63, 440.0],  // A minor
  [174.61, 220.0, 261.63, 349.23], // F major
  [196.0, 246.94, 293.66, 392.0],  // G major
]

export function playOrchestraBeat(
  beep: (freq: number, dur?: number, type?: OscillatorType, vol?: number) => void,
  beatIndex: number,
  beat: ConductorBeat,
  hasMp3: boolean,
) {
  const bar = Math.floor(beatIndex / 4)
  const chord = CHORD_PROGRESSION[bar % CHORD_PROGRESSION.length]
  const stepInBar = beatIndex % 4
  // 每個樂章逐漸升高音域與能量
  const octaveMul = beat.movement.id === 3 ? 1.5 : beat.movement.id === 1 ? 1.25 : 1.0
  const baseVol = hasMp3 ? 0.055 : 0.13

  if (beat.isDouble) {
    // 雙連揮半拍：清脆短促的小提琴撥弦/木魚提示音，讓人一聽就知道有雙連拍！
    beep(chord[3] * octaveMul, 0.07, 'triangle', baseVol * 1.15)
    return
  }

  if (beat.strong) {
    // 強拍：定音鼓低音 + 輝煌銅管和弦根音
    beep(chord[0] * 0.5, 0.18, 'sine', hasMp3 ? 0.12 : 0.24)
    beep(chord[2] * octaveMul, 0.14, 'triangle', baseVol)
  } else {
    // 弱拍：弦樂伴奏音符（依小節內拍位走旋律）
    const note = chord[stepInBar % chord.length] * octaveMul
    beep(note, 0.1, 'triangle', baseVol * 0.85)
  }
}
