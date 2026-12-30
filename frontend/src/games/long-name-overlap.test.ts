import { expect, it, vi } from 'vitest'
import { loadGame } from './registry'

type Text = { t: string; left: number; right: number; y: number }
/** 只記錄文字左右緣的 2D context：全形以字級、其他以 0.58 倍字級估寬。 */
function recorder() {
  const texts: Text[] = []
  const s: Record<string, any> = { font: '16px x', textAlign: 'left' }
  const width = (t: string) => [...t].reduce((w, c) => w + (c.codePointAt(0)! > 255 ? 1 : 0.58), 0) * Number(/([\d.]+)px/.exec(s.font)![1])
  const api: Record<string, unknown> = {
    measureText: (t: string) => ({ width: width(t) }),
    fillText(t: string, x: number, y: number) {
      const w = width(t), left = s.textAlign === 'center' ? x - w / 2 : s.textAlign === 'right' ? x - w : x
      texts.push({ t, left, right: left + w, y })
    },
    createLinearGradient: () => ({ addColorStop() {} }),
  }
  const g = new Proxy(s, { get: (t, k) => api[k as string] ?? t[k as string] ?? (() => {}) }) as unknown as CanvasRenderingContext2D
  return { g, texts }
}
const roster = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `拍照很兇的星野愛Vega${i}`, avatar: '', emoji: '🐻', color: 'red', hex: '#f00', character: 'bear' }))
const stub = async (id: string, n: number, fields: Record<string, unknown>) => {
  const players = roster(n)
  const ctx = { players, duration: 60, options: {}, player: (p: string) => players.find((q) => q.id === p), createCanvas: vi.fn(), audio: {} }
  return Object.assign((await loadGame(id)).create(ctx as never), { ctx, ...fields }) as any
}

it('075 被滾石擋住的人並排時，標記上的長名字不互蓋', async () => {
  const { g, texts } = recorder()
  // 兩人判定範圍貼在一起時，畫面上約相距 145px
  const at = [800, 945]
  const game = await stub('075-boulder-escape', 2, {
    hud: { g, width: 1920, height: 1080 }, started: true, now: 5, podiumStartAt: null,
    logic: { scrollSpeed: () => 1, aliveCount: () => 2, survivorBonus: 0, players: at.map((x, i) => ({ id: `p${i}`, alive: true, body: { x: 0, y: x }, boostTimer: 0, inMud: false })) },
    currentRanks: () => [], occludedByBoulder: () => true,
  })
  let i = 0
  game.project = () => ({ x: at[i++], y: 900, ok: true })
  game.renderHud()
  const [a, b] = texts.filter((x) => /拍照/.test(x.t))
  expect(a!.right).toBeLessThan(b!.left)
})
