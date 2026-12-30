const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0))
type P={x:number;y:number;dx:number;dy:number;out:boolean;jumpUntil:number;last:number}
type Wave={r:number;force:number;hit:string[]}
export class Logic{
  teamOf:Record<string,string>;solo:string;ids:string[];duration:number;now=0;
players:Record<string,P>;waves:Wave[]=[];pending=0;strong=false;cool=0
 constructor(ids:string[],random:()=>number,duration:number,readonly crewJumpMs=0.58){this.ids=ids;this.duration=duration;this.solo=ids[Math.min(ids.length-1,Math.floor(random()*ids.length))];this.teamOf=Object.fromEntries(ids.map(id=>[id,id===this.solo?'solo':'rivals']));this.players=Object.fromEntries(ids.map((id,i)=>{const a=i*Math.PI*2/ids.length;return[id,{x:id===this.solo?0:Math.cos(a)*4,y:id===this.solo?0:Math.sin(a)*4,dx:0,dy:0,out:false,jumpUntil:0,last:-9}]}))}
 axis(id:string,x:number,y:number){const p=this.players[id];if(p){p.dx=clamp(x,-1,1);p.dy=clamp(y,-1,1)}}
 press(id:string,now:number){const p=this.players[id];if(!p||p.out||this.over())return false;if(id===this.solo){if(this.pending>0){if(this.strong||now>=this.pending||now-p.last<.1)return false;this.strong=true;this.pending=now+.16;p.jumpUntil=this.pending;return true}if(now<this.cool)return false;p.last=now;p.jumpUntil=now+.55;this.pending=p.jumpUntil;this.strong=false;return true}if(now-p.last<.85)return false;p.last=now;p.jumpUntil=now+this.crewJumpMs;return true}
 jumpHeight(id: string, now: number) {
   const {last, jumpUntil} = this.players[id]
   if (now <= last || now >= jumpUntil) return 0
   return .9 * Math.sin(Math.PI * (now - last) / (jumpUntil - last))
 }
 step(dt:number,now:number){this.now=now;if(this.over())return;if(this.pending&&now>=this.pending){this.waves.push({r:.8,force:this.strong?2.6:1.05,hit:[]});this.pending=0;this.cool=now+.55}for(const id of this.ids){if(id===this.solo)continue;const p=this.players[id];if(p.out)continue;const n=Math.max(1,Math.hypot(p.dx,p.dy));p.x+=p.dx*3.3*dt/n;p.y+=p.dy*3.3*dt/n;const rad=Math.hypot(p.x,p.y);if(rad<2){const a=Math.atan2(p.y,p.x);p.x=Math.cos(a)*2;p.y=Math.sin(a)*2}}for(const w of this.waves){const old=w.r;w.r+=dt*6;for(const id of this.ids){if(id===this.solo||w.hit.includes(id))continue;const p=this.players[id],rad=Math.hypot(p.x,p.y);if(!p.out&&rad>=old-.2&&rad<=w.r+.2){w.hit.push(id);if(now>=p.jumpUntil){const a=Math.atan2(p.y,p.x);p.x+=Math.cos(a)*w.force;p.y+=Math.sin(a)*w.force}}}}this.waves=this.waves.filter(w=>w.r<=7.2);for(const id of this.ids)if(id!==this.solo&&Math.hypot(this.players[id].x,this.players[id].y)>6.7)this.players[id].out=true}
 over(){return this.now>=this.duration||this.ids.every(id=>id===this.solo||this.players[id].out)}
 soloWon(){return this.ids.every(id=>id===this.solo||this.players[id].out)}
 scores(){const soloWin=this.soloWon();return Object.fromEntries(this.ids.map(id=>[id,id===this.solo?(soloWin?12:0):(soloWin?0:12/(this.ids.length-1))]))}
}