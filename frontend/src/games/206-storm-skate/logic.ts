import {SoloRound,clamp} from '@/sdk/round-206-base'
export class Logic extends SoloRound{
 get remainingDistance() { return Math.ceil(Math.max(0, this.finishDistance - this.distance)) }
 distance=0;gap=17;rain=0;jumpUntil=0;stunUntil=0;obstacles:{at:number;x:number;hit:boolean}[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly finishDistance=100){super(ids,random,duration);const p=this.players[this.solo];p.x=p.z=0;for(let i=0;i<12;i++)this.obstacles.push({at:8+i*7.5,x:(Math.floor(random()*3)-1)*2.2,hit:false});for(const [i,id] of this.crew.entries()){this.players[id].x=(i-(this.crew.length-1)/2)*.8;this.players[id].z=0}}
 press(id:string,now:number){if(!this.can(id,now,id===this.solo?.75:.65))return false;const p=this.players[id];if(id===this.solo){if(now<this.jumpUntil)return false;this.jumpUntil=now+.7}else{if(Math.hypot(p.x,p.z)>2.6)return false;this.rain=clamp(this.rain+1.3/Math.sqrt(this.crew.length),0,9)}p.last=now;return true}
 step(dt:number,now:number){super.step(dt,now);if(this.winner!==null)return;const p=this.players[this.solo],old=this.distance;p.x=clamp(p.x+p.dx*dt*5,-3.25,3.25);const speed=(now<this.stunUntil?1.1:3.65+clamp(-p.dz,-1,1)*1.65);this.distance+=speed*dt;for(const o of this.obstacles)if(!o.hit&&o.at>=old&&o.at<=this.distance){o.hit=true;if(Math.abs(p.x-o.x)<.8&&now>=this.jumpUntil)this.stunUntil=now+.95}
 for(const id of this.crew)this.move(this.players[id],dt,3.2,2.6);this.rain=Math.max(0,this.rain-dt*.38);this.gap=clamp(this.gap+(speed-(3.2+this.rain*.38))*dt,0,24);if(this.gap<=.1)this.win(1);else if(this.distance>=this.finishDistance)this.win(0);else if(now>=this.duration)this.win(1)}
}
