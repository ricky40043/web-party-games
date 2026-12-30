import { teamResultText } from '../team-result-text'
import {TeamsRound,clamp,dist} from '@/sdk/round-216-base'
type Car={x:number;z:number;next:number;stun:number;finish:number}
export class Logic extends TeamsRound{
 path=[{x:-4,z:4},{x:-4,z:1},{x:1,z:1},{x:1,z:4},{x:4,z:4},{x:4,z:-2},{x:-2,z:-2},{x:-2,z:-5},{x:4,z:-5}];cars:Car[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly stunMs=0.65){super(ids,random,duration);this.cars=[0,1].map(()=>({...this.path[0],next:1,stun:0,finish:0}))}
 role(id:string){const m=this.members[this.teamOf[id]];return m.length===1?2:m.indexOf(id)%2}
 hazards(now=this.now){return [{x:-1+Math.sin(now*1.7)*2,z:1},{x:4,z:1+Math.sin(now*1.2)*2},{x:1+Math.sin(now*1.6)*2,z:-2}]}
 onTrack(p:{x:number;z:number}){return this.path.slice(1).some((b,i)=>{const a=this.path[i],x=b.x-a.x,z=b.z-a.z,t=clamp(((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z),0,1);return Math.hypot(p.x-a.x-t*x,p.z-a.z-t*z)<.72})}
 step(dt:number,now:number){super.step(dt,now);for(let s=0;s<2;s++){const q=this.cars[s],m=this.members[s];if(q.finish||now<q.stun)continue;const xs=m.filter(id=>this.role(id)!==1),zs=m.filter(id=>this.role(id)!==0),dx=xs.reduce((a,id)=>a+this.players[id].dx,0)/Math.max(1,xs.length),dz=zs.reduce((a,id)=>a+this.players[id].dz,0)/Math.max(1,zs.length);const x={x:q.x+dx*dt*4,z:q.z};if(this.onTrack(x))q.x=x.x;const z={x:q.x,z:q.z+dz*dt*4};if(this.onTrack(z))q.z=z.z;if(this.hazards(now).some(v=>dist(q,v)<.55)){q.stun=now+this.stunMs;continue}if(q.next<this.path.length&&dist(q,this.path[q.next])<.55){q.next++;if(q.next===this.path.length)q.finish=now}for(const id of m)this.players[id].score=q.next-1}}
 over(){return super.over()||this.cars.some(q=>q.finish>0)}
  details() {
    return teamResultText(this, s => {
      const car = this.cars[s]
      const total = this.path.length - 1
      return car.finish ? `完賽 ${total}/${total}` : `檢查點 ${car.next - 1}/${total}`
    })
  }
 scores(){return this.teamScores(this.cars.map(q=>q.next-1+(q.finish?1:0)))}
}
