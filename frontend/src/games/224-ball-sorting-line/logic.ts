import {PartyRound} from '@/sdk/round-216-base'
type Ball={kind:number;station:number;id:number}
export class Logic extends PartyRound{
 balls:Ball[]=[];total=0;nextId=1;spawnAt=.5;switchAt:Record<string,number>={}
 constructor(ids:string[],random:()=>number,duration:number,readonly spawnMs=0.72){super(ids,random,duration);for(const [i,id] of ids.entries()){this.players[id].cursor=i%4;this.switchAt[id]=0}}
 stations(id:string){const i=this.ids.indexOf(id);return this.ids.length<=4?[0,1,2,3].filter(s=>s%this.ids.length===i):[i%4]}
 front(station:number){return this.balls.find(b=>b.station===station)}
 press(id:string,now:number){if(!this.can(id,now,.28))return false;const p=this.players[id],s=p.cursor;if(!this.stations(id).includes(s))return false;const b=this.front(s);if(!b)return false;if(p.dz>.3&&Math.abs(p.dz)>=Math.abs(p.dx)){const good=b.kind===s;this.total+=good?1:-1;p.score+=good?1:-1;this.balls=this.balls.filter(q=>q!==b)}else if(Math.abs(p.dx)>.3){const next=s+Math.sign(p.dx);if(next<0||next>3||this.balls.filter(q=>q.station===next).length>=4)return false;b.station=next;this.balls=this.balls.filter(q=>q!==b);this.balls.push(b)}else return false;p.last=now;return true}
 step(dt:number,now:number){super.step(dt,now);if(now>=this.spawnAt){const s=Math.floor(this.random()*4);if(this.balls.filter(q=>q.station===s).length<4)this.balls.push({kind:Math.floor(this.random()*4),station:s,id:this.nextId++});this.spawnAt=now+this.spawnMs}for(const id of this.ids){const p=this.players[id],s=this.stations(id);if(p.dz<-.5&&Math.abs(p.dz)>Math.abs(p.dx)&&now>=this.switchAt[id]){p.cursor=s[(s.indexOf(p.cursor)+1)%s.length];this.switchAt[id]=now+.35}}}
}
