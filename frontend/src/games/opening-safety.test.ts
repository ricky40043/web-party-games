import { Logic as Archery } from './199-panel-archery/logic'
import { Logic as Peels } from './229-slippery-crossing/logic'
import { Logic as Crystals } from './249-crystal-switches/logic'
import { Logic as River } from './255-towed-river/logic'
import { Logic as Race } from './290-axis-track-race/logic'
import { Logic as Oasis } from './262-oasis-traps/logic'
import { Logic as Tank } from './197-tank-crossfire/logic'
import { expect, it } from 'vitest'
import { catalog } from '@/catalog'
import { seededRandom } from '@/sdk/random'
import type { Round } from '@/sdk/round-176-base'
import { Logic as Shelter } from './211-spike-shelter/logic'
import { Logic as Fence } from './225-fence-racket/logic'
import { Logic as Cart } from './245-crystal-cart/logic'
import { TeamsRound } from '@/sdk/round-206-base'
import { Logic as Storm } from './206-storm-skate/logic'

// 共用場地才比較座標。雲隊在獨立雲層，212 在兩塊踏板，268 每人一條跑道。
type Constructor = new (ids: string[], rng: () => number, duration: number, value: number) => Round
const modules = import.meta.glob<{ Logic: Constructor }>('./*/logic.ts')
const games = [177,182,183,184,185,186,188,232,235,236,242,248,252,256,258,277,
  191,192,193,199,202,229,246,247,249,253,254,255,261,269,270,274,278,279,281,295,
  194,197,218,244,257,262,290,
  210,214,215,219,220,221,222,223,224,225,226,227,230,231,233,238,239,243,245,264,
  180,181,189,190,198,200,201,206,208,209,211,212,228,240,266,267,268,288]
const sizes = [2,3,4,5,6,7,8]

it.each(games)('%i 各人數與所有選項，開局無重疊或立即受傷，結束有完整分數', async number => {
  const meta = catalog.find(g => g.number === number)!
  const { Logic } = await modules['./' + meta.gameId + '/logic.ts']()
  const [option] = meta.options!
  expect(meta.options).toHaveLength(1)
  const unit = option.key.endsWith('Ms') ? 1000 : ['spinRadius','archerMoveSpeed'].includes(option.key) ? 100 : option.key === 'winDistance' ? 10 : 1
  for (const n of sizes) {
    const ids = Array.from({length:n}, (_,i) => 'p' + i)
    for (const value of option.values) {
      const tag = [number,n,option.key,value].join('/')
      const game = new Logic(ids, seededRandom(tag), meta.duration, value / unit)
      expect(Object.keys(game.players), tag).toEqual(ids)
      if (game instanceof TeamsRound) {
        const [red, blue] = game.members
        expect(red.length - blue.length,tag).toBe(n%2)
        expect([...red,...blue].sort(),tag).toEqual([...ids].sort())
        for (const id of ids) expect(game.members[game.teamOf[id]],tag).toContain(id)
      }
      if (game instanceof Peels) for (const id of ids) {
        const p = game.players[id]
        expect(game.peels[id].every(h=>Math.hypot(h.x-p.x,h.z-p.z)>.47),tag).toBe(true)
      }
      if (game instanceof Cart) {
        for (const q of game.claws) {
          expect(Math.hypot(q.x-game.cart.x,q.z-game.cart.z),tag).toBeGreaterThan(1.03)
        }
      }
      // 網牆與發球者在不同平面；座位、棋盤、共同載具和接棒候場不使用玩家的世界座標。
      const stations = [182,183,188,256,277,193,202,229,246,247,254,274,194,218,244,290,212,214,219,220,222,223,224,226,227,233,243,245,264,268]
      const shared = game instanceof Storm || game instanceof Fence ? game.crew : stations.includes(number) ? [] : ids
      for (const [i,id] of shared.entries()) {
        const p = game.players[id]
        if (game instanceof Crystals) {
          expect(game.pads.every(h=>Math.hypot(h.x-p.x,h.z-p.z)>.7),tag).toBe(true)
          expect(Math.hypot(p.x,p.z),tag).toBeGreaterThan(.8)
        }
        for (const other of shared.slice(i+1)) {
          // 232、261 每隊各有自己的場地；248 兩隊站在樹冠前後兩排。
          if ([232,248,261].includes(number) && game instanceof TeamsRound && game.teamOf[id]!==game.teamOf[other]) continue
          const q = game.players[other]
          if (game instanceof River) {
            // 船身為半徑 .65、X/Z 縮放 .85/1.35 的橢球。
            expect(Math.hypot((p.x-q.x)/.85,(p.z-q.z)/1.35),tag).toBeGreaterThan(1.3)
          }
          expect(Math.hypot(p.x-q.x,p.z-q.z), tag + ' ' + id + '/' + other).toBeGreaterThan(.7)
        }
        if (game instanceof Shelter && id !== game.solo) {
          expect(game.shields.some(q => Math.abs(p.x-q.x)<.74 && Math.abs(p.z-q.z)<.74),tag).toBe(false)
        }
      }
      if (game instanceof Tank || game instanceof Oasis) {
        const hazards = game instanceof Tank ? game.pillars : game.traps
        const radius = game instanceof Tank ? .83 : 1.1
        for (const p of Object.values(game.players)) for (const h of hazards) {
          expect(Math.hypot(p.x-h.x,p.z-h.z),tag).toBeGreaterThanOrEqual(radius)
        }
      }
      if (game instanceof Race) for (const car of game.cars) {
        expect(game.onTrack(car),tag).toBe(true)
        for (const h of game.hazards(0)) expect(Math.hypot(car.x-h.x,car.z-h.z),tag).toBeGreaterThanOrEqual(.55)
      }
      const hp = ids.map(id=>game.players[id].hp)
      for (let frame=0;frame<=15;frame++) {
        game.step(frame ? 1/60 : 0,frame/60)
        if (game instanceof Archery) for (const id of game.crew) {
          const p = game.players[id]
          expect(game.decoys.some(d=>Math.abs(d.z-p.z)<.7 && Math.abs(d.x-p.x)<.8),tag+' '+id).toBe(false)
        }
        expect(game.over(),tag).toBe(false)
        expect(ids.every((id,i)=>!game.players[id].out && game.players[id].hp===hp[i] && game.players[id].hit<0),tag).toBe(true)
      }
      for (let i=6; i<=meta.duration*20 && !game.over(); i++) game.step(.05,i/20)
      expect(game.over(),tag).toBe(true)
      const scores = game.scores()
      expect(Object.keys(scores).sort(),tag).toEqual([...ids].sort())
      expect(Object.values(scores).every(Number.isFinite),tag).toBe(true)
    }
  }
})
