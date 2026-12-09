export const FINISH=140
export type Obstacle={distance:number;lane:number}
export type Racer={distance:number;lane:number;gear:number;stunUntil:number;lastMove:number;lastBoost:number;finishAt:number|null}
export class RiverLogic{
 readonly players:Record<string,Racer>;readonly obstacles:Obstacle[];winnerAt:number|null=null
 constructor(readonly ids:string[],random:()=>number,readonly duration=45,readonly finish=FINISH){this.obstacles=Array.from({length:15},(_,i)=>({distance:9+i*8.2,lane:Math.min(2,Math.floor(random()*3))}));this.players=Object.fromEntries(ids.map(id=>[id,{distance:0,lane:1,gear:1,stunUntil:0,lastMove:-Infinity,lastBoost:-Infinity,finishAt:null}]))}
 over(now:number){return this.winnerAt!==null||now>=this.duration}
 move(id:string,x:number,now:number){const p=this.players[id];if(!p||this.over(now)||now<p.stunUntil||now-p.lastMove<.17||!Number.isFinite(x)||Math.abs(x)<.45)return false;const n=Math.max(0,Math.min(2,p.lane+Math.sign(x)));if(n===p.lane)return false;p.lane=n;p.lastMove=now;return true}
 boost(id:string,now:number){const p=this.players[id];if(!p||this.over(now)||now<p.stunUntil||now-p.lastBoost<.17||p.gear===6)return false;p.gear++;p.lastBoost=now;return true}
 step(dt:number,now:number){const hit:string[]=[];if(this.over(now))return hit;const h=Math.max(0,Math.min(.1,dt));let won=false;for(const id of this.ids){const p=this.players[id];if(now<p.stunUntil||p.finishAt!==null)continue;const next=p.distance+h*(2.3+p.gear*1.5);const o=this.obstacles.find(o=>o.distance>p.distance&&o.distance<=next&&p.lane===o.lane);if(o){p.distance=o.distance;p.gear=1;p.stunUntil=now+1;hit.push(id)}else p.distance=Math.min(this.finish,next);if(p.distance>=this.finish){p.finishAt=now;won=true}}if(won)this.winnerAt=now;return hit}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].finishAt!==null?1000:Math.round(this.players[id].distance*100)/100]))}
}
