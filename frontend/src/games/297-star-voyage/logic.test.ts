import {describe,expect,it} from 'vitest'
import {VoyageJudge,makeChart,stats,acceptEntries,catchDistance,wrap,type Note,type Grade} from './logic'
const n=(kind:Note['kind'],extra:Partial<Note>={}):Note=>({id:0,t:1000,kind,angle:0,...extra})
describe('star voyage local rhythm',()=>{
 it('preserves measured beats and four difficulty charts',()=>{
 const beats=Array.from({length:80},(_,i)=>i*.493+Math.sin(i)*.006)
 const easy=makeChart(beats,1),hard=makeChart(beats,4)
 expect(easy.every(n=>beats.some(t=>Math.round(t*1000)===n.t))).toBe(true)
 expect(new Set(hard.map(n=>n.kind)).size).toBe(7)
 for(const kind of ['tap','slide','miniSlide','flick'])expect(hard.some(n=>n.kind===kind&&n.combined)).toBe(true);expect(hard.some(n=>n.dir===1)).toBe(true);expect(hard.some(n=>n.dir===-1)).toBe(true)
 expect(hard.every((n,i)=>n.id===i&&(!i||n.t>=hard[i-1].t))).toBe(true)
 })
 it('tap and double tap immediately score independently',()=>{
 const a=n('tap'),b=n('tap',{id:1,angle:180}),j=new VoyageJudge([a,b])
 j.press(1,{angle:0,radius:1},1000);j.press(2,{angle:180,radius:1},1000)
 expect(stats([a,b],j.judged)).toMatchObject({score:1000000,combo:2})
 })
 it('slide requires held contact, not a tracing gesture; mini slide narrower',()=>{
 const a=n('slide'),j=new VoyageJudge([a]);j.press(1,{angle:20,radius:1},800);j.tick(1000);expect(j.judged.get(0)).toBe('perfect+')
 const b=n('miniSlide'),k=new VoyageJudge([b]);k.press(1,{angle:20,radius:1},800);k.tick(1000);k.tick(1160);expect(k.judged.get(0)).toBe('miss')
 const c=new VoyageJudge([a]);c.press(1,{angle:0,radius:1},800);c.release(1);c.tick(1160);expect(c.judged.get(0)).toBe('miss')
 })
 it('catch uses both side collectors; obstacles invert the condition',()=>{
 expect(catchDistance(180,0)).toBe(0)
 const c=new VoyageJudge([n('catch',{angle:45})]);c.sample(45,990);c.tick(1000);expect(c.judged.get(0)).toBe('perfect+')
 const a=new VoyageJudge([n('avoid')]);a.sample(0,990);a.tick(1000);expect(stats(a.notes,a.judged).shield).toBe(80)
 const b=new VoyageJudge([n('avoid')]);b.sample(60,990);b.tick(1000);expect(b.judged.get(0)).toBe('perfect+')
 })
 it('rotate needs correct signed displacement and speed',()=>{
 const a=n('rotate',{dir:1}),j=new VoyageJudge([a]);j.sample(0,850);j.sample(40,1000);expect(j.judged.get(0)).toBe('perfect+')
 const k=new VoyageJudge([a]);k.sample(0,850);k.sample(-40,1000);k.tick(1160);expect(k.judged.get(0)).toBe('miss')
 const s=new VoyageJudge([a]);s.sample(0,400);s.sample(40,1000);s.tick(1160);expect(s.judged.get(0)).toBe('miss')
 expect(wrap(-179-179)).toBe(2)
 })
 it('flick must move, mixed note also requires alignment',()=>{
 const a=n('flick',{combined:true}),j=new VoyageJudge([a]);j.press(1,{angle:0,radius:1},1000);expect(j.judged.size).toBe(0);j.move(1,{angle:2,radius:1},1010,15);expect(j.judged.get(0)).toBe('perfect+')
 const b=new VoyageJudge([n('tap',{combined:true,angle:45})]);b.press(1,{angle:45,radius:1},1000);b.tick(1160);expect(b.judged.get(0)).toBe('miss')
 })
 it('rejects duplicate, malformed and premature result packets',()=>{
 const a=n('tap'),m=new Map<number,Grade>();expect(acceptEntries([a],m,[[0,'perfect+']],100)).toEqual([])
 expect(acceptEntries([a],m,[[0,'perfect+'],[0,'miss'],[9,'perfect'],[0,'invalid']],1000)).toEqual([[0,'perfect+']])
 expect(stats([a],m).score).toBe(1000000)
 })
})
