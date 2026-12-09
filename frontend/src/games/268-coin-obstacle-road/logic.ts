import {PartyRound,clamp} from '@/sdk/round-216-base'
type Gate={at:number;x:number;kind:number}
export class Logic extends PartyRound{
 gates:Gate[]=[];coins:Record<string,number[]>={};checked:Record<string,number[]>={};stun:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly coinPenalty=3){super(ids,random,duration);for(let i=0;i<40;i++)this.gates.push({at:1.8+i, x:(random()-.5)*4.4,kind:i%4===3?1:i%7===5?2:0});for(const id of ids){this.players[id].x=0;this.players[id].z=0;this.coins[id]=[];this.checked[id]=[];this.stun[id]=0}}
 width(now=this.now){return 2.9-.9*(.5+.5*Math.sin(now*.8))}
 obstacle(q:Gate,now=this.now){return q.kind===2?q.x+Math.sin(now*2.3)*.9:q.x}
 penalty(id:string,now:number){const p=this.players[id];p.score=Math.max(0,p.score-this.coinPenalty);p.x=0;p.hit=now;this.stun[id]=now+.6}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const p=this.players[id];if(now>=this.stun[id])p.x=clamp(p.x+p.dx*dt*4.2,-4.5,4.5);if(Math.abs(p.x)>this.width(now)){this.penalty(id,now);continue}for(const [i,q] of this.gates.entries()){if(q.at>now||this.checked[id].includes(i))continue;this.checked[id].push(i);if(Math.abs(p.x-this.obstacle(q,q.at))<.65){if(q.kind)this.penalty(id,now);else{p.score++;this.coins[id].push(i)}}}}}
}
