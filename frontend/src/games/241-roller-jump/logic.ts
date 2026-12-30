import { teamResultText } from '../team-result-text'
import {TeamsRound} from '@/sdk/round-216-base'
const hitRadius = .48
type Roller={from:number;at:number;speed:number}
export class Logic extends TeamsRound{
 rollers:Roller[]=[];jump:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly rollerCount=12){super(ids,random,duration);for(let i=0;i<this.rollerCount;i++)this.rollers.push({from:i%2?-7:7,at:2+i*2.6,speed:4.8+random()*2.2});for(const [i,id] of ids.entries()){this.players[id].x=(i-(ids.length-1)/2)*1.3;this.players[id].z=0;this.jump[id]=-99}}
 height(id:string,now=this.now){const t=(now-this.jump[id])/.7;return t>=0&&t<=1?Math.sin(t*Math.PI)*1.3:0}
 pos(q:Roller,now=this.now){return q.from-Math.sign(q.from)*Math.max(0,now-q.at)*q.speed}
 press(id:string,now:number){if(!this.can(id,now,.82))return false;this.jump[id]=now;this.players[id].last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(p.out)continue;if(this.rollers.some(q=>now>=q.at&&Math.abs(this.pos(q,now)-p.x)<hitRadius)&&this.height(id,now)<.65){p.out=true;p.hit=now}p.score=p.out?0:1}}
 over() {
   if (super.over() || this.members.some(m => m.every(id => this.players[id].out))) return true
   // 每個滾輪方向不同，必須連最後一位存活玩家也離開碰撞範圍。
   return this.rollers.every(q => this.now >= q.at && this.ids.every(id => {
     const p = this.players[id]
     return p.out || (p.x - this.pos(q)) * Math.sign(q.from) >= hitRadius
   }))
 }
  details() {
    return teamResultText(this, s => {
      const team = this.members[s]
      const alive = team.filter(id => !this.players[id].out).length
      return `存活 ${alive}/${team.length} 人`
    })
  }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,(this.players[id].out?0:1)/this.members[this.teamOf[id]].length]))}
}
