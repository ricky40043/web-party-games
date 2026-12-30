import { expect, it } from 'vitest'
import { catalog } from '@/catalog'
import { seededRandom } from '@/sdk/random'
import type { RosterPlayer } from '@/sdk/types'
import { TwoTypesEngine } from './303-two-types-online/logic'
import { SpyEngine } from './304-who-is-spy/logic'
import { DrawGuessEngine } from './305-draw-and-guess/logic'
import { BeautyEngine } from './306-todays-beauty/logic'
import { PartyBingoEngine } from './308-party-bingo/logic'
import { MemoryFlashEngine } from './309-memory-flash/logic'
import { REVEAL_SECONDS, TriviaKingEngine } from './310-trivia-king/logic'
import { UltimateCodeEngine } from './311-ultimate-code/logic'
import { QADuelEngine } from './313-qa-duel/logic'
import { BopomofoEngine } from './316-bopomofo-blitz/logic'

// 這些遊戲的 index 在 ctx.duration - 2 強制結算；選到最多題、最長秒數時，
// 就算每題都等到逾時，也必須能玩完自己設定的題數。
type Options = Record<string, number>
type Phased = { phase: string; tick(dt: number): unknown }
const DT = 0.25
const players = (n: number) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: '玩家' + i, hex: '#ffffff', color: '#ffffff' })) as unknown as RosterPlayer[]

/** hold：由 index 而非引擎計時的階段，各停留幾秒、之後怎麼前進 */
function play(engine: Phased, hold: Record<string, [number, () => unknown]> = {}) {
  let t = 0
  let held = 0
  while (engine.phase !== 'finished' && t < 20_000) {
    t += DT
    const h = hold[engine.phase]
    if (!h) { engine.tick(DT); held = 0 }
    else if ((held += DT) >= h[0]) { held = 0; h[1]() }
  }
  return t
}

const longest: Record<number, (o: Options, n: number, random: () => number) => number> = {
  303: (o, n, r) => {
    // 最久的一局：每題都等到最後一刻才換題，而且最後剩兩人、補 1 題
    const e = new TwoTypesEngine(players(n), o, r)
    return play({
      get phase() { return e.phase },
      tick(dt: number) {
        if (e.round === 1) for (let i = 2; i < n; i++) e.setOnline('p' + i, false)
        if (e.remainingSec <= DT && e.reroll(e.subjectId)) return
        e.tick(dt)
      },
    }, { reveal: [8, () => e.nextRound()] })
  },
  304: (o, n, r) => {
    const e = new SpyEngine(players(n), o, r)
    // 最久的一局：每輪都投出平民，最後才分出勝負
    let voted = 0
    return play({
      get phase() { return e.phase },
      tick(dt: number) {
        if (e.phase === 'voting' && voted !== e.round && e.remainingSec <= DT) {
          voted = e.round
          const alive = e.seats.filter(s => s.alive)
          const target = alive.find(s => s.role === 'civilian')!
          for (const s of alive) if (s.id !== target.id) e.votes.set(s.id, target.id)
        }
        e.tick(dt)
      },
    })
  },
  305: (o, n, r) => play(new DrawGuessEngine(players(n), o, r)),
  // 評分由主持人操作，每題留 60 秒
  306: (o, n, r) => { const e = new BeautyEngine(players(n), o, r, false); return play(e, { judging: [60, () => e.confirmJudging()] }) },
  308: (o, n, r) => play(new PartyBingoEngine(players(n), o, r)),
  309: (o, n, r) => play(new MemoryFlashEngine(players(n), o, r)),
  310: (o, n, r) => { const e = new TriviaKingEngine(players(n), o, r); return play(e, { reveal: [REVEAL_SECONDS, () => e.nextRound()] }) },
  311: (o, n, r) => play(new UltimateCodeEngine(players(n), o, r)),
  313: (o, n, r) => play(new QADuelEngine(players(n), o, r)),
  316: (o, n, r) => play(new BopomofoEngine(players(n), o, r)),
}

for (const [number, run] of Object.entries(longest)) {
  const meta = catalog.find(g => g.number === Number(number))!
  it(`${number} ${meta.name} 選最大設定也能玩完`, () => {
    const limit = meta.timeLimit ?? meta.duration
    const max = Object.fromEntries((meta.options ?? []).map(o => [o.key, Math.max(...o.values)]))
    // 臥底與白板越少局越長；其他開關不影響時間
    const options = { ...max, spyCount: 1, blankCount: 0 }
    let worst = 0
    for (let seed = 0; seed < 12; seed++) for (const n of [2, 8]) worst = Math.max(worst, run(options, n, seededRandom('limit' + seed)))
    expect(worst).toBeLessThan(limit - 2)
  })
}
