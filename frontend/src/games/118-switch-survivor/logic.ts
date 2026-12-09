export const TURN=4
export const REVEAL=1.05
export class SwitchLogic{
 alive:string[];order:Record<string,number>;turn=0;available:number[]=[];bad=0;deadline:number;revealAt:number|null=null;selected=-1;victim:string|null=null;safeCount=0;eliminated=0
 constructor(readonly ids:string[],private random:()=>number,readonly turnSeconds=TURN){this.deadline=this.turnSeconds;this.alive=[...ids];this.order=Object.fromEntries(ids.map(id=>[id,0]));this.reset(0)}
 get current(){return this.alive[this.turn]}
 get over(){return this.alive.length<=1}
 private pick(n:number){return Math.floor(Math.max(0,Math.min(.999999,this.random()))*n)}
 private reset(now:number){this.available=Array.from({length:Math.max(3,this.alive.length+1)},(_,i)=>i);this.bad=this.available[this.pick(this.available.length)];this.safeCount=0;this.deadline=now+this.turnSeconds}
 choose(id:string,k:number,now:number){if(this.over||this.revealAt!==null||id!==this.current||!Number.isInteger(k)||!this.available.includes(k)||now>this.deadline)return false;this.selected=k;this.available=this.available.filter(v=>v!==k);this.victim=k===this.bad?id:null;this.revealAt=now;return true}
 step(now:number){
  if(this.over)return false
  if(this.revealAt!==null){
   if(now-this.revealAt<REVEAL)return false
   if(this.victim){this.order[this.victim]=++this.eliminated;this.alive.splice(this.turn,1);this.turn%=this.alive.length;this.reset(now)}
   else{this.turn=(this.turn+1)%this.alive.length;this.safeCount++;if(this.safeCount>=this.alive.length)this.reset(now);else this.deadline=now+this.turnSeconds}
   this.revealAt=null;this.selected=-1;this.victim=null;return true
  }
  if(now>=this.deadline)return this.choose(this.current,this.available[this.pick(this.available.length)],this.deadline)
  return false
 }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.alive.includes(id)?this.ids.length:this.order[id]]))}
}
