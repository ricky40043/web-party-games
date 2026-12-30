import { teamResultText } from '../team-result-text'
import { nearest } from '@/sdk/nearest'
import {TeamsRound,clamp} from '@/sdk/round-216-base'
type Fruit={x:number;at:number;kind:number;level:number}
export class Logic extends TeamsRound{
 fruits:Fruit[]=[];stun:Record<string,number>={};next=.8
 constructor(ids:string[],random:()=>number,duration:number,readonly fruitIntervalMs=0.55){super(ids,random,duration);for(const id of ids){const m=this.members[this.teamOf[id]];this.players[id].x=(m.indexOf(id)-(m.length-1)/2)*1.2;this.stun[id]=0}}
 level(id:string,now=this.now){return (this.members[this.teamOf[id]].indexOf(id)+Math.floor(now/10))%2}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(now>=this.stun[id])p.x=clamp(p.x+p.dx*dt*5,-5.3,5.3)}if(now>=this.next){this.fruits.push({x:(this.random()-.5)*10,at:now+.85,kind:this.random()<.18?0:1,level:0});this.next=now+this.fruitIntervalMs}for(const q of this.fruits){if(q.at>now||q.level>1)continue;const id=nearest(this.ids,id=>{
   if(!(this.level(id)===q.level&&now>=this.stun[id])) return
   const d=Math.abs(this.players[id].x-q.x)
   if(d<.7) return d
 },this.random);if(id){if(q.kind)this.players[id].score++;else{this.stun[id]=now+1.5;this.players[id].hit=now}q.level=2}else{q.level++;q.at=now+.6}}this.fruits=this.fruits.filter(q=>q.level<2)}
  details() {
    return teamResultText(this, s => {
      const mean = this.members[s].reduce((sum, id) => sum + this.players[id].score, 0) / this.members[s].length
      return `平均 ${Number(mean.toFixed(2))} 分`
    })
  }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].score/this.members[this.teamOf[id]].length]))}
}
