import {RivalRound,clamp,dist} from '@/sdk/round-206-base'
type Coin={x:number;z:number;at:number;gone:boolean}
export class Logic extends RivalRound{
 coins:Coin[]=[];returnAt:Record<string,number>={};boost:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,coinCount=33){super(ids,random,duration);for(let i=0;i<coinCount;i++)this.coins.push({x:(random()-.5)*5,z:-6,at:.6+i*1.18*33/coinCount,gone:false});// 原共用環形出生點壓成同一列會重疊，最外側的艇也可能被窄道直接淘汰。
 const columns=Math.min(4,Math.ceil(ids.length/(ids.length>4?2:1)))
 ids.forEach((id,i)=>{
  this.returnAt[id]=0
  this.boost[id]=0
  const row=Math.floor(i/columns)
  const count=Math.min(columns,ids.length-row*columns)
  this.players[id].x=(i%columns-(count-1)/2)*1.4
  this.players[id].z=ids.length>4?row*2.4-.2:1
 })}
 width(now=this.now){return 3.7-.95*(.5+.5*Math.sin(now*.65))}
 press(id:string,now:number){if(!this.can(id,now,1.05)||now<this.returnAt[id])return false;this.boost[id]=now+.4;this.players[id].last=now;return true}
 step(dt:number,now:number){super.step(dt,now);for(const q of this.coins)if(now>=q.at)q.z=-6+(now-q.at)*4;for(const id of this.ids){const p=this.players[id];if(now<this.returnAt[id])continue;if(this.returnAt[id]){p.x=0;p.z=3;this.returnAt[id]=0}this.move(p,dt,(id===this.solo?3.5:4.8)+(now<this.boost[id]?1.8:0),6);p.z=clamp(p.z+p.vz*dt,-3.5,4);p.x+=p.vx*dt;p.vx*=Math.exp(-dt*4);p.vz*=Math.exp(-dt*4);if(Math.abs(p.x)>this.width(now)){this.returnAt[id]=now+2;p.hit=now;continue}const q=this.coins.filter(q=>!q.gone&&now>=q.at&&dist(p,q)<(id===this.solo?.85:.55))[0];if(q){q.gone=true;p.score++}}const a=this.players[this.solo];if(now>=this.returnAt[this.solo])for(const id of this.crew){const p=this.players[id],d=dist(a,p);if(now>=this.returnAt[id]&&d<1.2&&now-p.hit>.5){const m=Math.max(.1,d);p.vx+=(d<.01?1:(p.x-a.x)/m)*5;p.vz+=(p.z-a.z)/m*3;p.hit=now}}}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.players[id].score/(id===this.solo?1:this.crew.length)]))}
}
