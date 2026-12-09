import {PartyRound,clamp} from '@/sdk/round-216-base'
export class Logic extends PartyRound{
 segment=0;progress=0;resetUntil=0
 carrier(){return this.ids[this.segment%this.ids.length]}
 center(progress=this.progress){return Math.sin(progress*.55+this.segment*.7)*1.4}
 constructor(ids:string[],random:()=>number,duration:number,readonly legs=4){super(ids,random,duration);for(const id of ids){this.players[id].x=this.center(0);this.players[id].z=0}}
 step(dt:number,now:number){super.step(dt,now);if(this.segment>=this.legs||now<this.resetUntil)return;const p=this.players[this.carrier()];p.x=clamp(p.x+p.dx*dt*3.8,-3.5,3.5);this.progress=clamp(this.progress-p.dz*dt*3.8,0,10);if(Math.abs(p.x-this.center())>.78){this.progress=0;this.resetUntil=now+.8;p.x=this.center(0);p.hit=now}else if(this.progress>=10){this.segment++;this.progress=0;if(this.segment<4)this.players[this.carrier()].x=this.center(0)}for(const id of this.ids)this.players[id].score=(this.segment*10+this.progress)/this.ids.length}
 over(){return super.over()||this.segment>=this.legs}
}
