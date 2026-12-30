import { describe, expect, it } from 'vitest'
import { draw } from '@/sdk'
import { renderPriceLedScreen } from './scene3d'

describe('058-price-guess display', () => {
  it('8 人大螢幕小卡先縮字再換兩行顯示全名，不硬切也不超寬', () => {
    const drawn: { text: string; x: number; y: number; size: number }[] = []
    let px = 16
    const g = {
      set font(v: string) {
        const m = /(\d+)px/.exec(v)
        if (m) px = Number(m[1])
      },
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      textAlign: 'center',
      textBaseline: 'middle',
      save() {},
      restore() {},
      beginPath() {},
      arc() {},
      moveTo() {},
      lineTo() {},
      roundRect() {},
      fill() {},
      stroke() {},
      fillRect() {},
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      measureText: (t: string) => ({ width: draw.measureApprox(t, px) }),
      fillText: (t: string, x: number, y: number) => {
        drawn.push({ text: String(t), x, y, size: px })
      },
    } as unknown as CanvasRenderingContext2D

    const names = [
      '軟綿綿的Crimson',
      '興奮的Mars',
      '優雅的小豬',
      '偷偷摸摸的BLEACH…',
      '拍照很兇的星野愛（Vega）極長名稱測試',
      '浮誇的Evan',
      '小明',
      '小華',
    ]
    const players = names.map((name, i) => ({
      id: `p${i}`,
      name,
      avatar: '',
      emoji: '🏷️',
      color: 'blue',
      hex: '#38bdf8',
      character: 'bear',
    }))

    renderPriceLedScreen(g, {
      started: true,
      phase: 'playing',
      round: 0,
      totalRounds: 8,
      item: { name: '慢跑鞋', desc: '運動品牌入門款', price: 2980, emoji: '👟' },
      maxPrice: 10000,
      timeLeft: 10,
      questionTime: 15,
      sincePhase: 1,
      ambientTime: 1,
      players,
      answers: new Map(),
      isLocked: () => false,
      currentPrice: () => null,
      totals: new Map(),
    })

    // 依每張卡片 x 區間收集頂部兩行內的名字文字
    const padX = 24
    const gap = 8
    const cardW = Math.min(220, (1280 - padX * 2 - gap * 7) / 8)
    const startX = (1280 - (cardW * 8 + gap * 7)) / 2

    players.forEach((p, i) => {
      const x0 = startX + i * (cardW + gap)
      const cardTexts = drawn.filter((d) => d.x >= x0 + 30 && d.x <= x0 + cardW && d.y >= 564 && d.y <= 616)
      const combined = cardTexts.map((d) => d.text).join('')
      expect(combined.length).toBeGreaterThan(0)
      for (const line of cardTexts) {
        expect(draw.measureApprox(line.text, line.size)).toBeLessThanOrEqual(cardW - 38 - 6)
      }
      if (['軟綿綿的Crimson', '興奮的Mars', '優雅的小豬', '浮誇的Evan', '小明', '小華'].includes(p.name)) {
        expect(combined).toBe(p.name)
      } else if (combined !== p.name) {
        expect(combined.endsWith('…'), `hard cut for ${p.name}: ${combined}`).toBe(true)
      }
    })
  })
})
