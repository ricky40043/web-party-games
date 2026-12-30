export const AWARD_MAX_SUBSTEP_SEC = 0.05
export const AWARD_MAX_SUBSTEPS = 8
export const AWARD_RESUME_GAP_MS = 1500

export interface AwardTimelineOptions {
  now?: () => number
  maxSubStepSec?: number
  maxSubSteps?: number
  resumeGapMs?: number
}

export interface AwardStepResult {
  elapsedSec: number
  deltaSec: number
  subSteps: number[]
  resumed: boolean
}

export interface AwardLayerStepper {
  step(nowMs?: number): AwardStepResult
  reset(nowMs?: number): void
}

export interface AwardTimeline {
  now(): number
  elapsedSec(nowMs?: number): number
  pause(nowMs?: number): void
  resume(nowMs?: number): void
  attachVisibility(doc?: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>): () => void
  createStepper(nowMs?: number): AwardLayerStepper
}

/**
 * 總頒獎共用時間軸：
 * - 3D 舞台與 2D 慶祝畫布共用同一 elapsedSec 來源，避免軟體算圖／低畫質節流時變慢或不同步。
 * - 粒子與角色物理透過 subSteps 以有限次小步推進，避免卡頓或分頁恢復後單幀暴衝。
 */
export function createAwardTimeline(options: AwardTimelineOptions = {}): AwardTimeline {
  const clock = options.now ?? (() => performance.now())
  const maxSubStepSec = options.maxSubStepSec ?? AWARD_MAX_SUBSTEP_SEC
  const maxSubSteps = options.maxSubSteps ?? AWARD_MAX_SUBSTEPS
  const resumeGapMs = options.resumeGapMs ?? AWARD_RESUME_GAP_MS

  const startedAtMs = clock()
  let lastObservedMs = startedAtMs
  let pausedAtMs: number | null = null
  let pausedTotalMs = 0
  let resetCount = 0

  const sample = (nowMs = clock()): { elapsedSec: number; resetCount: number } => {
    if (pausedAtMs !== null) {
      return {
        elapsedSec: Math.max(0, (pausedAtMs - startedAtMs - pausedTotalMs) / 1000),
        resetCount,
      }
    }
    const gap = nowMs - lastObservedMs
    if (gap > resumeGapMs) {
      pausedTotalMs += gap
      lastObservedMs = nowMs
      resetCount++
    } else if (nowMs > lastObservedMs) {
      lastObservedMs = nowMs
    }
    return {
      elapsedSec: Math.max(0, (nowMs - startedAtMs - pausedTotalMs) / 1000),
      resetCount,
    }
  }

  const pause = (nowMs = clock()) => {
    if (pausedAtMs !== null) return
    sample(nowMs)
    pausedAtMs = nowMs
  }

  const resume = (nowMs = clock()) => {
    if (pausedAtMs === null) return
    pausedTotalMs += Math.max(0, nowMs - pausedAtMs)
    pausedAtMs = null
    lastObservedMs = nowMs
    resetCount++
  }

  const attachVisibility = (doc: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'> | undefined = typeof document !== 'undefined' ? document : undefined): (() => void) => {
    if (!doc) return () => {}
    if (doc.hidden) pause()
    const onVisibility = () => {
      if (doc.hidden) pause()
      else resume()
    }
    doc.addEventListener('visibilitychange', onVisibility)
    return () => doc.removeEventListener('visibilitychange', onVisibility)
  }

  const createStepper = (initialNowMs?: number): AwardLayerStepper => {
    const initial = sample(initialNowMs)
    let lastElapsedSec = initial.elapsedSec
    let lastResetCount = initial.resetCount

    return {
      step(nowMs?: number): AwardStepResult {
        const cur = sample(nowMs)
        if (cur.resetCount !== lastResetCount) {
          lastResetCount = cur.resetCount
          lastElapsedSec = cur.elapsedSec
          return {
            elapsedSec: cur.elapsedSec,
            deltaSec: 0,
            subSteps: [],
            resumed: true,
          }
        }
        const deltaSec = Math.max(0, cur.elapsedSec - lastElapsedSec)
        lastElapsedSec = cur.elapsedSec
        if (deltaSec <= 0) {
          return {
            elapsedSec: cur.elapsedSec,
            deltaSec: 0,
            subSteps: [],
            resumed: false,
          }
        }
        const simSpan = Math.min(deltaSec, maxSubStepSec * maxSubSteps)
        const count = Math.max(1, Math.min(maxSubSteps, Math.ceil(simSpan / maxSubStepSec)))
        const stepDt = simSpan / count
        const subSteps = Array.from({ length: count }, () => stepDt)
        return {
          elapsedSec: cur.elapsedSec,
          deltaSec,
          subSteps,
          resumed: false,
        }
      },
      reset(nowMs?: number) {
        const cur = sample(nowMs)
        lastElapsedSec = cur.elapsedSec
        lastResetCount = cur.resetCount
      },
    }
  }

  return {
    now: () => clock(),
    elapsedSec: (nowMs?: number) => sample(nowMs).elapsedSec,
    pause,
    resume,
    attachVisibility,
    createStepper,
  }
}

/** 累計發射間隔並保留餘數，同時限制單幀最大觸發次數避免暴量。 */
export function consumeInterval(
  acc: number,
  deltaSec: number,
  intervalSec: number,
  maxTriggers = 2,
): { nextAcc: number; count: number } {
  if (!Number.isFinite(deltaSec) || deltaSec <= 0 || !Number.isFinite(intervalSec) || intervalSec <= 0) {
    return { nextAcc: acc, count: 0 }
  }
  let total = acc + deltaSec
  let count = 0
  while (total >= intervalSec && count < maxTriggers) {
    total -= intervalSec
    count++
  }
  if (total >= intervalSec) {
    total %= intervalSec
  }
  return { nextAcc: total, count }
}
