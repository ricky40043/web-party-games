import { expect, it } from 'vitest'
import { BeatDrummerLogic } from './018-beat-drummer/logic'
import { RhythmWordChainEngine } from './315-rhythm-word-chain/logic'

const sizes = [2,3,4,5,6,7,8]
it.each(sizes)('018 %i 人同時正確敲鼓，每人獨立觸發連擊', n => {
  const ids = Array.from({length:n}, (_,i) => 'p'+i)
  for (const at of [5,8,10,15]) {
    const chart = Array.from({length:at+1}, (_,id) => ({id,t:500*(id+1),lane:id%2}))
    const game = new BeatDrummerLogic(ids,chart,at)
    for (const note of chart) for (const id of ids) game.hit(id,note.lane,note.t)
    expect(Object.values(game.scores())).toEqual(ids.map(() => 300*at + 330))
    expect(game.isOver(0,30,30)).toBe(true)
  }
})

it.each(sizes)('315 %i 人各答一次並列，逾時後換人', n => {
  const players = Array.from({length:n}, (_,i) => ({
    id:'p'+i, name:'玩家'+i, avatar:'', color:'red', hex:'#f00', character:'bear', emoji:'🐻',
  }))
  for (const bpm of [80,100,120,140]) for (const answerBeats of [4,6,8]) for (const inputMode of [0,1]) {
    const g = new RhythmWordChainEngine(players,{bpm,answerBeats,inputMode},()=>.5)
    for (let i=0;i<n;i++) {
      const id = g.activePlayerId
      expect((inputMode ? g.submitAnswer(id,'答案'+i) : g.submitPass(id)).ok).toBe(true)
    }
    expect(g.getStandings().map(p=>p.rank)).toEqual(players.map(()=>1))
    const active = g.activePlayerId
    for (let i=0; i<160 && g.activePlayerId===active; i++) g.tick(.05)
    expect(g.activePlayerId).not.toBe(active)
    g.forceFinish()
    expect(Object.values(g.getResult().scores)).toEqual(players.map(()=>100))
  }
})
