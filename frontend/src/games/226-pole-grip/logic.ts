import {PartyRound} from '@/sdk/round-216-base'
export class Logic extends PartyRound{
 readyGrip:Record<string,boolean>={}
 // 旗桿高度固定，刻度與角色共用每一步的高度。
 get stepHeight() { return 7.4 / this.goal }
 constructor(ids:string[],random:()=>number,duration:number,readonly goal=20){super(ids,random,duration);for(const id of ids)this.readyGrip[id]=false}
 press(id:string,now:number){if(!this.can(id,now,.24)||!this.readyGrip[id]||this.players[id].dz<.5)return false;const p=this.players[id];p.last=now;this.readyGrip[id]=false;p.score++;if(p.score>=this.goal){p.finish=now;p.out=true;p.hit=now}return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids)if(this.players[id].dz<-.5&&!this.players[id].out)this.readyGrip[id]=true}
 over(){return super.over()||this.ids.some(id=>this.players[id].score>=this.goal)}
}
