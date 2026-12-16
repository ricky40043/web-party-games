import { describe,expect,it } from 'vitest'
import { laundryCountIn, LaundryJudge,OUTER_RADIUS,SPAWN_RADIUS,computeCalibrationOffset,hitOuterLane,makeChart,measureBeatTapDelta,point,target,slidePoint,stats,acceptEntries,type Note,type Grade } from './logic'
import { MOVE_LEAD_MS,outerApproachState } from './drum-renderer'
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
 it('allows smooth fast slides, startup reaction grace, and hold tail grace',()=>{
 // 真人快速順著軌道滑完全程不會因為比引導球快而判 miss
 const s=n('slide',2000),p=target(s),fast=new LaundryJudge([s])
 fast.press(1,p.x,p.y,1010)
 for(let i=1;i<=6;i++){const q=slidePoint(s,i/6);fast.move(1,q.x,q.y)}
 expect(fast.judged.get(0)).toBe('perfect')
 // 按下星星後反應 220ms 才起步滑動，不會在第一個時間點瞬間暴斃
 const human=new LaundryJudge([s])
 human.press(1,p.x,p.y,1000)
 human.tick(1200)
 expect(human.judged.has(0)).toBe(false)
 for(let i=1;i<=6;i++){const q=slidePoint(s,i/6);human.move(1,q.x,q.y);human.tick(1200+i*120)}
 expect(human.judged.get(0)).toBe('perfect')
 // Hold 在尾拍前 80ms 放開仍算成功完成
 const h=n('hold',1500),hj=new LaundryJudge([h])
 hj.press(1,p.x,p.y,1000);hj.release(1,1420)
 expect(hj.judged.get(0)).toBe('perfect')
 })
 it('aligns visual note ring radius 1:1 with outer target at exact beat time without freezing past beat',()=>{
 const atSpawn=outerApproachState(2,2000,2000-MOVE_LEAD_MS)
 const atHalf=outerApproachState(2,2000,2000-MOVE_LEAD_MS/2)
 const atBeat=outerApproachState(2,2000,2000)
 const pastBeat=outerApproachState(2,2000,2080)
 expect(atSpawn.r).toBeCloseTo(SPAWN_RADIUS,5)
 expect(atHalf.r).toBeCloseTo((SPAWN_RADIUS+OUTER_RADIUS)/2,5)
 expect(atBeat.r).toBeCloseTo(OUTER_RADIUS,5)
 expect(atBeat.x).toBeCloseTo(point(2).x,5)
 expect(atBeat.y).toBeCloseTo(point(2).y,5)
 // 過拍後持續等速外推，不急煞卡死在原地
 expect(pastBeat.r).toBeGreaterThan(OUTER_RADIUS)
 // 外圈扇區與中央直接點擊 shake 均支援
 expect(hitOuterLane(point(5,34).x,point(5,34).y)).toBe(5)
 const sk=n('shake'),sj=new LaundryJudge([sk])
 sj.press(1,50,50,1015)
 expect(sj.judged.get(0)).toBe('perfect')
 })
 it('shake, EX and missed notes are independent; results are idempotent and bounded',()=>{
 const a=n('shake'),j=new LaundryJudge([a]);j.shake(1000);expect(j.judged.get(0)).toBe('perfect')
 const ex=new LaundryJudge([n('ex')]);const p=target(n('ex'));ex.press(1,p.x,p.y,1090);expect(ex.judged.get(0)).toBe('perfect')
 const m=new LaundryJudge([n('tap')]);m.tick(1200);expect(m.judged.get(0)).toBe('miss')
 const judged=new Map<number,Grade>();expect(acceptEntries([a],judged,[[0,'perfect']],100)).toEqual([])
 expect(acceptEntries([a],judged,[[0,'perfect'],[0,'great'],[77,'perfect']],1000)).toEqual([[0,'perfect']])
 expect(stats([a],judged).clean).toBe(100)
 })
 it('computes 5-tap beat calibration offset with outlier rejection and aligns subsequent taps',()=>{
 const beatMs=500
 // 模擬喇叭與觸控整體延遲約 +42ms，其中第 3 下手滑點成 +140ms
 const rawTaps=[540,1044,1640,2042,2538]
 const deltas=rawTaps.map(t=>measureBeatTapDelta(t,beatMs)!.deltaMs)
 expect(deltas).toEqual([40,44,140,42,38])
 const {offsetMs,spreadMs}=computeCalibrationOffset(deltas)
 // 去掉最低 38 與最高 140，取 [40, 42, 44] 平均 = +42ms！
 expect(offsetMs).toBe(42)
 expect(spreadMs).toBe(4)
 // 套用 calibratedSong = rawSong - offsetMs 後，玩家在 t=1042ms 點擊 t=1000ms 的音符即為 0ms 完美命中！
 const note=n('tap'),p=target(note),j=new LaundryJudge([note])
 j.press(1,p.x,p.y,1042-offsetMs)
 expect(j.judged.get(0)).toBe('perfect')
 })
})
import { CUSTOM_MP3_TRACKS, buildCustomTrackBeats } from '@/sdk/custom-tracks'
import { playableBeat, subdivisionMs } from '@/sdk/beat-evidence'
import { makeRhythmScore } from '@/sdk/rhythm-score'

it('covers strong beats and only charts audible runs on all 30 songs',()=>{
 const ac={createBuffer:(_:number,length:number)=>{const pcm=new Float32Array(length);return {getChannelData:()=>pcm}}} as unknown as AudioContext
 const grids=CUSTOM_MP3_TRACKS.map(track=>buildCustomTrackBeats(track,40))
 for(let i=0;i<20;i++)grids.push(makeRhythmScore(ac,'296-laundry-rhythm','audit',40,i).track.beats)
 for(const beats of grids)for(const level of [1,2,3]){
  const chart=makeChart(beats,level)
  const used=new Set(chart.flatMap(n=>[n.t,n.end]))
  const allowed=new Set<number>()
  beats.forEach((sec,i)=>{
   const t=Math.round(sec*1000)
   if(t>=1800&&t<=37500&&i%2===0)expect(used.has(t)).toBe(true)
   if(playableBeat(beats,i))allowed.add(t)
   const mid=subdivisionMs(beats,i)
   if(mid!==undefined)allowed.add(mid)
  })
  expect([...used].every(t=>allowed.has(t))).toBe(true)
 }
},30000)

it.each([88,93,100,103,112,123,124,130,150])('校正使用 %i BPM 原速，十秒後不再發聲', bpm => {
 const {beatMs, clicks} = laundryCountIn(bpm, 1, 321)
 expect(beatMs).toBeCloseTo(60000/bpm)
 expect(clicks[0]).toBeCloseTo(321 + beatMs)
 expect(clicks.at(-1)).toBeLessThan(10321)
 expect(clicks.at(-1)! + beatMs).toBeGreaterThanOrEqual(10321 - 1e-6)
})
