import { afterEach, describe, expect, it, vi } from 'vitest'
import { SynthAudio } from './audio'

interface RecordedOsc {
  type: OscillatorType
  freq: number
  peak: number
  rampAt: number
  filtered: boolean
  filterType?: BiquadFilterType
  filterFreq?: number
}

function makeFakeAudioContext(opts: { withCompressor?: boolean; withFilter?: boolean } = {}) {
  const { withCompressor = true, withFilter = true } = opts
  const oscs: RecordedOsc[] = []
  const filters: Array<{ type: BiquadFilterType; freq: number; gain: number }> = []
  let compressorCreated = 0
  let compressorThreshold = 0
  let closed = false

  function makeParam(initial = 0) {
    let val = initial
    const calls: Array<{ kind: string; v: number; t: number }> = []
    return {
      calls,
      get value() { return val },
      set value(v: number) { val = v },
      setValueAtTime(v: number, t: number) { val = v; calls.push({ kind: 'set', v, t }) },
      linearRampToValueAtTime(v: number, t: number) { val = v; calls.push({ kind: 'lin', v, t }) },
      exponentialRampToValueAtTime(v: number, t: number) { val = v; calls.push({ kind: 'exp', v, t }) },
      setTargetAtTime(v: number, t: number) { val = v; calls.push({ kind: 'target', v, t }) },
      cancelScheduledValues() {},
    }
  }

  class FakeAudioContext {
    currentTime = 1.0
    sampleRate = 48000
    state: AudioContextState = 'running'
    destination = { kind: 'dest' }
    resume = vi.fn(() => Promise.resolve())
    close = vi.fn(() => { closed = true; this.state = 'closed'; return Promise.resolve() })
    decodeAudioData = vi.fn(async () => ({ duration: 40 }))
    createDynamicsCompressor?: () => unknown
    createBiquadFilter?: () => unknown
    constructor() {
      if (withCompressor) {
        this.createDynamicsCompressor = () => {
          compressorCreated++
          const comp = {
            threshold: makeParam(0),
            knee: makeParam(0),
            ratio: makeParam(1),
            attack: makeParam(0),
            release: makeParam(0),
            connect(dest: unknown) { return dest },
            disconnect: vi.fn(),
          }
          Object.defineProperty(comp.threshold, 'value', {
            get: () => compressorThreshold,
            set: (v: number) => { compressorThreshold = v },
          })
          return comp
        }
      }
      if (withFilter) {
        this.createBiquadFilter = () => {
          const f = {
            kind: 'filter',
            type: 'lowpass' as BiquadFilterType,
            frequency: makeParam(1000),
            Q: makeParam(1),
            gain: makeParam(0),
            get freq() { return f.frequency.value },
            connect(dest: unknown) { return dest },
            disconnect: vi.fn(),
          }
          filters.push({
            get type() { return f.type },
            get freq() { return f.frequency.value },
            get gain() { return f.gain.value },
          })
          return f
        }
      }
    }
    createGain() {
      const node = {
        gain: makeParam(1),
        connectedTo: null as unknown,
        connect(dest: unknown) { node.connectedTo = dest; return dest },
        disconnect: vi.fn(),
      }
      return node
    }
    createOscillator() {
      const rec: RecordedOsc = { type: 'sine', freq: 440, peak: 0, rampAt: -1, filtered: false }
      let lastGain: ReturnType<FakeAudioContext['createGain']> | null = null
      let lastFilter: { type: BiquadFilterType; freq: number; gain: number } | null = null
      const osc = {
        get type() { return rec.type },
        set type(v: OscillatorType) { rec.type = v },
        frequency: makeParam(440),
        onended: null as null | (() => void),
        connect(dest: unknown) {
          if (dest && typeof dest === 'object' && 'kind' in dest && (dest as { kind: string }).kind === 'filter') {
            rec.filtered = true
            lastFilter = dest as unknown as { type: BiquadFilterType; freq: number; gain: number }
            rec.filterType = lastFilter.type
            rec.filterFreq = lastFilter.freq
            const filterNode = dest as unknown as { connect: (next: unknown) => unknown }
            const origFilterConnect = filterNode.connect.bind(filterNode)
            filterNode.connect = (next: unknown) => {
              if (next && typeof next === 'object' && 'gain' in next && !('kind' in next)) {
                lastGain = next as ReturnType<FakeAudioContext['createGain']>
              }
              return origFilterConnect(next)
            }
            return filterNode
          }
          if (dest && typeof dest === 'object' && 'gain' in dest && !('kind' in dest)) {
            lastGain = dest as ReturnType<FakeAudioContext['createGain']>
          }
          return dest
        },
        start() {
          rec.freq = osc.frequency.value
          if (lastGain) {
            const lin = lastGain.gain.calls.find((c) => c.kind === 'lin')
            if (lin) { rec.peak = lin.v; rec.rampAt = lin.t }
          }
          oscs.push(rec)
        },
        stop: vi.fn(),
        disconnect: vi.fn(),
      }
      return osc
    }
    createBuffer(_ch: number, len: number, sr: number) {
      const data = new Float32Array(len)
      return { duration: len / sr, getChannelData: () => data }
    }
    createBufferSource() {
      return {
        buffer: null as unknown,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        playbackRate: makeParam(1),
        onended: null as null | (() => void),
        connect(dest: unknown) { return dest },
        start: vi.fn(),
        stop: vi.fn(),
        disconnect: vi.fn(),
      }
    }
  }

  return {
    FakeAudioContext,
    oscs,
    filters,
    stats: () => ({ compressorCreated, compressorThreshold, closed }),
  }
}

describe('SynthAudio 抗刺耳、防削波與情緒 BGM', () => {
  const origAC = (window as unknown as Record<string, unknown>).AudioContext
  const origWebkit = (window as unknown as Record<string, unknown>).webkitAudioContext

  afterEach(() => {
    ;(window as unknown as Record<string, unknown>).AudioContext = origAC
    ;(window as unknown as Record<string, unknown>).webkitAudioContext = origWebkit
    vi.restoreAllMocks()
  })

  it('預設波形為 triangle，且裸 square/sawtooth 自動低通濾波與壓平能量，附 4ms 起音包絡', () => {
    const fake = makeFakeAudioContext()
    ;(window as unknown as Record<string, unknown>).AudioContext = fake.FakeAudioContext
    const audio = new SynthAudio()

    audio.beep(520, 0.1)
    audio.beep(1320, 0.12, 'square', 0.35)
    audio.beep(880, 0.12, 'sawtooth', 0.35)

    expect(fake.stats().compressorCreated).toBe(1)
    expect(fake.oscs).toHaveLength(3)
    expect(fake.oscs[0].type).toBe('triangle')
    expect(fake.oscs[0].rampAt).toBeCloseTo(1.004, 4)

    expect(fake.oscs[1].filtered).toBe(true)
    expect(fake.oscs[1].filterType).toBe('lowpass')
    expect(fake.oscs[1].filterFreq).toBeLessThanOrEqual(2200)
    expect(fake.oscs[1].peak).toBeLessThan(0.12)

    expect(fake.oscs[2].filtered).toBe(true)
    expect(fake.oscs[2].peak).toBeLessThan(0.14)

    audio.close()
    expect(fake.stats().closed).toBe(true)
  })

  it('缺乏 Compressor / BiquadFilter 之精簡 AudioContext 仍可正常運作不拋錯', () => {
    const fake = makeFakeAudioContext({ withCompressor: false, withFilter: false })
    ;(window as unknown as Record<string, unknown>).AudioContext = fake.FakeAudioContext
    const audio = new SynthAudio()

    expect(() => {
      audio.beep(660, 0.1, 'square', 0.25)
      audio.hit()
      audio.fail()
      audio.whoosh()
      audio.success()
      audio.score()
      audio.tick()
      audio.countdown(1)
      audio.go()
      audio.finish()
      audio.victory()
      audio.close()
    }).not.toThrow()
    expect(fake.stats().closed).toBe(true)
  })

  it('8 人同時觸發同頻段會啟動併發節流衰減', () => {
    const fake = makeFakeAudioContext()
    ;(window as unknown as Record<string, unknown>).AudioContext = fake.FakeAudioContext
    const audio = new SynthAudio()

    for (let i = 0; i < 8; i++) audio.beep(520, 0.12, 'triangle', 0.18)
    expect(fake.oscs).toHaveLength(8)
    expect(fake.oscs[0].peak).toBeCloseTo(0.18, 4)
    expect(fake.oscs[1].peak).toBeLessThan(fake.oscs[0].peak)

    audio.close()
  })

  it('startBgm 支援 mood 與 volume 選項，且 pauseBgm/resumeBgm/stopBgm 可安全呼叫', async () => {
    const fake = makeFakeAudioContext()
    ;(window as unknown as Record<string, unknown>).AudioContext = fake.FakeAudioContext
    const audio = new SynthAudio()
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })))

    audio.startBgm(112, { mood: 'chill', volume: 0.44 })
    await Promise.resolve()
    await Promise.resolve()
    expect(() => {
      audio.pauseBgm()
      audio.resumeBgm()
      audio.stopBgm()
      audio.close()
    }).not.toThrow()
    vi.unstubAllGlobals()
  })

  it('保留 setBgmDuck 與 getOutputNode 給 298 真人歌聲，且限幅門檻設於透明保護值 -6 dB', async () => {
    const fake = makeFakeAudioContext()
    ;(window as unknown as Record<string, unknown>).AudioContext = fake.FakeAudioContext
    const audio = new SynthAudio()
    const out = audio.getOutputNode()
    expect(out).not.toBeNull()
    expect(fake.stats().compressorThreshold).toBe(-6)

    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })))
    audio.startBgm(112, { mood: 'chill', volume: 0.5 })
    await Promise.resolve()
    await Promise.resolve()
    expect(() => audio.setBgmDuck(0.06, 0.12)).not.toThrow()
    expect(() => audio.setBgmDuck(1, 0.15)).not.toThrow()
    audio.stopBgm()
    audio.close()
    vi.unstubAllGlobals()
  })
})
