import { teamResultText } from '../team-result-text'
import {TeamsRound,clamp} from '@/sdk/round-216-base'
type Cell={x:number;z:number}
export class Logic extends TeamsRound{
 shapes:Cell[][]=[];ends=[[0,0],[0,0]];points=[0,0];round=0;results:number[][]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly rounds=3){super(ids,random,duration);for(let n=0;n<this.rounds;n++){const cells:Cell[]=[],side=random()<.5?-1:1;for(let x=-12;x<=12;x++)for(let z=-10;z<=10;z++){const u=(x+(n===0?0:Math.sin(z*.2+n)*2))*side,a=u/(u>0?11.5:6.5),b=z/10;if(a*a+b*b<.85+.13*Math.cos(z*.45+x*.3*n))cells.push({x:x*.22,z:z*.22})}this.shapes.push(cells)}}
 role(id:string){const m=this.members[this.teamOf[id]];return m.length===1?2:m.indexOf(id)%2}
 error(s:number){const a=this.ends[s],cells=this.shapes[Math.min(this.round,this.rounds-1)];const left=cells.filter(q=>q.x< a[0]+(a[1]-a[0])*(q.z+2.5)/5).length;return Math.abs(left/cells.length-.5)}
 step(dt:number,now:number){super.step(dt,now);if(this.round>=this.rounds)return;for(let s=0;s<2;s++){const m=this.members[s];for(let k=0;k<2;k++){const a=m.filter(id=>this.role(id)===k||this.role(id)===2);this.ends[s][k]=clamp(this.ends[s][k]+a.reduce((n,id)=>n+(this.role(id)===2&&k===1?this.players[id].dz:this.players[id].dx),0)/Math.max(1,a.length)*dt*1.5,-3,3)}}while(this.round<this.rounds&&now>=(this.round+1)*10){const a=this.error(0),b=this.error(1);this.results.push([a,b]);if(a<=b+.0001)this.points[0]++;if(b<=a+.0001)this.points[1]++;for(const id of this.ids)this.players[id].score=this.points[this.teamOf[id]];this.round++;this.ends=[[0,0],[0,0]]}}
 over(){return super.over()||this.round>=this.rounds}
  details() {
    return teamResultText(this, s => {
      return `${this.points[s]} 分`
    })
  }
 scores(){return this.teamScores(this.points)}
}
