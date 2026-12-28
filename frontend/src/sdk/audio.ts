import type { GameAudio } from './types'
import type { RhythmTone } from './rhythm-clock'
import { bgmLoop, pickBgmTrack, type BgmMood, type BgmTrack } from './bgm-tracks'

const STORAGE_VOL = 'wpg_volume'
const STORAGE_MUTE = 'wpg_muted'

type Listener = () => void

/** 全域音量設定（主畫面工具列與遊戲共用，持久化於 localStorage） */
class AudioSettings {
  private _volume = 0.7
  private _muted = false
  private listeners = new Set<Listener>()

  constructor() {
    try {
      const v = localStorage.getItem(STORAGE_VOL)
      if (v !== null) {
        const parsed = Number(v)
        if (Number.isFinite(parsed)) this._volume = Math.max(0, Math.min(1, parsed))
      }
      this._muted = localStorage.getItem(STORAGE_MUTE) === '1'
    } catch {
      /* ignore */
    }
  }

  get volume() {
    return this._volume
  }
  get muted() {
    return this._muted
  }
  get effectiveVolume() {
    return this._muted ? 0 : this._volume
  }

  setVolume(v: number) {
    this._volume = Math.max(0, Math.min(1, v))
    if (this._volume > 0 && this._muted) this._muted = false
    this.persist()
    this.notify()
  }

  setMuted(m: boolean) {
    this._muted = m
    this.persist()
    this.notify()
  }

  toggleMute() {
    this.setMuted(!this._muted)
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private persist() {
    try {
      localStorage.setItem(STORAGE_VOL, String(this._volume))
      localStorage.setItem(STORAGE_MUTE, this._muted ? '1' : '0')
    } catch {
      /* ignore */
    }
  }

  private notify() {
    this.listeners.forEach((fn) => fn())
  }
}

export const audioSettings = new AudioSettings()

/** 原創輕快派對運動會旋律（C 大調 64 步 4 小節 A/B 樂句，離線備援用 100% Web Audio 程式合成） */
const BGM_MELODY = [
  523.25, 0, 659.25, 783.99, 880.0, 0, 783.99, 659.25,
  587.33, 659.25, 783.99, 0, 659.25, 587.33, 523.25, 0,
  523.25, 659.25, 783.99, 1046.5, 987.77, 880.0, 783.99, 659.25,
  698.46, 0, 659.25, 587.33, 523.25, 0, 392.0, 0,
  440.0, 0, 523.25, 659.25, 783.99, 0, 659.25, 523.25,
  587.33, 0, 698.46, 880.0, 783.99, 659.25, 587.33, 0,
  659.25, 783.99, 880.0, 0, 987.77, 880.0, 783.99, 659.25,
  523.25, 0, 587.33, 659.25, 523.25, 0, 0, 0,
]
const BGM_BASS = [
  130.81, 0, 196.0, 0, 174.61, 0, 196.0, 0,
  146.83, 0, 196.0, 0, 130.81, 0, 196.0, 0,
  130.81, 0, 196.0, 0, 164.81, 0, 196.0, 0,
  174.61, 0, 196.0, 0, 130.81, 146.83, 196.0, 0,
  110.0, 0, 164.81, 0, 174.61, 0, 164.81, 0,
  146.83, 0, 174.61, 0, 196.0, 0, 146.83, 0,
  164.81, 0, 196.0, 0, 174.61, 0, 196.0, 0,
  130.81, 0, 196.0, 0, 130.81, 0, 0, 0,
]

/** 跨局 BGM 防連播重複紀錄（保留最近 6 首） */
const RECENT_BGM_LIMIT = 6
const recentBgmIds: string[] = []
function rememberBgm(id: string) {
  const idx = recentBgmIds.indexOf(id)
  if (idx >= 0) recentBgmIds.splice(idx, 1)
  recentBgmIds.push(id)
  while (recentBgmIds.length > RECENT_BGM_LIMIT) recentBgmIds.shift()
}

/** 背景音樂檔案位元組（全站共用快取；每個 AudioContext 各自解碼） */
const bgmBytes = new Map<string, Promise<ArrayBuffer>>()
function fetchBgm(file: string): Promise<ArrayBuffer> {
  let p = bgmBytes.get(file)
  if (!p) {
    const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'
    p = fetch(`${base}media/music/${file}`).then((r) => {
      if (!r.ok) throw new Error(`bgm ${file} ${r.status}`)
      return r.arrayBuffer()
    })
    p.catch(() => bgmBytes.delete(file))
    bgmBytes.set(file, p)
  }
  return p
}
/** 歌曲沒在這段時間內載好就改放合成曲，避免開場一片安靜 */
const BGM_WAIT_MS = 2500
const BGM_VOLUME = 0.38
const MAX_ACTIVE_VOICES = 24
const SINGLE_TONE_VOL_CAP = 0.22

/** Web Audio 合成音效；背景音樂用站上的真實歌曲（載不到時用原創合成曲）。close() 徹底釋放 AudioContext 與排程 */
export class SynthAudio implements GameAudio {
  private ac: AudioContext | null = null
  private master: GainNode | null = null
  private bgmTimer: number | null = null
  private bgmStep = 0
  private bgmBpm = 148
  private bgmRunning = false
  private bgmPaused = false
  private bgmDuck = 1
  private unsub: () => void
  /** 這一局的背景歌曲與播放狀態 */
  private song: BgmTrack | null = null
  private songBuffer: AudioBuffer | null = null
  private songSource: AudioBufferSourceNode | null = null
  private songGain: GainNode | null = null
  private songFilter: BiquadFilterNode | null = null
  private songVolumeScale = 1
  /** 播放起點：AudioContext 時間與當時的歌曲秒數 */
  private songT0 = 0
  private songPos0 = 0
  private songPausedAt: number | null = null
  private synthFallback = false
  private songWaitTimer: number | null = null
  private timers = new Set<number>()
  private rhythmTones: RhythmTone[] = []
  private rhythmIndex = 0
  private rhythmSources = new Set<OscillatorNode>()
  private activeVoices = 0
  private recentTones = new Map<number, number>()

  constructor(private readonly timeScale = 1) {
    this.unsub = audioSettings.subscribe(() => this.syncGain())
  }

  private ctx(): { ac: AudioContext; master: GainNode } | null {
    if (this.ac && this.master) return { ac: this.ac, master: this.master }
    const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext
    if (!Ctor) return null
    try {
      this.ac = new Ctor()
      this.master = this.ac!.createGain()
      this.master.gain.value = audioSettings.effectiveVolume
      if (typeof this.ac!.createDynamicsCompressor === 'function') {
        const comp = this.ac!.createDynamicsCompressor()
        // 透明保護型限幅：正常音量下讓 298 真人歌聲原音透亮通過，僅在多人同時併發逼近 0 dBFS 時平滑限幅防削波
        comp.threshold.value = -6
        comp.knee.value = 10
        comp.ratio.value = 4
        comp.attack.value = 0.004
        comp.release.value = 0.12
        this.master.connect(comp).connect(this.ac!.destination)
      } else {
        this.master.connect(this.ac!.destination)
      }
    } catch {
      return null
    }
    return { ac: this.ac!, master: this.master! }
  }

  private syncGain() {
    if (this.master && this.ac) {
      this.master.gain.setTargetAtTime(audioSettings.effectiveVolume, this.ac.currentTime, 0.02)
    }
  }

  private later(fn: () => void, ms: number) {
    const id = window.setTimeout(() => {
      this.timers.delete(id)
      fn()
    }, ms)
    this.timers.add(id)
  }

  beep(freq: number, duration = 0.12, type: OscillatorType = 'triangle', volume = 0.08) {
    const pair = this.ctx()
    if (!pair) return
    const { ac, master } = pair
    if (ac.state === 'suspended') void ac.resume().catch(() => {})
    this.tone(ac, master, ac.currentTime, freq, duration, type, volume)
  }

  private tone(ac: AudioContext, master: GainNode, at: number, freq: number, duration: number, type: OscillatorType, volume: number) {
    if (this.activeVoices >= MAX_ACTIVE_VOICES) return null
    const safeFreq = Math.max(40, Math.min(8000, freq))
    const safeDur = Math.max(0.01, duration)
    let effVol = Math.min(Math.max(0.0001, volume), SINGLE_TONE_VOL_CAP)
    if (type === 'square') effVol *= 0.58
    else if (type === 'sawtooth') effVol *= 0.62
    if (safeFreq >= 900) effVol *= 0.85

    // 8 人併發同頻段節流衰減：保留短促回饋感但避免多人同時觸發炸耳
    const bucket = Math.round(safeFreq / 100)
    const nowMs = at * 1000
    const prevMs = this.recentTones.get(bucket)
    if (prevMs !== undefined && Math.abs(nowMs - prevMs) < 28) effVol *= 0.55
    this.recentTones.set(bucket, nowMs)
    if (this.recentTones.size > 32) {
      for (const [k, t] of this.recentTones) {
        if (Math.abs(nowMs - t) > 200) this.recentTones.delete(k)
      }
    }

    const osc = ac.createOscillator()
    const gain = ac.createGain()
    let filter: BiquadFilterNode | null = null
    osc.type = type
    osc.frequency.value = safeFreq
    if (safeDur >= 0.015) {
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.linearRampToValueAtTime(effVol, at + 0.004)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + safeDur)
    } else {
      gain.gain.setValueAtTime(effVol, at)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + safeDur)
    }
    if ((type === 'square' || type === 'sawtooth') && typeof ac.createBiquadFilter === 'function') {
      filter = ac.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = Math.min(2200, Math.max(700, safeFreq * 2.8))
      filter.Q.value = 0.7
      osc.connect(filter).connect(gain).connect(master)
    } else {
      osc.connect(gain).connect(master)
    }
    this.activeVoices++
    osc.start(at)
    osc.stop(at + safeDur + 0.02)
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1)
      this.rhythmSources.delete(osc)
      osc.disconnect()
      filter?.disconnect()
      gain.disconnect()
    }
    return osc
  }

  private sweptTone(fromFreq: number, toFreq: number, duration: number, type: OscillatorType, volume: number, cutoff?: number) {
    const pair = this.ctx()
    if (!pair || this.activeVoices >= MAX_ACTIVE_VOICES) return
    const { ac, master } = pair
    if (ac.state === 'suspended') void ac.resume().catch(() => {})
    const at = ac.currentTime
    const safeDur = Math.max(0.02, duration)
    let effVol = Math.min(Math.max(0.0001, volume), SINGLE_TONE_VOL_CAP)
    if (type === 'square') effVol *= 0.58
    else if (type === 'sawtooth') effVol *= 0.62
    const osc = ac.createOscillator()
    const gain = ac.createGain()
    let filter: BiquadFilterNode | null = null
    osc.type = type
    osc.frequency.setValueAtTime(Math.max(40, fromFreq), at)
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, toFreq), at + safeDur)
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.linearRampToValueAtTime(effVol, at + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + safeDur)
    if (cutoff && typeof ac.createBiquadFilter === 'function') {
      filter = ac.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = cutoff
      filter.Q.value = 0.7
      osc.connect(filter).connect(gain).connect(master)
    } else {
      osc.connect(gain).connect(master)
    }
    this.activeVoices++
    osc.start(at)
    osc.stop(at + safeDur + 0.02)
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1)
      osc.disconnect()
      filter?.disconnect()
      gain.disconnect()
    }
  }

  setRhythmTrack(tones: readonly RhythmTone[]) {
    this.clearRhythmSources()
    this.rhythmTones = [...tones].sort((a, b) => a.t - b.t)
    this.rhythmIndex = 0
  }

  updateRhythmTrack(songMs: number) {
    if (this.rhythmIndex >= this.rhythmTones.length) return
    const pair = this.ctx()
    if (!pair) return
    const { ac, master } = pair
    if (ac.state !== 'running') {
      if (ac.state === 'suspended') void ac.resume().catch(() => {})
      return
    }
    const anchor = ac.currentTime
    while (this.rhythmIndex < this.rhythmTones.length) {
      const cue = this.rhythmTones[this.rhythmIndex]
      const delta = (cue.t - songMs) * this.timeScale / 1000
      if (delta > 0.10) break
      this.rhythmIndex++
      // A stalled tab should never replay a burst of notes that already passed.
      if (delta < -0.065) continue
      const source = this.tone(ac, master, anchor + Math.max(0, delta), cue.freq, cue.dur, cue.type, cue.vol)
      if (source) this.rhythmSources.add(source)
    }
  }

  pauseRhythmTrack(songMs: number) {
    this.clearRhythmSources()
    const next = this.rhythmTones.findIndex(cue => cue.t > songMs)
    this.rhythmIndex = next < 0 ? this.rhythmTones.length : next
  }

  private clearRhythmSources() {
    for (const node of this.rhythmSources) node.stop()
    this.rhythmSources.clear()
  }

  /**
   * 合成歌聲：鋸齒波聲帶＋延遲顫音＋三個母音共振峰（a／o／e），給角色唱歌用。
   * 全部節點在 duration 後停止並斷開，close() 時隨 AudioContext 一起釋放。
   */
  sing(freq: number, duration: number, volume = 0.08, vowel: 'a' | 'o' | 'e' = 'a') {
    const pair = this.ctx()
    if (!pair || duration <= 0) return
    const { ac, master } = pair
    if (ac.state === 'suspended') void ac.resume().catch(() => {})
    const at = ac.currentTime
    const end = at + duration
    const voice = ac.createOscillator()
    voice.type = 'sawtooth'
    voice.frequency.setValueAtTime(freq * 0.985, at)
    voice.frequency.exponentialRampToValueAtTime(freq, at + Math.min(0.08, duration * 0.3))
    // 歌劇式顫音：音頭先直、約 0.25 秒後才開始抖
    const lfo = ac.createOscillator()
    lfo.frequency.value = 5.4
    const depth = ac.createGain()
    depth.gain.setValueAtTime(0, at)
    depth.gain.linearRampToValueAtTime(freq * 0.024, at + Math.min(0.3, duration * 0.6))
    lfo.connect(depth).connect(voice.frequency)
    const out = ac.createGain()
    const release = Math.min(0.14, duration * 0.3)
    out.gain.setValueAtTime(0.0001, at)
    out.gain.exponentialRampToValueAtTime(volume, at + Math.min(0.07, duration * 0.25))
    out.gain.setValueAtTime(volume, end - release)
    out.gain.exponentialRampToValueAtTime(0.0001, end)
    const FORMANTS: Record<'a' | 'o' | 'e', [number, number][]> = {
      a: [[730, 1], [1090, 0.5], [2440, 0.22]],
      o: [[500, 1], [870, 0.45], [2500, 0.16]],
      e: [[480, 1], [1750, 0.42], [2550, 0.2]],
    }
    const nodes: AudioNode[] = [voice, lfo, depth, out]
    for (const [f, g] of FORMANTS[vowel]) {
      const bp = ac.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = f
      bp.Q.value = f / 90
      const gain = ac.createGain()
      gain.gain.value = g * 3.2
      voice.connect(bp).connect(gain).connect(out)
      nodes.push(bp, gain)
    }
    out.connect(master)
    voice.start(at)
    lfo.start(at)
    voice.stop(end + 0.02)
    lfo.stop(end + 0.02)
    voice.onended = () => nodes.forEach((n) => n.disconnect())
  }

  private noiseBurst(duration: number, volume: number, highpass = 800, sweepTo?: number) {
    const pair = this.ctx()
    if (!pair) return
    const { ac, master } = pair
    if (ac.state === 'suspended') void ac.resume().catch(() => {})
    const at = ac.currentTime
    const len = Math.max(1, Math.floor(ac.sampleRate * duration))
    const buf = ac.createBuffer(1, len, ac.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len)
    const src = ac.createBufferSource()
    src.buffer = buf
    const gain = ac.createGain()
    const effVol = Math.min(volume, SINGLE_TONE_VOL_CAP)
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.linearRampToValueAtTime(effVol, at + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
    let filter: BiquadFilterNode | null = null
    if (typeof ac.createBiquadFilter === 'function') {
      filter = ac.createBiquadFilter()
      if (sweepTo) {
        filter.type = 'bandpass'
        filter.Q.value = 1.6
        filter.frequency.setValueAtTime(highpass, at)
        filter.frequency.exponentialRampToValueAtTime(sweepTo, at + duration)
      } else {
        filter.type = 'highpass'
        filter.frequency.value = highpass
      }
      src.connect(filter).connect(gain).connect(master)
    } else {
      src.connect(gain).connect(master)
    }
    src.onended = () => {
      src.disconnect()
      filter?.disconnect()
      gain.disconnect()
    }
    src.start(at)
  }

  hit() {
    this.sweptTone(230, 95, 0.085, 'triangle', 0.14)
    this.noiseBurst(0.035, 0.055, 1100)
  }
  success() {
    this.beep(587.33, 0.09, 'triangle', 0.11)
    this.beep(587.33 * 2, 0.07, 'sine', 0.035)
    this.later(() => {
      this.beep(880, 0.16, 'triangle', 0.115)
      this.beep(880 * 1.5, 0.12, 'sine', 0.035)
    }, 85)
  }
  fail() {
    this.sweptTone(280, 175, 0.18, 'sawtooth', 0.075, 920)
    this.later(() => this.sweptTone(175, 130, 0.2, 'triangle', 0.065), 75)
  }
  tick() {
    this.beep(920, 0.04, 'sine', 0.055)
  }
  whoosh() {
    this.noiseBurst(0.14, 0.085, 350, 1500)
  }

  countdown(step = 1) {
    const freq = step <= 1 ? 587.33 : 440
    this.beep(freq, 0.18, 'triangle', 0.14)
    this.beep(freq * 0.5, 0.16, 'sine', 0.07)
  }

  go() {
    this.noiseBurst(0.12, 0.14, 650, 1800)
    this.beep(523.25, 0.24, 'triangle', 0.14)
    this.beep(783.99, 0.24, 'triangle', 0.12)
    this.beep(1046.5, 0.32, 'triangle', 0.13)
  }

  score() {
    this.beep(783.99, 0.07, 'triangle', 0.11)
    this.later(() => this.beep(1174.66, 0.12, 'triangle', 0.11), 65)
  }

  finish() {
    this.beep(1174.66, 0.14, 'sine', 0.12)
    this.later(() => this.beep(1174.66, 0.14, 'sine', 0.12), 160)
    this.later(() => this.beep(1567.98, 0.34, 'sine', 0.14), 320)
  }

  victory() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5]
    const delays = [0, 110, 220, 340, 500, 620]
    const durs = [0.11, 0.11, 0.11, 0.16, 0.11, 0.44]
    notes.forEach((n, i) => {
      this.later(() => {
        this.beep(n, durs[i], 'triangle', 0.14)
        this.beep(n * 0.5, durs[i], 'sine', 0.07)
      }, delays[i])
    })
  }

  startBgm(bpm = 148, opts: { needKey?: boolean; mood?: BgmMood; volume?: number } = {}) {
    this.bgmBpm = bpm
    this.songVolumeScale = Math.max(0.1, Math.min(1.2, opts.volume ?? 1))
    this.bgmRunning = true
    this.bgmPaused = false
    if (this.bgmTimer !== null || this.songSource || this.songWaitTimer !== null) return
    this.synthFallback = false
    this.song = pickBgmTrack(Math.random, Boolean(opts.needKey), {
      bpm,
      mood: opts.mood,
      recentIds: recentBgmIds,
    })
    rememberBgm(this.song.id)
    const song = this.song
    const pair = this.ctx()
    if (!pair || typeof fetch !== 'function') {
      this.startSynthBgm()
      return
    }
    // 等歌曲載好；等太久就先放合成曲，歌曲晚到也不再切換
    this.songWaitTimer = window.setTimeout(() => {
      this.songWaitTimer = null
      if (this.bgmRunning && !this.songSource) this.startSynthBgm()
    }, BGM_WAIT_MS)
    fetchBgm(song.file)
      .then((bytes) => pair.ac.decodeAudioData(bytes.slice(0)))
      .then((buf) => {
        if (this.song !== song || this.ac !== pair.ac) return
        this.songBuffer = buf
        if (!this.bgmRunning || this.synthFallback) return
        if (this.songWaitTimer !== null) {
          window.clearTimeout(this.songWaitTimer)
          this.songWaitTimer = null
        }
        this.playSong(this.bgmPaused ? null : song.offset)
        if (this.bgmPaused) this.songPausedAt = song.offset
      })
      .catch(() => {
        if (this.song !== song) return
        if (this.songWaitTimer !== null) {
          window.clearTimeout(this.songWaitTimer)
          this.songWaitTimer = null
        }
        if (this.bgmRunning && !this.songSource) this.startSynthBgm()
      })
  }

  /** 從歌曲第 pos 秒開始循環播放（null＝只準備不播） */
  private playSong(pos: number | null) {
    const pair = this.ctx()
    if (!pair || !this.song || !this.songBuffer || pos === null) return
    const { ac, master } = pair
    if (ac.state === 'suspended') void ac.resume().catch(() => {})
    const loop = bgmLoop(this.song)
    const src = ac.createBufferSource()
    src.buffer = this.songBuffer
    src.loop = true
    src.loopStart = loop.start
    src.loopEnd = Math.min(loop.end, this.songBuffer.duration)
    src.playbackRate.value = 1 / this.timeScale
    const gain = ac.createGain()
    const targetGain = this.targetSongGain()
    gain.gain.setValueAtTime(0.0001, ac.currentTime)
    gain.gain.exponentialRampToValueAtTime(targetGain, ac.currentTime + 0.25)
    let filter: BiquadFilterNode | null = null
    if (typeof ac.createBiquadFilter === 'function') {
      filter = ac.createBiquadFilter()
      filter.type = 'highshelf'
      filter.frequency.value = 5500
      filter.gain.value = this.song.bright ? -3.0 : -1.5
      src.connect(filter).connect(gain).connect(master)
    } else {
      src.connect(gain).connect(master)
    }
    src.start(ac.currentTime, pos)
    this.songSource = src
    this.songGain = gain
    this.songFilter = filter
    this.songT0 = ac.currentTime
    this.songPos0 = pos
  }

  private targetSongGain() {
    if (!this.song) return Math.max(0.0001, BGM_VOLUME * this.bgmDuck)
    return Math.max(0.0001, Math.min(0.6, BGM_VOLUME * this.song.gain * this.songVolumeScale) * this.bgmDuck)
  }

  /** 歌曲目前播到的秒數（已換算循環） */
  private songPosition(): number | null {
    if (!this.song || !this.ac) return null
    if (this.songPausedAt !== null) return this.songPausedAt
    if (!this.songSource) return null
    const loop = bgmLoop(this.song)
    let p = this.songPos0 + (this.ac.currentTime - this.songT0) / this.timeScale
    if (p > loop.end) p = loop.start + ((p - loop.start) % (loop.end - loop.start))
    return p
  }

  bgmBeat() {
    if (!this.bgmRunning) return null
    const pos = this.songPosition()
    if (pos !== null && this.song) return { bpm: this.song.bpm, beat: ((pos - this.song.offset) * this.song.bpm) / 60, major: this.song.major }
    if (this.bgmTimer !== null) return { bpm: this.bgmBpm, beat: this.bgmStep / 2, major: 0 }
    return null
  }

  setBgmDuck(factor: number, rampSec = 0.15) {
    const clamped = Math.min(1, Math.max(0, Number.isFinite(factor) ? factor : 1))
    this.bgmDuck = clamped
    if (!this.songGain || !this.ac) return
    const at = this.ac.currentTime
    const target = this.targetSongGain()
    this.songGain.gain.cancelScheduledValues(at)
    this.songGain.gain.setTargetAtTime(target, at, Math.max(0.015, rampSec / 3))
  }

  getOutputNode(): { ac: AudioContext; destination: GainNode } | null {
    const pair = this.ctx()
    if (!pair) return null
    return { ac: pair.ac, destination: pair.master }
  }

  private stopSong() {
    const src = this.songSource
    const gain = this.songGain
    const filter = this.songFilter
    this.songSource = null
    this.songGain = null
    this.songFilter = null
    if (!src || !gain || !this.ac) return
    const at = this.ac.currentTime
    gain.gain.cancelScheduledValues(at)
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), at)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.12)
    try {
      src.stop(at + 0.14)
    } catch {
      /* already stopped */
    }
    src.onended = () => {
      src.disconnect()
      filter?.disconnect()
      gain.disconnect()
    }
  }

  /** 原創合成曲（歌曲載不到時的備援） */
  private startSynthBgm() {
    this.synthFallback = true
    if (this.bgmTimer !== null) return
    const stepMs = Math.round((60 / this.bgmBpm / 2) * 1000 * this.timeScale)
    const playStep = () => {
      if (!this.bgmRunning || this.bgmPaused) return
      const idx = this.bgmStep % BGM_MELODY.length
      const mel = BGM_MELODY[idx]
      const bass = BGM_BASS[idx]
      const scale = this.songVolumeScale * this.bgmDuck
      if (scale > 0.01) {
        if (mel > 0) this.beep(mel, 0.11, 'triangle', 0.045 * scale)
        if (bass > 0) this.beep(bass, 0.14, 'sine', 0.055 * scale)
        if (idx % 4 === 0) this.beep(95, 0.05, 'sine', 0.06 * scale)
        else if (idx % 4 === 2) this.noiseBurst(0.035, 0.032 * scale, 2400)
      }
      this.bgmStep++
    }
    playStep()
    this.bgmTimer = window.setInterval(playStep, stepMs)
  }

  pauseBgm() {
    this.bgmPaused = true
    if (this.songSource) {
      this.songPausedAt = this.songPosition()
      this.stopSong()
    }
  }

  resumeBgm() {
    this.bgmPaused = false
    if (this.bgmRunning && this.songPausedAt !== null && !this.songSource) {
      const pos = this.songPausedAt
      this.songPausedAt = null
      this.playSong(pos)
    }
  }

  stopBgm() {
    this.bgmRunning = false
    this.bgmPaused = false
    this.bgmDuck = 1
    this.songPausedAt = null
    this.stopSong()
    if (this.songWaitTimer !== null) {
      window.clearTimeout(this.songWaitTimer)
      this.songWaitTimer = null
    }
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer)
      this.bgmTimer = null
    }
  }

  close() {
    this.stopBgm()
    this.timers.forEach((id) => window.clearTimeout(id))
    this.timers.clear()
    this.unsub()
    const ac = this.ac
    this.ac = null
    this.master = null
    if (ac && ac.state !== 'closed') void ac.close().catch(() => {})
  }
}
