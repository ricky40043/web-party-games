import {SoloRound} from '@/sdk/round-216-base'
export class Logic extends SoloRound{
 remaining=[0,1,2,3];hidden:Record<string,number>={};guess=-1;round=0;settled=false;moveAt:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly rounds=3){super(ids,random,duration);for(const id of ids)this.moveAt[id]=0}
 phase(now=this.now){return now-this.round*15}
 press(id:string,now:number){if(!this.can(id,now,.25)||!this.remaining.includes(this.players[id].cursor))return false;const t=this.phase(now),p=this.players[id];if(id===this.solo){if(t<5||t>=13||this.guess>=0)return false;this.guess=p.cursor}else{if(t>=5||id in this.hidden)return false;this.hidden[id]=p.cursor}p.last=now;return true}
 reveal(){if(this.settled)return;this.settled=true;const n=this.guess>=0?this.guess:this.remaining[0];this.guess=n;for(const id of this.crew){const p=this.players[id];if(!p.out&&(!(id in this.hidden)||this.hidden[id]===n)){p.out=true;p.hit=this.now}}this.remaining=this.remaining.filter(q=>q!==n);if(this.crew.every(id=>this.players[id].out))this.win(0);else if(this.round===this.rounds-1)this.win(1)}
 step(dt:number,now:number){super.step(dt,now);if(this.winner!==null)return;const r=Math.min(this.rounds-1,Math.floor(now/15));if(r!==this.round){this.reveal();if(this.winner!==null)return;this.round=r;this.hidden={};this.guess=-1;this.settled=false;for(const id of this.ids)this.players[id].cursor=this.remaining[0]}const t=this.phase(now);for(const id of this.ids){const p=this.players[id];if(p.out||Math.abs(p.dx)<.3||now<this.moveAt[id]||(id===this.solo?(t<5||this.guess>=0):(t>=5||id in this.hidden)))continue;const j=this.remaining.indexOf(p.cursor);p.cursor=this.remaining[(Math.max(0,j)+Math.sign(p.dx)+this.remaining.length)%this.remaining.length];this.moveAt[id]=now+.2}if(t>=13)this.reveal()}
 scores(){return Object.fromEntries(this.ids.map(id=>[id,this.winner===this.side(id)?1/(id===this.solo?1:this.crew.length):0]))}
}
