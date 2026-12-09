import {PartyRound,dist} from '@/sdk/round-216-base'
type Wave={id:string;x:number;z:number;radius:number;speed:number;hit:string[]}
export class Logic extends PartyRound{
 jump:Record<string,number>={};slam:Record<string,number>={};stun:Record<string,number>={};waves:Wave[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly startingHealth=3){super(ids,random,duration);for(const id of ids)this.players[id].hp=this.startingHealth;for(const id of ids){this.jump[id]=-99;this.slam[id]=-99;this.stun[id]=0;this.players[id].x*=1.5;this.players[id].z*=1.5}}
 height(id:string,now=this.now){const t=(now-this.jump[id])/.8;return t>=0&&t<1&&this.slam[id]<this.jump[id]?Math.sin(t*Math.PI)*1.35:0}
 press(id:string,now:number){if(!this.can(id,now,.16)||now<this.stun[id])return false;const p=this.players[id];if(now-this.jump[id]<.8&&this.slam[id]<this.jump[id]){const h=this.height(id,now);this.slam[id]=now;this.waves.push({id,x:p.x,z:p.z,radius:0,speed:3.5+h*4.4,hit:[id]})}else if(now-this.jump[id]>=.9)this.jump[id]=now;else return false;p.last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const q of this.waves){const old=q.radius;q.radius+=q.speed*dt;for(const id of this.ids){const p=this.players[id],d=dist(p,q);if(p.out||q.hit.includes(id)||d<old-.15||d>q.radius+.15)continue;q.hit.push(id);if(this.height(id,now)<.62&&now>=this.stun[id]){p.hp--;p.hit=now;this.stun[id]=now+.65;if(p.hp<=0)p.out=true}}}this.waves=this.waves.filter(q=>q.radius<10.5);for(const id of this.ids){const p=this.players[id];p.score=p.out?Math.max(0,p.hit/this.duration):p.hp+1}}
 over(){return super.over()||this.ids.filter(id=>!this.players[id].out).length<=1}
}
