// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { draw, three, type GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import obstacleGame, { createObstacleCameraConfig } from './index'

beforeAll(() => {
  const ctx2d = new Proxy(
    {
      measureText: (t: string) => ({ width: t.length * 12 }),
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

describe('068-obstacle-run display', () => {
  it('8 人開局與拉開差距時，全部跑道頭腳皆在安全框內且前排不被底卡切半', () => {
    const trackW = 8 * 2.6 + 1.6
    const cam = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 200)
    const ctrl = new three.GroupCameraController(createObstacleCameraConfig(trackW))
    const zs = Array.from({ length: 8 }, (_, i) => -trackW / 2 + 2.1 + i * 2.6)

    for (const xs of [zs.map(() => 0), zs.map((_, i) => (i % 2 === 0 ? -8 : 8))]) {
      const targets: three.CameraTarget[] = [
        ...zs.map((z, i) => ({ id: `p${i}`, x: xs[i], y: 0, z, height: 2.4, radius: 1.6, active: true })),
        { id: 'ahead-anchor', x: 11, y: 1.0, z: 0, height: 2.2, radius: 3.0, weight: 0.6, active: true },
      ]
      ctrl.update(cam, targets, 0.016, { snap: true })
      zs.forEach((z, i) => {
        const foot = new THREE.Vector3(xs[i], 0, z).project(cam)
        const head = new THREE.Vector3(xs[i], 2.2, z).project(cam)
        expect(foot.y, `lane ${i} foot y`).toBeGreaterThanOrEqual(-0.77)
        expect(head.y, `lane ${i} head y`).toBeLessThanOrEqual(0.78)
        expect(Math.abs(foot.x), `lane ${i} foot x`).toBeLessThanOrEqual(0.95)
        expect(Math.abs(head.x), `lane ${i} head x`).toBeLessThanOrEqual(0.95)
      })
    }
  })

  it('領先條完整顯示「無敵的大和（狼形態）」含右括號，底卡不硬切名字', () => {
    const texts: string[] = []
    let px = 16
    const g = {
      canvas: { dataset: {} },
      set font(v: string) {
        const m = /(\d+)px/.exec(v)
        if (m) px = Number(m[1])
      },
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      textAlign: 'center',
      textBaseline: 'middle',
      clearRect() {},
      save() {},
      restore() {},
      beginPath() {},
      roundRect() {},
      fill() {},
      stroke() {},
      strokeText() {},
      measureText: (t: string) => ({ width: draw.measureApprox(t, px) }),
      fillText: (t: string) => {
        texts.push(String(t))
      },
    } as unknown as CanvasRenderingContext2D

    const names = [
      '無敵的大和（狼形態）',
      '唱歌的Spark',
      '優雅的Electzy',
      '冷靜的132898',
      '小明',
      '小華',
      '小美',
      '剛睡醒的星野愛（Aelynn）',
    ]
    const stage = document.createElement('div')
    Object.defineProperty(stage, 'clientWidth', { value: 1920 })
    Object.defineProperty(stage, 'clientHeight', { value: 1080 })
    const players = names.map((name, i) => ({
      id: `p${i}`,
      name,
      avatar: '',
      emoji: '🏃',
      color: 'blue',
      hex: '#38bdf8',
      character: 'bear',
    }))
    const game = obstacleGame.create({
      gameId: '068-obstacle-run',
      roundId: 'r',
      stage,
      duration: 45,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('068-display'),
      player: (id: string) => players.find((p) => p.id === id),
      now: () => 1000,
      gameTime: () => 0,
      inputTime: () => 1000,
      createCanvas: () => ({ canvas: document.createElement('canvas'), g, width: 1920, height: 1080 }),
      setTimeout: () => 0,
      setInterval: () => 0,
      addListener() {},
      requestFrame: () => 0,
      sendToPlayers() {},
      end() {},
    } as unknown as GameContext) as any

    game.initialize()
    game.logic.players[0].distance = 201
    game.logic.players[0].score = 350
    texts.length = 0
    game.renderHud()

    const leaderLine = texts.find((t) => t.includes('領先：'))
    expect(leaderLine).toBeTruthy()
    expect(leaderLine).toContain('無敵的大和（狼形態）')

    for (const rendered of texts) {
      if (rendered.includes('領先：')) continue
      for (const full of names) {
        if (rendered !== full && full.startsWith(rendered) && rendered.length >= 2) {
          expect(rendered.endsWith('…'), `hard cut: ${rendered}`).toBe(true)
        }
      }
    }

    // 名字再長也只截名字，分數與距離要完整
    players[0].name = '傳說中的無敵的大和（狼形態）超級無敵長名字選手特別限定紀念版本之究極進化型態'
    texts.length = 0
    game.renderHud()
    expect(texts.find((t) => t.includes('領先：'))).toMatch(/^👑 領先：傳說中.*…　201 分 · 201m$/)

    game.destroy()
  })
})
