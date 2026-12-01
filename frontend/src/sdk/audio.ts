import type { GameAudio } from './types'

/** Web Audio 合成音效：不打包任何音檔。close() 釋放 AudioContext */
export class SynthAudio implements GameAudio {
  private ac: AudioContext | null = null

  private ctx(): AudioContext | null {
    if (this.ac) return this.ac
    const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext
    if (!Ctor) return null
    try {
      this.ac = new Ctor()
    } catch {
      return null
    }
    return this.ac
  }

  beep(freq: number, duration = 0.12, type: OscillatorType = 'square', volume = 0.08) {
    const ac = this.ctx()
    if (!ac) return
    if (ac.state === 'suspended') void ac.resume().catch(() => {})
    const osc = ac.createOscillator()
    const gain = ac.createGain()
    osc.type = type
    osc.frequency.value = freq
    gain.gain.setValueAtTime(volume, ac.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration)
    osc.connect(gain).connect(ac.destination)
    osc.start()
    osc.stop(ac.currentTime + duration + 0.02)
  }

  hit() {
    this.beep(180, 0.08, 'square', 0.1)
  }
  success() {
    this.beep(660, 0.1, 'triangle', 0.1)
    setTimeout(() => this.beep(990, 0.16, 'triangle', 0.1), 90)
  }
  fail() {
    this.beep(200, 0.25, 'sawtooth', 0.07)
  }
  tick() {
    this.beep(880, 0.05, 'sine', 0.06)
  }
  whoosh() {
    this.beep(420, 0.12, 'triangle', 0.05)
  }

  close() {
    const ac = this.ac
    this.ac = null
    if (ac && ac.state !== 'closed') void ac.close().catch(() => {})
  }
}
