import {TeamsRound} from '@/sdk/round-216-base'
export class Logic extends TeamsRound{
 jump:Record<string,number>={};angle=0
 constructor(ids:string[],random:()=>number,duration:number,readonly rotationPercent=100){super(ids,random,duration);for(const id of ids){this.jump[id]=-99;const p=this.players[id],s=this.teamOf[id],i=this.members[s].indexOf(id);p.x=(i-(this.members[s].length-1)/2)*1.1;p.z=s===0?3.4:-3.4}}
 height(id:string,now=this.now){const t=(now-this.jump[id])/.72;return t>=0&&t<1?Math.sin(t*Math.PI)*1.3:0}
 press(id:string,now:number){if(!this.can(id,now,.82))return false;this.jump[id]=now;this.players[id].last=now;return true}
 step(dt:number,now:number){super.step(dt,now);this.angle=.5+(now*.72+now*now*.025)*this.rotationPercent/100;for(const id of this.ids){const p=this.players[id],s=this.teamOf[id];if(p.out)continue;this.move(p,dt,3.4,6);const r=Math.hypot(p.x,p.z),cross=Math.abs(p.x*Math.cos(this.angle)-p.z*Math.sin(this.angle));if(r<2||r>5.4||p.z*(s===0?1:-1)<.5||cross<.32&&this.height(id,now)<.72){p.out=true;p.hit=now;p.score=0}else p.score=1}}
 over(){return super.over()||this.members.some(m=>m.every(id=>this.players[id].out))}
 scores(){return this.teamScores(this.members.map(m=>m.filter(id=>!this.players[id].out).length/m.length))}
}
