import { audioSettings } from '@/sdk/audio'

export interface MovementSpec {
  id: number
  name: string
  subtitle: string
  color: string
  startSec: number
  endSec: number
  startBpm: number
  endBpm: number
}

export interface ConductorBeat {
  t: number
  strong: boolean
  beatInBar: number
  beatInMovement: number
  bpm: number
  movement: MovementSpec
}

/**
 * 四大交響樂章：純粹四拍、無雜亂切分，速度變化鮮明（慢 → 快 → 戲劇慢轉快 → 高潮終章）
 */
export function buildMovements(duration: number): MovementSpec[] {
  const s = (ratio: number) => duration * ratio
  return [
    {
      id: 0,
      name: '第一樂章・優雅序曲',
      subtitle: '慢板 80 BPM・輕鬆找拍點',
      color: '#93c5fd',
      startSec: 0,
      endSec: s(0.26),
      startBpm: 80,
      endBpm: 84,
    },
    {
      id: 1,
      name: '第二樂章・輕快進行曲 ⚡',
      subtitle: '明顯加速 108 BPM！',
      color: '#4ade80',
      startSec: s(0.26),
      endSec: s(0.54),
      startBpm: 108,
      endBpm: 112,
    },
    {
      id: 2,
      name: '第三樂章・戲劇轉折 🎭',
      subtitle: '突然放慢 72 → 漸快 116！',
      color: '#c084fc',
      startSec: s(0.54),
      endSec: s(0.76),
      startBpm: 72,
      endBpm: 116,
    },
    {
      id: 3,
      name: '第四樂章・輝煌終章 🔥',
      subtitle: '高潮快板 128 → 136 BPM！',
      color: '#facc15',
      startSec: s(0.76),
      endSec: duration,
      startBpm: 128,
      endBpm: 136,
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

/** 產生純淨四拍、拍點 100% 明確的四樂章拍點表 */
export function buildConductorSchedule(duration: number): {
  movements: MovementSpec[]
  timeline: ConductorBeat[]
  beats: number[]
} {
  const movements = buildMovements(duration)
  const timeline: ConductorBeat[] = []
  let t = 1.0
  let beatInMovement = 0
  let prevMovementId = -1

  while (t <= duration - 0.35) {
    const mov = movementAt(movements, t)
    if (mov.id !== prevMovementId) {
      beatInMovement = 0
      prevMovementId = mov.id
    }
    const bpm = movementBpmAt(movements, t)
    const step = 60 / bpm
    const beatInBar = beatInMovement % 4
    timeline.push({
      t: Math.round(t * 10000) / 10000,
      strong: beatInBar === 0,
      beatInBar,
      beatInMovement,
      bpm,
      movement: mov,
    })

    beatInMovement++
    t += step
  }

  return {
    movements,
    timeline,
    beats: timeline.map((b) => b.t),
  }
}

// 每個樂章專屬的簡單、經典、一聽就懂的四拍旋律（一拍一音，絕不雜亂！）
// 音名轉頻率輔助
const N: Record<string, number> = {
  G2: 98.0, A2: 110.0, B2: 123.47,
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0,
}

interface ScoreNote {
  melody: number
  bass: number
  chord?: number[]
}

// 第一樂章：經典《歡樂頌》風格（C 大調，溫柔清楚的一拍一音）
const MOV0_MELODY = ['E4', 'E4', 'F4', 'G4', 'G4', 'F4', 'E4', 'D4', 'C4', 'C4', 'D4', 'E4', 'E4', 'D4', 'D4', 'G4']
const MOV0_BASS = ['C3', 'G3', 'C3', 'G3', 'G2', 'D3', 'G2', 'D3', 'A2', 'E3', 'F3', 'C3', 'G2', 'D3', 'G2', 'B2']

// 第二樂章：輕快進行曲（G 大調，明亮上揚、拍點清脆）
const MOV1_MELODY = ['G4', 'B4', 'D5', 'B4', 'C5', 'A4', 'B4', 'G4', 'A4', 'C5', 'B4', 'G4', 'A4', 'D5', 'B4', 'G4']
const MOV1_BASS = ['G2', 'D3', 'G2', 'D3', 'C3', 'G3', 'G2', 'D3', 'D3', 'A3', 'G2', 'D3', 'D3', 'A3', 'G2', 'D3']

// 第三樂章：戲劇小調轉折（A 小調，慢板沉穩再漸快推升張力）
const MOV2_MELODY = ['A4', 'E4', 'F4', 'E4', 'D4', 'E4', 'F4', 'E4', 'A4', 'B4', 'C5', 'B4', 'A4', 'G4', 'A4', 'E5']
const MOV2_BASS = ['A2', 'E3', 'A2', 'E3', 'D3', 'A3', 'E3', 'B2', 'A2', 'E3', 'F3', 'C3', 'D3', 'E3', 'A2', 'E3']

// 第四樂章：輝煌高潮終章（高八度《歡樂頌》大齊奏）
const MOV3_MELODY = ['E5', 'E5', 'F5', 'G5', 'G5', 'F5', 'E5', 'D5', 'C5', 'C5', 'D5', 'E5', 'D5', 'C5', 'C5', 'G5']
const MOV3_BASS = ['C3', 'G3', 'C3', 'G3', 'G2', 'D3', 'G2', 'D3', 'A2', 'E3', 'F3', 'C3', 'G2', 'G2', 'C3', 'C3']

function noteForBeat(beat: ConductorBeat): ScoreNote {
  const i = beat.beatInMovement % 16
  if (beat.movement.id === 0) {
    return { melody: N[MOV0_MELODY[i]], bass: N[MOV0_BASS[i]], chord: [N.C4, N.E4, N.G4] }
  }
  if (beat.movement.id === 1) {
    return { melody: N[MOV1_MELODY[i]], bass: N[MOV1_BASS[i]], chord: [N.G3, N.B3, N.D4] }
  }
  if (beat.movement.id === 2) {
    return { melody: N[MOV2_MELODY[i]], bass: N[MOV2_BASS[i]], chord: [N.A3, N.C4, N.E4] }
  }
  return { melody: N[MOV3_MELODY[i]], bass: N[MOV3_BASS[i]], chord: [N.C4, N.E4, N.G4] }
}

/**
 * 034 專屬「拍點鎖定」室內交響合成器：
 * 每個音符直接由遊戲拍點觸發，100% 毫秒級對齊指揮光圈與指揮棒，
 * 使用溫暖 ADSR 弦樂＋鋼琴音色＋清晰定音鼓重音，乾淨好聽、絕不雜亂跑拍。
 */
export class ConductorOrchestraSynth {
  private ac: AudioContext | null = null
  private master: GainNode | null = null
  private unsub: (() => void) | null = null
  private disposed = false

  private ensureContext(): AudioContext | null {
    if (this.disposed || typeof window === 'undefined') return null
    if (!this.ac) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return null
      this.ac = new Ctor()
      this.master = this.ac.createGain()
      this.master.connect(this.ac.destination)
      this.syncVolume()
      this.unsub = audioSettings.subscribe(() => this.syncVolume())
    }
    if (this.ac.state === 'suspended') {
      void this.ac.resume().catch(() => {})
    }
    return this.ac
  }

  private syncVolume() {
    if (this.master) {
      this.master.gain.value = audioSettings.effectiveVolume * 0.72
    }
  }

  unlock() {
    this.ensureContext()
  }

  /** 在精準拍點上奏出這一拍的旋律、低音與清晰鼓點 */
  playBeat(beat: ConductorBeat, harmony: number) {
    const ac = this.ensureContext()
    if (!ac || !this.master) return
    const t0 = ac.currentTime
    const beatDur = Math.min(0.75, 60 / Math.max(60, beat.bpm))
    const note = noteForBeat(beat)
    const energy = 0.75 + harmony * 0.25

    // 1. 清晰拍點敲擊（定音鼓重音 / 溫潤木魚弱拍），讓每一拍都超好踩！
    if (beat.strong) {
      // 定音鼓：低頻下潛，第 1 拍很有份量
      const kickOsc = ac.createOscillator()
      const kickGain = ac.createGain()
      kickOsc.type = 'sine'
      kickOsc.frequency.setValueAtTime(145, t0)
      kickOsc.frequency.exponentialRampToValueAtTime(58, t0 + 0.16)
      kickGain.gain.setValueAtTime(0.001, t0)
      kickGain.gain.linearRampToValueAtTime(0.45 * energy, t0 + 0.008)
      kickGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24)
      kickOsc.connect(kickGain)
      kickGain.connect(this.master)
      kickOsc.start(t0)
      kickOsc.stop(t0 + 0.25)
    } else {
      // 弱拍：清脆木塊／指揮輕敲感，不會刺耳
      const tickOsc = ac.createOscillator()
      const tickGain = ac.createGain()
      tickOsc.type = 'triangle'
      tickOsc.frequency.setValueAtTime(beat.beatInBar === 2 ? 720 : 580, t0)
      tickGain.gain.setValueAtTime(0.001, t0)
      tickGain.gain.linearRampToValueAtTime(0.14 * energy, t0 + 0.004)
      tickGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.055)
      tickOsc.connect(tickGain)
      tickGain.connect(this.master)
      tickOsc.start(t0)
      tickOsc.stop(t0 + 0.06)
    }

    // 2. 主旋律（溫暖鋼琴／豎琴感：三角波＋泛音＋低通濾波＋自然衰減）
    const melOsc = ac.createOscillator()
    const melFilter = ac.createBiquadFilter()
    const melGain = ac.createGain()
    melOsc.type = beat.movement.id === 3 ? 'sawtooth' : 'triangle'
    melOsc.frequency.setValueAtTime(note.melody, t0)
    melFilter.type = 'lowpass'
    melFilter.frequency.setValueAtTime(beat.movement.id === 3 ? 2200 : 1700, t0)
    melFilter.frequency.exponentialRampToValueAtTime(700, t0 + beatDur * 0.9)

    const melPeak = (beat.strong ? 0.24 : 0.19) * energy
    melGain.gain.setValueAtTime(0.001, t0)
    melGain.gain.linearRampToValueAtTime(melPeak, t0 + 0.012)
    melGain.gain.exponentialRampToValueAtTime(0.001, t0 + beatDur * 0.92)

    melOsc.connect(melFilter)
    melFilter.connect(melGain)
    melGain.connect(this.master)
    melOsc.start(t0)
    melOsc.stop(t0 + beatDur * 0.95)

    // 3. 大提琴低音（穩住和聲與節奏骨架）
    const bassOsc = ac.createOscillator()
    const bassGain = ac.createGain()
    bassOsc.type = 'triangle'
    bassOsc.frequency.setValueAtTime(note.bass, t0)
    bassGain.gain.setValueAtTime(0.001, t0)
    bassGain.gain.linearRampToValueAtTime((beat.strong ? 0.22 : 0.12) * energy, t0 + 0.015)
    bassGain.gain.exponentialRampToValueAtTime(0.001, t0 + beatDur * 0.85)
    bassOsc.connect(bassGain)
    bassGain.connect(this.master)
    bassOsc.start(t0)
    bassOsc.stop(t0 + beatDur * 0.88)

    // 4. 每小節第 1 拍加上柔和弦樂和弦鋪底，讓音樂聽起來像真正交響樂團
    if (beat.strong && note.chord) {
      for (const freq of note.chord) {
        const padOsc = ac.createOscillator()
        const padGain = ac.createGain()
        padOsc.type = 'sine'
        padOsc.frequency.setValueAtTime(freq, t0)
        padGain.gain.setValueAtTime(0.001, t0)
        padGain.gain.linearRampToValueAtTime(0.055 * energy, t0 + 0.04)
        padGain.gain.exponentialRampToValueAtTime(0.001, t0 + beatDur * 1.6)
        padOsc.connect(padGain)
        padGain.connect(this.master)
        padOsc.start(t0)
        padOsc.stop(t0 + beatDur * 1.65)
      }
    }
  }

  /** 換樂章時的亮麗提示和弦 */
  playMovementCue(movementId: number) {
    const ac = this.ensureContext()
    if (!ac || !this.master) return
    const t0 = ac.currentTime
    const notes = movementId === 2 ? [N.A4, N.C5, N.E5] : [N.C5, N.E5, N.G5]
    notes.forEach((f, idx) => {
      const osc = ac.createOscillator()
      const gain = ac.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(f, t0 + idx * 0.045)
      gain.gain.setValueAtTime(0.001, t0 + idx * 0.045)
      gain.gain.linearRampToValueAtTime(0.14, t0 + idx * 0.045 + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + idx * 0.045 + 0.28)
      osc.connect(gain)
      gain.connect(this.master!)
      osc.start(t0 + idx * 0.045)
      osc.stop(t0 + idx * 0.045 + 0.3)
    })
  }

  pause() {
    if (this.ac && this.ac.state === 'running') {
      void this.ac.suspend().catch(() => {})
    }
  }

  resume() {
    if (this.ac && this.ac.state === 'suspended') {
      void this.ac.resume().catch(() => {})
    }
  }

  stop() {
    this.pause()
  }

  dispose() {
    this.disposed = true
    this.unsub?.()
    this.unsub = null
    if (this.ac) {
      void this.ac.close().catch(() => {})
      this.ac = null
      this.master = null
    }
  }
}
