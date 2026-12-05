// 開發用：視覺品質量測（不進正式 bundle）。
// 用正式的 GameRuntime 跑每款遊戲，量「角色在 1080p 畫面上的高度」與「背景單調程度」，並留縮圖。
import * as THREE from 'three'
import { catalogById } from '../src/catalog'
import { GameRuntime } from '../src/sdk/runtime'
import { PartyCharacter } from '../src/sdk/three/characters'
import { PartyThreeEngine } from '../src/sdk/three/engine'
import type { ResolvedGame, RosterPlayer } from '../src/sdk/types'

const modules = import.meta.glob<{ default: ResolvedGame }>('../src/games/*/index.ts')
const loaders = Object.fromEntries(Object.entries(modules).map(([p, l]) => [p.split('/').at(-2)!, l]))

// 攔截共用 SDK：記下最後一個 render 的引擎、每一個有在更新的角色（遊戲程式不用改）
let engine: PartyThreeEngine | null = null
const chars = new Set<PartyCharacter>()
const origRender = PartyThreeEngine.prototype.render
PartyThreeEngine.prototype.render = function (this: PartyThreeEngine) {
  engine = this
  return origRender.call(this)
}
// 有些遊戲用自己的鏡頭直接呼叫 renderer.render：記下最後一次畫的場景與鏡頭
let lastDraw: { r: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.Camera } | null = null
// three.js 的 render 是建構時掛在實例上的，不在 prototype：在引擎建立（建構子會呼叫 resize）時包裝實例
const wrapped = new WeakSet<object>()
const origResize = PartyThreeEngine.prototype.resize
PartyThreeEngine.prototype.resize = function (this: PartyThreeEngine) {
  const r = this.renderer
  if (r && !wrapped.has(r)) {
    wrapped.add(r)
    const f = r.render.bind(r)
    r.render = (scene: THREE.Object3D, cam: THREE.Camera) => {
      if ((scene as THREE.Scene).isScene) lastDraw = { r, scene: scene as THREE.Scene, cam }
      return f(scene, cam)
    }
  }
  return origResize.call(this)
}
const origUpdate = PartyCharacter.prototype.update
PartyCharacter.prototype.update = function (this: PartyCharacter, dt: number) {
  chars.add(this)
  return origUpdate.call(this, dt)
}

const COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ffd23f', '#9b5de5', '#ff8c1a', '#ff70c6', '#22d3ee']
const COLOR_KEYS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan']
const SPECIES = ['bunny', 'bear', 'cat', 'frog', 'fox', 'penguin', 'panda', 'chick']
const NAMES = ['害羞的跳跳兔', '慵懶的大熊', '浮誇的喵喵', '低調的呱呱', '神秘的小狐', '興奮的企鵝', '優雅的圓仔', '傳說中的小雞']
const roster = (n: number): RosterPlayer[] =>
  Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: NAMES[i], avatar: '', color: COLOR_KEYS[i], hex: COLORS[i], character: SPECIES[i], emoji: '🐾' }) as unknown as RosterPlayer)

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const stage = document.getElementById('stage')!
const thumbs: { id: string; url: string; flag: boolean }[] = []

function inScene(obj: THREE.Object3D, scene: THREE.Scene) {
  for (let o: THREE.Object3D | null = obj; o; o = o.parent) {
    if (!o.visible) return false
    if (o === scene) return true
  }
  return false
}

/** 角色在 1080p 畫面上的高度（不含名牌）；完全在畫面外回傳 -1 */
function projectedHeight(c: PartyCharacter, cam: THREE.Camera) {
  const box = new THREE.Box3()
  c.root.updateWorldMatrix(true, true)
  c.root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || (o as THREE.Sprite).isSprite || !m.geometry) return
    m.geometry.computeBoundingBox()
    box.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld))
  })
  if (box.isEmpty()) return -1
  let minX = 9, maxX = -9, minY = 9, maxY = -9
  const v = new THREE.Vector3()
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    v.set(x, y, z).project(cam)
    minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y)
  }
  if (maxX < -1 || minX > 1 || maxY < -1 || minY > 1) return -1
  centers.push({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 })
  return ((Math.min(maxY, 1) - Math.max(minY, -1)) / 2) * 1080
}
let centers: { x: number; y: number }[] = []

/** 背景單調程度：最大單一色塊佔比、前三色佔比、色塊數、邊緣密度 */
function frameStats(px: Uint8Array, w: number, h: number) {
  const bins = new Map<number, number>()
  let n = 0, edges = 0
  const lum = (i: number) => px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11
  for (let y = 2; y < h - 2; y += 3) for (let x = 2; x < w - 2; x += 3) {
    const i = (y * w + x) * 4
    const k = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4)
    bins.set(k, (bins.get(k) ?? 0) + 1)
    n++
    if (Math.abs(lum(i) - lum(i + 8)) + Math.abs(lum(i) - lum(i + w * 8)) > 24) edges++
  }
  const sorted = [...bins.values()].sort((a, b) => b - a)
  return {
    dominant: sorted[0] / n,
    top3: (sorted[0] + (sorted[1] ?? 0) + (sorted[2] ?? 0)) / n,
    colorBins: sorted.filter((c) => c / n > 0.002).length,
    edgeDensity: edges / n,
  }
}

;(window as any).auditGames = Object.keys(loaders).sort()
;(window as any).auditGame = async (id: string, want: number) => {
  stage.replaceChildren()
  chars.clear()
  engine = null
  lastDraw = null
  const def = (await loaders[id]()).default
  const meta = catalogById[id]
  const n = Math.max(meta?.minPlayers ?? 2, Math.min(want, meta?.maxPlayers ?? 8))
  const errors: string[] = []
  const onErr = (e: ErrorEvent) => errors.push(String(e.message))
  window.addEventListener('error', onErr)
  const rt = new GameRuntime({ game: def, roundId: 'audit-' + id, practice: true, players: roster(n), stage, sendToPlayers: () => {}, onResult: () => {} })
  try {
    await rt.init()
    await sleep(500)
    rt.start()
    await sleep(2600)
    if (!lastDraw) return { id, n, error: '沒有 WebGL 畫面', errors }
    const draw = lastDraw as { r: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.Camera }
    const usesEngine = !!engine && (engine as PartyThreeEngine).scene === draw.scene
    if (usesEngine) (engine as PartyThreeEngine).render()
    else draw.r.render(draw.scene, draw.cam)
    const gl = draw.r.getContext()
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight
    const px = new Uint8Array(w * h * 4)
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px)
    const eng = { scene: draw.scene, canvas: draw.r.domElement }
    const cam = draw.cam as THREE.PerspectiveCamera
    cam.updateMatrixWorld()
    centers = []
    const heights = [...chars].filter((c) => inScene(c.root, eng.scene)).map((c) => projectedHeight(c, cam))
    const on = heights.filter((x) => x >= 0).sort((a, b) => a - b)
    // 縮圖（WebGL 畫面上下顛倒，畫進 canvas 時翻回來）
    const tw = 480, th = 270
    const full = document.createElement('canvas'); full.width = w; full.height = h
    const img = new ImageData(new Uint8ClampedArray(px.buffer), w, h)
    full.getContext('2d')!.putImageData(img, 0, 0)
    const tc = document.createElement('canvas'); tc.width = tw; tc.height = th
    const tg = tc.getContext('2d')!
    tg.translate(0, th); tg.scale(1, -1); tg.drawImage(full, 0, 0, tw, th)
    // HUD（2D 疊層）也畫上，才看得出排名條與文字是否擋住
    tg.setTransform(1, 0, 0, 1, 0, 0)
    stage.querySelectorAll('canvas').forEach((c) => { if (c !== eng.canvas) tg.drawImage(c, 0, 0, tw, th) })
    const stats = frameStats(px, w, h)
    // 角色群在畫面上的位置：中心偏移（0 = 正中央、1 = 邊緣）與涵蓋範圍（佔畫面寬高比例）
    const cx = centers.reduce((a, c) => a + c.x, 0) / Math.max(1, centers.length)
    const cy = centers.reduce((a, c) => a + c.y, 0) / Math.max(1, centers.length)
    const spreadX = centers.length ? (Math.max(...centers.map((c) => c.x)) - Math.min(...centers.map((c) => c.x))) / 2 : 0
    const spreadY = centers.length ? (Math.max(...centers.map((c) => c.y)) - Math.min(...centers.map((c) => c.y))) / 2 : 0
    const median = on.length ? on[Math.floor(on.length / 2)] : -1
    const res = {
      id, n, chars: heights.length, onScreen: on.length,
      minH: on.length ? Math.round(on[0]) : -1, medianH: Math.round(median), maxH: on.length ? Math.round(on.at(-1)!) : -1,
      centerX: Math.round(cx * 100) / 100, centerY: Math.round(cy * 100) / 100,
      spreadX: Math.round(spreadX * 100) / 100, spreadY: Math.round(spreadY * 100) / 100,
      camDist: Math.round(cam.position.distanceTo(new THREE.Vector3(0, 0, 0)) * 10) / 10, fov: (cam as THREE.PerspectiveCamera).fov,
      ...Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, Math.round(v * 1000) / 1000])),
      errors,
    }
    const offCenter = Math.hypot(cx, cy) > 0.45
    thumbs.push({ id: `${id}  角色${res.medianH}px  中心(${cx.toFixed(1)},${cy.toFixed(1)})  主色${Math.round(stats.dominant * 100)}%`, url: tc.toDataURL('image/jpeg', 0.8), flag: (median >= 0 && median < 90) || offCenter || on.length < heights.length })
    return res
  } catch (e) {
    return { id, n, error: String(e), errors }
  } finally {
    window.removeEventListener('error', onErr)
    rt.destroy()
  }
}

/** 把縮圖拼成總覽圖（每張 16 款），回傳張數 */
;(window as any).buildSheet = (page: number) => {
  const sheet = document.getElementById('sheet')!
  stage.style.display = 'none'
  sheet.style.display = 'block'
  sheet.replaceChildren()
  for (const t of thumbs.slice(page * 16, page * 16 + 16)) {
    const cell = document.createElement('div'); cell.className = 'cell'
    const im = document.createElement('img'); im.src = t.url
    const lb = document.createElement('div'); lb.className = 'lbl' + (t.flag ? ' bad' : ''); lb.textContent = t.id
    cell.append(im, lb); sheet.append(cell)
  }
  return Math.ceil(thumbs.length / 16)
}
