import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import {
  DOCK_HOLD_TIME,
  MAX_PROGRESS_POINTS,
  PAD_R,
  REMAINING_SEC_BONUS,
  SAFE_DOCK_SPEED,
  SHIP_R,
  ShuttleDockLogic,
  STAGE_CLEAR_POINTS,
  STAGE_COUNT,
  WORLD_H,
  WORLD_W,
  generateStages,
  type StageConfig,
} from './logic'

function makeTestStages(): StageConfig[] {
  return [
    {
      index: 0,
      name: '空曠練習',
      start: { x: 20, y: 36 },
      pad: { x: 80, y: 36 },
      startDist: 60,
      asteroids: [],
      wind: { x: 0, y: 0 },
    },
    {
      index: 1,
      name: '小行星帶',
      start: { x: 20, y: 36 },
      pad: { x: 80, y: 36 },
      startDist: 60,
      asteroids: [{ x: 50, y: 36, r: 9, angle: 0, spin: 0.3, lobes: [1, 1, 1, 1, 1, 1, 1, 1, 1] }],
      wind: { x: 0, y: 0 },
    },
    {
      index: 2,
      name: '太陽風暴',
      start: { x: 20, y: 36 },
      pad: { x: 80, y: 36 },
      startDist: 60,
      asteroids: [
        { x: 42, y: 20, r: 8, angle: 0, spin: 0.3, lobes: [1, 1, 1, 1, 1, 1, 1, 1, 1] },
        { x: 58, y: 52, r: 8, angle: 0, spin: -0.3, lobes: [1, 1, 1, 1, 1, 1, 1, 1, 1] },
      ],
      wind: { x: 0, y: 8.5 },
    },
  ]
}

describe('074-shuttle-dock logic', () => {
  it('generateStages 會用確定性 RNG 產生 3 關難度遞增地形，且起點與對接坪合法', () => {
    const a = generateStages(seededRandom('dock-seed-1'))
    const b = generateStages(seededRandom('dock-seed-1'))
    expect(a).toHaveLength(STAGE_COUNT)
    expect(a).toEqual(b)

    // 第 1 關空曠無風，第 2 關 1 小行星無風，第 3 關 2 小行星＋太陽風
    expect(a[0].asteroids).toHaveLength(0)
    expect(a[0].wind).toEqual({ x: 0, y: 0 })
    expect(a[1].asteroids).toHaveLength(1)
    expect(a[1].wind).toEqual({ x: 0, y: 0 })
    expect(a[2].asteroids).toHaveLength(2)
    expect(Math.hypot(a[2].wind.x, a[2].wind.y)).toBeGreaterThan(5)

    // 所有座標在場地內且小行星不蓋住起點或對接坪
    for (const st of a) {
      expect(st.start.x).toBeGreaterThan(SHIP_R)
      expect(st.start.x).toBeLessThan(WORLD_W - SHIP_R)
      expect(st.start.y).toBeGreaterThan(SHIP_R)
      expect(st.start.y).toBeLessThan(WORLD_H - SHIP_R)
      expect(st.pad.x).toBeGreaterThan(PAD_R)
      expect(st.pad.x).toBeLessThan(WORLD_W - PAD_R)
      expect(st.pad.y).toBeGreaterThan(PAD_R)
      expect(st.pad.y).toBeLessThan(WORLD_H - PAD_R)
      expect(st.startDist).toBeGreaterThan(40)
      for (const ast of st.asteroids) {
        expect(Math.hypot(ast.x - st.start.x, ast.y - st.start.y)).toBeGreaterThan(ast.r + SHIP_R + 4)
        expect(Math.hypot(ast.x - st.pad.x, ast.y - st.pad.y)).toBeGreaterThan(ast.r + PAD_R + 2)
      }
    }
  })

  it('傾斜輸入正確推進（y 往上為正會使畫面 y 減小），放開後保留太空低阻力慣性', () => {
    const logic = new ShuttleDockLogic(['p1'], 50, seededRandom('s1'), makeTestStages())
    const ship = logic.ships.get('p1')!
    const y0 = ship.y

    logic.setInput('p1', 0.6, 0.8)
    for (let i = 0; i < 10; i++) logic.step(0.05, (i + 1) * 0.05)

    expect(ship.vx).toBeGreaterThan(5)
    expect(ship.vy).toBeLessThan(-5)
    expect(ship.y).toBeLessThan(y0)

    // 放開後仍有顯著慣性繼續滑行，速度緩慢下降
    const speedAfterThrust = Math.hypot(ship.vx, ship.vy)
    logic.setInput('p1', 0, 0)
    logic.step(0.1, 0.6)
    const speedAfterCoast = Math.hypot(ship.vx, ship.vy)
    expect(speedAfterCoast).toBeGreaterThan(speedAfterThrust * 0.85)
    expect(speedAfterCoast).toBeLessThan(speedAfterThrust)
  })

  it('撞到外牆與小行星會反彈並觸發震動與碰撞事件', () => {
    const logic = new ShuttleDockLogic(['p1'], 50, seededRandom('s2'), makeTestStages())
    const ship = logic.ships.get('p1')!

    // 測試撞左牆
    ship.x = SHIP_R + 0.5
    ship.vx = -30
    const evWall = logic.step(0.05, 0.05)
    expect(ship.x).toBeGreaterThanOrEqual(SHIP_R)
    expect(ship.vx).toBeGreaterThan(0)
    expect(ship.shakeTimer).toBeGreaterThan(0)
    expect(evWall.hits.some((h) => h.kind === 'wall')).toBe(true)

    // 切到第 2 關測試撞小行星（位於 50, 36，r=9）
    ship.stageIndex = 1
    ship.x = 50 - 9 - SHIP_R - 0.4
    ship.y = 36
    ship.vx = 35
    ship.vy = 0
    ship.dockTimer = 0.2
    const evAst = logic.step(0.05, 0.1)
    expect(ship.vx).toBeLessThan(0)
    expect(Math.hypot(ship.x - 50, ship.y - 36)).toBeGreaterThanOrEqual(9 + SHIP_R - 1e-6)
    expect(ship.dockTimer).toBe(0)
    expect(evAst.hits.some((h) => h.kind === 'asteroid')).toBe(true)
  })

  it('高速撞擊對接坪會被彈開並提醒減速，不會完成接駁', () => {
    const logic = new ShuttleDockLogic(['p1'], 50, seededRandom('s3'), makeTestStages())
    const ship = logic.ships.get('p1')!

    // 以高於安全上限的速度衝進對接坪 (80, 36)
    ship.x = 80 - PAD_R + 2
    ship.y = 36
    ship.vx = SAFE_DOCK_SPEED + 22
    ship.vy = 0

    const ev = logic.step(0.05, 0.05)
    expect(ev.hits.some((h) => h.kind === 'fast-pad')).toBe(true)
    expect(ship.vx).toBeLessThan(0) // 被往外彈開
    expect(ship.dockTimer).toBe(0)
    expect(ship.stageIndex).toBe(0)
    expect(ship.toast).toContain('減速')
  })

  it('低速停靠在對接坪維持 0.45 秒即過關並進入下一關；中途離開會歸零', () => {
    const logic = new ShuttleDockLogic(['p1'], 50, seededRandom('s4'), makeTestStages())
    const ship = logic.ships.get('p1')!

    // 放入對接坪並保持低速
    ship.x = 80
    ship.y = 36
    ship.vx = 2
    ship.vy = 0

    // 停 0.25 秒尚未過關
    for (let i = 0; i < 5; i++) logic.step(0.05, (i + 1) * 0.05)
    expect(ship.stageIndex).toBe(0)
    expect(ship.dockTimer).toBeCloseTo(0.25, 2)

    // 移出對接坪 → dockTimer 歸零
    ship.x = 40
    logic.step(0.05, 0.3)
    expect(ship.dockTimer).toBe(0)

    // 重新低速停滿 0.45 秒 → 過第 1 關進入第 2 關
    ship.x = 80
    ship.y = 36
    ship.vx = 0
    ship.vy = 0
    let cleared = false
    for (let i = 0; i < 10; i++) {
      const ev = logic.step(0.05, 0.35 + i * 0.05)
      if (ev.clears.length > 0) cleared = true
    }
    expect(cleared).toBe(true)
    expect(ship.stageIndex).toBe(1)
    expect(ship.x).toBe(20) // 重置到第 2 關起點
    expect(ship.vx).toBe(0)
  })

  it('第 3 關太陽風會在無操作時持續推動飛船', () => {
    const logic = new ShuttleDockLogic(['p1'], 50, seededRandom('s5'), makeTestStages())
    const ship = logic.ships.get('p1')!
    ship.stageIndex = 2
    ship.x = 20
    ship.y = 36
    ship.vx = 0
    ship.vy = 0

    for (let i = 0; i < 10; i++) logic.step(0.05, (i + 1) * 0.05)
    expect(ship.vy).toBeGreaterThan(2)
    expect(ship.y).toBeGreaterThan(36)
  })

  it('計分規則正確：每關 +100、全通加剩餘秒數×10、未全通加距離進度 0~60，支援同分', () => {
    const logic = new ShuttleDockLogic(['p1', 'p2', 'p3', 'p4'], 50, seededRandom('s6'), makeTestStages())

    // p1 與 p2 都在第 20 秒全通（剩餘 30 秒 → 300 + 300 = 600 分，同分）
    for (const id of ['p1', 'p2']) {
      const s = logic.ships.get(id)!
      s.stageIndex = 2
      s.x = 80
      s.y = 36
      s.vx = 0
      s.vy = 0
      s.dockTimer = DOCK_HOLD_TIME - 0.02
    }
    logic.step(0.05, 20)
    expect(logic.ships.get('p1')!.clearedAt).toBe(20)
    expect(logic.scoreOf('p1')).toBe(STAGE_COUNT * STAGE_CLEAR_POINTS + 30 * REMAINING_SEC_BONUS)
    expect(logic.scoreOf('p1')).toBe(logic.scoreOf('p2'))

    // p3 在第 2 關（已過 1 關 = 100）且飛到中點（距起點 30 / 60）
    const s3 = logic.ships.get('p3')!
    s3.stageIndex = 1
    s3.x = 50
    s3.y = 36
    const p3Score = logic.scoreOf('p3')
    expect(p3Score).toBeGreaterThan(STAGE_CLEAR_POINTS)
    expect(p3Score).toBeLessThanOrEqual(STAGE_CLEAR_POINTS + MAX_PROGRESS_POINTS)

    // p4 停在起點（0 關，進度 0）
    const s4 = logic.ships.get('p4')!
    s4.stageIndex = 0
    s4.x = 20
    s4.y = 36
    expect(logic.scoreOf('p4')).toBe(0)

    // 全通者嚴格高於未全通者
    expect(logic.scoreOf('p1')).toBeGreaterThan(p3Score)
  })

  it('斷線歸零輸入，且全員全通或時間到才結束', () => {
    const logic = new ShuttleDockLogic(['p1', 'p2'], 50, seededRandom('s7'), makeTestStages())

    // 斷線後輸入立即歸零
    logic.setInput('p1', 1, 1)
    logic.step(0.05, 0.05)
    expect(logic.ships.get('p1')!.tx).not.toBe(0)
    logic.clearInput('p1')
    expect(logic.ships.get('p1')!.tx).toBe(0)
    expect(logic.ships.get('p1')!.ty).toBe(0)

    // 僅 p1 全通、時間未到 → 尚未結束
    logic.ships.get('p1')!.clearedAt = 15
    logic.ships.get('p1')!.stageIndex = 3
    expect(logic.isOver(20)).toBe(false)

    // 時間到 → 結束
    expect(logic.isOver(50)).toBe(true)

    // 全員全通 → 提早結束
    logic.ships.get('p2')!.clearedAt = 25
    logic.ships.get('p2')!.stageIndex = 3
    expect(logic.isOver(25)).toBe(true)
  })
})
