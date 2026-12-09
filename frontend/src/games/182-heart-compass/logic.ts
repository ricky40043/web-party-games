import { Round } from '@/sdk/round-176-base'
export class Logic extends Round {
 targets:number[];target=0;round=0;rank=0
 constructor(ids:string[],random:()=>number,duration:number,readonly rounds=10){super(ids,random,duration);this.targets=Array.from({length:this.rounds},()=>Math.floor(random()*4));this.target=this.targets[0]}
 axis(id:string,x:number,z:number){super.axis(id,x,z);const p=this.players[id];if(p&&Math.hypot(p.dx,p.dz)>.3)p.cursor=Math.abs(p.dx)>Math.abs(p.dz)?(p.dx<0?3:1):(p.dz<0?0:2)}
 answer(id:string,direction:number,now:number){const p=this.players[id],phase=now-this.round*3.5;if(!p||this.over()||phase<.6||phase>=3||p.answered===this.round||direction<0||direction>3||!Number.isInteger(direction))return false;p.answered=this.round;if(direction===this.target){p.score+=[5,3,2,1][Math.min(3,this.rank++)]}return true}
 press(id:string,now:number){const p=this.players[id];return !!p&&this.answer(id,p.cursor,now)}
 step(dt:number,now:number){super.step(dt,now);const round=Math.min(this.rounds-1,Math.floor(now/3.5));if(round!==this.round){this.round=round;this.rank=0;this.target=this.targets[round]}}
 over(){return super.over()||this.now>=this.rounds*3.5}
}
