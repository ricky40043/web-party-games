import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import {
  ARENA,
  COIN_VALUE,
  CoinRushLogic,
  DASH_COOLDOWN,
  DROP_COUNT,
  DROP_LOCK_DURATION,
  GEM_FIRST_AT,
  GEM_LIFETIME,
  GEM_VALUE,
  NORMAL_COIN_TARGET,
  PLAYER_R,
  RUSH_COIN_TARGET,
  RUSH_TIME,
} from './logic'

describe('072-coin-rush CoinRushLogic', () => {
  it('2～8 人都能正確初始化在寶藏廣場內並生成初始普通金幣', () => {
    for (const count of [2, 4, 8]) {
      const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`)
      const logic = new CoinRushLogic(ids, 45, seededRandom(42))

      expect(logic.order).toEqual(ids)
      expect(logic.loots.filter((l) => l.kind === 'coin')).toHaveLength(NORMAL_COIN_TARGET)

      for (const id of ids) {
        const p = logic.players.get(id)!
        expect(p.body.x).toBeGreaterThanOrEqual(ARENA.left + PLAYER_R)
        expect(p.body.x).toBeLessThanOrEqual(ARENA.right - PLAYER_R)
        expect(p.body.y).toBeGreaterThanOrEqual(ARENA.top + PLAYER_R)
        expect(p.body.y).toBeLessThanOrEqual(ARENA.bottom - PLAYER_R)
        expect(p.score).toBe(0)
      }
    }
  })

  it('搖桿推動可移動並受限於廣場邊界內', () => {
    const logic = new CoinRushLogic(['a', 'b'], 45, seededRandom(1))
    const pa = logic.players.get('a')!
    const startX = pa.body.x

    logic.setStick('a', 1, 0)
    let now = 0
    for (let i = 0; i < 120; i++) {
      now += 0.03
      logic.step(0.03, now)
    }
    expect(pa.body.x).toBeGreaterThan(startX)
    expect(pa.body.x).toBeLessThanOrEqual(ARENA.right - PLAYER_R + 0.01)

    // 往左上撞牆也不會超出邊界
    logic.setStick('a', -1, 1)
    for (let i = 0; i < 200; i++) {
      now += 0.03
      logic.step(0.03, now)
    }
    expect(pa.body.x).toBeGreaterThanOrEqual(ARENA.left + PLAYER_R - 0.01)
    expect(pa.body.y).toBeGreaterThanOrEqual(ARENA.top + PLAYER_R - 0.01)
  })

  it('碰到普通金幣得 +10 分，且場上會自動補足普通金幣數量', () => {
    const logic = new CoinRushLogic(['a', 'b'], 45, seededRandom(7))
    const pa = logic.players.get('a')!
    const coin = logic.loots.find((l) => l.kind === 'coin')!
    pa.body.x = coin.body.x
    pa.body.y = coin.body.y

    const ev = logic.step(0.016, 0.5)
    expect(ev.collects.some((c) => c.playerId === 'a' && c.value === COIN_VALUE)).toBe(true)
    expect(pa.score).toBe(COIN_VALUE)
    expect(pa.coinsCollected).toBe(1)
    expect(logic.loots.filter((l) => l.kind === 'coin')).toHaveLength(NORMAL_COIN_TARGET)
  })

  it('寶石袋定時生成、撿取 +30 分、逾時會自動消失', () => {
    const logic = new CoinRushLogic(['a', 'b'], 45, seededRandom(12))
    const evSpawn = logic.step(0.016, GEM_FIRST_AT + 0.1)
    expect(evSpawn.gemsSpawned).toHaveLength(1)

    const gem = evSpawn.gemsSpawned[0]
    expect(gem.kind).toBe('gem')
    expect(gem.value).toBe(GEM_VALUE)

    // 另一局測試撿取寶石袋
    const pa = logic.players.get('a')!
    pa.body.x = gem.body.x
    pa.body.y = gem.body.y
    const evGrab = logic.step(0.016, GEM_FIRST_AT + 0.2)
    expect(evGrab.collects.some((c) => c.playerId === 'a' && c.loot.kind === 'gem')).toBe(true)
    expect(pa.score).toBe(GEM_VALUE)
    expect(pa.gemsCollected).toBe(1)

    // 測試寶石袋過期消失
    const logic2 = new CoinRushLogic(['a', 'b'], 45, seededRandom(12))
    const ev2 = logic2.step(0.016, GEM_FIRST_AT + 0.1)
    const gemId = ev2.gemsSpawned[0].id
    logic2.step(0.016, GEM_FIRST_AT + 0.1 + GEM_LIFETIME + 0.05)
    expect(logic2.loots.some((l) => l.id === gemId)).toBe(false)
  })

  it('衝刺提供瞬時加速並遵守 2.8 秒冷卻', () => {
    const logic = new CoinRushLogic(['a', 'b'], 45, seededRandom(3))
    logic.setStick('a', 1, 0)

    expect(logic.dash('a', 1.0)).toBe(true)
    expect(logic.isDashing('a', 1.1)).toBe(true)
    expect(logic.players.get('a')!.body.vx).toBeGreaterThan(700)

    // 冷卻中不可再次衝刺
    expect(logic.dash('a', 1.0 + DASH_COOLDOWN - 0.1)).toBe(false)
    expect(logic.dashCooldownRemaining('a', 1.0 + 1.0)).toBeCloseTo(DASH_COOLDOWN - 1.0, 2)

    // 冷卻結束可再次衝刺
    expect(logic.dash('a', 1.0 + DASH_COOLDOWN + 0.01)).toBe(true)
  })

  it('衝刺高速撞擊對手時，只有被撞者噴出 2 枚掉落金幣；0.8 秒內原主人不可撿回但對手可搶走', () => {
    const logic = new CoinRushLogic(['a', 'b'], 45, seededRandom(9))
    // 清空原金幣避免干擾位置
    logic.loots = []
    const pa = logic.players.get('a')!
    const pb = logic.players.get('b')!
    pa.score = 50
    pb.score = 50

    // 讓 A 在 B 左側並向右衝刺撞上 B
    pa.body.x = 900
    pa.body.y = 580
    pb.body.x = 955
    pb.body.y = 580
    pb.body.vx = 0
    pb.body.vy = 0

    logic.setStick('a', 1, 0)
    expect(logic.dash('a', 2.0)).toBe(true)

    const ev = logic.step(0.016, 2.016)
    expect(ev.drops).toHaveLength(1)
    expect(ev.drops[0].victimId).toBe('b')
    expect(ev.drops[0].attackerId).toBe('a')
    expect(ev.drops[0].count).toBe(DROP_COUNT)
    expect(pb.score).toBe(50 - DROP_COUNT * COIN_VALUE)
    expect(pa.score).toBe(50)

    const dropped = logic.loots.filter((l) => l.kind === 'dropped')
    expect(dropped).toHaveLength(DROP_COUNT)

    // 0.8 秒鎖定期內：原主人 B 無法撿回，即使重疊也不會加分
    const d0 = dropped[0]
    expect(logic.canCollect('b', d0, 2.5)).toBe(false)
    expect(logic.canCollect('a', d0, 2.5)).toBe(true)

    pb.body.x = d0.body.x
    pb.body.y = d0.body.y
    pb.body.vx = 0
    pb.body.vy = 0
    const evLocked = logic.step(0.016, 2.3)
    expect(evLocked.collects.some((c) => c.playerId === 'b' && c.loot.id === d0.id)).toBe(false)

    // 對手 A 可以立刻搶走 d0
    pa.body.x = d0.body.x
    pa.body.y = d0.body.y
    const evSteal = logic.step(0.016, 2.35)
    expect(evSteal.collects.some((c) => c.playerId === 'a' && c.loot.id === d0.id)).toBe(true)
    expect(pa.score).toBe(60)

    // 超過 0.8 秒後：原主人 B 可以撿回剩下的 d1
    const d1 = dropped[1]
    expect(logic.canCollect('b', d1, 2.016 + DROP_LOCK_DURATION + 0.05)).toBe(true)
    pb.body.x = d1.body.x
    pb.body.y = d1.body.y
    pa.body.x = 200
    pa.body.y = 200
    const evRecover = logic.step(0.016, 2.016 + DROP_LOCK_DURATION + 0.05)
    expect(evRecover.collects.some((c) => c.playerId === 'b' && c.loot.id === d1.id)).toBe(true)
    expect(pb.score).toBe(40)
  })

  it('雙方未衝刺但高速迎面互撞時，雙方都會噴出金幣，且分數不會低於 0', () => {
    const logic = new CoinRushLogic(['a', 'b'], 45, seededRandom(15))
    logic.loots = []
    const pa = logic.players.get('a')!
    const pb = logic.players.get('b')!
    pa.score = 30
    pb.score = 10 // 只夠噴 1 枚

    pa.body.x = 920
    pa.body.y = 580
    pa.body.vx = 320
    pb.body.x = 980
    pb.body.y = 580
    pb.body.vx = -320

    const ev = logic.step(0.016, 3.0)
    expect(ev.drops).toHaveLength(2)
    expect(pa.score).toBe(10) // 噴 2 枚扣 20
    expect(pb.score).toBe(0) // 只有 10 分，噴 1 枚扣 10，不為負
    expect(logic.loots.filter((l) => l.kind === 'dropped')).toHaveLength(3)
  })

  it('最後 12 秒進入尋寶狂潮並提升普通金幣數量', () => {
    const logic = new CoinRushLogic(['a', 'b'], 45, seededRandom(20))
    expect(logic.rush).toBe(false)

    const ev = logic.step(0.016, 45 - RUSH_TIME + 0.1)
    expect(ev.rushStarted).toBe(true)
    expect(logic.rush).toBe(true)
    expect(logic.loots.filter((l) => l.kind === 'coin')).toHaveLength(RUSH_COIN_TARGET)
  })

  it('玩家斷線時會清除搖桿輸入並逐漸停下，分數保留', () => {
    const logic = new CoinRushLogic(['a', 'b'], 45, seededRandom(5))
    const pa = logic.players.get('a')!
    pa.score = 40
    logic.setStick('a', 1, 0)
    logic.step(0.05, 0.5)
    expect(Math.hypot(pa.body.vx, pa.body.vy)).toBeGreaterThan(50)

    logic.onDisconnected('a')
    expect(logic.stick.get('a')).toEqual({ x: 0, y: 0 })

    let now = 0.5
    for (let i = 0; i < 60; i++) {
      now += 0.05
      logic.step(0.05, now)
    }
    expect(Math.hypot(pa.body.vx, pa.body.vy)).toBeLessThan(1)
    expect(pa.score).toBe(40)
  })

  it('時間到結束並正確回傳全部玩家分數與同分資訊', () => {
    const logic = new CoinRushLogic(['a', 'b', 'c'], 45, seededRandom(8))
    logic.players.get('a')!.score = 70
    logic.players.get('a')!.coinsCollected = 4
    logic.players.get('a')!.gemsCollected = 1
    logic.players.get('b')!.score = 70
    logic.players.get('b')!.coinsCollected = 7
    logic.players.get('c')!.score = 20
    logic.players.get('c')!.coinsCollected = 2

    expect(logic.isOver(44.9)).toBe(false)
    expect(logic.isOver(45)).toBe(true)
    expect(logic.scores()).toEqual({ a: 70, b: 70, c: 20 })
    expect(logic.details()).toEqual({
      a: '70 分（🪙4 💎1）',
      b: '70 分（🪙7）',
      c: '20 分（🪙2）',
    })
  })
})
