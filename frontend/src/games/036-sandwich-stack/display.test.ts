// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { draw, type GameContext } from '@/sdk'
import { seededRandom } from '@/sdk/random'
import sandwichGame from './index'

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

describe('036-sandwich-stack display', () => {
  it('8 人浮字每人最多 1 筆、高對比膠囊兩兩無重疊，桌前名牌不硬截字', () => {
    const boxes: { s: string; x: number; y: number; w: number; h: number }[] = []
    const texts: string[] = []
    const allBoxes: { s: string; x: number; y: number; w: number; h: number }[] = []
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
      roundRect(...a: number[]) { lastRect = a },
      fill() {},
      stroke() {},
      fillRect() {},
      strokeText() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      measureText: (t: string) => ({ width: draw.measureApprox(t, px) }),
      fillText(t: string) {
        const s = String(t)
        texts.push(s)
        if (lastRect.length >= 4) allBoxes.push({ s, x: lastRect[0], y: lastRect[1], w: lastRect[2], h: lastRect[3] })
        if ((s.includes('太早／太晚') || s.includes('蓋錯時機')) && lastRect.length >= 4) {
          boxes.push({ s, x: lastRect[0], y: lastRect[1], w: lastRect[2], h: lastRect[3] })
        }
      },
    } as unknown as CanvasRenderingContext2D

    const names = [
      '優雅的Kanami',
      '香噴噴的喵喵',
      '偷偷摸摸的大熊',
      '拍照很兇的禪院真希',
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
      emoji: '🥪',
      color: 'blue',
      hex: '#38bdf8',
      character: 'bear',
    }))
    const game = sandwichGame.create({
      gameId: '036-sandwich-stack',
      roundId: 'r',
      stage,
      duration: 60,
      players,
      options: {},
      audio: new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => undefined) }),
      random: seededRandom('036-display'),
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
    const base = game.computeBaseCamera()
    game.engine.camera.position.copy(base.pos)
    game.engine.camera.lookAt(base.look)
    game.engine.camera.updateMatrixWorld(true)

    players.forEach((p, i) => {
      game.pushPopup({ playerId: p.id, text: '舊浮字', color: '#ffd23f', at: 800 })
      game.pushPopup({ playerId: p.id, text: i % 2 === 0 ? '太早／太晚 -5' : '蓋錯時機！', color: '#ff9f9f', at: 1000 })
    })
    expect(game.popups).toHaveLength(8)

    boxes.length = 0
    texts.length = 0
    game.renderHud()

    expect(boxes).toHaveLength(8)
    const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
      a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(overlap(boxes[i], boxes[j]), `popup ${i} vs ${j}`).toBe(false)
      }
    }

    for (const full of ['優雅的Kanami', '香噴噴的喵喵', '偷偷摸摸的大熊']) {
      expect(texts.some((t) => t.includes(full)), `expected ${full} in ${texts.join('|')}`).toBe(true)
    }
    for (const rendered of texts) {
      const m = /^\d+\.\s*(.+?)\s*🥪\d+$/.exec(rendered)
      if (!m) continue
      const shown = m[1]
      for (const full of names) {
        if (shown !== full && full.startsWith(shown) && shown.length >= 2) {
          expect(shown.endsWith('…'), `hard cut: ${rendered}`).toBe(true)
        }
      }
    }

    // 名字再長也只截名字，完成數要完整
    game.logic.players.get('p7').completed = 12
    players[7].name = '剛睡醒的星野愛超級無敵長名字選手（Aelynn 特別限定版）'
    texts.length = 0
    game.renderHud()
    expect(texts.filter((t) => t.startsWith('8. '))).toEqual([expect.stringMatching(/^8\. 剛睡醒.*… 🥪12$/)])
    // 完成／散掉是重要訊息：和同一刻的判定字並存，下一個普通判定也不能把它洗掉
    game.popups = []
    const judgeWords = ['太早／太晚 -5', '蓋錯時機！']
    players.forEach((p, i) => {
      game.pushPopup({ playerId: p.id, text: judgeWords[0], color: '#ff9f9f', at: 700 })
      game.pushPopup({ playerId: p.id, text: i % 2 ? '💥 散掉了！' : '🥪 +500', color: '#ffd23f', at: 850, important: true })
    })
    const checkBoth = () => {
      allBoxes.length = 0
      game.renderHud()
      const pops = allBoxes.filter((b) => /散掉了|\+500|太早|蓋錯/.test(b.s))
      expect(pops).toHaveLength(16)
      for (let i = 0; i < pops.length; i++) {
        expect(pops[i].y, pops[i].s).toBeGreaterThan(196) // 不壓到上方節拍軌道
        for (let j = i + 1; j < pops.length; j++) expect(overlap(pops[i], pops[j]), `${pops[i].s} vs ${pops[j].s}`).toBe(false)
      }
    }
    checkBoth()
    players.forEach((p) => game.pushPopup({ playerId: p.id, text: judgeWords[1], color: '#ff9f9f', at: 1000 }))
    checkBoth()

    game.destroy()
  })
})
