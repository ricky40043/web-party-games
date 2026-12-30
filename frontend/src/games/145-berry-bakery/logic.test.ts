import {describe,it,expect} from 'vitest'
import {BakeryLogic,ingredientReady} from './logic'
import type {Team} from '../../sdk/teams'
const groups=(n:number):Team[]=>[{id:'red',name:'紅隊',color:'#f00',members:Array.from({length:Math.ceil(n/2)},(_,i)=>'r'+i)},{id:'blue',name:'藍隊',color:'#00f',members:Array.from({length:Math.floor(n/2)},(_,i)=>'b'+i)}]
const ready=(start:number)=>{for(let t=start;t<start+2;t+=.01)if(ingredientReady(t))return t;throw Error('no window')}
describe('蛋糕工廠',()=>{
 it.each([2,3,5,8])('%i 人兩隊同樣角色機會與團隊分',n=>{const l=new BakeryLogic(groups(n));for(const k of Object.values(l.kitchens)){expect(l.active(k,'base')).toBeTruthy();expect(l.active(k,'berry')).toBeTruthy();k.score=3}const s=l.scores();for(const k of Object.values(l.kitchens))expect(k.members.reduce((sum,id)=>sum+s[id],0)).toBe(36)})
 it('依序抓取及放置底盤草莓',()=>{const l=new BakeryLogic(groups(4));const t=ready(.1);expect(l.press('r0',t)).toBe('grab');expect(l.press('r0',t+.25)).toBe('base');const b=ready(t+.50);expect(l.press('r1',b)).toBe('grab');expect(l.press('r1',b+.25)).toBe('cake');expect(l.kitchens.red.score).toBe(1)})
 it('草莓先放成為廢品、抓空暈眩',()=>{const l=new BakeryLogic(groups(4));expect(l.press('r0',0)).toBe('miss');expect(l.press('r0',.1)).toBeNull();const t=ready(.56);expect(l.press('r1',t)).toBe('grab');expect(l.press('r1',t+.25)).toBe('waste');expect(l.kitchens.red.waste).toBe(1)})
 it('兩人隊也不能同時抓兩種食材或繞過共用冷卻',()=>{const l=new BakeryLogic(groups(4)),t=ready(.1);expect(l.press('r0',t)).toBe('grab');expect(l.press('r1',t+.25)).toBeNull();expect(l.press('r0',t+.3)).toBe('base');expect(l.press('r1',t+.4)).toBeNull()})
 it.each([3,5,7,8])('%i 人相同理想輸入時隊伍成品數相等',n=>{const l=new BakeryLogic(groups(n));for(let i=0;i<300;i++){const now=i*.1;for(const k of Object.values(l.kitchens)){const wanted=k.base?'berry':'base';const id=k.members.find(id=>l.workers[id].held!==null||l.role(id)===wanted);if(id&&(l.workers[id].held||ingredientReady(now)))l.press(id,now)}}expect(l.kitchens.red.score).toBeGreaterThan(0);expect(l.kitchens.red.score).toBe(l.kitchens.blue.score)})
 it('單人隊輪流做兩種食材',()=>{const l=new BakeryLogic(groups(2)),t=ready(.1);expect(l.role('r0')).toBe('base');l.press('r0',t);l.press('r0',t+.25);expect(l.role('r0')).toBe('berry');const b=ready(t+.5);l.press('r0',b);expect(l.press('r0',b+.25)).toBe('cake')})
 it('同角色輪替、斷線交接',()=>{const l=new BakeryLogic(groups(8)),t=ready(.1);expect(l.role('r2')).toBeNull();l.press('r0',t);l.press('r0',t+.25);expect(l.role('r2')).toBe('base');l.disconnect('r2');expect(l.role('r2')).toBeNull();expect(l.active(l.kitchens.red,'base')).toBeTruthy()})
})

it.each([.3,.55,.75,1])('抓空暈眩 %f 秒，單人隊到時就能再動', stun => {
  const game = new BakeryLogic(groups(2),30,stun)
  expect(game.press('r0',0)).toBe('miss')
  expect(game.press('r0',stun-.01)).toBeNull()
  expect(game.press('r0',stun+.01)).not.toBeNull()
})
