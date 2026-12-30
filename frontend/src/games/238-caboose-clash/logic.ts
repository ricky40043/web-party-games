import { teamResultText } from '../team-result-text'
import {TeamsRound,dist} from '@/sdk/round-216-base'
export class Logic extends TeamsRound{
 stun:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly startingHealth=3){super(ids,random,duration);for(const id of ids){const p=this.players[id];p.hp=this.startingHealth
   // 環形出生時車頭朝中心，讓長車尾留在外圈，避開相鄰玩家的初始拳頭。
   const radius = Math.hypot(p.x,p.z)
   p.fx = -p.x / radius
   p.fz = -p.z / radius
   this.stun[id]=0}}
 tail(id:string){const p=this.players[id];return {x:p.x-p.fx*(.55+(p.hp-1)*.4),z:p.z-p.fz*(.55+(p.hp-1)*.4)}}
 press(id:string,now:number){if(!this.can(id,now,.55)||now<this.stun[id])return false;const p=this.players[id],tip={x:p.x+p.fx*.95,z:p.z+p.fz*.95};p.last=now;const targets=this.ids.filter(j=>j!==id&&!this.players[j].out&&now-this.players[j].hit>.5);const tail=targets.find(j=>dist(tip,this.tail(j))<.65);if(tail){const q=this.players[tail];q.hp--;q.hit=now;if(q.hp===0)q.out=true;else this.stun[tail]=now+.4;return true}const front=targets.find(j=>dist(tip,this.players[j])<.65);if(front){this.stun[front]=now+.65;this.players[front].hit=now}return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(!p.out&&now>=this.stun[id])this.move(p,dt,3.7,5.2);p.score=p.hp}}
 over(){return super.over()||this.members.some(m=>m.every(id=>this.players[id].out))}
  details() {
    return teamResultText(this, s => {
      const mean = this.members[s].reduce((sum, id) => sum + this.players[id].hp, 0) / this.members[s].length
      return `平均剩 ${Number(mean.toFixed(2))} 節`
    })
  }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].hp/this.members[this.teamOf[id]].length]))}
}
