import { nearest } from '@/sdk/nearest'
import {RivalRound,dist,clamp} from '@/sdk/round-186-base'
export class Logic extends RivalRound {
 cart={x:2,z:0};dust:{x:number;z:number;gone:boolean}[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly dustStart=48){super(ids,random,duration);const n=this.dustStart+ids.length*5;for(let i=0;i<n;i++){const a=i*2.399963,r=5.7*Math.sqrt((i+.5)/n);this.dust.push({x:Math.cos(a)*r,z:Math.sin(a)*r,gone:false})}this.players[this.solo].x=-4;this.crew.forEach((id,i)=>{const a=i*2*Math.PI/this.crew.length;this.players[id].x=2+Math.cos(a)*1.4;this.players[id].z=Math.sin(a)*1.4})}
 radius(id:string){return id===this.solo?Math.min(2.2,.75+.23*this.crew.length):.78}
 step(dt:number,now:number){super.step(dt,now);const n=this.crew.length;if(!n)return;this.cart.x=clamp(this.cart.x+this.crew.reduce((s,id)=>s+this.players[id].dx,0)/n*dt*3.6,-5.2,5.2);this.cart.z=clamp(this.cart.z+this.crew.reduce((s,id)=>s+this.players[id].dz,0)/n*dt*3.6,-5.2,5.2);for(const id of this.ids){const p=this.players[id];this.move(p,dt,id===this.solo?4.8:4.2,6);if(id!==this.solo){const d=dist(p,this.cart);if(d>3){p.x=this.cart.x+(p.x-this.cart.x)*3/d;p.z=this.cart.z+(p.z-this.cart.z)*3/d}}}for(const d of this.dust){if(d.gone)continue;const id=nearest(this.ids, id=>{
   const ratio=dist(d,this.players[id])/this.radius(id)
   if (ratio<=1) return ratio
 },this.random)
 if(id){d.gone=true;this.players[id].score++}}}
 over(){return super.over()||this.dust.length>0&&this.dust.every(d=>d.gone)}
}
