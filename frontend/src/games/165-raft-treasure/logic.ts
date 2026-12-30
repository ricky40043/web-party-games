import { nearest } from '@/sdk/nearest'
type TeamId='red'|'blue'
type Paddler={team:TeamId;dx:number;dy:number;last:number}
type Raft={x:number;y:number;vx:number;vy:number;score:number;stunUntil:number;members:string[]}
type Item={x:number;y:number;value:number;kind:'coin'|'bag'|'hammer';at:number}
export class Logic{
 ids:string[];players:Record<string,Paddler>;rafts:Record<TeamId,Raft>;teamOf:Record<string,TeamId>;items:Item[];duration:number;random:()=>number;next:number=0;
 constructor(ids:string[],random:()=>number,duration:number,readonly coinIntervalMs=0.64){this.ids=ids;this.random=random;this.duration=duration;this.players=Object.fromEntries(ids.map((id,i)=>[id,{team:i%2===0?'red':'blue',dx:0,dy:0,last:-Infinity}])) as Record<string,Paddler>;this.teamOf=Object.fromEntries(ids.map(id=>[id,this.players[id].team]));this.rafts={red:{x:-4,y:0,vx:0,vy:0,score:0,stunUntil:0,members:ids.filter((_,i)=>i%2===0)},blue:{x:4,y:0,vx:0,vy:0,score:0,stunUntil:0,members:ids.filter((_,i)=>i%2===1)}};this.items=[]}
 axis(id:string,x:number,y:number){const p=this.players[id];if(p&&Number.isFinite(x)&&Number.isFinite(y)){const l=Math.max(1,Math.hypot(x,y));p.dx=x/l;p.dy=-y/l}}
 press(id:string,now:number){const p=this.players[id];if(!p||!Number.isFinite(now)||now>=this.duration||now-p.last<.14)return false;const r=this.rafts[p.team];if(now<r.stunUntil)return false;p.last=now;const n=r.members.length;const dx=r.members.reduce((s,id)=>s+this.players[id].dx,0)/n,dy=r.members.reduce((s,id)=>s+this.players[id].dy,0)/n;r.vx+=dx*1.6/n;r.vy+=dy*1.6/n;const l=Math.hypot(r.vx,r.vy);if(l>5.8){r.vx*=5.8/l;r.vy*=5.8/l}return true}
 step(dt:number,now:number){if(now>=this.duration)return;const h=Math.max(0,Math.min(.1,dt));for(const r of Object.values(this.rafts)){if(now<r.stunUntil){r.vx=0;r.vy=0}else{r.vx*=Math.exp(-h*1.15);r.vy*=Math.exp(-h*1.15);r.x+=r.vx*h;r.y+=r.vy*h;const d=Math.hypot(r.x,r.y);if(d>8||d<2.6){const target=d>8?8:2.6;if(d>.001){r.x*=target/d;r.y*=target/d}else r.x=target;r.vx*= -.25;r.vy*= -.25}}}
 const left=this.rafts.red,right=this.rafts.blue,dx=right.x-left.x,dy=right.y-left.y,d=Math.hypot(dx,dy);if(d<1.8&&d>.001){const s=(1.8-d)/2/d;left.x-=dx*s;left.y-=dy*s;right.x+=dx*s;right.y+=dy*s}
 this.items=this.items.filter(v=>{if(now<v.at)return true;if(now-v.at>5)return false;const team=nearest(['red','blue'] as const,side=>{
   const r=this.rafts[side],d=Math.hypot(v.x-r.x,v.y-r.y)
   if(d<1.1) return d
 },this.random)
 const target=team && this.rafts[team];if(!target)return true;if(v.kind==='hammer'){target.stunUntil=now+1.1;target.vx=0;target.vy=0}else target.score+=v.value;return false});
 if(now>=this.next){const angle=this.random()*Math.PI*2,r=3.2+this.random()*4.6,k=this.random(),kind=k<.22?'hammer':k<.45?'bag':'coin';this.items.push({x:Math.cos(angle)*r,y:Math.sin(angle)*r,value:kind==='hammer'?0:kind==='bag'?5:1,kind,at:now+.7});this.next=now+this.coinIntervalMs}}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.rafts[this.teamOf[id]].score*12/this.rafts[this.teamOf[id]].members.length]))}
}
