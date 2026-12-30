import { nearest } from '@/sdk/nearest'
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0))
type Team='red'|'blue'
type P={x:number;y:number;dy:number;lo:number;hi:number;team:Team;last:number;stun:number}
type Target={x:number;y:number;vx:number;vy:number;team:Team|null}
type Shot={x:number;y:number;vx:number;team:Team}
export class Logic{
 ids:string[];teamOf:Record<string,Team>;players:Record<string,P>;targets:Target[];shots:Shot[]=[];duration:number;now=0
 constructor(ids:string[],readonly random:()=>number,duration:number,readonly targetsCount=11){this.ids=ids;this.duration=duration;this.teamOf=Object.fromEntries(ids.map((id,i)=>[id,i%2?'blue':'red']))as Record<string,Team>;this.players=Object.fromEntries(ids.map((id,i)=>{const team=this.teamOf[id],n=ids.filter(k=>this.teamOf[k]===team).length,index=Math.floor(i/2),lo=-4.6+9.2*index/n+.24,hi=-4.6+9.2*(index+1)/n-.24;return[id,{x:team==='red'?-6.4:6.4,y:(lo+hi)/2,lo,hi,team,dy:0,last:-9,stun:0}]}));this.targets=Array.from({length:this.targetsCount},(_,i)=>({x:(i%4-1.5)*2,y:(Math.floor(i/4)-1)*2.55,vx:Math.cos(i*2.4+random())*.8,vy:Math.sin(i*2.4+random())*1.05,team:null}))}
 axis(id:string,_x:number,y:number){const p=this.players[id];if(p)p.dy=clamp(y,-1,1)}
 press(id:string,now:number){const p=this.players[id];if(!p||now>=this.duration||now<p.stun||now-p.last<.22*this.ids.filter(k=>this.teamOf[k]===p.team).length)return false;p.last=now;this.shots.push({x:p.x+(p.team==='red'?.3:-.3),y:p.y,vx:p.team==='red'?12:-12,team:p.team});return true}
 step(dt:number,now:number){this.now=now;if(now>=this.duration)return;for(const p of Object.values(this.players))if(now>=p.stun)p.y=clamp(p.y+p.dy*5.5*dt,p.lo,p.hi);for(const t of this.targets){t.x+=t.vx*dt;t.y+=t.vy*dt;if(Math.abs(t.x)>5.35){t.x=clamp(t.x,-5.35,5.35);t.vx*=-1}if(Math.abs(t.y)>4.25){t.y=clamp(t.y,-4.25,4.25);t.vy*=-1}}for(const s of this.shots){const old=s.x;s.x+=s.vx*dt;const hits=this.targets.filter(t=>Math.abs(t.y-s.y)<.46&&t.x>=Math.min(old,s.x)-.38&&t.x<=Math.max(old,s.x)+.38).sort((a,b)=>Math.abs(a.x-old)-Math.abs(b.x-old));if(hits.length){hits[0].team=s.team;s.x=99;continue}const id=nearest(this.ids,id=>{
   const p=this.players[id]
   if(p.team!==s.team&&Math.abs(p.y-s.y)<.5&&p.x>=Math.min(old,s.x)-.35&&p.x<=Math.max(old,s.x)+.35) return Math.abs(p.y-s.y)
 },this.random);if(id){const p=this.players[id];p.stun=now+.65;s.x=99}}this.shots=this.shots.filter(s=>Math.abs(s.x)<7.2)}
 count(team:Team){return this.targets.filter(t=>t.team===team).length}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.count(this.teamOf[id])*12/this.ids.filter(k=>this.teamOf[k]===this.teamOf[id]).length]))}
}