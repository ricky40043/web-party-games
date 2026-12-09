type Skater={radius:number;angle:number;radial:number;speed:number;dx:number;dy:number;finishAt:number|null;hitAt:number}
export class Logic{
 ids:string[];players:Record<string,Skater>;duration:number;
 constructor(ids:string[],_random:()=>number,duration:number,readonly laps=5){this.ids=ids;this.duration=duration;this.players=Object.fromEntries(ids.map(id=>[id,{radius:4.8,angle:0,radial:0,speed:0,dx:0,dy:0,finishAt:null,hitAt:-Infinity}]))}
 axis(id:string,x:number,y:number){const p=this.players[id];if(p&&Number.isFinite(x)&&Number.isFinite(y)){p.dx=Math.max(-1,Math.min(1,x));p.dy=Math.max(0,Math.min(1,y))}}
 over(now:number){return now>=this.duration||Object.values(this.players).some(p=>p.finishAt!==null)}
 step(dt:number,now:number){if(this.over(now))return;const h=Math.max(0,Math.min(.1,dt));for(const p of Object.values(this.players)){p.speed=Math.min(9,Math.max(0,p.speed+(p.dy*5.8-1.1)*h));p.radial=(p.radial+p.dx*4.5*h)*Math.exp(-h*1.6);p.radius+=p.radial*h;if(p.radius<3.15||p.radius>6.2){p.radius=Math.max(3.15,Math.min(6.2,p.radius));p.radial*=-.35;p.speed*=.56;p.hitAt=now}p.angle=Math.min(Math.PI*2*this.laps,p.angle+p.speed/Math.max(3.15,p.radius)*h);if(p.angle>=Math.PI*2*this.laps)p.finishAt=now}}
 scores(){const won=Object.values(this.players).some(p=>p.finishAt!==null);return Object.fromEntries(this.ids.map(id=>[id,this.players[id].finishAt!==null?1000:won?Math.round(this.players[id].angle*10):0]))}
}
