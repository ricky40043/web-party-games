import {PartyRound,clamp,dist} from '@/sdk/round-216-base'
type Hazard={x:number;z:number;at:number;r:number}
export class Logic extends PartyRound{
 hazards:Hazard[]=[];checked:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly startingHealth=3){super(ids,random,duration);for(const id of ids)this.players[id].hp=this.startingHealth;for(let i=0;i<17;i++){const at=2+i*1.65;for(let j=0;j<3;j++){const a=(j*2.1+random()*.6+i*.8);this.hazards.push({x:Math.cos(a)*2.8,z:Math.sin(a)*1.8,at,r:i===16?1.0:.69})}}for(const id of ids){this.players[id].x=0;this.players[id].z=0;this.checked[id]=-1}}
 step(dt:number,now:number){const old=this.now;super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(p.out)continue;p.x=clamp(p.x+p.dx*dt*4.8,-4.5,4.5);p.z=clamp(p.z+p.dz*dt*4.1,-2.8,2.8);for(let i=this.checked[id]+1;i<this.hazards.length;i++){const q=this.hazards[i];if(q.at>now)break;this.checked[id]=i;if(q.at>=old&&now-p.hit>.75&&dist(q,p)<q.r+.35){p.hp--;p.hit=now;if(p.hp<=0){p.out=true;break}}}p.score=p.out?Math.min(now,this.duration):this.duration}}
 over(){return super.over()||this.ids.filter(id=>!this.players[id].out).length<=1}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].out?Math.max(0,this.players[id].hit):this.duration+1]))}
}
