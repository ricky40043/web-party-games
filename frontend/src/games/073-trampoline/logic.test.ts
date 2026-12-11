import { describe, expect, it } from 'vitest'
import {
  BED_DURATION,
  COLLECTIBLE_SLOTS,
  MAX_LEVEL,
  MIN_LEVEL,
  TrampolineLogic,
  getTimingZone,
} from './logic'

function makeRng(seed = 12345) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

/** 推進模擬直到指定玩家進入彈跳床最低點（完美區） */
function advanceToBedCenter(logic: TrampolineLogic, playerId: string) {
  const j = logic.getJumper(playerId)!
  for (let i = 0; i < 400; i++) {
    if (j.phase === 'bed' && Math.abs(j.bedTimer / BED_DURATION - 0.5) <= 0.05) {
      return
    }
    logic.step(0.01)
  }
  throw new Error('未能在預期步數內進入彈跳床最低點')
}

describe('073-trampoline logic', () => {
  it('初始化 2～8 人與 5 層收集物，且遊戲尚未結束', () => {
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']
    const logic = new TrampolineLogic(ids, 45, makeRng(1))

    expect(logic.jumpers).toHaveLength(8)
    expect(logic.ended).toBe(false)
    expect(logic.getResult()).toBeNull()

    for (const id of ids) {
      const j = logic.getJumper(id)!
      expect(j.level).toBe(MIN_LEVEL)
      expect(j.score).toBe(0)
      const items = logic.getCollectibles(id)
      expect(items).toHaveLength(COLLECTIBLE_SLOTS.length)
      items.forEach((item, idx) => {
        const spec = COLLECTIBLE_SLOTS[idx]
        expect(item.kind).toBe(spec.kind)
        expect(item.points).toBe(spec.points)
        expect(item.y).toBeGreaterThanOrEqual(spec.minY)
        expect(item.y).toBeLessThanOrEqual(spec.maxY)
        expect(item.active).toBe(true)
      })
    }
  })

  it('完美區按鍵 +2 階、上限 6 階，且連擊數正確累加', () => {
    const logic = new TrampolineLogic(['p1'], 45, makeRng(2))
    const j = logic.getJumper('p1')!

    // 第 1 次完美：1 -> 3
    advanceToBedCenter(logic, 'p1')
    expect(getTimingZone(j)).toBe('perfect')
    const ev1 = logic.press('p1')
    expect(ev1).toMatchObject({ type: 'judge', judgment: 'perfect', level: 3, combo: 1 })
    expect(j.level).toBe(3)

    // 等彈起後再落回最低點，第 2 次完美：3 -> 5
    for (let i = 0; i < 30; i++) logic.step(0.01)
    advanceToBedCenter(logic, 'p1')
    const ev2 = logic.press('p1')
    expect(ev2).toMatchObject({ type: 'judge', judgment: 'perfect', level: 5, combo: 2 })
    expect(j.level).toBe(5)

    // 第 3 次完美：5 -> 6（不超過 MAX_LEVEL）
    for (let i = 0; i < 30; i++) logic.step(0.01)
    advanceToBedCenter(logic, 'p1')
    const ev3 = logic.press('p1')
    expect(ev3).toMatchObject({ type: 'judge', judgment: 'perfect', level: MAX_LEVEL, combo: 3 })
    expect(j.level).toBe(MAX_LEVEL)
    expect(j.maxLevelReached).toBe(MAX_LEVEL)
  })

  it('良好區按鍵 +1 階（包含床面邊緣良好區與落床前寬容區）', () => {
    const logic = new TrampolineLogic(['p1'], 45, makeRng(3))
    const j = logic.getJumper('p1')!

    // 推進到剛進入床面良好區（bedProgress 約 0.15）
    while (!(j.phase === 'bed' && j.bedTimer / BED_DURATION >= 0.14 && j.bedTimer / BED_DURATION <= 0.25)) {
      logic.step(0.01)
    }
    expect(getTimingZone(j)).toBe('good')
    const ev = logic.press('p1')
    expect(ev).toMatchObject({ type: 'judge', judgment: 'good', level: 2, combo: 1 })
    expect(j.level).toBe(2)
    expect(j.goodCount).toBe(1)
  })

  it('太早亂按或在同一次落地重複連點會降回 1 階並歸零連擊', () => {
    const logic = new TrampolineLogic(['p1'], 45, makeRng(4))
    const j = logic.getJumper('p1')!

    // 先完美跳升到 3 階
    advanceToBedCenter(logic, 'p1')
    logic.press('p1')
    expect(j.level).toBe(3)

    // 同一次落地還沒起跳就再連點一次 → miss 降回 1 階
    const doubleTap = logic.press('p1')
    expect(doubleTap).toMatchObject({ type: 'judge', judgment: 'miss', level: MIN_LEVEL, combo: 0 })
    expect(j.level).toBe(MIN_LEVEL)
    expect(j.missCount).toBe(1)

    // 再升到 3 階並彈上高空
    for (let i = 0; i < 30; i++) logic.step(0.01)
    advanceToBedCenter(logic, 'p1')
    logic.press('p1')
    expect(j.level).toBe(3)

    // 等起跳飛到空中高處（y > 2）時太早亂按 → 降回 1 階
    while (!(j.phase === 'air' && j.y > 2.0)) {
      logic.step(0.01)
    }
    expect(getTimingZone(j)).toBe('none')
    const earlyTap = logic.press('p1')
    expect(earlyTap).toMatchObject({ type: 'judge', judgment: 'miss', level: MIN_LEVEL, combo: 0 })
    expect(j.level).toBe(MIN_LEVEL)
  })

  it('落地時完全不按鍵會自然回彈並微降 1 階（最低維持 1 階）', () => {
    const logic = new TrampolineLogic(['p1'], 45, makeRng(5))
    const j = logic.getJumper('p1')!

    // 先升到 3 階並起跳
    advanceToBedCenter(logic, 'p1')
    logic.press('p1')
    expect(j.level).toBe(3)
    while (j.phase === 'bed') logic.step(0.01)

    // 下一次落地完全不按，直到再次起跳
    while (j.phase === 'air') logic.step(0.01)
    while (j.phase === 'bed') logic.step(0.01)
    expect(j.level).toBe(2)
    expect(j.combo).toBe(0)
  })

  it('高階彈跳可摘取高空金星與皇冠，且摘取後會在一定時間再生', () => {
    const logic = new TrampolineLogic(['p1'], 45, makeRng(6))
    const j = logic.getJumper('p1')!

    // 連續 3 次完美衝上 Lv.6，蒐集所有事件
    const collectedKinds = new Set<string>()
    let respawned = false

    for (let bounce = 0; bounce < 5; bounce++) {
      // 推進直到進入完美區並按鍵
      for (let step = 0; step < 300; step++) {
        const events = logic.step(0.01)
        for (const ev of events) {
          if (ev.type === 'collect') collectedKinds.add(ev.kind)
          if (ev.type === 'respawn') respawned = true
        }
        if (j.phase === 'bed' && !j.judgedThisBounce && getTimingZone(j) === 'perfect') {
          logic.press('p1')
        }
      }
    }

    expect(j.maxLevelReached).toBe(MAX_LEVEL)
    expect(collectedKinds.has('bronze')).toBe(true)
    expect(collectedKinds.has('silver')).toBe(true)
    expect(collectedKinds.has('gold')).toBe(true)
    expect(collectedKinds.has('crown')).toBe(true)
    expect(j.crownsCollected).toBeGreaterThanOrEqual(1)
    expect(j.score).toBeGreaterThanOrEqual(10 + 20 + 40 + 70)
    expect(respawned).toBe(true)
  })

  it('斷線玩家輸入會被忽略，重連後恢復正常', () => {
    const logic = new TrampolineLogic(['p1', 'p2'], 45, makeRng(7))
    advanceToBedCenter(logic, 'p1')

    logic.setDisconnected('p1')
    expect(logic.press('p1')).toBeNull()
    expect(logic.getJumper('p1')!.level).toBe(MIN_LEVEL)

    logic.setReconnected('p1')
    const ev = logic.press('p1')
    expect(ev).toMatchObject({ type: 'judge', judgment: 'perfect', level: 3 })
  })

  it('時間到結束遊戲並正確結算所有玩家（含同分情況）', () => {
    const logic = new TrampolineLogic(['p1', 'p2'], 10, makeRng(8))

    // 兩人全程都不按，時間跑完 10 秒（由於相同初始參數與獨立 RNG，改用同分驗證）
    // 強制設定兩人最終同分測試 getResult 結構
    for (let i = 0; i < 105; i++) {
      logic.step(0.1)
    }

    expect(logic.ended).toBe(true)
    expect(logic.press('p1')).toBeNull()

    // 驗證結果包含所有玩家
    const res = logic.getResult()
    expect(res).not.toBeNull()
    expect(Object.keys(res!.scores).sort()).toEqual(['p1', 'p2'])
    expect(res!.details.p1).toContain('分')
    expect(res!.details.p2).toContain('分')

    // 驗證同分也能如實回傳
    logic.getJumper('p1')!.score = 150
    logic.getJumper('p2')!.score = 150
    const tiedRes = logic.getResult()!
    expect(tiedRes.scores.p1).toBe(150)
    expect(tiedRes.scores.p2).toBe(150)
  })
})

describe('073-trampoline: judged at press time (network delay)', () => {
  it('a press made at the lowest point but arriving 0.25 s later is still perfect', () => {
    const logic = new TrampolineLogic(['p1'], 45, makeRng(3))
    advanceToBedCenter(logic, 'p1')
    for (let i = 0; i < 25; i++) logic.step(0.01) // message arrives 0.25 s later: the bed has already launched
    expect(getTimingZone(logic.getJumper('p1')!)).toBe('none')
    expect((logic.press('p1') as any)?.judgment).toBe('miss') // judged on arrival it would be a miss
    const fresh = new TrampolineLogic(['p1'], 45, makeRng(3))
    advanceToBedCenter(fresh, 'p1')
    for (let i = 0; i < 25; i++) fresh.step(0.01)
    const ev = fresh.press('p1', 0.25) as any
    expect(ev?.judgment).toBe('perfect')
  })
})
