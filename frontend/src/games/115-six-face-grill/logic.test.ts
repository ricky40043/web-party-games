import {describe,it,expect} from 'vitest'
import {GrillLogic,COOK} from './logic'
describe('六面煎煎樂',()=>{it('六面都熟才勝，翻鍋時不加熱',()=>{const l=new GrillLogic(['a','b']);for(let i=0;i<6;i++){if(i)expect(l.flip('a',.5,i*3)).toBe(true);l.step(COOK,i*3+1);if(i<5)expect(l.winner).toBeNull()}expect(l.winner).toBe('a');expect(l.scores().a).toBe(6)});it('大力翻鍋掉出後重置六面，禁止冷卻輸入',()=>{const l=new GrillLogic(['a','b']);l.step(COOK,1);expect(l.flip('a',.95,2)).toBe(true);expect(l.scores().a).toBe(0);expect(l.flip('a',.5,2.2)).toBe(false);l.step(.5,2.5);expect(l.scores().a).toBe(0)});it.each([2,3,8])('%i 人獨立煎煮',n=>{const l=new GrillLogic(Array.from({length:n},(_,i)=>'p'+i));expect(Object.keys(l.scores())).toHaveLength(n)})})

it('誤觸不翻動，正常翻面高度隨力度遞增且落回鍋底',()=>{
 const g=new GrillLogic(['a'])
 for (const p of [.05,.10])expect(g.flip('a',p,0)).toBe(false)
 let previous=0
 for (const p of [.25,.5,.75]){
  const at=p*4
  expect(g.flip('a',p,at)).toBe(true)
  const peak=g.pose('a',at+.18)
  expect(peak.x).toBe(0)
  expect(peak.lift).toBeGreaterThan(previous)
  expect(g.pose('a',at+.37).lift).toBe(0)
  previous=peak.lift
 }
})

it('過猛時飛出、消失，再從鍋中央補上新食材',()=>{
 const g=new GrillLogic(['a'])
 g.flip('a',1,1)
 expect(g.pose('a',1.1).lift).toBeGreaterThan(0)
 expect(g.pose('a',1.45).x).toBeGreaterThan(1.2)
 expect(g.pose('a',1.6).scale).toBe(0)
 expect(g.pose('a',1.95).x).toBe(0)
 expect(g.pose('a',2)).toEqual({x:0,lift:0,scale:1,tilt:0})
})
