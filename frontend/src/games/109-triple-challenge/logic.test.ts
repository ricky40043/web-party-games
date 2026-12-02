import { describe, expect, it } from 'vitest'
import { seededRandom } from '@/sdk/random'
import {
  ASK_SEC,
  EstimateStage,
  GO_WINDOW,
  INPUT_SEC,
  makeOptions,
  MEM_ROUND_SEC,
  MemoryStage,
  rankAwards,
  RANK_SEC,
  REACT_PENALTY,
  ReactionStage,
  reactionPoints,
  SEQ_LEN,
  SHOW_SEC,
  STAGE_SEC,
  stageStart,
  EST_ROUND_SEC,
  TOTAL_SEC,
  TripleLogic,
} from './logic'

const ids = ['a', 'b', 'c']

describe('109 三連冠挑戰：排名獎勵', () => {
  it('依分數給 10/7/5/3/2/1，第 6 名之後都是 1', () => {
    const pts = new Map([
      ['p1', 50],
      ['p2', 40],
      ['p3', 30],
      ['p4', 20],
      ['p5', 10],
      ['p6', 5],
      ['p7', 3],
      ['p8', 1],
    ])
    const a = rankAwards(pts)
    expect([...a.values()]).toEqual([10, 7, 5, 3, 2, 1, 1, 1])
  })

  it('同分同名次，下一名跳號', () => {
    const a = rankAwards(new Map([['x', 9], ['y', 9], ['z', 4]]))
    expect(a.get('x')).toBe(10)
    expect(a.get('y')).toBe(10)
    expect(a.get('z')).toBe(5)
  })

  it('0 分以下不給獎勵', () => {
    const a = rankAwards(new Map([['x', 0], ['y', -2], ['z', 3]]))
    expect(a.get('z')).toBe(10)
    expect(a.get('x')).toBe(0)
    expect(a.get('y')).toBe(0)
  })
})

describe('109 反應關', () => {
  it('變色前按是偷跑扣分，變色後按對得分、越快越多', () => {
    const s = new ReactionStage(ids, seededRandom(1))
    expect(s.press('a', 'red', 0.2).kind).toBe('bad')
    expect(s.points.get('a')).toBe(REACT_PENALTY)
    // 同一輪不能再按
    expect(s.press('a', 'red', 0.3).kind).toBe('ignored')
    s.tick(s.waitDur + 0.01)
    expect(s.phase).toBe('go')
    const go = s.phaseAt
    expect(s.press('b', s.color, go + 0.3).kind).toBe('good')
    const wrong = ['red', 'blue', 'green', 'yellow'].find((c) => c !== s.color)!
    expect(s.press('c', wrong, go + 0.2).kind).toBe('bad')
    expect(s.points.get('b')).toBe(reactionPoints(0.3))
    expect(s.points.get('c')).toBe(REACT_PENALTY)
    expect(reactionPoints(0.2)).toBeGreaterThan(reactionPoints(0.8))
    expect(reactionPoints(5)).toBe(1)
  })

  it('延遲到達的按鍵若按下時間早於變色，算偷跑', () => {
    const s = new ReactionStage(ids, seededRandom(2))
    s.tick(s.waitDur + 0.05)
    expect(s.press('a', s.color, s.phaseAt - 0.1).kind).toBe('bad')
  })

  it('全員作答提早結算；時間到也結算並進下一輪', () => {
    const s = new ReactionStage(ids, seededRandom(3))
    s.tick(s.waitDur)
    const go = s.phaseAt
    ids.forEach((id) => s.press(id, s.color, go + 0.4))
    s.tick(go + 0.41)
    expect(s.phase).toBe('result')
    const s2 = new ReactionStage(ids, seededRandom(4))
    s2.tick(s2.waitDur)
    s2.tick(s2.phaseAt + GO_WINDOW + 0.01)
    expect(s2.phase).toBe('result')
    s2.tick(100)
    expect(s2.trial).toBeGreaterThan(1)
  })
})

describe('109 記憶關', () => {
  it('展示中不能按；依序按對每個 +1，全對再加速度獎勵', () => {
    const s = new MemoryStage(ids, seededRandom(5))
    expect(s.press('a', `s${s.seq[0]}`, 0.5).kind).toBe('ignored')
    s.tick(SHOW_SEC)
    expect(s.phase).toBe('input')
    for (let k = 0; k < SEQ_LEN; k++) s.press('a', `s${s.seq[k]}`, SHOW_SEC + 1 + k * 0.1)
    expect(s.progress.get('a')!.doneAt).not.toBeNull()
    expect(s.points.get('a')).toBeGreaterThan(SEQ_LEN + 4)
    // b 第二個按錯：只拿 1 分，之後不能再按
    s.press('b', `s${s.seq[0]}`, SHOW_SEC + 1)
    const wrong = [0, 1, 2, 3, 4, 5].find((i) => i !== s.seq[1])!
    expect(s.press('b', `s${wrong}`, SHOW_SEC + 1.2).kind).toBe('bad')
    expect(s.press('b', `s${s.seq[1]}`, SHOW_SEC + 1.3).kind).toBe('ignored')
    expect(s.points.get('b')).toBe(1)
  })

  it('序列 4 個不重複，35 秒放得下 3 輪', () => {
    const s = new MemoryStage(ids, seededRandom(6))
    expect(new Set(s.seq).size).toBe(SEQ_LEN)
    expect(MEM_ROUND_SEC * 3).toBeLessThanOrEqual(STAGE_SEC)
    s.tick(SHOW_SEC + INPUT_SEC + 0.01)
    expect(s.phase).toBe('result')
  })
})

describe('109 估算關', () => {
  it('選項含正確數量、4 個不重複且由小到大', () => {
    const rnd = seededRandom(7)
    for (let n = 15; n <= 70; n++) {
      const o = makeOptions(n, rnd)
      expect(o).toHaveLength(4)
      expect(new Set(o).size).toBe(4)
      expect(o).toContain(n)
      expect(o.slice().sort((a, b) => a - b)).toEqual(o)
    }
  })

  it('選最接近的得分，選錯 0 分；每人一題只能答一次', () => {
    const s = new EstimateStage(ids, seededRandom(8))
    expect(s.dots).toHaveLength(s.count)
    const right = s.correctIndex
    const wrong = (right + 1) % 4
    expect(s.press('a', `o${right}`, 1).kind).toBe('good')
    expect(s.press('a', `o${right}`, 1.2).kind).toBe('ignored')
    expect(s.press('b', `o${wrong}`, 1).kind).toBe('bad')
    expect(s.points.get('a')).toBeGreaterThan(0)
    expect(s.points.get('b')).toBe(0)
    expect(EST_ROUND_SEC * 4).toBeLessThanOrEqual(STAGE_SEC)
    s.tick(ASK_SEC)
    expect(s.phase).toBe('result')
  })
})

describe('109 整場流程', () => {
  it('三關＋三次排名放得進 120 秒', () => {
    expect(TOTAL_SEC).toBeLessThanOrEqual(120)
  })

  it('依時間切換關卡、排名，三關獎勵加總為原始分數', () => {
    const L = new TripleLogic(ids, 120, seededRandom(9))
    let ev = L.update(0)
    expect(ev.some((e) => e.type === 'stageStart')).toBe(true)
    expect(L.stage!.kind).toBe('reaction')
    // 反應關：a 偷跑一次（負分）、b 按對
    L.press('a', 'red', 0.1)
    const rs = L.stage as ReactionStage
    L.update(rs.waitDur + 0.01)
    L.press('b', rs.color, rs.phaseAt + 0.3)
    ev = L.update(STAGE_SEC)
    expect(L.phase).toBe('rank')
    expect(ev.find((e) => e.type === 'stageEnd')).toBeTruthy()
    expect(L.totals.get('b')).toBe(10)
    expect(L.totals.get('a')).toBe(0)
    // 排名畫面期間按鍵無效
    expect(L.press('b', 'red', STAGE_SEC + 1).kind).toBe('ignored')
    L.update(stageStart(1))
    expect(L.stage!.kind).toBe('memory')
    const ms = L.stage as MemoryStage
    L.update(stageStart(1) + SHOW_SEC)
    L.press('c', `s${ms.seq[0]}`, stageStart(1) + SHOW_SEC + 0.5)
    L.update(stageStart(2))
    expect(L.stage!.kind).toBe('estimate')
    expect(L.totals.get('c')).toBe(10)
    const es = L.stage as EstimateStage
    L.press('a', `o${es.correctIndex}`, stageStart(2) + 1)
    L.update(stageStart(2) + STAGE_SEC + RANK_SEC - 0.1)
    expect(L.over).toBe(false)
    L.update(TOTAL_SEC)
    expect(L.over).toBe(true)
    expect(L.scores()).toEqual({ a: 10, b: 10, c: 10 })
    expect(L.details().a).toBe('①0 ②0 ③10')
  })

  it('時間跳過整段也會補做結算並結束', () => {
    const L = new TripleLogic(ids, 120, seededRandom(10))
    L.update(0)
    L.update(500)
    expect(L.over).toBe(true)
    expect(L.stageAwards).toHaveLength(1)
    expect(Object.keys(L.scores())).toEqual(ids)
  })

  it('沒人按的話大家都 0 分', () => {
    const L = new TripleLogic(['a', 'b'], 120, seededRandom(11))
    for (let t = 0; t <= TOTAL_SEC; t += 0.5) L.update(t)
    expect(L.over).toBe(true)
    expect(L.scores()).toEqual({ a: 0, b: 0 })
  })
})
