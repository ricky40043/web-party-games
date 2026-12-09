export const TURN=5
export const FIRST_WAIT=3
export class SleepLogic {
 readonly points:Record<string,number>
 readonly limit:number
 turn=0; total=0; start=0; first:number|null=null; last=-Infinity
 wokenBy:string|null=null
 constructor(readonly ids:string[],random:()=>number,readonly turnSeconds=TURN){
  this.points=Object.fromEntries(ids.map(id=>[id,0]))
  this.limit=25+Math.floor(Math.max(0,Math.min(.999999,random()))*13)
  this.turn=Math.floor(Math.max(0,Math.min(.999999,random()))*ids.length)
 }
 get current(){return this.ids[this.turn]}
 get warning(){return this.total>=this.limit-4?2:this.total>=this.limit-9?1:0}
 get deadline(){return this.first===null?this.start+FIRST_WAIT:this.first+this.turnSeconds}
 pet(id:string,now:number){
  if(this.wokenBy||id!==this.current||!Number.isFinite(now)||now>=this.deadline||now-this.last<.3)return false
  if(this.first===null)this.first=now
  this.last=now;this.total++;this.points[id]++
  if(this.total>=this.limit){this.wokenBy=id;this.points[id]=0}
  return true
 }
 step(now:number){if(!this.wokenBy&&now>=this.deadline){this.turn=(this.turn+1)%this.ids.length;this.start=now;this.first=null;this.last=-Infinity;return true}return false}
}
