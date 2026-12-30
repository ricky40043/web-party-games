import { teamResultText } from '../team-result-text'
import {TeamsRound} from '@/sdk/round-206-base'
type Team={progress:number;foot:number;window:number;pending:string[];stun:number;finish:number}
export class Logic extends TeamsRound{
 constructor(ids:string[],random:()=>number,duration:number,readonly syncMs=0.55){super(ids,random,duration)}
 teams:Team[]=[0,1].map(()=>({progress:0,foot:0,window:-1,pending:[],stun:0,finish:-1}));obstacles=[{at:6,period:2.4},{at:12,period:2.8},{at:19,period:2.2},{at:25,period:2.7}]
 private active(period:number, now:number) { return now % period > period * .58 }
 hazardHeight(index:number, now:number) {
   const { period } = this.obstacles[index]
   const active = this.active(period, now)
   if (index % 2) return active ? .32 : 2.8
   if (!active) return -.6
   const phase = ((now % period) / period - .58) / .42
   return .4 + Math.sin(phase * Math.PI)
 }
 safe(progress:number,now:number){return !this.obstacles.some(q=>progress<q.at&&progress+1>=q.at&&this.active(q.period,now))}
 private expire(s:Team,now:number){if(s.window>=0&&now-s.window>this.syncMs){s.pending=[];s.window=-1;s.stun=now+.55}}
 press(id:string,now:number){if(!this.can(id,now,.15))return false;const p=this.players[id],s=this.teams[this.teamOf[id]],members=this.members[this.teamOf[id]];this.expire(s,now);if(s.finish>=0||now<s.stun||s.pending.includes(id)||Math.abs(p.dx)<.25)return false;p.last=now;const foot=p.dx<0?0:1;if(foot!==s.foot){s.pending=[];s.window=-1;s.stun=now+.65;return false}if(s.window<0)s.window=now;s.pending.push(id);if(s.pending.length===members.length){s.pending=[];s.window=-1;if(!this.safe(s.progress,now)){s.stun=now+.8;return false}s.progress++;s.foot=1-s.foot;if(s.progress>=30)s.finish=now}return true}
 step(dt:number,now:number){super.step(dt,now);for(const s of this.teams)this.expire(s,now);for(const id of this.ids)this.players[id].score=this.teams[this.teamOf[id]].progress}
 over(){return super.over()||this.teams.some(s=>s.finish>=0)}
  details() {
    return teamResultText(this, s => {
      const t = this.teams[s]
      return t.finish >= 0 ? `${t.finish.toFixed(3)} 秒通關` : `${t.progress}/30 步`
    })
  }
 scores(){return this.teamScores(this.teams.map(s=>s.progress+(s.finish>=0?Math.max(0,1-s.finish/this.duration):0)))}
}
