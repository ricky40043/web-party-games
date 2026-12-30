import { describe, expect, it, vi } from 'vitest'
import type { GameContext, PlayerInput } from '@/sdk'
import type { RosterPlayer } from '@/sdk/types'
import {
  BOPOMOFO_INITIALS,
  BopomofoEngine,
  getComboBank,
  hintList,
  POINTS_CORRECT,
  REVEAL_HOLD_SEC,
  type LetterCount,
} from './logic'
import game from './index'

function makePlayers(count: number): RosterPlayer[] {
  const emojis = ['🐼', '🦊', '🐯', '🐸', '🐧', '🦁', '🐰', '🐻']
  const colors = ['#38bdf8', '#fb923c', '#facc15', '#34d399', '#a78bfa', '#f472b6', '#2dd4bf', '#f87171']
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `玩家${i + 1}`,
    avatar: '',
    color: `c${i + 1}`,
    hex: colors[i % colors.length],
    character: `char${i + 1}`,
    emoji: emojis[i % emojis.length],
  }))
}

function makeSeededRng(seed = 42): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

describe('316-bopomofo-blitz combos bank', () => {
  const initialSet = new Set<string>(BOPOMOFO_INITIALS)

  it('涵蓋 2、3、4、5 字合法注音聲母組合且無重複／不雅詞', () => {
    const counts: Record<LetterCount, number> = { 2: 331, 3: 186, 4: 191, 5: 101 }
    const badWords = /他媽的|賣國賊|金正日/
    for (const len of [2, 3, 4, 5] as LetterCount[]) {
      const bank = getComboBank(len)
      expect(bank.length).toBeGreaterThanOrEqual(counts[len])
      const seen = new Set<string>()
      for (const entry of bank) {
        expect(entry.initials.length).toBe(len)
        expect(entry.symbols.length).toBe(len)
        expect([...entry.initials].every((ch) => initialSet.has(ch))).toBe(true)
        expect(seen.has(entry.initials)).toBe(false)
        seen.add(entry.initials)
        expect(entry.hint.trim().length).toBeGreaterThan(0)
        expect(badWords.test(entry.hint)).toBe(false)
      }
    }
  })

  it('連抽題目在題庫用盡前不重複', () => {
    const players = makePlayers(2)
    const engine = new BopomofoEngine(players, { letterCount: 2, rounds: 30, roundSeconds: 15 }, makeSeededRng(7))
    const seen = new Set<string>()
    for (let i = 0; i < 30; i++) {
      const initials = engine.getCurrentComboInitials()
      expect(seen.has(initials)).toBe(false)
      seen.add(initials)
      engine.hostNext()
    }
  })
})

describe('316-bopomofo-blitz solo mode (1 player big-screen host)', () => {
  it('單人模式答對直接 +100 並立即進下一題，且完成最後一題後結算', () => {
    const players = makePlayers(1)
    const engine = new BopomofoEngine(players, { inputMode: 0, letterCount: 3, roundSeconds: 15, rounds: 3 }, makeSeededRng(1))
    expect(engine.isSolo).toBe(true)
    expect(engine.round).toBe(1)

    const r1 = engine.hostCorrect()
    expect(r1.ok).toBe(true)
    expect(r1.winnerId).toBe('p1')
    expect(r1.points).toBe(POINTS_CORRECT)
    expect(r1.finished).toBe(false)
    expect(engine.round).toBe(2)
    expect(engine.getResult().scores.p1).toBe(100)
    expect(engine.lastSummary?.hint.length).toBeGreaterThan(0)

    const skip = engine.hostNext()
    expect(skip.ok).toBe(true)
    expect(engine.round).toBe(3)
    expect(engine.getResult().scores.p1).toBe(100)

    const r3 = engine.hostCorrect()
    expect(r3.ok).toBe(true)
    expect(r3.finished).toBe(true)
    expect(engine.phase).toBe('finished')
    expect(engine.getResult().scores.p1).toBe(200)
    expect(engine.getResult().details.p1).toContain('答對 2 題')
  })

  it('單人模式在進行階段絕不透過快照外洩當題參考答案', () => {
    const players = makePlayers(1)
    const engine = new BopomofoEngine(players, { inputMode: 0, letterCount: 2, rounds: 5 }, makeSeededRng(99))
    const snap = engine.publicSnapshot()
    const view = engine.playerView('p1')
    expect(snap.phase).toBe('playing')
    expect(snap.currentReveal).toBeNull()
    expect(view.reveal).toBeNull()
    expect('hint' in snap).toBe(false)
    expect('hint' in view).toBe(false)
  })
})

describe('316-bopomofo-blitz multiplayer buzz mode (inputMode 0)', () => {
  it('支援搶答順位、擋重複搶答、答錯換下一位與房主判分', () => {
    const players = makePlayers(4)
    const engine = new BopomofoEngine(players, { inputMode: 0, letterCount: 2, roundSeconds: 15, rounds: 5 }, makeSeededRng(12))
    expect(engine.isSolo).toBe(false)

    // 沒人搶答也沒點選手卡片時，hostCorrect 會提示先選人
    const noTarget = engine.hostCorrect()
    expect(noTarget.ok).toBe(false)
    expect(noTarget.reason).toBe('no-target')

    // 搶答順序：p2 先、p4 次之
    expect(engine.submitBuzz('p2').ok).toBe(true)
    expect(engine.submitBuzz('p2').reason).toBe('already-buzzed')
    expect(engine.submitBuzz('p4').ok).toBe(true)
    expect(engine.getActiveBuzzer()?.playerId).toBe('p2')
    expect(engine.playerView('p2').myBuzzOrder).toBe(1)
    expect(engine.playerView('p4').myBuzzOrder).toBe(2)

    // p2 講錯 -> 換下一位 p4 成為第一順位
    const wrong = engine.dismissActiveBuzzer()
    expect(wrong.ok).toBe(true)
    expect(engine.getActiveBuzzer()?.playerId).toBe('p4')
    expect(engine.playerView('p4').myBuzzOrder).toBe(1)

    // 房主一鍵答對 -> p4 +100 並進第 2 題
    const award = engine.hostCorrect()
    expect(award.ok).toBe(true)
    expect(award.winnerId).toBe('p4')
    expect(engine.getResult().scores.p4).toBe(100)
    expect(engine.round).toBe(2)
    expect(engine.buzzQueue.length).toBe(0)

    // 第 2 題房主直接點擊 p3 卡片判分
    const direct = engine.hostCorrect('p3')
    expect(direct.ok).toBe(true)
    expect(direct.winnerId).toBe('p3')
    expect(engine.getResult().scores.p3).toBe(100)
    expect(engine.round).toBe(3)
  })

  it('口頭模式拒絕打字提交；打字模式拒絕搶答按鈕', () => {
    const players = makePlayers(2)
    const oral = new BopomofoEngine(players, { inputMode: 0, letterCount: 2 }, makeSeededRng(3))
    expect(oral.submitWord('p1', '蘋果').reason).toBe('wrong-mode')

    const typing = new BopomofoEngine(players, { inputMode: 1, letterCount: 2 }, makeSeededRng(3))
    expect(typing.submitBuzz('p1').reason).toBe('wrong-mode')
  })
})

describe('316-bopomofo-blitz multiplayer typing mode (inputMode 1)', () => {
  it('檢查純中文與字數、防重複、命中參考詞自動 +100 並揭曉參考答案', () => {
    const players = makePlayers(3)
    const engine = new BopomofoEngine(players, { inputMode: 1, letterCount: 2, roundSeconds: 15, rounds: 3 }, makeSeededRng(5))

    expect(engine.submitWord('p1', '   ').reason).toBe('empty')
    expect(engine.submitWord('p1', 'ab').reason).toBe('not-chinese')
    expect(engine.submitWord('p1', '蘋果汁').reason).toBe('bad-length')
    expect(engine.wordWall.length).toBeGreaterThan(0)
    expect(engine.wordWall.every((w) => w.status === 'rejected')).toBe(true)

    // 找出本題其中一個參考答案測命中精選詞庫
    const bankEntry = getComboBank(2).find((c) => c.initials === engine.getCurrentComboInitials())!
    const exactWord = hintList(bankEntry.hint)[0]

    const win = engine.submitWord('p2', exactWord)
    expect(win.ok).toBe(true)
    expect(win.winnerId).toBe('p2')
    expect(win.points).toBe(100)
    expect(win.matchedHint).toBe(true)
    expect(engine.phase).toBe('reveal')
    expect(engine.publicSnapshot().currentReveal?.hint).toBe(bankEntry.hint)
    expect(engine.playerView('p1').reveal?.wonByMe).toBe(false)
    expect(engine.playerView('p2').reveal?.wonByMe).toBe(true)

    // 揭曉期間拒絕後續提交
    expect(engine.submitWord('p3', '香蕉').reason).toBe('not-playing')

    // 推進揭曉時間後進第 2 題，重複提交前題已用詞會被阻擋
    expect(engine.tick(REVEAL_HOLD_SEC + 0.1)).toBe('next-round')
    expect(engine.round).toBe(2)
    expect(engine.submitWord('p3', exactWord).reason).toBe('duplicate')
  })
})

describe('316 打字答案由主持人確認', () => {
  // 參考詞裡不會有這些疊字，代表「不在參考詞裡」的答案
  const OTHER = ['龘龘', '龜龜', '鱻鱻', '麤麤', '驫驫', '羴羴', '犇犇', '淼淼']
  const start = (n: number, rounds = 3) =>
    new BopomofoEngine(makePlayers(n), { inputMode: 1, letterCount: 2, roundSeconds: 15, rounds }, makeSeededRng(5))
  const reference = (e: BopomofoEngine) => hintList(getComboBank(2).find((c) => c.initials === e.getCurrentComboInitials())!.hint)[0]
  const head = (e: BopomofoEngine) => e.publicSnapshot().pendingAnswers[0]

  it('不是參考詞的答案先不給分；主持人通過才 +100', () => {
    const e = start(3)
    expect(e.submitWord('p1', OTHER[0])).toMatchObject({ ok: true, pending: true })
    expect(e.phase).toBe('playing')
    expect(e.getResult().scores.p1).toBe(0)
    expect(e.playerView('p1').myPending).toEqual({ text: OTHER[0], order: 1 })
    expect(e.submitWord('p1', OTHER[1]).reason).toBe('pending') // 一人一次只能等一個
    expect(e.hostCorrect('p1').ok).toBe(false) // 打字模式不能直接點人給分
    expect(e.hostJudge(head(e).id, true)).toMatchObject({ ok: true, winnerId: 'p1', points: 100 })
    expect(e.phase).toBe('reveal')
    expect(e.getResult().scores).toEqual({ p1: 100, p2: 0, p3: 0 })
    expect(e.hostJudge(1, true).ok).toBe(false) // 不會重複給分
    expect(e.getResult().scores.p1).toBe(100)
  })

  it('8 人同時送出：依順序逐一處理，畫面換人後的舊點擊無效', () => {
    const e = start(8)
    e.players.forEach((p, i) => expect(e.submitWord(p.id, OTHER[i]).pending).toBe(true))
    expect(e.publicSnapshot().pendingAnswers.map((w) => w.playerId)).toEqual(e.players.map((p) => p.id))
    const first = head(e).id
    expect(e.hostJudge(head(e).id + 1, true).reason).toBe('stale') // 不能跳過前面的人
    expect(e.hostJudge(first, false).ok).toBe(true)
    expect(e.hostJudge(first, false).reason).toBe('stale')
    expect(e.publicSnapshot().pendingAnswers).toHaveLength(7)
    expect(e.playerView('p1').lastError).toContain('沒有通過')
    expect(e.playerView('p2').myPending?.order).toBe(1)
    expect(e.submitWord('p1', OTHER[0]).reason).toBe('duplicate')
    for (let i = 0; i < 2; i++) e.hostJudge(head(e).id, false)
    expect(e.hostJudge(head(e).id, true).winnerId).toBe('p4')
    expect(Object.values(e.getResult().scores).reduce((a, b) => a + b)).toBe(100)
  })

  it('後送的參考詞不會插隊：前面的人先判，不通過才輪到自動給分', () => {
    const pass = start(3)
    pass.submitWord('p1', OTHER[0])
    expect(pass.submitWord('p2', reference(pass))).toMatchObject({ pending: true })
    pass.hostJudge(head(pass).id, true)
    expect(pass.getResult().scores).toEqual({ p1: 100, p2: 0, p3: 0 })

    const reject = start(3)
    reject.submitWord('p1', OTHER[0])
    reject.submitWord('p2', reference(reject))
    expect(reject.hostJudge(head(reject).id, false)).toMatchObject({ winnerId: 'p2', points: 100 })
    expect(reject.getResult().scores).toEqual({ p1: 0, p2: 100, p3: 0 })
  })

  it('主持人完全沒處理：時間到不給分、說明原因，整局照常走完', () => {
    const e = start(4, 5)
    for (let round = 1; round <= 5; round++) {
      e.players.forEach((p, i) => e.submitWord(p.id, OTHER[i]))
      expect(e.tick(15.1)).toBe('timeout')
      expect(e.publicSnapshot().currentReveal).toMatchObject({ winnerId: null, expiredCount: 4 })
      expect(e.playerView('p1').reveal?.expiredCount).toBe(4)
      expect(e.publicSnapshot().wordWall.every((w) => w.status === 'expired')).toBe(true)
      expect(e.tick(REVEAL_HOLD_SEC + 0.1)).toBe(round === 5 ? 'finished' : 'next-round')
    }
    expect(Object.values(e.getResult().scores)).toEqual([0, 0, 0, 0])
  })

  it('時間到時，排隊中的參考詞不必主持人確認，照樣給分', () => {
    const e = start(3)
    e.submitWord('p1', OTHER[0])
    e.submitWord('p2', reference(e))
    expect(e.tick(15.1)).toBe('typed')
    expect(e.publicSnapshot().wordWall.filter(w => w.status === 'expired')).toHaveLength(1)
    expect(e.publicSnapshot().currentReveal).toMatchObject({ winnerId: 'p2', expiredCount: 1 })
    expect(e.playerView('p1').reveal?.expiredCount).toBe(1)
    expect(e.getResult().scores).toEqual({ p1: 0, p2: 100, p3: 0 })
  })

  it('換題與提早結算都不給未確認的答案計分', () => {
    const e = start(2)
    e.submitWord('p1', OTHER[0])
    e.hostNext()
    expect(e.lastSummary).toMatchObject({ reason: 'skipped', expiredCount: 1 })
    expect(e.publicSnapshot().pendingAnswers).toEqual([])
    e.submitWord('p1', OTHER[1])
    e.forceFinish()
    expect(e.getResult().scores).toEqual({ p1: 0, p2: 0 })
  })

  it('玩家送來的任何判定都不會給分，只有大螢幕的按鈕有效', () => {
    let click: (e: unknown) => void = () => {}
    let time = 0
    const element = () => ({ dataset: {}, style: {}, classList: { add() {} }, appendChild() {}, remove() {}, querySelector: () => null, innerHTML: '' })
    vi.stubGlobal('document', { createElement: element })
    vi.stubGlobal('window', {})
    const silent = new Proxy({}, { get: () => () => {} })
    const ctx = {
      players: makePlayers(2), options: { inputMode: 1, rounds: 5 }, random: makeSeededRng(5), duration: 300,
      stage: { appendChild() {} }, audio: silent, sendToPlayers() {}, after() {}, end() {},
      gameTime: () => (time += 1),
      addListener: (_t: unknown, type: string, fn: (e: unknown) => void) => { if (type === 'click') click = fn },
    }
    const instance = game.create(ctx as unknown as GameContext)
    instance.initialize()
    const send = (inputType: string, inputData: Record<string, unknown>) =>
      instance.onPlayerInput({ playerId: 'p1', inputType, inputData } as unknown as PlayerInput)
    send('answer', { text: OTHER[0], accepted: true, status: 'accepted', matchedHint: true })
    for (const type of ['pass', 'approve', 'judge', 'correct', 'press', 'host_action']) send(type, { id: 'pass', entry: 1, pass: true })
    const press = (act: string, entry: string) => click({ target: { closest: (q: string) => (q === '[data-act]' ? { dataset: { act, entry } } : null) } })
    press('finish', '')
    expect(instance.getResult()!.scores.p1).toBe(0)

    const again = game.create(ctx as unknown as GameContext)
    again.initialize()
    again.onPlayerInput({ playerId: 'p1', inputType: 'answer', inputData: { text: OTHER[0] } } as unknown as PlayerInput)
    press('pass', '1')
    press('finish', '')
    expect(again.getResult()!.scores.p1).toBe(100)
    vi.unstubAllGlobals()
  })
})

it('計分板標題的「答對 +100」靠左接著標題，不會被大螢幕右側的「加入房號」側標蓋住', () => {
  const made: { innerHTML: string }[] = []
  const element = () => { const e = { dataset: {}, style: {}, classList: { add() {} }, appendChild() {}, remove() {}, querySelector: () => null, innerHTML: '' }; made.push(e); return e }
  vi.stubGlobal('document', { createElement: element })
  vi.stubGlobal('window', {})
  try {
    const ctx = {
      players: makePlayers(4), options: { inputMode: 1, rounds: 5 }, random: makeSeededRng(5), duration: 300,
      stage: { appendChild() {} }, audio: new Proxy({}, { get: () => () => {} }), sendToPlayers() {}, after() {}, end() {},
      gameTime: () => 1, addListener() {},
    }
    game.create(ctx as unknown as GameContext).initialize()
    const html = made.map(e => e.innerHTML).find(h => h.includes('玩家計分板'))!
    expect(html).toBeTruthy()
    const row = html.slice(0, html.indexOf('玩家計分板')).split('<div').at(-1)!
    expect(row).toContain('justify-content:flex-start')
    expect(row).not.toContain('space-between')
  } finally { vi.unstubAllGlobals() }
})

describe('316-bopomofo-blitz timer, 8-player scaling & disconnect', () => {
  it('倒數逾時進入揭曉階段，再經過揭曉時間自動換下一題；最後一題結束', () => {
    const players = makePlayers(2)
    const engine = new BopomofoEngine(players, { inputMode: 0, letterCount: 4, roundSeconds: 10, rounds: 2 }, makeSeededRng(21))

    expect(engine.tick(5)).toBe('none')
    expect(engine.remainingSec).toBeCloseTo(5)
    expect(engine.tick(5.1)).toBe('timeout')
    expect(engine.phase).toBe('reveal')
    expect(engine.publicSnapshot().currentReveal?.reason).toBe('timeout')
    expect(engine.publicSnapshot().currentReveal?.hint.length).toBeGreaterThan(0)

    expect(engine.tick(REVEAL_HOLD_SEC + 0.1)).toBe('next-round')
    expect(engine.round).toBe(2)
    expect(engine.tick(10.5)).toBe('timeout')
    expect(engine.tick(REVEAL_HOLD_SEC + 0.1)).toBe('finished')
    expect(engine.phase).toBe('finished')
  })

  it('支援 8 人排名、離線標記與強制結算', () => {
    const players = makePlayers(8)
    const engine = new BopomofoEngine(players, { inputMode: 0, letterCount: 5, roundSeconds: 20, rounds: 8 }, makeSeededRng(88))

    engine.hostCorrect('p7')
    engine.hostCorrect('p7')
    engine.hostCorrect('p3')
    engine.setOnline('p2', false)

    const standings = engine.getStandings()
    expect(standings).toHaveLength(8)
    expect(standings[0].id).toBe('p7')
    expect(standings[0].score).toBe(200)
    expect(standings[1].id).toBe('p3')
    expect(standings[1].score).toBe(100)
    expect(standings.find((r) => r.id === 'p2')?.online).toBe(false)

    engine.forceFinish()
    expect(engine.phase).toBe('finished')
    expect(engine.getResult().scores.p7).toBe(200)
  })
})
