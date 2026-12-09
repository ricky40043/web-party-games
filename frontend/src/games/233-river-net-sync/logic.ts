import {PartyRound} from '@/sdk/round-216-base'
type Fish={x:number;z:number;v:number;value:number}
export class Logic extends PartyRound{
 constructor(ids:string[],random:()=>number,duration:number,readonly fishIntervalMs=0.28){super(ids,random,duration)}
 fish:Fish[]=[];pending:string[]=[];window=-1;liftUntil=0;coolUntil=0;total=0;next=.1
 press(id:string,now:number){if(!this.can(id,now,.2)||now<this.coolUntil||this.pending.includes(id))return false;if(this.window>=0&&now-this.window>.55){this.pending=[];this.window=-1;this.coolUntil=now+.55;return false}if(this.window<0)this.window=now;this.pending.push(id);this.players[id].last=now;if(this.pending.length===this.ids.length){this.liftUntil=now+.65;this.coolUntil=now+.95;const caught=this.fish.filter(q=>Math.abs(q.x)<2.4&&Math.abs(q.z)<1.6);this.total+=caught.reduce((n,q)=>n+q.value,0);this.fish=this.fish.filter(q=>!caught.includes(q));for(const j of this.ids)this.players[j].score=this.total/this.ids.length;this.pending=[];this.window=-1}return true}
 step(dt:number,now:number){super.step(dt,now);if(this.window>=0&&now-this.window>.55){this.window=-1;this.pending=[];this.coolUntil=now+.55}if(now>=this.next){this.fish.push({x:-6,z:(this.random()-.5)*6,v:2+this.random()*2,value:this.random()<.2?3:1});this.next=now+this.fishIntervalMs}for(const q of this.fish)q.x+=q.v*dt;this.fish=this.fish.filter(q=>q.x<6)}
}
