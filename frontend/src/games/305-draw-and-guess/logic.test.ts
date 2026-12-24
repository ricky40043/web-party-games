import { describe, expect, it } from 'vitest'
import type { RosterPlayer } from '@/sdk/types'
import { DRAW_PROMPTS, DrawGuessEngine, matchesPrompt, normalizeGuess, wrapPromptSvg } from './logic'

function makePlayers(count: number): RosterPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    avatar: '🎨',
    color: 'blue',
    hex: '#3b82f6',
    character: 'cat',
    emoji: '🎨',
  }))
}

describe('305-draw-and-guess logic', () => {
  it('載入完整 300 題 SVG 題庫', () => {
    expect(DRAW_PROMPTS.length).toBe(300)
    for (const p of DRAW_PROMPTS) {
      expect(p.name.trim().length).toBeGreaterThan(0)
      expect(p.svg.trim().length).toBeGreaterThan(0)
      expect(wrapPromptSvg(p.svg)).toContain('<svg')
    }
  })

  it('答案正規化支援全形、大小寫、臺→台與忽略標點', () => {
    expect(normalizeGuess('ＣＡＲ!!')).toBe('car')
    expect(normalizeGuess('臺灣 101？')).toBe('台灣101')
    expect(matchesPrompt({ name: '台灣黑熊', aliases: ['黑熊'], svg: '<svg/>' }, '臺灣黑熊！')).toBe(true)
    expect(matchesPrompt({ name: '台灣黑熊', aliases: ['黑熊'], svg: '<svg/>' }, '  黑熊 ')).toBe(true)
  })

  it('個人賽依答對順位給 3/2/1 分，且第一位答對時描述者 +1', () => {
    const engine = new DrawGuessEngine(makePlayers(4), { teamMode: 0, rounds: 2 }, () => 0)
    const d = engine.describerId
    const drawers = engine.playerView(d).drawers.map((x) => x.id)
    // 猜題階段非描述者不可拿到答案
    expect(engine.playerView(drawers[0]).answer).toBeNull()
    expect(engine.playerView(d).answer).toBe(engine.currentPrompt.name)

    expect(engine.submitGuess(drawers[0], engine.currentPrompt.name, 1000).correct).toBe(true)
    expect(engine.submitGuess(drawers[1], engine.currentPrompt.name, 2000).correct).toBe(true)
    expect(engine.awardCorrect(drawers[2])).toBe(true)
    expect(engine.phase).toBe('reveal')
    expect(engine.scoreOf(drawers[0])).toBe(3)
    expect(engine.scoreOf(drawers[1])).toBe(2)
    expect(engine.scoreOf(drawers[2])).toBe(1)
    expect(engine.scoreOf(d)).toBe(1)
  })

  it('分組賽首位答對即揭曉，答對者 +3、描述者 +2 並輸出 teams', () => {
    const engine = new DrawGuessEngine(makePlayers(4), { teamMode: 1, rounds: 2 }, () => 0)
    const d = engine.describerId
    const other = engine.playerView(d).drawers[0].id
    expect(engine.submitGuess(other, engine.currentPrompt.name, 1000).correct).toBe(true)
    expect(engine.phase).toBe('reveal')
    expect(engine.scoreOf(other)).toBe(3)
    expect(engine.scoreOf(d)).toBe(2)
    const res = engine.getResult()
    expect(res.teams).toBeDefined()
    expect(Object.keys(res.teams!)).toHaveLength(4)
  })

  it('筆畫驗證、復原、清空與換題重置畫布', () => {
    const engine = new DrawGuessEngine(makePlayers(3), { teamMode: 0, rounds: 2 }, () => 0)
    const drawer = engine.playerView(engine.describerId).drawers[0].id
    expect(engine.addInk(engine.describerId, engine.seq, 1, '#1f2a24', 10, [10, 10])).toBe(false)
    expect(engine.addInk(drawer, engine.seq, 1, '#1f2a24', 10, [10, 10, 50, 50])).toBe(true)
    expect(engine.addInk(drawer, engine.seq, 1, '#1f2a24', 10, [1001, 20])).toBe(false)
    expect(engine.editInk(drawer, engine.seq, 'undo')).toBe(true)
    expect(engine.strokesOf(drawer)).toHaveLength(0)

    expect(engine.addInk(drawer, engine.seq, 2, '#e4572e', 16, [20, 20, 80, 80])).toBe(true)
    const oldSeq = engine.seq
    expect(engine.skipPrompt()).toBe(true)
    expect(engine.seq).toBe(oldSeq + 1)
    expect(engine.strokesOf(drawer)).toHaveLength(0)
  })
})
