import {PartyRound,groups} from '@/sdk/round-196-base'
type Board={cells:number[][];cursor:number;next:number;index:number;at:number;overflow:number;rotateAt:number;flash:number}
export class Logic extends PartyRound{
 boards:Record<string,Board>={};sequence:number[]=[]
 constructor(ids:string[],random:()=>number,duration:number,readonly matchSize=5){super(ids,random,duration);this.sequence=Array.from({length:512},()=>Math.floor(random()*3));for(const id of ids)this.boards[id]={cells:Array.from({length:8},()=>Array(3).fill(-1)),cursor:0,next:this.sequence[0],index:0,at:1.25,overflow:-1,rotateAt:0,flash:-1}}
 drop(id:string,now:number){const b=this.boards[id],p=this.players[id];if(!b||p.out)return false;const col=b.cells[b.cursor],i=col.indexOf(-1);if(i<0){if(b.overflow<0)b.overflow=now;b.at=now+.4;return false}col[i]=b.next;b.index++;b.next=this.sequence[b.index%this.sequence.length];b.overflow=-1;b.at=now+Math.max(.6,1.45-now/60);let found=true;while(found){const match=groups(b.cells,true).filter(q=>q.length>=this.matchSize).flat();found=match.length>0;if(found){for(const q of match)b.cells[q.x][q.y]=-1;p.score+=match.length;b.flash=now;for(const c of b.cells){const keep=c.filter(v=>v>=0);c.splice(0,3,...keep,...Array(3-keep.length).fill(-1))}}}return true}
 press(id:string,now:number){if(!this.can(id,now,.2))return false;this.players[id].last=now;return this.drop(id,now)}
 step(dt:number,now:number){super.step(dt,now);for(const id of this.ids){const b=this.boards[id],p=this.players[id];if(p.out)continue;if(Math.abs(p.dx)>.25&&now>=b.rotateAt){b.cursor=(b.cursor+(p.dx>0?1:7))%8;b.rotateAt=now+.16}if(b.overflow>=0&&b.cells[b.cursor].includes(-1))b.overflow=-1;if(b.overflow>=0&&now-b.overflow>=2){p.out=true;p.hit=now;continue}if(now>=b.at)this.drop(id,now)}}
 over(){return super.over()||this.ids.every(id=>this.players[id].out)}
}
