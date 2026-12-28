import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  RHYTHM_OFFSET_STORAGE_KEY,
  clampRhythmOffset,
  computeCalibrationOffset,
  fitCalibrationCardName,
  loadSavedRhythmOffset,
  nearestBeatDeltaMs,
  resolveCalibrationMode,
  saveRhythmOffset,
  storageKeyForMode,
} from './rhythm-calibration'
import { GameRuntime } from './runtime'
import { RhythmMusic } from './rhythm-music'
import { serverClock } from './clock'
import type { GameContext, MiniGame, PlayerInput, ResolvedGame } from './types'

afterEach(() => {
  vi.restoreAllMocks()
  window.localStorage.removeItem(RHYTHM_OFFSET_STORAGE_KEY)
  for (const mode of ['swing', 'thrust', 'swipe', 'action'] as const) {
    window.localStorage.removeItem(storageKeyForMode(mode))
  }
})

describe('rhythm calibration math & persistence', () => {
  it('computes signed delta to nearest beat and rejects outliers in 5-tap median', () => {
    // 500ms per beat, beats at 500, 1000, 1500, 2000, 2500
    expect(nearestBeatDeltaMs(580, 0, 500)).toBe(80)
    expect(nearestBeatDeltaMs(960, 0, 500)).toBe(-40)
    // Outlier 380ms is trimmed; median of [76, 82, 85] -> 82 -> rounded to 80
    expect(computeCalibrationOffset([76, 82, 380, 85, -120])).toBe(80)
    expect(computeCalibrationOffset([-58, -62, -60, -59, -61])).toBe(-60)
    expect(clampRhythmOffset(999)).toBe(350)
    expect(clampRhythmOffset(-999)).toBe(-350)
  })

  it('persists and loads saved rhythm offset per input mode in localStorage', () => {
    expect(loadSavedRhythmOffset('tap')).toBeNull()
    expect(saveRhythmOffset(73, 'tap')).toBe(75)
    expect(saveRhythmOffset(118, 'swing')).toBe(120)
    expect(loadSavedRhythmOffset('tap')).toBe(75)
    expect(loadSavedRhythmOffset('swing')).toBe(120)
    expect(loadSavedRhythmOffset('swipe')).toBeNull()

    expect(resolveCalibrationMode({ type: 'swing', swingDirection: 'any' }).mode).toBe('swing')
    expect(resolveCalibrationMode({ type: 'swing', swingDirection: 'forward' }).mode).toBe('thrust')
    expect(resolveCalibrationMode({ type: 'multi-button', swipeRepeatMs: 180 }).mode).toBe('swipe')
    expect(resolveCalibrationMode({ type: 'joystick', actionButton: '抽布' }).mode).toBe('action')
    expect(resolveCalibrationMode({ type: 'rhythm', lanes: 2 }).mode).toBe('tap')
  })

  it('fits long calibration card names within card inner width without clipping', () => {
    const measure = (s: string, size: number) => [...s].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 1 : 0.6) * size, 0)
    const shortRes = fitCalibrationCardName('🐱 小晴', 178, measure)
    expect(shortRes).toEqual({ text: '🐱 小晴', size: 22 })

    const longName = '✨ 星光閃耀的藍綠髮少年A'
    const twoP = fitCalibrationCardName(longName, 312, measure)
    expect(measure(twoP.text, twoP.size)).toBeLessThanOrEqual(312)
    expect(twoP.text).toBe(longName)

    const eightP = fitCalibrationCardName(longName, 178, measure)
    expect(measure(eightP.text, eightP.size)).toBeLessThanOrEqual(178)
    expect(eightP.size).toBe(18)
    expect(eightP.text.endsWith('…')).toBe(true)
  })
})

describe('GameRuntime unified rhythm calibration', () => {
  it('runs pre-start calibration for rhythm games and compensates ctx.inputTime by player offset', async () => {
    const wall = vi.spyOn(serverClock, 'now').mockReturnValue(100_000)
    let perfNow = 0
    vi.spyOn(performance, 'now').mockImplementation(() => perfNow)

    const fakeMusic = {
      bpm: 120,
      beats: [0.5, 1, 1.5, 2],
      track: { id: 'N01', file: 'custom/01-neon-party.mp3', bpm: 120, offset: 0, duration: 40, beats: [0.5, 1, 1.5, 2] },
      unlock: vi.fn().mockResolvedValue(true),
      metronome: vi.fn().mockReturnValue(true),
      stopMetronome: vi.fn(),
      start: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      stop: vi.fn(),
      close: vi.fn(),
      position: vi.fn().mockReturnValue(1),
      transportSeconds: vi.fn().mockReturnValue(1),
      addGuide: vi.fn(),
      useSilentClock: vi.fn(),
    } as unknown as RhythmMusic
    vi.spyOn(RhythmMusic, 'load').mockResolvedValue(fakeMusic)

    let ctxRef!: GameContext
    const started = vi.fn()
    const def = {
      gameId: '034-conductor',
      instructions: [],
      thumbnail: '🎼',
      controller: { type: 'swing' },
      scoring: {},
      meta: { duration: 40 } as any,
      create: (ctx: GameContext): MiniGame => {
        ctxRef = ctx
        return {
          initialize: () => {},
          start: started,
          onPlayerInput: () => {},
          update: () => {},
          pause: () => {},
          resume: () => {},
          onPlayerDisconnected: () => {},
          getResult: () => null,
          destroy: () => {},
        }
      },
    } as unknown as ResolvedGame

    const frames: FrameRequestCallback[] = []
    const sendToPlayers = vi.fn()
    const stage = document.createElement('div')
    const rt = new GameRuntime({
      game: def,
      roundId: 'round-cal-1',
      practice: false,
      players: [{ id: 'p1', name: 'A', avatar: '', color: 'red', hex: '#f00', character: 'cat', emoji: '🐱' }],
      stage,
      sendToPlayers,
      onResult: vi.fn(),
      raf: (cb) => {
        frames.push(cb)
        return frames.length
      },
      caf: () => {},
    })

    try {
      await rt.init()
      rt.start()
      // Wait for unlock microtask to start calibration
      await new Promise((r) => setTimeout(r, 0))

      expect(started).not.toHaveBeenCalled()
      expect(sendToPlayers).toHaveBeenCalledWith(
        expect.objectContaining({
          rhythmCalibrate: expect.objectContaining({ round: 'round-cal-1', bpm: 120 }),
          locked: false,
        }),
      )

      const clicks = Array.from({ length: 19 }, (_, i) => (i + 1) * 500)
      expect(fakeMusic.metronome).toHaveBeenCalledWith(clicks)
      rt.pause()
      expect(fakeMusic.stopMetronome).toHaveBeenCalledTimes(1)
      rt.resume()
      expect(fakeMusic.metronome).toHaveBeenCalledTimes(2)
      expect(fakeMusic.metronome).toHaveBeenLastCalledWith(clicks)

      // Player finishes calibration with +80ms offset
      const calDone: PlayerInput = {
        playerId: 'p1',
        gameId: '034-conductor',
        roundId: 'round-cal-1',
        sequenceNumber: 1,
        timestamp: 100_500,
        serverTs: 100_500,
        inputType: 'rhythm-cal-done',
        continuous: false,
        inputData: { offsetMs: 80 },
      }
      rt.input(calDone)

      // Advance calibration RAF past 550ms ready hold
      perfNow = 100
      frames.shift()?.(perfNow)
      perfNow = 700
      frames.shift()?.(perfNow)
      await new Promise((r) => setTimeout(r, 0))

      expect(started).toHaveBeenCalledTimes(1)
      expect(fakeMusic.stopMetronome).toHaveBeenCalledTimes(2)
      expect(sendToPlayers).toHaveBeenCalledWith({ rhythmCalibrate: null, locked: false })
      expect(sendToPlayers).toHaveBeenCalledWith(
        expect.objectContaining({ rhythmClock: expect.objectContaining({ offsetMs: 80 }) }),
        ['p1'],
      )

      // Verify inputTime subtracts player's +80ms offset
      wall.mockReturnValue(101_080)
      const gameTap: PlayerInput = {
        playerId: 'p1',
        gameId: '034-conductor',
        roundId: 'round-cal-1',
        sequenceNumber: 2,
        timestamp: 101_080,
        serverTs: 101_080,
        inputType: 'press',
        continuous: false,
        inputData: {},
      }
      // musicEpoch=100_000, rhythmSeconds=1s (1000ms), offsetMs=80 -> 100_000 + 1000 - 0 - 80 = 100_920
      expect(ctxRef.inputTime(gameTap)).toBe(100_920)
    } finally {
      rt.destroy()
    }
  })
})
