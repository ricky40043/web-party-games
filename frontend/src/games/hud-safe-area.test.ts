// @vitest-environment jsdom
/**
 * 主畫面右側有兩個平台介面會蓋住遊戲：右上角設定齒輪與「加入房號」側標。
 * 這支測試把每一款從開局跑到頒獎，記下 Canvas 上所有固定的文字、面板與圖片，落進那兩塊範圍就失敗。
 * 同一趟 8 人局也量名牌：名牌離別人的頭比離自己近，觀眾就會認錯人。調鏡頭、站位或 label-stack 時會擋下來。
 * 新遊戲被擋下時：右側面板用 `draw.safeRight(top, bottom)` 算右緣；DOM 遊戲沿用 `--ps-safe-top`／`--ps-safe-side`。
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { catalog } from '@/catalog'
import { OVERLAYS, safeRight, W, H } from '@/sdk/draw'
import { ensurePartyStageStyles } from '@/sdk/party-stage'
import { seededRandom } from '@/sdk/random'
import { PartyThreeEngine } from '@/sdk/three/engine'
import type { GameContext } from '@/sdk'
import { loadGame } from './registry'

type Box = [number, number, number, number]
type Kind = 'text' | 'panel' | 'image' | 'sprite'

/** 刻意保留的例外，要寫原因。 */
const ALLOWED: Record<string, { why: string; match: RegExp }> = {
  '092-produce-pick': { why: '背景的雲，不是資訊', match: /^text ☁️/ },
  '299-snowcraft': { why: '另有新版預覽在進行，這版先不動', match: /^(panel|text 綠衣剩)/ },
}

let sink: ((kind: Kind, box: Box, label: string) => void) | null = null

/** 只記錄位置的 2D context：中日韓字以字級、其他字以 0.56 倍字級估寬。 */
function recorder(record: boolean) {
  let m = [1, 0, 0, 1, 0, 0]
  let path: number[][] = []
  let rounded = false
  const stack: [number[], Record<string, unknown>][] = []
  const s: Record<string, any> = { font: '16px x', textAlign: 'left', textBaseline: 'alphabetic', globalAlpha: 1, fillStyle: '#000', strokeStyle: '#000', lineWidth: 1 }
  const pt = (x: number, y: number) => [m[0]! * x + m[2]! * y + m[4]!, m[1]! * x + m[3]! * y + m[5]!]
  const mul = (a: number, b: number, c: number, d: number, e: number, f: number) => {
    const [A, B, C, D, E, F] = m as Box & number[]
    m = [A! * a + C! * b, B! * a + D! * b, A! * c + C! * d, B! * c + D! * d, A! * e + C! * f + E!, B! * e + D! * f + F!]
  }
  const px = () => Number(/([\d.]+)px/.exec(s.font)?.[1] ?? 16)
  const width = (t: string) => [...String(t)].reduce((w, c) => w + (c.charCodeAt(0) > 0x2e7f || c.length > 1 ? px() : px() * 0.56), 0)
  const box = (x: number, y: number, w: number, h: number) => [pt(x, y), pt(x + w, y), pt(x, y + h), pt(x + w, y + h)]
  const emit = (kind: Kind, pts: number[][], label: string) => {
    if (!record || !sink || s.globalAlpha < 0.03) return
    const xs = pts.map((p) => p[0]!), ys = pts.map((p) => p[1]!)
    sink(kind, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], label)
  }
  const add = (pts: number[][]) => { path.push(...pts); rounded = false }
  const noop = () => {}
  const gradient = () => ({ addColorStop: noop })
  const pixels = (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
  const api: Record<string, unknown> = {
    save() { stack.push([m, { ...s }]) },
    restore() { const q = stack.pop(); if (q) { m = q[0]; Object.assign(s, q[1]) } },
    translate: (x: number, y: number) => mul(1, 0, 0, 1, x, y),
    scale: (x: number, y: number) => mul(x, 0, 0, y, 0, 0),
    rotate: (a: number) => mul(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0),
    transform: mul,
    setTransform(a: unknown, b = 0, c = 0, d = 1, e = 0, f = 0) { m = typeof a === 'number' ? [a, b, c, d, e, f] : [1, 0, 0, 1, 0, 0] },
    resetTransform() { m = [1, 0, 0, 1, 0, 0] },
    measureText: (t: string) => ({ width: width(t), actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 4 }),
    fillText(t: string, x: number, y: number, max = Infinity) {
      if (!String(t).trim()) return
      const w = Math.min(width(t), max)
      const x0 = s.textAlign === 'center' ? x - w / 2 : s.textAlign === 'right' || s.textAlign === 'end' ? x - w : x
      const y0 = s.textBaseline === 'middle' ? y - px() / 2 : s.textBaseline === 'top' ? y : y - px() * 0.85
      emit('text', box(x0, y0, w, px()), String(t))
    },
    beginPath() { path = []; rounded = false },
    moveTo: (x: number, y: number) => add([pt(x, y)]),
    lineTo: (x: number, y: number) => add([pt(x, y)]),
    rect: (x: number, y: number, w: number, h: number) => add(box(x, y, w, h)),
    arc: (x: number, y: number, r: number) => add(box(x - r, y - r, 2 * r, 2 * r)),
    ellipse: (x: number, y: number, a: number, b: number) => add(box(x - a, y - b, 2 * a, 2 * b)),
    roundRect(x: number, y: number, w: number, h: number) { rounded = path.length === 0; path.push(...box(x, y, w, h)) },
    // 面板一律是圓角矩形；其他圖形是場景，不算
    fill() { if (rounded) emit('panel', path, String(s.fillStyle)) },
    drawImage(_i: unknown, ...a: number[]) {
      const [x, y, w, h] = a.length >= 8 ? a.slice(4) : a.length >= 4 ? a : [a[0], a[1], 100, 100]
      emit('image', box(x!, y!, w!, h!), 'image')
    },
    createLinearGradient: gradient, createRadialGradient: gradient, createConicGradient: gradient, createPattern: () => null,
    getImageData: (_x: number, _y: number, w: number, h: number) => pixels(w, h), createImageData: pixels,
    getTransform: () => ({ a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }), getLineDash: () => [], isPointInPath: () => false,
  }
  return new Proxy(s, { get: (t, k) => (k in api ? api[k as string] : k in t ? t[k as string] : noop), set: (t, k, v) => { t[k as string] = v; return true } })
}

const engines = new Set<PartyThreeEngine>()

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = function (this: any, kind: string) {
    if (kind !== '2d') return null
    const g = (this.__g ??= recorder(!!this.__hud))
    Object.defineProperty(g, 'canvas', { value: this, configurable: true })
    return g
  } as never
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
  for (const k of ['error', 'warn', 'log'] as const) vi.spyOn(console, k).mockImplementation(() => {})
  const render = PartyThreeEngine.prototype.render
  PartyThreeEngine.prototype.render = function (...a) { engines.add(this); return render.apply(this, a) }
})
afterEach(() => { sink = null })

/** 3D 場景裡的文字牌投影回畫面座標。 */
function scanSprites() {
  for (const e of engines) {
    e.camera.updateMatrixWorld(true)
    e.scene.updateMatrixWorld(true)
    e.scene.traverseVisible((o) => {
      if (!(o instanceof THREE.Sprite) || !(o.material.map instanceof THREE.CanvasTexture)) return
      const at = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), size = new THREE.Vector3().setFromMatrixScale(o.matrixWorld)
      const depth = -at.clone().applyMatrix4(e.camera.matrixWorldInverse).z
      if (depth < 0.1) return
      const k = H / 2 / Math.tan((e.camera.fov * Math.PI) / 360) / depth
      at.project(e.camera)
      const x = ((at.x + 1) * W) / 2, y = ((1 - at.y) * H) / 2
      sink?.('sprite', [x - (size.x * k) / 2, y - (size.y * k) / 2, x + (size.x * k) / 2, y + (size.y * k) / 2], o.name)
    })
  }
}

/** 名牌錯認統計：shown 是量到的名牌數，wrong 是離別人的頭比離自己近的。 */
const plates = { shown: 0, wrong: 0 }
const total = { shown: 0, wrong: 0 }

function scanPlates() {
  for (const e of engines) {
    e.scene.updateMatrixWorld(true)
    const found: { head: number; plate: number }[] = []
    e.scene.traverseVisible((o) => {
      if (!o.userData.partyCharacterAudit) return
      const plate = o.children.find((c) => c instanceof THREE.Sprite && c.visible)
      if (!plate) return
      const x = (v: THREE.Vector3) => ((v.project(e.camera).x + 1) * W) / 2
      found.push({ head: x(o.localToWorld(new THREE.Vector3(0, 1.75, 0))), plate: x(plate.getWorldPosition(new THREE.Vector3())) })
    })
    // 名牌只在 6 人以上靠近時才會左右錯開
    if (found.length < 6) continue
    for (const a of found) {
      const own = Math.abs(a.plate - a.head)
      const other = Math.min(...found.filter((b) => b !== a).map((b) => Math.abs(a.plate - b.head)))
      plates.shown++
      // 20px 內看起來仍在自己頭上；多 8px 才算明顯偏向別人
      if (own > 20 && own > other + 8) plates.wrong++
    }
  }
}

async function play(id: string, n: number) {
  const seen = new Map<string, { steps: Set<number>; box: number[] }>()
  let t = 0, step = 0
  let timers: { at: number; fn: () => void }[] = []
  sink = (kind, b, label) => {
    // 蓋滿大半個畫面的是背景或場景，不是角落面板
    if (kind !== 'text' && (b[2] - b[0] > 900 || b[3] - b[1] > 960)) return
    for (const [zone, o] of Object.entries(OVERLAYS)) {
      if (b[2] <= o.left || b[0] >= o.right || b[3] <= o.top || b[1] >= o.bottom) continue
      const mid = [b[0] + b[2], b[1] + b[3]].map((v) => Math.round(v / 24))
      const key = `${kind} ${kind === 'text' ? label.replace(/[\d.]+/g, '#') : ''}→${zone}@${mid}`
      const hit = seen.get(key) ?? { steps: new Set(), box: b.map(Math.round) }
      hit.steps.add(step)
      seen.set(key, hit)
    }
  }
  engines.clear()
  plates.shown = plates.wrong = 0
  const game = await loadGame(id)
  const stage = document.createElement('div')
  document.body.append(stage)
  Object.defineProperty(stage, 'clientWidth', { value: W })
  Object.defineProperty(stage, 'clientHeight', { value: H })
  const hexes = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ffd23f', '#9b5de5', '#ff8c1a', '#ff70c6', '#22d3ee']
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `冷靜的玩家${i + 1}`, avatar: '🐻', emoji: '🐻', color: 'red', hex: hexes[i]!, character: 'bear' }))
  const quiet = new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : k === 'bgmBeat' || k === 'getOutputNode' ? () => null : () => undefined) })
  const duration = game.meta.timeLimit ?? game.meta.duration
  const ctx = {
    gameId: id, roundId: 'r', practice: true, practiceCalibrated: new Set<string>(), stage, duration, players,
    options: Object.fromEntries((game.meta.options ?? []).map((o) => [o.key, o.default])),
    player: (p: string) => players.find((q) => q.id === p),
    inputTime: (i: { timestamp: number }) => i.timestamp, now: () => 1000 + t * 1000, gameTime: () => t, random: seededRandom(id + n),
    createCanvas() {
      const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H, __hud: true })
      stage.append(canvas)
      return { canvas, g: canvas.getContext('2d'), width: W, height: H }
    },
    after(s: number, fn: () => void) { const e = { at: t + s, fn }; timers.push(e); return () => { timers = timers.filter((x) => x !== e) } },
    setTimeout(fn: () => void, ms: number) { timers.push({ at: t + ms / 1000, fn }); return 1 },
    setInterval: () => 0, addListener() {}, requestFrame: () => 0, sendToPlayers() {}, end() {}, audio: quiet,
  }
  const g = game.create(ctx as unknown as GameContext)
  await g.initialize()
  g.update(0, 0)
  await Promise.race([g.beforeStart?.(), new Promise((r) => setTimeout(r, 20))]).catch(() => {})
  g.start()
  let done = false
  const dt = Math.max(0.5, duration / 40)
  for (; t < duration + 14 && !done; step++) {
    t += dt
    const due = timers.filter((e) => e.at <= t)
    timers = timers.filter((e) => e.at > t)
    due.forEach((e) => e.fn())
    for (let k = 1; k <= 2; k++) g.update(0.1, t - dt + (dt * k) / 2)
    if (step % 4 === 0) scanSprites()
    if (step % 3 === 0) scanPlates()
    done = !!g.getResult?.()
  }
  g.destroy()
  stage.remove()
  // 停在同一處三個時間點以上才是固定介面；路過的角色與飄字不算
  return [...seen].filter(([, h]) => h.steps.size >= 3).map(([k, h]) => `${n} 人：${k} [${h.box}]`)
}

describe('右側安全區', () => {
  it('safeRight 讓開齒輪與房號側標，其他高度可以用到接近右緣', () => {
    expect(safeRight(20, 70)).toBeLessThan(OVERLAYS.gear.left)
    expect(safeRight(100, 200)).toBeLessThan(OVERLAYS.joinTag.left)
    expect(safeRight(20, 400)).toBe(safeRight(20, 70))
    expect(safeRight(400, 900)).toBe(W - 24)
  })

  it.each(catalog.map((g) => g.gameId))('%s 的固定文字與面板不會被齒輪或房號側標蓋住', async (id) => {
    const hits = [...(await play(id, 2)), ...(await play(id, 8))]
    expect(hits.filter((h) => !ALLOWED[id]?.match.test(h.replace(/^\d 人：/, '')))).toEqual([])
    // 最後一趟是 8 人局。角色交錯的瞬間難免有幾塊來不及移回，超過一成就是持續認錯人
    total.shown += plates.shown
    total.wrong += plates.wrong
    expect(plates.wrong, `${plates.shown} 塊名牌有 ${plates.wrong} 塊離別人比離自己近`).toBeLessThanOrEqual(plates.shown * 0.1)
  }, 30000)

  it('全部遊戲合計，離別人比離自己近的名牌不到千分之三', () => {
    expect(total.wrong, `${total.shown} 塊中有 ${total.wrong} 塊`).toBeLessThanOrEqual(total.shown * 0.003)
  })
})

describe('DOM 舞台的右側留白', () => {
  const sources = import.meta.glob<string>('./*/index.ts', { query: '?raw', import: 'default', eager: true })
  const staged = Object.entries(sources).filter(([, s]) => s.includes('ensurePartyStageStyles'))
  /** 收集 css 裡選到 selector 的規則；窄螢幕（手機直向）沒有側標，不算。 */
  const rules = (css: string, selector: RegExp) => {
    let media = '', out: string[] = []
    for (const [, head, body] of css.matchAll(/([^{}]+)\{(?:([^{}]*)\})?/g)) {
      if (/@container|@media/.test(head!)) media = head!
      const sel = head!.split(/@container[^{]*/).at(-1)!
      if (selector.test(sel) && !/max-width: *(560|760)px/.test(media)) out.push(body ?? '')
    }
    return out
  }

  it('共用樣式的頂欄與內容都用共用留白變數', () => {
    ensurePartyStageStyles()
    const css = document.getElementById('wpg-party-stage-css')!.textContent!
    // 齒輪離右緣 10px、寬 40px；側標寬為舞台的 1.75%
    expect(Number(/--ps-safe-top: (\d+)px/.exec(css)![1])).toBeGreaterThanOrEqual(58)
    expect(Number(/--ps-safe-side: max\(14px, ([\d.]+)cqw\)/.exec(css)![1])).toBeGreaterThan(1.75)
    for (const [sel, name] of [[/\.ps-header\s*$/, '--ps-safe-top'], [/\.ps-main\s*$/, '--ps-safe-side']] as const) {
      const padded = rules(css, sel).filter((b) => b.includes('padding'))
      expect(padded.length).toBeGreaterThanOrEqual(2)
      for (const b of padded) expect(b).toContain(`var(${name})`)
    }
  })

  it('找得到 15 款 DOM 遊戲', () => expect(staged.length).toBeGreaterThanOrEqual(15))

  it.each(staged)('%s 沒有把共用留白蓋掉', (_file, source) => {
    for (const body of rules(source, /\.ps-main\b/)) expect(body).not.toMatch(/padding(-right)?:/)
    for (const body of rules(source, /-header\s*$/)) {
      const right = /padding-right:\s*([^;]+)/.exec(body)?.[1] ?? /padding:\s*(?:\S+)\s+([^\s;]+)/.exec(body)?.[1]
      if (right) expect(right === 'var(--ps-safe-top)' || Number.parseFloat(right) >= 50, `頂欄右側留白 ${right}`).toBe(true)
    }
  })
})
