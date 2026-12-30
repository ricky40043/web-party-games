import { teamResultText } from '../team-result-text'
import {TeamsRound,mod} from '@/sdk/round-216-base'
type Puzzle={a:number[];b:number[];target:number[];score:number;stable:number;at:number;flash:number}
export class Logic extends TeamsRound{
 puzzles:Puzzle[]=[];half:Record<string,number>={};next:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly goal=3){super(ids,random,duration);for(let i=0;i<2;i++)this.puzzles.push(this.make(0,-99));for(const id of ids){this.half[id]=this.members[this.teamOf[id]].indexOf(id)%2;this.next[id]=0}}
 make(score:number,flash:number){return {a:[0,0],b:[0,0],target:[1+Math.floor(this.random()*3),Math.floor(this.random()*4)],score,stable:0,at:flash+.75,flash}}
 aligned(s:Puzzle){return mod(s.b[0]-s.a[0],4)===s.target[0]&&mod(s.b[1]-s.a[1],4)===s.target[1]}
 press(id:string,now:number){if(!this.can(id,now,.25)||this.members[this.teamOf[id]].length!==1)return false;this.half[id]=1-this.half[id];this.players[id].last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(let side=0;side<2;side++){const s=this.puzzles[side];if(now<s.at||s.score>=this.goal)continue;for(let h=0;h<2;h++){const m=this.members[side].filter(id=>this.half[id]===h&&now>=this.next[id]);if(!m.length)continue;const x=m.reduce((n,id)=>n+this.players[id].dx,0)/m.length,z=m.reduce((n,id)=>n+this.players[id].dz,0)/m.length;if(Math.max(Math.abs(x),Math.abs(z))>.25){const a=h===0?s.a:s.b,k=Math.abs(x)>Math.abs(z)?0:1;a[k]=mod(a[k]+Math.sign(k===0?x:z),4);for(const id of m)this.next[id]=now+.25}}s.stable=this.aligned(s)?s.stable+dt:0;if(s.stable>=.35){const next=this.make(s.score+1,now);Object.assign(s,next);for(const id of this.members[side])this.players[id].score=next.score}}}
 over(){return super.over()||this.puzzles.some(s=>s.score>=this.goal)}
  details() {
    return teamResultText(this, s => {
      return `合體 ${this.puzzles[s].score} 對`
    })
  }
 scores(){return this.teamScores(this.puzzles.map(s=>s.score))}
}
