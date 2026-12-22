export const CONTACT_RADIUS = .95
export const FIRE_RANGE = 5.5
export const FIRE_COS = .87
export const CHARGE_SPEED = 8
export const CHARGE_SECONDS = .65
type Runner={x:number;y:number;dx:number;dy:number;outAt:number|null}
type Boss={x:number;y:number;angle:number;phase:'roam'|'warning'|'fire'|'charge';until:number;attack:'fire'|'charge'}
export class Logic{
 ids:string[];players:Record<string,Runner>;boss:Boss;duration:number;random:()=>number;radius:number;
 constructor(ids:string[],random:()=>number,duration:number,readonly warningMs=0.7){this.ids=ids;this.random=random;this.duration=duration;this.radius=6.8+ids.length*.3;this.players=Object.fromEntries(ids.map((id,i)=>{const a=i*Math.PI*2/ids.length;return [id,{x:Math.cos(a)*4,y:Math.sin(a)*4,dx:0,dy:0,outAt:null}]}));this.boss={x:0,y:0,angle:0,phase:'roam',until:1.5,attack:'fire'}}
 axis(id:string,x:number,y:number){const p=this.players[id];if(p&&p.outAt===null&&Number.isFinite(x)&&Number.isFinite(y)){const l=Math.max(1,Math.hypot(x,y));p.dx=x/l;p.dy=-y/l}}
 alive(){return this.ids.filter(id=>this.players[id].outAt===null)}
 over(now:number){return now>=this.duration||this.alive().length<=1}
 step(dt:number,now:number){const hits:string[]=[];if(this.over(now))return hits;const h=Math.max(0,Math.min(.08,dt)),b=this.boss;for(const id of this.alive()){const p=this.players[id];p.x+=p.dx*h*5.2;p.y+=p.dy*h*5.2}
 if(now>=b.until){if(b.phase==='roam'){const live=this.alive(),p=this.players[live[Math.min(live.length-1,Math.floor(this.random()*live.length))]];b.angle=Math.atan2(p.y-b.y,p.x-b.x);b.attack=this.random()<.55?'fire':'charge';b.phase='warning';b.until=now+this.warningMs}else if(b.phase==='warning'){b.phase=b.attack;b.until=now+(b.attack==='fire'?.85:CHARGE_SECONDS)}else{b.phase='roam';b.until=now+1.35;b.angle+=1.4}}
 if(b.phase==='roam'||b.phase==='charge'){const speed=b.phase==='charge'?CHARGE_SPEED:2;b.x+=Math.cos(b.angle)*h*speed;b.y+=Math.sin(b.angle)*h*speed;const r=Math.hypot(b.x,b.y),limit=this.radius-1.2;if(r>limit){b.x*=limit/r;b.y*=limit/r;b.angle=Math.atan2(-b.y,-b.x)}}
 for(const id of this.alive()){const p=this.players[id],dx=p.x-b.x,dy=p.y-b.y,d=Math.hypot(dx,dy),dot=(dx*Math.cos(b.angle)+dy*Math.sin(b.angle))/Math.max(.001,d);if(Math.hypot(p.x,p.y)>this.radius||d<CONTACT_RADIUS||b.phase==='fire'&&d<FIRE_RANGE&&dot>FIRE_COS){p.outAt=now;p.dx=0;p.dy=0;hits.push(id)}}return hits}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].outAt===null?1000:Math.round((this.players[id].outAt??0)*100)/100]))}
}
