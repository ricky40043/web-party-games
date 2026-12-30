import { nearest } from '@/sdk/nearest'
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0))
type P={x:number;y:number;dx:number;dy:number;out:boolean;last:number}
type Block={x:number;y:number;broken:boolean}
type Power={x:number;y:number;dx:number;dy:number}
export class Logic{
 ids:string[];players:Record<string,P>;blocks:Block[]=[];power:Power|null=null;giant:string|null=null;until=0;gx=0;gy=0;stun=0;prize=0;random:()=>number;duration:number;now=0
 constructor(ids:string[],random:()=>number,duration:number,readonly powerSeconds=6){this.ids=ids;this.random=random;this.duration=duration;this.players=Object.fromEntries(ids.map((id,i)=>[id,{x:Math.cos(i*2*Math.PI/ids.length)*5,y:Math.sin(i*2*Math.PI/ids.length)*5,dx:0,dy:0,out:false,last:-9}]));this.reset()}
 reset(){this.blocks=Array.from({length:9},(_,i)=>({x:(i%3-1)*2.2,y:(Math.floor(i/3)-1)*2.2,broken:false}));this.prize=Math.floor(this.random()*9);this.power=null;this.giant=null;this.gx=this.gy=0}
 axis(id:string,x:number,y:number){const p=this.players[id];if(!p)return;p.dx=clamp(x,-1,1);p.dy=clamp(y,-1,1)}
 press(id:string,now:number){const p=this.players[id];if(!p||p.out||this.giant||this.power||now-p.last<.3||this.over())return false;p.last=now;const k=this.blocks.findIndex(b=>!b.broken&&Math.hypot(b.x-p.x,b.y-p.y)<1.15);if(k<0)return false;this.blocks[k].broken=true;if(k===this.prize){const b=this.blocks[k];this.power={x:b.x,y:b.y,dx:Math.cos(this.random()*6.28),dy:Math.sin(this.random()*6.28)};this.blocks.forEach(b=>b.broken=true)}return true}
 step(dt:number,now:number){this.now=now;if(this.over())return;if(this.giant&&now>=this.until)this.reset();for(const id of this.ids){const p=this.players[id];if(p.out)continue;if(id===this.giant){if(now<this.stun)continue;if(!this.gx&&!this.gy&&Math.max(Math.abs(p.dx),Math.abs(p.dy))>.25){if(Math.abs(p.dx)>=Math.abs(p.dy))this.gx=Math.sign(p.dx);else this.gy=Math.sign(p.dy)}p.x+=this.gx*8*dt;p.y+=this.gy*8*dt;if(Math.abs(p.x)>6.1||Math.abs(p.y)>6.1){p.x=clamp(p.x,-6.1,6.1);p.y=clamp(p.y,-6.1,6.1);this.gx=this.gy=0;this.stun=now+.65}}else{const n=Math.max(1,Math.hypot(p.dx,p.dy));p.x=clamp(p.x+p.dx*4.6*dt/n,-6.5,6.5);p.y=clamp(p.y+p.dy*4.6*dt/n,-6.5,6.5)}}if(this.power){const b=this.power;b.x+=b.dx*2*dt;b.y+=b.dy*2*dt;if(Math.abs(b.x)>6){b.dx*=-1;b.x=clamp(b.x,-6,6)}if(Math.abs(b.y)>6){b.dy*=-1;b.y=clamp(b.y,-6,6)}const id=nearest(this.ids,id=>{
   const p=this.players[id]
   if(p.out) return
   const d=Math.hypot(p.x-b.x,p.y-b.y)
   if(d<.8) return d
 },this.random);if(id){this.giant=id;this.until=now+this.powerSeconds;this.power=null;this.stun=now;this.gx=this.gy=0}}if(this.giant&&(this.gx||this.gy)){const g=this.players[this.giant];for(const id of this.ids){const p=this.players[id];if(id!==this.giant&&!p.out&&Math.hypot(p.x-g.x,p.y-g.y)<1.35)p.out=true}}}
 over(){return this.now>=this.duration||this.ids.filter(id=>!this.players[id].out).length<=1}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].out?0:1]))}
}