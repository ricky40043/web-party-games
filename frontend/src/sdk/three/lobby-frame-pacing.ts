export const PREVIEW_MAX_STEP_SEC = 0.6
export const DEFAULT_LOBBY_FRAME_INTERVAL_MS = 30
export const SOFTWARE_LOBBY_FRAME_INTERVAL_MS = 120
export const MAX_LOBBY_FRAME_INTERVAL_MS = 400

const SOFTWARE_RENDERER_PATTERN = /swiftshader|llvmpipe|softpipe|mesa offscreen|software|basic render driver/i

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

export function computeAdaptiveFrameIntervalMs(renderMs: number, softwareRenderer: boolean): number {
  const baseMin = softwareRenderer ? SOFTWARE_LOBBY_FRAME_INTERVAL_MS : DEFAULT_LOBBY_FRAME_INTERVAL_MS
  const safeRenderMs = Number.isFinite(renderMs) && renderMs > 0 ? renderMs : 0
  if (safeRenderMs <= 18) return baseMin
  return Math.min(MAX_LOBBY_FRAME_INTERVAL_MS, Math.max(baseMin, Math.round(safeRenderMs * 2.5)))
}

export function resolveLobbyPixelRatio(devicePixelRatio: number, softwareRenderer: boolean): number {
  if (softwareRenderer) return 0.75
  const safeRatio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
  return Math.min(Math.max(1, safeRatio), 1.25)
}
