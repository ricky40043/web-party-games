// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { draw, type GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import hotdogGame from './index'

beforeAll(() => {
  const ctx2d = new Proxy(
    {
      measureText: (t: string) => ({ width: t.length * 26 }), // 與名牌 26px 中文字寬相當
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

describe('035-hotdog-catch display', () => {
  it('8 人站距 >= 2.3、角色橫向錯開熱狗塔且全員入鏡；浮字每人最多 1 筆且與連擊徽章無重疊', () => {
    const rects: { x: number; y: number; w: number; h: number }[] = []
    const textBoxes: { s: string; x: number; y: number; w: number; h: number }[] = []
    let px = 20
    let lastRect: number[] = []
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
      beginPath() { lastRect = [] },
      closePath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      fillRect() {},
      roundRect(...a: number[]) { lastRect = a },
      fill() {
        if (lastRect.length >= 4) rects.push({ x: lastRect[0], y: lastRect[1], w: lastRect[2], h: lastRect[3] })
      },
      stroke() {},
      strokeText() {},
      measureText: (t: string) => ({ width: draw.measureApprox(t, px) }),
      fillText(t: string, x: number, y: number) {
        const s = String(t)
        const w = draw.measureApprox(s, px)
        textBoxes.push({ s, x: x - w / 2, y: y - px / 2, w, h: px })
      },
    } as unknown as CanvasRenderingContext2D

    const stage = document.createElement('div')
    Object.defineProperty(stage, 'clientWidth', { value: 1920 })
    Object.defineProperty(stage, 'clientHeight', { value: 1080 })
    const players = Array.from({ length: 8 }, (_, i) => ({
      id: `p${i}`,
      name: `長名字選手${i}號`,
      avatar: '',
      emoji: '🌭',
      color: 'red',
      hex: '#ff4d6d',
      character: 'bear',
    }))
    const game = hotdogGame.create({
      gameId: '035-hotdog-catch',
      roundId: 'r',
      stage,
      duration: 60,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('035-display'),
      player: (id: string) => players.find((p) => p.id === id),
      now: () => 1000,
      gameTime: () => 1,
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
    game.start()
    const { pos, look } = game.getPlayCameraPose()
    game.engine.camera.position.copy(pos)
    game.engine.camera.lookAt(look)
    game.engine.camera.updateMatrixWorld(true)

    expect(game.scene3d.spacing).toBeGreaterThanOrEqual(2.3)
    // 3D 名牌實際畫出的寬度不超過站距，8 人不互蓋
    for (const ch of game.chars.values()) expect(ch.labelSprite.scale.x * ch.root.scale.x).toBeLessThanOrEqual(game.scene3d.spacing)
    for (const p of players) {
      const st = game.scene3d.stations.get(p.id)!
      const ch = game.chars.get(p.id)!
      expect(Math.abs(ch.root.position.x - st.x)).toBeGreaterThan(0.3)
      for (const y of [0, 2.2]) {
        const pt = ch.root.localToWorld(new THREE.Vector3(0, y, 0)).project(game.engine.camera)
        expect(Math.abs(pt.x)).toBeLessThan(0.95)
        expect(pt.y).toBeGreaterThan(-0.8)
        expect(pt.y).toBeLessThan(0.76)
      }
      // 每人連觸發兩次浮字，只保留最新 1 筆
      game.pushPopup({ playerId: p.id, text: '很棒！', color: '#3ddc84', at: 900 })
      game.pushPopup({ playerId: p.id, text: '完美！', color: '#ffd23f', at: 1000 })
      game.logic.players.get(p.id)!.combo = 6
    }
    expect(game.popups).toHaveLength(8)

    rects.length = 0
    textBoxes.length = 0
    game.renderHud()
    const popBoxes = textBoxes.filter((b) => b.s === '完美！')
    const comboBoxes = textBoxes.filter((b) => b.s.includes('連擊'))
    expect(popBoxes).toHaveLength(8)
    expect(comboBoxes).toHaveLength(8)

    const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
      a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

    for (let i = 0; i < popBoxes.length; i++) {
      for (let j = i + 1; j < popBoxes.length; j++) {
        expect(overlap(popBoxes[i], popBoxes[j]), `popup ${i} vs ${j}`).toBe(false)
      }
      for (const cb of comboBoxes) {
        expect(overlap(popBoxes[i], cb), `popup ${i} vs combo`).toBe(false)
      }
    }

    game.destroy()
  })
})
