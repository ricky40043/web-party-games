import type { GameAudio } from '@/sdk/types'
import type { VocalTrack } from './vocal-catalog'

export type VocalMode = 'idle' | 'real' | 'fallback'

export interface VocalSyncInput {
  playerId: string | null
  track: VocalTrack | null
  big: boolean
  small: boolean
  paused: boolean
  active: boolean
  now: number
}

export interface VocalStatus {
  mode: VocalMode
  trackId: string | null
  loadedCount: number
  failedCount: number
}

interface ActiveVoice {
  playerId: string
  track: VocalTrack
  source: AudioBufferSourceNode
  lowFilter: BiquadFilterNode
  toneFilter: BiquadFilterNode
  gain: GainNode
  analyser: AnalyserNode | null
  samples: Uint8Array | null
  big: boolean
  small: boolean
}

const byteCache = new Map<string, Promise<ArrayBuffer>>()

function resolveAssetUrl(file: string): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'
  return `${base}${file.replace(/^\/+/, '')}`
}

function fetchVocalBytes(file: string): Promise<ArrayBuffer> {
  let p = byteCache.get(file)
  if (!p) {
    const url = resolveAssetUrl(file)
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`vocal ${file} ${r.status}`)
      return r.arrayBuffer()
    })
    p.catch(() => byteCache.delete(file))
    byteCache.set(file, p)
  }
  return p
}

export function __clearVocalCacheForTest() {
  byteCache.clear()
}

/**
 * 298 舞台搶鏡王真人歌聲播放器：
 * - 共用 AudioContext 輸出總線（跟著全域音量／靜音走）
 * - 預載＋解碼快取；載入失敗回報 fallback 狀態，不丟例外
 * - 換人搶燈 50～70ms 平滑交叉淡入淡出，不爆音
 * - 開唱時平滑閃避背景音樂（BGM duck 0.06），停唱平滑恢復（1.0）
 * - 魔王（0.84x 低沉厚實）／變小（1.24x 清亮俏皮）即時平滑濾波與變速
 */
export class StageVocalPlayer {
  private buffers = new Map<string, AudioBuffer>()
  private failed = new Set<string>()
  private loading = new Map<string, Promise<void>>()
  private active: ActiveVoice | null = null
  private disposed = false
  private mode: VocalMode = 'idle'
  private ducked = false
  private lastNow = 0

  constructor(
    private readonly audio: GameAudio,
    private readonly timeScale = 1,
    private readonly fetcher: (file: string) => Promise<ArrayBuffer> = fetchVocalBytes,
  ) {}

  preload(tracks: readonly VocalTrack[]) {
    if (this.disposed) return
    const out = this.audio.getOutputNode?.() ?? null
    if (!out) {
      for (const t of tracks) this.failed.add(t.id)
      return
    }
    const { ac } = out
    for (const track of tracks) {
      if (this.buffers.has(track.id) || this.failed.has(track.id) || this.loading.has(track.id)) continue
      const job = this.fetcher(track.file)
        .then((bytes) => ac.decodeAudioData(bytes.slice(0)))
        .then((buf) => {
          if (this.disposed) return
          this.buffers.set(track.id, buf)
        })
        .catch(() => {
          if (!this.disposed) this.failed.add(track.id)
        })
        .finally(() => {
          this.loading.delete(track.id)
        })
      this.loading.set(track.id, job)
    }
  }

  sync(input: VocalSyncInput): VocalMode {
    this.lastNow = input.now
    if (this.disposed || !input.active || input.paused || !input.playerId || !input.track) {
      this.stopActive(0.08)
      this.setDuck(false)
      this.mode = 'idle'
      return this.mode
    }

    const buf = this.buffers.get(input.track.id)
    if (!buf) {
      // 尚未載好或載入失敗：停掉上一位玩家的真歌聲，回報 fallback 交給呼叫端柔和補唱
      this.stopActive(0.07)
      this.setDuck(false)
      this.mode = 'fallback'
      return this.mode
    }

    const sameVoice = this.active && this.active.playerId === input.playerId && this.active.track.id === input.track.id
    if (sameVoice && this.active) {
      if (this.active.big !== input.big || this.active.small !== input.small) {
        this.applyEffect(this.active, input.big, input.small, 0.08)
      }
      this.setDuck(true)
      this.mode = 'real'
      return this.mode
    }

    // 換人或換歌：舊聲 70ms 淡出、新聲 50ms 淡入，避免咔嗒爆音
    this.stopActive(0.07)
    const started = this.startVoice(input.playerId, input.track, buf, input.big, input.small)
    if (started) {
      this.setDuck(true)
      this.mode = 'real'
    } else {
      this.setDuck(false)
      this.mode = 'fallback'
    }
    return this.mode
  }

  private startVoice(playerId: string, track: VocalTrack, buffer: AudioBuffer, big: boolean, small: boolean): boolean {
    const out = this.audio.getOutputNode?.() ?? null
    if (!out) return false
    const { ac, destination } = out
    try {
      if (ac.state === 'suspended') void ac.resume?.()?.catch?.(() => {})
      const source = ac.createBufferSource()
      source.buffer = buffer
      source.loop = true

      const lowFilter = ac.createBiquadFilter()
      const toneFilter = ac.createBiquadFilter()
      const gain = ac.createGain()
      let analyser: AnalyserNode | null = null
      let samples: Uint8Array | null = null
      if (typeof ac.createAnalyser === 'function') {
        analyser = ac.createAnalyser()
        analyser.fftSize = 256
        samples = new Uint8Array(analyser.fftSize)
      }

      const at = ac.currentTime
      gain.gain.setValueAtTime(0.0001, at)
      source.connect(lowFilter)
      lowFilter.connect(toneFilter)
      toneFilter.connect(gain)
      if (analyser) {
        gain.connect(analyser)
        analyser.connect(destination)
      } else {
        gain.connect(destination)
      }

      const voice: ActiveVoice = { playerId, track, source, lowFilter, toneFilter, gain, analyser, samples, big, small }
      this.applyEffect(voice, big, small, 0.05, true)
      source.start(at, 0)
      this.active = voice
      return true
    } catch {
      return false
    }
  }

  private applyEffect(v: ActiveVoice, big: boolean, small: boolean, rampSec: number, isStart = false) {
    const out = this.audio.getOutputNode?.() ?? null
    if (!out) return
    const { ac } = out
    const at = ac.currentTime
    const tc = Math.max(0.015, rampSec / 3)
    const isBoss = big && !small
    const isShrunk = small && !big

    const rate = (isBoss ? 0.84 : isShrunk ? 1.24 : 1.0) / this.timeScale
    const targetGain = isBoss ? 0.98 : isShrunk ? 0.84 : 0.88

    if (isBoss) {
      v.lowFilter.type = 'lowshelf'
      v.lowFilter.frequency.setTargetAtTime(190, at, tc)
      v.lowFilter.gain.setTargetAtTime(5.5, at, tc)
      v.toneFilter.type = 'highshelf'
      v.toneFilter.frequency.setTargetAtTime(4800, at, tc)
      v.toneFilter.gain.setTargetAtTime(-2.5, at, tc)
    } else if (isShrunk) {
      v.lowFilter.type = 'highpass'
      v.lowFilter.frequency.setTargetAtTime(240, at, tc)
      v.lowFilter.gain.setTargetAtTime(0, at, tc)
      v.toneFilter.type = 'peaking'
      v.toneFilter.frequency.setTargetAtTime(2800, at, tc)
      v.toneFilter.Q.setTargetAtTime(1.1, at, tc)
      v.toneFilter.gain.setTargetAtTime(3.5, at, tc)
    } else {
      v.lowFilter.type = 'lowshelf'
      v.lowFilter.frequency.setTargetAtTime(190, at, tc)
      v.lowFilter.gain.setTargetAtTime(0, at, tc)
      v.toneFilter.type = 'peaking'
      v.toneFilter.frequency.setTargetAtTime(2800, at, tc)
      v.toneFilter.Q.setTargetAtTime(0.8, at, tc)
      v.toneFilter.gain.setTargetAtTime(0, at, tc)
    }

    v.source.playbackRate.setTargetAtTime(rate, at, tc)
    if (isStart) {
      v.gain.gain.cancelScheduledValues(at)
      v.gain.gain.setValueAtTime(0.0001, at)
      v.gain.gain.linearRampToValueAtTime(targetGain, at + rampSec)
    } else {
      v.gain.gain.setTargetAtTime(targetGain, at, tc)
    }
    v.big = big
    v.small = small
  }

  private stopActive(fadeSec: number) {
    const v = this.active
    this.active = null
    if (!v) return
    const out = this.audio.getOutputNode?.() ?? null
    const at = out?.ac.currentTime ?? 0
    try {
      v.gain.gain.cancelScheduledValues(at)
      const cur = Math.max(0.0001, v.gain.gain.value || 0.0001)
      v.gain.gain.setValueAtTime(cur, at)
      v.gain.gain.linearRampToValueAtTime(0.0001, at + fadeSec)
      v.source.onended = () => {
        try {
          v.source.disconnect()
          v.lowFilter.disconnect()
          v.toneFilter.disconnect()
          v.gain.disconnect()
          v.analyser?.disconnect()
        } catch {
          /* ignore */
        }
      }
      v.source.stop(at + fadeSec + 0.015)
    } catch {
      try {
        v.source.disconnect()
        v.lowFilter.disconnect()
        v.toneFilter.disconnect()
        v.gain.disconnect()
        v.analyser?.disconnect()
      } catch {
        /* ignore */
      }
    }
  }

  private setDuck(on: boolean) {
    if (this.ducked === on) return
    this.ducked = on
    if (on) this.audio.setBgmDuck?.(0.06, 0.12)
    else this.audio.setBgmDuck?.(1.0, 0.4)
  }

  /** 即時歌聲能量包絡（0..1），驅動角色嘴型開合與聚光燈脈動 */
  getLevel(): number {
    if (this.mode === 'idle') return 0
    const v = this.active
    if (v?.analyser && v.samples) {
      try {
        v.analyser.getByteTimeDomainData(v.samples)
        let sum = 0
        for (let i = 0; i < v.samples.length; i++) {
          const d = (v.samples[i] - 128) / 128
          sum += d * d
        }
        const rms = Math.sqrt(sum / v.samples.length)
        return Math.min(1, Math.max(0, (rms - 0.015) * 4.5))
      } catch {
        /* fallback */
      }
    }
    return 0.35 + 0.35 * Math.abs(Math.sin(this.lastNow * 7.2))
  }

  status(): VocalStatus {
    return {
      mode: this.mode,
      trackId: this.active?.track.id ?? null,
      loadedCount: this.buffers.size,
      failedCount: this.failed.size,
    }
  }

  dispose() {
    this.disposed = true
    this.stopActive(0.05)
    this.setDuck(false)
    this.mode = 'idle'
    this.buffers.clear()
    this.loading.clear()
  }
}
