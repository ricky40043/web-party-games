import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import { BREAK_MS, DISCONNECT_PASS_MS, FUSE_MAX_MS, FUSE_MIN_MS, GRACE_MS, HotPotatoLogic, MIN_HOLD_MS } from './logic'

const ids = ['a', 'b', 'c', 'd']

/** 讓本輪在 fuseAt 之後爆炸，回傳爆炸事件 */
function blowUp(g: HotPotatoLogic) {
  const ev = g.tick(g.fuseAt + GRACE_MS)
  return ev
}

describe('032 燙手山芋', () => {
  it('開局隨機一人拿炸彈，引信 8～15 秒', () => {
    for (let s = 0; s < 20; s++) {
      const g = new HotPotatoLogic(ids, 60000, seededRandom(`s${s}`))
      const [ev] = g.begin(0)
      expect(ev.type).toBe('round')
      expect(ids).toContain(g.holder)
      expect(g.fuseAt).toBeGreaterThanOrEqual(FUSE_MIN_MS)
      expect(g.fuseAt).toBeLessThanOrEqual(FUSE_MAX_MS)
    }
  })

  it('只有拿著的人按才算，順時針傳給下一位；持有不到 0.3 秒的連點不算', () => {
    const g = new HotPotatoLogic(ids, 60000, seededRandom('x'))
    g.begin(0)
    g.holder = 'a'
    g.receivedAt = 0
    expect(g.press('b', 1000)).toBeNull()
    expect(g.press('a', MIN_HOLD_MS - 1)).toBeNull()
    expect(g.press('a', MIN_HOLD_MS)).toEqual({ type: 'pass', from: 'a', to: 'b' })
    expect(g.press('b', MIN_HOLD_MS + 100)).toBeNull()
    expect(g.press('b', MIN_HOLD_MS * 2)).toEqual({ type: 'pass', from: 'b', to: 'c' })
    g.press('c', 2000)
    expect(g.press('d', 3000)).toEqual({ type: 'pass', from: 'd', to: 'a' })
  })

  it('跳過出局者，優先傳給連線中的人', () => {
    const g = new HotPotatoLogic(ids, 60000, seededRandom('x'))
    g.alive.delete('b')
    g.setConnected('c', false)
    expect(g.nextHolder('a')).toBe('d')
    g.setConnected('d', false)
    expect(g.nextHolder('a')).toBe('c') // 沒人連線時仍傳給活著的人
    g.setConnected('ghost', true)
    expect(g.connected.has('ghost')).toBe(false)
  })

  it('爆炸時拿著的人出局；寬限內抵達、但輸入早於引爆的傳球仍算', () => {
    const g = new HotPotatoLogic(ids, 60000, seededRandom('x'))
    g.begin(0)
    const h = g.holder!
    // 主畫面在 fuseAt 時刻先跑一格（還在寬限內，不爆）
    expect(g.tick(g.fuseAt + GRACE_MS - 1)).toEqual([])
    // 遲到的傳球：輸入時間在引爆前
    const pass = g.press(h, g.fuseAt - 1)
    expect(pass?.type).toBe('pass')
    const next = g.holder!
    // 輸入時間在引爆後的不算
    expect(g.press(next, g.fuseAt + 1)).toBeNull()
    const ev = blowUp(g)
    expect(ev[0]).toEqual({ type: 'explode', victim: next, round: 1, timeUp: false })
    expect(g.alive.has(next)).toBe(false)
    expect(g.phase).toBe('between')
  })

  it('休息後下一輪重新開始，剩一人勝出', () => {
    const g = new HotPotatoLogic(ids, 600000, seededRandom('y'))
    g.begin(0)
    const order: string[] = []
    let t = 0
    while (!g.isOver()) {
      const ev = blowUp(g)
      t = g.fuseAt + GRACE_MS
      const ex = ev.find((e) => e.type === 'explode')
      if (ex && ex.type === 'explode') order.push(ex.victim)
      if (g.isOver()) break
      const nr = g.tick(t + BREAK_MS)
      expect(nr[0].type).toBe('round')
      expect(g.alive.has(g.holder!)).toBe(true)
    }
    expect(order).toHaveLength(3)
    const winner = ids.find((id) => !order.includes(id))!
    const s = g.scores()
    expect(s[order[0]]).toBe(0)
    expect(s[order[1]]).toBe(1)
    expect(s[order[2]]).toBe(2)
    expect(s[winner]).toBe(4)
    expect(g.details()[winner]).toContain('存活')
    expect(g.details()[order[0]]).toContain('第 1 輪')
  })

  it('2 人也能玩：一爆就分勝負', () => {
    const g = new HotPotatoLogic(['a', 'b'], 60000, seededRandom('z'))
    g.begin(0)
    const h = g.holder!
    expect(g.press(h, 500)?.type).toBe('pass')
    const victim = g.holder!
    expect(victim).not.toBe(h)
    const ev = blowUp(g)
    expect(ev.map((e) => e.type)).toEqual(['explode', 'over'])
    expect(g.scores()[h]).toBeGreaterThan(g.scores()[victim])
  })

  it('時間到：炸彈在誰手上誰出局，其餘存活者同分', () => {
    const g = new HotPotatoLogic(ids, 5000, seededRandom('t'))
    g.begin(0)
    const h = g.holder!
    const ev = g.tick(5000)
    expect(ev[0]).toEqual({ type: 'explode', victim: h, round: 1, timeUp: true })
    expect(ev[1].type).toBe('over')
    const s = g.scores()
    expect(s[h]).toBe(0)
    ids.filter((id) => id !== h).forEach((id) => expect(s[id]).toBe(2))
    expect(g.press(h, 6000)).toBeNull()
  })

  it('休息中時間到：沒人出局，存活者同分', () => {
    const g = new HotPotatoLogic(['a', 'b', 'c'], 20000, seededRandom('u'))
    g.begin(0)
    blowUp(g)
    expect(g.phase).toBe('between')
    const ev = g.tick(20000)
    expect(ev).toEqual([{ type: 'over' }])
    const alive = [...g.alive]
    expect(alive).toHaveLength(2)
    expect(g.scores()[alive[0]]).toBe(g.scores()[alive[1]])
  })

  it('拿著炸彈的人斷線超過 1 秒會自動傳出', () => {
    const g = new HotPotatoLogic(ids, 60000, seededRandom('v'))
    g.begin(0)
    const h = g.holder!
    g.setConnected(h, false)
    expect(g.tick(DISCONNECT_PASS_MS - 1)).toEqual([])
    const ev = g.tick(DISCONNECT_PASS_MS)
    expect(ev[0]).toMatchObject({ type: 'pass', from: h })
    expect(g.holder).not.toBe(h)
  })

  it('開始前與結束後的輸入都不算', () => {
    const g = new HotPotatoLogic(['a', 'b'], 60000, seededRandom('w'))
    expect(g.press('a', 1000)).toBeNull()
    expect(g.tick(1000)).toEqual([])
    g.begin(0)
    expect(g.begin(0)).toEqual([])
  })
})
