const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,Number.isFinite(v)?v:0))
type P={x:number;y:number;dy:number;half:number;team:string}
export class Logic{
 ids:string[];players:Record<string,P>;teamOf:Record<string,string>;goals={red:0,blue:0};puck={x:0,y:0,vx:5,vy:1.6};now=0;duration:number
 constructor(ids:string[],random:()=>number,duration:number,readonly winGoals=3){this.ids=ids;this.duration=duration;this.puck.vx=random()<.5?5:-5;this.teamOf=Object.fromEntries(ids.map((id,i)=>[id,i%2?'blue':'red']));this.players=Object.fromEntries(ids.map((id,i)=>{const n=ids.filter((_,j)=>j%2===i%2).length,k=Math.floor(i/2);return[id,{x:(i%2?1:-1)*(7.2-k*1.45),y:0,dy:0,half:n===1?1.4:Math.max(.57,1.5/n),team:this.teamOf[id]}]}))}
 axis(id:string,_x:number,y:number){if(this.players[id])this.players[id].dy=clamp(y,-1,1)}
 press(_id:string,_now:number){return false}
 step(dt:number,now:number){this.now=now;if(this.over())return;for(const p of Object.values(this.players))p.y=clamp(p.y+p.dy*7*dt,-5+p.half,5-p.half);const q=this.puck;const old=q.x;q.x+=q.vx*dt;q.y+=q.vy*dt;if(Math.abs(q.y)>4.9){q.y=clamp(q.y,-4.9,4.9);q.vy*=-1}for(const p of Object.values(this.players)){if((old-p.x)*(q.x-p.x)<=0&&Math.abs(q.y-p.y)<=p.half+.18&&((q.vx<0&&p.team==='red')||(q.vx>0&&p.team==='blue'))){const speed=Math.min(15,Math.hypot(q.vx,q.vy)*1.1+.2),angle=clamp((q.y-p.y)/p.half,-1,1)*.9;q.vx=(p.team==='red'?1:-1)*Math.cos(angle)*speed;q.vy=Math.sin(angle)*speed;q.x=p.x+Math.sign(q.vx)*.2;break}}if(Math.abs(q.x)>=9){const t=q.x>0?'red':'blue';this.goals[t]++;q.x=q.y=0;q.vx=t==='red'?-5:5;q.vy=1.2*(this.goals.red%2?1:-1)}}
 over(){return this.now>=this.duration||this.goals.red>=this.winGoals||this.goals.blue>=this.winGoals}
 scores(){return Object.fromEntries(this.ids.map(id=>{const t=this.teamOf[id]as 'red'|'blue';return[id,this.goals[t]*12/this.ids.filter(i=>this.teamOf[i]===t).length]}))}
}