import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import {
  ARENA,
  CROWN_FIRST_AT,
  CROWN_LIFETIME,
  CROWN_VALUE,
  DOUBLE_JUMP_VY,
  GOLD_TARGET,
  GOLD_VALUE,
  GROUND_Y,
  JUMP_VY,
  MAX_JUMPS,
  PLATFORMS,
  PLAYER_R,
  RUSH_GOLD_TARGET,
  RUSH_TIME,
  RUSH_WOOD_TARGET,
  TreetopTreasureLogic,
  UP_JUMP_RESET,
  UP_JUMP_THRESHOLD,
  WOOD_TARGET,
  WOOD_VALUE,
} from './logic'

describe('078-treetop-treasure logic', () => {
  it('2～8 人皆能均勻出生於地面草坪，且初始生成木寶箱與金寶箱', () => {
    for (const n of [2, 4, 8]) {
      const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`)
      const logic = new TreetopTreasureLogic(ids, 50, seededRandom(100 + n))

      expect(logic.players.size).toBe(n)
      const xs = ids.map((id) => logic.players.get(id)!.x)
      for (let i = 1; i < xs.length; i++) {
        expect(xs[i]).toBeGreaterThan(xs[i - 1])
      }
      for (const id of ids) {
        const p = logic.players.get(id)!
        expect(p.y).toBe(GROUND_Y - PLAYER_R)
        expect(p.grounded).toBe(true)
        expect(p.jumpsLeft).toBe(MAX_JUMPS)
      }

      expect(logic.treasures.filter((t) => t.kind === 'wood').length).toBe(WOOD_TARGET)
      expect(logic.treasures.filter((t) => t.kind === 'gold').length).toBe(GOLD_TARGET)
      expect(logic.treasures.filter((t) => t.kind === 'crown').length).toBe(0)
    }
  })

  it('搖桿左右移動且不會超出左右邊界', () => {
    const logic = new TreetopTreasureLogic(['p1', 'p2'], 50, seededRandom(1))
    const p1 = logic.players.get('p1')!
    const startX = p1.x

    logic.setStick('p1', 1, 0)
    let now = 0
    for (let i = 0; i < 15; i++) {
      now += 0.02
      logic.step(0.02, now)
    }
    expect(p1.x).toBeGreaterThan(startX + 40)

    // 持續往左推到底，應被限制在 ARENA.left + PLAYER_R
    logic.setStick('p1', -1, 0)
    for (let i = 0; i < 160; i++) {
      now += 0.03
      logic.step(0.03, now)
    }
    expect(p1.x).toBeGreaterThanOrEqual(ARENA.left + PLAYER_R)
    expect(p1.x).toBeLessThanOrEqual(ARENA.left + PLAYER_R + 0.01)
  })

  it('支援一段跳與二段跳，空中不可三段跳，落地後重置二段跳', () => {
    const logic = new TreetopTreasureLogic(['p1', 'p2'], 50, seededRandom(2))
    const p1 = logic.players.get('p1')!
    // 移到沒有上方平台的地面處避免提早落樹枝
    p1.x = 650

    // 一段跳
    logic.requestJump('p1')
    const ev1 = logic.step(0.02, 0.02)
    expect(ev1.jumps).toHaveLength(1)
    expect(ev1.jumps[0].isDouble).toBe(false)
    expect(p1.grounded).toBe(false)
    expect(p1.jumpsLeft).toBe(1)
    expect(p1.vy).toBeLessThan(JUMP_VY + 100)

    // 二段跳
    logic.requestJump('p1')
    const ev2 = logic.step(0.02, 0.04)
    expect(ev2.jumps).toHaveLength(1)
    expect(ev2.jumps[0].isDouble).toBe(true)
    expect(p1.jumpsLeft).toBe(0)
    expect(p1.vy).toBeLessThan(DOUBLE_JUMP_VY + 100)

    // 嘗試三段跳應失敗
    logic.requestJump('p1')
    const ev3 = logic.step(0.02, 0.06)
    expect(ev3.jumps).toHaveLength(0)

    // 等角色落回地面，二段跳次數應重置為 2
    let now = 0.06
    for (let i = 0; i < 120; i++) {
      now += 0.02
      logic.step(0.02, now)
      if (p1.grounded) break
    }
    expect(p1.grounded).toBe(true)
    expect(p1.jumpsLeft).toBe(MAX_JUMPS)
  })

  it('搖桿上推 y > 0.65 輔助起跳為邊緣觸發，不會一幀吃掉二段跳', () => {
    const logic = new TreetopTreasureLogic(['p1', 'p2'], 50, seededRandom(3))
    const p1 = logic.players.get('p1')!
    p1.x = 650

    // 推上超過門檻觸發一段跳
    logic.setStick('p1', 0, UP_JUMP_THRESHOLD + 0.15)
    const ev1 = logic.step(0.02, 0.02)
    expect(ev1.jumps).toHaveLength(1)
    expect(ev1.jumps[0].isDouble).toBe(false)

    // 持續維持高 y 不會誤觸發二段跳
    logic.setStick('p1', 0, 0.95)
    const ev2 = logic.step(0.02, 0.04)
    expect(ev2.jumps).toHaveLength(0)
    expect(p1.jumpsLeft).toBe(1)

    // 收回至 RESET 以下再推上，觸發二段跳
    logic.setStick('p1', 0, UP_JUMP_RESET - 0.1)
    logic.setStick('p1', 0, 0.9)
    const ev3 = logic.step(0.02, 0.06)
    expect(ev3.jumps).toHaveLength(1)
    expect(ev3.jumps[0].isDouble).toBe(true)
    expect(p1.jumpsLeft).toBe(0)
  })

  it('單向樹枝平台：往上跳可穿透，下落時穩穩站上樹枝並重置跳躍', () => {
    const logic = new TreetopTreasureLogic(['p1', 'p2'], 50, seededRandom(4))
    const branch = PLATFORMS.find((pl) => pl.id === 't1-mid')!
    const p1 = logic.players.get('p1')!

    // 放在 t1-mid 正下方的地面
    p1.x = branch.x + branch.w / 2
    p1.y = GROUND_Y - PLAYER_R
    p1.grounded = true

    // 起跳向上穿透 t1-mid
    logic.requestJump('p1')
    let now = 0
    let passedAbove = false
    let landedOnBranch = false
    for (let i = 0; i < 80; i++) {
      now += 0.016
      logic.step(0.016, now)
      if (p1.y + p1.r < branch.y) passedAbove = true
      if (passedAbove && p1.grounded && p1.platformId === branch.id) {
        landedOnBranch = true
        break
      }
    }

    expect(passedAbove).toBe(true)
    expect(landedOnBranch).toBe(true)
    expect(p1.y).toBe(branch.y - PLAYER_R)
    expect(p1.jumpsLeft).toBe(MAX_JUMPS)
  })

  it('碰到木寶箱、金寶箱、樹冠王冠立即得分並於他處再生', () => {
    const logic = new TreetopTreasureLogic(['p1', 'p2'], 50, seededRandom(5))
    const p1 = logic.players.get('p1')!

    // 收集一個木寶箱
    const wood = logic.treasures.find((t) => t.kind === 'wood')!
    const woodId = wood.id
    p1.x = wood.x
    p1.y = wood.y
    const evW = logic.step(0.016, 0.5)
    expect(evW.collects.some((c) => c.playerId === 'p1' && c.value === WOOD_VALUE)).toBe(true)
    expect(p1.score).toBe(WOOD_VALUE)
    expect(logic.treasures.some((t) => t.id === woodId)).toBe(false)
    expect(logic.treasures.filter((t) => t.kind === 'wood').length).toBe(WOOD_TARGET)

    // 收集一個金寶箱
    const gold = logic.treasures.find((t) => t.kind === 'gold')!
    p1.x = gold.x
    p1.y = gold.y
    const evG = logic.step(0.016, 1.0)
    expect(evG.collects.some((c) => c.playerId === 'p1' && c.value === GOLD_VALUE)).toBe(true)
    expect(p1.score).toBe(WOOD_VALUE + GOLD_VALUE)
    expect(logic.treasures.filter((t) => t.kind === 'gold').length).toBe(GOLD_TARGET)

    // 等王冠生成並收集
    const evSpawn = logic.step(0.016, CROWN_FIRST_AT + 0.1)
    expect(evSpawn.crownsSpawned).toHaveLength(1)
    const crown = evSpawn.crownsSpawned[0]
    expect(PLATFORMS.find((pl) => pl.id === crown.platformId)?.tier).toBe(4)

    p1.x = crown.x
    p1.y = crown.y
    const evC = logic.step(0.016, CROWN_FIRST_AT + 0.2)
    expect(evC.collects.some((c) => c.playerId === 'p1' && c.value === CROWN_VALUE)).toBe(true)
    expect(p1.score).toBe(WOOD_VALUE + GOLD_VALUE + CROWN_VALUE)
  })

  it('同幀多人重疊同一寶箱時由距離最近者得分', () => {
    const logic = new TreetopTreasureLogic(['p1', 'p2'], 50, seededRandom(6))
    const wood = logic.treasures.find((t) => t.kind === 'wood')!
    const p1 = logic.players.get('p1')!
    const p2 = logic.players.get('p2')!

    // p2 離寶箱更近
    p1.x = wood.x + 25
    p1.y = wood.y
    p2.x = wood.x + 4
    p2.y = wood.y

    logic.step(0.016, 0.5)
    expect(p2.score).toBe(WOOD_VALUE)
    expect(p1.score).toBe(0)
  })

  it('樹冠王冠若無人拿取會在超過 CROWN_LIFETIME 後消失', () => {
    const logic = new TreetopTreasureLogic(['p1', 'p2'], 50, seededRandom(7))
    const ev1 = logic.step(0.016, CROWN_FIRST_AT + 0.05)
    expect(ev1.crownsSpawned).toHaveLength(1)
    const crownId = ev1.crownsSpawned[0].id
    expect(logic.treasures.some((t) => t.id === crownId)).toBe(true)

    logic.step(0.016, CROWN_FIRST_AT + 0.05 + CROWN_LIFETIME + 0.1)
    expect(logic.treasures.some((t) => t.id === crownId)).toBe(false)
  })

  it('最後 12 秒進入樹冠狂潮，增加木寶箱與金寶箱數量', () => {
    const logic = new TreetopTreasureLogic(['p1', 'p2'], 50, seededRandom(8))
    expect(logic.rush).toBe(false)

    const ev = logic.step(0.016, 50 - RUSH_TIME + 0.1)
    expect(ev.rushStarted).toBe(true)
    expect(logic.rush).toBe(true)
    expect(logic.treasures.filter((t) => t.kind === 'wood').length).toBe(RUSH_WOOD_TARGET)
    expect(logic.treasures.filter((t) => t.kind === 'gold').length).toBe(RUSH_GOLD_TARGET)
  })

  it('斷線時會歸零搖桿輸入並取消待執行的跳躍', () => {
    const logic = new TreetopTreasureLogic(['p1', 'p2'], 50, seededRandom(9))
    logic.setStick('p1', 1, 0)
    logic.requestJump('p1')
    logic.onDisconnected('p1')

    expect(logic.stick.get('p1')).toEqual({ x: 0, y: 0 })
    const ev = logic.step(0.02, 0.02)
    expect(ev.jumps).toHaveLength(0)
    expect(logic.players.get('p1')!.vx).toBe(0)
  })

  it('時間到結束並回傳所有玩家分數與詳情（支援同分）', () => {
    const logic = new TreetopTreasureLogic(['p1', 'p2', 'p3'], 50, seededRandom(10))
    expect(logic.isOver(49.9)).toBe(false)
    expect(logic.isOver(50)).toBe(true)

    logic.players.get('p1')!.score = 50
    logic.players.get('p1')!.woodCount = 1
    logic.players.get('p1')!.goldCount = 1
    logic.players.get('p2')!.score = 50
    logic.players.get('p2')!.woodCount = 1
    logic.players.get('p2')!.goldCount = 1

    expect(logic.scores()).toEqual({ p1: 50, p2: 50, p3: 0 })
    const details = logic.details()
    expect(details.p1).toContain('50 分')
    expect(details.p2).toBe(details.p1)
    expect(details.p3).toBe('0 分')
  })
})
