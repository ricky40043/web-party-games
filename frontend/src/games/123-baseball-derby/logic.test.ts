import {describe,it,expect} from 'vitest'
import {DerbyLogic,BALLS,WINDOW,ballAt} from './logic'
describe('棒球打擊王',()=>{
 it.each([2,3,8])('%i 人共用公平的30球，分數獨立',n=>{
  const l=new DerbyLogic(Array.from({length:n},(_,i)=>'p'+i),()=>.4)
  expect(l.pitches).toHaveLength(BALLS)
  for(const p of l.pitches)expect(l.swing('p0',p.impact).hit).toBe(true)
  expect(l.scores().p0).toBe(30);expect(l.scores().p1).toBe(0);expect(l.over(45)).toBe(true)
 })
 it('太早、太晚及同一球重複揮棒不得分',()=>{
  const l=new DerbyLogic(['a','b'],()=>0),p=l.pitches[0]
  expect(l.swing('a',p.impact-WINDOW-.05).hit).toBe(false)
  expect(l.swing('b',p.impact).hit).toBe(true)
  expect(l.swing('b',p.impact+.02).accepted).toBe(false)
  expect(l.swing('a',p.impact+.3).hit).toBe(false)
  expect(l.swing('x',p.impact).accepted).toBe(false)
 })
 it('球抵達打擊區時，畫面與判定使用同一條軌跡',()=>{
  const l=new DerbyLogic(['a','b'],()=>.99),p=l.pitches[0]
  expect(ballAt(p,p.impact).z).toBeCloseTo(1.7)
  expect(ballAt(p,p.impact).x).toBeCloseTo(0)
 })
})
