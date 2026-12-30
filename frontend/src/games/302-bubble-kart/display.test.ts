// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { draw, type GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import kartGame, { layoutKartLabels } from './index'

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

function mock2d() {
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
    lineJoin: 'round',
    globalAlpha: 1,
    textAlign: 'center',
    textBaseline: 'middle',
    clearRect() {},
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    roundRect() {},
    fill() {},
    stroke() {},
    measureText: (t: string) => ({ width: draw.measureApprox(t, px) }),
    fillText: (t: string) => {
      texts.push(String(t))
    },
  }
  return { g: g as unknown as CanvasRenderingContext2D, texts }
}

describe('302-bubble-kart display', () => {
  const names = [
    '唱歌的Spark',
    '優雅的Electzy',
    '冷靜的132898',
    '無敵的大和（狼形態）',
    '剛睡醒的星野愛（Aelynn）',
    '小明',
    '小華',
    '小美',
  ]

  it('隱藏所有 3D 車手名牌，且長名字在 HUD 中先縮字不硬截、重疊標籤自動上下錯開', () => {
    const stage = document.createElement('div')
    Object.defineProperty(stage, 'clientWidth', { value: 1920 })
    Object.defineProperty(stage, 'clientHeight', { value: 1080 })
    const players = names.map((name, i) => ({
      id: `p${i}`,
      name,
      avatar: '',
      emoji: '🏎️',
      color: 'blue',
      hex: '#38bdf8',
      character: 'bear',
    }))
    const hud = mock2d()
    const quiet = new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) })
    const game = kartGame.create({
      gameId: '302-bubble-kart',
      roundId: 'r',
      stage,
      duration: 60,
      players,
      options: {},
      audio: quiet,
      random: seededRandom('302-display'),
      player: (id: string) => players.find((p) => p.id === id),
      now: () => 1000,
      gameTime: () => 0,
      inputTime: () => 1000,
      createCanvas: () => ({ canvas: document.createElement('canvas'), g: hud.g, width: 1920, height: 1080 }),
      setTimeout: () => 0,
      setInterval: () => 0,
      addListener() {},
      requestFrame: () => 0,
      sendToPlayers() {},
      end() {},
    } as unknown as GameContext) as any

    game.initialize()

    const sprites: THREE.Sprite[] = []
    game.engine.scene.traverse((obj: THREE.Object3D) => {
      if ((obj as THREE.Sprite).isSprite) sprites.push(obj as THREE.Sprite)
    })
    for (const sp of sprites) {
      expect(sp.visible).toBe(false)
    }

    hud.texts.length = 0
    game.renderHud()
    for (const full of ['唱歌的Spark', '優雅的Electzy', '冷靜的132898']) {
      expect(hud.texts.some((t) => t.includes(full)), `expected ${full} in ${hud.texts.join('|')}`).toBe(true)
    }
    for (const rendered of hud.texts) {
      const cleaned = rendered.replace(/^#\d+\s+|^🎥\s+/, '')
      for (const full of names) {
        if (cleaned !== full && full.startsWith(cleaned) && cleaned.length >= 2) {
          expect(rendered.endsWith('…'), `hard cut found: ${rendered}`).toBe(true)
        }
      }
    }

    const stacked = layoutKartLabels(
      [
        { id: 'a', rank: 1, name: '唱歌的Spark', hex: '#38bdf8', sx: 960, sy: 400 },
        { id: 'b', rank: 2, name: '優雅的Electzy', hex: '#f43f5e', sx: 960, sy: 404 },
      ],
      draw.measureApprox,
    )
    expect(Math.abs(stacked[0].sy - stacked[1].sy)).toBeGreaterThanOrEqual(26)

    // 8 台車擠在畫面頂端：名牌仍兩兩不重疊，看得出誰是誰
    const crowded = layoutKartLabels(
      players.map((p, i) => ({ id: p.id, rank: i + 1, name: p.name, hex: '#38bdf8', sx: 940 + i * 5, sy: 100 + i * 3 })),
      draw.measureApprox,
    )
    expect(crowded).toHaveLength(8)
    crowded.forEach((a, i) => {
      expect(a.sy).toBeGreaterThanOrEqual(96)
      for (const b of crowded.slice(i + 1)) expect(Math.abs(a.sy - b.sy), `${a.text} vs ${b.text}`).toBeGreaterThanOrEqual(26)
    })

    game.destroy()
  })
})
