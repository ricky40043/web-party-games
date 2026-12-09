import {PartyRound,clamp} from '@/sdk/round-196-base'
type Board={x:number;z:number;vx:number;vz:number;revealed:boolean[];jump:number;finish:number}
export class Logic extends PartyRound {
 boards:Record<string,Board>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly jumpCooldownMs=0.8){super(ids,random,duration);for(const id of ids){this.boards[id]={x:0,z:0,vx:0,vz:0,revealed:Array(16).fill(false),jump:-99,finish:-1};this.players[id].x=0;this.players[id].z=0}}
 press(id:string,now:number){if(!this.can(id,now,this.jumpCooldownMs)||this.boards[id].finish>=0)return false;this.boards[id].jump=now;this.players[id].last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id],b=this.boards[id];if(b.finish>=0)continue;this.move(p,dt,3,1.8);const factor=now-b.jump<.65?.18:1;b.vx=(b.vx+p.x*dt*4*factor)*Math.exp(-dt*1.1);b.vz=(b.vz+p.z*dt*4*factor)*Math.exp(-dt*1.1);b.x+=b.vx*dt;b.z+=b.vz*dt;if(Math.abs(b.x)>1.92){b.x=clamp(b.x,-1.92,1.92);b.vx*=-.48}if(Math.abs(b.z)>1.92){b.z=clamp(b.z,-1.92,1.92);b.vz*=-.48}const x=Math.floor(b.x+2),z=Math.floor(b.z+2);b.revealed[z*4+x]=true;const n=b.revealed.filter(Boolean).length;p.score=n;if(n===16){b.finish=now;p.score=16+Math.max(0,this.duration-now)/this.duration}}}
 over(){return super.over()||this.ids.every(id=>this.boards[id].finish>=0)}
}
