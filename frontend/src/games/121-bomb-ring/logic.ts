import {MIN_HOLD_MS,BREAK_MS} from '../032-hot-potato/logic'
export type Bomb={id:number;holder:string;received:number;from:string;passAt:number}
export class RingLogic{
 readonly alive:Set<string>;readonly eliminatedAt=new Map<string,number>();readonly connected:Set<string>; bombs:Bomb[]=[];round=0;deadline=0;phase:'waiting'|'playing'|'between'|'over'='waiting'
 constructor(readonly ids:string[],readonly teamOf:Record<string,string>,private random:()=>number,readonly duration=60,readonly rounds=5){this.alive=new Set(ids);this.connected=new Set(ids)}
 private pool(){return this.ids.filter(id=>this.alive.has(id))}
 private pick(n:number){return Math.floor(Math.min(.999999,Math.max(0,this.random()))*n)}
 begin(now:number){if(this.phase!=='waiting'&&this.phase!=='between')return;const pool=this.pool();if(new Set(pool.map(id=>this.teamOf[id])).size<=1||this.round>=this.rounds){this.phase='over';return}
  this.round++;const count=Math.min(pool.length-1,[6,4,3,1,1][this.round-1],Math.max(1,Math.ceil(pool.length*.75)));const choices=[...pool];this.bombs=Array.from({length:count},(_,i)=>{const holder=choices.splice(this.pick(choices.length),1)[0];return {id:i,holder,received:now,from:holder,passAt:now}});this.phase='playing';this.deadline=now+7+this.random()*3}
 next(id:string){const pool=this.pool(),i=pool.indexOf(id);return i<0?undefined:pool[(i+1)%pool.length]}
 pass(id:string,now:number){if(this.phase!=='playing'||now>=this.deadline)return false;const b=this.bombs.find(b=>b.holder===id),to=this.next(id);if(!b||!to||to===id||this.bombs.some(v=>v.holder===to)||now-b.received<MIN_HOLD_MS/1000)return false;b.from=id;b.holder=to;b.received=now;b.passAt=now;return true}
 step(now:number){
  if(this.phase==='over')return false
  if(now>=this.duration){this.phase='over';return true}
  if(this.phase==='between'&&now>=this.deadline){this.begin(now);return true}
  if(this.phase==='playing'){
   if(now>=this.deadline){for(const b of this.bombs){this.alive.delete(b.holder);this.eliminatedAt.set(b.holder,now)}this.phase='between';this.deadline=now+BREAK_MS/1000;return true}
   let changed=false;for(const b of this.bombs)if(!this.connected.has(b.holder)&&now-b.received>=1)changed=this.pass(b.holder,now)||changed;return changed
  }return false
 }
 teamScores(){const groups=[...new Set(Object.values(this.teamOf))];return Object.fromEntries(groups.map(t=>{const members=this.ids.filter(id=>this.teamOf[id]===t),alive=members.filter(id=>this.alive.has(id)).length;return [t,alive/members.length]}))}
 scores(){const totals=this.teamScores();return Object.fromEntries(this.ids.map(id=>{const team=this.teamOf[id],n=this.ids.filter(x=>this.teamOf[x]===team).length;return [id,totals[team]/n]}))}
}
