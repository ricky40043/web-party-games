import { describe,expect,it } from 'vitest'
import { LaundryJudge,makeChart,point,target,slidePoint,stats,acceptEntries,type Note,type Grade } from './logic'
const n=(kind:Note['kind'],end=1000):Note=>({id:0,kind,t:1000,end,lane:0,turn:3})
describe('laundry rhythm local judgement',()=>{
 it('uses measured beat timestamps and supports all note styles',()=>{
 const beats=Array.from({length:80},(_,i)=>i*.497+Math.sin(i)*.007)
 const chart=makeChart(beats)
 expect(new Set(chart.map(n=>n.kind)).size).toBe(8)
 expect(chart.every(n=>beats.some(t=>Math.round(t*1000)===n.t))).toBe(true)
 expect(chart.some(n=>chart.some(m=>n.id!==m.id&&m.t===n.t))).toBe(true)
 })
 it('judges immediately with no network and two independent pointers',()=>{
 const a=n('tap'),b={...a,id:1,lane:4},j=new LaundryJudge([a,b])
 const p=point(0),q=point(4);j.press(1,p.x,p.y,1000);j.press(2,q.x,q.y,1000)
 expect(stats([a,b],j.judged)).toMatchObject({score:100000,combo:2})
 })
 it('requires actual hold duration and slide checkpoints',()=>{
 const h=n('hold',1500),p=target(h),j=new LaundryJudge([h]);j.press(1,p.x,p.y,1000);j.release(1,1200);expect(j.judged.get(0)).toBe('miss')
 const s=n('slide',1600),a=new LaundryJudge([s]);a.press(1,p.x,p.y,1000)
 for(let i=1;i<=6;i++){const q=slidePoint(s,i/6);a.move(1,q.x,q.y);a.tick(1000+i*100)}
 expect(a.judged.get(0)).toBe('perfect')
 const b=new LaundryJudge([s]);b.press(1,p.x,p.y,1000);const q=slidePoint(s,1);b.move(1,q.x,q.y);b.tick(1100);expect(b.judged.get(0)).toBe('miss')
 })
 it('shake, EX and missed notes are independent; results are idempotent and bounded',()=>{
 const a=n('shake'),j=new LaundryJudge([a]);j.shake(1000);expect(j.judged.get(0)).toBe('perfect')
 const ex=new LaundryJudge([n('ex')]);const p=target(n('ex'));ex.press(1,p.x,p.y,1090);expect(ex.judged.get(0)).toBe('perfect')
 const m=new LaundryJudge([n('tap')]);m.tick(1200);expect(m.judged.get(0)).toBe('miss')
 const judged=new Map<number,Grade>();expect(acceptEntries([a],judged,[[0,'perfect']],100)).toEqual([])
 expect(acceptEntries([a],judged,[[0,'perfect'],[0,'great'],[77,'perfect']],1000)).toEqual([[0,'perfect']])
 expect(stats([a],judged).clean).toBe(100)
 })
})
