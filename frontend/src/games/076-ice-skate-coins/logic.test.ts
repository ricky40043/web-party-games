import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import {
  ARENA,
  ARENA_CX,
  ARENA_CY,
  COIN_VALUE,
  DIAMOND_LIFETIME,
  DIAMOND_VALUE,
  IceSkateCoinsLogic,
  INVULN_DURATION,
  SNOWBALL_PENALTY,
  STUN_DURATION,
} from './logic'

describe('IceSkateCoinsLogic', () => {
  it('支援 2～8 人均勻出生且雪球與收集物數量正確', () => {
    for (const count of [2, 4, 5, 8]) {
      const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`)
      const logic = new IceSkateCoinsLogic(ids, 45, seededRandom(count * 17))
      expect(logic.skaters.size).toBe(count)
      expect(logic.snowballs.length).toBe(count >= 5 ? 3 : 2)

      // 所有玩家在場內且互不重疊
      const list = ids.map((id) => logic.skaters.get(id)!)
      for (const s of list) {
        expect(s.body.x - s.body.r).toBeGreaterThanOrEqual(ARENA.left)
        expect(s.body.x + s.body.r).toBeLessThanOrEqual(ARENA.right)
        expect(s.body.y - s.body.r).toBeGreaterThanOrEqual(ARENA.top)
        expect(s.body.y + s.body.r).toBeLessThanOrEqual(ARENA.bottom)
      }
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const d = Math.hypot(list[i].body.x - list[j].body.x, list[i].body.y - list[j].body.y)
          expect(d).toBeGreaterThan(list[i].body.r + list[j].body.r)
        }
      }

      // 開場有中央冰鑽與目標數量金幣
      const diamonds = logic.pickups.filter((p) => p.kind === 'diamond')
      const coins = logic.pickups.filter((p) => p.kind === 'coin')
      expect(diamonds.length).toBe(1)
      expect(diamonds[0].x).toBe(ARENA_CX)
      expect(diamonds[0].y).toBe(ARENA_CY)
      expect(coins.length).toBe(logic.targetCoins)
    }
  })

  it('低摩擦溜冰慣性：鬆開搖桿後仍持續滑行且緩慢減速', () => {
    const logic = new IceSkateCoinsLogic(['p1', 'p2'], 45, seededRandom(42))
    logic.snowballs = []
    const s = logic.skaters.get('p1')!
    s.body.x = ARENA_CX - 300
    s.body.y = ARENA_CY

    // 推向右方 0.5 秒加速
    logic.setStick('p1', 1, 0)
    let t = 0
    for (let i = 0; i < 10; i++) {
      t += 0.05
      logic.step(0.05, t)
    }
    const speedAfterPush = s.body.vx
    expect(speedAfterPush).toBeGreaterThan(300)

    // 鬆開搖桿後再滑 0.4 秒，應仍有明顯慣性速度（friction=1.35 => e^(-1.35*0.4) ≈ 0.58）
    const xBeforeCoast = s.body.x
    logic.setStick('p1', 0, 0)
    for (let i = 0; i < 8; i++) {
      t += 0.05
      logic.step(0.05, t)
    }
    expect(s.body.x - xBeforeCoast).toBeGreaterThan(80)
    expect(s.body.vx).toBeGreaterThan(speedAfterPush * 0.45)
    expect(s.body.vx).toBeLessThan(speedAfterPush * 0.72)
  })

  it('撞到溜冰場邊界會被限制在場內並反彈', () => {
    const logic = new IceSkateCoinsLogic(['p1', 'p2'], 45, seededRandom(7))
    logic.snowballs = []
    const s = logic.skaters.get('p1')!
    s.body.x = ARENA.right - s.body.r - 4
    s.body.y = ARENA_CY
    s.body.vx = 450
    s.body.vy = 0

    logic.step(0.05, 0.05)
    expect(s.body.x + s.body.r).toBeLessThanOrEqual(ARENA.right)
    expect(s.body.vx).toBeLessThan(0)
  })

  it('玩家相向滑行會輕微互撞反彈並回報 playerHits', () => {
    const logic = new IceSkateCoinsLogic(['p1', 'p2'], 45, seededRandom(99))
    logic.snowballs = []
    const a = logic.skaters.get('p1')!
    const b = logic.skaters.get('p2')!
    a.body.x = ARENA_CX - 34
    a.body.y = ARENA_CY
    a.body.vx = 300
    a.body.vy = 0
    b.body.x = ARENA_CX + 34
    b.body.y = ARENA_CY
    b.body.vx = -300
    b.body.vy = 0

    const ev = logic.step(0.05, 0.05)
    expect(ev.playerHits.length).toBe(1)
    expect(a.body.vx).toBeLessThan(0)
    expect(b.body.vx).toBeGreaterThan(0)
  })

  it('撿取金幣 (+10) 與閃耀冰鑽 (+25) 正確計分並自動補充', () => {
    const logic = new IceSkateCoinsLogic(['p1', 'p2'], 45, seededRandom(123))
    logic.snowballs = []
    const p1 = logic.skaters.get('p1')!

    // 移到場中央撿取冰鑽
    p1.body.x = ARENA_CX
    p1.body.y = ARENA_CY
    const ev1 = logic.step(0.02, 0.02)
    expect(ev1.collected.some((c) => c.playerId === 'p1' && c.pickup.kind === 'diamond')).toBe(true)
    expect(p1.score).toBe(DIAMOND_VALUE)
    expect(p1.diamonds).toBe(1)

    // 移到第一顆金幣撿取
    const coin = logic.pickups.find((p) => p.kind === 'coin')!
    p1.body.x = coin.x
    p1.body.y = coin.y
    const ev2 = logic.step(0.02, 0.04)
    expect(ev2.collected.some((c) => c.playerId === 'p1' && c.pickup.kind === 'coin')).toBe(true)
    expect(p1.score).toBe(DIAMOND_VALUE + COIN_VALUE)
    expect(p1.coins).toBe(1)

    // 過一段時間後金幣會補充回目標數量
    p1.body.x = ARENA.left + 60
    p1.body.y = ARENA.top + 60
    logic.step(0.05, 1.0)
    expect(logic.pickups.filter((p) => p.kind === 'coin').length).toBe(logic.targetCoins)
  })

  it('閃耀冰鑽超過存活時間會自動消失並在排程後重生', () => {
    const logic = new IceSkateCoinsLogic(['p1', 'p2'], 45, seededRandom(55))
    logic.snowballs = []
    expect(logic.pickups.filter((p) => p.kind === 'diamond').length).toBe(1)

    // 超過 DIAMOND_LIFETIME 後舊冰鑽消失，同時已達 nextDiamondAt 會生成新冰鑽
    const ev = logic.step(0.05, DIAMOND_LIFETIME + 0.1)
    expect(ev.diamondSpawned.length).toBe(1)
    expect(logic.pickups.filter((p) => p.kind === 'diamond').length).toBe(1)
  })

  it('撞到雪球會打滑暈眩 0.6 秒、扣 5 分（最低 0），且暈眩期間無法加速或撿幣、無敵期不重複扣分', () => {
    const logic = new IceSkateCoinsLogic(['p1', 'p2'], 45, seededRandom(88))
    const p1 = logic.skaters.get('p1')!
    const sb = logic.snowballs[0]

    // 情境 A：0 分時撞雪球，扣分後最低為 0
    p1.score = 0
    p1.body.x = sb.body.x + 10
    p1.body.y = sb.body.y
    const ev0 = logic.step(0.02, 1.0)
    expect(ev0.snowballHits.length).toBe(1)
    expect(ev0.snowballHits[0].lost).toBe(0)
    expect(p1.score).toBe(0)
    expect(logic.isStunned('p1', 1.2)).toBe(true)
    expect(logic.isStunned('p1', 1.0 + STUN_DURATION + 0.05)).toBe(false)

    // 暈眩期間碰到金幣不能撿取
    const coin = logic.pickups.find((p) => p.kind === 'coin')!
    p1.body.x = coin.x
    p1.body.y = coin.y
    const evStun = logic.step(0.02, 1.2)
    expect(evStun.collected.length).toBe(0)

    // 無敵期間再次撞雪球不會再扣分
    p1.score = 20
    p1.body.x = sb.body.x + 5
    p1.body.y = sb.body.y
    const evInvuln = logic.step(0.02, 1.0 + INVULN_DURATION - 0.1)
    expect(evInvuln.snowballHits.length).toBe(0)
    expect(p1.score).toBe(20)

    // 無敵期過後再撞雪球應扣 5 分
    p1.body.x = sb.body.x + 5
    p1.body.y = sb.body.y
    const evHit = logic.step(0.02, 1.0 + INVULN_DURATION + 0.2)
    expect(evHit.snowballHits.length).toBe(1)
    expect(evHit.snowballHits[0].lost).toBe(SNOWBALL_PENALTY)
    expect(p1.score).toBe(20 - SNOWBALL_PENALTY)
  })

  it('玩家斷線時搖桿歸零不再加速', () => {
    const logic = new IceSkateCoinsLogic(['p1', 'p2'], 45, seededRandom(31))
    logic.snowballs = []
    const p1 = logic.skaters.get('p1')!
    logic.setStick('p1', 1, 0)
    logic.step(0.05, 0.05)
    expect(p1.body.vx).toBeGreaterThan(0)

    logic.onDisconnected('p1')
    const vxAtDisconnect = p1.body.vx
    logic.step(0.05, 0.1)
    // 斷線後速度應因摩擦遞減而非繼續增加
    expect(p1.body.vx).toBeLessThan(vxAtDisconnect)
  })

  it('同分與結束條件正確回傳全部玩家分數與明細', () => {
    const logic = new IceSkateCoinsLogic(['p1', 'p2', 'p3'], 45, seededRandom(11))
    expect(logic.isOver(44.99)).toBe(false)
    expect(logic.isOver(45)).toBe(true)

    logic.skaters.get('p1')!.score = 50
    logic.skaters.get('p2')!.score = 50
    logic.skaters.get('p3')!.score = 20

    expect(logic.scores()).toEqual({ p1: 50, p2: 50, p3: 20 })
    const details = logic.details()
    expect(Object.keys(details)).toEqual(['p1', 'p2', 'p3'])
    expect(details.p1).toContain('50 分')
  })
})
