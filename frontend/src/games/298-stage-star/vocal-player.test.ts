import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameAudio } from '@/sdk/types'
import { VOCAL_TRACKS } from './vocal-catalog'
import { StageVocalPlayer, __clearVocalCacheForTest } from './vocal-player'

function makeParam(initial = 1) {
  return {
    value: initial,
    lastTarget: initial,
    setValueAtTime(v: number) {
      this.value = v
    },
    setTargetAtTime(v: number) {
      this.value = v
      this.lastTarget = v
    },
    linearRampToValueAtTime(v: number) {
      this.value = v
    },
    cancelScheduledValues() {},
  }
}

function makeFakeAudio() {
  const sources: Array<{
    loop: boolean
    playbackRate: ReturnType<typeof makeParam>
    started: boolean
    stopped: boolean
    disconnected: boolean
    onended: (() => void) | null
  }> = []
  const duckCalls: Array<{ factor: number; rampSec?: number }> = []
  const destination = {} as GainNode
  const ac = {
    currentTime: 0,
    state: 'running',
    resume: vi.fn(() => Promise.resolve()),
    decodeAudioData: vi.fn(async () => ({ duration: 18 }) as AudioBuffer),
    createBufferSource() {
      const s = {
        buffer: null as AudioBuffer | null,
        loop: false,
        playbackRate: makeParam(1),
        started: false,
        stopped: false,
        disconnected: false,
        onended: null as (() => void) | null,
        connect() {
          return this
        },
        disconnect() {
          this.disconnected = true
        },
        start() {
          this.started = true
        },
        stop() {
          this.stopped = true
          this.onended?.()
        },
      }
      sources.push(s)
      return s as unknown as AudioBufferSourceNode
    },
    createBiquadFilter() {
      return {
        type: 'lowshelf',
        frequency: makeParam(200),
        Q: makeParam(1),
        gain: makeParam(0),
        connect() {
          return this
        },
        disconnect() {},
      } as unknown as BiquadFilterNode
    },
    createGain() {
      return {
        gain: makeParam(1),
        connect() {
          return this
        },
        disconnect() {},
      } as unknown as GainNode
    },
  } as unknown as AudioContext

  const audio: GameAudio = {
    beep() {}, hit() {}, success() {}, fail() {}, tick() {}, whoosh() {},
    countdown() {}, go() {}, score() {}, finish() {}, victory() {},
    startBgm() {}, stopBgm() {}, pauseBgm() {}, resumeBgm() {},
    setBgmDuck(factor, rampSec) {
      duckCalls.push({ factor, rampSec })
    },
    getOutputNode() {
      return { ac, destination }
    },
  }
  return { audio, sources, duckCalls }
}

const flush = () => new Promise((r) => setTimeout(r, 0))

describe('298 StageVocalPlayer', () => {
  beforeEach(() => {
    __clearVocalCacheForTest()
  })

  it('預載成功後開唱閃避 BGM、換人淡出舊聲接唱新聲、停唱恢復 BGM', async () => {
    const { audio, sources, duckCalls } = makeFakeAudio()
    const vp = new StageVocalPlayer(audio, 1, async () => new ArrayBuffer(16))
    vp.preload([VOCAL_TRACKS[0], VOCAL_TRACKS[1]])
    await flush()
    await flush()

    expect(vp.sync({ playerId: 'p1', track: VOCAL_TRACKS[0], big: false, small: false, paused: false, active: true, now: 1 })).toBe('real')
    expect(sources.length).toBe(1)
    expect(sources[0].loop).toBe(true)
    expect(duckCalls.at(-1)?.factor).toBeCloseTo(0.06, 2)

    // 魔王變聲：0.84x 低沉
    vp.sync({ playerId: 'p1', track: VOCAL_TRACKS[0], big: true, small: false, paused: false, active: true, now: 2 })
    expect(sources[0].playbackRate.lastTarget).toBeCloseTo(0.84, 2)

    // 變小：1.24x 清亮
    vp.sync({ playerId: 'p1', track: VOCAL_TRACKS[0], big: false, small: true, paused: false, active: true, now: 3 })
    expect(sources[0].playbackRate.lastTarget).toBeCloseTo(1.24, 2)

    // 換人搶燈：停舊音軌、開新音軌
    vp.sync({ playerId: 'p2', track: VOCAL_TRACKS[1], big: false, small: false, paused: false, active: true, now: 4 })
    expect(sources.length).toBe(2)
    expect(sources[0].stopped).toBe(true)
    expect(sources[0].disconnected).toBe(true)

    // 掉下舞台停唱並恢復 BGM
    expect(vp.sync({ playerId: null, track: null, big: false, small: false, paused: false, active: false, now: 5 })).toBe('idle')
    expect(sources[1].stopped).toBe(true)
    expect(duckCalls.at(-1)?.factor).toBe(1)
    expect(vp.getLevel()).toBe(0)

    vp.dispose()
  })

  it('預載失敗不丟例外並回報 fallback 狀態，不誤閃避 BGM', async () => {
    const { audio, duckCalls } = makeFakeAudio()
    const vp = new StageVocalPlayer(audio, 1, async () => {
      throw new Error('network error')
    })
    vp.preload([VOCAL_TRACKS[0]])
    await flush()
    await flush()

    expect(vp.status().failedCount).toBe(1)
    expect(vp.sync({ playerId: 'p1', track: VOCAL_TRACKS[0], big: false, small: false, paused: false, active: true, now: 1 })).toBe('fallback')
    expect(duckCalls.length).toBe(0)
    vp.dispose()
  })
})
