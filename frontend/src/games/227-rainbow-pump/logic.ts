import {PartyRound,clamp} from '@/sdk/round-216-base'
export class Logic extends PartyRound{
 angles:Record<string,number>={};water:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly goal=18){super(ids,random,duration);for(const id of ids){this.angles[id]=.15;this.water[id]=-99}}
 target(id:string){return .15+.65*Math.min(this.goal,this.players[id].score)/this.goal}
 press(id:string,now:number){if(!this.can(id,now,.32))return false;const p=this.players[id];p.last=now;this.water[id]=now;if(Math.abs(this.angles[id]-this.target(id))<=.065)p.score++;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids)this.angles[id]=clamp(this.angles[id]-this.players[id].dz*dt*.45,0,1)}
 over(){return super.over()||this.ids.some(id=>this.players[id].score>=this.goal)}
}
