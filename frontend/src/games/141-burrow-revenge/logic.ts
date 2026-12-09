export type Hole={x:number;y:number}
export type Player={id:string;hole:number;shown:boolean;stunUntil:number;score:number;lastMove:number;lastToggle:number}
export type Hunter={x:number;y:number;target:number;impact:number;next:number}
export class BurrowLogic{
 readonly holes:Hole[];readonly players:Record<string,Player>;readonly hunters:Hunter[]
 constructor(readonly ids:string[],readonly random:()=>number,readonly duration=30,readonly stunMs=1.3){const n=ids.length>6?15:11;this.holes=Array.from({length:n},(_,i)=>({x:(i%5-2)*2.8,y:(Math.floor(i/5)-1)*3.2}));this.players=Object.fromEntries(ids.map((id,i)=>[id,{id,hole:i,shown:false,stunUntil:0,score:0,lastMove:-Infinity,lastToggle:-Infinity}]));this.hunters=Array.from({length:ids.length>6?4:3},(_,i)=>({x:-7+i*4,y:5,target:-1,impact:0,next:1+i*.45}))}
 toggle(id:string,now:number){const p=this.players[id];if(!p||now>=this.duration||now<p.stunUntil||now-p.lastToggle<.16)return false;p.lastToggle=now;p.shown=!p.shown;return true}
 move(id:string,x:number,y:number,now:number){const p=this.players[id];if(!p||now>=this.duration||now<p.stunUntil||now-p.lastMove<.24||!Number.isFinite(x)||!Number.isFinite(y)||Math.hypot(x,y)<.45)return false;const a=this.holes[p.hole],l=Math.hypot(x,y),occupied=new Set(Object.values(this.players).map(q=>q.hole));const target=this.holes.map((b,i)=>{const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);return {i,d,align:d?(dx*x-dy*y)/(d*l):0}}).filter(q=>!occupied.has(q.i)&&q.align>.65).sort((u,v)=>u.d-v.d)[0];if(!target)return false;p.shown=false;p.hole=target.i;p.lastMove=now;return true}
 hide(id:string){if(this.players[id])this.players[id].shown=false}
 step(dt:number,now:number){const hits:string[]=[];if(now>=this.duration)return hits;const h=Math.max(0,Math.min(.1,dt));const ps=Object.values(this.players)
 for(const p of ps)if(p.shown&&now>=p.stunUntil)p.score+=h
 for(const hunter of this.hunters){if(hunter.target<0&&now>=hunter.next){const visible=ps.filter(p=>p.shown&&now>=p.stunUntil);if(!visible.length){hunter.next=now+.25;continue}const target=visible[Math.min(visible.length-1,Math.floor(this.random()*visible.length))];hunter.target=target.hole;hunter.impact=now+.95}
 if(hunter.target>=0){const q=this.holes[hunter.target],dx=q.x-hunter.x,dy=q.y-hunter.y,d=Math.hypot(dx,dy);if(d>.4){const s=Math.min(d,9*h);hunter.x+=dx/d*s;hunter.y+=dy/d*s}
 if(now>=hunter.impact&&d<.8){for(const p of ps)if(p.hole===hunter.target&&p.shown){p.shown=false;p.stunUntil=now+this.stunMs;hits.push(p.id)}hunter.target=-1;hunter.next=now+.6}}}
 return hits}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,Math.round(this.players[id].score*100)/100]))}
}
