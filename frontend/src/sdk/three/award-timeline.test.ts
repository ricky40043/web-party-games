import { describe, expect, it } from 'vitest'
import {
  AWARD_MAX_SUBSTEPS,
  AWARD_MAX_SUBSTEP_SEC,
  AWARD_RESUME_GAP_MS,
  consumeInterval,
  createAwardTimeline,
} from './award-timeline'

describe('award-timeline', () => {
  it('節流與延遲啟動時，兩層共用同一時間軸並依實際經過時間前進', () => {
    let fakeNow = 1000
    const timeline = createAwardTimeline({ now: () => fakeNow })
    const layer2d = timeline.createStepper()

    // 模擬 2D 層每 100ms 推進，3D 層延遲 350ms 才建立並每 220ms 推進
    let layer3d: ReturnType<typeof timeline.createStepper> | null = null
    let last2d = layer2d.step()
    let last3d = last2d

    for (let t = 100; t <= 2200; t += 20) {
      fakeNow = 1000 + t
      if (t === 360 && !layer3d) {
        layer3d = timeline.createStepper()
        const first3d = layer3d.step()
        expect(first3d.deltaSec).toBe(0)
        expect(first3d.subSteps).toEqual([])
        expect(first3d.elapsedSec).toBeCloseTo(0.36, 6)
        last3d = first3d
      }
      if (t % 100 === 0) {
        last2d = layer2d.step()
      }
      if (layer3d && t > 360 && (t - 360) % 220 === 0) {
        last3d = layer3d.step()
      }
    }

    // 2200ms 時 2D 與最後一次 3D 採樣都應該對齊實際經過秒數
    expect(last2d.elapsedSec).toBeCloseTo(2.2, 6)
    expect(timeline.elapsedSec()).toBeCloseTo(2.2, 6)
    // 對齊到同一時刻後再各採樣一次，兩層 elapsedSec 完全一致且與 60fps 基準相同
    const sync2d = layer2d.step()
    const sync3d = layer3d!.step()
    expect(sync2d.elapsedSec).toBeCloseTo(2.2, 6)
    expect(sync3d.elapsedSec).toBeCloseTo(2.2, 6)
    expect(sync3d.elapsedSec).toBe(sync2d.elapsedSec)
    expect(last3d.elapsedSec).toBeGreaterThan(1.8)
  })

  it('單幀較大間隔會切分成有限次小步，避免物理暴衝或雪崩', () => {
    let fakeNow = 0
    const timeline = createAwardTimeline({ now: () => fakeNow })
    const stepper = timeline.createStepper()

    // 60fps：剛好 1 步
    fakeNow = 16.67
    const fps60 = stepper.step()
    expect(fps60.subSteps).toHaveLength(1)
    expect(fps60.subSteps[0]).toBeCloseTo(0.01667, 4)

    // 軟體節流 220ms：每步 <= 0.05s 且總和精確等於 0.22s
    fakeNow += 220
    const soft = stepper.step()
    expect(soft.subSteps.length).toBe(5)
    expect(soft.subSteps.every((s) => s > 0 && s <= AWARD_MAX_SUBSTEP_SEC + 1e-9)).toBe(true)
    const sum = soft.subSteps.reduce((acc, s) => acc + s, 0)
    expect(sum).toBeCloseTo(0.22, 6)

    // 600ms（小於 resumeGapMs，但超過 maxSubStepSec * maxSubSteps = 0.4s）：限制步數上限
    fakeNow += 600
    const spike = stepper.step()
    expect(spike.deltaSec).toBeCloseTo(0.6, 6)
    expect(spike.subSteps.length).toBe(AWARD_MAX_SUBSTEPS)
    expect(spike.subSteps.every((s) => s <= AWARD_MAX_SUBSTEP_SEC + 1e-9)).toBe(true)
    const spikeSum = spike.subSteps.reduce((acc, s) => acc + s, 0)
    expect(spikeSum).toBeCloseTo(AWARD_MAX_SUBSTEP_SEC * AWARD_MAX_SUBSTEPS, 6)
  })

  it('分頁隱藏與恢復會扣除暫停時間並重置兩層步進基準', () => {
    let fakeNow = 500
    let hidden = false
    const listeners = new Set<() => void>()
    const fakeDoc = {
      get hidden() {
        return hidden
      },
      addEventListener(type: string, fn: EventListenerOrEventListenerObject) {
        if (type === 'visibilitychange' && typeof fn === 'function') listeners.add(fn as () => void)
      },
      removeEventListener(type: string, fn: EventListenerOrEventListenerObject) {
        if (type === 'visibilitychange' && typeof fn === 'function') listeners.delete(fn as () => void)
      },
    } as unknown as Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>

    const timeline = createAwardTimeline({ now: () => fakeNow })
    const detach = timeline.attachVisibility(fakeDoc)
    const s3d = timeline.createStepper()
    const s2d = timeline.createStepper()

    fakeNow += 400
    expect(s3d.step().elapsedSec).toBeCloseTo(0.4, 6)
    expect(s2d.step().elapsedSec).toBeCloseTo(0.4, 6)

    // 分頁切到背景 10 秒
    hidden = true
    listeners.forEach((fn) => fn())
    fakeNow += 10_000
    expect(timeline.elapsedSec()).toBeCloseTo(0.4, 6)

    // 切回前景
    hidden = false
    listeners.forEach((fn) => fn())

    const r3d = s3d.step()
    const r2d = s2d.step()
    expect(r3d.resumed).toBe(true)
    expect(r3d.deltaSec).toBe(0)
    expect(r3d.subSteps).toEqual([])
    expect(r3d.elapsedSec).toBeCloseTo(0.4, 6)
    expect(r2d.resumed).toBe(true)
    expect(r2d.deltaSec).toBe(0)
    expect(r2d.subSteps).toEqual([])
    expect(r2d.elapsedSec).toBeCloseTo(0.4, 6)

    // 恢復後繼續正常推進
    fakeNow += 200
    expect(s3d.step().elapsedSec).toBeCloseTo(0.6, 6)
    expect(s2d.step().elapsedSec).toBeCloseTo(0.6, 6)

    detach()
    expect(listeners.size).toBe(0)
  })

  it('未觸發 visibilitychange 但單幀跳躍超過 resumeGapMs 時也會統一扣除並同步重置', () => {
    let fakeNow = 0
    const timeline = createAwardTimeline({ now: () => fakeNow })
    const s3d = timeline.createStepper()
    const s2d = timeline.createStepper()

    fakeNow += 500
    expect(s3d.step().elapsedSec).toBeCloseTo(0.5, 6)
    expect(s2d.step().elapsedSec).toBeCloseTo(0.5, 6)

    fakeNow += AWARD_RESUME_GAP_MS + 3500
    const r3d = s3d.step()
    const r2d = s2d.step()
    expect(r3d.resumed).toBe(true)
    expect(r3d.deltaSec).toBe(0)
    expect(r3d.subSteps).toEqual([])
    expect(r3d.elapsedSec).toBeCloseTo(0.5, 6)
    expect(r2d.resumed).toBe(true)
    expect(r2d.deltaSec).toBe(0)
    expect(r2d.subSteps).toEqual([])
    expect(r2d.elapsedSec).toBeCloseTo(0.5, 6)
  })

  it('consumeInterval 保留餘數並限制單幀最大觸發次數', () => {
    const first = consumeInterval(0, 0.22, 0.14, 3)
    expect(first.count).toBe(1)
    expect(first.nextAcc).toBeCloseTo(0.08, 6)

    const second = consumeInterval(first.nextAcc, 0.22, 0.14, 3)
    expect(second.count).toBe(2)
    expect(second.nextAcc).toBeCloseTo(0.02, 6)

    // 單幀極大間隔超過上限時不爆量，並保留相位餘數
    const capped = consumeInterval(0, 1.0, 0.14, 2)
    expect(capped.count).toBe(2)
    expect(capped.nextAcc).toBeCloseTo(1.0 % 0.14, 6)

    // deltaSec 為 0 時不觸發且不變動累計值
    expect(consumeInterval(0.09, 0, 0.14, 2)).toEqual({ nextAcc: 0.09, count: 0 })
    expect(consumeInterval(0.09, -0.5, 0.14, 2)).toEqual({ nextAcc: 0.09, count: 0 })
  })
})
