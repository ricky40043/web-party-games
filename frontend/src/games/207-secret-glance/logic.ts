import {SoloRound,direction} from '@/sdk/round-206-base'
export class Logic extends SoloRound{
 round=0;revealed=false;choices:Record<string,number>={};lastReveal=-1
 constructor(ids:string[],random:()=>number,duration:number,readonly rounds=5){super(ids,random,duration);for(const id of ids)this.choices[id]=4}
 step(dt:number,now:number){super.step(dt,now);if(this.winner!==null)return;const next=Math.min(this.rounds-1,Math.floor(now/5));if(next!==this.round){this.round=next;this.revealed=false}if(!this.revealed&&now-this.round*5>=3.5){this.revealed=true;this.lastReveal=now;for(const id of this.ids){const p=this.players[id];this.choices[id]=direction(p.dx,p.dz)}for(const id of this.crew){const p=this.players[id];if(!p.out&&this.choices[id]===this.choices[this.solo]){p.out=true;p.hit=now}}if(this.crew.every(id=>this.players[id].out))this.win(0)}if(now>=Math.min(this.duration,this.rounds*5)&&this.winner===null)this.win(1)}
}
