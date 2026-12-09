export const WINDOW=8,ROUND=10,CAGE=1.45
export type Critter={id:number;x:number;y:number;dx:number;dy:number;value:1|3;captured:string|null}
export type Trap={id:string;x:number;y:number;score:number;droppedAt:number|null;last:number}
export class TrapLogic{
 readonly traps:Record<string,Trap>;critters:Critter[]=[];readonly radius:number;round=0;over=false
 constructor(readonly ids:string[],readonly random:()=>number,readonly rounds=3){this.radius=5.8+ids.length*.4;const r=this.radius*.68;this.traps=Object.fromEntries(ids.map((id,i)=>{const a=i*Math.PI*2/ids.length;return [id,{id,x:Math.cos(a)*r,y:Math.sin(a)*r,score:0,droppedAt:null,last:0}]}));this.reset()}
 private reset(){for(const p of Object.values(this.traps)){p.droppedAt=null;p.last=0}this.critters=Array.from({length:this.ids.length*3+4},(_,i)=>{const a=this.random()*Math.PI*2,r=Math.sqrt(this.random())*(this.radius-.4),d=this.random()*Math.PI*2;return {id:i,x:Math.cos(a)*r,y:Math.sin(a)*r,dx:Math.cos(d)*2.4,dy:Math.sin(d)*2.4,value:i<2?3:1,captured:null}})}
 drop(id:string,now:number){const p=this.traps[id];if(!p||this.over||p.droppedAt!==null||now<this.round*ROUND||now>this.round*ROUND+WINDOW)return false;p.droppedAt=now
 for(const c of this.critters){if(c.captured===null&&Math.hypot(c.x-p.x,c.y-p.y)<=CAGE){c.captured=id;p.last+=c.value}}
 p.score+=p.last;return true}
 step(dt:number,now:number){const drops:string[]=[];if(this.over)return drops;if(now>=this.round*ROUND+WINDOW)for(const id of this.ids)if(this.drop(id,this.round*ROUND+WINDOW))drops.push(id)
 if(now>=(this.round+1)*ROUND){this.round++;if(this.round>=this.rounds){this.over=true;return drops}this.reset()}
 if(now<this.round*ROUND+WINDOW){const h=Math.max(0,Math.min(.1,dt));for(const c of this.critters){if(c.captured!==null)continue;const turn=Math.sin(now*1.7+c.id*2.3)*h*.8,dx=c.dx*Math.cos(turn)-c.dy*Math.sin(turn),dy=c.dx*Math.sin(turn)+c.dy*Math.cos(turn);c.dx=dx;c.dy=dy;c.x+=dx*h;c.y+=dy*h;const l=Math.hypot(c.x,c.y);if(l>this.radius-.3){const nx=c.x/l,ny=c.y/l,d=c.dx*nx+c.dy*ny;c.x=nx*(this.radius-.3);c.y=ny*(this.radius-.3);if(d>0){c.dx-=2*d*nx;c.dy-=2*d*ny}}}}
 return drops}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.traps[id].score]))}
}
