const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0))
type P={angle:number;dx:number;z:number;speed:number;stun:number;gate:number;finishAt:number|null}
export class Logic{
 ids:string[];players:Record<string,P>;gates:{z:number;safe:number;boost:boolean}[];now=0;duration:number
 constructor(ids:string[],random:()=>number,duration:number,gateCount=12){this.ids=ids;this.duration=duration;this.players=Object.fromEntries(ids.map(id=>[id,{angle:0,dx:0,z:0,speed:4,stun:0,gate:0,finishAt:null}]));this.gates=Array.from({length:gateCount},(_,i)=>({z:(i+1)*10,safe:i===0?0:i===1?2:Math.floor(random()*8),boost:i%2===0}))}
 axis(id:string,x:number,_y:number){if(this.players[id])this.players[id].dx=clamp(x,-1,1)}
 press(_id:string,_now:number){return false}
 get finishDistance(){return (this.gates.length+1)*10}
 step(dt:number,now:number){this.now=now;for(const p of Object.values(this.players)){if(p.finishAt!==null)continue;if(now>=p.stun){p.angle=(p.angle+p.dx*3.1*dt+Math.PI*2)%(Math.PI*2);p.speed=Math.min(9,p.speed+.55*dt)}else p.speed=Math.max(1.4,p.speed-.8*dt);p.z+=p.speed*dt;while(p.gate<this.gates.length&&p.z>=this.gates[p.gate].z){const g=this.gates[p.gate++],sector=Math.round(p.angle/(Math.PI/4))%8,ok=sector===g.safe||sector===(g.safe+1)%8;if(g.boost){if(ok)p.speed=9}else if(!ok){p.speed=1.5;p.stun=now+1.3}}if(p.z>=this.finishDistance){p.z=this.finishDistance;p.finishAt=now}}}
 over(){return this.now>=this.duration||Object.values(this.players).some(p=>p.finishAt!==null)}
 scores(){const times=Object.values(this.players).map(p=>p.finishAt).filter((v): v is number => v !== null);const best=times.length?Math.min(...times):Infinity;return Object.fromEntries(this.ids.map(id=>[id,this.players[id].finishAt===best?1:0]))}
}