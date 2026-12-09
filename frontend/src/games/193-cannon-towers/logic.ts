import {RivalRound,clamp} from '@/sdk/round-186-base'
export class Logic extends RivalRound {
 blocks=[Array.from({length:24},()=>true),Array.from({length:24},()=>true)]
 constructor(ids:string[],random:()=>number,duration:number,readonly cannonCooldownMs=1.4){super(ids,random,duration);for(const p of Object.values(this.players)){p.x=0;p.z=0;p.cursor=0}}
 press(id:string,now:number){if(!this.can(id,now,id===this.solo?this.cannonCooldownMs:Math.max(.35,.46*this.crew.length)))return false;const p=this.players[id],side=this.side(id),i=p.cursor,x=i%6,z=Math.floor(i/6);p.last=now;let hit=0;for(let j=0;j<24;j++){if(!this.blocks[side][j])continue;const dx=Math.abs(j%6-x),dz=Math.abs(Math.floor(j/6)-z);if(dx+dz<=(id===this.solo?1:0)){this.blocks[side][j]=false;hit++}}p.score+=hit;return hit>0}
 step(dt:number,now:number){super.step(dt,now);for(const p of Object.values(this.players)){p.x=clamp(p.x+p.dx*dt*5,0,5);p.z=clamp(p.z+p.dz*dt*4,0,3);p.cursor=Math.round(p.z)*6+Math.round(p.x)}}
 over(){return super.over()||this.blocks.some(b=>b.every(v=>!v))}
}
