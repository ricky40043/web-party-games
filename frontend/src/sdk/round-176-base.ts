export type Cargo = {x:number;z:number;y:number;value:number;owner:string|null;gone:boolean}
export type Shot = {start:number;high:boolean}
export type Racer = {x:number;z:number;dx:number;dz:number;fx:number;fz:number;vx:number;vz:number;score:number;last:number;hp:number;finish:number;ammo:number;cargo:Cargo[];homeX:number;homeZ:number;shot:Shot|null;answered:number;out:boolean;hit:number;cursor:number}
export const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,Number.isFinite(v)?v:0))
export class Round {
 ids:string[]; random:()=>number; duration:number; now=0; players:Record<string,Racer>={}
 constructor(ids:string[],random:()=>number,duration:number){this.ids=ids;this.random=random;this.duration=duration;ids.forEach((id,i)=>{const a=2*Math.PI*i/ids.length;this.players[id]={x:Math.sin(a)*3,z:Math.cos(a)*3,dx:0,dz:0,fx:0,fz:-1,vx:0,vz:0,score:0,last:-1e9,hp:3,finish:0,ammo:5,cargo:[],homeX:Math.sin(a)*5.8,homeZ:Math.cos(a)*5.8,shot:null,answered:-1,out:false,hit:-1e9,cursor:0}})}
 axis(id:string,x:number,z:number){const p=this.players[id];if(!p||p.out||this.over())return;const a=clamp(x,-1,1),b=clamp(z,-1,1),m=Math.max(1,Math.hypot(a,b));p.dx=a/m;p.dz=b/m;if(Math.hypot(a,b)>.12){p.fx=a/Math.hypot(a,b);p.fz=b/Math.hypot(a,b)}}
 move(p:Racer,dt:number,speed:number,bound=6){p.x=clamp(p.x+p.dx*dt*speed,-bound,bound);p.z=clamp(p.z+p.dz*dt*speed,-bound,bound)}
 disconnect(id:string){const p=this.players[id];if(p){p.dx=0;p.dz=0}}
 ready(id:string,now:number,cooldown=.25){const p=this.players[id];return !!p&&!p.out&&!this.over()&&Number.isFinite(now)&&now-p.last>=cooldown}
 press(_id:string,_now:number){return false}
 step(_dt:number,now:number){this.now=Math.max(this.now,clamp(now,0,this.duration))}
 over(){return this.now>=this.duration}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].score]))}
}
