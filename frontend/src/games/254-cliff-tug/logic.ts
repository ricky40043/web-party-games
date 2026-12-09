import {SoloRound,clamp} from '@/sdk/round-216-base'
export class Logic extends SoloRound{
 turns:Record<string,number>={};angle:Record<string,number|null>={};power:Record<string,number>={};pull=0;rotation:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly winDistance=3.8){super(ids,random,duration);for(const id of ids){this.turns[id]=0;this.rotation[id]=0;this.angle[id]=null;this.power[id]=0}}
 axis(id:string,x:number,z:number){super.axis(id,x,z);const p=this.players[id];if(!p||this.over())return;if(Math.hypot(p.dx,p.dz)<.55){this.angle[id]=null;this.rotation[id]=0;return}const a=Math.atan2(p.dz,p.dx),old=this.angle[id];this.angle[id]=a;if(old!==null){const d=Math.atan2(Math.sin(a-old),Math.cos(a-old));if(Math.abs(d)<2.1){this.rotation[id]+=d;if(Math.abs(this.rotation[id])>=2*Math.PI-.001){this.turns[id]++;this.power[id]=Math.min(3,this.power[id]+2.8);this.rotation[id]=0}}else this.rotation[id]=0}}
 step(dt:number,now:number){super.step(dt,now);const crew=this.crew.reduce((n,id)=>n+this.power[id],0)/this.crew.length;this.pull=clamp(this.pull+(this.power[this.solo]-crew)*dt*1.2,-4,4);for(const id of this.ids)this.power[id]*=Math.exp(-dt*2.4);if(this.pull>=this.winDistance)this.win(0);else if(this.pull<=-this.winDistance)this.win(1)}
 disconnect(id:string){super.disconnect(id);if(this.players[id]){this.angle[id]=null;this.rotation[id]=0}}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.winner===null?0:this.winner===this.side(id)?1/(id===this.solo?1:this.crew.length):0]))}
}
