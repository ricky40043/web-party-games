import {PartyRound,dist} from '@/sdk/round-216-base'
const KNOCKBACK_SPEED=4.8
export class Logic extends PartyRound{
 gone:number[]=[];order=[0,8,2,6,1,7,3,5];jump:Record<string,number>={};spin:Record<string,number>={};land:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly spinRadius=1.6){super(ids,random,duration);for(const id of ids){this.jump[id]=-99;this.spin[id]=-99;this.land[id]=0}}
 height(id:string,now=this.now){const t=now-this.jump[id];return t>=0&&t<.85?Math.sin(t/.85*Math.PI)*1.8:Math.abs(Math.sin((now-this.land[id])*Math.PI/.55))*.34}
 press(id:string,now:number){if(!this.can(id,now,.15))return false;const p=this.players[id],t=now-this.jump[id];if(t>=0&&t<.85){if(this.spin[id]>=this.jump[id])return false;this.spin[id]=now;for(const j of this.ids){const q=this.players[j],d=dist(p,q);if(j===id||q.out||d>this.spinRadius)continue;const m=Math.max(.1,d);q.vx+=(q.x-p.x)/m*KNOCKBACK_SPEED;q.vz+=(q.z-p.z)/m*KNOCKBACK_SPEED;q.hit=now}}else this.jump[id]=now;p.last=now;return true}
 step(dt:number,now:number){const old=this.now;super.step(dt,now);this.gone=this.order.slice(0,Math.max(0,Math.floor((now-5)/3)));for(const id of this.ids){const p=this.players[id];if(p.out)continue;p.x+=p.dx*dt*4.1+p.vx*dt;p.z+=p.dz*dt*4.1+p.vz*dt;p.vx*=Math.exp(-dt*2.4);p.vz*=Math.exp(-dt*2.4);for(const j of this.ids){const q=this.players[j],d=dist(p,q);if(j===id||q.out||d<.001||d>.76)continue;p.vx+=(p.x-q.x)/d*dt*8;p.vz+=(p.z-q.z)/d*dt*8}const col=Math.floor((p.x+4.5)/3),row=Math.floor((p.z+4.5)/3),air=now-this.jump[id]<.85;const landing=old<this.jump[id]+.85&&now>=this.jump[id]+.85;if(landing)this.land[id]=now;const safe=col>=0&&col<3&&row>=0&&row<3&&!this.gone.includes(row*3+col);if((!air&&!safe&&this.height(id,now)<.15)||Math.abs(p.x)>6||Math.abs(p.z)>6){p.out=true;p.hit=now;p.score=now}else p.score=this.duration+1}}
 over(){return super.over()||this.ids.filter(id=>!this.players[id].out).length<=1}
}
