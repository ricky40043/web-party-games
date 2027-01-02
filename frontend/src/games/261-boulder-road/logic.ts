import { teamResultText } from '../team-result-text'
import { nearest } from '@/sdk/nearest'
import {TeamsRound,dist} from '@/sdk/round-216-base'
type Rock={x:number;z:number;hp:number;max:number}
export class Logic extends TeamsRound{
 rocks:Rock[][]=[[],[]];sections=[0,0];stun:Record<string,number>={};advance=[0,0]
 constructor(ids:string[],random:()=>number,duration:number,readonly segments=5){super(ids,random,duration);for(let s=0;s<2;s++){this.rocks[s]=this.make(0);for(const [i,id] of this.members[s].entries()){this.stun[id]=0;this.players[id].x=(i-(this.members[s].length-1)/2)*1.2;this.players[id].z=3}}}
 make(stage:number){const n=[2,1,3,2,1][stage]??0,h=[3,3,3,5,12][stage]??0;return Array.from({length:n},(_,i)=>({x:(i-(n-1)/2)*2,z:-2,hp:h,max:h}))}
 press(id:string,now:number){if(!this.can(id,now,.33)||now<this.stun[id])return false;const p=this.players[id],s=this.teamOf[id],tip={x:p.x+p.fx*.75,z:p.z+p.fz*.75};p.last=now;const q=this.rocks[s].find(q=>q.hp>0&&dist(q,tip)<.87);if(q){q.hp--;p.score++;return true}const hit=nearest(this.members[s],j=>{
   if(j===id)return
   const d=dist(this.players[j],tip)
   if(d<.65)return d
  },this.random);if(hit){this.stun[hit]=now+.7;this.players[hit].hit=now}return true}
 step(dt:number,now:number){super.step(dt,now);for(let s=0;s<2;s++){for(const id of this.members[s])if(now>=this.stun[id])this.move(this.players[id],dt,4.7,4.3);if(this.sections[s]<this.segments&&this.rocks[s].every(q=>q.hp<=0)&&this.members[s].every(id=>now>=this.stun[id])){if(this.advance[s]===0)this.advance[s]=now+.6;if(now>=this.advance[s]){this.sections[s]++;this.advance[s]=0;this.rocks[s]=this.make(this.sections[s]);for(const id of this.members[s])this.players[id].z=2.7}}}}
 over(){return super.over()||this.sections.includes(this.segments)}
  details() {
    return teamResultText(this, s => {
      const hits = this.rocks[s].reduce((sum, rock) => sum + rock.max - rock.hp, 0)
      return this.sections[s] >= this.segments
        ? `完成 ${this.segments} 段`
        : `${this.sections[s]} 段・本段敲中 ${hits} 次`
    })
  }
 scores(){return this.teamScores(this.sections.map((n,s)=>n*100+this.rocks[s].reduce((a,q)=>a+q.max-q.hp,0)))}
}
