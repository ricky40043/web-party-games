import { Round, type Shot } from '@/sdk/round-176-base'
export class Logic extends Round {
 readonly shots: Record<string,Shot[]>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly throwMs=0.35){super(ids,random,duration);for(const id of ids)this.shots[id]=[]}
 mouth(high:boolean,now:number){const phase=(now+(high?1.25:0))%3;return phase<1.25?1:phase<1.9?3:0}
 axis(id:string,x:number,z:number){super.axis(id,x,z);const p=this.players[id];if(p&&Math.abs(p.dz)>.3)p.cursor=p.dz<0?1:0}
 press(id:string,now:number){
  if(!this.ready(id,now,this.throwMs))return false
  const p=this.players[id]
  p.last=now
  this.shots[id].push({start:now,high:p.cursor===1})
  p.shot=this.shots[id][0]
  return true
 }
 step(dt:number,now:number){
  super.step(dt,now)
  for(const id of this.ids){
   const p=this.players[id],shots=this.shots[id]
   while(shots.length&&shots[0].start+.65<=this.now){
    const shot=shots.shift()!
    p.score+=this.mouth(shot.high,shot.start+.65)
   }
   p.shot=shots[0]??null
  }
 }
}
