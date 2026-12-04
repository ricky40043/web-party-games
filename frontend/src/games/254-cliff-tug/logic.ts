import {SoloRound,clamp} from '@/sdk/round-216-base'
export class Logic extends SoloRound{
 turns:Record<string,number>={};angle:Record<string,number|null>={};power:Record<string,number>={};pull=0
 constructor(ids:string[],random:()=>number,duration:number){super(ids,random,duration);for(const id of ids){this.turns[id]=0;this.angle[id]=null;this.power[id]=0}}
 axis(id:string,x:number,z:number){super.axis(id,x,z);const p=this.players[id];if(!p||this.over())return;if(Math.hypot(p.dx,p.dz)<.55){this.angle[id]=null;return}const a=Math.atan2(p.dz,p.dx),old=this.angle[id];this.angle[id]=a;if(old!==null){const d=Math.abs(Math.atan2(Math.sin(a-old),Math.cos(a-old)));if(d<2.1){this.turns[id]+=d/(2*Math.PI);this.power[id]=Math.min(3,this.power[id]+d*.45)}}}
 step(dt:number,now:number){super.step(dt,now);const crew=this.crew.reduce((n,id)=>n+this.power[id],0)/this.crew.length;this.pull=clamp(this.pull+(this.power[this.solo]-crew)*dt*1.2,-4,4);for(const id of this.ids)this.power[id]*=Math.exp(-dt*2.4);if(this.pull>=3.8)this.win(0);else if(this.pull<=-3.8)this.win(1)}
 disconnect(id:string){super.disconnect(id);if(this.players[id])this.angle[id]=null}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.winner===null?0:this.winner===this.side(id)?1/(id===this.solo?1:this.crew.length):0]))}
}
