import { expect, it } from 'vitest'
import { catalog } from '@/catalog'
import { seededRandom } from '@/sdk/random'
import { makeTeams, teamMap } from '@/sdk/teams'
import { RingLogic as Arena121 } from './121-bomb-ring/logic'
import { BallArenaLogic as Arena125 } from './125-bumper-balls/logic'
import { ParadeLogic as Arena126 } from './126-penguin-parade/logic'
import { BookLogic as Arena127 } from './127-book-escape/logic'
import { SnowArenaLogic as Arena129 } from './129-snowball-arena/logic'
import { IslandLogic as Arena132 } from './132-pattern-islands/logic'
import { BuggyLogic as Arena134 } from './134-balloon-buggies/logic'
import { DizzyLogic as Arena135 } from './135-dizzy-notes/logic'
import { SneakLogic as Arena136 } from './136-sleepy-guard/logic'
import { BlasterLogic as Arena137 } from './137-spinner-blasters/logic'
import { MailLogic as Arena138 } from './138-mail-mayhem/logic'
import { FishLogic as Arena139 } from './139-fish-escape/logic'
import { IslandLogic as Arena140 } from './140-tilting-island/logic'
import { BurrowLogic as Arena141 } from './141-burrow-revenge/logic'
import { TrapLogic as Arena143 } from './143-critter-traps/logic'
import { ConveyorLogic as Arena155 } from './155-bomb-conveyor/logic'
import { Logic as Arena159 } from './159-night-dragon/logic'
import { Logic as Arena163 } from './163-asteroid-float/logic'
import { Logic as Arena166 } from './166-mushroom-mayhem/logic'
import { Logic as Arena169 } from './169-cube-chase/logic'

function create(n:number, ids:string[], random:()=>number, duration:number, value:number) {
  switch (n) {
    case 121: return new Arena121(ids,teamMap(makeTeams(ids,2,random)),random,duration,value)
    case 125: return new Arena125(ids,duration, value/10)
    case 126: return new Arena126(ids,random,duration,value)
    case 127: return new Arena127(ids,random,duration,value/1000)
    case 129: return new Arena129(ids,duration,value)
    case 132: return new Arena132(ids,random,duration, value/1000)
    case 134: return new Arena134(ids,duration,value/1000)
    case 135: return new Arena135(ids,random,duration, value/1000)
    case 136: return new Arena136(ids,random,duration, value/1000)
    case 137: return new Arena137(ids,duration, value/1000)
    case 138: return new Arena138(ids,random,duration,value)
    case 139: return new Arena139(ids,duration,value)
    case 140: return new Arena140(ids,random,duration,value)
    case 141: return new Arena141(ids,random,duration,value/1000)
    case 143: return new Arena143(ids,random,value)
    case 155: return new Arena155(makeTeams(ids,2,random),duration,value/1000)
    case 159: return new Arena159(ids,random,duration,value/1000)
    case 163: return new Arena163(ids,random,duration,value/1000)
    case 166: return new Arena166(ids,random,duration,value)
    case 169: return new Arena169(ids,random,duration,value/1000)
    default: throw new Error(String(n))
  }
}

function separated(ps: {x:number;y:number;r?:number}[], label:string) {
  for (const [i,p] of ps.entries()) for (const q of ps.slice(i+1)) {
    expect(Math.hypot(p.x-q.x,p.y-q.y),label).toBeGreaterThanOrEqual((p.r??.35)+(q.r??.35))
  }
}

it.each([121,125,126,127,129,132,134,135,136,137,138,139,140,141,143,155,159,163,166,169])(
  '%i 各人數及設定開局安全、結算名單完整', number => {
    const meta = catalog.find(m=>m.number===number)!
    expect(meta.options).toHaveLength(1)
    for (let n=2;n<=8;n++) for (const value of meta.options![0].values) {
      const tag = [number,n,value].join('/')
      const ids = Array.from({length:n},(_,i)=>'p'+i)
      const g = create(number,ids,seededRandom(tag),meta.duration,value)
      if (g instanceof Arena121) {
        g.begin(0)
        expect(new Set(g.bombs.map(b=>b.holder)).size).toBe(g.bombs.length)
        expect(g.bombs.length).toBeLessThan(n)
      } else if (g instanceof Arena155) {
        for (const t of g.teams) expect(new Set(t.members.map(id=>g.players[id].lane)).size).toBe(t.members.length)
      } else if (g instanceof Arena141) {
        expect(new Set(ids.map(id=>g.players[id].hole)).size).toBe(n)
      } else if (g instanceof Arena169) {
        const occupied = new Set<string>()
        for (const id of ids) {
          const p = g.players[id], size = id===g.solo ? 1 : 2
          for (let i=0;i<size;i++) for (let j=0;j<size;j++) {
            const key = [p.x+i,p.y+j].join(',')
            expect(occupied.has(key),tag).toBe(false)
            occupied.add(key)
          }
        }
      } else if (g instanceof Arena163) {
        for (const p of Object.values(g.players)) expect(p.rocks.every(r=>r.y>=5),tag).toBe(true)
      } else if (!(g instanceof Arena136 || g instanceof Arena139)) {
        // 136、139 是獨立跑道，進度相同並不代表角色重疊。
        const roster = 'riders' in g ? g.riders : 'cars' in g ? g.cars : 'traps' in g ? g.traps :
          'turrets' in g ? g.turrets : g.players
        separated(ids.map(id=>roster[id]),tag)
        if (g instanceof Arena166) for (const p of Object.values(g.players)) {
          expect(g.blocks.every(b=>Math.hypot(p.x-b.x,p.y-b.y)>1.15),tag).toBe(true)
        }
      }
      for (let frame=0;frame<=meta.duration*20;frame++) {
        const t = frame/20
        if (g instanceof Arena121) g.step(t)
        else g.step(frame===0?0:.05,t)
        const over = 'phase' in g && (g instanceof Arena121 || g instanceof Arena127) ? g.phase==='over' :
          'over' in g ? (typeof g.over==='function'?g.over(t):g.over) : t>=meta.duration
        if (frame<=5) {
          expect(over,tag).toBe(false)
          if (g instanceof Arena121) expect(g.alive.size,tag).toBe(n)
          else {
            const roster = 'riders' in g ? g.riders : 'cars' in g ? g.cars : 'traps' in g ? g.traps :
              'turrets' in g ? g.turrets : g.players
            expect(ids.every(id=>{
              const p = roster[id]
              return !('outAt' in p && p.outAt!==null) && !('out' in p && p.out)
            }),tag).toBe(true)
          }
        }
        if (over) break
        if (t>=meta.duration) throw new Error(tag+" 未結束")
      }
      const scores = g.scores()
      expect(Object.keys(scores).sort(),tag).toEqual(ids)
      expect(Object.values(scores).every(Number.isFinite),tag).toBe(true)
    }
  })
