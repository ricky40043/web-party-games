// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import type { GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import { hostArtStyle } from '@/sdk/three/art-style'
import type { PartyThreeEngine } from '@/sdk/three/engine'
import type { PartyCharacter } from '@/sdk/three/characters'
import { loadGame } from '../registry'

interface Scene {
  engine: PartyThreeEngine
  field: THREE.Group
  chars: Map<string, PartyCharacter>
  reelPlanes: Map<string, THREE.Mesh>
  update(dt: number, now: number): void
  destroy(): void
}

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as never
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
  for (const k of ['error', 'warn', 'log'] as const) vi.spyOn(console, k).mockImplementation(() => {})
})

async function open(n: number) {
  hostArtStyle.setGlobalStyle('detailed')
  const game = await loadGame('220-product-castle')
  const stage = document.createElement('div')
  Object.defineProperty(stage, 'clientWidth', { value: 1920 })
  Object.defineProperty(stage, 'clientHeight', { value: 1080 })
  const quiet = new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) })
  const players = Array.from({ length: n }, (_, i) => ({
    id: 'p' + i,
    name: '玩家' + i,
    avatar: '🐻',
    emoji: '🐻',
    color: 'red',
    hex: '#ff4d6d',
    character: 'bear',
  }))
  const g = game.create({
    gameId: '220-product-castle',
    roundId: 'r',
    stage,
    duration: 45,
    players,
    options: {},
    audio: quiet,
    random: seededRandom('220-' + n),
    player: (p: string) => players.find((q) => q.id === p),
    now: () => 1000,
    gameTime: () => 0,
    inputTime: () => 1000,
    createCanvas: () => ({ canvas: document.createElement('canvas'), g: null, width: 1920, height: 1080 }),
    setTimeout: () => 0,
    setInterval: () => 0,
    addListener() {},
    requestFrame: () => 0,
    sendToPlayers() {},
    end() {},
  } as unknown as GameContext) as unknown as Scene & { initialize(): void; start(): void }
  g.initialize()
  g.start()
  for (let i = 0; i < 80; i++) g.update(0.05, 0.5)
  return g
}

const under = (o: THREE.Object3D | null, roots: Set<THREE.Object3D>) => {
  for (; o; o = o.parent) if (roots.has(o)) return true
  return false
}

function expectInFrame(camera: THREE.Camera, v: THREE.Vector3, label: string) {
  const p = v.clone().project(camera)
  expect(p.z, `${label} z`).toBeGreaterThan(-1)
  expect(p.z, `${label} z`).toBeLessThan(1)
  expect(Math.abs(p.x), `${label} x`).toBeLessThan(0.95)
  expect(p.y, `${label} y`).toBeGreaterThan(-0.8)
  expect(p.y, `${label} y`).toBeLessThan(0.76)
}

describe('220-product-castle visual', () => {
  it.each([2, 4, 8])('%i 人時全員、數字看板與雙城都在安全框內，且數字與角色臉部互不遮擋', async (n) => {
    const g = await open(n)
    g.engine.scene.updateMatrixWorld(true)
    g.engine.camera.updateMatrixWorld(true)

    const eye = g.engine.camera.getWorldPosition(new THREE.Vector3())
    const charRoots = new Set<THREE.Object3D>([...g.chars.values()].map((c) => c.root))
    const allMeshes: THREE.Mesh[] = []
    g.field.traverseVisible((o) => {
      if (o instanceof THREE.Mesh) allMeshes.push(o)
    })

    for (const [id, c] of g.chars) {
      expectInFrame(g.engine.camera, c.root.localToWorld(new THREE.Vector3(0, 0, 0)), `${n}p ${id} foot`)
      expectInFrame(g.engine.camera, c.root.localToWorld(new THREE.Vector3(0, 1.9, 0)), `${n}p ${id} head`)

      // 射向角色臉部（y=1.2），不得被看板或其他實心物件遮擋
      const face = c.root.localToWorld(new THREE.Vector3(0, 1.2, 0))
      const fDir = face.clone().sub(eye)
      const fHits = new THREE.Raycaster(eye, fDir.clone().normalize(), 0, fDir.length() - 0.12)
        .intersectObjects(allMeshes.filter((m) => !under(m, charRoots)), false)
      expect(fHits, `${n}p ${id} face blocked`).toEqual([])

      // 射向數字面板中心，不得被任何角色或他物遮擋
      const plane = g.reelPlanes.get(id)!
      const center = plane.getWorldPosition(new THREE.Vector3())
      expectInFrame(g.engine.camera, center, `${n}p ${id} reel`)
      const rDir = center.clone().sub(eye)
      const rHits = new THREE.Raycaster(eye, rDir.clone().normalize(), 0, rDir.length() - 0.08)
        .intersectObjects(allMeshes.filter((m) => m !== plane), false)
      expect(rHits, `${n}p ${id} reel blocked`).toEqual([])
    }

    for (const x of [-8.5, 8.5]) {
      expectInFrame(g.engine.camera, new THREE.Vector3(x, 0, -3.5), `${n}p castle ${x} base`)
      expectInFrame(g.engine.camera, new THREE.Vector3(x, 4.0, -3.5), `${n}p castle ${x} top`)
    }

    g.destroy()
  })
})
