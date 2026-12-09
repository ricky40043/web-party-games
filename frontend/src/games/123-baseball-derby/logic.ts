export const BALLS = 30
export const WINDOW = 0.16
export const SWING_GAP = 0.34
export type PitchKind = 'normal'|'fast'|'slow'|'curve'
export type Pitch = { id:number; kind:PitchKind; start:number; release:number; impact:number }
const KINDS:PitchKind[]=['normal','fast','slow','curve']
const WINDUP=[.3,.7,.16,.82], FLIGHT=[.52,.28,.87,.39]
export function makePitches(random:()=>number,count=BALLS):Pitch[]{
 return Array.from({length:count},(_,id)=>{
  const k=Math.min(3,Math.max(0,Math.floor(random()*4))),start=.8+id*1.37
  return {id,kind:KINDS[k],start,release:start+WINDUP[k],impact:start+WINDUP[k]+FLIGHT[k]}
 })
}
export function ballAt(p:Pitch,now:number){
 const u=Math.max(0,Math.min(1.25,(now-p.release)/(p.impact-p.release)))
 return {x:p.kind==='curve'?Math.sin(Math.PI*u)*.55:0,y:1.1+Math.sin(Math.PI*Math.min(1,u))*.24,z:-2.45+u*4.15}
}
type Batter={hit:Set<number>;last:number;lastHit:number;lastPitch:number|null}
export class DerbyLogic{
 readonly pitches:Pitch[]
 readonly batters:Record<string,Batter>
 constructor(readonly ids:string[],random:()=>number,count=BALLS){
  this.pitches=makePitches(random,count)
  this.batters=Object.fromEntries(ids.map(id=>[id,{hit:new Set<number>(),last:-Infinity,lastHit:-Infinity,lastPitch:null}]))
 }
 swing(id:string,now:number):{accepted:boolean;hit:boolean;pitch?:number}{
  const b=this.batters[id]
  if(!b||!Number.isFinite(now)||now<0||this.over(now)||now-b.last<SWING_GAP)return {accepted:false,hit:false}
  b.last=now
  const p=this.pitches.find(p=>Math.abs(p.impact-now)<=WINDOW)
  if(!p||b.hit.has(p.id))return {accepted:true,hit:false}
  b.hit.add(p.id);b.lastHit=now;b.lastPitch=p.id
  return {accepted:true,hit:true,pitch:p.id}
 }
 current(now:number){return this.pitches.find(p=>now>=p.start&&now<=p.impact+.23)}
 over(now:number){return now>=this.pitches[this.pitches.length-1].impact+.9}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.batters[id].hit.size]))}
}
