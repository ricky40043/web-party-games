import {seededRandom} from '@/sdk/random'
import {describe,it,expect} from 'vitest'
import {Logic} from './logic'
const make=()=>new Logic(['a','b'],()=>.4,60)
describe('海上拋繩淘寶',()=>{
 it.each([2,3,5,8])('%i 人皆有狀態',n=>{const l=new Logic(Array.from({length:n},(_,i)=>'p'+i),()=>.4,60);expect(Object.keys(l.players)).toHaveLength(n)})
it('選列、拋出、收線才得分',()=>{const l=make(),p=l.players.a;l.axis('a',0,1);expect(p.row).toBe(2);l.items[2]={x:0,value:10};expect(l.press('a',0)).toBe(true);l.step(.1,.8);expect(p.held).toBe(10);expect(l.scores().a).toBe(0);for(let i=0;i<5;i++)l.press('a',1+i*.2);expect(l.scores().a).toBe(10)})
it('逾時不給未收回物品',()=>{const l=make();l.players.a.held=10;l.players.a.phase='reel';expect(l.press('a',60)).toBe(false);expect(l.scores().a).toBe(0)})
})

it('八人同樣打法，靠後的座位也撈得到寶物', () => {
  const ids = Array.from({length:8}, (_,i) => 'p'+i), total = ids.map(() => 0)
  for (let round=0; round<40; round++) {
    const game = new Logic(ids, seededRandom('sea'+round), 60)
    for (let frame=1; frame<1200; frame++) {
      const now = frame/20
      for (const id of ids) {
        const p = game.players[id]
        if (p.phase==='reel' && frame%3===0) game.press(id,now)
        if (p.phase!=='idle') continue
        const row = game.items.findIndex(q => Math.abs(q.x+1.17-p.x)<.5)
        if (row<0) continue
        game.axis(id,0,[-1,.3,1][row])
        game.press(id,now)
      }
      game.step(.05,now)
    }
    ids.forEach((id,i) => { total[i] += game.scores()[id] })
  }
  expect(Math.min(...total)).toBeGreaterThan(Math.max(...total)*.6)
})
