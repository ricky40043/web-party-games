import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk'
import {
  BASE_MAX_SPEED,
  CARRY_SPEED_MULT,
  DROP_ZONES,
  GOAL_PER_PLAYER,
  HIGHLAND,
  RescueOpLogic,
  SCORE_ANIMAL,
  SCORE_SUPPLY,
  TEAM_BONUS,
} from './logic'

describe('110-rescue-op 救援大作戰 logic', () => {
  it('支援 2～8 人初始化，團隊目標依人數縮放，未結束時 getResult 為 null', () => {
    for (const n of [2, 4, 8]) {
      const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`)
      const logic = new RescueOpLogic(ids, 120, seededRandom(`init-${n}`))
      expect(logic.players).toHaveLength(n)
      expect(logic.teamGoal).toBe(n * GOAL_PER_PLAYER)
      expect(logic.getResult()).toBeNull()
      for (const p of logic.players) {
        expect(p.x).toBeGreaterThanOrEqual(HIGHLAND.x)
        expect(p.x).toBeLessThanOrEqual(HIGHLAND.x + HIGHLAND.w)
        expect(p.y).toBeGreaterThanOrEqual(HIGHLAND.y)
        expect(p.y).toBeLessThanOrEqual(HIGHLAND.y + HIGHLAND.h)
      }
    }
  })

  it('靠近目標按搬運撿起（一次限 1 件），搬運中移動最高速降 15%', () => {
    const logic = new RescueOpLogic(['p1', 'p2'], 120, seededRandom('carry'))
    const p1 = logic.player('p1')!
    const p2 = logic.player('p2')!
    const item = logic.items[0]

    // 移到物品旁撿起
    p1.x = item.x + 10
    p1.y = item.y
    const pickupEvs = logic.pressAction('p1')
    expect(pickupEvs).toHaveLength(1)
    expect(pickupEvs[0].type).toBe('pickup')
    expect(p1.carryingId).toBe(item.id)
    expect(item.state).toBe('carried')

    // 同時推進空手 p2 與搬運中 p1 向右全速移動
    p1.x = 700
    p1.y = 600
    p2.x = 700
    p2.y = 680
    logic.setStick('p1', 1, 0)
    logic.setStick('p2', 1, 0)
    for (let i = 0; i < 40; i++) {
      logic.step(0.05, (i + 1) * 0.05)
    }

    const carrySpeed = Math.hypot(p1.vx, p1.vy)
    const emptySpeed = Math.hypot(p2.vx, p2.vy)
    expect(carrySpeed).toBeLessThanOrEqual(BASE_MAX_SPEED * CARRY_SPEED_MULT + 1)
    expect(emptySpeed).toBeGreaterThan(carrySpeed * 1.1)

    // 在非撤離點再按一次搬運會放下物品
    p1.x = 960
    p1.y = 650
    const dropEvs = logic.pressAction('p1')
    expect(dropEvs).toHaveLength(1)
    expect(dropEvs[0].type).toBe('drop')
    expect(p1.carryingId).toBeNull()
    expect(item.state).toBe('ground')
  })

  it('小動物送回直升機坪 +30 分、補給箱送回避難所 +15 分，送錯點不交件', () => {
    const logic = new RescueOpLogic(['p1', 'p2'], 120, seededRandom('deliver'))
    const p1 = logic.player('p1')!
    const helipad = DROP_ZONES.find((z) => z.id === 'helipad')!
    const shelter = DROP_ZONES.find((z) => z.id === 'shelter')!

    const animal = logic.items.find((it) => it.kind === 'animal')!
    const supply = logic.items.find((it) => it.kind === 'supply')!

    // 扛起小動物走到避難所（錯誤點）→ 不應自動交件
    p1.x = animal.x
    p1.y = animal.y
    logic.pressAction('p1')
    p1.x = shelter.x
    p1.y = shelter.y
    const wrongEvs = logic.step(0.05, 1)
    expect(wrongEvs.some((e) => e.type === 'deliver')).toBe(false)
    expect(p1.carryingId).toBe(animal.id)

    // 走到直升機坪（正確點）→ 自動交件 +30
    p1.x = helipad.x
    p1.y = helipad.y
    const animalEvs = logic.step(0.05, 1.05)
    expect(animalEvs.some((e) => e.type === 'deliver' && e.points === SCORE_ANIMAL)).toBe(true)
    expect(p1.score).toBe(SCORE_ANIMAL)
    expect(p1.animalsRescued).toBe(1)
    expect(p1.carryingId).toBeNull()

    // 扛起補給箱走到直升機坪（錯誤點）→ 不交件，再到避難所 → +15
    p1.x = supply.x
    p1.y = supply.y
    logic.pressAction('p1')
    p1.x = helipad.x
    p1.y = helipad.y
    expect(logic.step(0.05, 1.1).some((e) => e.type === 'deliver')).toBe(false)

    p1.x = shelter.x
    p1.y = shelter.y
    const supplyEvs = logic.step(0.05, 1.15)
    expect(supplyEvs.some((e) => e.type === 'deliver' && e.points === SCORE_SUPPLY)).toBe(true)
    expect(p1.score).toBe(SCORE_ANIMAL + SCORE_SUPPLY)
    expect(p1.suppliesRescued).toBe(1)
  })

  it('漲潮先預警 3 秒再淹沒；玩家在淹沒區被推往高地並掉落手上物品', () => {
    const logic = new RescueOpLogic(['p1', 'p2'], 120, seededRandom('flood'))
    const south = logic.floodZones.find((z) => z.id === 'south')!
    const p1 = logic.player('p1')!
    const item = logic.items[0]

    // 撿起物品並站到南岸低窪區內
    p1.x = item.x
    p1.y = item.y
    logic.pressAction('p1')
    p1.x = 960
    p1.y = south.y + 80

    // 預警階段（22s）
    const warnEvs = logic.step(0.05, south.warnAt + 0.1)
    expect(south.phase).toBe('warning')
    expect(warnEvs.some((e) => e.type === 'floodWarn' && e.zoneId === 'south')).toBe(true)
    expect(p1.carryingId).toBe(item.id)

    // 淹沒階段（25s）
    const floodEvs = logic.step(0.05, south.floodAt + 0.1)
    expect(south.phase).toBe('flooded')
    expect(floodEvs.some((e) => e.type === 'floodStart' && e.zoneId === 'south')).toBe(true)
    expect(floodEvs.some((e) => e.type === 'washed' && e.playerId === 'p1' && e.droppedItemId === item.id)).toBe(true)

    // 玩家與物品都被推離深水區且手上物品掉落
    expect(p1.y).toBeLessThan(south.y)
    expect(p1.carryingId).toBeNull()
    expect(item.state).toBe('ground')
    expect(item.y).toBeLessThan(south.y)
  })

  it('全隊達標發放全員 +100 合作獎勵（僅發一次），目標全數清空可提早勝利', () => {
    const logic = new RescueOpLogic(['p1', 'p2'], 120, seededRandom('clear'))
    const p1 = logic.player('p1')!
    const p2 = logic.player('p2')!
    const helipad = DROP_ZONES.find((z) => z.id === 'helipad')!
    const shelter = DROP_ZONES.find((z) => z.id === 'shelter')!

    let bonusEvents = 0
    let clearedEvents = 0
    let t = 1

    // 依序把所有物件都救完
    while (!logic.over && t < 100) {
      const target = logic.items.find((it) => it.state === 'ground')
      if (!target) break
      p1.x = target.x
      p1.y = target.y
      logic.pressAction('p1')
      const zone = target.kind === 'animal' ? helipad : shelter
      p1.x = zone.x
      p1.y = zone.y
      const evs = logic.step(0.05, t)
      bonusEvents += evs.filter((e) => e.type === 'teamBonus').length
      clearedEvents += evs.filter((e) => e.type === 'allCleared').length
      t += 0.1
    }

    expect(bonusEvents).toBe(1)
    expect(clearedEvents).toBe(1)
    expect(logic.bonusAwarded).toBe(true)
    expect(logic.allCleared).toBe(true)
    expect(logic.isOver(t)).toBe(true)

    // p2 沒救東西但因全隊達標仍獲得 +100 獎勵
    expect(p2.score).toBe(TEAM_BONUS)
    expect(p1.score).toBe(logic.teamScore + TEAM_BONUS)

    const res = logic.getResult()!
    expect(res).not.toBeNull()
    expect(res.teams).toBeUndefined()
    expect(res.scores.p1).toBe(p1.score)
    expect(res.scores.p2).toBe(TEAM_BONUS)
    expect(res.details?.p1).toContain(`+${TEAM_BONUS}`)
  })

  it('玩家斷線時搖桿歸零且自動放下手上物品', () => {
    const logic = new RescueOpLogic(['p1', 'p2'], 120, seededRandom('dc'))
    const p1 = logic.player('p1')!
    const item = logic.items[0]

    p1.x = item.x
    p1.y = item.y
    logic.pressAction('p1')
    logic.setStick('p1', 1, 0)
    expect(p1.carryingId).toBe(item.id)

    const ev = logic.disconnect('p1')
    expect(ev?.type).toBe('drop')
    expect(p1.carryingId).toBeNull()
    expect(item.state).toBe('ground')

    // 繼續更新後速度應衰減至接近 0
    for (let i = 0; i < 30; i++) logic.step(0.05, (i + 1) * 0.05)
    expect(Math.hypot(p1.vx, p1.vy)).toBeLessThan(1)
  })

  it('時間到結束且支援同分回傳完整結果', () => {
    const logic = new RescueOpLogic(['p1', 'p2', 'p3'], 60, seededRandom('timeout'))
    expect(logic.isOver(59.9)).toBe(false)
    logic.step(0.1, 60)
    expect(logic.isOver(60)).toBe(true)
    const res = logic.getResult()!
    expect(Object.keys(res.scores)).toEqual(['p1', 'p2', 'p3'])
    expect(res.scores).toEqual({ p1: 0, p2: 0, p3: 0 })
  })
})
