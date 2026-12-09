import {PartyRound,clamp,dist} from '@/sdk/round-216-base'
type Bird={x:number;z:number;home:boolean}
export class Logic extends PartyRound{
 birds:Bird[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly birdCount=12){super(ids,random,duration);for(let j=0;j<this.birdCount;j++)this.birds.push({x:(random()-.5)*9,z:-4.8+random()*7,home:false})}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids)this.move(this.players[id],dt,4.3,5.7);for(const q of this.birds){if(q.home)continue;let vx=0,vz=0;for(const id of this.ids){const p=this.players[id],d=dist(p,q);if(d<2.2){const m=Math.max(.15,d);vx+=(q.x-p.x)/m*(2.2-d);vz+=(q.z-p.z)/m*(2.2-d)}}const m=Math.max(1,Math.hypot(vx,vz));q.x=clamp(q.x+vx/m*2.5*dt,-5.3,5.3);q.z=clamp(q.z+vz/m*2.5*dt,-5.3,Math.abs(q.x)<1.25?6:5.05);if(Math.abs(q.x)<1.25&&q.z>=5.65)q.home=true}const n=this.birds.filter(q=>q.home).length;for(const id of this.ids)this.players[id].score=n/this.ids.length}
 over(){return super.over()||this.birds.every(q=>q.home)}
}
