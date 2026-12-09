import {PartyRound} from '@/sdk/round-216-base'
type Fire={x:number;z:number;v:number;r:number}
export class Logic extends PartyRound{
 balls:Fire[]=[];jump:Record<string,number>={};next=.8
 constructor(ids:string[],random:()=>number,duration:number,readonly fireballIntervalPercent=100){super(ids,random,duration);for(const [i,id] of ids.entries()){this.players[id].x=(Math.floor(i/3)-.5)*2;this.players[id].z=(i%3-1)*3;this.jump[id]=-99}}
 height(id:string,now=this.now){const t=(now-this.jump[id])/.78;return t>=0&&t<1?Math.sin(t*Math.PI)*1.5:0}
 press(id:string,now:number){if(!this.can(id,now,.88))return false;this.jump[id]=now;this.players[id].last=now;return true}
 step(dt:number,now:number){super.step(dt,now);if(now>=this.next){const row=Math.floor(this.random()*3),dir=this.random()<.5?1:-1;this.balls.push({x:-dir*6.3,z:(row-1)*3,v:dir*(3.5+now*.075),r:now>15&&this.random()<.3?.65:.34});this.next=now+Math.max(.35,1-now*.014)*this.fireballIntervalPercent/100}const before=this.balls.map(q=>q.x);for(const q of this.balls)q.x+=q.v*dt;const gone=new Set<number>();for(let i=0;i<this.balls.length;i++)for(let j=i+1;j<this.balls.length;j++){const a=this.balls[i],b=this.balls[j];if(a.z===b.z&&a.v*b.v<0&&(Math.abs(a.x-b.x)<a.r+b.r||(before[i]-before[j])*(a.x-b.x)<=0)){gone.add(i);gone.add(j)}}for(const id of this.ids){const p=this.players[id];if(p.out)continue;if(this.balls.some((q,i)=>!gone.has(i)&&q.z===p.z&&p.x>=Math.min(before[i],q.x)-q.r-.25&&p.x<=Math.max(before[i],q.x)+q.r+.25&&this.height(id,now)<q.r+.35)){p.out=true;p.hit=now;p.score=now}else p.score=this.duration+1}this.balls=this.balls.filter((q,i)=>!gone.has(i)&&Math.abs(q.x)<7)}
 over(){return super.over()||this.ids.filter(id=>!this.players[id].out).length<=1}
}
