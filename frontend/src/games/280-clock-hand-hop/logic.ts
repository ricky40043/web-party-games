import {PartyRound} from '@/sdk/round-216-base'
export class Logic extends PartyRound{
 hour=0;minute=0;jump:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly rotationPercent=100){super(ids,random,duration);this.minute=Math.PI;for(const id of ids)this.jump[id]=-99}
 radius(id:string,now=this.now){return 2.1+((this.ids.indexOf(id)+Math.floor(now/10))%this.ids.length)*3.05/Math.max(1,this.ids.length-1)}
 height(id:string,now=this.now){const t=(now-this.jump[id])/.72;return t>=0&&t<1?Math.sin(t*Math.PI)*1.35:0}
 press(id:string,now:number){if(!this.can(id,now,.82))return false;this.jump[id]=now;this.players[id].last=now;return true}
 step(dt:number,now:number){const before=Math.atan2(Math.sin(this.minute-this.hour),Math.cos(this.minute-this.hour));super.step(dt,now);this.hour+=dt*this.rotationPercent/100*(Math.floor(now/7)%2===0?.28:-.58);this.minute+=dt*this.rotationPercent/100*(Math.floor(now/9)%2===0?1.45+now*.035:-1.55-now*.035);const d=Math.atan2(Math.sin(this.minute-this.hour),Math.cos(this.minute-this.hour));for(const id of this.ids){const p=this.players[id],r=this.radius(id,now);p.x=Math.sin(this.hour)*r;p.z=Math.cos(this.hour)*r;if(p.out)continue;const crossed=before*d<=0&&Math.abs(before-d)<Math.PI;if((Math.abs(d)<.45/r||crossed)&&this.height(id,now)<.65){p.out=true;p.hit=now;p.score=now}else p.score=this.duration+1}}
 over(){return super.over()||this.ids.filter(id=>!this.players[id].out).length<=1}
}
