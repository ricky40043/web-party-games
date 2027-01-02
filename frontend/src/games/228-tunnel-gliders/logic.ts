import {PartyRound,clamp,dist} from '@/sdk/round-216-base'
type Hazard={x:number;z:number;at:number;r:number}
export class Logic extends PartyRound{
 hazards:Hazard[]=[];checked:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly startingHealth=3){super(ids,random,duration);for(const id of ids)this.players[id].hp=this.startingHealth;
  // Sweep each lane once per cycle. The old fixed ellipse could never reach
  // the starting position or the corners, so staying still always survived.
  const lanes=[-4.2,-2.1,0,2.1,4.2]
  for(let i=0;i<17;i++){
   if(i%lanes.length===0){
    for(let k=lanes.length-1;k>0;k--){
     const j=Math.floor(random()*(k+1))
     ;[lanes[k],lanes[j]]=[lanes[j],lanes[k]]
    }
   }
   const at=2+i*1.65
   for(const z of [-2.4,0,2.4]){
    this.hazards.push({
     x:lanes[i%lanes.length]+(random()-.5)*.64,
     z:z+(random()-.5)*.32,at,r:i===16?1:.79
    })
   }
  }
  // 飛翼寬 1.7 格。兩排各自置中，保留往上下左右閃避的空間。
  const cols = Math.min(4, ids.length)
  for (const [i,id] of ids.entries()) {
    const row = Math.floor(i / cols)
    const count = Math.min(cols, ids.length - row * cols)
    this.players[id].x = (i % cols - (count - 1) / 2) * 1.9
    this.players[id].z = ids.length <= cols ? 0 : (row - .5) * 1.6
    this.checked[id] = -1
  }
 }
 step(dt:number,now:number){const old=this.now;super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(p.out)continue;p.x=clamp(p.x+p.dx*dt*4.8,-4.5,4.5);p.z=clamp(p.z+p.dz*dt*4.1,-2.8,2.8);for(let i=this.checked[id]+1;i<this.hazards.length;i++){const q=this.hazards[i];if(q.at>now)break;this.checked[id]=i;if(q.at>=old&&now-p.hit>.75&&dist(q,p)<q.r+.35){p.hp--;p.hit=now;if(p.hp<=0){p.out=true;break}}}p.score=p.out?Math.min(now,this.duration):this.duration}}
 over(){return super.over()||this.ids.filter(id=>!this.players[id].out).length<=1}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].out?Math.max(0,this.players[id].hit):this.duration+1]))}
}
