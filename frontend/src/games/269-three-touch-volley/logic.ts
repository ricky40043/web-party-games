import { teamResultText } from '../team-result-text'
import { nearest } from '@/sdk/nearest'
import {TeamsRound,clamp,dist} from '@/sdk/round-216-base'
type Ball={x:number;z:number;fromX:number;fromZ:number;toX:number;toZ:number;start:number;end:number}
export class Logic extends TeamsRound{
 ball:Ball={x:0,z:-3,fromX:0,fromZ:-3,toX:0,toZ:3,start:0,end:2};points=[0,0];touches=[0,0];serveAt=0
 constructor(ids:string[],random:()=>number,duration:number,readonly winPoints=7){super(ids,random,duration);for(const id of ids){const p=this.players[id],s=this.teamOf[id];p.x=(this.members[s].indexOf(id)-(this.members[s].length-1)/2)*1.5;p.z=s===0?3:-3}}
 launch(x:number,z:number,now:number,flight:number){this.ball={x:this.ball.x,z:this.ball.z,fromX:this.ball.x,fromZ:this.ball.z,toX:clamp(x,-4.2,4.2),toZ:z,start:now,end:now+flight}}
 press(id:string,now:number){if(!this.can(id,now,.35)||now<this.serveAt)return false;const p=this.players[id],b=this.ball,s=this.teamOf[id],side=b.toZ>0?0:1;if(s!==side||now>b.end+.08||b.end-now>.6||dist(p,b)>1.15)return false;p.last=now;this.touches[s]++;const ally=this.touches[s]<3&&p.dz*(s===0?-1:1)<.5?nearest(this.members[s],j=>j===id?undefined:dist(this.players[j],p),this.random):undefined;if(ally){const q=this.players[ally];this.launch(q.x,q.z,now,1.2)}else{this.touches=[0,0];this.launch(p.x+p.dx*3,s===0?-3.8:3.8,now,1.6)}return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id],s=this.teamOf[id];this.move(p,dt,5,4.7);p.z=clamp(p.z,s===0?.65:-4.7,s===0?4.7:-.65)}if(now<this.serveAt)return;const b=this.ball,t=clamp((now-b.start)/(b.end-b.start),0,1);b.x=b.fromX+(b.toX-b.fromX)*t;b.z=b.fromZ+(b.toZ-b.fromZ)*t;if(now>=b.end){const side=b.toZ>0?0:1;this.points[1-side]++;this.touches=[0,0];this.serveAt=now+.65;this.ball={x:0,z:side===0?-3:3,fromX:0,fromZ:side===0?-3:3,toX:(this.random()-.5)*6,toZ:side===0?3:-3,start:this.serveAt,end:this.serveAt+2}}for(const id of this.ids)this.players[id].score=this.points[this.teamOf[id]]}
 over(){return super.over()||this.points.some(n=>n>=this.winPoints)}
  details() {
    return teamResultText(this, s => {
      return `${this.points[s]} 分`
    })
  }
 scores(){return this.teamScores(this.points)}
}
