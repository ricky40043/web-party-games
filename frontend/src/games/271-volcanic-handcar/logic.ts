import { teamResultText } from '../team-result-text'
import {TeamsRound} from '@/sdk/round-216-base'
type Car={distance:number;speed:number;lean:number;out:boolean}
export class Logic extends TeamsRound{
 constructor(ids:string[],random:()=>number,duration:number,readonly finishDistance=120){super(ids,random,duration)}
 cars:Car[]=[{distance:0,speed:0,lean:0,out:false},{distance:0,speed:0,lean:0,out:false}]
 curve(d:number){return Math.sin(d*.11)*.85+Math.sin(d*.23)*.2}
 press(id:string,now:number){if(!this.can(id,now,.15))return false;const p=this.players[id],q=this.cars[this.teamOf[id]];if(q.out)return false;p.last=now;q.speed=Math.min(11,q.speed+1.1/this.members[this.teamOf[id]].length);return true}
 step(dt:number,now:number){
   super.step(dt,now)
   let elapsed = dt
   const arrivals = [Infinity, Infinity]
   for(let s=0;s<2;s++){const q=this.cars[s],m=this.members[s];if(q.out||q.distance>=this.finishDistance)continue;const dx=m.reduce((n,id)=>n+this.players[id].dx,0)/m.length,dz=m.reduce((n,id)=>n+this.players[id].dz,0)/m.length;q.speed=Math.max(0,q.speed-dt*(.65+Math.max(0,dz)*4));const force=this.curve(q.distance)*Math.pow(q.speed/8,2);q.lean+=(force+dx*.9-q.lean*.8)*dt;if(Math.abs(q.lean)>1.15){q.out=true;for(const id of m)this.players[id].out=true}else if (q.speed > 0) {
       arrivals[s] = (this.finishDistance - q.distance) / q.speed
       elapsed = Math.min(elapsed, arrivals[s])
     }
   }
   // 同幀越線只推進到第一台車抵達的時刻，保留同時到達的平手。
   this.cars.forEach((q, s) => {
     if (!q.out && q.distance < this.finishDistance) {
       q.distance = arrivals[s] <= elapsed ? this.finishDistance : q.distance + q.speed * elapsed
     }
     for (const id of this.members[s]) this.players[id].score = q.out ? 0 : q.distance
   })
 }
 over(){return super.over()||this.cars.some(q=>q.distance>=this.finishDistance)||this.cars.every(q=>q.out)}
  details() {
    return teamResultText(this, s => {
      const car = this.cars[s]
      if (car.out) return '脫軌淘汰'
      return car.distance >= this.finishDistance
        ? `完賽 ${this.finishDistance} 公尺`
        : `前進 ${Math.floor(car.distance * 100) / 100} 公尺`
    })
  }
 scores(){return this.teamScores(this.cars.map(q=>q.out?0:q.distance))}
}
