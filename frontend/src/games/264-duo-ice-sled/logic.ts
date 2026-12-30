import { teamResultText } from '../team-result-text'
import {TeamsRound,clamp} from '@/sdk/round-216-base'
type Sled={x:number;speed:number;distance:number;push:number;out:boolean;boost:number}
export class Logic extends TeamsRound{
 readonly boostDistances: number[]
 constructor(ids:string[],random:()=>number,duration:number,readonly finishDistance=150){super(ids,random,duration);this.boostDistances=[35,80,120].map(m=>m*finishDistance/150)}
 sleds:Sled[]=[{x:0,speed:0,distance:0,push:0,out:false,boost:0},{x:0,speed:0,distance:0,push:0,out:false,boost:0}]
 curve(distance:number){return Math.sin(distance*.075)*1.7+Math.sin(distance*.15)*.55}
 press(id:string,now:number){if(now>=3||!this.can(id,now,.16))return false;this.sleds[this.teamOf[id]].push+=1/this.members[this.teamOf[id]].length;this.players[id].last=now;return true}
 step(dt:number,now:number){super.step(dt,now);if(now<3)return;for(let s=0;s<2;s++){const q=this.sleds[s],m=this.members[s];if(q.out||q.distance>=this.finishDistance)continue;const dx=m.reduce((n,id)=>n+this.players[id].dx,0)/m.length,dz=m.reduce((n,id)=>n+this.players[id].dz,0)/m.length;if(q.speed===0)q.speed=4+Math.min(4,q.push*.25);q.speed=clamp(q.speed+(1.2-dz*2.4-q.speed*.13)*dt,2,11);const old=q.distance;q.distance=Math.min(this.finishDistance,q.distance+q.speed*dt);q.x+=dx*dt*2.7-(this.curve(q.distance)-this.curve(old));const next=this.boostDistances[q.boost];if(next!==undefined&&q.distance>=next){if(Math.abs(q.x)<.7)q.speed=Math.min(13,q.speed+3);q.boost++}if(Math.abs(q.x)>1.8)q.out=true;for(const id of m)this.players[id].score=q.out?0:q.distance}}
 over(){return super.over()||this.sleds.some(q=>q.distance>=this.finishDistance)||this.sleds.every(q=>q.out)}
  details() {
    return teamResultText(this, s => {
      const car = this.sleds[s]
      if (car.out) return '出界淘汰'
      return car.distance >= this.finishDistance
        ? `完賽 ${this.finishDistance} 公尺`
        : `前進 ${Math.floor(car.distance * 100) / 100} 公尺`
    })
  }
 scores(){return this.teamScores(this.sleds.map(q=>q.out?0:q.distance))}
}
