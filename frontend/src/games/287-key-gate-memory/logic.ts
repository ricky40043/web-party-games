import {PartyRound,shuffle} from '@/sdk/round-216-base'
export class Logic extends PartyRound{
 keys:number[]=[];closed:boolean[]=[];failed:string[]=[];queue:string[]=[];pick=-1;turnAt=0;moveAt=0;rank=0;keyCount=0
 constructor(ids:string[],random:()=>number,duration:number,readonly turnSeconds=6){super(ids,random,duration);const n=ids.length-1;this.keyCount=n+2;this.keys=shuffle(this.keyCount,random).slice(0,n);this.closed=Array(n).fill(false);this.queue=shuffle(ids.length,random).map(i=>ids[i])}
 current(){return this.queue[0]}
 advance(now:number,success=false){const id=this.queue.shift();if(id&&!success)this.queue.push(id);this.pick=-1;this.turnAt=now;this.moveAt=now+.15;if(this.queue.length)this.players[this.current()].cursor=0}
 press(id:string,now:number){if(!this.can(id,now,.18)||id!==this.current())return false;const p=this.players[id];if(this.pick<0){this.pick=p.cursor;p.cursor=0;p.last=now;return true}const gate=p.cursor;if(this.closed[gate])return false;p.last=now;const ok=this.keys[gate]===this.pick;if(ok){this.closed[gate]=true;p.score=this.ids.length-this.rank;this.rank++}else{const key=this.pick+':'+gate;if(!this.failed.includes(key))this.failed.push(key)}this.advance(now,ok);return true}
 step(dt:number,now:number){super.step(dt,now);if(this.closed.every(Boolean)||!this.queue.length)return;if(now-this.turnAt>=this.turnSeconds){this.advance(now);return}const id=this.current(),p=this.players[id],n=this.pick<0?this.keyCount:this.keys.length;if(Math.abs(p.dx)>.3&&now>=this.moveAt){p.cursor=(p.cursor+Math.sign(p.dx)+n)%n;this.moveAt=now+.18}}
 over(){return super.over()||this.closed.every(Boolean)}
}
