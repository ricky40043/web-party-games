import {SoloRound,clamp,dist} from '@/sdk/round-216-base'
export class Logic extends SoloRound{
 constructor(ids:string[],random:()=>number,duration:number,readonly warningMs=0.65){super(ids,random,duration)}
 cage={x:0,z:0};dropAt=-99;readyAt=0;boost=-99;stun=0
 role(id:string){const i=this.crew.indexOf(id);return this.crew.length===1?3:this.crew.length===2?(i===0?0:4):i%3}
 fish(i:number,now=this.now){return {x:Math.sin(now*.9+i*2)*4,z:Math.cos(now*.7+i*2.2)*3.8}}
 press(id:string,now:number){if(!this.can(id,now,.25))return false;const p=this.players[id];if(id===this.solo){if(now<this.stun)return false;this.boost=now+.35}else{if(![2,3,4].includes(this.role(id))||now<this.readyAt)return false;this.dropAt=now+this.warningMs;this.readyAt=this.dropAt+1.2}p.last=now;return true}
 step(dt:number,now:number){const old=this.now;super.step(dt,now);const p=this.players[this.solo];if(now>=this.stun)this.move(p,dt,now<this.boost?6.3:4.4,5.1);if(now>=this.stun&&[0,1,2].some(i=>dist(p,this.fish(i,now))<.65)){this.stun=now+.7;p.hit=now}if(now>=this.readyAt){const x=this.crew.filter(id=>[0,3].includes(this.role(id))),z=this.crew.filter(id=>[1,3,4].includes(this.role(id)));this.cage.x=clamp(this.cage.x+x.reduce((n,id)=>n+this.players[id].dx,0)/Math.max(1,x.length)*dt*4,-5.1,5.1);this.cage.z=clamp(this.cage.z+z.reduce((n,id)=>n+this.players[id].dz,0)/Math.max(1,z.length)*dt*4,-5.1,5.1)}if(old<this.dropAt&&now>=this.dropAt&&dist(p,this.cage)<1.05)this.win(1);if(now>=this.duration&&this.winner===null)this.win(0)}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.winner===this.side(id)?1/(id===this.solo?1:this.crew.length):0]))}
}
