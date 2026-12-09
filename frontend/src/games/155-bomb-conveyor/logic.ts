import type {Team} from '../../sdk/teams'
export type Defender={lane:number;lastMove:number;stunUntil:number}
export type Bomb={x:number;dir:-1|1;lane:number;last:number}
export class ConveyorLogic{
 readonly players:Record<string,Defender>;readonly teamOf:Record<string,string>;readonly hits:Record<string,number>;readonly bombs:Bomb[];private next:Record<string,number>
 constructor(readonly teams:Team[],readonly duration=30,readonly stunMs=1.15){this.players=Object.fromEntries(teams.flatMap(t=>t.members.map((id,i)=>[id,{lane:Math.min(5,Math.floor((i+.5)*6/t.members.length)),lastMove:-Infinity,stunUntil:0}])));this.teamOf=Object.fromEntries(teams.flatMap(t=>t.members.map(id=>[id,t.id])));this.hits=Object.fromEntries(teams.map(t=>[t.id,0]));this.next=Object.fromEntries(teams.map(t=>[t.id,-Infinity]));this.bombs=Array.from({length:6},(_,lane)=>({x:0,lane,dir:lane%2===0?-1:1,last:-Infinity}))}
 side(id:string){return this.teamOf[id]===this.teams[0].id?-1:1}
 over(now:number){return now>=this.duration||Object.values(this.hits).some(n=>n>=10)}
 move(id:string,y:number,now:number){const p=this.players[id];if(!p||this.over(now)||!Number.isFinite(y)||Math.abs(y)<.45||now<p.stunUntil||now-p.lastMove<.135)return false;const l=Math.max(0,Math.min(5,p.lane-Math.sign(y)));if(l===p.lane)return false;p.lane=l;p.lastMove=now;return true}
 ready(id:string,now:number){const p=this.players[id];if(!p||this.over(now)||now<p.stunUntil||now-this.next[this.teamOf[id]]<.23)return false;const b=this.bombs[p.lane],s=this.side(id);return b.dir===s&&b.x*s>=3.2&&now-b.last>=.2}
 press(id:string,now:number){if(!Number.isFinite(now)||!this.ready(id,now))return false;const p=this.players[id],b=this.bombs[p.lane];b.dir=b.dir===-1?1:-1;b.last=now;this.next[this.teamOf[id]]=now;return true}
 step(dt:number,now:number){const events:{team:string;lane:number}[]=[];if(this.over(now))return events;const h=Math.max(0,Math.min(.1,dt)),speed=2.2+Math.min(2.8,now*.085);for(const b of this.bombs){b.x+=b.dir*speed*h;if(Math.abs(b.x)<6)continue;const side=b.x<0?0:1,team=this.teams[side];this.hits[team.id]++;events.push({team:team.id,lane:b.lane});for(const id of team.members){const p=this.players[id];if(Math.abs(p.lane-b.lane)<=0)p.stunUntil=now+this.stunMs}b.x=0;b.dir=side===0?1:-1;b.last=now}return events}
 scores(){const s:Record<string,number>={};for(const t of this.teams)for(const id of t.members)s[id]=12*Math.max(0,10-this.hits[t.id])/t.members.length;return s}
}
