import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_LOBBY_FRAME_INTERVAL_MS,
  MAX_LOBBY_FRAME_INTERVAL_MS,
  PREVIEW_MAX_STEP_SEC,
  SOFTWARE_LOBBY_FRAME_INTERVAL_MS,
  SOFTWARE_PREVIEW_FRAME_INTERVAL_MS,
  advancePreviewPhase,
  computeAdaptiveFrameIntervalMs,
  detectSoftwareRenderer,
  isSoftwareRenderer,
  resetSoftwareRendererCacheForTest,
  resolveAwardStageSettings,
  resolveLobbyPixelRatio,
} from './lobby-frame-pacing'

describe('lobby-frame-pacing', () => {
  afterEach(() => {
    resetSoftwareRendererCacheForTest()
  })

  it('advances preview turntable phase identically at 60 FPS and 2 FPS over 5 seconds', () => {
    const periodSec = 7
    let phase60 = 0
    for (let i = 0; i < 300; i++) {
      phase60 = advancePreviewPhase(phase60, 1 / 60, periodSec)
    }
    let phase2 = 0
    for (let i = 0; i < 10; i++) {
      phase2 = advancePreviewPhase(phase2, 0.5, periodSec)
    }

    expect(phase2).toBeCloseTo(phase60, 6)
    const angleDeg = (Math.sin(phase2) * Math.PI) / 4 * (180 / Math.PI)
    expect(angleDeg).toBeLessThan(-8)
  })

  it('caps oversized frame deltas and ignores non-positive or invalid values', () => {
    const periodSec = 7
    const capped = advancePreviewPhase(0, 5, periodSec)
    const expected = (PREVIEW_MAX_STEP_SEC * Math.PI * 2) / periodSec
    expect(capped).toBeCloseTo(expected, 6)

    expect(advancePreviewPhase(1.2, 0, periodSec)).toBe(1.2)
    expect(advancePreviewPhase(1.2, -0.5, periodSec)).toBe(1.2)
    expect(advancePreviewPhase(1.2, Number.NaN, periodSec)).toBe(1.2)
    expect(advancePreviewPhase(1.2, 0.1, 0)).toBe(1.2)
    expect(advancePreviewPhase(1.2, 0.1, Number.NaN)).toBe(1.2)
  })

  it('detects software renderers without flagging hardware GPUs', () => {
    expect(isSoftwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)')).toBe(true)
    expect(isSoftwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true)
    expect(isSoftwareRenderer('Microsoft Basic Render Driver')).toBe(true)
    expect(isSoftwareRenderer('Software Rasterizer')).toBe(true)
    expect(isSoftwareRenderer('Apple M2')).toBe(false)
    expect(isSoftwareRenderer('NVIDIA GeForce RTX 4080')).toBe(false)
    expect(isSoftwareRenderer('Intel Iris Xe Graphics')).toBe(false)
    expect(isSoftwareRenderer(null)).toBe(false)
    expect(isSoftwareRenderer(undefined)).toBe(false)
  })

  it('computes adaptive frame intervals for hardware and software rendering', () => {
    expect(computeAdaptiveFrameIntervalMs(8, false)).toBe(DEFAULT_LOBBY_FRAME_INTERVAL_MS)
    expect(computeAdaptiveFrameIntervalMs(18, false)).toBe(DEFAULT_LOBBY_FRAME_INTERVAL_MS)
    expect(computeAdaptiveFrameIntervalMs(8, true)).toBe(SOFTWARE_LOBBY_FRAME_INTERVAL_MS)
    expect(computeAdaptiveFrameIntervalMs(8, true, true)).toBe(SOFTWARE_PREVIEW_FRAME_INTERVAL_MS)
    expect(computeAdaptiveFrameIntervalMs(90, false)).toBe(225)
    expect(computeAdaptiveFrameIntervalMs(40, true)).toBe(SOFTWARE_LOBBY_FRAME_INTERVAL_MS)
    expect(computeAdaptiveFrameIntervalMs(60, true, true)).toBe(150)
    expect(computeAdaptiveFrameIntervalMs(300, true)).toBe(MAX_LOBBY_FRAME_INTERVAL_MS)
    expect(computeAdaptiveFrameIntervalMs(-10, false)).toBe(DEFAULT_LOBBY_FRAME_INTERVAL_MS)
  })

  it('resolves lobby pixel ratio appropriately for hardware and software renderers', () => {
    expect(resolveLobbyPixelRatio(2, true)).toBe(0.5)
    expect(resolveLobbyPixelRatio(1, true)).toBe(0.5)
    expect(resolveLobbyPixelRatio(2, true, true)).toBe(0.75)
    expect(resolveLobbyPixelRatio(1, true, true)).toBe(0.75)
    expect(resolveLobbyPixelRatio(2, false)).toBe(1.25)
    expect(resolveLobbyPixelRatio(1.1, false)).toBe(1.1)
    expect(resolveLobbyPixelRatio(0.5, false)).toBe(1)
    expect(resolveLobbyPixelRatio(Number.NaN, false)).toBe(1)
  })

  it('safely returns false from detectSoftwareRenderer when WebGL is unavailable', () => {
    expect(detectSoftwareRenderer()).toBe(false)
  })

  it('keeps original GrandAwardStage quality on hardware GPUs in auto and medium/high/ultra modes', () => {
    const lowProfile = { maxDpr: 1, particleScale: 0.45 }
    for (const mode of ['auto', 'medium', 'high', 'ultra'] as const) {
      expect(resolveAwardStageSettings(false, mode, 2, lowProfile)).toEqual({
        antialias: true,
        pixelRatio: 2,
        shadows: true,
        shadowMapSize: 1024,
        particleScale: 1,
        deferInitMs: 0,
        adaptivePacing: false,
      })
    }
    expect(resolveAwardStageSettings(false, 'auto', 3, lowProfile).pixelRatio).toBe(2)
    expect(resolveAwardStageSettings(false, 'auto', 1.25, lowProfile).pixelRatio).toBe(1.25)
  })

  it('downgrades GrandAwardStage only when user manually chooses low quality on hardware GPU', () => {
    const lowProfile = { maxDpr: 1, particleScale: 0.45 }
    expect(resolveAwardStageSettings(false, 'low', 2, lowProfile)).toEqual({
      antialias: false,
      pixelRatio: 1,
      shadows: false,
      shadowMapSize: 0,
      particleScale: 0.45,
      deferInitMs: 0,
      adaptivePacing: false,
    })
  })

  it('throttles and defers GrandAwardStage on software renderers regardless of quality mode', () => {
    const lowProfile = { maxDpr: 1, particleScale: 0.45 }
    expect(resolveAwardStageSettings(true, 'auto', 2, lowProfile)).toEqual({
      antialias: false,
      pixelRatio: 0.5,
      shadows: false,
      shadowMapSize: 0,
      particleScale: 0.3,
      deferInitMs: 350,
      adaptivePacing: true,
    })
  })
})
