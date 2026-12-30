import { teamResultText } from '../team-result-text'
import { nearest } from '@/sdk/nearest'
import {TeamsRound,clamp,dist} from '@/sdk/round-216-base'
type Shot={x:number;z:number;vx:number;vz:number;owner:string;age:number}
export class Logic extends TeamsRound{
 shots:Shot[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly ammoCapacity=2){super(ids,random,duration);for(const id of ids){const p=this.players[id],s=this.teamOf[id],i=this.members[s].indexOf(id);p.x=s===0?-3:3;p.z=(i-(this.members[s].length-1)/2)*1.5;p.fx=s===0?1:-1;p.fz=0;p.ammo=this.ammoCapacity}}
 press(id:string,now:number){if(!this.can(id,now,.45))return false;const p=this.players[id];if(!p.ammo)return false;p.ammo--;p.last=now;this.shots.push({x:p.x+p.fx*.45,z:p.z+p.fz*.45,vx:p.fx*12,vz:p.fz*12,owner:id,age:0});return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id],s=this.teamOf[id];this.move(p,dt,4.4,5.6);p.x=clamp(p.x,s===0?-5.6:.65,s===0?-.65:5.6);if(Math.abs(p.x)>4.7&&now-p.last>.28)p.ammo=this.ammoCapacity}for(const q of this.shots){q.x+=q.vx*dt;q.z+=q.vz*dt;q.age+=dt;const id=nearest(this.ids,id=>{
   if(this.teamOf[id]===this.teamOf[q.owner]||now-this.players[id].hit<=.55)return
   const d=dist(q,this.players[id])
   if(d<.62)return d
  },this.random)
  if(id){this.players[id].hit=now;this.players[q.owner].score++;q.age=99}}this.shots=this.shots.filter(q=>q.age<1.4&&Math.abs(q.x)<7&&Math.abs(q.z)<7)}
  details() {
    return teamResultText(this, s => {
      const mean = this.members[s].reduce((sum, id) => sum + this.players[id].score, 0) / this.members[s].length
      return `平均命中 ${Number(mean.toFixed(2))} 次`
    })
  }
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].score/this.members[this.teamOf[id]].length]))}
}
