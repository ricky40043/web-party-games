const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0))
type P={x:number;y:number;dx:number;dy:number;stun:number;last:number}
type Rock={x:number;y:number;vx:number}
export class Logic{
  teamOf:Record<string,string>;solo:string;ids:string[];duration:number;now=0;
players:Record<string,P>;rocks:Rock[]=[];reached=false
 constructor(ids:string[],random:()=>number,duration:number,readonly launchMs=0.65){this.ids=ids;this.duration=duration;this.solo=ids[Math.min(ids.length-1,Math.floor(random()*ids.length))];this.teamOf=Object.fromEntries(ids.map(id=>[id,id===this.solo?'solo':'rivals']));this.players=Object.fromEntries(ids.map((id,i)=>[id,{x:id===this.solo?0:clamp((i-(ids.length-1)/2)*1.15,-4.5,4.5),y:id===this.solo?21:0,dx:0,dy:0,stun:0,last:-9}]))}
 axis(id:string,x:number,y:number){const p=this.players[id];if(p){p.dx=clamp(x,-1,1);p.dy=clamp(y,-1,1)}}
 press(id:string,now:number){if(id!==this.solo||this.over())return false;const p=this.players[id];if(now-p.last<this.launchMs)return false;p.last=now;this.rocks.push({x:p.x,y:20.5,vx:p.dx*2});return true}
 step(dt:number,now:number){this.now=now;if(this.over())return;for(const id of this.ids){const p=this.players[id];if(id===this.solo){p.x=clamp(p.x+p.dx*7*dt,-4.7,4.7);continue}if(now<p.stun){p.y=Math.max(0,p.y-1.8*dt);continue}const n=Math.max(1,Math.hypot(p.dx,p.dy));p.x=clamp(p.x+p.dx*3.8*dt/n,-4.7,4.7);p.y=clamp(p.y+p.dy*2.6*dt/n,0,20);if(p.y>=20)this.reached=true}for(const q of this.rocks){q.x+=q.vx*dt;q.y-=7.5*dt;if(Math.abs(q.x)>4.8){q.x=clamp(q.x,-4.8,4.8);q.vx*=-1}for(const id of this.ids){const p=this.players[id];if(id!==this.solo&&now>=p.stun&&Math.hypot(p.x-q.x,p.y-q.y)<.85){p.y=Math.max(0,p.y-2.1);p.stun=now+1.1}}}this.rocks=this.rocks.filter(r=>r.y>=-1)}
 over(){return this.reached||this.now>=this.duration}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,id===this.solo?(this.reached?0:12):(this.reached?12/(this.ids.length-1):0)]))}
}