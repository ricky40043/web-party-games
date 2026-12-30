import {TeamsRound,clamp,dist} from '@/sdk/round-206-base'
type Target={x:number;z:number;side:number;gone:boolean}
export class Logic extends TeamsRound{
 targets:Target[]=[];teamScore=[0,0];owner:string|null=null;ball={x:0,z:0,vx:0,vz:0};lastKick=-99;lastSide=-1;serve=-1
 constructor(ids:string[],random:()=>number,duration:number,readonly targetCount=7){super(ids,random,duration);for(let s=0;s<2;s++){for(let i=0;i<this.targetCount;i++)this.targets.push({x:(i-(this.targetCount-1)/2)*1.45,z:s===0?5.8:-5.8,side:s,gone:false});for(const [i,id] of this.members[s].entries()){const p=this.players[id];p.x=(i-(this.members[s].length-1)/2)*1.5;p.z=s===0?2.6:-2.6}}}
 press(id:string,now:number){if(!this.can(id,now,.45))return false;const p=this.players[id];if(this.owner===id){this.owner=null;this.lastKick=now;this.lastSide=this.teamOf[id];this.serve=-1;this.ball.x=p.x+p.fx*.63;this.ball.z=p.z+p.fz*.63;this.ball.vx=p.fx*12;this.ball.vz=p.fz*12;p.last=now;return true}if(this.owner&&this.teamOf[this.owner]!==this.teamOf[id]&&dist(p,this.players[this.owner])<.95){this.owner=id;p.last=now;return true}return false}
 private nearestOwner() {
   let nearest = .64
   const tied: string[] = []
   for (const id of this.ids) {
     if (this.serve >= 0 && this.teamOf[id] !== this.serve) continue
     const distance = dist(this.players[id], this.ball)
     if (distance >= .64 || distance > nearest) continue
     if (distance < nearest) {
       nearest = distance
       tied.length = 0
     }
     tied.push(id)
   }
   if (tied.length < 2) return tied[0]
   // 先固定抽籤順序，避免同一亂數因名單順序而選到不同人。
   return tied.sort()[Math.floor(this.random() * tied.length)]
 }
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids)this.move(this.players[id],dt,4.8,5.35);if(this.owner){const p=this.players[this.owner];this.ball.x=p.x+p.fx*.45;this.ball.z=p.z+p.fz*.45;return}const b=this.ball;b.x+=b.vx*dt;b.z+=b.vz*dt;if(Math.abs(b.x)>5.7){b.x=clamp(b.x,-5.7,5.7);b.vx*=-.92}for(const q of this.targets){if(!q.gone&&q.side!==this.lastSide&&this.lastSide>=0&&dist(q,b)<.69){q.gone=true;this.teamScore[this.lastSide]++;this.serve=q.side;this.lastSide=-1;b.x=0;b.z=q.side===0?2.1:-2.1;b.vx=b.vz=0;this.lastKick=now;return}}if(Math.abs(b.z)>6){b.z=clamp(b.z,-6,6);b.vz*=-.85}b.vx*=Math.exp(-dt*.48);b.vz*=Math.exp(-dt*.48);if(now-this.lastKick>.23){const id=this.nearestOwner();if(id){this.owner=id;this.serve=-1;b.vx=b.vz=0}}}
 over(){return super.over()||this.teamScore.some(v=>v>=this.targetCount)}
 scores(){return this.teamScores(this.teamScore)}
}
