import {SoloRound,clamp} from '@/sdk/round-216-base'
type Plate={angle:number;length:number;at:number;done:boolean}
export class Logic extends SoloRound{
 constructor(ids:string[],random:()=>number,duration:number,readonly dropCooldownMs=1.25){super(ids,random,duration)}
 // 尖板落地後仍有碰撞，每次投放都需要獨立模型。
 get maxPlates() { return Math.ceil(this.duration / this.dropCooldownMs) }
 angle=0;plates:Plate[]=[];count=0
 press(id:string,now:number){if(id!==this.solo||!this.can(id,now,this.dropCooldownMs))return false;this.plates.push({angle:this.angle,length:[4,6,5][this.count++%3],at:now+.75,done:false});this.players[id].last=now;return true}
 danger(q:Plate,p:{x:number;z:number}){const side=p.x*Math.cos(q.angle)-p.z*Math.sin(q.angle),along=p.x*Math.sin(q.angle)+p.z*Math.cos(q.angle);return Math.abs(side)<.55&&along>=-.25&&along<=q.length+.25}
 step(dt:number,now:number){super.step(dt,now);this.angle+=this.players[this.solo].dx*dt*2.6;for(const id of this.crew){const p=this.players[id];if(p.out)continue;this.move(p,dt,4.8,5.6);if(this.plates.some(q=>q.done&&this.danger(q,p))){p.out=true;p.hit=now}}for(const q of this.plates){if(q.done||now<q.at)continue;q.done=true;for(const id of this.crew){const p=this.players[id];if(!p.out&&this.danger(q,p)){p.out=true;p.hit=now}}}if(this.crew.every(id=>this.players[id].out))this.win(0);else if(now>=this.duration)this.win(1);this.angle=clamp(this.angle,-1000,1000)}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.winner===this.side(id)?1/(id===this.solo?1:this.crew.length):0]))}
}
