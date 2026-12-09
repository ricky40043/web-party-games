import {PartyRound,clamp} from '@/sdk/round-216-base'
type Person={x:number;z:number;kind:number;phase:number}
export class Logic extends PartyRound{
 people:Person[]=[];count:Record<string,number>={};total=0
 constructor(ids:string[],random:()=>number,duration:number, readonly decoys = 6){super(ids,random,duration);const n=12+Math.floor(random()*12);for(let i=0;i<n+this.decoys;i++){const kind=i<n?1:0;this.people.push({x:(i%2?1:-1)*(1.3+random()*.45),z:-7.5+random()*15,kind,phase:random()*6.28});this.total+=kind}for(const id of ids){this.players[id].x=0;this.players[id].z=7;this.count[id]=0}}
 position(q:Person,now=this.now){return {x:q.x+Math.sin(now*.75+q.phase)*.42,z:clamp(q.z+Math.sin(now*.55+q.phase)*1.3,-7.8,7.8)}}
 press(id:string,now:number){if(!this.can(id,now,.12))return false;const p=this.players[id];this.count[id]=clamp(this.count[id]+(p.dz>.55?-1:1),0,60);p.last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];p.x=clamp(p.x+p.dx*dt*3.5,-2.1,2.1);p.z=clamp(p.z+p.dz*dt*4,-7.8,7.8);p.score=now>=this.duration?Math.max(0,100-Math.abs(this.count[id]-this.total)):this.count[id]}}
}
