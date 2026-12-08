import { describe, expect, it } from 'vitest'
import { detectHardwareTier, QualityManager } from './quality'

describe('五段畫質與載入超時自動輕量系統', () => {
  it('軟體繪圖與手機端會自動偵測為輕量模式', () => {
    expect(detectHardwareTier('phone')).toBe('low')
    expect(detectHardwareTier('host', 'Google SwiftShader')).toBe('low')
    expect(detectHardwareTier('host', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1)')).toMatch(/medium|high/)
  })

  it('Auto 模式下若載入耗時超過門檻會自動切換為輕量模式', () => {
    const qm = new QualityManager('host')
    qm.setMode('auto')
    qm.reportLoadDuration(4200, 3500)
    const snap = qm.getSnapshot()
    expect(snap.activeTier).toBe('low')
    expect(snap.autoReason).toContain('載入耗時')
  })

  it('Auto 模式下連續高 Frame Time 會自動降檔，且手動模式不覆蓋', () => {
    const qm = new QualityManager('host')
    qm.setMode('high')
    expect(qm.getSnapshot().activeTier).toBe('high')

    qm.setMode('auto')
    const startTier = qm.getSnapshot().activeTier
    if (startTier !== 'low') {
      for (let i = 0; i < 25; i++) qm.reportFrameTime(48, 5000 + i * 50)
      expect(qm.getSnapshot().activeTier).not.toBe(startTier)
    }

    // 手動鎖定 Ultra 不會被自動降檔
    qm.setMode('ultra')
    qm.reportLoadDuration(6000, 3500)
    expect(qm.getSnapshot().activeTier).toBe('ultra')
  })
})
