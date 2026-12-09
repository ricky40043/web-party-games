import {PartyRound,dist} from '@/sdk/round-216-base'
type Candle={x:number;z:number;lit:boolean}
export class Logic extends PartyRound{
 candles:Candle[]=[];bats:{x:number;z:number}[]=[{x:0,z:0},{x:0,z:0},{x:0,z:0}]
 constructor(ids:string[],random:()=>number,duration:number,readonly candleCount=30){super(ids,random,duration);for(let i=0;i<this.candleCount;i++)this.candles.push({x:(i%6-2.5)*1.8,z:-4.8+Math.floor(i/6)*2.05,lit:false});for(const [i,id] of ids.entries()){this.players[id].x=(i-(ids.length-1)/2)*.65;this.players[id].z=5.5}}
 flash(now=this.now){return now%5.2<.55}
 step(dt:number,now:number){super.step(dt,now);this.bats.forEach((b,i)=>{b.x=Math.sin(now*1.25+i*2.1)*4.5;b.z=Math.cos(now*.85+i*2.5)*4.2});for(const id of this.ids){const p=this.players[id];this.move(p,dt,4.5,5.6);if(now-p.hit>1.1&&this.bats.some(b=>dist(p,b)<.58)){p.x=0;p.z=5.5;p.hit=now;continue}for(const q of this.candles)if(!q.lit&&dist(q,p)<.6){q.lit=true;p.score++}}}
 over(){return super.over()||this.candles.every(q=>q.lit)}
}
