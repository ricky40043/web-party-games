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
  logic: any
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
  const game = await loadGame('224-ball-sorting-line')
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
    gameId: '224-ball-sorting-line',
    roundId: 'r',
    stage,
    duration: 45,
    players,
    options: {},
    audio: quiet,
    random: seededRandom('224-' + n),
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

function expectInFrame(camera: THREE.Camera, v: THREE.Vector3, label: string) {
  const p = v.clone().project(camera)
  expect(p.z, `${label} z`).toBeGreaterThan(-1)
  expect(p.z, `${label} z`).toBeLessThan(1)
  expect(Math.abs(p.x), `${label} x`).toBeLessThan(0.95)
  expect(p.y, `${label} y`).toBeGreaterThan(-0.8)
  expect(p.y, `${label} y`).toBeLessThan(0.76)
}

describe('224-ball-sorting-line visual', () => {
  it('8 人開局與 4 人同擠一站都在安全框內，同站兩人螢幕 X 錯開且後排不被前排遮擋', async () => {
    const g = await open(8)
    g.engine.scene.updateMatrixWorld(true)
    g.engine.camera.updateMatrixWorld(true)

    for (const [id, c] of g.chars) {
      expectInFrame(g.engine.camera, c.root.localToWorld(new THREE.Vector3(0, 0, 0)), `${id} foot`)
      expectInFrame(g.engine.camera, c.root.localToWorld(new THREE.Vector3(0, 1.9, 0)), `${id} head`)
    }
    for (const x of [-6.8, -2, 2, 6.8]) {
      expectInFrame(g.engine.camera, new THREE.Vector3(x, 1.5, -2.5), `basket ${x}`)
    }

    // 確認每站 2 人的螢幕 X 間距 > 0.08 NDC，且後排臉胸不被前排包圍盒遮擋
    const eye = g.engine.camera.getWorldPosition(new THREE.Vector3())
    for (let st = 0; st < 4; st++) {
      const members = g.logic.ids.filter((id: string) => g.logic.players[id].cursor === st)
      expect(members).toHaveLength(2)
      const [backId, frontId] = members.sort(
        (a: string, b: string) => g.chars.get(a)!.root.position.z - g.chars.get(b)!.root.position.z,
      )
      const back = g.chars.get(backId)!.root
      const front = g.chars.get(frontId)!.root
      const bx = back.position.clone().project(g.engine.camera).x
      const fx = front.position.clone().project(g.engine.camera).x
      expect(Math.abs(fx - bx), `station ${st} screen x spread`).toBeGreaterThan(0.08)

      const frontBox = new THREE.Box3().setFromObject(front).expandByScalar(0.05)
      for (const y of [0.9, 1.3]) {
        const target = back.localToWorld(new THREE.Vector3(0, y, 0))
        const ray = new THREE.Ray(eye, target.clone().sub(eye).normalize())
        const hit = ray.intersectBox(frontBox, new THREE.Vector3())
        expect(hit && hit.distanceTo(eye) < target.distanceTo(eye), `station ${st} back blocked @${y}`).toBeFalsy()
      }
    }

    // 極端情境：4 人擠在同一個工位
    for (const id of g.logic.ids.slice(0, 4)) g.logic.players[id].cursor = 1
    for (let i = 0; i < 40; i++) g.update(0.05, 1.0)
    g.engine.scene.updateMatrixWorld(true)
    for (const [id, c] of g.chars) {
      expectInFrame(g.engine.camera, c.root.localToWorld(new THREE.Vector3(0, 0, 0)), `crowd ${id} foot`)
      expectInFrame(g.engine.camera, c.root.localToWorld(new THREE.Vector3(0, 1.9, 0)), `crowd ${id} head`)
    }

    g.destroy()
  })
})
