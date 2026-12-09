type Walker={x:number;y:number;dx:number;dy:number;checkpoint:number;stunUntil:number;falls:number;finishAt:number|null}
type Segment={ax:number;ay:number;bx:number;by:number}
export class Logic{
 ids:string[];players:Record<string,Walker>;segments:Segment[];duration:number;
 constructor(ids:string[],_random:()=>number,duration:number,readonly recoveryMs=0.9){this.ids=ids;this.duration=duration;this.players=Object.fromEntries(ids.map(id=>[id,{x:0,y:0,dx:0,dy:0,checkpoint:0,stunUntil:0,falls:0,finishAt:null}]));this.segments=[];for(const offset of [0,12])for(const route of [[[0,0],[0,2],[-3,5],[-3,8],[0,12]],[[0,2],[3,2],[3,5],[4,5],[4,9],[0,9],[0,12]]])for(let i=1;i<route.length;i++)this.segments.push({ax:route[i-1][0],ay:route[i-1][1]+offset,bx:route[i][0],by:route[i][1]+offset})}
 axis(id:string,x:number,y:number){const p=this.players[id];if(p&&Number.isFinite(x)&&Number.isFinite(y)){const d=Math.max(1,Math.hypot(x,y));p.dx=x/d;p.dy=y/d}}
 onBridge(x:number,y:number){return this.segments.some(s=>{const dx=s.bx-s.ax,dy=s.by-s.ay,u=Math.max(0,Math.min(1,((x-s.ax)*dx+(y-s.ay)*dy)/(dx*dx+dy*dy)));return Math.hypot(x-s.ax-dx*u,y-s.ay-dy*u)<=.65})}
 over(now:number){return now>=this.duration||Object.values(this.players).some(p=>p.finishAt!==null)}
 step(dt:number,now:number){if(this.over(now))return;const h=Math.min(.08,Math.max(0,dt));for(const p of Object.values(this.players)){if(now<p.stunUntil)continue;p.x+=p.dx*h*4.6;p.y+=p.dy*h*4.6;if(!this.onBridge(p.x,p.y)){p.falls++;p.x=0;p.y=p.checkpoint;p.stunUntil=now+this.recoveryMs;continue}if(Math.hypot(p.x,p.y-12)<.6)p.checkpoint=12;if(Math.hypot(p.x,p.y-24)<.55)p.finishAt=now}}
 scores(){const won=Object.values(this.players).some(p=>p.finishAt!==null);return Object.fromEntries(this.ids.map(id=>[id,this.players[id].finishAt!==null?1000:won?this.players[id].checkpoint:0]))}
}
