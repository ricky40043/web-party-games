export const LAP=85,LAPS=4,MAX_SPEED=12,SAFE=6.8
export type Racer={id:string;distance:number;speed:number;throttle:number;skidUntil:number;outAt:number|null;finishAt:number|null}
export function curved(distance:number){const f=((distance%LAP)+LAP)%LAP/LAP;return f>=.19&&f<.31||f>=.69&&f<.81}
export class SpeedwayLogic{
 readonly players:Record<string,Racer>;winnerAt:number|null=null
 constructor(readonly ids:string[],readonly duration=60,readonly laps=LAPS){this.players=Object.fromEntries(ids.map(id=>[id,{id,distance:0,speed:0,throttle:0,skidUntil:0,outAt:null,finishAt:null}]))}
 get active(){return this.ids.filter(id=>this.players[id].outAt===null&&this.players[id].finishAt===null)}
 over(now:number){return now>=this.duration||this.winnerAt!==null||this.active.length===0}
 set(id:string,x:number,y:number){const p=this.players[id];if(p&&p.outAt===null&&p.finishAt===null&&Number.isFinite(x)&&Number.isFinite(y))p.throttle=Math.min(1,Math.hypot(x,y))}
 clear(id:string){if(this.players[id])this.players[id].throttle=0}
 step(dt:number,now:number){const skids:string[]=[],outs:string[]=[],finished:string[]=[];if(this.over(now))return {skids,outs,finished};const h=Math.max(0,Math.min(.1,dt));for(const id of this.active){const p=this.players[id];if(now<p.skidUntil){p.speed=0;continue}const target=p.throttle*MAX_SPEED,rate=target>p.speed?13:20;p.speed+=Math.sign(target-p.speed)*Math.min(Math.abs(target-p.speed),rate*h);const next=p.distance+p.speed*h;if(curved(next)&&p.speed>SAFE){p.distance=next;p.speed=0;p.skidUntil=now+1.05;skids.push(id);continue}p.distance=next;if(p.distance>=LAP*this.laps){p.distance=LAP*this.laps;p.finishAt=now;finished.push(id)}}
 const leader=Math.max(...Object.values(this.players).map(p=>p.distance));for(const id of this.active){const p=this.players[id];if(leader-p.distance>=LAP){p.outAt=now;p.speed=0;p.throttle=0;outs.push(id)}}if(finished.length)this.winnerAt=now;return {skids,outs,finished}}
 scores(){return Object.fromEntries(this.ids.map(id=>{const p=this.players[id];return [id,this.winnerAt===null?0:p.finishAt!==null?1000:p.outAt!==null?0:Math.round(p.distance*100)/100]}))}
}
