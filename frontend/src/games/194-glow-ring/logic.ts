import {RivalRound,clamp} from '@/sdk/round-186-base'
export class Logic extends RivalRound {
 active=[0,4];angles:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly goal=20){super(ids,random,duration);for(const id of ids){this.angles[id]=id===this.solo?0:this.crew.indexOf(id)*2*Math.PI/this.crew.length;this.players[id].cursor=Math.round(this.angles[id]/(Math.PI/4))%8}}
 press(id:string,now:number){if(!this.can(id,now,.28))return false;const p=this.players[id],s=this.side(id);p.last=now;if(p.cursor!==this.active[s])return false;p.score++;this.active[s]=(this.active[s]+1+Math.floor(this.random()*7))%8;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(Math.hypot(p.dx,p.dz)>.15){const a=this.angles[id],target=Math.atan2(p.dz,p.dx),delta=Math.atan2(Math.sin(target-a),Math.cos(target-a));this.angles[id]=a+clamp(delta,-dt*(id===this.solo?5:3.6),dt*(id===this.solo?5:3.6))}p.cursor=(Math.round(this.angles[id]/(Math.PI/4))%8+8)%8}}
 over(){return super.over()||this.total(0)>=this.goal||this.total(1)>=this.goal}
}
