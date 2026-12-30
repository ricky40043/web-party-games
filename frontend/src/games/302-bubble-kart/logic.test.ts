import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  BUBBLE_DURATION,
  BubbleKart3DLogic,
  FINISH_COUNTDOWN,
  MINI_BOOST_DURATION,
  NITRO_DURATION,
  SHIELD_DURATION,
  SPIN_DURATION,
} from './logic'
import { TRACKS_3D } from './tracks'
import phone from './KartPhone.vue?raw'

describe('302-bubble-kart 3D logic', () => {
  it('provides 5 large 3D tracks (>1300m each), random selection, and 8 non-overlapping spawns', () => {
    expect(TRACKS_3D.length).toBe(5)
    for (const track of TRACKS_3D) {
      expect(track.totalLength).toBeGreaterThan(1300)
      const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']
      const logic = new BubbleKart3DLogic(ids, 120, seededRandom(`track3d-${track.id}`), {
        track: track.id,
        lapCount: 2,
        itemsEnabled: true,
      })

      expect(logic.track.id).toBe(track.id)
      expect(logic.players).toHaveLength(8)
      expect(logic.itemBoxes.length).toBeGreaterThanOrEqual(16)

      for (let i = 0; i < logic.players.length; i++) {
        for (let j = i + 1; j < logic.players.length; j++) {
          const a = logic.players[i]!
          const b = logic.players[j]!
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(3)
        }
      }
    }

    // track: 0（隨機模式）在不同種子下會隨機抽出多條不同賽道
    const picked = new Set<number>()
    for (let s = 0; s < 30; s++) {
      const g = new BubbleKart3DLogic(['p1', 'p2'], 120, seededRandom(`rand3d-${s}`), { track: 0 })
      picked.add(g.track.id)
    }
    expect(picked.size).toBeGreaterThanOrEqual(4)
  })

  it('起跑位置每局抽籤：每個人都可能排在前排，同種子結果相同', () => {
    for (const n of [2, 3, 5, 8]) {
      const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`)
      const start = (seed: number) => new BubbleKart3DLogic(ids, 120, seededRandom(`grid-${seed}`), { track: 1 }).players
      const counts = ids.map(() => 0)
      const rounds = 400
      for (let s = 0; s < rounds; s++) {
        const players = start(s)
        expect(players.map((p) => p.id)).toEqual(ids) // 名單順序不變，只換位置
        expect(players.map((p) => p.slot).sort((a, b) => a - b)).toEqual(ids.map((_, i) => i))
        // 位置真的跟著格子走：最前面那一格的進度最高
        const pole = players.reduce((a, b) => (b.progress > a.progress ? b : a))
        expect(pole.slot).toBe(0)
        counts[ids.indexOf(pole.id)]!++
      }
      for (const c of counts) expect(Math.abs(c / rounds - 1 / n)).toBeLessThan(0.1)
      expect(start(7)).toEqual(start(7))
    }
  })

  it('adds 3 AI bots in single-player mode and only scores human players', () => {
    const logic = new BubbleKart3DLogic(['solo'], 120, seededRandom('solo-3d'))
    expect(logic.players).toHaveLength(4)
    expect(logic.players.filter((p) => p.isBot)).toHaveLength(3)
    expect(Object.keys(logic.scores())).toEqual(['solo'])
  })

  it('charges nitro while drifting, grants mini-boost on release, and activates nitro stock', () => {
    const logic = new BubbleKart3DLogic(['p1', 'p2'], 120, seededRandom('drift-3d'), { track: 1, itemsEnabled: false })
    const p1 = logic.getPlayer('p1')!
    p1.speed = 52

    logic.setSteer('p1', 1)
    logic.setDrift('p1', true)
    for (let i = 1; i <= 40; i++) {
      logic.step(0.05, i * 0.05)
    }

    expect(p1.nitroStock).toBeGreaterThanOrEqual(1)

    // 放開甩尾鍵觸發經典「小噴」
    const releaseEv = logic.setDrift('p1', false)
    expect(releaseEv.some((e) => e.type === 'miniBoost' && e.playerId === 'p1')).toBe(true)
    expect(p1.miniBoostTimer).toBeCloseTo(MINI_BOOST_DURATION, 2)

    // 啟動氮氣存格
    const prevStock = p1.nitroStock
    const nitroEv = logic.triggerNitro('p1')
    expect(nitroEv.some((e) => e.type === 'nitro' && e.playerId === 'p1')).toBe(true)
    expect(p1.nitroStock).toBe(prevStock - 1)
    expect(p1.boostTimer).toBeCloseTo(NITRO_DURATION, 2)
  })

  it('picks up item from 3D item box and triggers homing water_fly bubble hit', () => {
    const logic = new BubbleKart3DLogic(['p1', 'p2'], 120, seededRandom('fly-3d'), { track: 1, itemsEnabled: true })
    const p1 = logic.getPlayer('p1')!
    const p2 = logic.getPlayer('p2')!

    const box = logic.itemBoxes[0]!
    p1.x = box.x
    p1.z = box.z
    const pickupEv = logic.step(0.05, 0.05)
    expect(p1.item).not.toBeNull()
    expect(pickupEv.some((e) => e.type === 'pickup' && e.playerId === 'p1')).toBe(true)

    // p1 領先、p2 用水蒼蠅追蹤 p1
    p1.progress = 80
    p2.progress = 40
    p1.x = 120
    p1.z = 220
    p2.x = 100
    p2.z = 220
    p2.item = 'water_fly'

    logic.triggerItem('p2')
    expect(logic.projectiles).toHaveLength(1)
    expect(logic.projectiles[0]!.targetId).toBe('p1')

    let hit = false
    for (let i = 2; i <= 20; i++) {
      const ev = logic.step(0.05, i * 0.05)
      if (ev.some((e) => e.type === 'bubbleHit' && e.targetId === 'p1')) {
        hit = true
        break
      }
    }
    expect(hit).toBe(true)
    expect(p1.bubbleTimer).toBeGreaterThan(BUBBLE_DURATION - 0.15)
    expect(p2.hitsDealt).toBe(1)
  })

  it('shield blocks banana spin and water_bomb splashes nearby karts', () => {
    const logic = new BubbleKart3DLogic(['p1', 'p2'], 120, seededRandom('shield-3d'), { track: 1 })
    const p1 = logic.getPlayer('p1')!
    const p2 = logic.getPlayer('p2')!

    p1.item = 'shield'
    logic.triggerItem('p1')
    expect(p1.shieldTimer).toBeCloseTo(SHIELD_DURATION, 2)

    p2.item = 'banana'
    logic.triggerItem('p2')
    const banana = logic.hazards[0]!
    p1.x = banana.x
    p1.z = banana.z
    const ev1 = logic.step(0.05, 0.05)
    expect(ev1.some((e) => e.type === 'shieldBlock' && e.playerId === 'p1')).toBe(true)
    expect(p1.shieldTimer).toBe(0)
    expect(p1.spinTimer).toBe(0)

    // 無護盾踩香蕉皮會旋轉失速
    p2.item = 'banana'
    logic.triggerItem('p2')
    const banana2 = logic.hazards[0]!
    p1.x = banana2.x
    p1.z = banana2.z
    const ev2 = logic.step(0.05, 0.1)
    expect(ev2.some((e) => e.type === 'spinHit' && e.targetId === 'p1')).toBe(true)
    expect(p1.spinTimer).toBeGreaterThan(SPIN_DURATION - 0.1)
  })

  it('進度相同並列時，結算文字也寫同一個名次', () => {
    const logic = new BubbleKart3DLogic(['a', 'b', 'c', 'd'], 120, seededRandom('tie'), { track: 1, lapCount: 2 })
    for (const [id, at, more] of [['a', 40, 40], ['b', 30, 30.6], ['c', 30, 30.2], ['d', 20, 20]] as const) Object.assign(logic.getPlayer(id)!, { lap: 1, sampleIndex: at, progress: more })
    expect(logic.scores().b).toBe(logic.scores().c)
    expect(Object.values(logic.details()).map((t) => t.split('｜')[0])).toEqual(['第 1 名', '第 2 名', '第 2 名', '第 4 名'])
  })

  it('completes laps, triggers finish countdown, and produces snapshot for phone 3D view', () => {
    const logic = new BubbleKart3DLogic(['p1', 'p2'], 120, seededRandom('finish-3d'), { track: 1, lapCount: 1 })
    const p1 = logic.getPlayer('p1')!
    const samples = logic.track.samples
    const n = samples.length

    p1.sampleIndex = n - 2
    p1.x = samples[1]!.x
    p1.z = samples[1]!.z
    const ev = logic.step(0.05, 32)
    expect(ev.some((e) => e.type === 'finish' && e.playerId === 'p1')).toBe(true)
    expect(p1.finished).toBe(true)

    const snap = logic.getSnapshot()
    expect(snap.trackId).toBe(1)
    expect(snap.karts).toHaveLength(2)
    expect(snap.karts[0]!.fin).toBe(true)

    logic.step(0.05, 32 + FINISH_COUNTDOWN + 0.2)
    expect(logic.over).toBe(true)
    const scores = logic.scores()
    expect(scores.p1).toBeGreaterThan(10000)
    expect(scores.p1).toBeGreaterThan(scores.p2!)
  })
})

it('手機底部五個按鈕在常見寬度都放得下，不會超出右邊', () => {
  const css = (sel: string, prop: string) => phone.slice(phone.lastIndexOf(sel + ' {')).match(new RegExp(`\\b${prop}: ([^;]+);`))![1]
  const size = (sel: string, vw: number) => { const v = css(sel, 'width'), m = v.match(/^min\(([\d.]+)vw, (\d+)px\)$/); return m ? Math.min(+m[1] * vw / 100, +m[2]) : parseFloat(v) }
  const gap = parseFloat(css('.action-group', 'gap'))
  for (const vw of [320, 360, 375, 390, 430, 844]) {
    const steer = size('.ctrl-btn.steer', vw), all = 2 * steer + size('.ctrl-btn.item', vw) + size('.ctrl-btn.nitro', vw) + size('.ctrl-btn.drift', vw) + 3 * gap
    expect(all, `${vw}px 寬`).toBeLessThanOrEqual(vw - 24)
    expect(size('.ctrl-btn.item', vw), '仍要按得到').toBeGreaterThanOrEqual(44)
  }
})
