export const PREVIEW_MAX_STEP_SEC = 0.6
export const DEFAULT_LOBBY_FRAME_INTERVAL_MS = 30
export const SOFTWARE_PREVIEW_FRAME_INTERVAL_MS = 120
export const SOFTWARE_LOBBY_FRAME_INTERVAL_MS = 220
export const MAX_LOBBY_FRAME_INTERVAL_MS = 400

const SOFTWARE_RENDERER_PATTERN = /swiftshader|llvmpipe|softpipe|mesa offscreen|software|basic render driver/i

let cachedSoftwareRenderer: boolean | null = null

export function resetSoftwareRendererCacheForTest(): void {
  cachedSoftwareRenderer = null
}

export function detectSoftwareRenderer(): boolean {
  if (cachedSoftwareRenderer !== null) return cachedSoftwareRenderer
  if (typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
    if (!gl) return false
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    const rendererName = String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '')
    cachedSoftwareRenderer = isSoftwareRenderer(rendererName)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return cachedSoftwareRenderer
  } catch {
    return false
  }
}

export function advancePreviewPhase(
  phase: number,
  rawDtSec: number,
  periodSec: number,
  maxStepSec = PREVIEW_MAX_STEP_SEC,
): number {
  if (!Number.isFinite(rawDtSec) || rawDtSec <= 0 || !Number.isFinite(periodSec) || periodSec <= 0) {
    return phase
  }
  const step = Math.min(maxStepSec, rawDtSec)
  const tau = Math.PI * 2
  return (((phase + (step * tau) / periodSec) % tau) + tau) % tau
}

export function isSoftwareRenderer(rendererName: string | null | undefined): boolean {
  return SOFTWARE_RENDERER_PATTERN.test(rendererName ?? '')
}

export function computeAdaptiveFrameIntervalMs(renderMs: number, softwareRenderer: boolean, isPreview = false): number {
  const baseMin = softwareRenderer
    ? (isPreview ? SOFTWARE_PREVIEW_FRAME_INTERVAL_MS : SOFTWARE_LOBBY_FRAME_INTERVAL_MS)
    : DEFAULT_LOBBY_FRAME_INTERVAL_MS
  const safeRenderMs = Number.isFinite(renderMs) && renderMs > 0 ? renderMs : 0
  if (safeRenderMs <= 18) return baseMin
  return Math.min(MAX_LOBBY_FRAME_INTERVAL_MS, Math.max(baseMin, Math.round(safeRenderMs * 2.5)))
}

export function resolveLobbyPixelRatio(devicePixelRatio: number, softwareRenderer: boolean, isPreview = false): number {
  if (softwareRenderer) return isPreview ? 0.75 : 0.5
  const safeRatio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
  return Math.min(Math.max(1, safeRatio), 1.25)
}

export interface AwardStageRenderSettings {
  antialias: boolean
  pixelRatio: number
  shadows: boolean
  shadowMapSize: number
  particleScale: number
  deferInitMs: number
  adaptivePacing: boolean
}

/**
 * 總頒獎舞台畫質策略：
 * - 軟體算圖（SwiftShader 等）停用陰影／抗鋸齒、縮放解析度與粒子、延遲 350ms 建立並自適應節流，避免卡死主執行緒。
 * - 使用者手動選「低畫質」時依 low profile 降載。
 * - 硬體加速下的自動模式與中／高／極致模式，完全維持原本頒獎舞台設定（DPR 上限 2、抗鋸齒、1024 陰影、粒子 100%）。
 */
export function resolveAwardStageSettings(
  softwareRenderer: boolean,
  qualityMode: 'auto' | 'low' | 'medium' | 'high' | 'ultra',
  devicePixelRatio: number,
  lowProfile: { maxDpr: number; particleScale: number },
): AwardStageRenderSettings {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
  if (softwareRenderer) {
    return {
      antialias: false,
      pixelRatio: resolveLobbyPixelRatio(safeDpr, true),
      shadows: false,
      shadowMapSize: 0,
      particleScale: 0.3,
      deferInitMs: 350,
      adaptivePacing: true,
    }
  }
  if (qualityMode === 'low') {
    return {
      antialias: false,
      pixelRatio: Math.min(safeDpr, lowProfile.maxDpr),
      shadows: false,
      shadowMapSize: 0,
      particleScale: lowProfile.particleScale,
      deferInitMs: 0,
      adaptivePacing: false,
    }
  }
  return {
    antialias: true,
    pixelRatio: Math.min(safeDpr, 2),
    shadows: true,
    shadowMapSize: 1024,
    particleScale: 1,
    deferInitMs: 0,
    adaptivePacing: false,
  }
}
