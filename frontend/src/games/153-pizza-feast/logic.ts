import type {Team} from '../../sdk/teams'
export type Eater={cell:number;lastMove:number}
export class PizzaLogic{
 readonly players:Record<string,Eater>;readonly boards:Record<string,number[]>;readonly teamOf:Record<string,string>;private last:Record<string,number>
 constructor(readonly teams:Team[],readonly duration=30, readonly biteMs = .12){const board=()=>Array.from({length:25},(_,i)=>i<5||i>=20||i%5===0||i%5===4?3:(i%3===0?2:1));this.boards=Object.fromEntries(teams.map(t=>[t.id,board()]));this.players=Object.fromEntries(teams.flatMap(t=>t.members.map((id,i)=>[id,{cell:(i*6+6)%25,lastMove:-Infinity}])));this.teamOf=Object.fromEntries(teams.flatMap(t=>t.members.map(id=>[id,t.id])));this.last=Object.fromEntries(teams.map(t=>[t.id,-Infinity]))}
 move(id:string,x:number,y:number,now:number){const p=this.players[id];if(!p||!Number.isFinite(x)||!Number.isFinite(y)||now>=this.duration||now-p.lastMove<.16||Math.max(Math.abs(x),Math.abs(y))<.45)return false;let col=p.cell%5,row=Math.floor(p.cell/5);if(Math.abs(x)>=Math.abs(y))col=Math.max(0,Math.min(4,col+Math.sign(x)));else row=Math.max(0,Math.min(4,row-Math.sign(y)));const cell=row*5+col;if(cell===p.cell)return false;p.cell=cell;p.lastMove=now;return true}
 bite(id:string,now:number){const p=this.players[id],t=this.teamOf[id];if(!p||!t||!Number.isFinite(now)||now<0||now>=this.duration||now-this.last[t]<this.biteMs||this.boards[t][p.cell]<=0)return false;this.last[t]=now;this.boards[t][p.cell]--;return true}
 teamScore(id:string){return this.boards[id]?.filter(v=>v===0).length??0}
 scores(){const out:Record<string,number>={};for(const t of this.teams)for(const id of t.members)out[id]=12*this.teamScore(t.id)/t.members.length;return out}
}
