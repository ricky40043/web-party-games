import type {Team} from '../../sdk/teams'

export const FULL_STROKE=.7
export const MIN_STROKE=.16
export const RESET_GAP=.1
export const AIR_PER_STROKE=4.5
export const TARGET=100
export type Pump={heldAt:number|null;lastRelease:number;contribution:number;pumps:number;lastAir:number}
export class BalloonTeamLogic{
 readonly pumps:Record<string,Pump>
 readonly pressure:Record<string,number>
 readonly teamOf:Record<string,string>
 winner:string|null=null
 ended=false
 constructor(readonly groups:Team[],readonly duration=30,readonly target=TARGET){
  this.teamOf=Object.fromEntries(groups.flatMap(t=>t.members.map(id=>[id,t.id])))
  this.pumps=Object.fromEntries(Object.keys(this.teamOf).map(id=>[id,{heldAt:null,lastRelease:-Infinity,contribution:0,pumps:0,lastAir:0}]))
  this.pressure=Object.fromEntries(groups.map(t=>[t.id,0]))
 }
 gauge(id:string,now:number){const p=this.pumps[id];return !p||p.heldAt===null?0:Math.max(0,Math.min(1,(now-p.heldAt)/FULL_STROKE))}
 press(id:string,now:number){const p=this.pumps[id];if(!p||this.ended||!Number.isFinite(now)||now>=this.duration||p.heldAt!==null||now-p.lastRelease<RESET_GAP)return false;p.heldAt=now;return true}
 release(id:string,now:number){
  const p=this.pumps[id];if(!p||p.heldAt===null||!Number.isFinite(now)||now<p.heldAt)return 0
  const held=now-p.heldAt,fill=this.gauge(id,now);p.heldAt=null;p.lastRelease=now;p.lastAir=0
  if(this.ended||now>=this.duration||held<MIN_STROKE)return 0
  const team=this.teamOf[id],n=this.groups.find(t=>t.id===team)!.members.length
  // Equal average pumping skill produces equal team pressure, even 1 vs 2 or 3 vs 4.
  const air=Math.min(this.target-this.pressure[team],AIR_PER_STROKE*fill/n)
  this.pressure[team]+=air;p.contribution+=air;p.lastAir=air;p.pumps++
  if(this.pressure[team]>=this.target-1e-8){this.pressure[team]=this.target;this.winner=team;this.ended=true}
  return air
 }
 disconnect(id:string){const p=this.pumps[id];if(p)p.heldAt=null}
 step(now:number){if(now>=this.duration)this.ended=true}
 scores(){
  const out:Record<string,number>={}
  for(const team of this.groups){
   const n=team.members.length
   if(!this.ended){for(const id of team.members)out[id]=this.pumps[id].contribution;continue}
   // Original timeout is a draw, even if the gauges differ. 120 divides evenly by 1–4.
   if(this.winner===null){for(const id of team.members)out[id]=120/n;continue}
   if(this.winner!==team.id){for(const id of team.members)out[id]=0;continue}
   // Integer team total prevents floating-point team rank discrepancies; contribution remains visible.
   let remaining=120
   team.members.forEach((id,i)=>{const s=i===n-1?remaining:Math.min(remaining,Math.round(120*this.pumps[id].contribution/this.target));out[id]=s;remaining-=s})
  }
  return out
 }
}
