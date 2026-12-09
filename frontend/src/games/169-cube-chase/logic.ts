const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0))
type P={x:number;y:number;dx:number;dy:number;last:number;px:number;py:number} 
export class Logic{
  teamOf:Record<string,string>;solo:string;ids:string[];duration:number;now=0;
players:Record<string,P>;caught=false
 constructor(ids:string[],random:()=>number,duration:number,readonly soloStepMs=0.19){this.ids=ids;this.duration=duration;this.solo=ids[Math.min(ids.length-1,Math.floor(random()*ids.length))];this.teamOf=Object.fromEntries(ids.map(id=>[id,id===this.solo?'solo':'rivals']));const spots=[[10,0],[0,10],[10,10],[4,0],[0,4],[10,4],[4,10]];let i=0;this.players=Object.fromEntries(ids.map(id=>{const [x,y]=id===this.solo?[5,5]:spots[i++];return[id,{x,y,px:x,py:y,dx:0,dy:0,last:-9}]}))}
 axis(id:string,x:number,y:number){const p=this.players[id];if(p){p.dx=clamp(x,-1,1);p.dy=clamp(y,-1,1)}}
 press(_id:string,_now:number){return false}
 step(_dt:number,now:number){this.now=now;if(this.over())return;for(const id of this.ids){const p=this.players[id],small=id===this.solo,size=small?1:2;if(now-p.last<(small?this.soloStepMs:.58)||Math.max(Math.abs(p.dx),Math.abs(p.dy))<.28)continue;const dx=Math.abs(p.dx)>=Math.abs(p.dy)?Math.sign(p.dx)*size:0,dy=dx?0:Math.sign(p.dy)*size;const x=p.x+dx,y=p.y+dy;if(x<0||y<0||x+size>12||y+size>12)continue;if(!small&&this.ids.some(o=>o!==id&&o!==this.solo&&x<this.players[o].x+2&&x+2>this.players[o].x&&y<this.players[o].y+2&&y+2>this.players[o].y))continue;p.px=p.x;p.py=p.y;p.x=x;p.y=y;p.last=now;const q=this.players[this.solo];if(this.ids.some(o=>o!==this.solo&&q.x>=this.players[o].x&&q.x<this.players[o].x+2&&q.y>=this.players[o].y&&q.y<this.players[o].y+2)){this.caught=true;break}}}
 over(){return this.caught||this.now>=this.duration}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,id===this.solo?(this.caught?0:12):(this.caught?12/(this.ids.length-1):0)]))}
}