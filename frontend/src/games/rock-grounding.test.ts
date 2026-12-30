// @vitest-environment jsdom
/** 所有用到岩壁模型的場景：岩壁腳下要有地面，而且底邊確實埋進去。 */
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import type { GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import { hostArtStyle } from '@/sdk/three/art-style'
import { AssetManager, type ModelPlacement } from '@/sdk/three/asset-system'
import { ROCK_SHELL_ID } from '@/sdk/three/rock-shell'
import { DETAILED_THEMES } from '@/sdk/three/detailed-themes'
import { loadGame } from './registry'

const scenes: Array<{ scene: THREE.Object3D; placements: ModelPlacement[] }> = []
beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as never
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
  for (const k of ['error', 'warn', 'log'] as const) vi.spyOn(console, k).mockImplementation(() => {})
  vi.spyOn(AssetManager.prototype, 'placeModel').mockImplementation(async function (this: AssetManager, id, placements) {
    const batch = new THREE.Group()
    if (id === ROCK_SHELL_ID) scenes.push({ scene: this.root, placements: [...placements] })
    return batch
  })
})
afterEach(() => { scenes.length = 0 })

// 2D 畫布的替身：任何方法都能呼叫
const paint: any = new Proxy(function () {}, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : paint),
  set: () => true,
  apply: () => paint,
})

async function open(id: string, n: number) {
  hostArtStyle.setGlobalStyle('detailed')
  const game = await loadGame(id)
  const stage = document.createElement('div')
  Object.defineProperty(stage, 'clientWidth', { value: 1920 })
  Object.defineProperty(stage, 'clientHeight', { value: 1080 })
  const quiet = new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) })
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: '玩家' + i, avatar: '🐻', emoji: '🐻', color: 'red', hex: '#ff4d6d', character: 'bear' }))
  const g = game.create({
    gameId: id, roundId: 'r', stage, duration: 60, players, options: {}, audio: quiet, random: seededRandom(id + n),
    player: (p: string) => players.find((q) => q.id === p), now: () => 1000, gameTime: () => 0, inputTime: () => 1000,
    createCanvas: () => ({ canvas: document.createElement('canvas'), g: paint, width: 1920, height: 1080 }),
    setTimeout: () => 0, setInterval: () => 0, addListener() {}, requestFrame: () => 0, sendToPlayers() {}, end() {},
  } as unknown as GameContext) as unknown as { initialize(): void; start(): void; destroy(): void }
  g.initialize()
  g.start()
  await new Promise((r) => setTimeout(r, 150))
  return g
}

/** 岩壁底邊有高低缺口（最高約整塊的 9%），埋得比這淺就會露出縫隙。 */
const RAGGED = 0.09
const WIDTH = 3.564 // 模型原始高度，用來換算腳下五個取樣點
const FEET = [[0, 1.55], [-2, 1.55], [2, 1.55], [0, -0.9], [0, -3.3]] as const

const topOf = (o: THREE.Object3D) => { while (o.parent) o = o.parent; return o }
function floorAt(root: THREE.Object3D, x: number, z: number): number | null {
  const solid: THREE.Mesh[] = []
  root.traverseVisible((o) => { if (o instanceof THREE.Mesh && !o.userData.isSkyDome) solid.push(o) })
  const hits = new THREE.Raycaster(new THREE.Vector3(x, 60, z), new THREE.Vector3(0, -1, 0)).intersectObjects(solid, false)
  return hits.length ? hits[hits.length - 1]!.point.y : null
}

it.each([
  '067-kart-dash', '068-obstacle-run', '090-turntable', '091-coin-corral', '099-snow-brawl', '101-dragon-raid',
  '102-stinger-stomp', '105-castle-crash', '112-mountain-relay', '114-returning-disc', '129-snowball-arena',
])('%s 的岩壁不懸空', async (id) => {
  const g = await open(id, 8)
  expect(scenes.length).toBeGreaterThan(0)
  const roots = [...new Set(scenes.map((s) => topOf(s.scene)))]
  roots.forEach((r) => r.updateMatrixWorld(true))
  const floating: string[] = []
  for (const { scene, placements } of scenes) for (const p of placements) {
    const own = topOf(scene), base = p.y ?? 0
    let grounded = 0
    for (const [fx, fz] of FEET) {
      const k = p.height / WIDTH
      const at = new THREE.Vector3(fx * k * (p.scaleX ?? 1), 0, fz * k * (p.scaleZ ?? 1)).applyAxisAngle(new THREE.Vector3(0, 1, 0), p.rotationY ?? 0)
      const x = p.x + at.x, z = p.z + at.z
      const here = floorAt(own, x, z)
      // 前景地面以外的部分，畫面上看到的是獨立背景層的地面；背景層遮不住前景，底邊落到那個高度即可
      const floor = here ?? roots.filter((r) => r !== own).map((r) => floorAt(r, x, z)).find((y) => y !== null) ?? null
      if (floor === null) continue
      grounded++
      const need = here === null ? floor : floor - RAGGED * p.height
      if (base > need + 0.001) floating.push(`(${p.x.toFixed(0)},${p.z.toFixed(0)}) 底 ${base}，應不高於 ${need.toFixed(2)}`)
    }
    if (grounded < 3) floating.push(`(${p.x.toFixed(0)},${p.z.toFixed(0)}) 腳下沒有地面`)
  }
  g.destroy()
  expect(floating).toEqual([])
})

it('共用佈景（060、076 等）的岩壁都埋過底邊缺口', () => {
  const GROUND = -0.32 // 060、076 與同類場景的地面高度
  const rocks = Object.values(DETAILED_THEMES).flatMap((t) => t.props.filter((p) => p.id === ROCK_SHELL_ID))
  expect(rocks.length).toBeGreaterThanOrEqual(4)
  for (const r of rocks) expect(r.yOffset ?? 0).toBeLessThanOrEqual(GROUND - RAGGED * r.height)
})
