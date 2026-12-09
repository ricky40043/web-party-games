import { Round, type Cargo } from '@/sdk/round-176-base'
export class Logic extends Round {
 balls:Cargo[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly grabMs=0.2){super(ids,random,duration);for(const p of Object.values(this.players)){p.x=p.homeX;p.z=p.homeZ}for(let i=0;i<ids.length*9;i++){this.balls.push({x:(random()-.5)*9,z:(random()-.5)*9,y:2+random()*7,value:i%4===0?3:1,owner:null,gone:false})}}
 press(id:string,now:number){if(!this.ready(id,now,this.grabMs))return false;const p=this.players[id];p.last=now;return this.pick(id,1.05,false)}
 pick(id:string,radius:number,air:boolean){const p=this.players[id];let hit=false;for(const b of this.balls){if(!b.gone&&!b.owner&&p.cargo.length<6&&Math.hypot(b.x-p.x,b.z-p.z)<radius&&(air?b.y>.2&&b.y<1.7:b.y<=1.7)){b.owner=id;p.cargo.push(b);hit=true}}return hit}
 step(dt:number,now:number){super.step(dt,now);for(const b of this.balls)if(!b.owner&&!b.gone)b.y=Math.max(0,b.y-dt*1.6);for(const id of this.ids){const p=this.players[id];this.move(p,dt,5/(1+p.cargo.length*.16),6.6);this.pick(id,.65,true);if(Math.hypot(p.x-p.homeX,p.z-p.homeZ)<1.25&&p.cargo.length){for(const b of p.cargo){p.score+=b.value;b.gone=true;b.owner=null}p.cargo=[]}}}
 over(){return super.over()||this.balls.length>0&&this.balls.every(b=>b.gone)}
}
