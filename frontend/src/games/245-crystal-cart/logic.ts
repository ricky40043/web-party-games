import {PartyRound,clamp,dist} from '@/sdk/round-216-base'
type Claw={x:number;z:number;phase:number}
export class Logic extends PartyRound{
 cart={x:0,z:5};claws:Claw[]=[];stunUntil=0
 constructor(ids:string[],random:()=>number,duration:number,readonly stunMs=0.7){super(ids,random,duration);for(let i=0;i<8;i++)this.claws.push({x:i%2?-1.7:1.7,z:3.5-i*1.15,phase:random()*3})}
 active(q:Claw,now=this.now){return (now+q.phase)%3.4<1.15}
 step(dt:number,now:number){super.step(dt,now);if(now<this.stunUntil)return;const x=this.ids.reduce((n,id)=>n+this.players[id].dx,0)/this.ids.length,z=this.ids.reduce((n,id)=>n+this.players[id].dz,0)/this.ids.length;this.cart.x=clamp(this.cart.x+x*dt*3.8,-3.6,3.6);this.cart.z=clamp(this.cart.z+z*dt*3.8,-5.8,5.5);if(this.claws.some(q=>this.active(q,now)&&dist(q,this.cart)<1.03))this.stunUntil=now+this.stunMs;for(const id of this.ids)this.players[id].score=(5.5-this.cart.z)/this.ids.length}
 over(){return super.over()||this.cart.z<=-5.65}
}
