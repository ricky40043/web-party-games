type Rock={x:number;y:number;dx:number;r:number;hit:boolean;hitAt:number}
type Pilot={x:number;y:number;vx:number;vy:number;dx:number;dy:number;stunUntil:number;rocks:Rock[];finishAt:number|null}
export class Logic{
 ids:string[];players:Record<string,Pilot>;duration:number;
 constructor(ids:string[],random:()=>number,duration:number,readonly recoveryMs=0.75){this.ids=ids;this.duration=duration;const rocks=Array.from({length:14},(_,i)=>({x:(random()*2-1)*3.7,y:5+i*2.75,dx:(random()>.5?1:-1)*(.55+random()*.45),r:.65+random()*.5,hit:false,hitAt:-Infinity}));this.players=Object.fromEntries(ids.map(id=>[id,{x:0,y:0,vx:0,vy:0,dx:0,dy:0,stunUntil:0,rocks:rocks.map(v=>({...v})),finishAt:null}]))}
 axis(id:string,x:number,y:number){const p=this.players[id];if(p&&Number.isFinite(x)&&Number.isFinite(y)){const l=Math.max(1,Math.hypot(x,y));p.dx=x/l;p.dy=y/l}}
 over(now:number){return now>=this.duration||Object.values(this.players).some(p=>p.finishAt!==null)}
 step(dt:number,now:number){if(this.over(now))return;const h=Math.max(0,Math.min(.1,dt));for(const p of Object.values(this.players)){if(now>=p.stunUntil){p.vx=(p.vx+p.dx*7*h)*Math.exp(-h*.45);p.vy=(p.vy+p.dy*7*h)*Math.exp(-h*.45);const speed=Math.hypot(p.vx,p.vy);if(speed>7){p.vx*=7/speed;p.vy*=7/speed}p.x+=p.vx*h;p.y+=p.vy*h;if(p.x<-4.8||p.x>4.8){p.x=Math.max(-4.8,Math.min(4.8,p.x));p.vx*=-.4}if(p.y<0){p.y=0;p.vy=Math.max(0,p.vy)}}for(const o of p.rocks){o.x+=o.dx*h*(o.hit?5:1);if(o.hit)continue;if(Math.abs(o.x)>4){o.x=Math.sign(o.x)*4;o.dx*=-1}if(now>=p.stunUntil&&Math.hypot(o.x-p.x,o.y-p.y)<o.r+.35){o.hit=true;o.hitAt=now;o.dx=(o.x>=p.x?1:-1)*2;p.stunUntil=now+this.recoveryMs;p.vx=0;p.vy=0}}if(p.y>=45){p.y=45;p.finishAt=now}}}
 scores(){const won=Object.values(this.players).some(p=>p.finishAt!==null);return Object.fromEntries(this.ids.map(id=>[id,this.players[id].finishAt!==null?1000:won?Math.round(this.players[id].y*10):0]))}
}
