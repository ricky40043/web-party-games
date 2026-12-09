import { Round } from '@/sdk/round-176-base'
export class Logic extends Round {
 constructor(ids:string[],random:()=>number,duration:number,readonly throwMs=0.35){super(ids,random,duration)}
 mouth(high:boolean,now:number){const phase=(now+(high?1.25:0))%3;return phase<1.25?1:phase<1.9?3:0}
 axis(id:string,x:number,z:number){super.axis(id,x,z);const p=this.players[id];if(p&&Math.abs(p.dz)>.3)p.cursor=p.dz<0?1:0}
 press(id:string,now:number){if(!this.ready(id,now,this.throwMs))return false;const p=this.players[id];if(p.shot)return false;p.last=now;p.shot={start:now,high:p.cursor===1};return true}
 step(dt:number,now:number){super.step(dt,now);for(const p of Object.values(this.players)){if(p.shot&&now-p.shot.start>=.65){p.score+=this.mouth(p.shot.high,p.shot.start+.65);p.shot=null}}}
}
