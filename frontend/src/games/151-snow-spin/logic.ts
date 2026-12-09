export const KEYS=['a','b','y','x'] as const
export type Spinner={angle:number;best:number;next:number;last:number;round:number}
export class SpinLogic{
 readonly players:Record<string,Spinner>
 constructor(readonly ids:string[], readonly jumps = 3){this.players=Object.fromEntries(ids.map(id=>[id,{angle:0,best:0,next:0,last:-Infinity,round:0}]))}
 air(now:number){return now>=0&&now<this.jumps*6&&now%6>=1&&now%6<5}
 step(now:number){const round=Math.min(this.jumps-1,Math.floor(now/6));for(const p of Object.values(this.players)){if(round>p.round){p.best=Math.max(p.best,p.angle);p.angle=0;p.next=0;p.last=-Infinity;p.round=round}}}
 press(id:string,key:unknown,now:number){const p=this.players[id];if(!p||!Number.isFinite(now)||!this.air(now))return false;this.step(now);if(key!==KEYS[p.next]||now-p.last<.04||p.angle>=9990)return false;p.last=now;p.angle=Math.min(9990,p.angle+90);p.best=Math.max(p.best,p.angle);p.next=(p.next+1)%4;return true}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].best]))}
}
