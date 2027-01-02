import { nearest } from '@/sdk/nearest'
import {RivalRound,dist} from '@/sdk/round-196-base'
export class Logic extends RivalRound{
 coins:{x:number;z:number;value:number;gone:boolean}[]=[];angle=0;spin=0
 constructor(ids:string[],random:()=>number,duration:number,readonly coinStart=30){super(ids,random,duration);const n=this.coinStart+ids.length*6;for(let i=0;i<n;i++){const a=i*2.399963,r=1.5+4.2*Math.sqrt((i+.5)/n);this.coins.push({x:Math.cos(a)*r,z:Math.sin(a)*r,value:i%7===0?3:1,gone:false})}this.players[this.solo].x=0;this.players[this.solo].z=-7}
 flow(p:{x:number;z:number},dt:number,pull:number){const r=Math.max(.05,Math.hypot(p.x,p.z)),a=Math.atan2(p.z,p.x)+this.spin*dt;const n=Math.max(0,r-pull*dt);p.x=Math.cos(a)*n;p.z=Math.sin(a)*n}
 step(dt:number,now:number){super.step(dt,now);this.spin=this.players[this.solo].dx*1.5;this.angle+=this.spin*dt;for(const id of this.crew){const p=this.players[id];if(p.out)continue;p.x+=p.dx*dt*4.8;p.z+=p.dz*dt*4.8;const r=Math.hypot(p.x,p.z);if(r>5.9){p.x*=5.9/r;p.z*=5.9/r}this.flow(p,dt,.85+Math.abs(this.spin)*.9);if(Math.hypot(p.x,p.z)<.68){p.out=true;p.hit=now}}
 for(const q of this.coins){if(q.gone)continue;this.flow(q,dt,.48+Math.abs(this.spin)*.38);if(Math.hypot(q.x,q.z)<.6){q.gone=true;this.players[this.solo].score+=q.value;continue}const id=nearest(this.crew,id=>{
   if(this.players[id].out)return
   const d=dist(q,this.players[id])
   if(d<.52)return d
  },this.random);if(id){q.gone=true;this.players[id].score+=q.value}}
 if(this.crew.every(id=>this.players[id].out))for(const q of this.coins)if(!q.gone){q.gone=true;this.players[this.solo].score+=q.value}}
 over(){return super.over()||this.coins.every(q=>q.gone)}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,id===this.solo?this.players[id].score:this.players[id].score/Math.max(1,this.crew.length)]))}
}
