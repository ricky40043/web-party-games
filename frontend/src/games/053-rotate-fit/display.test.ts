// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { draw, three, type GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import rotateFitGame from './index'
import { buildWorkshopScene } from './scene3d'

const LONG_NAMES = [
  '傳說中的漩渦鳴人（仙人模式）',
  '膨脹的Avatar Sample C',
  '剛睡醒的星野愛超級無敵長名字選手（Aelynn）',
  '會發電的初音未來特別限定版',
  '發光的Victoria Rubin',
  '香噴噴的芙莉蓮魔法使',
  '香噴噴的Perseus',
  '軟綿綿的Yuduki',
]

beforeAll(() => {
  const ctx2d = new Proxy(
    {
      measureText: (t: string) => ({ width: draw.measureApprox(t, 20) }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    },
    {
      get: (target, prop) => (prop in target ? (target as Record<PropertyKey, unknown>)[prop] : () => undefined),
      set: () => true,
    },
  )
  HTMLCanvasElement.prototype.getContext = ((type: string) => (type === '2d' ? ctx2d : null)) as never
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
  for (const k of ['error', 'warn', 'log'] as const) vi.spyOn(console, k).mockImplementation(() => {})
})

interface ScreenBox {
  x0: number
  x1: number
  y0: number
  y1: number
}

function projectPoint(cam: THREE.PerspectiveCamera, pt: THREE.Vector3, w = 1920, h = 1080) {
  const p = pt.clone().project(cam)
  return { x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, z: p.z }
}

function projectSprite(cam: THREE.PerspectiveCamera, sprite: THREE.Sprite): ScreenBox {
  const center = sprite.getWorldPosition(new THREE.Vector3())
  const scale = sprite.getWorldScale(new THREE.Vector3())
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion)
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion)
  const corners = [
    center.clone().addScaledVector(right, -scale.x / 2).addScaledVector(up, -scale.y / 2),
    center.clone().addScaledVector(right, scale.x / 2).addScaledVector(up, -scale.y / 2),
    center.clone().addScaledVector(right, -scale.x / 2).addScaledVector(up, scale.y / 2),
    center.clone().addScaledVector(right, scale.x / 2).addScaledVector(up, scale.y / 2),
  ].map((c) => projectPoint(cam, c))
  return {
    x0: Math.min(...corners.map((c) => c.x)),
    x1: Math.max(...corners.map((c) => c.x)),
    y0: Math.min(...corners.map((c) => c.y)),
    y1: Math.max(...corners.map((c) => c.y)),
  }
}

function projectObjectBox(cam: THREE.PerspectiveCamera, obj: THREE.Object3D): ScreenBox {
  const box = new THREE.Box3().setFromObject(obj)
  const xs = [box.min.x, box.max.x]
  const ys = [box.min.y, box.max.y]
  const zs = [box.min.z, box.max.z]
  const pts: { x: number; y: number }[] = []
  for (const x of xs) for (const y of ys) for (const z of zs) pts.push(projectPoint(cam, new THREE.Vector3(x, y, z)))
  return {
    x0: Math.min(...pts.map((c) => c.x)),
    x1: Math.max(...pts.map((c) => c.x)),
    y0: Math.min(...pts.map((c) => c.y)),
    y1: Math.max(...pts.map((c) => c.y)),
  }
}

function overlaps(a: ScreenBox, b: ScreenBox) {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0
}

describe('053-rotate-fit display', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('%i 人最寬名字在 fov=42、16:9 下：名牌不遮自己 A1/A2/B1/B2 與拼圖框、前排名牌不遮後排拼圖框、全部在畫面內且名牌互不重疊', (count) => {
    const players = LONG_NAMES.slice(0, count).map((name, i) => ({
      id: `p${i}`,
      name,
      avatar: '',
      emoji: '🧩',
      color: 'blue',
      hex: '#38bdf8',
      character: 'bear',
    }))
    const workshop = buildWorkshopScene(players, seededRandom('053-display'))
    workshop.root.updateMatrixWorld(true)

    const cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 200)
    cam.position.copy(workshop.camBasePos)
    cam.lookAt(workshop.camBaseLook)
    cam.updateMatrixWorld(true)
    cam.updateProjectionMatrix()

    const labelBoxes: { id: string; box: ScreenBox }[] = []
    const boardBoxes: { id: string; box: ScreenBox }[] = []

    for (const p of players) {
      const ch = workshop.chars.get(p.id)!
      const st = workshop.stations.get(p.id)!
      const sprite = (ch as unknown as { labelSprite?: THREE.Sprite }).labelSprite
      expect(sprite, `${p.id} 缺少 3D labelSprite`).toBeTruthy()
      const lBox = projectSprite(cam, sprite!)
      const bBox = projectObjectBox(cam, st.boardGroup)
      labelBoxes.push({ id: p.id, box: lBox })
      boardBoxes.push({ id: p.id, box: bBox })

      // (c-1) 名牌完全在 1920×1080 畫面內
      expect(lBox.x0, `${p.id} 名牌左超框`).toBeGreaterThanOrEqual(0)
      expect(lBox.x1, `${p.id} 名牌右超框`).toBeLessThanOrEqual(1920)
      expect(lBox.y0, `${p.id} 名牌上超框`).toBeGreaterThanOrEqual(0)
      expect(lBox.y1, `${p.id} 名牌下超框`).toBeLessThanOrEqual(1080)

      // (a-1) 名牌與自己的拼圖框 0 重疊
      expect(
        overlaps(lBox, bBox),
        `${p.id} 名牌重疊自己拼圖框: label=[${lBox.x0.toFixed(1)}..${lBox.x1.toFixed(1)}, ${lBox.y0.toFixed(1)}..${lBox.y1.toFixed(1)}] board=[${bBox.x0.toFixed(1)}..${bBox.x1.toFixed(1)}, ${bBox.y0.toFixed(1)}..${bBox.y1.toFixed(1)}]`,
      ).toBe(false)

      // (a-2) 名牌與自己 4 個格號（A1/A2/B1/B2）0 重疊
      st.tiles.forEach((tile, idx) => {
        const tBox = projectObjectBox(cam, tile.labelMesh)
        expect(
          overlaps(lBox, tBox),
          `${p.id} 名牌遮住格號 #${idx}: label=[${lBox.y0.toFixed(1)}..${lBox.y1.toFixed(1)}] cell=[${tBox.y0.toFixed(1)}..${tBox.y1.toFixed(1)}]`,
        ).toBe(false)
      })
    }

    // (b) 前排名牌與後排拼圖板外框 0 重疊
    const front0 = Math.ceil(count / 2)
    for (let front = front0; front < count; front++) {
      for (let back = 0; back < front0; back++) {
        expect(
          overlaps(labelBoxes[front].box, boardBoxes[back].box),
          `前排 p${front} 名牌遮住後排 p${back} 拼圖框`,
        ).toBe(false)
      }
    }

    // (c-2) 8 張名牌兩兩互不重疊
    for (let i = 0; i < labelBoxes.length; i++) {
      for (let j = i + 1; j < labelBoxes.length; j++) {
        expect(
          overlaps(labelBoxes[i].box, labelBoxes[j].box),
          `p${i} 與 p${j} 名牌互撞`,
        ).toBe(false)
      }
    }
  })

  it('頒獎時名牌回到自己頭上的正常大小與高度', () => {
    const stage = document.createElement('div')
    const players = LONG_NAMES.map((name, i) => ({ id: `p${i}`, name, avatar: '', emoji: '🧩', color: 'blue', hex: '#38bdf8', character: 'bear' }))
    const game = rotateFitGame.create({
      gameId: '053-rotate-fit', roundId: 'r', stage, duration: 60, players, options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('053-podium'),
      player: (id: string) => players.find((p) => p.id === id),
      now: () => 1000, gameTime: () => 1, inputTime: () => 1000,
      createCanvas: () => { const canvas = document.createElement('canvas'); return { canvas, g: canvas.getContext('2d'), width: 1920, height: 1080 } },
      setTimeout: () => 0, setInterval: () => 0, addListener() {}, requestFrame: () => 0, sendToPlayers() {}, end() {},
    } as unknown as GameContext) as any
    game.initialize()
    game.start()
    const plate = (id: string) => {
      const ch = game.workshop.chars.get(id)
      return { zoom: ch.labelZoom, y: ch.labelSprite.position.y }
    }
    const normalY = (new three.PartyCharacter(players[0]!, 0) as any).labelSprite.position.y
    expect(plate('p0').zoom).toBeLessThan(1)
    expect(plate('p0').y).toBeGreaterThan(normalY + 1)
    game.enterPodium(10)
    for (const p of players) {
      expect(plate(p.id).zoom).toBeCloseTo(1)
      expect(plate(p.id).y).toBeCloseTo(normalY)
    }
    game.destroy()
  })
})
