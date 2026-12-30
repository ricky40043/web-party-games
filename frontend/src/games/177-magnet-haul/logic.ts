import { nearest } from '@/sdk/nearest'
import { Round, type Cargo } from '@/sdk/round-176-base'
export class Logic extends Round {
 balls:Cargo[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly grabMs=0.2){super(ids,random,duration);for(const p of Object.values(this.players)){p.x=p.homeX;p.z=p.homeZ}for(let i=0;i<ids.length*9;i++){this.balls.push({x:(random()-.5)*9,z:(random()-.5)*9,y:2+random()*7,value:i%4===0?3:1,owner:null,gone:false})}}
 press(id:string,now:number){if(!this.ready(id,now,this.grabMs))return false;const p=this.players[id];p.last=now;return this.pick(id)}
 private pick(id:string){const p=this.players[id];let hit=false;for(const b of this.balls){if(!b.gone&&!b.owner&&p.cargo.length<6&&Math.hypot(b.x-p.x,b.z-p.z)<1.05&&b.y<=1.7){b.owner=id;p.cargo.push(b);hit=true}}return hit}
 step(dt:number,now:number){super.step(dt,now);for(const b of this.balls)if(!b.owner&&!b.gone)b.y=Math.max(0,b.y-dt*1.6);for(const id of this.ids){const p=this.players[id];this.move(p,dt,5/(1+p.cargo.length*.16),6.6)}
 for(const b of this.balls){
  if(b.gone||b.owner||b.y<=.2||b.y>=1.7)continue
  const id=nearest(this.ids,id=>{
   const p=this.players[id],d=Math.hypot(b.x-p.x,b.z-p.z)
   if(p.cargo.length<6&&d<.65)return d
  },this.random)
  if(id){b.owner=id;this.players[id].cargo.push(b)}
 }
 for(const id of this.ids){const p=this.players[id];if(Math.hypot(p.x-p.homeX,p.z-p.homeZ)<1.25&&p.cargo.length){for(const b of p.cargo){p.score+=b.value;b.gone=true;b.owner=null}p.cargo=[]}}}
 over(){return super.over()||this.balls.length>0&&this.balls.every(b=>b.gone)}
}
