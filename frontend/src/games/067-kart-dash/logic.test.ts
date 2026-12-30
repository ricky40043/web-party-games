import { describe, expect, it } from 'vitest'
import {
  BASE_SPEED,
  BOOST_DURATION,
  BRAKE_SPEED,
  CX,
  CY,
  INNER_WALL_R,
  KART_R,
  MAX_SPEED,
  OUTER_WALL_R,
  TOTAL_LAPS,
  TRACK_HALF_W,
  TRACK_R,
  KartDashLogic,
  projectToTrack,
  sampleTrack,
} from './logic'

/** 自動沿中心線順時針導航的小幫手，用來模擬正常跑完整圈 */
function steerAlongTrack(logic: KartDashLogic, id: string, throttle = 1) {
  const k = logic.karts.get(id)!
  const proj = projectToTrack(k.x, k.y)
  const lookAhead = sampleTrack((proj.progress + 0.04) % 1, 0)
  const targetAng = Math.atan2(lookAhead.y - k.y, lookAhead.x - k.x)
  let diff = targetAng - k.heading
  while (diff > Math.PI) diff -= Math.PI * 2
  while (diff < -Math.PI) diff += Math.PI * 2
  const steer = Math.max(-1, Math.min(1, diff * 2.2))
  logic.setTilt(id, steer, throttle)
}

describe('067-kart-dash logic', () => {
  it('supports 2 to 8 players on starting grid without overlap and on asphalt', () => {
    for (const count of [2, 4, 8]) {
      const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`)
      const logic = new KartDashLogic(ids, 60, () => 0.5)
      const list = ids.map((id) => logic.karts.get(id)!)

      for (const k of list) {
        const proj = projectToTrack(k.x, k.y)
        expect(proj.onTrack).toBe(true)
        expect(proj.onGrass).toBe(false)
        expect(k.x).toBeLessThan(CX) // 起跑線後方
        expect(k.lapProgress).toBe(0)
        expect(k.laps).toBe(0)
      }

      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const dist = Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y)
          expect(dist).toBeGreaterThan(KART_R * 2)
        }
      }
    }
  })

  it('sampleTrack and projectToTrack agree along the whole loop', () => {
    for (const s of [0, 0.08, 0.25, 0.42, 0.5, 0.75, 0.92]) {
      const pt = sampleTrack(s, 0)
      const proj = projectToTrack(pt.x, pt.y)
      expect(proj.onTrack).toBe(true)
      expect(Math.abs(proj.signedDist)).toBeLessThan(1e-4)
      const diff = Math.min(Math.abs(proj.progress - s), 1 - Math.abs(proj.progress - s))
      expect(diff).toBeLessThan(1e-3)
    }

    // 偏離中心線超過 TRACK_HALF_W 應判為草地
    const grassOut = sampleTrack(0.1, TRACK_HALF_W + 20)
    expect(projectToTrack(grassOut.x, grassOut.y).onGrass).toBe(true)
    const grassIn = sampleTrack(0.5, -(TRACK_HALF_W + 20))
    expect(projectToTrack(grassIn.x, grassIn.y).onGrass).toBe(true)
  })

  it('cruises automatically, accelerates with tilt.y > 0, brakes with tilt.y < 0, and turns with tilt.x', () => {
    const logic = new KartDashLogic(['cruise', 'fast', 'brake', 'turn'], 60)
    // 把 4 台車放在互不碰撞且避開加速帶的位置測試速度與轉向
    const place = (id: string, s: number, offset = 0) => {
      const p = sampleTrack(s, offset)
      const k = logic.karts.get(id)!
      k.x = p.x
      k.y = p.y
      k.heading = p.angle
    }
    place('cruise', 0.44, -75)
    place('fast', 0.48, -75)
    place('brake', 0.54, -75)
    place('turn', 0.94, 0)

    logic.setTilt('cruise', 0, 0)
    logic.setTilt('fast', 0, 1)
    logic.setTilt('brake', 0, -1)
    logic.setTilt('turn', 0.8, 0)

    const initialHeading = logic.karts.get('turn')!.heading
    for (let i = 0; i < 36; i++) {
      logic.step(1 / 60, (i + 1) / 60)
    }

    const cruiseSp = logic.karts.get('cruise')!.speed
    const fastSp = logic.karts.get('fast')!.speed
    const brakeSp = logic.karts.get('brake')!.speed

    expect(cruiseSp).toBeGreaterThan(BASE_SPEED * 0.9)
    expect(fastSp).toBeGreaterThan(cruiseSp + 80)
    expect(fastSp).toBeLessThanOrEqual(MAX_SPEED + 15)
    expect(brakeSp).toBeLessThan(cruiseSp - 120)
    expect(brakeSp).toBeGreaterThanOrEqual(BRAKE_SPEED - 15)
    expect(logic.karts.get('turn')!.heading).toBeGreaterThan(initialHeading + 1.0)
  })

  it('slows down on grass and triggers speed boost on golden boost pads', () => {
    const logic = new KartDashLogic(['grass', 'pad'], 60)

    // grass 車放到草地減速區
    const gp = sampleTrack(0.5, TRACK_HALF_W + 25)
    const kg = logic.karts.get('grass')!
    kg.x = gp.x
    kg.y = gp.y
    kg.heading = gp.angle

    // pad 車放到第一條加速帶上
    const pad = logic.boostPads[0]
    const kp = logic.karts.get('pad')!
    kp.x = pad.x - 10
    kp.y = pad.y
    kp.heading = pad.angle

    const ev = logic.step(1 / 60, 1 / 60)
    expect(ev.boosts.some((b) => b.playerId === 'pad')).toBe(true)
    expect(kp.boostTimer).toBeCloseTo(BOOST_DURATION, 2)

    // 持續 0.6 秒比較草地與加速帶車速
    for (let i = 0; i < 36; i++) {
      logic.step(1 / 60, (i + 2) / 60)
    }
    expect(kg.onGrass).toBe(true)
    expect(kg.speed).toBeLessThan(BASE_SPEED * 0.72)
    expect(kp.speed).toBeGreaterThan(MAX_SPEED)
  })

  it('keeps karts inside inner and outer track walls', () => {
    const logic = new KartDashLogic(['out', 'in'], 60)
    const ko = logic.karts.get('out')!
    ko.x = CX
    ko.y = CY - OUTER_WALL_R - 80
    ko.heading = -Math.PI / 2

    const ki = logic.karts.get('in')!
    ki.x = CX
    ki.y = CY - INNER_WALL_R + 60
    ki.heading = Math.PI / 2

    logic.step(1 / 60, 1 / 60)

    const distOut = Math.hypot(ko.x - CX, ko.y - CY)
    const distIn = Math.hypot(ki.x - CX, ki.y - CY)
    expect(distOut).toBeLessThanOrEqual(OUTER_WALL_R - KART_R + 0.5)
    expect(distIn).toBeGreaterThanOrEqual(INNER_WALL_R + KART_R - 0.5)
  })

  it('handles kart-to-kart bumps via physics.collideAll', () => {
    const logic = new KartDashLogic(['p1', 'p2'], 60)
    const k1 = logic.karts.get('p1')!
    const k2 = logic.karts.get('p2')!
    k1.x = CX + 100
    k1.y = CY - TRACK_R
    k1.vx = 350
    k1.heading = 0

    k2.x = CX + 130 // 重疊距離 30 < 2 * KART_R (44)
    k2.y = CY - TRACK_R
    k2.vx = -200
    k2.heading = Math.PI

    const ev = logic.step(1 / 60, 1 / 60)
    expect(ev.bumps.length).toBeGreaterThan(0)
    const distAfter = Math.hypot(k2.x - k1.x, k2.y - k1.y)
    expect(distAfter).toBeGreaterThanOrEqual(KART_R * 2 - 1)
  })

  it('prevents reverse cheating across the start/finish line', () => {
    const logic = new KartDashLogic(['cheater'], 60)
    const k = logic.karts.get('cheater')!
    // 面向左方（逆向）開過起跑線並逆向繞一圈
    k.x = CX + 20
    k.y = CY - TRACK_R
    k.heading = Math.PI
    k.prevProgress = projectToTrack(k.x, k.y).progress

    for (let i = 0; i < 40; i++) {
      logic.step(1 / 60, (i + 1) / 60)
    }

    expect(k.wrongWay).toBe(true)
    expect(k.laps).toBe(0)
    expect(k.lapProgress).toBe(0)
  })

  it('completes 3 laps cleanly, scores accurately, and ends early when all finish', () => {
    const logic = new KartDashLogic(['fast', 'mid'], 60)
    let now = 0
    const dt = 1 / 60

    // 模擬兩台車自動沿賽道順時針行駛，fast 全油門、mid 巡航
    for (let step = 0; step < 60 * 50; step++) {
      now = (step + 1) * dt
      steerAlongTrack(logic, 'fast', 1)
      steerAlongTrack(logic, 'mid', 0)
      logic.step(dt, now)
      if (logic.isOver(now)) break
    }

    const kf = logic.karts.get('fast')!
    const km = logic.karts.get('mid')!
    expect(kf.laps).toBe(TOTAL_LAPS)
    expect(km.laps).toBe(TOTAL_LAPS)
    expect(kf.finishedAt).not.toBeNull()
    expect(km.finishedAt).not.toBeNull()
    expect(kf.finishedAt!).toBeLessThan(km.finishedAt!)
    expect(kf.finishRank).toBe(1)
    expect(km.finishRank).toBe(2)
    expect(logic.allFinished()).toBe(true)
    expect(now).toBeLessThan(60) // 全員完賽提早結束

    const scores = logic.scores()
    expect(scores.fast).toBe(3000 + Math.round((60 - kf.finishedAt!) * 20))
    expect(scores.mid).toBe(3000 + Math.round((60 - km.finishedAt!) * 20))
    expect(scores.fast).toBeGreaterThan(scores.mid)
  })

  it('scores unfinished players by laps and lap progress, handles ties and disconnect reset', () => {
    const logic = new KartDashLogic(['p1', 'p2', 'p3'], 60)
    const k1 = logic.karts.get('p1')!
    const k2 = logic.karts.get('p2')!
    const k3 = logic.karts.get('p3')!

    // 測試斷線歸零
    logic.setTilt('p1', 0.9, 0.8)
    expect(k1.tiltX).not.toBe(0)
    logic.clearInput('p1')
    expect(k1.tiltX).toBe(0)
    expect(k1.tiltY).toBe(0)

    // 模擬時間到：p1 與 p2 同圈同進度（同分），p3 落後
    k1.laps = 2
    k1.lapProgress = 0.5
    k2.laps = 2
    k2.lapProgress = 0.5
    k3.laps = 1
    k3.lapProgress = 0.2

    expect(logic.isOver(59.9)).toBe(false)
    expect(logic.isOver(60)).toBe(true)

    const scores = logic.scores()
    expect(scores.p1).toBe(Math.round(2 * 1000 + 0.5 * 950))
    expect(scores.p2).toBe(scores.p1)
    expect(scores.p3).toBe(Math.round(1 * 1000 + 0.2 * 950))
    expect(scores.p1).toBeLessThan(3000) // 未完賽必低於完賽最低分
  })

  it('同分並列的人顯示相同完賽時間', () => {
    const g = new KartDashLogic(['a', 'b'], 60)
    expect(g.shownFinish(23.33)).toBe(g.shownFinish(23.37))
    expect(g.shownFinish(23.33)).toBeLessThan(g.shownFinish(23.42))
  })
})
