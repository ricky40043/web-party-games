import {spawnRing,StickState,steer,integrate,collideAll,type Body} from '../../sdk/physics'
export const JUMP=.72
export type Player=Body&{id:string;jumpAt:number|null;stunUntil:number;outAt:number|null}
export type Shell={id:number;x:number;y:number;at:number}
export class IslandLogic{
 readonly radius:number;readonly players:Record<string,Player>;readonly sticks=new StickState();shells:Shell[]=[];tiltX=0;tiltY=0;private next=1.5;private serial=0
 constructor(readonly ids:string[],readonly random:()=>number,readonly duration=30,readonly ballIntervalPercent=100){this.radius=6.4+ids.length*.36;const p=spawnRing(ids.length,0,0,this.radius*.49);this.players=Object.fromEntries(ids.map((id,i)=>[id,{id,...p[i],vx:0,vy:0,r:.43,jumpAt:null,stunUntil:0,outAt:null}]))}
 get alive(){return this.ids.filter(id=>this.players[id].outAt===null)}
 over(now:number){return now>=this.duration||this.alive.length<=1}
 set(id:string,x:number,y:number){if(this.players[id]?.outAt===null&&Number.isFinite(x)&&Number.isFinite(y))this.sticks.set(id,x,y)}
 clear(id:string){this.sticks.clear(id)}
 jump(id:string,now:number){const p=this.players[id];if(!p||p.outAt!==null||p.jumpAt!==null||now<p.stunUntil||this.over(now))return false;p.jumpAt=now;return true}
 height(p:Player,now:number){return p.jumpAt===null?0:1.5*Math.sin(Math.PI*Math.max(0,Math.min(1,(now-p.jumpAt)/JUMP)))}
 step(dt:number,now:number){const hits:string[]=[],shocks:string[]=[],falls:string[]=[],impacts:Shell[]=[];if(this.over(now))return {hits,shocks,falls,impacts};const h=Math.max(0,Math.min(.08,dt))
 if(now>=this.next){const a=this.random()*Math.PI*2,r=Math.sqrt(this.random())*(this.radius-1);this.shells.push({id:this.serial++,x:Math.sin(a)*r,y:Math.cos(a)*r,at:now+1.05});this.next=now+Math.max(.65,1.65-now*.025)*this.ballIntervalPercent/100}
 const ps=this.alive.map(id=>this.players[id]);this.tiltX*=Math.exp(-h*1.5);this.tiltY*=Math.exp(-h*1.5)
 for(const p of ps){if(p.jumpAt!==null&&now-p.jumpAt>=JUMP)p.jumpAt=null;const s=this.sticks.get(p.id);steer(p,now<p.stunUntil?0:s.x,now<p.stunUntil?0:s.y,h,36,6.2,4);if(p.jumpAt===null){p.vx+=this.tiltX*h*18;p.vy+=this.tiltY*h*18}integrate(p,h)}
 collideAll(ps.filter(p=>p.jumpAt===null),.15)
 const eliminate=(p:Player,list:string[])=>{if(p.outAt===null){p.outAt=now;this.clear(p.id);list.push(p.id)}}
 for(const shell of this.shells.filter(s=>s.at<=now)){impacts.push(shell);this.tiltX=Math.max(-1,Math.min(1,shell.x/this.radius*1.1));this.tiltY=Math.max(-1,Math.min(1,shell.y/this.radius*1.1));for(const p of ps){if(p.outAt!==null)continue;if(Math.hypot(p.x-shell.x,p.y-shell.y)<1.05){eliminate(p,hits);continue}if(this.height(p,now)<.25){p.stunUntil=now+.48;shocks.push(p.id)}}}
 this.shells=this.shells.filter(s=>s.at>now);for(const p of ps)if(Math.hypot(p.x,p.y)>this.radius+.05&&p.jumpAt===null)eliminate(p,falls)
 return {hits,shocks,falls,impacts}}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].outAt===null?1000:Math.round(this.players[id].outAt!*100)/100]))}
}
