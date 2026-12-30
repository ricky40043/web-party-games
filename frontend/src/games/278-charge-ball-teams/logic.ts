import { teamResultText } from '../team-result-text'
import {TeamsRound,dist} from '@/sdk/round-216-base'
export const DASH_SECONDS=.25
export class Logic extends TeamsRound{
 charge:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly dashCooldownMs=1.15){super(ids,random,duration);for(const id of ids){
  this.charge[id]=-99
  // 每個出生點先面向圓心，未操作搖桿前不會朝外衝。
  const p=this.players[id],radius=Math.hypot(p.x,p.z)
  p.fx=-p.x/radius
  p.fz=-p.z/radius
 }}
 press(id:string,now:number){if(!this.can(id,now,this.dashCooldownMs))return false;const p=this.players[id];p.vx+=p.fx*5.8;p.vz+=p.fz*5.8;p.last=now;this.charge[id]=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(p.out)continue;const k=Math.min(1,dt*(now-this.charge[id]<DASH_SECONDS?1.6:4.6));p.vx+=(p.dx*4.3-p.vx)*k;p.vz+=(p.dz*4.3-p.vz)*k;p.x+=p.vx*dt;p.z+=p.vz*dt}for(let i=0;i<this.ids.length;i++)for(let j=i+1;j<this.ids.length;j++){const a=this.players[this.ids[i]],b=this.players[this.ids[j]],d=dist(a,b);if(a.out||b.out||d>.95)continue;const x=d>.001?(b.x-a.x)/d:1,z=d>.001?(b.z-a.z)/d:0,v=Math.max(0,(a.vx-b.vx)*x+(a.vz-b.vz)*z),f=.5+v*.85;a.vx-=x*f;a.vz-=z*f;b.vx+=x*f;b.vz+=z*f;a.x-=x*(.95-d)*.5;b.x+=x*(.95-d)*.5;a.z-=z*(.95-d)*.5;b.z+=z*(.95-d)*.5}for(const id of this.ids){const p=this.players[id];if(!p.out&&Math.hypot(p.x,p.z)>5.25){p.out=true;p.hit=now}p.score=p.out?0:1}}
 over(){return super.over()||this.members.some(m=>m.every(id=>this.players[id].out))}
  details() {
    return teamResultText(this, s => {
      const team = this.members[s]
      const alive = team.filter(id => !this.players[id].out).length
      return `存活 ${alive}/${team.length} 人`
    })
  }
 scores(){return this.teamScores(this.members.map(m=>m.filter(id=>!this.players[id].out).length/m.length))}
}
