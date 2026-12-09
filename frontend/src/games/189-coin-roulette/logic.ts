import {PartyRound} from '@/sdk/round-186-base'
export class Logic extends PartyRound {
 jump:Record<string,number>={}
 values=[1,3,0,5,-1,1,3,5]
 constructor(ids:string[],random:()=>number,duration:number,readonly landingLockMs=0.45){super(ids,random,duration);for(const id of ids)this.jump[id]=-1e9}
 value(id:string,now:number){const i=this.ids.indexOf(id);return this.values[((Math.floor(Math.max(0,now)/.2)+Math.max(0,i)*3)%this.values.length)]}
 press(id:string,now:number){if(!this.can(id,now,.12))return false;const p=this.players[id],age=now-this.jump[id];if(age>=.12&&age<=.85){const v=this.value(id,now);p.score=v<0?0:p.score+v;this.jump[id]=-1e9;p.hit=now;p.last=now;return true}if(age<.12||now-p.hit<this.landingLockMs)return false;this.jump[id]=now;p.last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids)if(this.now-this.jump[id]>.85)this.jump[id]=-1e9}
}
