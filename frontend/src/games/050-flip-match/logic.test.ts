import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CARD_FRONT_ROTATION, drawFrontCanvas } from './scene3d'
import { seededRandom } from '@/sdk/random'
import { FlipMatchLogic, MISS_SHOW, PAIRS, TURN_TIME, cellLabel } from './logic'

const make = (ids = ['a', 'b', 'c'], seed = 'x') => new FlipMatchLogic(ids, 60, seededRandom(seed))

/** 找出一對相同與一組不同的牌 */
function pairOf(g: FlipMatchLogic, skip = new Set<number>()): [number, number] {
  for (let i = 0; i < g.cards.length; i++) {
    if (skip.has(i) || g.cards[i].owner) continue
    for (let j = i + 1; j < g.cards.length; j++) {
      if (!skip.has(j) && !g.cards[j].owner && g.cards[i].symbol === g.cards[j].symbol) return [i, j]
    }
  }
  throw new Error('no pair')
}
function missOf(g: FlipMatchLogic): [number, number] {
  for (let i = 0; i < g.cards.length; i++)
    for (let j = i + 1; j < g.cards.length; j++)
      if (!g.cards[i].owner && !g.cards[j].owner && g.cards[i].symbol !== g.cards[j].symbol) return [i, j]
  throw new Error('no miss')
}

describe('050 翻牌記憶', () => {
  it.each([false, true])('牌面圖案用不透明顏色畫（配錯 = %s）', (miss) => {
    const drawn: [string, string][] = []
    const g = new Proxy({ fillStyle: '' } as Record<string, unknown>, {
      get: (t, k) => (k === 'fillText' ? (s: string) => drawn.push([s, String(t.fillStyle)]) : k in t ? t[k as string] : () => {}),
    })
    drawFrontCanvas({ getContext: () => g } as unknown as HTMLCanvasElement, 'A1', '🍎', undefined, miss)
    expect(drawn.find(([s]) => s === '🍎')?.[1]).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('牌翻開後圖案朝上、不鏡像；蓋著時朝下', () => {
    const card = new THREE.Group()
    const front = new THREE.Object3D()
    front.rotation.copy(CARD_FRONT_ROTATION)
    card.add(front)
    const dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).transformDirection(front.matrixWorld)
    card.updateMatrixWorld(true)
    expect(dir(0, 0, 1).y).toBeCloseTo(-1)
    card.rotation.z = Math.PI
    card.updateMatrixWorld(true)
    expect(dir(0, 0, 1).y).toBeCloseTo(1)
    expect(dir(1, 0, 0).x).toBeCloseTo(1) // 圖案右邊在畫面右邊
    expect(dir(0, 1, 0).z).toBeCloseTo(-1) // 圖案上緣離鏡頭較遠
  })

  it('牌組是 10 對、每個圖案剛好兩張，同種子同牌局', () => {
    const g = make()
    expect(g.cards).toHaveLength(20)
    const count = new Map<string, number>()
    g.cards.forEach((c) => count.set(c.symbol, (count.get(c.symbol) ?? 0) + 1))
    expect(count.size).toBe(PAIRS)
    expect([...count.values()].every((n) => n === 2)).toBe(true)
    expect(make().cards.map((c) => c.symbol)).toEqual(g.cards.map((c) => c.symbol))
    expect(cellLabel(0)).toBe('A1')
    expect(cellLabel(19)).toBe('D5')
  })

  it('只有輪到的人能翻；同一張、已配對的牌、超出範圍都不算', () => {
    const g = make()
    expect(g.current).toBe('a')
    expect(g.tap('b', 0, 0.1).kind).toBe('ignored')
    expect(g.tap('a', 99, 0.1).kind).toBe('ignored')
    expect(g.tap('a', 0, 0.1).kind).toBe('first')
    expect(g.tap('a', 0, 0.2).kind).toBe('ignored')
  })

  it('配對成功得 1 分、可再翻且重新計時', () => {
    const g = make()
    const [x, y] = pairOf(g)
    g.tap('a', x, 1)
    const r = g.tap('a', y, 2)
    expect(r.kind).toBe('match')
    expect(g.pairs.get('a')).toBe(1)
    expect(g.current).toBe('a')
    expect(g.turnStart).toBe(2)
    expect(g.tick(2 + TURN_TIME - 0.01)).toBeNull()
    expect(g.tap('a', x, 3).kind).toBe('ignored') // 已配對
  })

  it('配錯亮 1 秒後蓋回並換下一位，亮牌期間不能再翻', () => {
    const g = make()
    const [x, y] = missOf(g)
    g.tap('a', x, 1)
    expect(g.tap('a', y, 1.5).kind).toBe('miss')
    expect(g.isFaceUp(x)).toBe(true)
    expect(g.tap('a', pairOf(g)[0], 1.8).kind).toBe('ignored')
    expect(g.tick(1.5 + MISS_SHOW - 0.01)).toBeNull()
    expect(g.tick(1.5 + MISS_SHOW)).toEqual({ kind: 'turn', playerId: 'b' })
    expect(g.isFaceUp(x)).toBe(false)
    expect(g.pairs.get('a')).toBe(0)
  })

  it('逾時跳過，翻開的一張蓋回；最後一位之後輪回第一位', () => {
    const g = make(['a', 'b'])
    g.tap('a', 0, 1)
    expect(g.tick(TURN_TIME)).toEqual({ kind: 'timeout', playerId: 'a' })
    expect(g.current).toBe('b')
    expect(g.isFaceUp(0)).toBe(false)
    g.tick(TURN_TIME * 2)
    expect(g.current).toBe('a')
  })

  it('斷線的人輪到時跳過；輪到他時斷線立刻換人；全員斷線停在原位', () => {
    const g = make(['a', 'b', 'c'])
    g.disconnect('b', 0.5)
    g.tick(TURN_TIME)
    expect(g.current).toBe('c')
    expect(g.disconnect('c', 7)).toEqual({ kind: 'turn', playerId: 'a' })
    expect(g.turnStart).toBe(7)
    g.disconnect('a', 8)
    expect(g.current).toBe('a')
    g.reconnect('b')
    g.tick(8 + TURN_TIME)
    expect(g.current).toBe('b')
  })

  it('開局第一位不在線就從下一位開始', () => {
    const g = make(['a', 'b'])
    g.disconnect('a', 0)
    const h = make(['a', 'b'])
    h.connected.delete('a')
    h.begin(0)
    expect(h.current).toBe('b')
    expect(g.current).toBe('b')
  })

  it('全部配完就結束，分數 = 配對數；同分相同', () => {
    const g = make(['a', 'b'])
    expect(g.scores()).toEqual({ a: 0, b: 0 })
    let t = 0
    for (let k = 0; k < PAIRS; k++) {
      const [x, y] = pairOf(g)
      g.tap('a', x, (t += 0.1))
      g.tap('a', y, (t += 0.1))
    }
    expect(g.isOver(t)).toBe(true)
    expect(g.scores()).toEqual({ a: PAIRS, b: 0 })
    expect(g.details().a).toBe(`${PAIRS} 對`)
    expect(g.tick(t)).toBeNull()
  })

  it('時間到就結束、不能再翻', () => {
    const g = make()
    expect(g.isOver(59.9)).toBe(false)
    expect(g.isOver(60)).toBe(true)
    expect(g.tap('a', 0, 60).kind).toBe('ignored')
  })
})

it('全員離線後第一個回來的人立即有完整回合，逾時不再接受遲到的翻牌', () => {
  const g = make(['a', 'b'])
  g.disconnect('b', 1)
  g.disconnect('a', 2)
  expect(g.tap('a', 0, 3).kind).toBe('ignored')
  g.reconnect('b', 7)
  expect(g.current).toBe('b')
  expect(g.turnRemaining(7)).toBe(TURN_TIME)
  const [x, y] = pairOf(g)
  expect(g.tap('b', x, 8).kind).toBe('first')
  g.reconnect('a', 9)
  expect(g.tap('b', y, 7 + TURN_TIME).kind).toBe('ignored')
  g.tick(7 + TURN_TIME)
  expect(g.current).toBe('a')
})
